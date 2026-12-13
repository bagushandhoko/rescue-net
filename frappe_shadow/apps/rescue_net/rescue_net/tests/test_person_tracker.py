"""Owner 2026-12-12: trip tracker for posko managers, escort officers and volunteers. Not public, max 24 h, self-started."""

from datetime import timedelta

import frappe
from frappe.utils import now_datetime

from rescue_net import api_armada as af
from rescue_net import api_person_tracker as pt
from rescue_net.tests.factories import RNTestCase, as_guest, as_user, make_actor, make_world


class TestPersonTracker(RNTestCase):
    def setUp(self):
        super().setUp()
        self.w = make_world()
        self.mgr = make_actor(posko=self.w.posko_a)                 # manager of posko A
        self.member = make_actor(org=self.w.org_a)                   # plain member of posko A's organisation
        self.outsider = make_actor(posko=self.w.posko_b)             # manages another posko

    def _kirim(self, **f):
        with as_guest():
            frappe.local.form_dict = frappe._dict(f)
            return af.osmand()

    def test_who_may_start_and_who_may_see(self):
        with as_guest(), self.assertRaisesRegex(frappe.ValidationError, "Login"):
            pt.start(self.w.posko_a.name)
        with as_user(self.outsider.user), self.assertRaises(frappe.PermissionError):
            pt.start(self.w.posko_a.name, "relawan")
        with as_user(self.member.user):
            r = pt.start(self.w.posko_a.name, "petugas_kawal", "Kawal truk ke Kalianda", hours=99)
        self.assertTrue(r["token"].startswith("rp"))
        t = frappe.get_doc("RN Person Tracker", r["tracker"])
        self.assertNotEqual(t.token_hash, r["token"])
        self.assertLessEqual(t.expires_at - t.started_at, timedelta(hours=24, seconds=1))   # capped at 24 h

        self.assertEqual(self._kirim(id=r["token"], lat="4.14", lon="96.13"), "")
        self.assertEqual(frappe.db.count("RN Person Position", {"tracker": t.name}), 1)

        with as_user(self.mgr.user):
            rows = pt.board(posko=self.w.posko_a.name)["rows"]
            self.assertEqual([(x["name"], x["last_pos"]) for x in rows], [(t.name, [4.14, 96.13])])
            self.assertEqual(len(pt.trail(t.name)["points"]), 1)
        # the person's own organisation colleague (not a manager), another posko's manager: nothing
        for who in (self.outsider, make_actor(org=self.w.org_a)):
            with as_user(who.user):
                self.assertEqual(pt.board(posko=self.w.posko_a.name)["rows"], [])
                self.assertEqual(pt.board(disaster_event=self.w.event.name)["rows"], [])
                with self.assertRaises(frappe.PermissionError):
                    pt.trail(t.name)
        with as_guest(), self.assertRaisesRegex(frappe.ValidationError, "Login"):
            pt.board(posko=self.w.posko_a.name)
        # never in the public armada list
        with as_guest():
            pub = frappe.as_json(af.armada_finder(self.w.event.name))
        self.assertNotIn("4.14", pub)

    def test_stop_expire_and_one_active_per_person(self):
        with as_user(self.mgr.user):
            a = pt.start(self.w.posko_a.name, "pengelola_posko")
            b = pt.start(self.w.posko_a.name, "pengelola_posko")       # replaces the first
        self.assertEqual(frappe.db.get_value("RN Person Tracker", a["tracker"], "status"), "selesai")
        self.assertIn("tidak dikenal", self._kirim(id=a["token"], lat="4.1", lon="96.1"))   # old code dead
        frappe.local.response.http_status_code = None
        with as_user(self.outsider.user), self.assertRaises(frappe.PermissionError):
            pt.stop(b["tracker"])
        with as_user(self.mgr.user):
            pt.stop(b["tracker"])
        self.assertEqual(frappe.db.get_value("RN Person Tracker", b["tracker"], "status"), "selesai")
        # expiry: switched off by itself
        with as_user(self.member.user):
            c = pt.start(self.w.posko_a.name, "relawan", hours=1)
        frappe.db.set_value("RN Person Tracker", c["tracker"], "expires_at", now_datetime() - timedelta(minutes=1))
        self.assertEqual(self._kirim(id=c["token"], lat="4.2", lon="96.2"), "")
        self.assertEqual(frappe.db.get_value("RN Person Tracker", c["tracker"], "status"), "selesai")
        self.assertEqual(frappe.db.count("RN Person Position", {"tracker": c["tracker"]}), 0)
        with as_user(self.member.user):
            self.assertEqual(pt.mine()["rows"][0]["status"], "selesai")
