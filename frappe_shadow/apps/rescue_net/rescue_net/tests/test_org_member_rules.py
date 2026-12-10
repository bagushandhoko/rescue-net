"""Pusat komando membuat & menugaskan anggota (owner 2026-12-10). Tes tanpa site:
python3 frappe_shadow/apps/rescue_net/rescue_net/tests/test_org_member_rules.py"""
import os, sys, types, unittest

for m in ("frappe", "frappe.rate_limiter", "frappe.utils"):
    if m not in sys.modules:
        sys.modules[m] = types.ModuleType(m)
if not hasattr(sys.modules["frappe.rate_limiter"], "rate_limit"):
    sys.modules["frappe.rate_limiter"].rate_limit = lambda **k: (lambda f: f)
if not hasattr(sys.modules["frappe.utils"], "now_datetime"):
    sys.modules["frappe.utils"].now_datetime = lambda: None
if not hasattr(sys.modules["frappe"], "whitelist"):
    sys.modules["frappe"].whitelist = lambda **k: (lambda f: f)
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
from rescue_net import api_org_member as om  # noqa: E402

ALLOWED = {"P-GUDANG", "P-SHELTER", "P-KES", "P-BPBD-GOR"}


class TugasTest(unittest.TestCase):
    def test_operator_satu_posko(self):
        self.assertEqual(om.check_tugas("operator", ["P-GUDANG"], ALLOWED), ("operator", ["P-GUDANG"]))

    def test_operator_tidak_boleh_banyak_posko(self):
        with self.assertRaisesRegex(ValueError, "Petugas mobile"):
            om.check_tugas("operator", ["P-GUDANG", "P-KES"], ALLOWED)

    def test_mobile_dan_koordinator_banyak_posko(self):
        self.assertEqual(om.check_tugas("mobile", ["P-GUDANG", "P-KES"], ALLOWED)[0], "mobile")
        self.assertEqual(om.check_tugas("KOORDINATOR", ["P-SHELTER", "P-BPBD-GOR"], ALLOWED)[0], "koordinator")

    def test_posko_organisasi_lain_ditolak(self):
        with self.assertRaisesRegex(ValueError, "bukan milik organisasi"):
            om.check_tugas("mobile", ["P-GUDANG", "P-PMI"], ALLOWED)

    def test_tanpa_posko_ditolak(self):
        with self.assertRaisesRegex(ValueError, "Pilih posko"):
            om.check_tugas("operator", [], ALLOWED)

    def test_tugas_asing_ditolak(self):
        with self.assertRaisesRegex(ValueError, "tidak dikenal"):
            om.check_tugas("admin", ["P-KES"], ALLOWED)

    def test_peran_penugasan(self):
        self.assertEqual(om.TUGAS["koordinator"]["assignment_role"], "coordinator")
        self.assertEqual(om.TUGAS["mobile"]["assignment_role"], "operator")


class BantuTest(unittest.TestCase):
    def test_parse_poskos(self):
        self.assertEqual(om.parse_poskos('["A","B","A"]'), ["A", "B"])
        self.assertEqual(om.parse_poskos("A, B,,C"), ["A", "B", "C"])
        self.assertEqual(om.parse_poskos(["A", " ", "A"]), ["A"])

    def test_email_login_buatan(self):
        self.assertEqual(om.login_email("Budi Santoso, S.Kep", "ab12"), "budi.santoso.s.kep.ab12@" + om.LOGIN_DOMAIN)
        self.assertTrue(om.login_email("!!!", "x").startswith("anggota.x@"))
        # live 10 Des: nama panjang terpotong tepat di titik -> "kesehatan..37dc" ditolak Frappe
        e = om.login_email("Demo Petugas Mobile Kesehatan BNPB", "37dc")
        self.assertNotIn("..", e)
        self.assertEqual(e, "demo.petugas.mobile.kesehatan.37dc@" + om.LOGIN_DOMAIN)

    def test_jabatan(self):
        self.assertEqual(om.staff_area("koordinator", "Komandan Sektor Pesisir"), "Komandan Sektor Pesisir")
        self.assertEqual(om.staff_area("koordinator", ""), "Koordinator tim")
        self.assertEqual(om.staff_area("mobile", "Tim kesehatan keliling"), "Petugas mobile — Tim kesehatan keliling")
        self.assertEqual(om.staff_area("operator", None), "Operator posko")


if __name__ == "__main__":
    unittest.main(verbosity=1)
