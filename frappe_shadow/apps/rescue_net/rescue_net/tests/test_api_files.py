"""Uploaded files through the API (2026-11-02: nginx only proxies the API, /files and /private/files were 404)."""

import frappe
from frappe.utils.file_manager import save_file

from rescue_net import api_files
from rescue_net.tests.factories import RNTestCase, as_guest, as_user, make_actor, make_event, make_org, make_posko, make_world

PNG = b"\x89PNG\r\n\x1a\n" + b"\x02" * 64


class TestApiFiles(RNTestCase):
    def setUp(self):
        super().setUp()
        self.event = make_event(event_status="active")
        org = make_org(verification_status="verified")
        self.posko = make_posko(self.event, org)
        self.mgr = make_actor(org=org, org_role="owner", posko=self.posko)
        self.stranger = make_actor()

    def _get(self, url):
        frappe.local.response = frappe._dict()
        api_files.file(url)
        return frappe.local.response

    def test_public_file_for_everyone(self):
        f = save_file("rab-uji.png", PNG + b"pub", None, None, is_private=0)
        with as_guest():
            r = self._get(f.file_url)
        self.assertEqual((r.type, r.filecontent), ("download", PNG + b"pub"))

    def test_private_evidence_only_for_allowed(self):
        from rescue_net.frontend_bridge.map_evidence import upload_evidence
        import base64
        with as_user(self.mgr.user):
            out = upload_evidence("bukti.png", base64.b64encode(PNG + b"priv").decode(), self.event.name,
                                  node_id=self.posko.name, caption="uji")
        url = out["file_url"]
        with as_guest(), self.assertRaises(frappe.PermissionError):
            self._get(url)
        with as_user(self.stranger.user), self.assertRaises(frappe.PermissionError):
            self._get(url)
        with as_user(self.mgr.user):
            self.assertEqual(self._get(url).filecontent, PNG + b"priv")

    def test_no_path_tricks(self):
        for bad in ("/files/../site_config.json", "/etc/passwd", "/private/files/a/b.png", "files/x.png"):
            with as_guest(), self.assertRaises(frappe.PermissionError):
                self._get(bad)

    def test_org_manager_sees_member_evidence(self):
        """Owner 2026-11-08: the organisation's manager (no posko assignment) sees photos its members upload."""
        from rescue_net.frontend_bridge.map_evidence import upload_evidence
        import base64
        org = frappe.db.get_value("RN Posko", self.posko.name, "organization")
        member = make_actor(org=frappe._dict(name=org), org_role="member", posko=self.posko)
        head = make_actor(org=frappe._dict(name=org), org_role="owner")
        other_org_head = make_actor(org=make_org(), org_role="owner")
        with as_user(member.user):
            url = upload_evidence("b2.png", base64.b64encode(PNG + b"m").decode(), self.event.name,
                                  node_id=self.posko.name, caption="uji")["file_url"]
        with as_user(head.user):
            self.assertEqual(self._get(url).filecontent, PNG + b"m")
        with as_user(other_org_head.user), self.assertRaises(frappe.PermissionError):
            self._get(url)


class TestEvidenceUploaderLokasi(RNTestCase):
    """Owner 15 Des 2026 (simulasi DMS): Evidence Center menampilkan Uploader kosong & Lokasi = kode posko mentah."""

    def test_uploader_is_actor_and_location_is_posko_title(self):
        import base64
        from rescue_net.frontend_bridge.map_evidence import upload_evidence
        from rescue_net.control_centre.map_evidence import _ev_norm
        w = make_world()
        mgr = make_actor(org=w.org_a, org_role="owner", posko=w.posko_a)
        with as_user(mgr.user):
            out = upload_evidence("u.png", base64.b64encode(PNG + b"u").decode(), w.event.name,
                                  node_id=w.posko_a.name, caption="uji", uploaded_by="")
        name = frappe.db.get_value("RN Evidence File", {"file_path": out["file_url"]}, "name") or \
            frappe.db.get_value("RN Evidence File", {"file_url": out["file_url"]}, "name")
        akun = frappe.db.get_value("RN User Account", {"frappe_user": mgr.user}, "name")
        self.assertTrue(akun)
        self.assertEqual(frappe.db.get_value("RN Evidence File", name, "uploaded_by"), akun)
        row = _ev_norm(id="x", posko=w.posko_a.name)
        self.assertEqual(row["location_text"], frappe.db.get_value("RN Posko", w.posko_a.name, "title"))
        self.assertEqual(_ev_norm(id="y", posko=w.posko_a.name, location_text="Jl. Contoh")["location_text"], "Jl. Contoh")

    def test_closed_org_posko_title_hidden_from_outsiders(self):
        from rescue_net.control_centre.map_evidence import _ev_norm
        ev = make_event(event_status="active")
        org = make_org(privacy_mode="closed")
        posko = make_posko(ev, org, title="Posko Rahasia Uji")
        anggota = make_actor(org=org, org_role="member", posko=posko)
        orang_luar = make_actor(org=make_org(), org_role="owner")
        with as_user(orang_luar.user):
            self.assertNotEqual(_ev_norm(id="a", posko=posko.name)["location_text"], "Posko Rahasia Uji")
        with as_guest():
            self.assertNotEqual(_ev_norm(id="b", posko=posko.name)["location_text"], "Posko Rahasia Uji")
        with as_user(anggota.user):
            self.assertEqual(_ev_norm(id="c", posko=posko.name)["location_text"], "Posko Rahasia Uji")
