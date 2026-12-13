"""Cari Armada — public view on Manajemen Distribusi (owner 2026-11-02).

"halaman publik manajemen distribusi: filter untuk memilih, waktu dan lokasi terdekat; jika mau eksekusi harus
login; menggambarkan ketersediaan dan yang sedang digunakan." Every armada (RN Transport Space) serving the
disaster with: availability (tersedia / penuh / sedang dipakai), remaining capacity, schedule, and distance from
the viewer. Read-only and guest-safe (no handover phone numbers); booking happens on the posko page after login.
"""

import math

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import flt, get_datetime, getdate, now_datetime

from rescue_net.reference_resolver import resolve_disaster_event

IN_USE = {"reserved", "assigned", "in_transit"}
DONE = {"arrived", "completed", "cancelled"}
STATUS_LABEL = {"tersedia": "Tersedia", "penuh": "Penuh", "dipakai": "Sedang dipakai", "lewat": "Jadwal lewat",
                "selesai": "Perjalanan selesai"}
TYPE_LABEL = {"darat": "Darat", "laut": "Laut", "udara": "Udara", "lainnya": "Lainnya"}


def _km(a_lat, a_lng, b_lat, b_lng):
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(b_lng - a_lng) / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


@frappe.whitelist(allow_guest=True)
@rate_limit(limit=120, seconds=60)
def armada_finder(disaster_event=None, transport_type=None, date_from=None, date_to=None, lat=None, lng=None,
                  status=None, cargo_type=None):
    from rescue_net.control_centre.common import serving_transport_names
    from rescue_net.logistics.transport import CARGO_TYPES
    cargo_type = (cargo_type or "").strip().lower() or None

    event = resolve_disaster_event(disaster_event) if disaster_event else None
    names = serving_transport_names(event) if event else frappe.get_all("RN Transport Space", pluck="name",
                                                                       limit_page_length=1000)
    from rescue_net.services.drill import hidden_posko_names, real_rows
    hidden = hidden_posko_names() if names else set()
    if hidden:
        # latihan + (Mode Operasional Riil) armada posko simulasi tidak tampil, juga tanpa filter bencana
        names = [r.name for r in frappe.get_all("RN Transport Space", filters={"name": ["in", names]},
                                                fields=["name", "coordination_posko"], limit_page_length=0)
                 if r.coordination_posko not in hidden]
    if not names:
        return {"rows": [], "counts": {}, "logged_in": frappe.session.user != "Guest"}
    rows = frappe.get_all("RN Transport Space", filters={"name": ["in", names]}, fields=[
        "name", "title", "provider_name", "transport_type", "route_origin", "route_destination", "departure_at",
        "eta_at", "departure_time", "capacity_weight_kg", "capacity_volume_m3", "own_load_kg", "own_load_m3",
        "capacity_committed_kg", "capacity_committed_m3", "transport_status", "coordination_posko", "booking_policy",
        "volunteer_capacity_seats", "current_location", "service_mode", "position_lat", "position_lng",
        "position_at", "accepted_cargo_types", "cargo_cutoff_at"], limit_page_length=1000)
    rows = real_rows(rows, key="__none__")  # Mode Operasional Riil: armada berjudul [SIMULASI] tidak tampil
    pk = {p.name: p for p in frappe.get_all(
        "RN Posko", filters={"name": ["in", list({r.coordination_posko for r in rows if r.coordination_posko}) or ["-"]]},
        fields=["name", "title", "latitude", "longitude", "city_name"])}
    me_lat, me_lng = _num(lat), _num(lng)
    d_from = getdate(date_from) if date_from else None
    d_to = getdate(date_to) if date_to else None
    out, counts = [], {"tersedia": 0, "penuh": 0, "dipakai": 0, "lewat": 0, "selesai": 0}
    now = now_datetime()
    for r in rows:
        st = r.transport_status or "available"
        # owner 2026-11-09: armada yang perjalanannya selesai tetap terhitung ("Selesai N") dan bisa dilihat lewat
        # filter Status = Perjalanan selesai, tapi tidak tampil di daftar biasa (tidak bisa dipesan lagi).
        if st in DONE and status != "selesai":
            counts["selesai"] += 1
            continue
        cap_kg, cap_m3 = flt(r.capacity_weight_kg), flt(r.capacity_volume_m3)
        left_kg = max(0.0, cap_kg - flt(r.own_load_kg) - flt(r.capacity_committed_kg)) if cap_kg else None
        left_m3 = max(0.0, cap_m3 - flt(r.own_load_m3) - flt(r.capacity_committed_m3)) if cap_m3 else None
        if st in DONE:
            avail = "selesai"
        elif st in IN_USE:
            avail = "dipakai"
        elif (left_kg is not None and left_kg <= 0) and (left_m3 is None or left_m3 <= 0):
            avail = "penuh"
        else:
            avail = "tersedia"
        dep = get_datetime(r.departure_at) if r.departure_at else None
        # still "available" but its departure has passed: the posko has not updated it — don't offer it as free
        if avail == "tersedia" and dep and dep < now:
            avail = "lewat"
        if (d_from or d_to) and dep:
            if (d_from and dep.date() < d_from) or (d_to and dep.date() > d_to):
                continue
        if transport_type and r.transport_type != transport_type:
            continue
        p = pk.get(r.coordination_posko)
        km = None
        if me_lat is not None and me_lng is not None:
            if r.position_lat and r.position_lng:
                km = round(_km(me_lat, me_lng, float(r.position_lat), float(r.position_lng)), 1)
            elif p and p.latitude and p.longitude:
                km = round(_km(me_lat, me_lng, float(p.latitude), float(p.longitude)), 1)
        counts[avail] += 1
        if status and avail != status:
            continue
        acc = [k for k in (r.accepted_cargo_types or "").split(",") if k]
        if cargo_type and acc and cargo_type not in acc:
            continue
        out.append({
            "name": r.name, "title": r.title or r.provider_name, "provider": r.provider_name,
            "type": r.transport_type, "type_label": TYPE_LABEL.get(r.transport_type, r.transport_type or "-"),
            "route": (r.route_origin or "-") + " → " + (r.route_destination or "-"),
            "departure": str(dep)[:16] if dep else (r.departure_time or "")[:16], "flexible": not dep,
            "eta": str(r.eta_at)[:16] if r.eta_at else "",
            "capacity_kg": cap_kg or None, "capacity_m3": cap_m3 or None, "left_kg": left_kg, "left_m3": left_m3,
            "seats": r.volunteer_capacity_seats or 0, "status": avail, "status_label": STATUS_LABEL[avail],
            "raw_status": st, "open_booking": r.booking_policy == "open",
            # owner 2026-11-23: jenis barang yang diterima armada (kosong = semua jenis) + batas serah barang
            "cargo_types": [CARGO_TYPES.get(k, k) for k in acc], "cargo_cutoff": str(r.cargo_cutoff_at or "")[:16],
            "posko": r.coordination_posko, "posko_title": p.title if p else "", "city": p.city_name if p else "",
            "km": km, "location": r.current_location or "",
            # owner 2026-11-02: live GPS position when the posko shares it, else the posko's own location
            "pos": ([r.position_lat, r.position_lng] if r.position_lat and r.position_lng else
                    ([float(p.latitude), float(p.longitude)] if p and p.latitude and p.longitude else None)),
            "pos_live": bool(r.position_lat and r.position_lng), "pos_at": str(r.position_at or "")[:16],
            "href": "posko-distribusi.html?id=" + (r.coordination_posko or "") + ("&event=" + event if event else ""),
        })
    out.sort(key=lambda x: ({"tersedia": 0, "penuh": 1, "dipakai": 2, "lewat": 3, "selesai": 4}[x["status"]],
                            x["km"] if x["km"] is not None else 1e9, x["departure"] or "9999"))
    return {"rows": out, "counts": counts, "logged_in": frappe.session.user != "Guest"}


# --- posisi armada dari GPS (owner 2026-11-02) ---------------------------------------------------------------
TRAIL_POINTS = 40
MIN_SECONDS = 20       # a phone tracking every few seconds must not flood the trail
MIN_METERS = 15


def _can_update(space):
    """The posko that RUNS the armada (its managers / org coordinator / command), or whoever registered it.
    Stricter than editing the armada (any member of the organisation): found in simulation 2026-11-02 — a sibling
    posko of the same organisation could move another posko's armada on the public map."""
    from rescue_net.access_policy import can_manage_posko, is_system_manager, rn_actor

    if is_system_manager():
        return True
    actor = rn_actor(required=False)
    return bool(actor and ((space.coordination_posko and can_manage_posko(actor, space.coordination_posko))
                           or space.created_by_user == actor.name))


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=240, seconds=3600)
def update_armada_position(transport_space, latitude, longitude, accuracy_m=None, source="gps"):
    """The posko that runs this armada shares where it is now (phone GPS, or a point typed by hand)."""
    from frappe.utils import now_datetime

    from rescue_net.access_policy import rn_actor

    space = frappe.db.get_value("RN Transport Space", transport_space,
                                ["name", "coordination_posko", "created_by_user", "position_lat", "position_lng",
                                 "position_at"], as_dict=True)
    if not space:
        frappe.throw("Armada tidak ditemukan.")
    if not _can_update(space):
        frappe.throw("Hanya posko pengelola armada ini yang bisa memperbarui posisinya.", frappe.PermissionError)
    lat, lng = _num(latitude), _num(longitude)
    if lat is None or lng is None or not (-90 <= lat <= 90 and -180 <= lng <= 180) or (lat == 0 and lng == 0):
        frappe.throw("Koordinat tidak valid.")
    now = now_datetime()
    if space.position_at and space.position_lat is not None:
        age = (now - get_datetime(space.position_at)).total_seconds()
        moved = _km(float(space.position_lat), float(space.position_lng), lat, lng) * 1000
        if age < MIN_SECONDS and moved < MIN_METERS:
            return {"transport_space": space.name, "skipped": True, "position_at": str(space.position_at)}
    actor = rn_actor(required=False)
    frappe.get_doc({"doctype": "RN Transport Position", "transport_space": space.name, "latitude": lat, "longitude": lng,
                    "accuracy_m": _num(accuracy_m), "recorded_at": now, "source": "manual" if source == "manual" else "gps",
                    "recorded_by": actor.name if actor else None}).insert(ignore_permissions=True)
    frappe.db.set_value("RN Transport Space", space.name, {"position_lat": lat, "position_lng": lng, "position_at": now},
                        update_modified=False)
    return {"transport_space": space.name, "skipped": False, "position_at": str(now)}


@frappe.whitelist(allow_guest=True)
@rate_limit(limit=240, seconds=60)
def armada_trail(transport_space):
    """Public trail (last points, 3 days) of one armada for the map."""
    from frappe.utils import add_days, now_datetime

    if not frappe.db.exists("RN Transport Space", transport_space):
        frappe.throw("Armada tidak ditemukan.")
    rows = frappe.get_all("RN Transport Position", filters={"transport_space": transport_space,
                                                            "recorded_at": [">=", add_days(now_datetime(), -3)]},
                          fields=["latitude", "longitude", "recorded_at"], order_by="recorded_at desc",
                          limit_page_length=TRAIL_POINTS)
    return {"transport_space": transport_space,
            "points": [[r.latitude, r.longitude, str(r.recorded_at)[:16]] for r in reversed(rows)]}


# --- pelacak gratis lewat aplikasi Traccar Client (owner 2026-12-12: "pelacak gratis install") ------------------
# Peramban HP berhenti mengirim posisi saat layar mati. Traccar Client (Android/iOS, gratis) tetap mengirim di latar
# belakang memakai protokol OsmAnd ke URL server. Pengelola armada membuat kode rahasia per armada; yang disimpan
# hanya sha256-nya, kode aslinya ditampilkan sekali. Kode = "Device identifier" di aplikasi.
TRACKER_PATH = "/rescue-net-frappe/api/method/rescue_net.api_armada.osmand"
TRACKER_MAX_AGE_DAYS = 3
TRACKER_MAX_FUTURE_MIN = 10


def _hash_token(token):
    import hashlib

    return hashlib.sha256(str(token or "").strip().encode()).hexdigest()


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=60, seconds=3600)
def tracker_token(transport_space, action="create"):
    """create / rotate: new secret code for the tracker app (shown once). revoke: tracker off."""
    import secrets

    space = frappe.db.get_value("RN Transport Space", transport_space,
                                ["name", "coordination_posko", "created_by_user", "tracker_token_at"], as_dict=True)
    if not space:
        frappe.throw("Armada tidak ditemukan.")
    if not _can_update(space):
        frappe.throw("Hanya posko pengelola armada ini yang bisa mengatur pelacaknya.", frappe.PermissionError)
    if action == "revoke":
        frappe.db.set_value("RN Transport Space", space.name, {"tracker_token_hash": None, "tracker_token_at": None},
                            update_modified=False)
        return {"transport_space": space.name, "active": False}
    if action not in ("create", "rotate"):
        frappe.throw("Tindakan tidak dikenal.")
    token = "rn" + secrets.token_urlsafe(18).replace("-", "x").replace("_", "y")
    now = now_datetime()
    frappe.db.set_value("RN Transport Space", space.name, {"tracker_token_hash": _hash_token(token), "tracker_token_at": now},
                        update_modified=False)
    base = (frappe.utils.get_url() or "").rstrip("/")
    return {"transport_space": space.name, "active": True, "token": token, "created_at": str(now)[:16],
            "server_url": base + TRACKER_PATH}


@frappe.whitelist()
def tracker_status(transport_space):
    """For the armada manager: is a tracker code set, and the last position the app sent."""
    space = frappe.db.get_value("RN Transport Space", transport_space,
                                ["name", "coordination_posko", "created_by_user", "tracker_token_hash", "tracker_token_at"],
                                as_dict=True)
    if not space:
        frappe.throw("Armada tidak ditemukan.")
    if not _can_update(space):
        frappe.throw("Hanya posko pengelola armada ini yang bisa melihat pelacaknya.", frappe.PermissionError)
    last = frappe.get_all("RN Transport Position", filters={"transport_space": space.name, "source": "traccar"},
                          fields=["recorded_at", "latitude", "longitude"], order_by="recorded_at desc", limit_page_length=1)
    base = (frappe.utils.get_url() or "").rstrip("/")
    return {"transport_space": space.name, "active": bool(space.tracker_token_hash),
            "created_at": str(space.tracker_token_at or "")[:16], "server_url": base + TRACKER_PATH,
            "last_at": str(last[0].recorded_at)[:16] if last else "",
            "last_pos": [last[0].latitude, last[0].longitude] if last else None}


def _osmand_fields():
    """Read both the classic OsmAnd query (id, lat, lon, timestamp, accuracy) and the JSON body newer Traccar Client
    versions POST ({"device_id": .., "location": {"timestamp": .., "coords": {"latitude", "longitude", "accuracy"}}})."""
    f = frappe.local.form_dict or {}
    dev, lat, lng, acc, ts = f.get("id") or f.get("deviceid"), f.get("lat"), f.get("lon"), f.get("accuracy"), f.get("timestamp")
    loc = f.get("location")
    if isinstance(loc, str):
        try:
            loc = frappe.parse_json(loc)
        except Exception:
            loc = None
    if isinstance(loc, dict):
        c = loc.get("coords") or {}
        dev = dev or f.get("device_id")
        lat, lng = c.get("latitude", lat), c.get("longitude", lng)
        acc, ts = c.get("accuracy", acc), loc.get("timestamp", ts)
    return dev, _num(lat), _num(lng), _num(acc), ts


def _osmand_time(ts):
    """unix seconds / milliseconds or ISO text -> naive local datetime; None when missing/unreadable."""
    import datetime

    from frappe.utils import convert_utc_to_system_timezone

    if ts in (None, ""):
        return None
    try:
        v = float(ts)
        if v > 1e11:
            v /= 1000.0
        utc = datetime.datetime.fromtimestamp(v, datetime.timezone.utc)
    except (TypeError, ValueError):
        try:
            utc = datetime.datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
        except ValueError:
            return None
        if utc.tzinfo is None:
            return utc
    return convert_utc_to_system_timezone(utc).replace(tzinfo=None)


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"])
@rate_limit(limit=3600, seconds=3600)
def osmand(**kwargs):
    """Position from the Traccar Client app (OsmAnd protocol). The device identifier is the armada's secret code.
    Answers 200 with an empty body when stored or skipped (the app keeps retrying anything else)."""
    from datetime import timedelta

    dev, lat, lng, acc, ts = _osmand_fields()
    # Frappe only commits POST/PUT; classic OsmAnd / older Traccar Client send GET (found live 2026-12-12)
    frappe.local.flags.commit = True
    if not dev:
        # opened in a browser (owner 2026-12-12 saw "Internal Server Error"): explain instead of an error page
        return ("Alamat ini khusus untuk aplikasi Traccar Client (Server URL), bukan untuk dibuka di peramban. "
                "Isi alamat ini dan kode pelacak armada di aplikasi.")
    space = len(str(dev)) >= 12 and frappe.db.get_value(
        "RN Transport Space", {"tracker_token_hash": _hash_token(dev)}, ["name", "position_lat", "position_lng", "position_at"],
        as_dict=True)
    if not space and len(str(dev)) >= 12:
        # not an armada code: maybe a person's trip tracker (owner 2026-12-12, api_person_tracker)
        from rescue_net.api_person_tracker import record_osmand

        now = now_datetime()
        at = min(_osmand_time(ts) or now, now)
        ok = (lat is not None and lng is not None and -90 <= lat <= 90 and -180 <= lng <= 180 and not (lat == 0 and lng == 0)
              and at >= now - timedelta(days=TRACKER_MAX_AGE_DAYS))
        if record_osmand(dev, lat if ok else None, lng if ok else None, acc, at):
            return ""
    if not space:
        try:   # shape only, never the code itself (diagnosing new Traccar Client formats)
            req = frappe.request
            body = (req.get_data(as_text=True) or "")[:600] if req else ""
            import re as _re
            body = _re.sub(r"[A-Za-z0-9_-]{12,}", lambda m: "<%d>" % len(m.group(0)), body)
            frappe.logger("rn_tracker").warning("osmand 403 ct=%s keys=%s devlen=%s body=%s", req and req.content_type,
                                                sorted((frappe.local.form_dict or {}).keys()), len(str(dev)), body)
        except Exception:
            pass
        # plain 403 (frappe.throw renders an HTML error page that itself crashes for Guest on this site)
        frappe.local.response.http_status_code = 403
        return "Kode pelacak tidak dikenal. Buat kode di Pengaturan Posko > Armada > Pasang pelacak gratis."
    if lat is None or lng is None or not (-90 <= lat <= 90 and -180 <= lng <= 180) or (lat == 0 and lng == 0):
        return ""   # no fix yet: accept silently so the app does not resend it forever
    now = now_datetime()
    at = _osmand_time(ts) or now
    if at > now + timedelta(minutes=TRACKER_MAX_FUTURE_MIN) or at < now - timedelta(days=TRACKER_MAX_AGE_DAYS):
        return ""
    if at > now:
        at = now
    newer = not space.position_at or at >= get_datetime(space.position_at)
    if newer and space.position_at and space.position_lat is not None:
        age = (at - get_datetime(space.position_at)).total_seconds()
        moved = _km(float(space.position_lat), float(space.position_lng), lat, lng) * 1000
        if age < MIN_SECONDS and moved < MIN_METERS:
            return ""
    frappe.get_doc({"doctype": "RN Transport Position", "transport_space": space.name, "latitude": lat, "longitude": lng,
                    "accuracy_m": acc, "recorded_at": at, "source": "traccar"}).insert(ignore_permissions=True)
    if newer:   # points buffered offline arrive late: they fill the trail but never move the armada backwards
        frappe.db.set_value("RN Transport Space", space.name, {"position_lat": lat, "position_lng": lng, "position_at": at},
                            update_modified=False)
    return ""
