"""Control Centre Organisasi (owner 2026-12-01: "buatkan dashboard/control centre khusus organisasi,
sehingga admin-nya bisa pantau semua aktivitas khusus organisasinya").

Satu layar untuk pengurus organisasi (pemilik / wakil / staf yang disetujui, koordinator komunitas organisasi itu,
atau Super Admin) — mencakup organisasi itu + anak-anaknya (komando terpusat). Memakai ulang perhitungan
publik api_org_profile.org_profile (angka, posko, alur, program) dan pelacak aktivitas
services.activity_trace (anggota melihat rincian organisasi tertutupnya sendiri), lalu menambah data
internal: anggota menunggu persetujuan, kebutuhan terbuka, kiriman tertahan, laporan warga, relawan,
dan daftar "Perlu tindakan"."""

from collections import Counter
import json
import re

import frappe
from rescue_net.services import need_fulfilment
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


_URG = {"kritis": 0, "critical": 0, "darurat": 0, "tinggi": 1, "high": 1, "urgent": 1, "sedang": 2, "medium": 2, "normal": 2}


def _prioritas(event, orgs, poskos, tabel, ptitle, needs, flows, menunggu, program, sub):
    """Prioritas Keputusan operasi organisasi (owner 2026-12-01: pola sama dengan Control Centre bencana, tapi
    khusus kerja organisasi). Tiap baris: title, reason, priority (critical/high/medium), url ke detail."""
    href = {t["id"]: t["href"] for t in tabel}
    org_of = {t["id"]: t["organisasi"] for t in tabel}
    names = list(ptitle) or [""]
    out = []

    def add(pri, title, reason, url, posko=None):
        out.append({"priority": pri, "title": title, "reason": reason, "url": url,
                    "organisasi": org_of.get(posko) if (sub and posko) else None})

    # 1. posko kritis / urgent
    for p in poskos:
        st = (p.operational_status or "").lower()
        if st in ("critical", "urgent"):
            add("critical" if st == "critical" else "high", f"Tangani posko {ptitle[p.name]}",
                f"Status {st.upper()} - {p.city_name or 'lokasi tercatat'}; cek kebutuhan & personel.", href.get(p.name), p.name)
    # 2. kebutuhan terbuka paling mendesak di posko organisasi
    nmeta = {r.name: r for r in frappe.get_all("RN Logistic Need", filters={"name": ["in", [n.name for n in needs] or [""]]},
                                              fields=["name", "urgency", "jiwa_terdampak"])}
    def _u(n):
        return _URG.get(str((nmeta.get(n.name) or {}).get("urgency") or "").lower(), 2)
    for n in sorted(needs, key=lambda n: (_u(n), -(_jam(n.creation) or 0)))[:6]:
        u = _u(n)
        jw = cint((nmeta.get(n.name) or {}).get("jiwa_terdampak"))
        add(["critical", "high", "medium"][min(u, 2)], f"Penuhi kebutuhan: {n.item_name}",
            f"{flt(n.quantity):g} {n.unit or ''} untuk {ptitle.get(n.posko)}" + (f", {jw} jiwa" if jw else "")
            + f" - terbuka {round((_jam(n.creation) or 0) / 24, 1):g} hari.", href.get(n.posko), n.posko)
    # 3. shelter melebihi kapasitas (catatan terbaru per posko)
    seen = set()
    for r in frappe.get_all("RN Shelter Occupancy", filters={"posko": ["in", names]},
                            fields=["posko", "capacity_total", "current_occupancy", "toilet_total", "toilet_functional"],
                            order_by="observed_at desc, creation desc", limit_page_length=200):
        if r.posko in seen:
            continue
        seen.add(r.posko)
        if cint(r.capacity_total) and cint(r.current_occupancy) > cint(r.capacity_total):
            add("high", f"Shelter penuh: {ptitle.get(r.posko)}",
                f"{cint(r.current_occupancy)} jiwa dari kapasitas {cint(r.capacity_total)} - siapkan tenda/shelter tambahan.",
                href.get(r.posko), r.posko)
        if cint(r.toilet_total) and cint(r.toilet_functional) < cint(r.toilet_total):
            add("medium", f"Perbaiki sanitasi: {ptitle.get(r.posko)}",
                f"Toilet berfungsi {cint(r.toilet_functional)} dari {cint(r.toilet_total)}.", href.get(r.posko), r.posko)
    # 4. pasien triase merah yang masih ditangani
    merah = Counter(r.posko for r in frappe.get_all("RN Medical Case", filters={"posko": ["in", names], "triage_status": "red",
                    "case_status": ["in", ["active", "evacuating", "admitted", "stabilized"]]}, fields=["posko"], limit_page_length=0))
    for pk, n in merah.items():
        add("critical", f"Rujuk/evakuasi {n} pasien merah", f"Pasien triase merah di {ptitle.get(pk)} - siapkan ambulans/heli & RS rujukan.",
            href.get(pk), pk)
    # 5. kiriman tertahan > 48 jam
    for f in [f for f in flows if (_jam(f.modified) or 0) > 48][:4]:
        add("high", f"Kiriman tertahan: {f.item_name or 'logistik'}",
            f"{ptitle.get(f.source_posko) or 'Luar organisasi'} -> {ptitle.get(f.destination_posko) or 'luar organisasi'}, "
            f"status {f.flow_status}, {round((_jam(f.modified) or 0) / 24, 1):g} hari.", "lacak-logistik.html?flow=" + f.name,
            f.destination_posko if f.destination_posko in ptitle else f.source_posko)
    # 6. orang hilang masih dicari
    hil = Counter(r.posko for r in frappe.get_all("RN Missing Person Report", filters={"posko": ["in", names], "report_status": "missing"},
                                                 fields=["posko"], limit_page_length=0))
    for pk, n in hil.items():
        add("high", f"Lanjutkan pencarian {n} orang hilang", f"Laporan masih terbuka di {ptitle.get(pk)}.",
            "search-found.html" + (f"?event={event or (next((p.disaster_event for p in poskos if p.name == pk), '') or '')}"), pk)
    # 7. anggota & donasi menunggu
    if menunggu:
        add("medium", f"Putuskan {len(menunggu)} permohonan anggota", "Calon anggota menunggu persetujuan pengurus.",
            "koordinasi-organisasi.html#koMemberSection")
    for pr in program:
        if pr.get("donasi_menunggu"):
            add("medium", f"Konfirmasi {pr['donasi_menunggu']} donasi: {pr['title']}", "Donasi masuk belum dikonfirmasi pemrakarsa.",
                pr["href"] + "&kelola=1")
    out.sort(key=lambda x: {"critical": 0, "high": 1, "medium": 2}.get(x["priority"], 3))
    return out


@frappe.whitelist()
@rate_limit(limit=120, seconds=60)
def dashboard(organization, disaster_event=None, include_children=0):
    """include_children=0 (bawaan, owner 2026-12-01 "pilih BNPB kok data organisasi lain muncul"): hanya data
    organisasi itu sendiri. include_children=1: ikut organisasi di bawahnya (komando terpusat), tiap baris diberi
    nama organisasinya."""
    actor = _actor()
    if not organization or not frappe.db.exists(ORG, organization):
        frappe.throw("Organisasi tidak ditemukan.")
    if not _boleh(actor, organization):
        frappe.throw("Hanya pengurus organisasi ini yang bisa membuka Control Centre Organisasi.", frappe.PermissionError)
    from rescue_net.api_org_profile import org_profile
    from rescue_net.services import activity_trace

    event = disaster_event or None
    sub = 1 if cint(include_children) else 0
    pub = org_profile(organization, event, include_children=sub)
    semua = _tree(organization)
    orgs = semua if sub else {organization}
    org_title = {o.name: _bersih(o.title) for o in frappe.get_all(ORG, filters={"name": ["in", list(semua)]},
                                                                  fields=["name", "title"])}

    pf = {"organization": ["in", list(orgs)]}
    if event:
        pf["disaster_event"] = event
    poskos = frappe.get_all(POSKO, filters=pf, fields=["name", "title", "posko_type", "organization", "operational_status",
                                                       "verification_status", "disaster_event", "city_name", "modified", "latitude",
                                                       "longitude", "address"],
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
    menunggu = [{"id": m.name, "href": "koordinasi-organisasi.html#koMemberSection", "nama": nama.get(m.user_account) or m.user_account, "peran": m.membership_role,
                 "organisasi": org_title.get(m.organization), "sejak": str(m.requested_at or m.creation)[:16],
                 "jam": _jam(m.requested_at or m.creation)} for m in mem if m.status == "pending"][:30]
    baru = [{"href": "koordinasi-organisasi.html#koMemberSection", "nama": nama.get(m.user_account) or m.user_account, "peran": m.membership_role,
             "waktu": str(m.approved_at or m.creation)[:16]} for m in mem if m.status == "approved"][:8]

    # ---- relawan, kebutuhan, kiriman, laporan ------------------------------------------------------------------
    rel = Counter(r.assignment_status for r in frappe.get_all(
        "RN Volunteer Assignment", filters={"posko": ["in", names]}, fields=["assignment_status"], limit_page_length=0))
    needs = frappe.get_all("RN Logistic Need", filters={"posko": ["in", names], "need_status": ["in", ["open", "in_progress", "needs_review"]]},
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
    # owner 2026-12-10: kebutuhan "Diproses" (sebagian sudah diterima) tetap tampil dengan sisanya
    terima = need_fulfilment.received_by_need(needs[:40])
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
                      "update_jam": _jam(p.modified), "lat": p.latitude, "lng": p.longitude, "alamat": p.address})

    # ---- perlu tindakan -------------------------------------------------------------------------------------------
    aksi = []
    if menunggu:
        aksi.append({"level": "kuning", "teks": f"{len(menunggu)} permohonan anggota menunggu persetujuan",
                     "href": "koordinasi-organisasi.html#koMemberSection"})
    for p in poskos:
        if (p.operational_status or "") in ("critical", "urgent"):
            aksi.append({"level": "merah" if p.operational_status == "critical" else "kuning",
                         "teks": f"Posko {ptitle[p.name]} berstatus {p.operational_status.upper()}",
                         "href": next((t["href"] for t in tabel if t["id"] == p.name), "#")})
    lama = [f for f in flows if (_jam(f.modified) or 0) > 48]
    if lama:
        aksi.append({"level": "kuning", "teks": f"{len(lama)} kiriman logistik belum selesai lebih dari 48 jam",
                     "href": ("lacak-logistik.html?flow=" + lama[0].name) if len(lama) == 1 else "#cc-kiriman"})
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

    # ---- program khusus / donasi milik organisasi (owner 2026-12-01; pengurus melihat juga yang internal) ------------
    pfil = {"owner_type": "organization", "owner_id": ["in", list(orgs)], "status": ["!=", "cancelled"]}
    if event:
        pfil["disaster_event"] = event
    prog_rows = frappe.get_all("RN Donor Program", filters=pfil,
                               fields=["name", "program_name", "status", "budget_target", "budget_received", "disaster_event",
                                       "owner_id", "public_visibility", "target_location", "program_type", "creation"],
                               order_by="creation desc", limit_page_length=200)
    pids = [x.name for x in prog_rows] or [""]
    don = {}
    for d in frappe.get_all("RN Cash Donation", filters={"donor_program": ["in", pids]},
                            fields=["donor_program", "amount", "status"], limit_page_length=0):
        r0 = don.setdefault(d.donor_program, {"n": 0, "dana": 0.0, "menunggu": 0})
        if d.status in ("received", "confirmed"):
            r0["n"] += 1
            r0["dana"] += flt(d.amount)
        elif d.status in ("pending", "submitted", "pending_confirmation"):
            r0["menunggu"] += 1
    prog_upd = {}
    for u in frappe.get_all("RN Donor Program Update", filters={"program": ["in", pids]},
                            fields=["program", "update_title", "progress_percent", "creation"], order_by="creation desc",
                            limit_page_length=0):
        prog_upd.setdefault(u.program, u)
    program = []
    for x in prog_rows:
        dn, up = don.get(x.name, {}), prog_upd.get(x.name)
        program.append({"id": x.name, "title": _bersih(x.program_name), "status": x.status, "lokasi": x.target_location,
                        "organisasi": org_title.get(x.owner_id), "publik": (x.public_visibility or "") == "summary_public",
                        "target": flt(x.budget_target), "terkumpul": max(flt(x.budget_received), dn.get("dana", 0)),
                        "donatur": dn.get("n", 0), "donasi_menunggu": dn.get("menunggu", 0),
                        "progres": cint(up.progress_percent) if up else 0,
                        "update_terakhir": _bersih(up.update_title) if up else None,
                        "href": "program-khusus.html?program=" + x.name + (("&event=" + x.disaster_event) if x.disaster_event else "")})
    tunggu_don = sum(p["donasi_menunggu"] for p in program)
    if tunggu_don:
        aksi.append({"level": "kuning", "teks": f"{tunggu_don} donasi program menunggu konfirmasi",
                     "href": next(p["href"] for p in program if p["donasi_menunggu"]) + "&kelola=1"})

    # ---- armada (helikopter, kapal, truk, lowbed) & alat berat milik organisasi (owner 2026-12-01) -----------------
    armada = []
    for a in frappe.get_all("RN Transport Space", filters={"coordination_posko": ["in", names], "transport_status": ["!=", "cancelled"]},
                            fields=["name", "title", "transport_type", "transport_status", "position_lat", "position_lng",
                                    "route_origin", "route_destination", "capacity_weight_kg", "carries_heavy_equipment",
                                    "coordination_posko", "modified"], order_by="modified desc", limit_page_length=100):
        armada.append({"id": a.name, "title": _bersih(a.title), "moda": a.transport_type, "status": a.transport_status,
                       "lat": a.position_lat, "lng": a.position_lng, "dari": a.route_origin, "ke": a.route_destination,
                       "kapasitas_kg": flt(a.capacity_weight_kg), "alat_berat": cint(a.carries_heavy_equipment),
                       "posko": ptitle.get(a.coordination_posko), "update_jam": _jam(a.modified),
                       "href": next((t["href"] for t in tabel if t["id"] == a.coordination_posko), "posko-detail.html?id=" + a.coordination_posko)})
    alat = []
    for r in frappe.get_all("RN Resource Profile", filters={"owner_type": "organization", "owner_id": ["in", list(orgs)]},
                            fields=["name", "resource_name", "resource_type", "category", "quantity", "unit", "availability_status",
                                    "current_location", "owner_id", "disaster_event"], order_by="modified desc", limit_page_length=200):
        if event and r.disaster_event and r.disaster_event != event:
            continue
        alat.append({"id": r.name, "nama": _bersih(r.resource_name), "jenis": r.resource_type, "kategori": r.category,
                     "jumlah": flt(r.quantity), "satuan": r.unit, "status": r.availability_status, "lokasi": r.current_location,
                     "organisasi": org_title.get(r.owner_id),
                     "href": "resource-profile.html" + (("?event=" + (event or r.disaster_event)) if (event or r.disaster_event) else "")})
    heli = sum(int(x["jumlah"] or 1) for x in alat if (x["kategori"] or "") == "helikopter") or sum(1 for a in armada if a["moda"] == "udara")
    berat = sum(int(x["jumlah"] or 1) for x in alat if (x["jenis"] or "") in ("heavy_equipment", "alat_berat"))

    # ---- aktivitas (rincian, anggota boleh lihat organisasi tertutupnya) ---------------------------------------------
    ev_list = sorted({p.disaster_event for p in poskos if p.disaster_event} | {x.disaster_event for x in prog_rows if x.disaster_event})
    if event:
        ev_list = [event]
    items, sums = [], Counter()
    for ev in ev_list[:12]:
        try:
            out = activity_trace.collect(ev, "organisasi", organization, limit=60, include_children=bool(sub),
                                         all_programs=True)
        except Exception:
            continue
        evt = frappe.db.get_value("RN Disaster Event", ev, "title") or ev
        for it in out.get("items") or []:
            it["bencana"] = _bersih(evt)
            items.append(it)
        for c in out.get("counts") or []:
            sums[c.get("label") or c.get("jenis")] += cint(c.get("n"))
    items.sort(key=lambda x: x.get("waktu") or "", reverse=True)
    ev_semua = {p.disaster_event for p in frappe.get_all(POSKO, filters={"organization": ["in", list(orgs)]},
                                                         fields=["disaster_event"], limit_page_length=1000) if p.disaster_event}
    ev_semua |= {p.disaster_event for p in frappe.get_all("RN Donor Program", filters={"owner_type": "organization",
                 "owner_id": ["in", list(orgs)]}, fields=["disaster_event"], limit_page_length=1000) if p.disaster_event}
    events = [{"id": e.name, "title": _bersih(e.title), "status": e.event_status}
              for e in frappe.get_all("RN Disaster Event", filters={"name": ["in", sorted(ev_semua) or [""]]},
                                      fields=["name", "title", "event_status"], order_by="creation desc")]

    root = frappe.db.get_value(ORG, organization, ["title", "privacy_mode", "verification_status", "status",
                                                   "organization_type", "contact_person"], as_dict=True)
    return {
        "organisasi": {"id": organization, "title": _bersih(root.title), "terbuka": (root.privacy_mode or "") == "open",
                       "verifikasi": root.verification_status, "status": root.status, "jenis": root.organization_type,
                       "anak": [{"id": n, "title": t} for n, t in org_title.items() if n != organization]},
        "include_children": sub,
        "disaster_event": event, "events": events,
        "ringkasan": dict(pub.get("totals") or {}, **{
            "anggota_disetujui": st_mem.get("approved", 0), "anggota_menunggu": st_mem.get("pending", 0),
            "relawan_aktif": sum(v for k, v in rel.items() if k in ("accepted", "checked_in", "in_progress")),
            "relawan_selesai": rel.get("completed", 0), "kiriman_berjalan": len(flows),
            "laporan_warga": len(rep_rows), "laporan_menunggu": len(rep_tunggu),
            "helikopter": heli, "alat_berat": berat, "armada_jalan": sum(1 for a in armada if a["status"] == "in_transit"),
            "program": len(program), "program_dana": sum(p["terkumpul"] for p in program),
            "posko_kritis": sum(1 for p in poskos if (p.operational_status or "") in ("critical", "urgent"))}),
        "anggota": {"per_status": dict(st_mem), "per_peran": dict(peran_mem), "menunggu": menunggu, "baru": baru},
        "relawan": dict(rel),
        "laporan": dict(rep),
        "kebutuhan": [{"id": n.name, "href": next((t["href"] for t in tabel if t["id"] == n.posko), "posko-detail.html?id=" + n.posko),
                       "organisasi": next((t["organisasi"] for t in tabel if t["id"] == n.posko), None), "posko": ptitle.get(n.posko), "barang": n.item_name, "jumlah": flt(n.quantity), "satuan": n.unit,
                       "status": n.need_status, "umur_jam": _jam(n.creation),
                       "diterima": terima.get(n.name, (0, 0))[0], "sisa": terima.get(n.name, (0, flt(n.quantity)))[1]} for n in needs[:40]],
        "kiriman": [{"id": f.name, "href": "lacak-logistik.html?flow=" + f.name, "dari": ptitle.get(f.source_posko) or "Luar organisasi / donatur",
                     "ke": ptitle.get(f.destination_posko) or "Luar organisasi", "barang": f.item_name,
                     "jumlah": flt(f.quantity), "satuan": f.unit, "status": f.flow_status,
                     "umur_jam": _jam(f.modified)} for f in flows[:40]],
        "posko": tabel, "peran_posko": [dict(r, metrics=dict(r.get("metrics") or {})) for r in (pub.get("roles") or [])] if isinstance(pub.get("roles"), list) else [dict(v, metrics=dict(v.get("metrics") or {})) for v in (pub.get("roles") or {}).values()],
        "program": program, "armada": armada, "alat": alat,
        "perlu_tindakan": aksi, "prioritas": _prioritas(event, orgs, poskos, tabel, ptitle, needs, flows, menunggu, program, sub),
        "aktivitas": items[:80], "aktivitas_per_jenis": dict(sums),
        "diperbarui": str(now_datetime())[:19],
    }

# --------------------------------------------------------------------------- Action Plan Organisasi
# Rencana aksi uses the existing RN Recovery Project + Update records. A Frappe ToDo is linked per plan
# to assign its PIC and due date; no paid external task service or duplicate task database is required.
_ACTION_STATUS = {"planned", "in_progress", "completed", "on_hold", "cancelled"}
_ACTION_PRIORITY = {"low": "Low", "medium": "Medium", "high": "High"}


def _action_scope(actor, root_organization, include_children=0):
    if not root_organization or not frappe.db.exists(ORG, root_organization):
        frappe.throw("Organisasi tidak ditemukan.")
    if not _boleh(actor, root_organization):
        frappe.throw("Hanya pengurus organisasi yang bisa mengelola Action Plan.", frappe.PermissionError)
    scope = _tree(root_organization) if cint(include_children) else {root_organization}
    return set(scope)


def _action_pic_rows(scope):
    poskos = frappe.get_all(POSKO, filters={"organization": ["in", list(scope)]},
                            fields=["name", "title", "organization"], limit_page_length=1000)
    posko_ids = {p.name for p in poskos}
    posko_title = {p.name: _bersih(p.title) for p in poskos}
    members = frappe.get_all("RN Organization Membership",
                             filters={"organization": ["in", list(scope)], "status": "approved"},
                             fields=["user_account", "organization", "membership_role"], limit_page_length=3000)
    member_by_id = {}
    for m in members:
        member_by_id.setdefault(m.user_account, []).append(m)
    ids = set(member_by_id)
    posko_accounts = []
    if posko_ids:
        posko_accounts = frappe.get_all("RN User Account", filters={"posko": ["in", list(posko_ids)], "status": "active"},
                                        fields=["name"], limit_page_length=1000)
        ids.update(a.name for a in posko_accounts)
    if not ids:
        return [], posko_title
    accounts = frappe.get_all("RN User Account", filters={"name": ["in", list(ids)], "status": "active"},
                              fields=["name", "title", "frappe_user", "phone", "role", "posko"], limit_page_length=2000)
    user_ids = [a.frappe_user for a in accounts if a.frappe_user]
    enabled = {u.name for u in frappe.get_all("User", filters={"name": ["in", user_ids or [""]], "enabled": 1},
                                                fields=["name"], limit_page_length=2000)}
    out = []
    for a in accounts:
        if not a.frappe_user or a.frappe_user not in enabled:
            continue
        ms = member_by_id.get(a.name) or []
        if not ms and a.posko not in posko_ids:
            continue
        org_ids = sorted({m.organization for m in ms})
        if not org_ids and a.posko:
            posko_org = frappe.db.get_value(POSKO, a.posko, "organization")
            if posko_org:
                org_ids = [posko_org]
        out.append({"account": a.name, "nama": _bersih(a.title or a.name),
                    "jenis": "anggota" if ms else "penanggung jawab posko",
                    "peran": ", ".join(sorted({m.membership_role for m in ms})) if ms else (a.role or ""),
                    "organisasi": org_ids, "posko": posko_title.get(a.posko) or "", "telepon": a.phone or ""})
    out.sort(key=lambda x: (x["nama"].casefold(), x["jenis"]))
    return out, posko_title


_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")


def _nama_akun(user=None, account=None):
    """Nama tampilan pengguna (judul RN User Account / nama lengkap), BUKAN email (owner 10 Des 2026)."""
    user = user or frappe.session.user
    cache = frappe.flags.setdefault("rn_nama_akun", {})   # per permintaan (frappe.flags di-reset tiap request)
    key = account or user
    if key not in cache:
        nama = None
        if account:
            nama = frappe.db.get_value("RN User Account", account, "title")
        if not nama and user and user != "Guest":
            nama = frappe.db.get_value("RN User Account", {"frappe_user": user}, "title") or \
                frappe.db.get_value("User", user, "full_name")
        cache[key] = _bersih(nama or "petugas")
    return cache[key]


def _tanpa_email(teks):
    """Ganti alamat email di label lama ("dilapor x@y") dengan nama penggunanya."""
    return _EMAIL_RE.sub(lambda m: _nama_akun(user=m.group(0)), teks or "") if "@" in (teks or "") else (teks or "")


def _action_checklist(raw):
    try:
        rows = json.loads(raw or "[]") if isinstance(raw, str) else (raw or [])
    except Exception:
        frappe.throw("Checklist tidak terbaca.")
    if not isinstance(rows, list) or len(rows) > 30:
        frappe.throw("Checklist maksimal 30 langkah.")
    result = []
    for row in rows:
        text = (row.get("text") if isinstance(row, dict) else row)
        text = (text or "").strip()
        if text:
            it = {"text": text[:180], "done": bool(row.get("done")) if isinstance(row, dict) else False}
            if isinstance(row, dict):
                if row.get("auto") in _ACTION_AUTO:
                    it["auto"] = row["auto"]
                if it["done"] and row.get("src"):
                    it["src"] = _tanpa_email(str(row["src"]))[:80]
                if it["done"] and row.get("at"):
                    it["at"] = str(row["at"])[:19]
            result.append(it)
    return result


# Owner 10 Des 2026: rencana kerja posko/shelter. Item checklist dengan "auto" dicentang sistem bila datanya ada.
_ACTION_AUTO = {"posko_aktif": "posko aktif", "shelter": "posko berfungsi sebagai shelter",
                "terima_relawan": "posko menerima relawan", "kiriman_diterima": "kiriman logistik diterima"}
_ACTION_DEFAULT = {
    "persiapan_posko": [("Lokasi disepakati", None), ("Bangunan/tenda berdiri", None), ("Air bersih", None),
                        ("Listrik/penerangan", None), ("MCK", None), ("Petugas/penanggung jawab ditetapkan", None),
                        ("Posko aktif dan tampil di peta", "posko_aktif")],
    "kesiapan_shelter": [("Lokasi disepakati", None), ("Bangunan/tenda berdiri", None), ("Air bersih", None),
                         ("Listrik/penerangan", None), ("MCK", None), ("Dapur", None),
                         ("Petugas/penanggung jawab ditetapkan", None),
                         ("Posko berfungsi sebagai shelter", "shelter"), ("Posko aktif dan tampil di peta", "posko_aktif")],
}


def _action_auto_sync(names=None):
    """Centang otomatis item ber-"auto" dari data posko/kiriman. Idempoten; tidak pernah menghapus centang."""
    filters = {"owner_type": "organization", "is_deleted": 0, "status": ["not in", ["completed", "cancelled"]],
               "checklist_json": ["like", '%"auto"%']}
    if names is not None:
        names = [x for x in names if x]
        if not names:
            return 0
        filters["name"] = ["in", names]
    rows = frappe.get_all("RN Recovery Project", filters=filters,
                          fields=["name", "posko", "related_flow", "checklist_json", "disaster_event", "version"],
                          limit_page_length=2000)
    n = 0
    for r in rows:
        cl = _action_checklist(r.checklist_json)
        pk = frappe.db.get_value(POSKO, r.posko, ["operational_status", "rn_fn_shelter", "accept_volunteers"],
                                 as_dict=True) if r.posko else None
        fl = frappe.db.get_value("RN Distribution Flow", r.related_flow, "flow_status") if r.related_flow else None
        cek = {"posko_aktif": bool(pk and (pk.operational_status or "").lower() == "active"),
               "shelter": bool(pk and pk.rn_fn_shelter), "terima_relawan": bool(pk and pk.accept_volunteers),
               "kiriman_diterima": fl == "received"}
        kena = []
        for it in cl:
            if it.get("auto") and not it["done"] and cek.get(it["auto"]):
                it.update(done=True, src="otomatis", at=str(now_datetime())[:19])
                kena.append(it["text"])
        if not kena:
            continue
        progress = round(100 * sum(1 for x in cl if x["done"]) / len(cl))
        status = "completed" if progress == 100 else "in_progress"
        upd = frappe.new_doc("RN Recovery Project Update")
        upd.project = r.name; upd.disaster_event = r.disaster_event; upd.update_type = "readiness"
        upd.progress_percent = progress; upd.update_title = ("Diperbarui otomatis: " + ", ".join(kena))[:140]
        upd.update_notes = "Dicentang sistem dari data " + ", ".join(sorted({_ACTION_AUTO[x["auto"]] for x in cl if x.get("src") == "otomatis" and x["text"] in kena}))
        upd.verification_status = "self_reported"; upd.observed_at = now_datetime()
        upd.insert(ignore_permissions=True)
        frappe.db.set_value("RN Recovery Project", r.name, {"progress_percent": progress, "status": status,
                            "checklist_json": json.dumps(cl, ensure_ascii=False), "version": int(r.version or 1) + 1,
                            "observed_at": now_datetime()}, update_modified=True)
        if status == "completed":
            for t in frappe.get_all("ToDo", filters={"reference_type": "RN Recovery Project", "reference_name": r.name,
                                                      "status": "Open"}, pluck="name"):
                frappe.db.set_value("ToDo", t, "status", "Closed", update_modified=True)
        n += 1
    return n


def action_plan_auto_sync_all():
    """Scheduler tiap 10 menit (hooks.py); sinkron juga dijalankan saat rencana dibuka."""
    try:
        _action_auto_sync()
        frappe.db.commit()
    except Exception:
        frappe.log_error(frappe.get_traceback(), "action_plan_auto_sync_all")


def _action_related_titles(rows):
    specs = {
        "recovery": ("RN Recovery Project", "project_name", "related_recovery_project"),
        "program": ("RN Donor Program", "program_name", "related_donor_program"),
        "flow": ("RN Distribution Flow", "title", "related_flow"),
    }
    out = {kind: {} for kind in specs}
    for kind, (doctype, label_field, plan_field) in specs.items():
        ids = sorted({getattr(row, plan_field, None) for row in rows if getattr(row, plan_field, None)})
        if not ids:
            continue
        fields = ["name", label_field, "item_name", "source_posko", "destination_posko"] if kind == "flow" else ["name", label_field]
        for item in frappe.get_all(doctype, filters={"name": ["in", ids]}, fields=fields, limit_page_length=1000):
            title = getattr(item, label_field, None) or getattr(item, "item_name", None) or item.name
            if kind == "flow":
                title = _bersih(title) + " · " + _bersih(item.source_posko or "") + " → " + _bersih(item.destination_posko or "")
            out[kind][item.name] = _bersih(title)
    return out


def _action_todo_description(title, progress, checklist, posko="", recovery="", program="", flow=""):
    lines = ["Action Plan [{0}%]: {1}".format(int(progress), title)]
    for label, value in (("Posko", posko), ("Program pemulihan", recovery),
                         ("Program tanggap darurat", program), ("Kiriman logistik", flow)):
        if value:
            lines.append(label + ": " + value)
    if checklist:
        lines.append("Checklist:")
        lines.extend(("[x] " if x.get("done") else "[ ] ") + x.get("text", "") for x in checklist)
    lines.append("Buka Action Plan Saya: https://rescue-net.online/rescue-net/pages/cc-organisasi.html")
    return "\n".join(lines)


@frappe.whitelist()
@rate_limit(limit=60, seconds=60)
def action_plan_options(root_organization, include_children=0, disaster_event=None):
    actor = _actor()
    scope = _action_scope(actor, root_organization, include_children)
    people, _ = _action_pic_rows(scope)
    posko_filters = {"organization": ["in", list(scope)]}
    if disaster_event:
        posko_filters["disaster_event"] = disaster_event
    poskos = frappe.get_all(POSKO, filters=posko_filters,
                            fields=["name", "title", "organization", "disaster_event"], order_by="title asc", limit_page_length=1000)
    posko_ids = [p.name for p in poskos]
    project_filters = {"owner_type": "organization", "owner_id": ["in", list(scope)], "is_deleted": 0}
    program_filters = {"owner_type": "organization", "owner_id": ["in", list(scope)]}
    if disaster_event:
        project_filters["disaster_event"] = disaster_event
        program_filters["disaster_event"] = disaster_event
    recovery = frappe.get_all("RN Recovery Project", filters=project_filters,
                              fields=["name", "project_name", "owner_id", "disaster_event"],
                              order_by="modified desc", limit_page_length=500)
    programs = frappe.get_all("RN Donor Program", filters=program_filters,
                              fields=["name", "program_name", "owner_id", "disaster_event", "status"],
                              order_by="modified desc", limit_page_length=500)
    flows = []
    if posko_ids:
        flow_filters = {"disaster_event": disaster_event} if disaster_event else {}
        flows = frappe.get_all("RN Distribution Flow", filters=flow_filters,
                               or_filters=[{"source_posko": ["in", posko_ids]}, {"destination_posko": ["in", posko_ids]}],
                               fields=["name", "title", "source_posko", "destination_posko", "disaster_event", "item_name", "quantity"],
                               order_by="modified desc", limit_page_length=500)
    return {
        "pic": people,
        "posko": [{"id": p.name, "title": _bersih(p.title), "organization": p.organization, "event": p.disaster_event} for p in poskos],
        "recovery": [{"id": p.name, "title": _bersih(p.project_name), "organization": p.owner_id, "event": p.disaster_event} for p in recovery],
        "program": [{"id": p.name, "title": _bersih(p.program_name), "organization": p.owner_id, "event": p.disaster_event,
                     "status": p.status} for p in programs if p.status not in ("cancelled", "completed")],
        "flows": [{"id": f.name, "title": _bersih(f.title or f.item_name) + " · " + _bersih(f.source_posko or "") + " → " + _bersih(f.destination_posko or ""),
                   "event": f.disaster_event} for f in flows],
    }


@frappe.whitelist()
@rate_limit(limit=60, seconds=60)
def action_plan_list(root_organization, disaster_event=None, include_children=0):
    actor = _actor()
    scope = _action_scope(actor, root_organization, include_children)
    filters = {"owner_type": "organization", "owner_id": ["in", list(scope)], "is_deleted": 0}
    if disaster_event:
        filters["disaster_event"] = disaster_event
    fields = ["name", "disaster_event", "project_name", "project_type", "owner_id", "posko", "target_description",
              "location", "priority", "progress_percent", "status", "start_date", "target_finish_date", "creation", "pic_name",
              "pic_account", "related_recovery_project", "related_donor_program", "related_flow", "checklist_json",
              "pic_phone", "notes", "modified"]
    if _action_auto_sync(frappe.get_all("RN Recovery Project", filters=filters, pluck="name", limit_page_length=500)):
        frappe.db.commit()
    rows = frappe.get_all("RN Recovery Project", filters=filters, fields=fields,
                          order_by="target_finish_date asc, modified desc", limit_page_length=500)
    ids = [p.name for p in rows]
    if not ids:
        return {"plans": []}
    linked_titles = _action_related_titles(rows)
    posko_ids = sorted({p.posko for p in rows if p.posko})
    posko_titles = {p.name: _bersih(p.title) for p in frappe.get_all(POSKO, filters={"name": ["in", posko_ids or [""]]},
                                                                      fields=["name", "title"], limit_page_length=1000)}
    todos = frappe.get_all("ToDo", filters={"reference_type": "RN Recovery Project", "reference_name": ["in", ids]},
                           fields=["reference_name", "allocated_to", "date", "priority", "status", "modified"],
                           order_by="modified desc", limit_page_length=1000)
    todo_by_plan = {}
    user_names = {t.allocated_to for t in todos if t.allocated_to}
    names = {u.name: u.full_name for u in frappe.get_all("User", filters={"name": ["in", list(user_names) or [""]]},
                                                          fields=["name", "full_name"], limit_page_length=1000)}
    for t in todos:
        if t.reference_name not in todo_by_plan and t.status != "Cancelled":
            todo_by_plan[t.reference_name] = t
    updates = frappe.get_all("RN Recovery Project Update", filters={"project": ["in", ids], "is_deleted": 0},
                             fields=["project", "update_title", "progress_percent", "update_notes", "created_by_user", "observed_at"],
                             order_by="creation desc", limit_page_length=2000)
    update_by_plan = {}
    for u in updates:
        update_by_plan.setdefault(u.project, u)
    orgnames = {o.name: _bersih(o.title) for o in frappe.get_all(ORG, filters={"name": ["in", list(scope)]},
                                                                  fields=["name", "title"])}
    plans = []
    for p in rows:
        t, u = todo_by_plan.get(p.name), update_by_plan.get(p.name)
        plans.append({"id": p.name, "event": p.disaster_event, "title": _bersih(p.project_name), "type": p.project_type,
                      "organization": p.owner_id, "organization_title": orgnames.get(p.owner_id, ""),
                      "posko": p.posko or "", "posko_title": posko_titles.get(p.posko, ""),
                      "location": p.location or "", "target": p.target_description or "",
                      "priority": p.priority or "medium", "progress": flt(p.progress_percent), "status": p.status or "planned",
                      "start_date": str(p.start_date or str(p.creation or "")[:10]),
                      "target_date": str(p.target_finish_date or ""), "pic": p.pic_name or (names.get(t.allocated_to) if t else "") or "Belum ditunjuk",
                      "pic_account": p.pic_account or (t.allocated_to if t else ""), "todo_status": t.status if t else "",
                      "related_recovery_project": p.related_recovery_project or "",
                      "related_recovery_project_title": linked_titles["recovery"].get(p.related_recovery_project, ""),
                      "related_donor_program": p.related_donor_program or "",
                      "related_donor_program_title": linked_titles["program"].get(p.related_donor_program, ""),
                      "related_flow": p.related_flow or "", "related_flow_title": linked_titles["flow"].get(p.related_flow, ""),
                      "checklist": _action_checklist(p.checklist_json),
                      "last_update": _tanpa_email(_bersih(u.update_title)) if u else "", "last_update_notes": _bersih(u.update_notes) if u else "",
                      "last_update_by": u.created_by_user if u else "", "modified": str(p.modified or "")[:19]})
    return {"plans": plans}


@frappe.whitelist()
@rate_limit(limit=60, seconds=60)
def action_plan_my_tasks():
    """Daftar Action Plan yang ditugaskan langsung ke akun login; tanpa akses dashboard organisasi."""
    if frappe.session.user == "Guest":
        frappe.throw("Login dulu.", frappe.PermissionError)
    todos = frappe.get_all("ToDo", filters={"allocated_to": frappe.session.user,
                           "reference_type": "RN Recovery Project", "status": "Open"},
                           fields=["reference_name", "date", "priority"], order_by="date asc", limit_page_length=500)
    ids = list({t.reference_name for t in todos if t.reference_name})
    if not ids:
        return {"plans": []}
    todo_by_id = {t.reference_name: t for t in todos}
    if _action_auto_sync(ids):
        frappe.db.commit()
    rows = frappe.get_all("RN Recovery Project", filters={"name": ["in", ids], "is_deleted": 0},
                          fields=["name", "disaster_event", "project_name", "project_type", "owner_id", "posko",
                                  "target_description", "location", "priority", "progress_percent", "status",
                                  "target_finish_date", "pic_name", "pic_account", "related_recovery_project", "related_donor_program",
                                  "related_flow", "checklist_json", "modified", "start_date", "creation"],
                          order_by="target_finish_date asc, modified desc", limit_page_length=500)
    linked_titles = _action_related_titles(rows)
    posko_ids = sorted({p.posko for p in rows if p.posko})
    posko_titles = {p.name: _bersih(p.title) for p in frappe.get_all(POSKO, filters={"name": ["in", posko_ids or [""]]},
                                                                      fields=["name", "title"], limit_page_length=1000)}
    plans = []
    for p in rows:
        if p.status in ("completed", "cancelled"):
            continue
        t = todo_by_id.get(p.name)
        plans.append({"id": p.name, "event": p.disaster_event, "title": _bersih(p.project_name),
                      "type": p.project_type, "organization": p.owner_id, "organization_title": "",
                      "posko": p.posko or "", "posko_title": posko_titles.get(p.posko, ""),
                      "location": p.location or "", "target": p.target_description or "",
                      "priority": p.priority or "medium", "progress": flt(p.progress_percent),
                      "status": p.status or "planned", "target_date": str(p.target_finish_date or (t.date if t else "")),
                      "start_date": str(p.start_date or str(p.creation or "")[:10]),
                      "pic": p.pic_name or "", "pic_account": p.pic_account or frappe.session.user, "todo_status": t.status if t else "",
                      "related_recovery_project": p.related_recovery_project or "",
                      "related_recovery_project_title": linked_titles["recovery"].get(p.related_recovery_project, ""),
                      "related_donor_program": p.related_donor_program or "",
                      "related_donor_program_title": linked_titles["program"].get(p.related_donor_program, ""),
                      "related_flow": p.related_flow or "", "related_flow_title": linked_titles["flow"].get(p.related_flow, ""),
                      "checklist": _action_checklist(p.checklist_json),
                      "last_update": "", "last_update_notes": "", "last_update_by": "",
                      "modified": str(p.modified or "")[:19]})
    return {"plans": plans}


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=20, seconds=60)
def action_plan_create(root_organization, target_organization, disaster_event, project_name, project_type,
                       pic_account, target_finish_date, include_children=0, posko=None, target_description=None,
                       priority="medium", notes=None, related_recovery_project=None, related_donor_program=None,
                       related_flow=None, checklist_json=None):
    actor = _actor()
    scope = _action_scope(actor, root_organization, include_children)
    if target_organization not in scope:
        frappe.throw("Organisasi tujuan di luar cakupan yang Anda kelola.", frappe.PermissionError)
    if not disaster_event or not frappe.db.exists("RN Disaster Event", disaster_event):
        frappe.throw("Pilih bencana untuk rencana aksi.")
    if posko:
        p = frappe.db.get_value(POSKO, posko, ["organization", "disaster_event", "title", "address", "city_name"], as_dict=True)
        if not p or p.organization not in scope or (p.disaster_event and p.disaster_event != disaster_event):
            frappe.throw("Posko tidak cocok dengan organisasi atau bencana terpilih.")
    if related_recovery_project:
        r = frappe.db.get_value("RN Recovery Project", related_recovery_project,
                                ["owner_type", "owner_id", "disaster_event", "project_name", "is_deleted"], as_dict=True)
        if not r or r.owner_type != "organization" or r.owner_id not in scope or r.disaster_event != disaster_event or r.is_deleted:
            frappe.throw("Program pemulihan tidak cocok dengan organisasi atau bencana.")
    if related_donor_program:
        dp = frappe.db.get_value("RN Donor Program", related_donor_program,
                                 ["owner_type", "owner_id", "disaster_event", "program_name", "status"], as_dict=True)
        if not dp or dp.owner_type != "organization" or dp.owner_id not in scope or dp.disaster_event != disaster_event or dp.status in ("cancelled", "completed"):
            frappe.throw("Program tanggap darurat tidak cocok dengan organisasi atau bencana.")
    if related_flow:
        flow = frappe.db.get_value("RN Distribution Flow", related_flow,
                                   ["disaster_event", "source_posko", "destination_posko", "title", "item_name"], as_dict=True)
        valid_poskos = set(frappe.get_all(POSKO, filters={"organization": ["in", list(scope)]}, pluck="name"))
        if not flow or flow.disaster_event != disaster_event or not ({flow.source_posko, flow.destination_posko} & valid_poskos):
            frappe.throw("Rencana/kiriman logistik tidak terkait dengan posko organisasi dan bencana ini.")
    checklist = _action_checklist(checklist_json)
    if project_type in _ACTION_DEFAULT:
        if not posko:
            frappe.throw("Posko wajib dipilih untuk rencana ini.")
        peta = dict(_ACTION_DEFAULT[project_type])
        if not checklist:
            checklist = [{"text": t, "done": False} for t, _k in _ACTION_DEFAULT[project_type]]
        for it in checklist:  # teks bawaan (juga bila diketik ulang) tetap mendapat pemicu otomatis
            if peta.get(it["text"]):
                it["auto"] = peta[it["text"]]
    if related_flow and checklist and not any(x.get("auto") == "kiriman_diterima" for x in checklist):
        checklist.append({"text": "Kiriman logistik terkait diterima", "done": False, "auto": "kiriman_diterima"})
    people, _ = _action_pic_rows({target_organization})
    pic = next((x for x in people if x["account"] == pic_account), None)
    if not pic:
        frappe.throw("PIC harus anggota disetujui atau penanggung jawab posko aktif pada organisasi ini.")
    user = frappe.db.get_value("RN User Account", pic_account, "frappe_user")
    project_name = (project_name or "").strip()
    if not project_name:
        frappe.throw("Nama rencana wajib diisi.")
    if not str(target_finish_date or "").strip():
        frappe.throw("Target selesai wajib diisi.")
    target_finish_date = frappe.utils.getdate(target_finish_date)
    priority = (priority or "medium").lower()
    if priority not in _ACTION_PRIORITY:
        priority = "medium"
    doc = frappe.new_doc("RN Recovery Project")
    doc.disaster_event = disaster_event
    doc.project_name = project_name[:140]
    doc.project_type = (project_type or "lainnya")[:60]
    doc.owner_type = "organization"
    doc.owner_id = target_organization
    doc.posko = posko
    doc.pic_account = pic_account
    doc.related_recovery_project = related_recovery_project
    doc.related_donor_program = related_donor_program
    doc.related_flow = related_flow
    doc.checklist_json = json.dumps(checklist, ensure_ascii=False)
    doc.target_description = (target_description or "").strip()
    doc.location = (p.address or p.city_name or _bersih(p.title)) if posko else ""
    doc.priority = priority
    doc.progress_percent = 0
    doc.status = "planned"
    doc.target_finish_date = target_finish_date
    doc.pic_name = pic["nama"]
    doc.pic_phone = pic["telepon"]
    doc.notes = (notes or "").strip()
    doc.created_by_user = actor.get("name") if actor else frappe.session.user
    doc.observed_at = now_datetime()
    doc.version = 1
    doc.insert(ignore_permissions=True)
    todo_description = _action_todo_description(
        project_name, 0, checklist,
        _bersih(p.title) if posko else "",
        _bersih(r.project_name) if related_recovery_project else "",
        _bersih(dp.program_name) if related_donor_program else "",
        _bersih(flow.title or flow.item_name) if related_flow else "")
    todo = frappe.get_doc({"doctype": "ToDo", "description": todo_description,
                           "allocated_to": user, "date": str(target_finish_date), "priority": _ACTION_PRIORITY[priority],
                           "reference_type": "RN Recovery Project", "reference_name": doc.name, "status": "Open"})
    todo.insert(ignore_permissions=True)
    return {"status": "created", "id": doc.name, "pic": pic["nama"], "todo": todo.name}


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=30, seconds=60)
def action_plan_update(root_organization, project_id, progress, update_title, status=None, update_notes=None,
                       checklist_state=None, include_children=0, report_kind="result"):
    actor = _actor()
    if not root_organization or not frappe.db.exists(ORG, root_organization):
        frappe.throw("Organisasi tidak ditemukan.")
    scope = set(_tree(root_organization)) if cint(include_children) else {root_organization}
    p = frappe.db.get_value("RN Recovery Project", project_id,
                            ["name", "owner_type", "owner_id", "disaster_event", "project_name", "posko", "pic_account",
                             "related_recovery_project", "related_donor_program", "related_flow", "checklist_json",
                             "progress_percent", "status", "version"], as_dict=True)
    if not p or p.owner_type != "organization" or p.owner_id not in scope:
        frappe.throw("Action Plan tidak ditemukan pada organisasi ini.", frappe.PermissionError)
    assigned = frappe.db.exists("ToDo", {"reference_type": "RN Recovery Project", "reference_name": p.name,
                                           "allocated_to": frappe.session.user, "status": "Open"})
    manager = _boleh(actor, root_organization) or _boleh(actor, p.owner_id)
    if not manager and not assigned:
        frappe.throw("Hanya pengurus organisasi atau PIC terpilih yang boleh memperbarui progres.", frappe.PermissionError)
    progress = flt(progress)
    if progress < 0 or progress > 100:
        frappe.throw("Progres harus antara 0 sampai 100.")
    status = (status or p.status or "in_progress").lower()
    if status not in _ACTION_STATUS:
        frappe.throw("Status Action Plan tidak valid.")
    checklist = _action_checklist(p.checklist_json)
    if checklist_state not in (None, ""):
        try:
            state = json.loads(checklist_state) if isinstance(checklist_state, str) else checklist_state
        except Exception:
            frappe.throw("Checklist progres tidak terbaca.")
        if not isinstance(state, list) or len(state) != len(checklist) or any(not isinstance(x, bool) for x in state):
            frappe.throw("Checklist progres tidak sesuai dengan rencana.")
        for item, done in zip(checklist, state):
            if done and not item["done"]:
                item["src"] = "dicentang " + _nama_akun(account=actor.get("name"))[:60]
                item["at"] = str(now_datetime())[:19]
            elif not done:
                item.pop("src", None); item.pop("at", None)
            item["done"] = done
        if checklist:
            progress = round(100 * sum(1 for item in checklist if item["done"]) / len(checklist))
            status = "completed" if progress == 100 else ("in_progress" if progress > 0 else "planned")
    if status == "completed":
        progress = 100
        for item in checklist:
            item["done"] = True
    elif progress >= 100:
        progress = 100
        status = "completed"
        for item in checklist:
            item["done"] = True
    update_title = (update_title or "").strip()
    if not update_title:
        frappe.throw("Ringkasan progres wajib diisi.")
    upd = frappe.new_doc("RN Recovery Project Update")
    upd.project = p.name
    upd.disaster_event = p.disaster_event
    report_kind = (report_kind or "result").lower()
    if report_kind not in ("readiness", "result", "issue"): frappe.throw("Jenis laporan tidak valid.")
    upd.update_type = report_kind
    upd.progress_percent = progress
    upd.update_title = update_title[:140]
    upd.update_notes = (update_notes or "").strip()
    upd.verification_status = "self_reported"
    upd.created_by_user = actor.get("name") if actor else frappe.session.user
    upd.observed_at = now_datetime()
    upd.insert(ignore_permissions=True)
    frappe.db.set_value("RN Recovery Project", p.name,
                        {"progress_percent": progress, "status": status,
                         "checklist_json": json.dumps(checklist, ensure_ascii=False),
                         "version": int(p.version or 1) + 1, "observed_at": now_datetime()}, update_modified=True)
    todo_status = "Closed" if status == "completed" else ("Cancelled" if status == "cancelled" else "Open")
    posko_title = frappe.db.get_value(POSKO, p.posko, "title") if p.posko else ""
    recovery_title = frappe.db.get_value("RN Recovery Project", p.related_recovery_project, "project_name") if p.related_recovery_project else ""
    program_title = frappe.db.get_value("RN Donor Program", p.related_donor_program, "program_name") if p.related_donor_program else ""
    flow_title = frappe.db.get_value("RN Distribution Flow", p.related_flow, "title") if p.related_flow else ""
    description = _action_todo_description(p.project_name, progress, checklist, _bersih(posko_title),
                                           _bersih(recovery_title), _bersih(program_title), _bersih(flow_title))
    for t in frappe.get_all("ToDo", filters={"reference_type": "RN Recovery Project", "reference_name": p.name,
                                              "status": ["in", ["Open", "Closed"]]}, fields=["name", "allocated_to"]):
        if manager or t.allocated_to == frappe.session.user:
            frappe.db.set_value("ToDo", t.name, {"status": todo_status, "description": description}, update_modified=True)
    return {"status": "updated", "progress": progress, "project_status": status, "update": upd.name}

@frappe.whitelist()
@rate_limit(limit=60, seconds=60)
def action_plan_member_list(disaster_event=None):
    actor=_actor()
    if frappe.session.user=="Guest" or not actor: frappe.throw("Login dulu.",frappe.PermissionError)
    memberships=frappe.get_all("RN Organization Membership",filters={"user_account":actor.name,"status":"approved"},fields=["organization"],limit_page_length=500)
    orgs=sorted({m.organization for m in memberships if m.organization})
    if not orgs: return {"plans":[],"organizations":[]}
    filters={"owner_type":"organization","owner_id":["in",orgs],"is_deleted":0}
    if disaster_event: filters["disaster_event"]=disaster_event
    if _action_auto_sync(frappe.get_all("RN Recovery Project", filters=filters, pluck="name", limit_page_length=500)):
        frappe.db.commit()
    rows=frappe.get_all("RN Recovery Project",filters=filters,fields=["name","disaster_event","project_name","project_type","owner_id","posko","target_description","priority","progress_percent","status","target_finish_date","pic_name","checklist_json","parent_action_plan"],order_by="target_finish_date asc, modified desc",limit_page_length=1000)
    if not rows: return {"plans":[],"organizations":orgs}
    ids=[r.name for r in rows]
    todos=frappe.get_all("ToDo",filters={"reference_type":"RN Recovery Project","reference_name":["in",ids],"allocated_to":frappe.session.user},fields=["reference_name","status"],limit_page_length=1000)
    assigned={t.reference_name for t in todos if t.status=="Open"}
    posko_ids=sorted({r.posko for r in rows if r.posko})
    poskos={x.name:_bersih(x.title) for x in frappe.get_all(POSKO,filters={"name":["in",posko_ids or [""]]},fields=["name","title"],limit_page_length=1000)}
    orgnames={x.name:_bersih(x.title) for x in frappe.get_all(ORG,filters={"name":["in",orgs]},fields=["name","title"],limit_page_length=500)}
    result=[]
    for r in rows:
        result.append({"id":r.name,"event":r.disaster_event,"title":_bersih(r.project_name),"type":r.project_type,"organization":r.owner_id,"organization_title":orgnames.get(r.owner_id,""),"posko":r.posko or "","posko_title":poskos.get(r.posko,""),"target":r.target_description or "","priority":r.priority or "medium","progress":flt(r.progress_percent),"status":r.status or "planned","target_date":str(r.target_finish_date or ""),"pic":r.pic_name or "","is_assigned":r.name in assigned,"is_proposal":r.status=="proposed","parent_action_plan":r.parent_action_plan or "","checklist":_action_checklist(r.checklist_json)})
    return {"plans":result,"organizations":orgs}

@frappe.whitelist(methods=["POST"])
@rate_limit(limit=20, seconds=60)
def action_plan_propose_solution(parent_plan,project_name,target_finish_date,target_description=None,checklist_json=None,notes=None):
    actor=_actor()
    if frappe.session.user=="Guest" or not actor: frappe.throw("Login dulu.",frappe.PermissionError)
    parent=frappe.db.get_value("RN Recovery Project",parent_plan,["name","owner_type","owner_id","disaster_event","posko","related_recovery_project","related_donor_program","related_flow","priority"],as_dict=True)
    assigned=frappe.db.exists("ToDo",{"reference_type":"RN Recovery Project","reference_name":parent_plan,"allocated_to":frappe.session.user,"status":"Open"})
    member=parent and frappe.db.exists("RN Organization Membership",{"user_account":actor.name,"organization":parent.owner_id,"status":"approved"})
    if not parent or parent.owner_type!="organization" or not assigned or not member: frappe.throw("Usulan hanya dapat dibuat PIC yang ditugaskan pada rencana organisasi aktif.",frappe.PermissionError)
    title=(project_name or "").strip()
    if not title or not str(target_finish_date or "").strip(): frappe.throw("Judul usulan dan target selesai wajib diisi.")
    doc=frappe.new_doc("RN Recovery Project")
    values={"disaster_event":parent.disaster_event,"project_name":title[:140],"project_type":"solution_proposal","owner_type":"organization","owner_id":parent.owner_id,"posko":parent.posko,"related_recovery_project":parent.related_recovery_project,"related_donor_program":parent.related_donor_program,"related_flow":parent.related_flow,"parent_action_plan":parent.name,"checklist_json":json.dumps(_action_checklist(checklist_json),ensure_ascii=False),"target_description":(target_description or "").strip(),"priority":parent.priority or "medium","progress_percent":0,"status":"proposed","target_finish_date":frappe.utils.getdate(target_finish_date),"pic_account":actor.name,"pic_name":_nama_akun(account=actor.name),"notes":(notes or "").strip(),"created_by_user":actor.name,"observed_at":now_datetime(),"version":1}
    for k,v in values.items(): setattr(doc,k,v)
    doc.insert(ignore_permissions=True)
    return {"status":"proposed","id":doc.name,"parent":parent.name}


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=30, seconds=60)
def action_plan_posko_report(posko, project_id, checklist_state=None, notes=None, evidence=None):
    """Petugas posko melaporkan item checklist dan membuat Recovery Update."""
    actor = _actor()
    if frappe.session.user == "Guest" or not actor: frappe.throw("Login dulu.", frappe.PermissionError)
    p = frappe.db.get_value("RN Recovery Project", project_id, ["name","owner_type","owner_id","posko","project_name","disaster_event","checklist_json","pic_account","status","version"], as_dict=True)
    if not p or p.owner_type != "organization" or p.posko != posko or p.status in ("completed","cancelled"): frappe.throw("Rencana posko tidak ditemukan.", frappe.PermissionError)
    from rescue_net.access_policy import can_manage_posko
    allowed = can_manage_posko(actor, posko) or p.pic_account == actor.name or _boleh(actor, p.owner_id)
    if not allowed: frappe.throw("Anda tidak berwenang melaporkan rencana posko ini.", frappe.PermissionError)
    checklist = _action_checklist(p.checklist_json)
    if checklist_state in (None, ""): frappe.throw("Pilih item checklist yang sudah dikerjakan.")
    try: state = json.loads(checklist_state) if isinstance(checklist_state, str) else checklist_state
    except Exception: frappe.throw("Checklist progres tidak terbaca.")
    if not isinstance(state, list) or len(state) != len(checklist): frappe.throw("Checklist progres tidak sesuai dengan rencana.")
    changed=[]
    for item, done in zip(checklist, state):
        if done and not item.get("done"): item["done"] = True; item["src"] = "dilapor " + _nama_akun(account=actor.get("name"))[:60]; item["at"] = str(now_datetime())[:19]; changed.append(item.get("text", ""))
    progress = round(100 * sum(1 for x in checklist if x.get("done")) / len(checklist)) if checklist else 0
    status = "completed" if progress == 100 else ("in_progress" if progress else "planned")
    title = "Laporan petugas posko " + _nama_akun(account=actor.get("name"))
    text = (notes or "").strip()
    if evidence: text += ("\nBukti: " + str(evidence).strip())
    upd=frappe.new_doc("RN Recovery Project Update"); upd.project=p.name; upd.disaster_event=p.disaster_event; upd.update_type="readiness"; upd.progress_percent=progress; upd.update_title=title[:140]; upd.update_notes=text; upd.verification_status="self_reported"; upd.created_by_user=actor.name; upd.observed_at=now_datetime(); upd.insert(ignore_permissions=True)
    frappe.db.set_value("RN Recovery Project", p.name, {"progress_percent":progress,"status":status,"checklist_json":json.dumps(checklist,ensure_ascii=False),"version":int(p.version or 1)+1,"observed_at":now_datetime()}, update_modified=True)
    if status == "completed":
        # owner 10 Des 2026 (simulasi BNPB): rencana selesai lewat laporan petugas -> tugas PIC ikut ditutup
        for t in frappe.get_all("ToDo", filters={"reference_type": "RN Recovery Project", "reference_name": p.name, "status": "Open"}, pluck="name"):
            frappe.db.set_value("ToDo", t, "status", "Closed", update_modified=True)
    return {"status":"updated","progress":progress,"project_status":status,"changed":changed,"update":upd.name}


@frappe.whitelist()
@rate_limit(limit=60, seconds=60)
def action_plan_posko_list(posko):
    """Kartu "Rencana kerja posko ini" di Kelola Posko: rencana organisasi terbuka untuk posko ini.
    Boleh untuk pengelola posko, PIC rencana, atau pengurus organisasi pemilik rencana."""
    actor = _actor()
    if frappe.session.user == "Guest" or not actor:
        frappe.throw("Login dulu.", frappe.PermissionError)
    from rescue_net.access_policy import can_manage_posko
    rows = frappe.get_all("RN Recovery Project", filters={"owner_type": "organization", "posko": posko, "is_deleted": 0,
                          "status": ["not in", ["completed", "cancelled"]]}, pluck="name", limit_page_length=100)
    if _action_auto_sync(rows):
        frappe.db.commit()
    kelola = can_manage_posko(actor, posko)
    out = []
    for r in frappe.get_all("RN Recovery Project", filters={"name": ["in", rows or [""]]},
                            fields=["name", "project_name", "project_type", "owner_id", "pic_account", "progress_percent",
                                    "status", "checklist_json", "target_finish_date"], order_by="target_finish_date asc"):
        if not (kelola or r.pic_account == actor.name or _boleh(actor, r.owner_id)):
            continue
        out.append({"id": r.name, "title": _bersih(r.project_name), "type": r.project_type, "progress": cint(r.progress_percent),
                    "status": r.status, "target": str(r.target_finish_date or ""), "checklist": _action_checklist(r.checklist_json)})
    return {"plans": out}
