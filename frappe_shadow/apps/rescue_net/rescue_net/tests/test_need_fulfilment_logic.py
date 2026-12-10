"""Kebutuhan tertutup otomatis saat barang diterima (owner 2026-12-10).
Tes tanpa site: python3 frappe_shadow/apps/rescue_net/rescue_net/tests/test_need_fulfilment_logic.py"""
import os, sys, types, unittest

if "frappe" not in sys.modules:   # tanpa site: stub minimal
    sys.modules["frappe"] = types.ModuleType("frappe")
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
from rescue_net.services import need_fulfilment as nf  # noqa: E402


class _D(dict):
    __getattr__ = dict.get
    def get(self, k, d=None): return dict.get(self, k, d)


class FakeDB:
    def __init__(self, needs, flows):
        self.needs, self.flows, self.sets = needs, flows, []
    def set_value(self, dt, name, field, value, update_modified=True):
        self.sets.append((dt, name, field, value))
        (self.needs if dt == "RN Logistic Need" else self.flows)[name][field] = value
    def get_value(self, dt, name, fields, as_dict=False):
        r = self.needs.get(name); return _D({f: r.get(f) for f in fields}) if r else None


def fake_frappe(db):
    f = types.SimpleNamespace(db=db)
    def get_all(dt, filters=None, fields=None, order_by=None, limit_page_length=None):
        if dt == "RN Logistic Need":
            rows = [dict(n, name=k) for k, n in db.needs.items()
                    if n["posko"] == filters["posko"] and n["need_status"] in filters["need_status"][1]
                    and ("disaster_event" not in filters or n.get("disaster_event") == filters["disaster_event"])]
            return [_D(r) for r in sorted(rows, key=lambda r: r["creation"])]
        return [_D(dict(r, name=k)) for k, r in db.flows.items()
                if r.get("logistic_need") == filters["logistic_need"] and r["flow_status"] in filters["flow_status"][1]]
    f.get_all = get_all
    return f


def flow(name, **kw):
    d = dict(name=name, flow_status="received", unit="dus", received_unit="dus", destination_posko="P1",
             disaster_event="E1", item_name="Air mineral", raw_item_text="Air mineral", logistic_need=None)
    d.update(kw); return d


class DecideTest(unittest.TestCase):
    def test_cukup_tertutup(self):
        self.assertEqual(nf.decide_status(300, "dus", [(300, "dus")])[0], "fulfilled")
    def test_lebih_tertutup(self):
        self.assertEqual(nf.decide_status(100, "dus", [(60, "dus"), (50, "Dus")])[0], "fulfilled")
    def test_sebagian_in_progress(self):
        self.assertEqual(nf.decide_status(150, "lembar", [(145, "lembar")]), ("in_progress", 145.0))
    def test_satuan_beda_tidak_dihitung(self):
        self.assertEqual(nf.decide_status(1000, "kg", [(20, "karung")]), (None, 0.0))
    def test_jumlah_tak_diketahui_tertutup(self):
        self.assertEqual(nf.decide_status(0, "unit", [(1, "unit")])[0], "fulfilled")


class PickTest(unittest.TestCase):
    C = [{"name": "N-review", "item_name": "Tikar", "unit": "lembar", "need_status": "needs_review"},
         {"name": "N-tua", "item_name": "tikar ", "unit": "Lembar", "need_status": "open"},
         {"name": "N-baru", "item_name": "Tikar", "unit": "lembar", "need_status": "open"}]
    def test_tertua_terbuka_dipilih_review_dilewati(self):
        self.assertEqual(nf.pick_need(self.C, "Tikar", "lembar"), "N-tua")
    def test_barang_lain_tidak_cocok(self):
        self.assertIsNone(nf.pick_need(self.C, "Selimut", "lembar"))
    def test_satuan_lain_tidak_cocok(self):
        self.assertIsNone(nf.pick_need(self.C, "Tikar", "pcs"))


class AfterReceivedTest(unittest.TestCase):
    def setUp(self):
        self._asli = nf.frappe   # jangan mencemari tes lain di proses bench yang sama
    def tearDown(self):
        nf.frappe = self._asli
    def run_with(self, needs, flows, name):
        db = FakeDB(needs, flows); nf.frappe = fake_frappe(db)
        return nf.after_flow_received(_D(flows[name])), db

    def test_kiriman_tanpa_tautan_menutup_kebutuhan_cocok(self):
        needs = {"N1": dict(posko="P1", disaster_event="E1", item_name="Air mineral", unit="dus", quantity=300,
                            need_status="open", creation=1)}
        r, db = self.run_with(needs, {"F1": flow("F1", received_quantity=300)}, "F1")
        self.assertEqual(r["status"], "fulfilled")
        self.assertEqual(db.needs["N1"]["need_status"], "fulfilled")
        self.assertEqual(db.flows["F1"]["logistic_need"], "N1")

    def test_dua_kiriman_sebagian_lalu_tertutup(self):
        needs = {"N1": dict(posko="P1", disaster_event="E1", item_name="Air mineral", unit="dus", quantity=300,
                            need_status="open", creation=1)}
        flows = {"F1": flow("F1", received_quantity=100), "F2": flow("F2", received_quantity=200, flow_status="arrived_at_posko")}
        r, db = self.run_with(needs, flows, "F1")
        self.assertEqual(db.needs["N1"]["need_status"], "in_progress")
        db.flows["F2"]["flow_status"] = "received"
        r = nf.after_flow_received(_D(db.flows["F2"]))
        self.assertEqual((r["status"], r["received_total"]), ("fulfilled", 300.0))

    def test_posko_lain_atau_bencana_lain_tidak_tersentuh(self):
        needs = {"N1": dict(posko="P2", disaster_event="E1", item_name="Air mineral", unit="dus", quantity=1,
                            need_status="open", creation=1),
                 "N2": dict(posko="P1", disaster_event="E9", item_name="Air mineral", unit="dus", quantity=1,
                            need_status="open", creation=2)}
        r, db = self.run_with(needs, {"F1": flow("F1", received_quantity=5)}, "F1")
        self.assertIsNone(r)
        self.assertEqual([n["need_status"] for n in db.needs.values()], ["open", "open"])

    def test_kebutuhan_sudah_ditutup_tidak_diubah(self):
        needs = {"N1": dict(posko="P1", disaster_event="E1", item_name="Air mineral", unit="dus", quantity=300,
                            need_status="cancelled", creation=1)}
        r, db = self.run_with(needs, {"F1": flow("F1", received_quantity=300, logistic_need="N1")}, "F1")
        self.assertIsNone(r); self.assertEqual(db.sets, [])

    def test_status_belum_diterima_diabaikan(self):
        r, db = self.run_with({}, {"F1": flow("F1", flow_status="in_transit", received_quantity=0)}, "F1")
        self.assertIsNone(r)



class RemainingTest(unittest.TestCase):
    def test_sisa_setelah_sebagian(self):
        self.assertEqual(nf.remaining(300, "lembar", [(200, "lembar")]), (100.0, 200.0))

    def test_sisa_tidak_negatif_dan_satuan_lain_diabaikan(self):
        self.assertEqual(nf.remaining(100, "kg", [(150, "kg"), (5, "karung")]), (0.0, 150.0))

if __name__ == "__main__":
    unittest.main(verbosity=1)
