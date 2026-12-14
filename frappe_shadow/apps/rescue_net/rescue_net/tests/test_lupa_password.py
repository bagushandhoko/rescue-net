# Uji lupa password (Ming Ming 2026-12-14): jawaban tamu hanya {ok, message}, kunci sha256 sekali pakai 1 jam.
from datetime import timedelta

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import now_datetime
from frappe.utils.password import check_password

from rescue_net import api_auth

EMAIL = "lupa.sentinel@test.rescue-net.local"


def _raw(fn):
    return getattr(fn, "__wrapped__", fn)  # lewati rate_limit (dites di produksi per IP)


class TestLupaPassword(FrappeTestCase):
    def setUp(self):
        frappe.set_user("Administrator")
        if not frappe.db.exists("User", EMAIL):
            frappe.get_doc({"doctype": "User", "email": EMAIL, "first_name": "Lupa Sentinel",
                            "send_welcome_email": 0, "enabled": 1}).insert(ignore_permissions=True)
        frappe.set_user("Guest")

    def tearDown(self):
        frappe.set_user("Administrator")
        frappe.db.rollback()

    def test_tamu_hanya_dapat_ok_dan_pesan(self):
        for email in ("bukan-email", "tidak.ada@test.rescue-net.local", EMAIL):
            r = _raw(api_auth.lupa_password)(email=email)
            self.assertEqual(set(r), {"ok", "message"})
            self.assertNotIn("Lupa Sentinel", r["message"])
        self.assertEqual(_raw(api_auth.lupa_password)(email="tidak.ada@test.rescue-net.local")["message"],
                         "Email tidak terdaftar.")

    def _set_key(self, key, umur_detik=0):
        frappe.db.set_value("User", EMAIL, {
            "reset_password_key": api_auth._sha256(key),
            "last_reset_password_key_generated_on": now_datetime() - timedelta(seconds=umur_detik),
        }, update_modified=False)

    def test_kunci_salah_atau_kedaluwarsa_ditolak(self):
        with self.assertRaises(frappe.ValidationError):
            _raw(api_auth.reset_password_key)(key="pendek", new_password="PasswordBaru123")
        with self.assertRaises(frappe.ValidationError):
            _raw(api_auth.reset_password_key)(key="a" * 40, new_password="PasswordBaru123")
        self._set_key("b" * 40, umur_detik=api_auth.RESET_LINK_TTL_SEC + 60)
        with self.assertRaises(frappe.ValidationError):
            _raw(api_auth.reset_password_key)(key="b" * 40, new_password="PasswordBaru123")

    def test_kunci_benar_sekali_pakai_tanpa_data_akun(self):
        self._set_key("c" * 40)
        r = _raw(api_auth.reset_password_key)(key="c" * 40, new_password="PasswordBaru123")
        self.assertEqual(set(r), {"ok", "message"})
        self.assertTrue(r["ok"])
        self.assertNotIn(EMAIL, str(r))
        check_password(EMAIL, "PasswordBaru123")
        with self.assertRaises(frappe.ValidationError):
            _raw(api_auth.reset_password_key)(key="c" * 40, new_password="PasswordLain456")
