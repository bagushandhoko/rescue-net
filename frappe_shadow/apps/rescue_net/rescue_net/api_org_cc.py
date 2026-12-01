"""Control Centre Organisasi (owner 2026-12-01: "buatkan dashboard/control centre khusus organisasi,
sehingga admin-nya bisa pantau semua aktivitas khusus organisasinya").

Satu layar untuk pengurus organisasi (pemilik / wakil / staf yang disetujui, koordinator komunitas organisasi itu,
atau Super Admin) — mencakup organisasi itu + anak-anaknya (komando terpusat). Memakai ulang perhitungan
publik api_org_profile.org_profile (angka, posko, alur, program) dan pelacak aktivitas
services.activity_trace (anggota melihat rincian organisasi tertutupnya sendiri), lalu menambah data
internal: anggota menunggu persetujuan, kebutuhan terbuka, kiriman tertahan, laporan warga, relawan,
dan daftar "Perlu tindakan"."""

from collections import Counter

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import cint, flt, get_datetime, now_datetime

ORG = "RN Organization"
POSKO = "RN Posko"
ADMIN_ROLES = ("owner", "deputy", "staff")
SELESAI = ("received", "received_verified", "cancelled", "delivered", "completed")


def _actor():
    from rescue_net.access_policy import rn_actor
    return rn_actor(required=False)


def _boleh(actor, org):
    from rescue_net.access_policy import can_manage_organization, is_org_coordinator, is_system_manager
    if is_system_manager():
        return True
    if not actor or not actor.get("name"):
        return False
    if can_manage_organization(actor, org):
        return True
    if frappe.db.exists("RN Organization Membership", {"user_account": actor.get("name"), "organization": org,
                                                       "membership_role": ["in", ADMIN_ROLES], "status": "approved"}):
        return True
    return is_org_coordinator(actor) and actor.get("organization") == org


def _tree(org):
    from rescue_net.services.activity_trace import _org_tree
    return _org_tree(org)


def _jam(ts):
    try:
        return round((now_datetime() - get_datetime(ts)).total_seconds() / 3600, 1)
    except Exception:
        return None


def _bersih(t):
    return (t or "").replace("[SIMULASI] ", "").strip()


@frappe.whitelist()
@rate_limit(limit=120, seconds=60)
def my_orgs():
    """Organisasi yang boleh dipantau pengguna ini (untuk pilihan di layar)."""
    from rescue_net.access_policy import is_system_manager
    actor = _actor()
    if is_system_manager():
        rows = frappe.get_all(ORG, filters={"status": ["not in", ["rejected", "suspended"]]},
                              fields=["name", "title", "privacy_mode"], order_by="title asc", limit_page_length=500)
        return {"orgs": [{"id": r.name, "title": _bersih(r.title), "peran": "Super Admin",
                          "terbuka": (r.privacy_mode or "") == "open"} for r in rows], "super_admin": True}
    if not actor or not actor.get("name"):
        frappe.throw("Login dulu.", frappe.PermissionError)
    kandidat = {}
    for m in frappe.get_all("RN Organization Membership", filters={"user_account": actor.get("name"), "status": "approved",
                                                                   "membership_role": ["in", ADMIN_ROLES]},
                            fields=["organization", "membership_role"]):
        kandidat[m.organization] = {"owner": "Pemilik", "deputy": "Wakil", "staff": "Staf"}.get(m.membership_role, m.membership_role)
        for anak in _tree(m.organization) - {m.organization}:
            if _boleh(actor, anak):
                kandidat.setdefault(anak, "Komando pusat")
    if actor.get("organization") and actor.get("organization") not in kandidat and _boleh(actor, actor.get("organization")):
        kandidat[actor.get("organization")] = "Koordinator"
    rows = {r.name: r for r in frappe.get_all(ORG, filters={"name": ["in", list(kandidat) or [""]]},
                                              fields=["name", "title", "privacy_mode"])}
    return {"orgs": [{"id": n, "title": _bersih(rows[n].title), "peran": p, "terbuka": (rows[n].privacy_mode or "") == "open"}
                     for n, p in kandidat.items() if n in rows], "super_admin": False}


@frappe.whitelist()
@rate_limit(limit=120, seconds=60)
def dashboard(organization, disaster_event=None):
    actor = _actor()
    if not organization or not frappe.db.exists(ORG, organization):
        frappe.throw("Organisasi tidak ditemukan.")
    if not _boleh(actor, organization):
        frappe.throw("Hanya pengurus organisasi ini yang bisa membuka Control Centre Organisasi.", frappe.PermissionError)
    from rescue_net.api_org_profile import org_profile
    from rescue_net.services import activity_trace

    event = disaster_event or None
    pub = org_profile(organization, event)
    orgs = _tree(organization)
    org_title = {o.name: _bersih(o.title) for o in frappe.get_all(ORG, filters={"name": ["in", list(orgs)]},
                                                                  fields=["name", "title"])}

    pf = {"organization": ["in", list(orgs)]}
    if event:
        pf["disaster_event"] = event
    poskos = frappe.get_all(POSKO, filters=pf, fields=["name", "title", "posko_type", "organization", "operational_status",
                                                       "verification_status", "disaster_event", "city_name", "modified"],
                            limit_page_length=500)
    names = [p.name for p in poskos] or [""]
    ptitle = {p.name: _bersih(p.title) for p in poskos}

    # ---- anggota --------------------------------------------------------------------------------------------
    mem = frappe.get_all("RN Organization Membership", filters={"organization": ["in", list(orgs)]},
                         fields=["name", "user_account", "organization", "membership_role", "status", "requested_at",
                                 "approved_at", "creation"], order_by="creation desc", limit_page_length=2000)
    nama = {u.name: u.title or u.username for u in frappe.get_all("RN User Account",
                                                                  filters={"name": ["in", [m.user_account for m in mem] or [""]]},
                                                                  fields=["name", "title", "username"])}
    st_mem = Counter(m.status for m in mem)
    peran_mem = Counter(m.membership_role for m in mem if m.status == "approved")
    menunggu = [{"id": m.name, "nama": nama.get(m.user_account) or m.user_account, "peran": m.membership_role,
                 "organisasi": org_title.get(m.organization), "sejak": str(m.requested_at or m.creation)[:16],
                 "jam": _jam(m.requested_at or m.creation)} for m in mem if m.status == "pending"][:30]
    baru = [{"nama": nama.get(m.user_account) or m.user_account, "peran": m.membership_role,
             "waktu": str(m.approved_at or m.creation)[:16]} for m in mem if m.status == "approved"][:8]

    # ---- relawan, kebutuhan, kiriman, laporan ------------------------------------------------------------------
    rel = Counter(r.assignment_status for r in frappe.get_all(
        "RN Volunteer Assignment", filters={"posko": ["in", names]}, fields=["assignment_status"], limit_page_length=0))
    needs = frappe.get_all("RN Logistic Need", filters={"posko": ["in", names], "need_status": ["in", ["open", "needs_review"]]},
                           fields=["name", "posko", "item_name", "quantity", "unit", "need_status", "creation"],
                           order_by="creation asc", limit_page_length=500)
    flows = frappe.get_all("RN Distribution Flow", filters=[["flow_status", "not in", list(SELESAI)]],
                           or_filters=[["source_posko", "in", names], ["destination_posko", "in", names]],
                           fields=["name", "source_posko", "destination_posko", "item_name", "quantity", "unit",
                                   "flow_status", "modified"], order_by="modified asc", limit_page_length=500)
    rep_rows = frappe.get_all("RN Community Report", filters={"posko": ["in", names]},
                              fields=["name", "posko", "status", "creation"], order_by="creation desc", limit_page_length=2000)
    rep = Counter(r.status for r in rep_rows)
    rep_tunggu = [r for r in rep_rows if r.status in ("submitted", "pending_verification")]

    # ---- per posko ----------------------------------------------------------------------------------------------
    need_by = Counter(n.posko for n in needs)
    flow_by = Counter()
    for f in flows:
        for p in {f.source_posko, f.destination_posko}:
            if p in ptitle:
                flow_by[p] += 1
    pub_rows = {r["id"]: r for r in (pub.get("poskos") or [])}
    tabel = []
    for p in sorted(poskos, key=lambda x: ({"critical": 0, "urgent": 1}.get(x.operational_status or "", 2), ptitle[x.name])):
        r = pub_rows.get(p.name, {})
        tabel.append({"id": p.name, "title": ptitle[p.name], "type": p.posko_type, "type_label": r.get("type_label") or p.posko_type,
                      "organisasi": org_title.get(p.organization), "status": p.operational_status or "active",
                      "verifikasi": p.verification_status or "self_reported", "kota": p.city_name or "",
                      "kebutuhan": need_by.get(p.name, 0), "kiriman_jalan": flow_by.get(p.name, 0),
                      "metrics": r.get("metrics") or {}, "href": (r.get("href") or "posko-detail.html") + "?id=" + p.name
                      + (("&event=" + (event or p.disaster_event or "")) if (event or p.disaster_event) else ""),
                      "update_jam": _jam(p.modified)})

    # ---- perlu tindakan -------------------------------------------------------------------------------------------
    aksi = []
    if menunggu:
        aksi.append({"level": "kuning", "teks": f"{len(menunggu)} permohonan anggota menunggu persetujuan",
                     "href": "koordinasi-organisasi.html#anggota"})
    for p in poskos:
        if (p.operational_status or "") in ("critical", "urgent"):
            aksi.append({"level": "merah" if p.operational_status == "critical" else "kuning",
                         "teks": f"Posko {ptitle[p.name]} berstatus {p.operational_status.upper()}",
                         "href": next((t["href"] for t in tabel if t["id"] == p.name), "#")})
    lama = [f for f in flows if (_jam(f.modified) or 0) > 48]
    if lama:
        aksi.append({"level": "kuning", "teks": f"{len(lama)} kiriman logistik belum selesai lebih dari 48 jam",
                     "href": "lacak-logistik.html"})
    tua = [n for n in needs if (_jam(n.creation) or 0) > 72]
    if tua:
        aksi.append({"level": "kuning", "teks": f"{len(tua)} kebutuhan terbuka lebih dari 3 hari", "href": "#cc-kebutuhan"})
    if rep_tunggu:
        aksi.append({"level": "biru", "teks": f"{len(rep_tunggu)} laporan warga di posko organisasi belum diverifikasi",
                     "href": "laporan-masyarakat.html"})
    belum_v = [p for p in poskos if (p.verification_status or "self_reported") == "self_reported"]
    if belum_v:
        aksi.append({"level": "biru", "teks": f"{len(belum_v)} posko masih 'self reported' (belum terverifikasi)",
                     "href": "kelola-posko.html"})

    # ---- aktivitas (rincian, anggota boleh lihat organisasi tertutupnya) ---------------------------------------------
    ev_list = sorted({p.disaster_event for p in poskos if p.disaster_event})
    if event:
        ev_list = [event]
    items, sums = [], Counter()
    for ev in ev_list[:12]:
        try:
            out = activity_trace.collect(ev, "organisasi", organization, limit=60)
        except Exception:
            continue
        evt = frappe.db.get_value("RN Disaster Event", ev, "title") or ev
        for it in out.get("items") or []:
            it["bencana"] = _bersih(evt)
            items.append(it)
        for c in out.get("counts") or []:
            sums[c.get("label") or c.get("jenis")] += cint(c.get("n"))
    items.sort(key=lambda x: x.get("waktu") or "", reverse=True)
    events = [{"id": e.name, "title": _bersih(e.title), "status": e.event_status}
              for e in frappe.get_all("RN Disaster Event", filters={"name": ["in", sorted({p.disaster_event for p in frappe.get_all(
                  POSKO, filters={"organization": ["in", list(orgs)]}, fields=["disaster_event"], limit_page_length=1000)
                  if p.disaster_event}) or [""]]}, fields=["name", "title", "event_status"], order_by="creation desc")]

    root = frappe.db.get_value(ORG, organization, ["title", "privacy_mode", "verification_status", "status",
                                                   "organization_type", "contact_person"], as_dict=True)
    return {
        "organisasi": {"id": organization, "title": _bersih(root.title), "terbuka": (root.privacy_mode or "") == "open",
                       "verifikasi": root.verification_status, "status": root.status, "jenis": root.organization_type,
                       "anak": [{"id": n, "title": t} for n, t in org_title.items() if n != organization]},
        "disaster_event": event, "events": events,
        "ringkasan": dict(pub.get("totals") or {}, **{
            "anggota_disetujui": st_mem.get("approved", 0), "anggota_menunggu": st_mem.get("pending", 0),
            "relawan_aktif": sum(v for k, v in rel.items() if k in ("accepted", "checked_in", "in_progress")),
            "relawan_selesai": rel.get("completed", 0), "kiriman_berjalan": len(flows),
            "laporan_warga": len(rep_rows), "laporan_menunggu": len(rep_tunggu),
            "posko_kritis": sum(1 for p in poskos if (p.operational_status or "") in ("critical", "urgent"))}),
        "anggota": {"per_status": dict(st_mem), "per_peran": dict(peran_mem), "menunggu": menunggu, "baru": baru},
        "relawan": dict(rel),
        "laporan": dict(rep),
        "kebutuhan": [{"posko": ptitle.get(n.posko), "barang": n.item_name, "jumlah": flt(n.quantity), "satuan": n.unit,
                       "status": n.need_status, "umur_jam": _jam(n.creation)} for n in needs[:40]],
        "kiriman": [{"dari": ptitle.get(f.source_posko) or "Luar organisasi / donatur",
                     "ke": ptitle.get(f.destination_posko) or "Luar organisasi", "barang": f.item_name,
                     "jumlah": flt(f.quantity), "satuan": f.unit, "status": f.flow_status,
                     "umur_jam": _jam(f.modified)} for f in flows[:40]],
        "posko": tabel, "peran_posko": [dict(r, metrics=dict(r.get("metrics") or {})) for r in (pub.get("roles") or [])] if isinstance(pub.get("roles"), list) else [dict(v, metrics=dict(v.get("metrics") or {})) for v in (pub.get("roles") or {}).values()],
        "program": pub.get("programs") or [],
        "perlu_tindakan": aksi,
        "aktivitas": items[:80], "aktivitas_per_jenis": dict(sums),
        "diperbarui": str(now_datetime())[:19],
    }
