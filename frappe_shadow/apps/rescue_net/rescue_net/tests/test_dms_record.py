"""Menu khusus DMS disimpan di RN (keputusan owner 22 Nov 2026).

Akses: anggota org TERTUTUP saja; menu harus sesuai template; RAHASIA hanya owner/deputy; isian divalidasi.
"""
import json

import frappe

from rescue_net import api_dms as dms
from rescue_net.tests.factories import RNTestCase, as_guest, as_user, make_actor, make_org


def _org(template="bnpb", privacy="closed"):
    org = make_org()
    frappe.db.set_value("RN Organization", org.name, {"privacy_mode": privacy, "operation_template": template})
    return frappe.get_doc("RN Organization", org.name)




class TestDMSRecord(RNTestCase):
    def setUp(self):
        super().setUp()
        self.menu = dms._catalog()["buffer-stock"]
        # isi semua isian wajib dari definisi supaya tes tidak rapuh terhadap teks Hermes
        self.data = {}
        for f in self.menu["isian"]:
            if f.get("wajib"):
                self.data[f["id"]] = {"angka": 5, "tanggal": "2026-11-22", "waktu": "08:00",
                                      "pilihan": (f.get("pilihan") or ["x"])[0], "ya_tidak": "Ya"}.get(f["jenis"], "isi uji")

    def test_member_can_save_and_list(self):
        org = _org("bnpb")
        user = make_actor(org=org)
        with as_user(user.user):
            saved = dms.save_record("buffer-stock", json.dumps(self.data), organization=org.name)
            rows = dms.list_records("buffer-stock", organization=org.name)["records"]
        self.assertEqual(saved["classification"], self.menu["klasifikasi"])
        self.assertEqual([r["name"] for r in rows], [saved["name"]])

    def test_kementerian_has_own_menus(self):
        """Owner 13 Des 2026: DMS spesifik organisasi — Kementerian punya menu sendiri, template lain ditolak."""
        menu = dms._catalog()["dukungan-sumber-daya-kl"]
        data = {f["id"]: {"angka": 3, "tanggal": "2026-12-13", "pilihan": (f.get("pilihan") or ["x"])[0]}.get(f["jenis"], "isi uji")
                for f in menu["isian"] if f.get("wajib")}
        org = _org("kementerian")
        user = make_actor(org=org)
        with as_user(user.user):
            saved = dms.save_record(menu["id"], json.dumps(data), organization=org.name)
        self.assertEqual(saved["classification"], "TERBATAS")
        pmi = _org("pmi")
        other = make_actor(org=pmi)
        with as_user(other.user), self.assertRaises(frappe.PermissionError):
            dms.list_records(menu["id"], organization=pmi.name)

    def test_dapur_umum_pemda_and_extra_templates(self):
        """Tahap 2 (14 Des 2026): Dapur Umum milik Pemda, juga untuk BNPB & PMI; TNI ditolak."""
        menu = dms._catalog()["dapur-umum-daerah"]
        data = {f["id"]: {"angka": 120, "tanggal": "2026-12-14"}.get(f["jenis"], "isi uji")
                for f in menu["isian"] if f.get("wajib")}
        for template in ("pemda", "pmi", "bnpb"):
            org = _org(template)
            user = make_actor(org=org)
            with as_user(user.user):
                saved = dms.save_record(menu["id"], json.dumps(data), organization=org.name)
            self.assertEqual(saved["classification"], "TERBUKA")
        tni = _org("tni")
        other = make_actor(org=tni)
        with as_user(other.user), self.assertRaises(frappe.PermissionError):
            dms.save_record(menu["id"], json.dumps(data), organization=tni.name)

    def test_guest_rejected(self):
        with as_guest(), self.assertRaises(frappe.ValidationError):
            dms.list_records("buffer-stock")

    def test_open_org_rejected(self):
        org = _org("bnpb", privacy="open")
        user = make_actor(org=org)
        with as_user(user.user), self.assertRaises(frappe.PermissionError):
            dms.list_records("buffer-stock", organization=org.name)

    def test_non_member_rejected(self):
        org = _org("bnpb")
        stranger = make_actor()
        with as_user(stranger.user), self.assertRaises(frappe.PermissionError):
            dms.list_records("buffer-stock", organization=org.name)

    def test_menu_outside_template_rejected(self):
        org = _org("pmi")
        user = make_actor(org=org)
        with as_user(user.user), self.assertRaises(frappe.PermissionError):
            dms.list_records("opord", organization=org.name)   # menu TNI untuk PMI

    def test_shared_and_extra_template_menus(self):
        org = _org("kementerian")
        user = make_actor(org=org)
        with as_user(user.user):
            dms.list_records("rapat-koordinasi", organization=org.name)      # bersama
            dms.list_records("klaster-nasional", organization=org.name)      # template_tambahan
            with self.assertRaises(frappe.PermissionError):
                dms.list_records("buffer-stock", organization=org.name)      # BNPB saja

    def test_secret_menu_owner_only(self):
        org = _org("bnpb")
        member = make_actor(org=org, org_role="member")
        owner = make_actor(org=org, org_role="owner")
        with as_user(member.user), self.assertRaises(frappe.PermissionError):
            dms.list_records("data-korban", organization=org.name)
        with as_user(owner.user):
            self.assertEqual(dms.list_records("data-korban", organization=org.name)["records"], [])

    def test_validation(self):
        org = _org("bnpb")
        user = make_actor(org=org)
        with as_user(user.user):
            with self.assertRaises(frappe.ValidationError):
                dms.save_record("buffer-stock", json.dumps({**self.data, "kolom_palsu": "x"}), organization=org.name)
            required = [f for f in self.menu["isian"] if f.get("wajib")]
            if required:
                broken = dict(self.data); broken.pop(required[0]["id"])
                with self.assertRaises(frappe.ValidationError):
                    dms.save_record("buffer-stock", json.dumps(broken), organization=org.name)
            numeric = [f for f in self.menu["isian"] if f["jenis"] == "angka"]
            if numeric:
                with self.assertRaises(frappe.ValidationError):
                    dms.save_record("buffer-stock", json.dumps({**self.data, numeric[0]["id"]: "banyak"}), organization=org.name)

    def test_other_org_cannot_edit_or_archive(self):
        org_a, org_b = _org("bnpb"), _org("bnpb")
        a, b = make_actor(org=org_a), make_actor(org=org_b)
        with as_user(a.user):
            saved = dms.save_record("buffer-stock", json.dumps(self.data), organization=org_a.name)
        with as_user(b.user):
            with self.assertRaises(frappe.PermissionError):
                dms.save_record("buffer-stock", json.dumps(self.data), organization=org_b.name, name=saved["name"])
            with self.assertRaises(frappe.PermissionError):
                dms.archive_record(saved["name"], organization=org_b.name)
            self.assertEqual(dms.list_records("buffer-stock", organization=org_b.name)["records"], [])

    def test_archive_hides_record(self):
        org = _org("bnpb")
        user = make_actor(org=org)
        with as_user(user.user):
            saved = dms.save_record("buffer-stock", json.dumps(self.data), organization=org.name)
            dms.archive_record(saved["name"])
            self.assertEqual(dms.list_records("buffer-stock", organization=org.name)["records"], [])
            self.assertEqual(len(dms.list_records("buffer-stock", organization=org.name, include_archived=1)["records"]), 1)


class TestDMSTahap1(RNTestCase):
    """Owner 12 Des 2026: template Pemda + permintaan bantuan antarinstansi sampai ke instansi tujuan."""

    def _request(self, target):
        return json.dumps({"tanggal": "2026-12-12", "instansi_tujuan": target, "jenis_bantuan": "Helikopter",
                           "jumlah": 1, "lokasi_tujuan": "Kalianda"})

    def test_pemda_template_menus(self):
        org = _org("pemda")
        user = make_actor(org=org)
        with as_user(user.user):
            dms.list_records("anggaran-btt", organization=org.name)            # menu Pemda
            dms.list_records("status-keadaan-darurat", organization=org.name)  # BNPB + template_tambahan pemda
            with self.assertRaises(frappe.PermissionError):
                dms.list_records("opord", organization=org.name)                # TNI saja
        from rescue_net.api_org_profile import clean_operation_template
        self.assertEqual(clean_operation_template("pemda"), "pemda")

    def test_request_reaches_target_and_target_responds(self):
        pemda, tni = _org("pemda"), _org("tni")
        asker = make_actor(org=pemda)
        tni_owner = make_actor(org=tni, org_role="owner")
        tni_member = make_actor(org=tni, org_role="member")
        with as_user(asker.user):
            names = [o["name"] for o in dms.agency_options(organization=pemda.name)]
            self.assertIn(tni.name, names)
            self.assertNotIn(pemda.name, names)
            saved = dms.save_record("bantuan-antarinstansi", self._request(tni.name), organization=pemda.name)
        self.assertEqual(saved["data"]["status"], "Diajukan")
        self.assertEqual(saved["data"]["tujuan_org"], tni.name)
        self.assertEqual(saved["arah"], "keluar")
        with as_user(tni_member.user):
            rows = dms.list_records("bantuan-antarinstansi", organization=tni.name)["records"]
            self.assertEqual([(r["name"], r["arah"]) for r in rows], [(saved["name"], "masuk")])
            with self.assertRaises(frappe.PermissionError):   # anggota biasa tidak boleh memutuskan
                dms.respond_request(saved["name"], "Disetujui", organization=tni.name)
        with as_user(tni_owner.user):
            with self.assertRaises(frappe.ValidationError):   # harus disetujui/ditolak dulu
                dms.respond_request(saved["name"], "Dalam Perjalanan")
            done = dms.respond_request(saved["name"], "Disetujui", note="Heli berangkat 14.00")
        self.assertEqual(done["data"]["status"], "Disetujui")
        self.assertEqual(done["data"]["tanggapan"], "Heli berangkat 14.00")
        with as_user(asker.user):
            with self.assertRaises(frappe.ValidationError):   # sudah ditanggapi: tak bisa diedit
                dms.save_record("bantuan-antarinstansi", self._request(tni.name), organization=pemda.name, name=saved["name"])
            final = dms.respond_request(saved["name"], "Selesai")
            self.assertEqual(final["data"]["status"], "Selesai")
            with self.assertRaises(frappe.ValidationError):   # status akhir terkunci
                dms.respond_request(saved["name"], "Dibatalkan")
        self.assertEqual(len(final["data"]["riwayat"]), 3)

    def test_request_rules(self):
        pemda, pmi, other = _org("pemda"), _org("pmi"), _org("bnpb")
        open_org = _org("umum", privacy="open")
        asker = make_actor(org=pemda)
        stranger = make_actor(org=other, org_role="owner")
        with as_user(asker.user):
            for bad in (pemda.name, open_org.name, "tidak-ada"):
                with self.assertRaises(frappe.ValidationError):
                    dms.save_record("bantuan-antarinstansi", self._request(bad), organization=pemda.name)
            saved = dms.save_record("bantuan-antarinstansi", self._request(pmi.name), organization=pemda.name)
            with self.assertRaises(frappe.ValidationError):   # peminta tidak bisa menyetujui sendiri
                dms.respond_request(saved["name"], "Disetujui", organization=pemda.name)
        with as_user(stranger.user):
            self.assertEqual(dms.list_records("bantuan-antarinstansi", organization=other.name)["records"], [])
            with self.assertRaises(frappe.PermissionError):
                dms.respond_request(saved["name"], "Disetujui")
        with as_guest(), self.assertRaises(frappe.ValidationError):
            dms.respond_request(saved["name"], "Disetujui")


class TestDMSOrgPublicPoskos(RNTestCase):
    """Struktur menu DMS bagian B (owner 14 Des 2026): posko instansi + status publik, hanya anggota."""

    def test_member_sees_own_poskos_with_public_status(self):
        from rescue_net.tests.factories import make_posko

        org = _org("bnpb")
        frappe.db.set_value("RN Organization", org.name, "allow_posko_public_choice", 1)
        open_p = make_posko(org=org, posko_type="kitchen", public_detail="public", public_participation=1)
        closed_p = make_posko(org=org, posko_type="medical", public_detail="private")
        pmi = _org("pmi")
        frappe.db.set_value("RN Organization", pmi.name, "allow_posko_public_choice", 1)
        other = make_posko(org=pmi, public_detail="public")
        user = make_actor(org=org)
        with as_user(user.user):
            r = dms.org_public_poskos(organization=org.name)
        by = {p["posko"]: p for p in r["poskos"]}
        self.assertEqual(set(by), {open_p.name, closed_p.name})
        self.assertNotIn(other.name, by)
        self.assertTrue(by[open_p.name]["publik"])
        self.assertFalse(by[closed_p.name]["publik"])
        self.assertEqual(by[open_p.name]["public_participation"], 1)
        self.assertFalse(by[open_p.name]["can_manage"])  # anggota biasa tanpa penugasan posko
        self.assertFalse(r["org_manager"])
        self.assertEqual(r["allow_public_choice"], 1)

    def test_org_off_means_not_public(self):
        from rescue_net.tests.factories import make_posko

        org = _org("bnpb")
        frappe.db.set_value("RN Organization", org.name, "allow_posko_public_choice", 1)
        p = make_posko(org=org, public_detail="public")
        # pusat lalu mematikan pilihan publik: posko lama yang "public" tidak lagi tampil ke publik
        frappe.db.set_value("RN Organization", org.name, "allow_posko_public_choice", 0)
        user = make_actor(org=org, org_role="owner")
        with as_user(user.user):
            r = dms.org_public_poskos(organization=org.name)
        self.assertFalse(r["poskos"][0]["publik"])
        self.assertTrue(r["org_manager"])
        self.assertEqual(r["poskos"][0]["posko"], p.name)

    def test_guest_outsider_and_open_org_rejected(self):
        org = _org("bnpb")
        with as_guest(), self.assertRaises(frappe.ValidationError):
            dms.org_public_poskos(organization=org.name)
        outsider = make_actor(org=_org("pmi"))
        with as_user(outsider.user), self.assertRaises(frappe.PermissionError):
            dms.org_public_poskos(organization=org.name)
        open_org = _org("bnpb", privacy="open")
        member = make_actor(org=open_org)
        with as_user(member.user), self.assertRaises(frappe.PermissionError):
            dms.org_public_poskos(organization=open_org.name)


class TestDMSPoskoMenu(RNTestCase):
    """Struktur menu DMS bagian C (owner 14 Des 2026): menu per posko C1-C7 + aktivitas publik C8."""

    def _world(self):
        from rescue_net.tests.factories import _insert, make_event, make_posko

        org = _org("bnpb")
        frappe.db.set_value("RN Organization", org.name, "allow_posko_public_choice", 1)
        ev = make_event()
        p = make_posko(event=ev, org=org, posko_type="shelter", public_detail="public", public_participation=1,
                       accept_volunteers=1, public_service_access=1, officer_in_charge_phone="6281100000001",
                       public_not_needed="Pakaian bekas")
        _insert("RN Logistic Need", title="Air", item_name="Air mineral", posko=p.name, disaster_event=ev.name,
                quantity=10, unit="dus", urgency="critical", need_status="open")
        done = _insert("RN Logistic Need", title="Beras", item_name="Beras", posko=p.name, disaster_event=ev.name,
                       quantity=5, unit="karung", urgency="normal")
        frappe.db.set_value("RN Logistic Need", done.name, "need_status", "fulfilled")
        rep = _insert("RN Community Report", title="Atap bocor", disaster_event=ev.name, posko=p.name,
                      reporter_name="Pelapor Sentinel", reporter_phone="081299990000", description="uji")
        # tanggapan posko: lewati validasi penulis (dites di test_reports), cukup barisnya ada
        frappe.get_doc({"doctype": "RN Community Report Update", "report": rep.name, "update_type": "info",
                        "body": "Tim menuju lokasi", "posted_at": frappe.utils.now_datetime()}).db_insert()
        return org, ev, p

    def test_member_reads_menu_without_reporter_identity(self):
        org, ev, p = self._world()
        user = make_actor(org=org)
        with as_user(user.user):
            r = dms.org_posko_menu(p.name, organization=org.name)
        self.assertEqual(r["info"]["contact"], "6281100000001")
        self.assertEqual(r["kebutuhan"]["open_count"], 1)
        self.assertEqual(r["kebutuhan"]["urgent_count"], 1)
        self.assertEqual(r["kebutuhan"]["not_needed"], "Pakaian bekas")
        self.assertFalse(r["kebutuhan"]["can_edit_notes"])  # anggota biasa tanpa penugasan posko
        self.assertEqual(r["relawan"]["accept_volunteers"], 1)
        self.assertEqual(r["pengumuman"]["event"]["event"], ev.name)
        self.assertEqual(r["laporan"]["total"], 1)
        self.assertEqual(r["laporan"]["items"][0]["reply"]["body"], "Tim menuju lokasi")
        blob = json.dumps(r, default=str)
        self.assertNotIn("Pelapor Sentinel", blob)
        self.assertNotIn("081299990000", blob)

    def test_early_warning_for_this_posko(self):
        org, _ev, p = self._world()
        from rescue_net.tests.factories import _insert

        now = frappe.utils.now_datetime()
        _insert("RN Early Warning", source="BMKG", identifier="uji-" + p.name, kind="earthquake", severity="high",
                title="Gempa M5.8 uji", issued_at=now, expires_at=frappe.utils.add_days(now, 1), status="new",
                nearby_poskos=json.dumps([{"posko": p.name, "title": p.title, "km": 12.5}], ensure_ascii=False))
        user = make_actor(org=org, org_role="owner")
        with as_user(user.user):
            r = dms.org_posko_menu(p.name, organization=org.name)
        self.assertEqual([w["title"] for w in r["pengumuman"]["warnings"]], ["Gempa M5.8 uji"])
        self.assertEqual(r["pengumuman"]["warnings"][0]["km"], 12.5)
        self.assertTrue(r["kebutuhan"]["can_edit_notes"])
        self.assertTrue(r["can_manage"])

    def test_other_org_posko_and_guest_rejected(self):
        org, _ev, p = self._world()
        outsider = make_actor(org=_org("pmi"))
        with as_user(outsider.user), self.assertRaises(frappe.PermissionError):
            dms.org_posko_menu(p.name)
        pmi = _org("pmi")
        member = make_actor(org=pmi)
        with as_user(member.user), self.assertRaises(frappe.PermissionError):
            dms.org_posko_menu(p.name, organization=pmi.name)
        with as_guest(), self.assertRaises(frappe.ValidationError):
            dms.org_posko_menu(p.name)

    def test_public_activities_only_own_org(self):
        from rescue_net.tests.factories import _insert, make_posko

        org, ev, p = self._world()
        _insert("RN Distribution Round", title="Putaran 1", posko=p.name, disaster_event=ev.name, round_status="open",
                opens_at=frappe.utils.now_datetime())
        pmi = _org("pmi")
        q = make_posko(event=ev, org=pmi)
        _insert("RN Distribution Round", title="Putaran PMI", posko=q.name, disaster_event=ev.name, round_status="open",
                opens_at=frappe.utils.now_datetime())
        user = make_actor(org=org)
        with as_user(user.user):
            r = dms.org_public_activities(organization=org.name)
        self.assertEqual([d["title"] for d in r["distribusi"]], ["Putaran 1"])
        self.assertIn("sosialisasi/edukasi", r["belum_ada_data"])
