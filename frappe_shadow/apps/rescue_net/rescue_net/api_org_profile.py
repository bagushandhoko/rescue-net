"""Profil Kerja Organisasi — halaman publik (owner 2026-11-08): ringkasan kerja satu organisasi beserta
organisasi anak/ortomnya: posko di peta, peran per bidang, alur bantuan & mitra, program & donasi,
kebutuhan terbuka, kredibilitas.

Privasi: tidak ada kontak pribadi, nama pasien, atau daftar anggota. Organisasi TERTUTUP hanya memberi
identitas, titik posko, dan angka gabungan; rincian per posko, alur, dan garis waktu dari posko organisasi
tertutup tidak dikirim.
"""
from collections import Counter, defaultdict

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import cint, flt

from rescue_net.services.drill import real_rows

ORG = "RN Organization"
POSKO = "RN Posko"
CLOSED_NEED = {"fulfilled", "closed", "cancelled", "met", "resolved", "done", "rejected"}
RECEIVED = {"received", "partially_received"}
TYPE_LABEL = {
    "logistics": "Logistik", "medical": "Medis", "kitchen": "Dapur Umum", "shelter": "Shelter",
    "transport": "Transportasi", "collection_hub": "Gudang / Collection Hub", "field_assessment": "Asesmen Lapangan",
    "communication": "Komunikasi", "equipment": "Alat Kerja", "volunteer": "Relawan", "sar": "SAR", "command": "Komando",
}
POSKO_PAGE = {
    "medical": "posko-medis-detail.html", "shelter": "shelter-detail.html", "kitchen": "dapur-umum.html",
    "transport": "posko-distribusi.html", "equipment": "posko-alat.html", "communication": "alat-komunikasi.html",
    "volunteer": "management-relawan.html", "sar": "search-found.html",
}


def _is_open(org_row):
    return str(org_row.get("privacy_mode") or "").lower() == "open"


def _org_rows(names):
    return {o.name: o for o in frappe.get_all(
        ORG, filters={"name": ["in", list(names)]},
        fields=["name", "title", "organization_type", "verification_status", "trust_level", "privacy_mode",
                "parent_organization", "status", "contact_person", "trusted_verifier_count",
                "identity_verification_status", "brand_color"])}


def _posko_events(posko_names):
    out = defaultdict(set)
    if not posko_names:
        return out
    for r in frappe.get_all("RN Posko Served Event", filters={"parent": ["in", posko_names], "parenttype": POSKO},
                            fields=["parent", "disaster_event"], limit_page_length=0):
        if r.disaster_event:
            out[r.parent].add(r.disaster_event)
    return out


def _count_by_posko(doctype, poskos, extra=None):
    if not poskos:
        return Counter()
    flt_ = {"posko": ["in", poskos]}
    flt_.update(extra or {})
    return Counter(r.posko for r in frappe.get_all(doctype, filters=flt_, fields=["posko"], limit_page_length=0))


@frappe.whitelist(allow_guest=True)
@rate_limit(limit=120, seconds=60)
def org_profile(organization, disaster_event=None, include_children=1):
    if not organization or not frappe.db.exists(ORG, organization):
        frappe.throw("Organisasi tidak ditemukan.")
    root = _org_rows([organization])[organization]
    if str(root.status or "").lower() in ("rejected", "suspended"):
        frappe.throw("Organisasi ini tidak ditampilkan.")

    child_names = frappe.get_all(ORG, filters={"parent_organization": organization}, pluck="name")
    child_names = [c for c in child_names if c != organization]
    if not cint(include_children):  # Control Centre Organisasi: default hanya organisasi itu sendiri (owner 2026-12-01)
        child_names = []
    orgs = _org_rows([organization] + child_names)
    for c in list(child_names):
        if str(orgs[c].status or "").lower() in ("rejected", "suspended"):
            orgs.pop(c, None)
            child_names.remove(c)
    open_orgs = {n for n, o in orgs.items() if _is_open(o)}

    # ---- posko ------------------------------------------------------------------------------------------------
    poskos = real_rows(frappe.get_all(
        POSKO, filters={"organization": ["in", list(orgs)]},
        fields=["name", "title", "posko_type", "organization", "latitude", "longitude", "operational_status",
                "disaster_event", "address"], limit_page_length=500))
    served = _posko_events([p.name for p in poskos])
    for p in poskos:
        p.events = set(served.get(p.name, set()))
        if p.disaster_event:
            p.events.add(p.disaster_event)
    all_events = set().union(*[p.events for p in poskos]) if poskos else set()
    ev_rows = {e.name: e for e in frappe.get_all("RN Disaster Event", filters={"name": ["in", list(all_events) or [""]]},
                                                 fields=["name", "title", "event_status", "event_type"])}
    if disaster_event:
        poskos = [p for p in poskos if disaster_event in p.events]

    names = [p.name for p in poskos]
    open_names = [p.name for p in poskos if p.organization in open_orgs]
    by_name = {p.name: p for p in poskos}

    # ---- angka kerja ------------------------------------------------------------------------------------------
    cases = _count_by_posko("RN Medical Case", names)
    missing = _count_by_posko("RN Missing Person Report", names)
    found = _count_by_posko("RN Found Person Report", names)
    vols = _count_by_posko("RN Volunteer Assignment", names)
    portions = Counter()
    for r in frappe.get_all("RN Kitchen Production", filters={"posko": ["in", names or [""]]},
                            fields=["posko", "portions"], limit_page_length=0):
        portions[r.posko] += cint(r.portions)
    occupancy = {}
    for r in frappe.get_all("RN Shelter Occupancy", filters={"posko": ["in", names or [""]]},
                            fields=["posko", "current_occupancy", "capacity_total", "creation"],
                            order_by="creation asc", limit_page_length=0):
        occupancy[r.posko] = (cint(r.current_occupancy), cint(r.capacity_total))
    flows = frappe.get_all(
        "RN Distribution Flow",
        filters=[["flow_status", "!=", "cancelled"]],
        or_filters=[["source_posko", "in", names or [""]], ["destination_posko", "in", names or [""]]],
        fields=["name", "source_posko", "destination_posko", "item_name", "quantity", "unit", "flow_status",
                "transport_space", "transport_provider", "transport_type", "modified"],
        order_by="modified desc", limit_page_length=500)
    received_in = [f for f in flows if f.destination_posko in by_name and f.flow_status in RECEIVED]
    sent_out = [f for f in flows if f.source_posko in by_name]
    needs = frappe.get_all("RN Logistic Need", filters={"posko": ["in", names or [""]]},
                           fields=["posko", "item_name", "quantity", "unit", "urgency", "need_status"],
                           order_by="modified desc", limit_page_length=200)
    needs = [n for n in needs if str(n.need_status or "").lower() not in CLOSED_NEED]

    totals = {
        "posko": len(poskos),
        "posko_aktif": sum(1 for p in poskos if str(p.operational_status or "active").lower() in ("active", "aktif", "open")),
        "bencana": len({e for p in poskos for e in p.events}),
        "organisasi": len(orgs),
        "anggota": sum(_member_count(o) for o in orgs),
        "kiriman_diterima": len(received_in),
        "kiriman_keluar": len(sent_out),
        "pasien": sum(cases.values()),
        "porsi": sum(portions.values()),
        "dicari": sum(missing.values()),
        "ditemukan": sum(found.values()),
        "penugasan_relawan": sum(vols.values()),
        "pengungsi": sum(o[0] for o in occupancy.values()),
        "kebutuhan_terbuka": len(needs),
    }

    def metrics(pn):
        m = {}
        if cases[pn]: m["pasien"] = cases[pn]
        if portions[pn]: m["porsi"] = portions[pn]
        if pn in occupancy: m["pengungsi"], m["kapasitas"] = occupancy[pn]
        if missing[pn]: m["dicari"] = missing[pn]
        if found[pn]: m["ditemukan"] = found[pn]
        if vols[pn]: m["penugasan_relawan"] = vols[pn]
        rin = sum(1 for f in received_in if f.destination_posko == pn)
        if rin: m["kiriman_diterima"] = rin
        out = sum(1 for f in sent_out if f.source_posko == pn)
        if out: m["kiriman_keluar"] = out
        return m

    posko_out = []
    for p in poskos:
        is_open = p.organization in open_orgs
        row = {"id": p.name, "title": p.title, "type": p.posko_type, "type_label": TYPE_LABEL.get(p.posko_type, p.posko_type),
               "organization": p.organization, "organization_title": orgs[p.organization].title,
               "lat": flt(p.latitude) if p.latitude not in (None, "") else None,
               "lng": flt(p.longitude) if p.longitude not in (None, "") else None,
               "status": p.operational_status, "open": is_open,
               "events": sorted(e for e in p.events if e in ev_rows),
               "href": POSKO_PAGE.get(p.posko_type, "posko-detail.html")}
        if is_open:
            row["metrics"] = metrics(p.name)
        posko_out.append(row)

    # peran per bidang (gabungan, aman untuk organisasi tertutup)
    roles = {}
    for p in poskos:
        r = roles.setdefault(p.posko_type, {"type": p.posko_type, "label": TYPE_LABEL.get(p.posko_type, p.posko_type),
                                            "posko": 0, "metrics": Counter()})
        r["posko"] += 1
        for k, v in metrics(p.name).items():
            if k != "kapasitas":
                r["metrics"][k] += v
    roles = [dict(r, metrics=dict(r["metrics"])) for r in sorted(roles.values(), key=lambda x: -x["posko"])]

    # ---- alur & mitra (hanya dari posko organisasi terbuka) ---------------------------------------------------
    def ptitle(n):
        return frappe.db.get_value(POSKO, n, "title") if n else None

    def porg(n):
        o = frappe.db.get_value(POSKO, n, "organization") if n else None
        return (o, frappe.db.get_value(ORG, o, "title")) if o else (None, None)

    partners = {}
    alur = []
    for f in [x for x in flows if (x.source_posko in open_names or x.destination_posko in open_names)][:60]:
        src_org, src_title = porg(f.source_posko)
        dst_org, dst_title = porg(f.destination_posko)
        carrier_title = None
        if f.transport_space and frappe.db.exists("RN Transport Space", f.transport_space):
            cp = frappe.db.get_value("RN Transport Space", f.transport_space, "coordination_posko")
            c_org, c_title = porg(cp)
            if c_org and c_org not in orgs:
                partners.setdefault(c_org, {"organization": c_org, "title": c_title, "peran": set()})["peran"].add("angkutan")
            carrier_title = frappe.db.get_value("RN Transport Space", f.transport_space, "provider_name")
        if src_org and src_org not in orgs:
            partners.setdefault(src_org, {"organization": src_org, "title": src_title, "peran": set()})["peran"].add("pengirim bantuan")
        if dst_org and dst_org not in orgs:
            partners.setdefault(dst_org, {"organization": dst_org, "title": dst_title, "peran": set()})["peran"].add("penerima")
        alur.append({"dari": ptitle(f.source_posko) or "Donatur / umum", "ke": ptitle(f.destination_posko), "barang": f.item_name,
                     "jumlah": flt(f.quantity), "satuan": f.unit, "status": f.flow_status,
                     "angkutan": carrier_title or f.transport_provider, "waktu": str(f.modified)})
    partners = [dict(v, peran=sorted(v["peran"])) for v in partners.values()]

    # ---- program & donasi ---------------------------------------------------------------------------------------
    progs = frappe.get_all("RN Donor Program", filters={"owner_type": "organization", "owner_id": ["in", list(orgs)],
                                                        "status": ["!=", "cancelled"]},
                           fields=["name", "program_name", "status", "budget_target", "budget_received", "disaster_event",
                                   "owner_id", "public_visibility", "target_location"], limit_page_length=100)
    programs = []
    for pr in progs:
        if str(pr.public_visibility or "public").lower() in ("private", "internal", "hidden"):
            continue
        if disaster_event and pr.disaster_event != disaster_event:
            continue
        dons = frappe.get_all("RN Cash Donation", filters={"donor_program": pr.name, "status": ["in", ["received", "confirmed"]]},
                              fields=["amount"], limit_page_length=0)
        upd = frappe.get_all("RN Donor Program Update", filters={"program": pr.name},
                             fields=["update_title", "progress_percent", "observed_at", "creation", "public_visibility"],
                             order_by="creation desc", limit_page_length=5)
        upd = [u for u in upd if str(u.public_visibility or "public").lower() not in ("private", "internal", "hidden")]
        programs.append({"id": pr.name, "event": pr.disaster_event, "title": pr.program_name, "status": pr.status, "lokasi": pr.target_location,
                         "target": flt(pr.budget_target), "terkumpul": flt(pr.budget_received),
                         "donatur": len(dons), "dana_terkonfirmasi": sum(flt(d.amount) for d in dons),
                         "organisasi": orgs[pr.owner_id].title,
                         "progres": cint(upd[0].progress_percent) if upd else 0,
                         "update_terakhir": upd[0].update_title if upd else None})

    # ---- garis waktu (posko organisasi terbuka) -----------------------------------------------------------------
    timeline = []
    for f in received_in:
        if f.destination_posko in open_names:
            timeline.append({"waktu": str(f.modified), "jenis": "logistik",
                             "teks": f"{ptitle(f.destination_posko)} menerima {flt(f.quantity):g} {f.unit or ''} {f.item_name or ''}".strip()})
    for r in frappe.get_all("RN Kitchen Production", filters={"posko": ["in", open_names or [""]]},
                            fields=["posko", "portions", "meal_name", "creation"], order_by="creation desc", limit_page_length=10):
        timeline.append({"waktu": str(r.creation), "jenis": "dapur", "teks": f"{ptitle(r.posko)} memasak {cint(r.portions)} porsi"})
    for r in frappe.get_all("RN Medical Case", filters={"posko": ["in", open_names or [""]]},
                            fields=["posko", "triage_status", "creation"], order_by="creation desc", limit_page_length=10):
        timeline.append({"waktu": str(r.creation), "jenis": "medis",
                         "teks": f"{ptitle(r.posko)} melayani 1 pasien" + (f" (triase {r.triage_status})" if r.triage_status else "")})
    for r in frappe.get_all("RN Missing Person Report", filters={"posko": ["in", open_names or [""]]},
                            fields=["posko", "creation"], order_by="creation desc", limit_page_length=5):
        timeline.append({"waktu": str(r.creation), "jenis": "sar", "teks": f"{ptitle(r.posko)} menerima laporan orang hilang"})
    for p in programs:
        if p["update_terakhir"]:
            timeline.append({"waktu": "", "jenis": "program", "teks": f"{p['title']}: {p['update_terakhir']}"})
    timeline.sort(key=lambda t: t["waktu"], reverse=True)

    checklist = {
        "identitas_organisasi": str(root.verification_status or "").lower() not in ("", "pending", "unverified", "self_reported"),
        "kontak_person": bool(root.contact_person),
        "trusted_verifier": cint(root.trusted_verifier_count) > 0,
    }
    org_list = [{"id": n, "title": o.title, "type": o.organization_type, "verification_status": o.verification_status,
                 "open": n in open_orgs, "is_root": n == organization} for n, o in orgs.items()]

    return {
        "organization": {"id": organization, "title": root.title, "type": root.organization_type,
                         "verification_status": root.verification_status, "trust_level": root.trust_level,
                         "open": organization in open_orgs, "brand_color": root.brand_color,
                         "parent": ({"id": root.parent_organization, "title": frappe.db.get_value(ORG, root.parent_organization, "title")}
                                    if root.parent_organization else None)},
        "organizations": org_list,
        "events": [{"id": e.name, "title": e.title, "status": e.event_status, "type": e.event_type} for e in ev_rows.values()],
        "disaster_event": disaster_event,
        "totals": totals,
        "poskos": posko_out,
        "roles": roles,
        "partners": partners,
        "alur": alur[:25],
        "programs": programs,
        "needs": [{"posko": ptitle(n.posko), "item": n.item_name, "jumlah": flt(n.quantity), "satuan": n.unit,
                   "urgensi": n.urgency} for n in needs if n.posko in open_names][:30],
        "timeline": timeline[:20],
        "checklist": checklist,
    }


def _member_count(org):
    return frappe.db.count("RN Organization Membership", {"organization": org, "status": "approved"})


@frappe.whitelist(allow_guest=True)
@rate_limit(limit=60, seconds=60)
def org_list():
    """Organisasi induk yang punya posko — untuk memilih profil (tanpa kontak)."""
    counts = Counter(r.organization for r in real_rows(frappe.get_all(
        POSKO, filters={"organization": ["is", "set"]}, fields=["organization", "disaster_event"], limit_page_length=0)))
    rows = frappe.get_all(ORG, filters={"name": ["in", list(counts) or [""]]},
                          fields=["name", "title", "organization_type", "verification_status", "privacy_mode",
                                  "parent_organization", "status"], limit_page_length=0)
    rows = real_rows(rows)  # Mode Operasional Riil: organisasi berjudul [SIMULASI] tidak tampil
    parents = Counter(r.parent_organization for r in frappe.get_all(ORG, filters={"parent_organization": ["is", "set"]},
                                                                   fields=["parent_organization"], limit_page_length=0))
    out = []
    for r in rows:
        if r.parent_organization or str(r.status or "").lower() in ("rejected", "suspended"):
            continue
        out.append({"id": r.name, "title": r.title, "type": r.organization_type, "verification_status": r.verification_status,
                    "open": _is_open(r), "posko": counts[r.name], "organisasi_anak": parents[r.name]})
    return sorted(out, key=lambda x: (-x["posko"], x["title"] or ""))


@frappe.whitelist(allow_guest=True)
@rate_limit(limit=60, seconds=60)
def community_activity(disaster_event):
    """Owner 2026-11-09: "profil = apa yang dilakukan dalam penanganan bencana" — for the public at large
    (perorangan / tanpa organisasi). Activities only: counts, item kinds, programs, poskos. NO names,
    contacts or report texts."""
    from rescue_net.control_centre.ecosystem import canonical_event
    event = canonical_event(disaster_event)
    if not event or not frappe.db.exists("RN Disaster Event", event):
        frappe.throw("Bencana tidak ditemukan.", frappe.DoesNotExistError)
    title = frappe.db.get_value("RN Disaster Event", event, "title")

    def rows(dt, fields, extra=None):
        if not frappe.db.exists("DocType", dt):
            return []
        f = {"disaster_event": event}
        f.update(extra or {})
        cols = [c for c in fields if frappe.get_meta(dt).has_field(c) or c == "name"]
        return frappe.get_all(dt, filters=f, fields=cols, limit_page_length=5000)

    reports = rows("RN Community Report", ["name", "report_type", "posko"])
    rtype = Counter((r.report_type or "lainnya") for r in reports)

    offers = rows("RN Aid Offer", ["name", "item_name", "quantity", "unit"])
    items = defaultdict(float)
    units = {}
    for o in offers:
        k = (o.item_name or "barang").strip()
        items[k] += flt(o.quantity)
        units.setdefault(k, o.unit or "")

    poskos = {p.name: p for p in frappe.get_all("RN Posko", filters={"disaster_event": event},
                                                 fields=["name", "title", "posko_type", "organization"], limit_page_length=2000)}
    programs = {p.name: p for p in frappe.get_all("RN Donor Program",
                                                   filters={"disaster_event": event, "status": ["!=", "cancelled"],
                                                            "public_visibility": "summary_public"},
                                                   fields=["name", "program_name"], limit_page_length=500)}
    dons = rows("RN Cash Donation", ["name", "donor_program", "amount"], {"status": "received"})
    per_prog = defaultdict(lambda: [0, 0.0])
    for d in dons:
        if d.donor_program in programs:
            per_prog[d.donor_program][0] += 1
            per_prog[d.donor_program][1] += flt(d.amount)

    assigns = rows("RN Volunteer Assignment", ["name", "posko"])
    per_posko = Counter(a.posko for a in assigns if a.posko)

    tools = rows("RN Resource Profile", ["name", "category", "owner_type"])
    tools = [t for t in tools if (t.owner_type or "").lower() not in ("organization", "posko")]

    missing = len(rows("RN Missing Person Report", ["name"]))
    found = len(rows("RN Found Person Report", ["name"]))
    lone = [p for p in poskos.values() if not p.organization]

    return {
        "disaster_event": event, "event_title": title,
        "laporan": {"total": len(reports), "per_jenis": [{"jenis": k, "n": n} for k, n in rtype.most_common(8)],
                    "ke_posko": sum(1 for r in reports if r.posko)},
        "bantuan_barang": {"total": len(offers),
                           "barang": [{"item": k, "jumlah": round(v, 2), "satuan": units.get(k)}
                                      for k, v in sorted(items.items(), key=lambda x: -x[1])[:10]]},
        "donasi": {"jumlah": sum(v[0] for v in per_prog.values()), "total": sum(v[1] for v in per_prog.values()),
                   "program": [{"program": programs[k].program_name, "n": v[0], "total": v[1],
                                "href": "program-khusus.html?program=" + k} for k, v in
                               sorted(per_prog.items(), key=lambda x: -x[1][1])]},
        "relawan": {"penugasan": len(assigns),
                    "posko": [{"posko": poskos[k].title if k in poskos else k, "n": n,
                               "href": "posko-detail.html?id=" + k} for k, n in per_posko.most_common(10)]},
        "alat": {"jumlah": len(tools), "kategori": [{"kategori": k or "lainnya", "n": n}
                                                    for k, n in Counter(t.category for t in tools).most_common(8)]},
        "sar": {"hilang": missing, "ditemukan": found},
        "posko_perorangan": [{"title": p.title, "jenis": p.posko_type, "href": "posko-detail.html?id=" + p.name}
                             for p in lone[:20]],
    }


@frappe.whitelist(allow_guest=True)
@rate_limit(limit=60, seconds=60)
def activity_history(disaster_event, scope="all", scope_id=None, kind=None, limit=200):
    """Riwayat kegiatan per bencana — semua / satu organisasi (+anak) / satu posko / masyarakat umum.
    Organisasi tertutup: hanya angka untuk orang luar (lihat services.activity_trace)."""
    from rescue_net.control_centre.ecosystem import canonical_event
    from rescue_net.services import activity_trace
    event = canonical_event(disaster_event)
    if not event or not frappe.db.exists("RN Disaster Event", event):
        frappe.throw("Bencana tidak ditemukan.", frappe.DoesNotExistError)
    scope = (scope or "all").strip().lower()
    if scope not in ("all", "organisasi", "posko", "masyarakat"):
        frappe.throw("Lingkup tidak dikenal.")
    title, sub, href = "Semua pihak", None, None
    if scope == "organisasi":
        o = frappe.db.get_value("RN Organization", scope_id, ["name", "title", "privacy_mode"], as_dict=True) if scope_id else None
        if not o:
            frappe.throw("Organisasi tidak ditemukan.", frappe.DoesNotExistError)
        title, sub, href = o.title, "Organisasi " + ("terbuka" if (o.privacy_mode or "") == "open" else "tertutup — rincian hanya untuk anggota"), \
            "profil-organisasi.html?id=" + o.name
    elif scope == "posko":
        p = frappe.db.get_value("RN Posko", scope_id, ["name", "title", "organization", "posko_type"], as_dict=True) if scope_id else None
        if not p:
            frappe.throw("Posko tidak ditemukan.", frappe.DoesNotExistError)
        title = p.title
        sub = (frappe.db.get_value("RN Organization", p.organization, "title") if p.organization else "Posko perorangan")
        href = "posko-detail.html?id=" + p.name
    elif scope == "masyarakat":
        title, sub, href = "Masyarakat Umum", "Warga, relawan dan donatur perorangan (tanpa organisasi)", "kegiatan-masyarakat.html"
    out = activity_trace.collect(event, scope, scope_id, kind=(kind or None), limit=limit)
    out.update({"disaster_event": event, "event_title": frappe.db.get_value("RN Disaster Event", event, "title"),
                "scope": scope, "scope_id": scope_id, "title": title, "subtitle": sub, "href": href})
    return out


@frappe.whitelist(allow_guest=True)
@rate_limit(limit=60, seconds=60)
def ecosystem_performance(disaster_event):
    """Ekosistem: siapa yang terlibat (organisasi sebagai satu kesatuan + masyarakat umum) dan kinerjanya — angka saja."""
    from rescue_net.control_centre.ecosystem import canonical_event
    from rescue_net.services import activity_trace
    event = canonical_event(disaster_event)
    if not event or not frappe.db.exists("RN Disaster Event", event):
        frappe.throw("Bencana tidak ditemukan.", frappe.DoesNotExistError)
    return {"disaster_event": event, "event_title": frappe.db.get_value("RN Disaster Event", event, "title"),
            "pihak": activity_trace.performance_by_party(event)}


# --- Template operasi (owner 2026-11-22): menu khusus Edisi Tertutup BNPB/BPBD, TNI, PMI -------------
# Satu definisi menu dipakai CT202 (DMS Edisi Tertutup) dan RN untuk organisasi tertutup.
OPERATION_TEMPLATES = ("umum", "bnpb", "tni", "pmi", "kementerian", "pemda")


def clean_operation_template(value):
    value = (value or "umum").strip().lower()
    if value not in OPERATION_TEMPLATES:
        frappe.throw("Template operasi tidak valid (umum/bnpb/tni/pmi/kementerian/pemda).")
    return value


@frappe.whitelist()
def my_operation_template():
    """Template operasi organisasi pengguna yang sedang login (keanggotaan disetujui).

    Hanya organisasi TERTUTUP yang mendapat menu khusus; organisasi terbuka selalu 'umum'.
    Tamu ditolak (PermissionError) karena rn_actor wajib login.
    """
    from rescue_net.access_policy import rn_actor
    actor = rn_actor()
    orgs = frappe.get_all(
        "RN Organization Membership",
        filters={"user_account": actor.name, "status": "approved"},
        pluck="organization", order_by="creation asc",
    )
    rows = []
    for name in orgs:
        row = frappe.db.get_value(ORG, name, ["name", "title", "privacy_mode", "operation_template"], as_dict=True)
        if row:
            template = (row.operation_template or "umum") if row.privacy_mode == "closed" else "umum"
            rows.append({"organization": row.name, "title": row.title, "template": template})
    chosen = next((r for r in rows if r["template"] != "umum"), rows[0] if rows else None)
    return {
        "template": chosen["template"] if chosen else "umum",
        "organization": chosen["organization"] if chosen else None,
        "organizations": rows,
    }


@frappe.whitelist(methods=["POST"])
def set_operation_template(organization, template):
    """Pemilik organisasi (atau System Manager / otoritas komando) mengganti template operasi."""
    from rescue_net.access_policy import can_manage_organization, rn_actor
    actor = rn_actor()
    if not can_manage_organization(actor, organization):
        frappe.throw("Anda tidak dapat mengubah template organisasi ini", frappe.PermissionError)
    template = clean_operation_template(template)
    doc = frappe.get_doc(ORG, organization)
    doc.operation_template = template
    doc.save(ignore_permissions=True)
    return {"organization": doc.name, "template": doc.operation_template, "privacy_mode": doc.privacy_mode}
