"""Jejak Tindakan: names instead of raw ids, never an e-mail address."""
import json
import frappe
from rescue_net.frontend_bridge.verification import verification_context
from rescue_net.tests.factories import RNTestCase, _insert, as_user, make_actor, make_event, make_posko


class TestVerificationTrailLabels(RNTestCase):
    def test_reviewer_and_object_names(self):
        ev = make_event()
        posko = make_posko(ev, title="Posko Uji Label")
        reviewer = make_actor(role="command_center")
        frappe.db.set_value("User", reviewer.user, {"first_name": "Rina", "last_name": "Verif", "full_name": "Rina Verif"})
        reporter = make_actor()
        _insert("RN Verification Action", title="a1", disaster_event=ev.name, object_type="posko",
                object_id=posko.name, action_type="approve", verification_status="approved",
                reviewed_by=reviewer.account)
        _insert("RN Verification Action", title="a2", disaster_event=ev.name, object_type="reporter_account",
                object_id=reporter.account, action_type="approve", verification_status="approved",
                reviewed_by=reporter.account)
        with as_user(reviewer.user):
            ctx = verification_context(ev.name)
        rows = {r["title"]: r for r in ctx["verification_actions"]}
        self.assertEqual(rows["a1"]["reviewer_name"], "Rina Verif")
        self.assertEqual(rows["a1"]["object_label"], "Posko Uji Label")
        self.assertEqual(rows["a2"]["object_label"], "")
        labels = json.dumps([[r["reviewer_name"], r["object_label"]] for r in rows.values()])
        self.assertNotIn("@", labels)
