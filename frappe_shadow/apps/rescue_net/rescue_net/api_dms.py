"""Menu khusus DMS (Edisi Instansi) - penyimpanan sementara di RN.

Keputusan owner 22 Nov 2026: 36 menu disetujui, data disimpan dulu di RN, nama instansi asli dipakai.
Nanti dipindah ke backend instansi dan ditukar lewat federasi (docs/RANCANGAN-BACKEND-NODE-DAN-FEDERASI.md).

Aturan akses (selalu di server, menu di layar bukan kontrol keamanan):
- Hanya anggota disetujui dari organisasi TERTUTUP; tamu dan organisasi terbuka ditolak.
- Menu harus termasuk template organisasi: instansi == template, atau "bersama", atau template ada di template_tambahan.
- Klasifikasi RAHASIA hanya untuk owner/deputy organisasi (dan System Manager).
- Isian divalidasi terhadap definisi menu (dms/menus.json): field dikenal saja, wajib, angka, tanggal, waktu, pilihan.
"""
import json
import re
from functools import lru_cache
from pathlib import Path

import frappe
from frappe.utils import cint

from rescue_net.access_policy import approved_member, is_system_manager, rn_actor

DOCTYPE = "RN DMS Record"
SECRET = "RAHASIA"
SECRET_ROLES = ("owner", "deputy")
MAX_TEXT = 2000
MAX_SHORT = 280

# Permintaan bantuan antarinstansi (owner 12 Des 2026, DMS Tahap 1): menu dengan "alur": "antarinstansi"
# dikirim ke organisasi tertutup tujuan. Kunci di bawah diisi server, bukan dari formulir.
REQUEST_FLOW = "antarinstansi"
SERVER_KEYS = ("instansi_peminta", "peminta_org", "tujuan_org", "status", "tanggapan", "riwayat")
TARGET_STATUSES = ("Disetujui", "Ditolak", "Dalam Perjalanan", "Selesai")
REQUESTER_STATUSES = ("Selesai", "Dibatalkan")
FINAL_STATUSES = ("Ditolak", "Selesai", "Dibatalkan")
MANAGER_ROLES = ("owner", "deputy")
MAX_HISTORY = 30


@lru_cache(maxsize=1)
def _catalog():
    menus = json.loads(Path(__file__).with_name("dms").joinpath("menus.json").read_text(encoding="utf-8"))
    return {m["id"]: m for m in menus}


def _menu(menu_id):
    menu = _catalog().get((menu_id or "").strip())
    if not menu:
        frappe.throw("Menu DMS tidak dikenal.")
    return menu


def _allowed(menu, template):
    return (menu["instansi"] == "bersama" or menu["instansi"] == template
            or template in (menu.get("template_tambahan") or []))


def _org_context(actor, organization):
    """Organisasi tertutup yang dipakai + template + peran anggota."""
    if not organization:
        from rescue_net.api_org_profile import my_operation_template
        organization = my_operation_template().get("organization")
    if not organization or not frappe.db.exists("RN Organization", organization):
        frappe.throw("Pilih organisasi tertutup Anda.", frappe.PermissionError)
    org = frappe.db.get_value("RN Organization", organization, ["name", "privacy_mode", "operation_template"], as_dict=True)
    manager = is_system_manager()
    if not manager and not approved_member(actor.name, organization):
        frappe.throw("Anda bukan anggota organisasi ini.", frappe.PermissionError)
    if org.privacy_mode != "closed":
        frappe.throw("Menu DMS hanya untuk organisasi tertutup.", frappe.PermissionError)
    role = None
    if not manager:
        role = frappe.db.get_value("RN Organization Membership",
                                   {"user_account": actor.name, "organization": organization, "status": "approved"},
                                   "membership_role")
    return org, (org.operation_template or "umum"), manager, role


def _check_menu(menu, template, manager, role):
    if not _allowed(menu, template):
        frappe.throw("Menu ini di luar template operasi organisasi Anda.", frappe.PermissionError)
    if menu["klasifikasi"] == SECRET and not manager and role not in SECRET_ROLES:
        frappe.throw("Data RAHASIA hanya untuk pemilik/wakil organisasi.", frappe.PermissionError)


_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_TIME = re.compile(r"^\d{2}:\d{2}(:\d{2})?$")


def _agency(value, own_org):
    """Organisasi tujuan permintaan: organisasi TERTUTUP lain yang ada."""
    if not isinstance(value, str) or not value.strip():
        frappe.throw("Pilih instansi tujuan.")
    row = frappe.db.get_value("RN Organization", value.strip(), ["name", "title", "privacy_mode"], as_dict=True)
    if not row or row.privacy_mode != "closed":
        frappe.throw("Instansi tujuan tidak ditemukan.")
    if own_org and row.name == own_org:
        frappe.throw("Instansi tujuan tidak boleh organisasi Anda sendiri.")
    return row


def _clean(menu, data, own_org=None):
    if isinstance(data, str):
        try:
            data = json.loads(data)
        except ValueError:
            frappe.throw("Isian harus berupa objek JSON.")
    if not isinstance(data, dict):
        frappe.throw("Isian harus berupa objek JSON.")
    fields = {f["id"]: f for f in menu["isian"]}
    unknown = set(data) - set(fields)
    if unknown:
        frappe.throw("Isian tidak dikenal: " + ", ".join(sorted(unknown)[:5]))
    out = {}
    for fid, f in fields.items():
        value = data.get(fid)
        if isinstance(value, str):
            value = value.strip()
        if value in (None, ""):
            if f.get("wajib"):
                frappe.throw(f"Isian wajib: {f['label']}")
            continue
        kind = f.get("jenis")
        if kind == "angka":
            try:
                value = float(value)
            except (TypeError, ValueError):
                frappe.throw(f"{f['label']} harus angka.")
            if value != value or abs(value) > 1e12:
                frappe.throw(f"{f['label']} di luar batas.")
            value = int(value) if value == int(value) else value
        elif kind == "tanggal":
            if not isinstance(value, str) or not _DATE.match(value):
                frappe.throw(f"{f['label']} harus tanggal (YYYY-MM-DD).")
        elif kind == "waktu":
            if not isinstance(value, str) or not _TIME.match(value):
                frappe.throw(f"{f['label']} harus jam (HH:MM).")
        elif kind == "pilihan":
            if value not in (f.get("pilihan") or []):
                frappe.throw(f"{f['label']}: pilihan tidak valid.")
        elif kind == "ya_tidak":
            if value not in ("Ya", "Tidak"):
                frappe.throw(f"{f['label']}: pilih Ya atau Tidak.")
        elif kind == "instansi":
            value = _agency(value, own_org).name
        else:
            if not isinstance(value, str):
                frappe.throw(f"{f['label']} harus teks.")
            limit = MAX_TEXT if kind == "teks_panjang" else MAX_SHORT
            if len(value) > limit:
                frappe.throw(f"{f['label']} terlalu panjang (maks {limit} huruf).")
        out[fid] = value
    if not out:
        frappe.throw("Isian kosong.")
    return out


def _row(doc, org_name=None):
    row = {"name": doc.name, "menu_id": doc.menu_id, "organization": doc.organization,
           "classification": doc.classification, "disaster_event": doc.disaster_event, "status": doc.status,
           "data": json.loads(doc.data or "{}"), "modified": str(doc.modified), "creation": str(doc.creation)}
    if org_name:
        row["arah"] = "keluar" if doc.organization == org_name else "masuk"
    return row


def _is_flow(menu):
    return menu.get("alur") == REQUEST_FLOW


def _org_title(name):
    return frappe.db.get_value("RN Organization", name, "title") or name


def _history(data, org_name, status, note=None):
    entry = {"waktu": str(frappe.utils.now_datetime())[:19], "instansi": _org_title(org_name), "status": status}
    if note:
        entry["catatan"] = note
    data["riwayat"] = ([entry] + list(data.get("riwayat") or []))[:MAX_HISTORY]


def _incoming(menu_id, org_name, include_archived, limit):
    """Permintaan dari instansi lain yang ditujukan ke org_name (data JSON, kunci tujuan_org)."""
    filters = {"menu_id": menu_id, "organization": ["!=", org_name],
               "data": ["like", "%" + json.dumps(org_name, ensure_ascii=False) + "%"]}
    if not cint(include_archived):
        filters["status"] = "aktif"
    out = []
    for name in frappe.get_all(DOCTYPE, filters=filters, pluck="name", order_by="modified desc", limit_page_length=limit):
        doc = frappe.get_doc(DOCTYPE, name)
        if json.loads(doc.data or "{}").get("tujuan_org") == org_name:
            out.append(doc)
    return out


@frappe.whitelist(methods=["GET"])
def list_records(menu_id, organization=None, disaster_event=None, include_archived=0, limit=100):
    actor = rn_actor()
    menu = _menu(menu_id)
    org, template, manager, role = _org_context(actor, organization)
    _check_menu(menu, template, manager, role)
    filters = {"menu_id": menu["id"], "organization": org.name}
    if disaster_event:
        filters["disaster_event"] = disaster_event
    if not cint(include_archived):
        filters["status"] = "aktif"
    limit = max(1, min(cint(limit) or 100, 500))
    names = frappe.get_all(DOCTYPE, filters=filters, pluck="name", order_by="modified desc", limit_page_length=limit)
    docs = [frappe.get_doc(DOCTYPE, n) for n in names]
    if _is_flow(menu):
        docs = sorted(docs + _incoming(menu["id"], org.name, include_archived, limit),
                      key=lambda d: str(d.modified), reverse=True)[:limit]
        return {"menu_id": menu["id"], "organization": org.name, "template": template,
                "records": [_row(d, org.name) for d in docs]}
    return {"menu_id": menu["id"], "organization": org.name, "template": template,
            "records": [_row(d) for d in docs]}


@frappe.whitelist(methods=["POST"])
def save_record(menu_id, data, organization=None, disaster_event=None, name=None):
    actor = rn_actor()
    menu = _menu(menu_id)
    org, template, manager, role = _org_context(actor, organization)
    _check_menu(menu, template, manager, role)
    clean = _clean(menu, data, own_org=org.name)
    if disaster_event and not frappe.db.exists("RN Disaster Event", disaster_event):
        frappe.throw("Bencana tidak ditemukan.")
    previous = {}
    if name:
        doc = frappe.get_doc(DOCTYPE, name)
        if doc.organization != org.name or doc.menu_id != menu["id"]:
            frappe.throw("Catatan tidak ditemukan.", frappe.PermissionError)
        previous = json.loads(doc.data or "{}")
    else:
        doc = frappe.new_doc(DOCTYPE)
        doc.menu_id, doc.organization = menu["id"], org.name
        doc.created_by_account = actor.name
    target = None
    if _is_flow(menu):
        if previous and previous.get("status", "Diajukan") != "Diajukan":
            frappe.throw("Permintaan sudah ditanggapi instansi tujuan; tidak bisa diubah lagi.")
        target = clean["instansi_tujuan"]
        clean.update({k: previous[k] for k in SERVER_KEYS if k in previous})
        clean.update({"tujuan_org": target, "instansi_tujuan": _org_title(target),
                      "peminta_org": org.name, "instansi_peminta": _org_title(org.name), "status": "Diajukan"})
        if not previous:
            _history(clean, org.name, "Diajukan")
    doc.classification = menu["klasifikasi"]
    doc.disaster_event = disaster_event or doc.disaster_event
    doc.data = json.dumps(clean, ensure_ascii=False, sort_keys=True)
    doc.updated_by_account = actor.name
    doc.status = "aktif"
    doc.save(ignore_permissions=True)
    if target and not previous:
        from rescue_net.services.inbox import notify_org_managers
        notify_org_managers(target, "Permintaan bantuan dari " + clean["instansi_peminta"] + ": "
                            + str(clean.get("jenis_bantuan", "")) + " " + str(clean.get("jumlah", "")),
                            "dms-modul.html?asal=rn&menu=" + menu["id"], roles=MANAGER_ROLES)
    return _row(doc, org.name if target else None)


@frappe.whitelist(methods=["GET"])
def agency_options(organization=None):
    """Organisasi tertutup lain yang dapat dituju permintaan bantuan antarinstansi."""
    actor = rn_actor()
    org, _template, _manager, _role = _org_context(actor, organization)
    rows = frappe.get_all("RN Organization", filters={"privacy_mode": "closed", "name": ["!=", org.name]},
                          fields=["name", "title", "operation_template"], order_by="title asc", limit_page_length=500)
    return [{"name": r.name, "title": r.title, "template": r.operation_template or "umum"} for r in rows]


@frappe.whitelist(methods=["POST"])
def respond_request(name, status, note=None, organization=None):
    """Tanggapan atas permintaan antarinstansi.

    Instansi tujuan (pemilik/wakil): Disetujui, Ditolak, Dalam Perjalanan, Selesai.
    Instansi peminta (anggota): Selesai (bantuan diterima) atau Dibatalkan.
    Status akhir (Ditolak/Selesai/Dibatalkan) tidak bisa diubah lagi.
    """
    actor = rn_actor()
    doc = frappe.get_doc(DOCTYPE, name)
    menu = _menu(doc.menu_id)
    data = json.loads(doc.data or "{}")
    if not _is_flow(menu) or doc.status != "aktif":
        frappe.throw("Permintaan tidak ditemukan.", frappe.PermissionError)
    target = data.get("tujuan_org")
    if not organization:
        manager_now = is_system_manager()
        for candidate in (target, doc.organization):
            if candidate and (manager_now or approved_member(actor.name, candidate)):
                organization = candidate
                break
    if organization not in (target, doc.organization):
        frappe.throw("Anda bukan pihak dalam permintaan ini.", frappe.PermissionError)
    org, _template, manager, role = _org_context(actor, organization)
    status = (status or "").strip()
    current = data.get("status") or "Diajukan"
    if current in FINAL_STATUSES:
        frappe.throw("Permintaan sudah " + current + "; status tidak bisa diubah lagi.")
    if org.name == target:
        if status not in TARGET_STATUSES:
            frappe.throw("Status tanggapan tidak valid.")
        if not manager and role not in MANAGER_ROLES:
            frappe.throw("Hanya pengurus (pemilik/wakil) instansi tujuan yang dapat menanggapi.", frappe.PermissionError)
        if current == "Diajukan" and status not in ("Disetujui", "Ditolak"):
            frappe.throw("Setujui atau tolak permintaan lebih dulu.")
        other = doc.organization
    else:
        if status not in REQUESTER_STATUSES:
            frappe.throw("Instansi peminta hanya dapat menandai Selesai atau Dibatalkan.")
        if status == "Selesai" and current not in ("Disetujui", "Dalam Perjalanan"):
            frappe.throw("Permintaan belum disetujui instansi tujuan.")
        other = target
    note = (note or "").strip()
    if len(note) > MAX_TEXT:
        frappe.throw(f"Catatan terlalu panjang (maks {MAX_TEXT} huruf).")
    data["status"] = status
    if note and org.name == target:
        data["tanggapan"] = note
    _history(data, org.name, status, note or None)
    doc.data = json.dumps(data, ensure_ascii=False, sort_keys=True)
    doc.updated_by_account = actor.name
    doc.save(ignore_permissions=True)
    from rescue_net.services.inbox import notify_org_managers
    notify_org_managers(other, "Permintaan bantuan " + str(data.get("jenis_bantuan", "")) + ": " + status
                        + " oleh " + _org_title(org.name), "dms-modul.html?asal=rn&menu=" + menu["id"])
    return _row(doc, org.name)


@frappe.whitelist(methods=["POST"])
def archive_record(name, organization=None):
    actor = rn_actor()
    doc = frappe.get_doc(DOCTYPE, name)
    org, template, manager, role = _org_context(actor, organization or doc.organization)
    if doc.organization != org.name:
        frappe.throw("Catatan tidak ditemukan.", frappe.PermissionError)
    _check_menu(_menu(doc.menu_id), template, manager, role)
    doc.status = "arsip"
    doc.updated_by_account = actor.name
    doc.save(ignore_permissions=True)
    return {"name": doc.name, "status": doc.status}


# Struktur menu DMS bagian B (owner 14 Des 2026): "grouping posko yang dibuka ke publik". Baca saja; saklar
# Publik/Tertutup tetap lewat api_privacy.update_posko (cek izin + alur persetujuan pusat ada di sana).
_POSKO_FIELDS = ("name", "title", "posko_type", "operational_status", "disaster_event", "address",
                 "rn_fn_logistics", "rn_fn_shelter", "rn_fn_kitchen", "public_detail", "public_participation",
                 "accept_volunteers", "accept_goods", "accept_donations", "accept_partners",
                 "public_service_access", "public_verified_badge", "modified")


@frappe.whitelist(methods=["GET"])
def org_public_poskos(organization=None):
    """Posko milik organisasi tertutup pemanggil + status publik efektif, untuk halaman Posko & Aktivitas Publik."""
    from rescue_net.access_policy import can_manage_posko, public_posko_allowed

    actor = rn_actor()
    org, _template, manager, role = _org_context(actor, organization)
    rows = frappe.get_all("RN Posko", filters={"organization": org.name}, fields=list(_POSKO_FIELDS),
                          order_by="title asc", limit_page_length=300)
    events = {}
    for ev in {r.disaster_event for r in rows if r.disaster_event}:
        events[ev] = frappe.db.get_value("RN Disaster Event", ev, "title") or ev
    poskos = []
    for r in rows:
        functions = [k for k, f in (("logistics", "rn_fn_logistics"), ("shelter", "rn_fn_shelter"),
                                    ("kitchen", "rn_fn_kitchen")) if cint(r.get(f))]
        poskos.append({
            "posko": r.name, "title": r.title or r.name, "posko_type": r.posko_type or "",
            "functions": functions, "status": r.operational_status or "", "address": r.address or "",
            "disaster_event": r.disaster_event or "", "event_title": events.get(r.disaster_event, ""),
            "public_detail": r.public_detail or "inherit", "publik": bool(public_posko_allowed(r.name)),
            "public_participation": cint(r.public_participation), "accept_volunteers": cint(r.accept_volunteers),
            "accept_goods": cint(r.accept_goods), "accept_donations": cint(r.accept_donations),
            "accept_partners": cint(r.accept_partners), "public_service_access": cint(r.public_service_access),
            "verified": cint(r.public_verified_badge), "updated": str(r.modified or ""),
            "can_manage": bool(manager or can_manage_posko(actor, r.name)),
        })
    return {
        "organization": org.name,
        "org_title": _org_title(org.name),
        "allow_public_choice": cint(frappe.db.get_value("RN Organization", org.name, "allow_posko_public_choice")),
        "org_manager": bool(manager or role in MANAGER_ROLES),
        "poskos": poskos,
    }


# Struktur menu DMS bagian C (owner 14 Des 2026): menu per posko yang dibuka ke publik. Satu bacaan gabungan
# C1-C7 untuk SATU posko milik organisasi tertutup pemanggil. Hanya baca; ubahan tetap lewat endpoint asal
# (api_public_needs.set_public_notes, api_privacy.update_posko). Data pelapor (nama/HP/email) tidak dikirim.
_OPEN_NEEDS = ("open", "in_progress", "needs_review")
_URGENCY_ORDER = {"critical": 0, "urgent": 1, "high": 2, "medium": 3, "normal": 4, "low": 5}


def _own_posko(posko, organization):
    actor = rn_actor()
    if not posko or not frappe.db.exists("RN Posko", posko):
        frappe.throw("Posko tidak ditemukan.", frappe.DoesNotExistError)
    org, _template, manager, role = _org_context(actor, organization
                                                 or frappe.db.get_value("RN Posko", posko, "organization"))
    if frappe.db.get_value("RN Posko", posko, "organization") != org.name:
        frappe.throw("Posko ini bukan milik organisasi Anda.", frappe.PermissionError)
    return actor, org, manager, role


def _like(text):
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@frappe.whitelist(methods=["GET"])
def org_posko_menu(posko, organization=None):
    from rescue_net.access_policy import can_manage_posko, public_posko_allowed
    from rescue_net.api_public_needs import _can_edit_notes

    actor, org, manager, role = _own_posko(posko, organization)
    p = frappe.get_doc("RN Posko", posko)
    now = frappe.utils.now_datetime()
    ev = p.disaster_event or ""
    functions = [k for k, f in (("logistics", "rn_fn_logistics"), ("shelter", "rn_fn_shelter"),
                                ("kitchen", "rn_fn_kitchen")) if cint(p.get(f))]

    # C1 Info layanan
    shelter = frappe.get_all("RN Shelter Occupancy", filters={"posko": posko},
                             fields=["capacity_total", "current_occupancy", "families_count", "observed_at"],
                             order_by="observed_at desc, modified desc", limit_page_length=1)
    porsi = sum(cint(r.portions) for r in frappe.get_all(
        "RN Kitchen Production", filters={"posko": posko, "production_time": [">=", frappe.utils.getdate(now)]},
        fields=["portions"], limit_page_length=500))
    info = {
        "title": p.title or p.name, "posko_type": p.posko_type or "", "functions": functions,
        "status": p.operational_status or "", "address": p.address or "",
        "wilayah": ", ".join(x for x in (p.village_name, p.district_name, p.city_name, p.province_name) if x),
        "latitude": p.latitude, "longitude": p.longitude,
        "active_from": str(p.active_from or ""), "active_until": str(p.active_until or ""),
        "facilities": p.facilities or "",
        "officer_name": p.officer_in_charge_name or "", "officer_role": p.officer_in_charge_role or "",
        "contact": p.officer_in_charge_whatsapp or p.officer_in_charge_phone or "",
        "emergency_contact": p.emergency_contact or "",
        "beneficiaries": cint(p.rn_beneficiary_count),
        "capacity": cint(shelter[0].capacity_total) if shelter else 0,
        "occupancy": cint(shelter[0].current_occupancy) if shelter else 0,
        "families": cint(shelter[0].families_count) if shelter else 0,
        "occupancy_at": str(shelter[0].observed_at or "") if shelter else "",
        "portions_today": porsi,
        "verified": cint(p.public_verified_badge),
    }

    # C2 Kebutuhan & bantuan
    needs = frappe.get_all("RN Logistic Need", filters={"posko": posko, "need_status": ["in", list(_OPEN_NEEDS)]},
                           fields=["name", "item_name", "title", "quantity", "unit", "urgency", "need_status",
                                   "needed_before", "modified"],
                           order_by="modified desc", limit_page_length=200)
    needs.sort(key=lambda n: (_URGENCY_ORDER.get((n.urgency or "").lower(), 9), str(n.needed_before or "9999")))
    kebutuhan = {
        "open_count": len(needs),
        "urgent_count": sum(1 for n in needs if (n.urgency or "").lower() in ("critical", "urgent")),
        "items": [{"item": n.item_name or n.title or n.name, "quantity": n.quantity, "unit": n.unit or "",
                   "urgency": n.urgency or "", "status": n.need_status or "",
                   "needed_before": str(n.needed_before or "")} for n in needs[:15]],
        "not_needed": p.public_not_needed or "", "not_accepted_packaging": p.public_not_accepted_packaging or "",
        "notes_updated": str(p.public_notes_updated or ""),
        "accept_goods": cint(p.accept_goods), "accept_donations": cint(p.accept_donations),
        "can_edit_notes": bool(_can_edit_notes(actor, posko)),
    }

    # C3 Layanan warga, C4 Ajakan relawan
    layanan = {"public_service_access": cint(p.public_service_access), "functions": functions,
               "posko_type": p.posko_type or ""}
    relawan_needs = []
    if ev:
        relawan_needs = frappe.get_all(
            "RN Recovery Volunteer Need", filters={"disaster_event": ev, "need_status": "open"},
            fields=["role_needed", "people_needed", "date_from", "date_to", "location", "requirements"],
            order_by="modified desc", limit_page_length=10)
    relawan = {"public_participation": cint(p.public_participation), "accept_volunteers": cint(p.accept_volunteers),
               "accept_partners": cint(p.accept_partners),
               "event_needs": [{k: str(v or "") if k in ("date_from", "date_to") else v for k, v in r.items()}
                               for r in relawan_needs]}

    # C5 Pengumuman resmi: status bencana + peringatan dini BMKG yang menyebut posko ini
    pengumuman = {"event": None, "warnings": []}
    if ev:
        e = frappe.db.get_value("RN Disaster Event", ev, ["name", "title", "event_status", "severity", "event_type",
                                                         "location_summary", "started_at", "is_drill"], as_dict=True)
        if e:
            pengumuman["event"] = {"event": e.name, "title": e.title, "status": e.event_status or "",
                                   "severity": e.severity or "", "type": e.event_type or "",
                                   "location": e.location_summary or "", "started_at": str(e.started_at or ""),
                                   "drill": cint(e.is_drill)}
    warns = frappe.get_all("RN Early Warning",
                           filters={"nearby_poskos": ["like", '%%"posko": "%s"%%' % _like(posko)],
                                    "status": ["!=", "dismissed"], "expires_at": [">", now]},
                           fields=["title", "kind", "severity", "area_desc", "potential", "issued_at",
                                   "expires_at", "nearby_poskos"],
                           order_by="issued_at desc", limit_page_length=5)
    for w in warns:
        km = next((x.get("km") for x in json.loads(w.nearby_poskos or "[]") if x.get("posko") == posko), None)
        pengumuman["warnings"].append({"title": w.title, "kind": w.kind, "severity": w.severity or "",
                                       "area": w.area_desc or "", "potential": w.potential or "",
                                       "issued_at": str(w.issued_at or ""), "expires_at": str(w.expires_at or ""),
                                       "km": km})

    # C6 Laporan masyarakat ke posko ini + tanggapan terakhir (tanpa identitas pelapor)
    reports = frappe.get_all("RN Community Report", filters={"posko": posko},
                             fields=["name", "title", "report_type", "priority", "status", "location_text",
                                     "affected_people_count", "creation"],
                             order_by="creation desc", limit_page_length=10)
    laporan_total = frappe.db.count("RN Community Report", {"posko": posko})
    laporan = []
    for r in reports:
        upd = frappe.get_all("RN Community Report Update", filters={"report": r.name},
                             fields=["update_type", "body", "author_role", "posted_at"],
                             order_by="posted_at desc", limit_page_length=1)
        laporan.append({"report": r.name, "title": r.title or "", "type": r.report_type or "",
                        "priority": r.priority or "", "status": r.status or "",
                        "location": r.location_text or "", "affected": cint(r.affected_people_count),
                        "created": str(r.creation or ""),
                        "reply": ({"type": upd[0].update_type, "body": (upd[0].body or "")[:300],
                                   "role": upd[0].author_role or "", "at": str(upd[0].posted_at or "")}
                                  if upd else None)})

    # C7 Bukti lapangan
    bukti_rows = frappe.get_all("RN Operational Evidence", filters={"posko": posko},
                                fields=["evidence_type", "caption", "observed_at", "uploaded_at",
                                        "verification_status", "visibility_scope", "file_url"],
                                order_by="uploaded_at desc", limit_page_length=12)
    bukti = {"total": frappe.db.count("RN Operational Evidence", {"posko": posko}),
             "public_total": frappe.db.count("RN Operational Evidence", {"posko": posko, "visibility_scope": "public"}),
             "items": [{"type": b.evidence_type or "", "caption": b.caption or "",
                        "at": str(b.observed_at or b.uploaded_at or ""),
                        "verification": b.verification_status or "", "public": b.visibility_scope == "public",
                        "file_url": b.file_url or ""} for b in bukti_rows]}

    return {
        "posko": p.name, "organization": org.name, "org_title": _org_title(org.name),
        "disaster_event": ev, "publik": bool(public_posko_allowed(p.name)), "public_detail": p.public_detail or "inherit",
        "can_manage": bool(manager or role in MANAGER_ROLES or can_manage_posko(actor, p.name)),
        "info": info, "kebutuhan": kebutuhan, "layanan": layanan, "relawan": relawan,
        "pengumuman": pengumuman, "laporan": {"total": laporan_total, "items": laporan}, "bukti": bukti,
    }


# C8 aktivitas publik non-posko: hanya data RN yang SUDAH ada (putaran distribusi, program khusus/donasi,
# kiriman dapur umum). Layanan keliling & sosialisasi belum punya data sendiri -> usulan, butuh izin owner.
@frappe.whitelist(methods=["GET"])
def org_public_activities(organization=None):
    actor = rn_actor()
    org, _template, _manager, _role = _org_context(actor, organization)
    poskos = {r.name: r.title or r.name for r in frappe.get_all("RN Posko", filters={"organization": org.name},
                                                               fields=["name", "title"], limit_page_length=500)}
    names = list(poskos) or ["__none__"]
    rounds = frappe.get_all("RN Distribution Round", filters={"posko": ["in", names]},
                            fields=["title", "posko", "item_note", "round_status", "opens_at", "closes_at"],
                            order_by="opens_at desc", limit_page_length=20)
    programs = frappe.get_all("RN Donor Program",
                              filters={"owner_type": "organization", "owner_id": org.name,
                                       "status": ["in", ["planned", "active"]]},
                              fields=["name", "program_name", "program_type", "status", "location", "target_location",
                                      "public_visibility", "start_date", "end_date"],
                              order_by="modified desc", limit_page_length=20)
    programs += frappe.get_all("RN Donor Program",
                               filters={"owner_type": "posko", "owner_id": ["in", names],
                                        "status": ["in", ["planned", "active"]]},
                               fields=["name", "program_name", "program_type", "status", "location", "target_location",
                                       "public_visibility", "start_date", "end_date"],
                               order_by="modified desc", limit_page_length=20)
    since = frappe.utils.add_days(frappe.utils.now_datetime(), -7)
    dapur = frappe.get_all("RN Kitchen Production",
                           filters={"posko": ["in", names], "target_distribution_location": ["is", "set"],
                                    "production_time": [">=", since]},
                           fields=["posko", "meal_name", "portions", "production_time", "target_distribution_location",
                                   "production_status"],
                           order_by="production_time desc", limit_page_length=20)
    s = lambda v: str(v or "")
    return {
        "organization": org.name, "org_title": _org_title(org.name),
        "distribusi": [{"title": r.title, "posko": r.posko, "posko_title": poskos.get(r.posko, r.posko),
                        "items": r.item_note or "", "status": r.round_status, "opens_at": s(r.opens_at),
                        "closes_at": s(r.closes_at)} for r in rounds],
        "program": [{"program": r.name, "title": r.program_name, "type": r.program_type or "", "status": r.status,
                     "location": r.target_location or r.location or "", "visibility": r.public_visibility or "",
                     "start": s(r.start_date), "end": s(r.end_date)} for r in programs],
        "dapur_keliling": [{"posko_title": poskos.get(r.posko, r.posko), "meal": r.meal_name or "",
                            "portions": cint(r.portions), "at": s(r.production_time),
                            "to": r.target_distribution_location, "status": r.production_status or ""} for r in dapur],
        "belum_ada_data": ["layanan keliling (klinik keliling)", "sosialisasi/edukasi"],
    }
