"""Catatan rencana kerja untuk pusat komando (owner 2026-12-10). Tes tanpa site:
python3 frappe_shadow/apps/rescue_net/rescue_net/tests/test_plan_note_rules.py"""
import os, sys, types, unittest

class _Throw(Exception):
    pass

_stub = "frappe" not in sys.modules
if _stub:
    fr = types.ModuleType("frappe"); fr.throw = lambda m, *a, **k: (_ for _ in ()).throw(_Throw(m))
    fr.whitelist = lambda **k: (lambda f: f)
    sys.modules["frappe"] = fr
    for m in ("frappe.model", "frappe.model.document", "frappe.rate_limiter", "frappe.utils"):
        sys.modules[m] = types.ModuleType(m)
    sys.modules["frappe.model.document"].Document = object
    sys.modules["frappe.rate_limiter"].rate_limit = lambda **k: (lambda f: f)
    sys.modules["frappe.utils"].cint = lambda v: int(v or 0)
    sys.modules["frappe.utils"].now_datetime = lambda: None
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
from rescue_net.rn_donor.doctype.rn_action_plan_note import rn_action_plan_note as ctl  # noqa: E402
from rescue_net import api_supervisi as sv  # noqa: E402


class Note(ctl.RNActionPlanNote):
    def __init__(self, **kw):
        self.response = None; self.note_status = None
        self.__dict__.update(kw)


@unittest.skipUnless(_stub, "dijalankan tanpa site (stub frappe)")
class NoteRuleTest(unittest.TestCase):
    def test_kosong_ditolak(self):
        with self.assertRaises(_Throw):
            Note(note_text="   ", note_kind="masalah").validate()

    def test_status_awal_open(self):
        n = Note(note_text=" Air bersih kurang ", note_kind="usulan"); n.validate()
        self.assertEqual((n.note_status, n.note_text), ("open", "Air bersih kurang"))

    def test_jenis_dan_status_asing_ditolak(self):
        with self.assertRaises(_Throw):
            Note(note_text="x", note_kind="gosip").validate()
        with self.assertRaises(_Throw):
            Note(note_text="x", note_kind="masalah", note_status="hapus").validate()

    def test_terlalu_panjang_ditolak(self):
        with self.assertRaises(_Throw):
            Note(note_text="a" * 3001, note_kind="masalah").validate()

    def test_label_api_sama_dengan_aturan_doctype(self):
        self.assertEqual(set(sv.KIND_LABEL), set(ctl.KINDS))
        self.assertEqual(set(sv.STATUS_LABEL), set(ctl.STATUSES))


if __name__ == "__main__":
    unittest.main(verbosity=1)
