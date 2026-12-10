"""Kebutuhan tertutup otomatis saat barang diterima (owner 2026-12-10:
"kebutuhan otomatis tertutup kalau barang sudah diterima").

Dipanggil dari controller RN Distribution Flow saat status kiriman berubah ke
received / partially_received, jadi semua jalur penerimaan ikut.

Aturan:
- Kiriman yang ditautkan ke kebutuhan (logistic_need) dihitung untuk kebutuhan itu.
- Kiriman tanpa tautan dicocokkan ke kebutuhan terbuka TERTUA di posko tujuan dengan
  nama barang + satuan yang sama (dan bencana yang sama), lalu ditautkan.
- Total diterima (semua kiriman bertaut, satuan sama) >= jumlah kebutuhan -> "fulfilled";
  belum cukup -> "in_progress" (kebutuhan tetap tampil, sebagian sudah datang).
- Kebutuhan "needs_review" (laporan belum dikonfirmasi posko) dan yang sudah ditutup
  tidak disentuh. Satuan berbeda (karung vs kg) tidak dihitung.
"""

import frappe

OPEN = ("open", "in_progress")
RECEIVED = ("received", "partially_received")


def _norm(text):
    return " ".join(str(text or "").lower().split())


def decide_status(need_quantity, need_unit, receipts):
    """receipts: [(qty, unit)]. Kembalikan (status_baru, total_diterima)."""
    total = sum(float(q or 0) for q, u in receipts
                if q and (not need_unit or not u or _norm(u) == _norm(need_unit)))
    if total <= 0:
        return None, 0.0
    if float(need_quantity or 0) <= 0 or total >= float(need_quantity):
        return "fulfilled", total
    return "in_progress", total


def remaining(need_quantity, need_unit, receipts):
    """Sisa yang belum diterima (tidak pernah negatif)."""
    _, total = decide_status(need_quantity, need_unit, receipts)
    return max(float(need_quantity or 0) - total, 0.0), total


def received_by_need(needs):
    """needs: baris dengan name/quantity/unit. Kembalikan {need: (diterima, sisa)} untuk kebutuhan bertaut kiriman diterima."""
    names = [n.name for n in needs]
    if not names:
        return {}
    rows = frappe.get_all("RN Distribution Flow",
                          filters={"logistic_need": ["in", names], "flow_status": ["in", list(RECEIVED)]},
                          fields=["logistic_need", "received_quantity", "received_unit", "unit"], limit_page_length=0)
    by = {}
    for r in rows:
        by.setdefault(r.logistic_need, []).append((r.received_quantity, r.received_unit or r.unit))
    out = {}
    for n in needs:
        if n.name in by:
            sisa, total = remaining(n.quantity, n.unit, by[n.name])
            out[n.name] = (total, sisa)
    return out


def pick_need(candidates, item_name, unit):
    """candidates: dict berurutan dari yang tertua. Pilih kebutuhan terbuka yang barang & satuannya sama."""
    item = _norm(item_name)
    for c in candidates:
        if str(c.get("need_status") or "open").lower() not in OPEN:
            continue
        if item not in (_norm(c.get("item_name")), _norm(c.get("raw_item_text"))):
            continue
        if unit and c.get("unit") and _norm(unit) != _norm(c.get("unit")):
            continue
        return c.get("name")
    return None


def after_flow_received(flow):
    """flow = dokumen RN Distribution Flow yang baru berstatus diterima."""
    if str(flow.flow_status or "") not in RECEIVED:
        return None
    unit = flow.received_unit or flow.unit
    need = flow.get("logistic_need")
    if not need:
        if not flow.destination_posko:
            return None
        filters = {"posko": flow.destination_posko, "need_status": ["in", list(OPEN)]}
        if flow.disaster_event:
            filters["disaster_event"] = flow.disaster_event
        cands = frappe.get_all("RN Logistic Need", filters=filters,
                               fields=["name", "item_name", "raw_item_text", "unit", "need_status"],
                               order_by="creation asc", limit_page_length=200)
        need = pick_need(cands, flow.item_name or flow.raw_item_text, unit)
        if not need:
            return None
        frappe.db.set_value("RN Distribution Flow", flow.name, "logistic_need", need, update_modified=False)
    nd = frappe.db.get_value("RN Logistic Need", need, ["quantity", "unit", "need_status"], as_dict=True)
    if not nd or str(nd.need_status or "open").lower() not in OPEN:
        return None
    rows = frappe.get_all("RN Distribution Flow",
                          filters={"logistic_need": need, "flow_status": ["in", list(RECEIVED)]},
                          fields=["name", "received_quantity", "received_unit", "unit"], limit_page_length=500)
    seen = {r.name for r in rows}
    receipts = [(r.received_quantity, r.received_unit or r.unit) for r in rows]
    if flow.name not in seen:   # baris kiriman ini mungkin belum terbaca ulang di transaksi yang sama
        receipts.append((flow.received_quantity, unit))
    status, total = decide_status(nd.quantity, nd.unit, receipts)
    if status and status != str(nd.need_status or "open").lower():
        frappe.db.set_value("RN Logistic Need", need, "need_status", status, update_modified=True)
    return {"need": need, "status": status, "received_total": total}
