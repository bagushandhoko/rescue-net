"""Riwayat distribusi: kiriman KELUAR (owner 2026-12-14).

dashboard() mengembalikan `flows_out` = kiriman dari posko yang boleh diakses akun ke posko di luar aksesnya,
terpisah dari `flows` (kiriman masuk). Akun organisasi lain tidak melihat kiriman keluar organisasi ini.
"""
from rescue_net.logistics import needs_offers
from rescue_net.tests.factories import RNTestCase, _insert, as_user, make_actor, make_event, make_org, make_posko


class TestDashboardFlowsOut(RNTestCase):
    def setUp(self):
        super().setUp()
        self.event = make_event()
        self.org_a, self.org_b, self.org_c = make_org(), make_org(), make_org()
        self.dapur = make_posko(self.event, self.org_a, title="Dapur A")
        self.gudang = make_posko(self.event, self.org_a, title="Gudang A")
        self.shelter_b = make_posko(self.event, self.org_b, title="Shelter B")
        self.c_posko = make_posko(self.event, self.org_c, title="Posko C")

        def flow(src, dst, item):
            return _insert("RN Distribution Flow", title="Kiriman " + item, source_posko=src.name,
                           destination_posko=dst.name, item_name=item, quantity=5, unit="pcs",
                           flow_status="planned", disaster_event=self.event.name).name
        self.out = flow(self.dapur, self.shelter_b, "Telur")        # keluar A -> B
        self.inn = flow(self.shelter_b, self.gudang, "Selimut")     # masuk B -> A
        self.internal = flow(self.dapur, self.gudang, "Beras")      # internal A -> A
        self.foreign = flow(self.c_posko, self.shelter_b, "Air")    # bukan urusan A

    def test_owner_sees_outgoing_separately(self):
        a = make_actor(org=self.org_a, org_role="owner")
        with as_user(a.user):
            d = needs_offers.dashboard()
        incoming = {r["name"] for r in d["flows"]}
        outgoing = {r["name"] for r in d["flows_out"]}
        self.assertEqual(outgoing, {self.out})
        self.assertEqual(incoming, {self.inn, self.internal})
        row = next(r for r in d["flows_out"] if r["name"] == self.out)
        self.assertEqual(row["source_title"], "Dapur A")
        self.assertEqual(row["destination_title"], "Shelter B")

    def test_other_org_does_not_see_outgoing_of_a(self):
        c = make_actor(org=self.org_c, org_role="owner")
        with as_user(c.user):
            d = needs_offers.dashboard()
        self.assertEqual({r["name"] for r in d["flows_out"]}, {self.foreign})
        self.assertNotIn(self.out, {r["name"] for r in d["flows"] + d["flows_out"]})

    def test_no_access_returns_empty_lists(self):
        nobody = make_actor()
        with as_user(nobody.user):
            d = needs_offers.dashboard()
        self.assertEqual(d["flows"], [])
        self.assertEqual(d["flows_out"], [])
