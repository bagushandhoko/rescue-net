"""Pusat komando membuat & menugaskan anggota langsung dari Control Centre Organisasi (owner 2026-12-10:
"pusat komando bisa register member langsung, create user nama, password dan penempatan di posko apa" +
"bisa juga sebagai petugas yang mobile, atau supervisor/komandan/koordinator team kerja dengan posko di bawahnya").

Jenis tugas:
- operator    : operator satu posko (assignment_role "operator").
- mobile      : petugas mobile, bekerja di beberapa posko (assignment_role "operator" di tiap posko).
- koordinator : supervisor / komandan / koordinator tim yang membawahi beberapa posko (assignment_role "coordinator").
Semua posko harus milik organisasi itu atau organisasi di bawahnya. Hanya pemilik/wakil (atau System Manager).
"""

import re
import secrets

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import now_datetime

TUGAS = {
    "operator": {"label": "Operator posko", "assignment_role": "operator", "max": 1},
    "mobile": {"label": "Petugas mobile", "assignment_role": "operator", "max": 50},
    "koordinator": {"label": "Koordinator", "assignment_role": "coordinator", "max": 200},
}
JABATAN_KOORDINATOR = ("Supervisor", "Komandan", "Koordinator tim", "Koordinator lapangan")
LOGIN_DOMAIN = "anggota.rescue-net.online"   # email login buatan untuk anggota tanpa email (tidak dikirimi surat)


# ---------------------------------------------------------------- aturan murni (diuji tanpa site)

def parse_poskos(poskos):
    if isinstance(poskos, str):
        poskos = poskos.strip()
        if poskos.startswith("["):
            import json
            poskos = json.loads(poskos)
        else:
            poskos = [p for p in poskos.split(",")]
    out = []
    for p in poskos or []:
        p = str(p or "").strip()
        if p and p not in out:
            out.append(p)
    return out


def check_tugas(tugas, poskos, allowed):
    """Kembalikan (kunci tugas, daftar posko) atau lempar ValueError dengan pesan Indonesia."""
    t = str(tugas or "operator").strip().lower()
    if t not in TUGAS:
        raise ValueError("Jenis tugas tidak dikenal (operator / mobile / koordinator).")
    if not poskos:
        raise ValueError("Pilih posko tempat anggota ini bertugas.")
    if len(poskos) > TUGAS[t]["max"]:
        raise ValueError("Operator posko hanya untuk satu posko. Pilih 'Petugas mobile' atau 'Koordinator' "
                         "untuk beberapa posko." if t == "operator" else "Terlalu banyak posko dipilih.")
    luar = [p for p in poskos if p not in allowed]
    if luar:
        raise ValueError("Posko berikut bukan milik organisasi ini atau organisasi di bawahnya: " + ", ".join(luar))
    return t, poskos


def login_email(full_name, rand=None):
    slug = re.sub(r"[^a-z0-9]+", ".", (full_name or "").lower()).strip(".")[:30].strip(".") or "anggota"
    return "%s.%s@%s" % (slug, rand or secrets.token_hex(2), LOGIN_DOMAIN)


def staff_area(tugas, jabatan):
    jab = (jabatan or "").strip()[:80]
    if tugas == "koordinator":
        return jab or "Koordinator tim"
    return TUGAS[tugas]["label"] + (" — " + jab if jab else "")


# ---------------------------------------------------------------- izin & data

def _actor():
    from rescue_net.access_policy import rn_actor
    return rn_actor()


def _require_pusat(actor, organization):
    from rescue_net.access_policy import is_system_manager
    if not organization or not frappe.db.exists("RN Organization", organization):
        frappe.throw("Organisasi tidak ditemukan.")
    if is_system_manager():
        return
    if not (actor and actor.get("name") and frappe.db.exists("RN Organization Membership", {
            "user_account": actor.get("name"), "organization": organization,
            "membership_role": ["in", ["owner", "deputy"]], "status": "approved"})):
        frappe.throw("Hanya pemilik / wakil organisasi (pusat komando) yang dapat membuat dan menugaskan anggota.",
                     frappe.PermissionError)


def _tree(org):
    from rescue_net.services.activity_trace import _org_tree
    return _org_tree(org)


def _poskos(orgs):
    return frappe.get_all("RN Posko", filters={"organization": ["in", list(orgs)]},
                          fields=["name", "title", "organization", "posko_type"], order_by="title asc",
                          limit_page_length=1000)


def _clean(t):
    return (t or "").replace("[SIMULASI] ", "").strip()


def _set_tugas(actor, user_account, tugas, poskos, tree_poskos):
    """Pasang penugasan: posko yang dipilih = approved (peran sesuai tugas); penugasan lain di pohon organisasi
    ini dicabut (posko organisasi lain tidak disentuh)."""
    role = TUGAS[tugas]["assignment_role"]
    rows = frappe.get_all("RN Posko Assignment", filters={"user_account": user_account},
                          fields=["name", "posko", "status", "assignment_role"], limit_page_length=500)
    ada = {r.posko: r for r in rows}
    for p in poskos:
        r = ada.get(p)
        if r:
            frappe.db.set_value("RN Posko Assignment", r.name,
                                {"status": "approved", "assignment_role": role, "approved_by": actor.get("name") if actor else None})
        else:
            a = frappe.new_doc("RN Posko Assignment")
            a.user_account, a.posko, a.assignment_role, a.status = user_account, p, role, "approved"
            a.approved_by = actor.get("name") if actor else None
            a.insert(ignore_permissions=True)
    for r in rows:
        if r.posko in tree_poskos and r.posko not in poskos and r.status == "approved":
            frappe.db.set_value("RN Posko Assignment", r.name, "status", "revoked")
    # posko utama akun: operator satu posko -> posko itu; lainnya -> posko pertama (halaman awal setelah login)
    frappe.db.set_value("RN User Account", user_account, "posko", poskos[0])


def _validate(organization, tugas, poskos):
    allowed = {p.name for p in _poskos(_tree(organization))}
    try:
        return check_tugas(tugas, parse_poskos(poskos), allowed) + (allowed,)
    except ValueError as e:
        frappe.throw(str(e))


# ---------------------------------------------------------------- endpoint

@frappe.whitelist()
def member_task_options(organization):
    """Pilihan formulir + daftar anggota beserta tugasnya (pemilik/wakil saja)."""
    actor = _actor()
    _require_pusat(actor, organization)
    orgs = _tree(organization)
    otitle = {o.name: _clean(o.title) for o in frappe.get_all("RN Organization", filters={"name": ["in", list(orgs)]},
                                                              fields=["name", "title"])}
    pos = _poskos(orgs)
    ptitle = {p.name: _clean(p.title) for p in pos}
    mem = frappe.get_all("RN Organization Membership",
                         filters={"organization": ["in", list(orgs)], "status": "approved"},
                         fields=["user_account", "organization", "membership_role", "staff_area"], limit_page_length=1000)
    acc_names = list({m.user_account for m in mem if m.user_account})
    acc = {a.name: a for a in frappe.get_all("RN User Account", filters={"name": ["in", acc_names or ["-"]]},
                                              fields=["name", "title", "email", "status"], limit_page_length=1000)}
    asg = {}
    for a in frappe.get_all("RN Posko Assignment", filters={"user_account": ["in", acc_names or ["-"]], "status": "approved",
                                                            "posko": ["in", list(ptitle) or ["-"]]},
                            fields=["user_account", "posko", "assignment_role"], limit_page_length=3000):
        asg.setdefault(a.user_account, []).append({"posko": a.posko, "title": ptitle.get(a.posko, a.posko),
                                                   "role": a.assignment_role})
    anggota = []
    for m in mem:
        a = acc.get(m.user_account)
        if not a or a.status not in ("active", None, ""):
            continue
        tugas = asg.get(m.user_account, [])
        jenis = ("koordinator" if any(t["role"] == "coordinator" for t in tugas) else
                 "mobile" if len(tugas) > 1 else "operator" if tugas else "")
        anggota.append({"id": a.name, "nama": _clean(a.title), "login": a.email, "organisasi": otitle.get(m.organization),
                        "peran_org": m.membership_role, "jabatan": m.staff_area or "", "tugas": jenis, "posko": tugas})
    anggota.sort(key=lambda x: (x["tugas"] == "", x["nama"].lower()))
    return {
        "organisasi": [{"id": o, "title": otitle.get(o, o)} for o in sorted(orgs, key=lambda o: (o != organization, otitle.get(o, o)))],
        "posko": [{"id": p.name, "title": ptitle[p.name], "organisasi": otitle.get(p.organization), "jenis": p.posko_type} for p in pos],
        "tugas": [{"id": k, "label": v["label"]} for k, v in TUGAS.items()],
        "jabatan_koordinator": list(JABATAN_KOORDINATOR),
        "anggota": anggota,
    }


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=60, seconds=3600)
def create_member(organization, full_name, tugas="operator", poskos=None, email=None, password=None, phone=None,
                  jabatan=None, member_organization=None):
    """Buat akun anggota siap pakai: user + RN User Account aktif + keanggotaan disetujui (identitas dikonfirmasi
    pusat) + penugasan posko. Tanpa password -> password sementara dibuat dan dikembalikan SEKALI."""
    from rescue_net.api_auth import _check_password_strength
    from rescue_net.command import generate_password
    actor = _actor()
    _require_pusat(actor, organization)
    tugas, poskos, allowed = _validate(organization, tugas, poskos)
    member_org = member_organization or organization
    if member_org not in _tree(organization):
        frappe.throw("Organisasi anggota harus organisasi ini atau organisasi di bawahnya.")
    full_name = re.sub(r"\s+", " ", (full_name or "").strip())
    if len(full_name) < 3:
        frappe.throw("Nama lengkap wajib diisi.")
    email = (email or "").strip().lower() or login_email(full_name)
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        frappe.throw("Format email tidak valid.")
    if frappe.db.exists("User", email):
        frappe.throw("Email sudah terdaftar. Bila orangnya sudah punya akun, minta ia bergabung ke organisasi lalu "
                     "tugaskan dari daftar anggota.")
    temporary = None
    if (password or "").strip():
        _check_password_strength(password)
    else:
        password = temporary = generate_password()
    phone = (phone or "").strip() or None
    parts = full_name.split(" ", 1)
    user = frappe.get_doc({"doctype": "User", "email": email, "first_name": parts[0],
                           "last_name": parts[1] if len(parts) > 1 else "", "mobile_no": phone,
                           "send_welcome_email": 0, "user_type": "Website User", "new_password": password})
    user.flags.ignore_permissions = True
    user.insert(ignore_permissions=True)
    account = frappe.get_doc({"doctype": "RN User Account", "frappe_user": user.name, "title": full_name,
                              "username": email.split("@")[0], "email": email, "phone": phone,
                              "role": "posko_operator", "requested_role": "", "role_request_status": "approved",
                              "organization": member_org, "posko": poskos[0], "status": "active",
                              "consent_verification": 0})
    account.flags.ignore_permissions = True
    account.insert(ignore_permissions=True)
    m = frappe.new_doc("RN Organization Membership")
    m.user_account, m.organization, m.membership_role, m.status = account.name, member_org, "member", "approved"
    m.requested_at = m.approved_at = now_datetime()
    m.member_verified = 1
    m.staff_area = staff_area(tugas, jabatan)
    m.decision_note = "Akun dibuat langsung oleh pusat komando (%s)." % ((actor.get("title") if actor else None) or frappe.session.user)
    m.insert(ignore_permissions=True)
    _set_tugas(actor, account.name, tugas, poskos, allowed)
    return {"user_account": account.name, "nama": full_name, "login": email, "temporary_password": temporary,
            "tugas": TUGAS[tugas]["label"], "jabatan": m.staff_area, "posko": poskos}


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=120, seconds=3600)
def set_member_task(organization, user_account, tugas="operator", poskos=None, jabatan=None):
    """Ubah tugas anggota yang sudah ada (operator / petugas mobile / koordinator) dan posko yang dipegangnya."""
    actor = _actor()
    _require_pusat(actor, organization)
    tugas, poskos, allowed = _validate(organization, tugas, poskos)
    orgs = _tree(organization)
    m = frappe.get_all("RN Organization Membership", filters={"user_account": user_account, "status": "approved",
                                                              "organization": ["in", list(orgs)]},
                       fields=["name", "membership_role"], limit_page_length=1)
    if not m:
        frappe.throw("Orang ini belum menjadi anggota yang disetujui di organisasi ini.")
    _set_tugas(actor, user_account, tugas, poskos, allowed)
    if m[0].membership_role == "member" or jabatan:
        frappe.db.set_value("RN Organization Membership", m[0].name, "staff_area", staff_area(tugas, jabatan))
    from rescue_net.services import inbox as _ib
    _ib.notify_account(user_account, "Tugas Anda diperbarui: %s di %d posko. Buka halaman posko untuk mulai bekerja."
                       % (TUGAS[tugas]["label"] if tugas != "koordinator" else staff_area(tugas, jabatan), len(poskos)))
    return {"user_account": user_account, "tugas": TUGAS[tugas]["label"], "posko": poskos}
