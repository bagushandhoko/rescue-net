"""Catatan pada rencana kerja untuk dipelajari / dipecahkan pusat komando (owner 2026-12-10)."""
import frappe
from frappe.model.document import Document

KINDS = ("masalah", "usulan", "pelajaran", "laporan")
STATUSES = ("open", "in_review", "solved", "noted")


class RNActionPlanNote(Document):
    def validate(self):
        self.note_text = (self.note_text or "").strip()
        if not self.note_text:
            frappe.throw("Isi catatan wajib diisi.")
        if len(self.note_text) > 3000:
            frappe.throw("Catatan terlalu panjang (maks 3000 huruf).")
        if self.note_kind not in KINDS:
            frappe.throw("Jenis catatan tidak dikenal.")
        if not self.note_status:
            self.note_status = "open"
        if self.note_status not in STATUSES:
            frappe.throw("Status catatan tidak dikenal.")
        if self.response and len(self.response) > 3000:
            frappe.throw("Tanggapan terlalu panjang (maks 3000 huruf).")
