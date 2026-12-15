"""Frontend bridge — map context and points, evidence context and upload."""

import base64
import math
import uuid
from collections import defaultdict

import frappe
from frappe.utils import flt, now_datetime
from frappe.utils.file_manager import save_file

from rescue_net.access_policy import (
    can_edit_event,
    editable_disaster_events,
    is_system_manager,
    rn_actor,
)
from rescue_net.reference_resolver import (
    resolve_disaster_event,
    resolve_posko,
)

from rescue_net.frontend_bridge.common import (  # noqa: F401
    OBJECT_DOCTYPE_MAP,
    _actor,
    _canonical_event,
    _canonical_posko,
)


@frappe.whitelist()
def map_context(
    disaster_event,
):
    _actor()

    event = _canonical_event(
        disaster_event
    )

    rows = frappe.get_all(
        "RN Map Point",
        filters={
            "disaster_event":
                event
        },
        fields=[
            "name",
            "disaster_event",
            "object_type",
            "object_id",
            "label",
            "description",
            "latitude",
            "longitude",
            "location_text",
            "point_status",
            "priority",
            "creation",
            "modified",
        ],
        order_by="creation desc",
        limit_page_length=3000,
    )

    points = []

    for row in rows:
        item = dict(row)
        item["id"] = row.name
        item["created_at"] = (
            row.creation
        )
        item["updated_at"] = (
            row.modified
        )
        points.append(item)

    summary = {
        "total_points":
            len(points),
        "active_points":
            sum(
                1
                for p in points
                if (
                    p.get(
                        "point_status"
                    )
                    in (
                        "active",
                        "open",
                        None,
                        "",
                    )
                )
            ),
        "urgent_points":
            sum(
                1
                for p in points
                if p.get("priority")
                in (
                    "urgent",
                    "critical",
                )
            ),
    }

    return {
        "disaster_event_id":
            event,
        "points":
            points,
        "map_points":
            points,
        "summary":
            summary,
        "generated_at":
            now_datetime(),
    }


@frappe.whitelist()
def create_map_point(
    disaster_event,
    object_type=None,
    object_id=None,
    label=None,
    description=None,
    latitude=None,
    longitude=None,
    location_text=None,
    point_status="active",
    priority="normal",
):
    actor = _actor()

    event = _canonical_event(
        disaster_event
    )

    label = (
        str(label or "").strip()
    )

    if not label:
        frappe.throw(
            "Label map point wajib diisi"
        )

    doc = frappe.new_doc(
        "RN Map Point"
    )

    doc.disaster_event = event
    doc.object_type = object_type
    doc.object_id = object_id
    doc.label = label
    doc.description = description
    doc.latitude = flt(latitude)
    doc.longitude = flt(longitude)
    doc.location_text = location_text
    doc.point_status = (
        point_status or "active"
    )
    doc.priority = (
        priority or "normal"
    )
    doc.observed_at = now_datetime()

    if getattr(
        actor,
        "name",
        None,
    ):
        doc.created_by_user = (
            actor.name
        )

    doc.insert(
        ignore_permissions=True
    )

    return {
        "id":
            doc.name,
        "map_point":
            doc.name,
        "disaster_event_id":
            doc.disaster_event,
        "label":
            doc.label,
        "point_status":
            doc.point_status,
        "priority":
            doc.priority,
    }


def _set_if(
    doc,
    fieldname,
    value,
):
    if (
        value is not None
        and doc.meta.has_field(
            fieldname
        )
    ):
        doc.set(
            fieldname,
            value,
        )


def _evidence_rows(
    disaster_event=None,
):
    meta = frappe.get_meta(
        "RN Evidence File"
    )

    wanted = [
        "name",
        "disaster_event",
        "posko",
        "node_id",
        "reference_doctype",
        "reference_name",
        "linked_doctype",
        "linked_name",
        "linked_object_type",
        "linked_object_id",
        "object_type",
        "object_id",
        "file_url",
        "file_name",
        "evidence_type",
        "caption",
        "verification_status",
        "uploaded_by",
        "created_by_user",
        "observed_at",
        "creation",
        "modified",
    ]

    valid = set(
        meta.get_valid_columns()
    )

    fields = [
        x
        for x in wanted
        if (
            x == "name"
            or x in valid
        )
    ]

    filters = {}

    if (
        disaster_event
        and "disaster_event" in valid
    ):
        filters["disaster_event"] = (
            disaster_event
        )

    rows = frappe.get_all(
        "RN Evidence File",
        filters=filters,
        fields=fields,
        order_by="creation desc",
        limit_page_length=3000,
    )

    result = []

    for row in rows:
        item = dict(row)

        item["id"] = row.name

        item.setdefault(
            "linked_object_type",
            item.get(
                "object_type"
            )
            or item.get(
                "reference_doctype"
            )
            or item.get(
                "linked_doctype"
            ),
        )

        item.setdefault(
            "linked_object_id",
            item.get(
                "object_id"
            )
            or item.get(
                "reference_name"
            )
            or item.get(
                "linked_name"
            ),
        )

        item.setdefault(
            "created_at",
            item.get("creation"),
        )

        result.append(item)

    return result


@frappe.whitelist()
def evidence_context(
    disaster_event=None,
):
    _actor()

    event = (
        _canonical_event(
            disaster_event
        )
        if disaster_event
        else None
    )

    # Unified feed shared with the Control Centre "Bukti Lapangan" panel so
    # both surfaces show the same evidence records for an event.
    try:
        from rescue_net.api_control_centre import event_evidence

        if event:
            unified = event_evidence(event) or []

            if unified:
                return unified
    except Exception:
        frappe.log_error(
            frappe.get_traceback(),
            "evidence_context unified feed",
        )

    return _evidence_rows(
        event
    )


def _evidence_visibility(actor, node_id, public):
    """'public' / 'internal' for a new evidence upload (see upload_evidence)."""
    from frappe.utils import cint
    want_public = str(public).strip().lower() in ("1", "true", "yes", "on") or public is True
    if not node_id:
        return "public"                                   # masyarakat umum, tanpa posko
    posko = _canonical_posko(node_id)
    org = frappe.db.get_value("RN Posko", posko, "organization") if posko else None
    closed = bool(org and frappe.db.get_value("RN Organization", org, "privacy_mode") == "closed")
    if not closed:
        return "public"
    from rescue_net.logistics.common import _can_operate
    if not (getattr(actor, "name", None) and _can_operate(actor, posko)) and not _is_org_member(actor, org):
        frappe.throw("Posko ini milik organisasi tertutup — hanya anggotanya yang dapat mengirim bukti atas nama posko ini. "
                     "Kirim tanpa memilih posko bila Anda warga.", frappe.PermissionError)
    return "public" if want_public else "internal"


def _is_org_member(actor, org):
    if not getattr(actor, "name", None):
        return False
    return bool(frappe.db.exists("RN Organization Membership", {"user_account": actor.name, "organization": org,
                                                                "status": "approved"}))


@frappe.whitelist()
def evidence_upload_options(disaster_event=None):
    """Posko yang boleh dipakai pengirim untuk bukti + apakah organisasinya tertutup (form Bukti Lapangan)."""
    actor = _actor()
    from rescue_net.logistics.common import _can_operate
    event = _canonical_event(disaster_event) if disaster_event else None
    from rescue_net.control_centre.common import serving_posko_names
    names = serving_posko_names(event) if event else []
    rows = frappe.get_all("RN Posko", filters={"name": ["in", names or ["-"]]},
                          fields=["name", "title", "organization"], limit_page_length=500)
    orgs = {o.name: o for o in frappe.get_all("RN Organization", filters={"name": ["in", [r.organization for r in rows
            if r.organization] or ["-"]]}, fields=["name", "title", "privacy_mode"], limit_page_length=0)}
    out = []
    for r in rows:
        o = orgs.get(r.organization)
        closed = bool(o and o.privacy_mode == "closed")
        mine = bool(getattr(actor, "name", None)) and (_can_operate(actor, r.name) or (o and _is_org_member(actor, o.name)))
        if closed and not mine:
            continue
        out.append({"id": r.name, "title": r.title, "organization": o.title if o else "", "closed": closed, "mine": bool(mine)})
    out.sort(key=lambda x: (not x["mine"], x["title"] or ""))
    return {"poskos": out}


@frappe.whitelist()
def upload_evidence(
    filename,
    content_base64,
    disaster_event,
    node_id=None,
    linked_object_type=None,
    linked_object_id=None,
    evidence_type="photo",
    uploaded_by=None,
    caption=None,
    public=None,
):
    actor = _actor()
    # owner 2026-11-09: bukti boleh dikirim masyarakat umum & anggota posko (termasuk organisasi tertutup).
    # Organisasi tertutup: internal kecuali pengirim mencentang "terbuka untuk publik"; lainnya publik.
    visibility = _evidence_visibility(actor, node_id, public)

    event = _canonical_event(
        disaster_event
    )

    if not filename:
        frappe.throw(
            "Nama file wajib diisi"
        )

    if not content_base64:
        frappe.throw(
            "Isi file kosong"
        )

    try:
        content = base64.b64decode(
            content_base64
        )
    except Exception:
        frappe.throw(
            "Base64 evidence tidak valid"
        )

    if not content:
        frappe.throw(
            "File evidence kosong"
        )

    file_doc = save_file(
        filename,
        content,
        None,
        None,
        is_private=0 if visibility == "public" else 1,
    )

    evidence = frappe.new_doc(
        "RN Evidence File"
    )

    # RN Evidence File is named by legacy_id (autoname field:legacy_id) — without it every upload from the
    # Bukti Lapangan form failed with "Legacy ID is required" (found 2026-11-02, simulasi bukti foto Krakatau).
    _set_if(
        evidence,
        "legacy_id",
        "evidence-" + frappe.generate_hash(length=16),
    )

    _set_if(
        evidence,
        "title",
        (caption or filename or "")[:140] or None,
    )

    # the doctype stores the file as file_path / filename (no file_url column) — without these the upload
    # was saved without its file and never appeared in any evidence feed.
    _set_if(evidence, "file_path", file_doc.file_url)
    _set_if(evidence, "filename", filename)
    _set_if(evidence, "size_bytes", len(content))
    _set_if(evidence, "mime_type", getattr(file_doc, "file_type", None))

    _set_if(
        evidence,
        "disaster_event",
        event,
    )

    posko = (
        _canonical_posko(node_id)
        if node_id
        else None
    )

    _set_if(
        evidence,
        "posko",
        posko,
    )

    _set_if(
        evidence,
        "node_id",
        node_id,
    )

    _set_if(
        evidence,
        "file_url",
        file_doc.file_url,
    )

    _set_if(
        evidence,
        "file_name",
        filename,
    )

    _set_if(
        evidence,
        "evidence_type",
        evidence_type,
    )

    _set_if(
        evidence,
        "caption",
        caption,
    )

    _set_if(
        evidence,
        "verification_status",
        "pending",
    )

    _set_if(evidence, "visibility", visibility)

    # Owner 15 Des 2026 (simulasi DMS): kolom Uploader di Evidence Center kosong karena form mengirim
    # uploaded_by="" -> catat akun yang login (RN User Account); nilai dari klien hanya bila tanpa akun.
    _set_if(
        evidence,
        "uploaded_by",
        getattr(actor, "name", None) or uploaded_by or None,
    )

    if getattr(
        actor,
        "name",
        None,
    ):
        _set_if(
            evidence,
            "created_by_user",
            actor.name,
        )

    ref_doctype = (
        OBJECT_DOCTYPE_MAP.get(
            linked_object_type
        )
    )

    for fieldname in (
        "linked_object_type",
        "object_type",
    ):
        _set_if(
            evidence,
            fieldname,
            linked_object_type,
        )

    for fieldname in (
        "linked_object_id",
        "object_id",
    ):
        _set_if(
            evidence,
            fieldname,
            linked_object_id,
        )

    if ref_doctype:
        _set_if(
            evidence,
            "reference_doctype",
            ref_doctype,
        )

        _set_if(
            evidence,
            "linked_doctype",
            ref_doctype,
        )

    _set_if(
        evidence,
        "reference_name",
        linked_object_id,
    )

    _set_if(
        evidence,
        "linked_name",
        linked_object_id,
    )

    _set_if(
        evidence,
        "observed_at",
        now_datetime(),
    )

    evidence.insert(
        ignore_permissions=True
    )

    return {
        "id":
            evidence.name,
        "evidence":
            evidence.name,
        "file_url":
            file_doc.file_url,
        "private":
            visibility != "public",
        "public":
            visibility == "public",
        "visibility":
            visibility,
        "verification_status":
            getattr(
                evidence,
                "verification_status",
                None,
            ),
    }
