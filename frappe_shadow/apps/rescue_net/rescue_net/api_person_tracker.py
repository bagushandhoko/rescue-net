"""Pelacak perjalanan orang (owner 2026-12-12: "bisa untuk petugas yang kawal logistik, relawan yang sedang perjalanan
ke lokasi, pengelola posko yang mau dilacak"). Owner set the rules:
- the person starts it from their own phone (Traccar Client, same OsmAnd endpoint as armada) and can stop it any time;
- positions are NOT public: only managers of the chosen posko (and system managers) see them;
- it switches itself off when the person presses "Sudah sampai" or after at most 24 hours.
Positions are kept 7 days."""

from datetime import timedelta

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import get_datetime, now_datetime

from rescue_net.access_policy import approved_member, approved_posko_assignment, can_manage_posko, is_system_manager, rn_actor

MAX_HOURS = 24
KEEP_DAYS = 7
TRAIL_POINTS = 300
ROLES = {"pengelola_posko": "Pengelola posko", "petugas_kawal": "Petugas kawal logistik", "relawan": "Relawan dalam perjalanan",
         "lainnya": "Lainnya"}


def _hash(token):
    from rescue_net.api_armada import _hash_token

    return _hash_token(token)


def _server_url():
    from rescue_net.api_armada import TRACKER_PATH

    return (frappe.utils.get_url() or "").rstrip("/") + TRACKER_PATH


def _volunteer_poskos(user_account):
    out = set()
    for p in frappe.get_all("RN Volunteer Profile", filters={"user_account": user_account},
                            fields=["name", "assigned_posko"], limit_page_length=50):
        if p.assigned_posko:
            out.add(p.assigned_posko)
        out.update(frappe.get_all("RN Volunteer Assignment", filters={"volunteer": p.name,
                                  "assignment_status": ["not in", ["cancelled", "rejected", "completed"]]},
                                  pluck="posko", limit_page_length=50))
    out.update(frappe.get_all("RN Volunteer Booking", filters={"user_account": user_account,
                              "status": ["in", ["requested", "confirmed"]]}, pluck="posko", limit_page_length=50))
    return {p for p in out if p}


def _may_track_for(actor, posko):
    """The person must belong to the posko: manager, posko assignment, member of its organisation, or a volunteer
    assigned/booked to it."""
    if not actor or not frappe.db.exists("RN Posko", posko):
        return False
    if can_manage_posko(actor, posko):
        return True
    if not actor.name:
        return False
    if approved_posko_assignment(actor.name, posko):
        return True
    org = frappe.db.get_value("RN Posko", posko, "organization")
    if org and approved_member(actor.name, org):
        return True
    return posko in _volunteer_poskos(actor.name)


def _expire_old():
    now = now_datetime()
    for t in frappe.get_all("RN Person Tracker", filters={"status": "aktif", "expires_at": ["<", now]}, pluck="name",
                            limit_page_length=500):
        frappe.db.set_value("RN Person Tracker", t, {"status": "selesai", "token_hash": None, "ended_at": now,
                                                     "ended_reason": "otomatis (batas waktu)"}, update_modified=False)
    frappe.db.delete("RN Person Position", {"recorded_at": ["<", now - timedelta(days=KEEP_DAYS)]})


def _row(t, with_person=True):
    r = {"name": t.name, "posko": t.posko, "posko_title": frappe.db.get_value("RN Posko", t.posko, "title"),
         "role": t.person_role, "role_label": ROLES.get(t.person_role, t.person_role), "purpose": t.purpose or "",
         "transport_space": t.transport_space or "", "status": t.status, "started_at": str(t.started_at or "")[:16],
         "expires_at": str(t.expires_at or "")[:16], "last_at": str(t.last_at or "")[:16],
         "last_pos": [t.last_lat, t.last_lng] if t.last_at else None}
    if with_person:
        r["person"] = frappe.db.get_value("RN User Account", t.user_account, "title") or "Petugas"
    return r


FIELDS = ["name", "user_account", "posko", "person_role", "purpose", "transport_space", "status", "started_at", "expires_at",
          "last_lat", "last_lng", "last_at"]


@frappe.whitelist()
def my_poskos():
    """Poskos the current person can choose (for the page outside Pengaturan Posko)."""
    actor = rn_actor()
    names = set()
    if actor.name:
        names |= _volunteer_poskos(actor.name)
        if actor.posko:
            names.add(actor.posko)
        names.update(frappe.get_all("RN Posko Assignment", filters={"user_account": actor.name, "status": "approved"},
                                    pluck="posko", limit_page_length=50))
    rows = frappe.get_all("RN Posko", filters={"name": ["in", list(names)]}, fields=["name", "title"]) if names else []
    return {"poskos": [{"name": r.name, "title": r.title} for r in rows], "roles": ROLES}


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=30, seconds=3600)
def start(posko, person_role="relawan", purpose="", hours=MAX_HOURS, transport_space=None):
    actor = rn_actor()
    if not actor.name:
        frappe.throw("Akun Rescue-Net (bukan admin sistem) diperlukan untuk melacak perjalanan Anda.")
    if not _may_track_for(actor, posko):
        frappe.throw("Anda bukan pengelola, anggota, atau relawan posko ini.", frappe.PermissionError)
    if person_role not in ROLES:
        person_role = "lainnya"
    try:
        hours = max(1, min(MAX_HOURS, int(float(hours or MAX_HOURS))))
    except (TypeError, ValueError):
        hours = MAX_HOURS
    if transport_space and not frappe.db.exists("RN Transport Space", transport_space):
        transport_space = None
    _expire_old()
    now = now_datetime()
    for old in frappe.get_all("RN Person Tracker", filters={"user_account": actor.name, "status": "aktif"}, pluck="name"):
        frappe.db.set_value("RN Person Tracker", old, {"status": "selesai", "token_hash": None, "ended_at": now,
                                                       "ended_reason": "diganti pelacak baru"}, update_modified=False)
    import secrets

    token = "rp" + secrets.token_urlsafe(18).replace("-", "x").replace("_", "y")
    doc = frappe.get_doc({"doctype": "RN Person Tracker", "user_account": actor.name, "posko": posko,
                          "disaster_event": frappe.db.get_value("RN Posko", posko, "disaster_event"),
                          "person_role": person_role, "purpose": (purpose or "")[:140], "transport_space": transport_space,
                          "status": "aktif", "token_hash": _hash(token), "started_at": now,
                          "expires_at": now + timedelta(hours=hours)}).insert(ignore_permissions=True)
    return {"tracker": doc.name, "token": token, "server_url": _server_url(), "expires_at": str(doc.expires_at)[:16]}


@frappe.whitelist(methods=["POST"])
def stop(tracker, reason="sudah sampai"):
    actor = rn_actor()
    t = frappe.db.get_value("RN Person Tracker", tracker, ["name", "user_account", "posko", "status"], as_dict=True)
    if not t:
        frappe.throw("Pelacak tidak ditemukan.")
    if not (actor.name and t.user_account == actor.name) and not can_manage_posko(actor, t.posko):
        frappe.throw("Hanya orangnya sendiri atau pengelola posko yang bisa mematikan pelacak ini.", frappe.PermissionError)
    frappe.db.set_value("RN Person Tracker", t.name, {"status": "selesai", "token_hash": None, "ended_at": now_datetime(),
                                                      "ended_reason": (reason or "")[:60]}, update_modified=False)
    return {"tracker": t.name, "status": "selesai"}


@frappe.whitelist()
def mine():
    actor = rn_actor()
    _expire_old()
    if not actor.name:
        return {"rows": []}
    rows = frappe.get_all("RN Person Tracker", filters={"user_account": actor.name}, fields=FIELDS,
                          order_by="started_at desc", limit_page_length=5)
    return {"rows": [_row(t, with_person=False) for t in rows]}


def _visible_poskos(actor, posko=None, disaster_event=None):
    if posko:
        return [posko] if can_manage_posko(actor, posko) else []
    filters = {"status": "aktif"}
    if disaster_event:
        filters["disaster_event"] = disaster_event
    cand = set(frappe.get_all("RN Person Tracker", filters=filters, pluck="posko", limit_page_length=500))
    return [p for p in cand if can_manage_posko(actor, p)]


@frappe.whitelist()
def board(posko=None, disaster_event=None):
    """Active trackers the current user may see (managers of the posko; system managers all). Never for Guest."""
    actor = rn_actor()
    _expire_old()
    poskos = _visible_poskos(actor, posko, disaster_event)
    if not poskos:
        return {"rows": [], "can_view": bool(posko) and False}
    rows = frappe.get_all("RN Person Tracker", filters={"status": "aktif", "posko": ["in", poskos]}, fields=FIELDS,
                          order_by="last_at desc", limit_page_length=200)
    return {"rows": [_row(t) for t in rows], "can_view": True}


@frappe.whitelist()
def trail(tracker):
    actor = rn_actor()
    t = frappe.db.get_value("RN Person Tracker", tracker, ["name", "user_account", "posko"], as_dict=True)
    if not t:
        frappe.throw("Pelacak tidak ditemukan.")
    if not (actor.name and t.user_account == actor.name) and not can_manage_posko(actor, t.posko):
        frappe.throw("Tidak berwenang.", frappe.PermissionError)
    pts = frappe.get_all("RN Person Position", filters={"tracker": t.name}, fields=["latitude", "longitude", "recorded_at"],
                         order_by="recorded_at desc", limit_page_length=TRAIL_POINTS)
    return {"tracker": t.name, "points": [[p.latitude, p.longitude, str(p.recorded_at)[:16]] for p in reversed(pts)]}


def record_osmand(dev, lat, lng, acc, at):
    """Called by api_armada.osmand when the code is not an armada code. True = code belongs to a person tracker."""
    t = frappe.db.get_value("RN Person Tracker", {"token_hash": _hash(dev), "status": "aktif"},
                            ["name", "expires_at", "last_at"], as_dict=True)
    if not t:
        return False
    now = now_datetime()
    if t.expires_at and get_datetime(t.expires_at) < now:
        frappe.db.set_value("RN Person Tracker", t.name, {"status": "selesai", "token_hash": None, "ended_at": now,
                                                          "ended_reason": "otomatis (batas waktu)"}, update_modified=False)
        return True
    if lat is None or lng is None:
        return True
    frappe.get_doc({"doctype": "RN Person Position", "tracker": t.name, "latitude": lat, "longitude": lng,
                    "accuracy_m": acc, "recorded_at": at}).insert(ignore_permissions=True)
    if not t.last_at or at >= get_datetime(t.last_at):
        frappe.db.set_value("RN Person Tracker", t.name, {"last_lat": lat, "last_lng": lng, "last_at": at,
                                                          "last_accuracy_m": acc or 0}, update_modified=False)
    return True
