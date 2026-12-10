"""Supervisi posko + catatan rencana kerja untuk pusat komando (owner 2026-12-10):
"petugas yang sifatnya supervisi diberi kewenangan untuk posko mana, di situ dia bisa view semua kerjaan /
aktivitas posko di bawah kendalinya dan bisa buat report di rencana kerja; di rencana kerja tambahan user bisa
buat catatan untuk dipelajari atau dipecahkan oleh pusat komando".

- Supervisor = penugasan posko berperan "coordinator" (dibuat pusat lewat CC Organisasi > Anggota & tugas).
- supervisi_board: semua posko yang diawasi, angka kerja, rencana kerja, aktivitas terbaru, catatan.
- Laporan rencana kerja tetap lewat api_org_cc.action_plan_posko_report (supervisor = pengelola posko itu).
- Catatan (RN Action Plan Note): siapa pun yang boleh melihat rencana bisa menulis; pusat (pengurus organisasi
  pemilik rencana) menanggapi dan menandai Dipelajari / Selesai dipecahkan.
"""

import frappe
from rescue_net.services import need_fulfilment
from frappe.rate_limiter import rate_limit
from frappe.utils import cint, now_datetime

KIND_LABEL = {"masalah": "Masalah — minta dipecahkan", "usulan": "Usulan", "pelajaran": "Pelajaran / temuan",
              "laporan": "Laporan supervisi"}
STATUS_LABEL = {"open": "Menunggu pusat", "in_review": "Sedang dipelajari", "solved": "Sudah dipecahkan",
                "noted": "Dicatat pusat"}
FLOW_JALAN = ["planned", "pickup_claimed", "assigned_pickup", "dispatched", "in_transit", "arrived_at_posko"]


def _actor():
    from rescue_net.access_policy import rn_actor
    return rn_actor()


def _login(actor):
    if frappe.session.user == "Guest" or not actor or not actor.get("name"):
        frappe.throw("Login dulu.", frappe.PermissionError)


def _clean(t):
    return (t or "").replace("[SIMULASI] ", "").strip()


def supervised_poskos(account):
    if not account:
        return []
    return frappe.get_all("RN Posko Assignment", filters={"user_account": account, "status": "approved",
                                                          "assignment_role": "coordinator"},
                          pluck="posko", limit_page_length=300)


def _name(account):
    from rescue_net.api_org_cc import _nama_akun
    return _nama_akun(account=account)


# ------------------------------------------------------------------ catatan rencana kerja

def _plan(project_id):
    p = frappe.db.get_value("RN Recovery Project", project_id,
                            ["name", "project_name", "owner_type", "owner_id", "posko", "pic_account", "disaster_event",
                             "is_deleted"], as_dict=True)
    if not p or p.owner_type != "organization" or cint(p.is_deleted):
        frappe.throw("Rencana kerja tidak ditemukan.", frappe.PermissionError)
    return p


def _is_pusat(actor, org):
    from rescue_net.api_org_cc import _boleh
    return _boleh(actor, org)


def _can_view_plan(actor, p):
    from rescue_net.access_policy import can_manage_posko
    if p.pic_account and p.pic_account == actor.get("name"):
        return True
    if p.posko and can_manage_posko(actor, p.posko):
        return True
    return _is_pusat(actor, p.owner_id)


def _note_row(n, can_respond=False):
    return {"id": n.name, "jenis": n.note_kind, "jenis_label": KIND_LABEL.get(n.note_kind, n.note_kind),
            "teks": n.note_text, "penulis": n.author_name, "waktu": str(n.creation or "")[:16],
            "status": n.note_status, "status_label": STATUS_LABEL.get(n.note_status, n.note_status),
            "tanggapan": n.response or "", "penanggap": n.responder_name or "", "ditanggapi": str(n.responded_at or "")[:16],
            "rencana": n.project, "posko": n.posko, "bisa_tanggapi": bool(can_respond)}


NOTE_FIELDS = ["name", "project", "posko", "organization", "note_kind", "note_text", "author_name", "note_status",
               "response", "responder_name", "responded_at", "creation"]


@frappe.whitelist()
def plan_notes(project_id):
    actor = _actor(); _login(actor)
    p = _plan(project_id)
    if not _can_view_plan(actor, p):
        frappe.throw("Anda tidak berwenang melihat rencana kerja ini.", frappe.PermissionError)
    pusat = _is_pusat(actor, p.owner_id)
    rows = frappe.get_all("RN Action Plan Note", filters={"project": p.name}, fields=NOTE_FIELDS,
                          order_by="creation desc", limit_page_length=100)
    return {"notes": [_note_row(n, pusat) for n in rows], "pusat": pusat,
            "jenis": [{"id": k, "label": v} for k, v in KIND_LABEL.items()],
            "status": [{"id": k, "label": v} for k, v in STATUS_LABEL.items()]}


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=60, seconds=3600)
def plan_note_add(project_id, note_text, note_kind="masalah"):
    actor = _actor(); _login(actor)
    p = _plan(project_id)
    if not _can_view_plan(actor, p):
        frappe.throw("Anda tidak berwenang menulis catatan di rencana kerja ini.", frappe.PermissionError)
    n = frappe.new_doc("RN Action Plan Note")
    n.project, n.posko, n.organization, n.disaster_event = p.name, p.posko, p.owner_id, p.disaster_event
    n.note_kind = note_kind if note_kind in KIND_LABEL else "masalah"
    n.note_text = note_text
    n.author_account, n.author_name = actor.name, _name(actor.name)
    n.note_status = "open"
    n.insert(ignore_permissions=True)
    _notify_pusat(p, n)
    return _note_row(n)


def _notify_pusat(p, n):
    from rescue_net.services import inbox as _ib
    pengurus = frappe.get_all("RN Organization Membership", filters={"organization": p.owner_id, "status": "approved",
                              "membership_role": ["in", ["owner", "deputy", "staff"]]}, pluck="user_account", limit_page_length=20)
    teks = "Catatan baru (%s) di rencana kerja '%s' dari %s: %s" % (
        KIND_LABEL.get(n.note_kind, n.note_kind), _clean(p.project_name), n.author_name, n.note_text[:140])
    for acc in set(pengurus) - {n.author_account}:
        try:
            _ib.notify_account(acc, teks)
        except Exception:
            frappe.log_error(frappe.get_traceback(), "RN: notifikasi catatan rencana")


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=120, seconds=3600)
def plan_note_respond(note, response=None, status="solved"):
    """Pusat komando menanggapi catatan dan menetapkan statusnya."""
    actor = _actor(); _login(actor)
    n = frappe.get_doc("RN Action Plan Note", note)
    p = _plan(n.project)
    if not _is_pusat(actor, p.owner_id):
        frappe.throw("Hanya pengurus pusat organisasi pemilik rencana yang dapat menanggapi catatan.", frappe.PermissionError)
    if status not in STATUS_LABEL:
        frappe.throw("Status tidak dikenal.")
    response = (response or "").strip()
    if status == "solved" and not response:
        frappe.throw("Tulis jalan keluarnya sebelum menandai catatan sudah dipecahkan.")
    n.note_status = status
    if response:
        n.response, n.responded_by, n.responder_name, n.responded_at = response, actor.name, _name(actor.name), now_datetime()
    n.save(ignore_permissions=True)
    if n.author_account and n.author_account != actor.name:
        from rescue_net.services import inbox as _ib
        _ib.notify_account(n.author_account, "Pusat menanggapi catatan Anda di '%s': %s%s" % (
            _clean(p.project_name), STATUS_LABEL[status], (" — " + response[:160]) if response else ""))
    return _note_row(n, True)


@frappe.whitelist()
def plan_notes_open(root_organization, include_children=0):
    """Kotak masuk pusat: catatan yang belum selesai di semua rencana organisasi (opsional + organisasi di bawahnya)."""
    actor = _actor(); _login(actor)
    if not _is_pusat(actor, root_organization):
        frappe.throw("Hanya pengurus organisasi.", frappe.PermissionError)
    from rescue_net.services.activity_trace import _org_tree
    orgs = _org_tree(root_organization) if cint(include_children) else {root_organization}
    rows = frappe.get_all("RN Action Plan Note", filters={"organization": ["in", list(orgs)],
                          "note_status": ["in", ["open", "in_review"]]}, fields=NOTE_FIELDS,
                          order_by="creation desc", limit_page_length=200)
    titles = {r.name: _clean(r.project_name) for r in frappe.get_all(
        "RN Recovery Project", filters={"name": ["in", list({r.project for r in rows}) or ["-"]]}, fields=["name", "project_name"])}
    out = []
    for r in rows:
        x = _note_row(r, True); x["rencana_judul"] = titles.get(r.project, r.project); out.append(x)
    return {"notes": out}


# ------------------------------------------------------------------ papan supervisi

@frappe.whitelist()
@rate_limit(limit=60, seconds=60)
def supervisi_board(disaster_event=None):
    actor = _actor(); _login(actor)
    names = supervised_poskos(actor.name)
    if not names:
        frappe.throw("Anda belum ditugaskan sebagai supervisor / komandan / koordinator posko. "
                     "Minta pusat komando menugaskan Anda di Control Centre Organisasi > Anggota & tugas.",
                     frappe.PermissionError)
    pos = frappe.get_all("RN Posko", filters={"name": ["in", names]},
                         fields=["name", "title", "posko_type", "organization", "disaster_event", "operational_status"],
                         limit_page_length=300)
    otitle = {o.name: _clean(o.title) for o in frappe.get_all("RN Organization", filters={
        "name": ["in", list({p.organization for p in pos if p.organization}) or ["-"]]}, fields=["name", "title"])}
    sset = [p.name for p in pos]
    needs = frappe.get_all("RN Logistic Need", filters={"posko": ["in", sset], "need_status": ["in", ["open", "in_progress"]]},
                           fields=["name", "posko", "item_name", "quantity", "unit", "urgency", "need_status", "creation"],
                           order_by="creation desc", limit_page_length=500)
    terima = need_fulfilment.received_by_need(needs[:60])
    masuk = frappe.get_all("RN Distribution Flow", filters={"destination_posko": ["in", sset], "flow_status": ["in", FLOW_JALAN]},
                           fields=["name", "destination_posko", "item_name", "quantity", "unit", "flow_status"], limit_page_length=500)
    keluar = frappe.get_all("RN Distribution Flow", filters={"source_posko": ["in", sset], "flow_status": ["in", FLOW_JALAN]},
                            fields=["name", "source_posko"], limit_page_length=500)
    from rescue_net.api_org_cc import _action_auto_sync, _action_checklist
    plan_rows = frappe.get_all("RN Recovery Project", filters={"owner_type": "organization", "posko": ["in", sset], "is_deleted": 0},
                               fields=["name", "project_name", "project_type", "owner_id", "posko", "progress_percent", "status",
                                       "checklist_json", "target_finish_date", "pic_name"],
                               order_by="target_finish_date asc", limit_page_length=300)
    open_plans = [r.name for r in plan_rows if r.status not in ("completed", "cancelled")]
    if open_plans and _action_auto_sync(open_plans):
        frappe.db.commit()
        plan_rows = frappe.get_all("RN Recovery Project", filters={"name": ["in", [r.name for r in plan_rows]]},
                                   fields=["name", "project_name", "project_type", "owner_id", "posko", "progress_percent",
                                           "status", "checklist_json", "target_finish_date", "pic_name"],
                                   order_by="target_finish_date asc")
    notes = frappe.get_all("RN Action Plan Note", filters={"posko": ["in", sset]}, fields=NOTE_FIELDS,
                           order_by="creation desc", limit_page_length=100)
    nopen = {}
    for n in notes:
        if n.note_status in ("open", "in_review"):
            nopen[n.project] = nopen.get(n.project, 0) + 1
    from collections import Counter
    cn, cm, ck = Counter(n.posko for n in needs), Counter(f.destination_posko for f in masuk), Counter(f.source_posko for f in keluar)
    cp = Counter(r.posko for r in plan_rows if r.status not in ("completed", "cancelled"))
    from rescue_net.api_auth import _POSKO_PAGE
    poskos = []
    for p in sorted(pos, key=lambda x: _clean(x.title)):
        page = _POSKO_PAGE.get(str(p.posko_type or "").lower(), "posko-detail.html").partition("#")[0]
        poskos.append({"id": p.name, "title": _clean(p.title), "jenis": p.posko_type, "organisasi": otitle.get(p.organization),
                       "status": p.operational_status, "kebutuhan": cn[p.name], "kiriman_masuk": cm[p.name],
                       "kiriman_keluar": ck[p.name], "rencana": cp[p.name],
                       "href": page + "?id=" + p.name + ("&event=" + p.disaster_event if p.disaster_event else ""),
                       "kelola": "kelola-posko.html?id=" + p.name})
    ptitle = {p.name: _clean(p.title) for p in pos}
    plans = [{"id": r.name, "title": _clean(r.project_name), "type": r.project_type, "posko": r.posko,
              "posko_title": ptitle.get(r.posko), "progress": cint(r.progress_percent), "status": r.status,
              "target": str(r.target_finish_date or ""), "pic": r.pic_name or "", "checklist": _action_checklist(r.checklist_json),
              "catatan_terbuka": nopen.get(r.name, 0)} for r in plan_rows]
    # aktivitas terbaru semua posko yang diawasi (termasuk posko organisasi di bawah pusat)
    from rescue_net.services import activity_trace
    events = sorted({p.disaster_event for p in pos if p.disaster_event})
    if disaster_event:
        events = [e for e in events if e == disaster_event] or events
    items = []
    for ev in events[:6]:
        try:
            out = activity_trace.collect(ev, "poskos", sset, limit=80, allow_poskos=set(sset))
            items.extend(out.get("items") or [])
        except Exception:
            frappe.log_error(frappe.get_traceback(), "RN: supervisi aktivitas")
    items.sort(key=lambda x: x.get("waktu") or "", reverse=True)
    for it in items:
        it["posko_title"] = _clean(it.get("posko_title"))
        it["teks"] = _clean(it.get("teks"))
    return {"poskos": poskos, "plans": plans, "aktivitas": items[:120],
            "kebutuhan": [{"posko": ptitle.get(n.posko), "barang": n.item_name, "jumlah": n.quantity, "satuan": n.unit,
                           "urgensi": n.urgency, "status": n.need_status,
                           "diterima": terima.get(n.name, (0, 0))[0], "sisa": terima.get(n.name, (0, n.quantity))[1]} for n in needs[:60]],
            "catatan": [_note_row(n) for n in notes[:40]],
            "ringkas": {"posko": len(poskos), "kebutuhan": len(needs), "kiriman_masuk": len(masuk),
                        "rencana_berjalan": len(open_plans), "catatan_terbuka": sum(nopen.values())}}
