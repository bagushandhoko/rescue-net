"""BMKG early warning: parsing, threshold, idempotent intake, draft event is
never public, banner is guest-safe."""

import json
from datetime import datetime, timedelta, timezone

import frappe

from rescue_net import api_early_warning as ew_api
from rescue_net import api_events
from rescue_net.services import early_warning as ew
from rescue_net.tests.factories import RNTestCase, as_guest, make_event, make_posko


# A warning expires 48 h after the quake: a fixed date made this suite fail
# from 2026-10-11 on. One fixed "one hour ago" per run keeps the identifier
# stable between payload() calls (idempotency tests send the same quake twice).
RECENT = (datetime.now(timezone.utc) - timedelta(hours=1)).replace(second=3, microsecond=0).isoformat()


def payload(mag="5.6", depth="10 km", coords="-6.20,106.80", dt=None, area="Pusat gempa di laut 30 km Barat Daya Banten"):
    dt = dt or RECENT
    return {"Infogempa": {"gempa": {"DateTime": dt, "Coordinates": coords, "Magnitude": mag,
                                     "Kedalaman": depth, "Wilayah": area, "Potensi": "tidak berpotensi tsunami"}}}


class TestEarlyWarning(RNTestCase):
    def setUp(self):
        # Mulai dari tabel kosong: situs uji bisa berisi peringatan BMKG asli (fetch nyata 14 Des 2026
        # membuat 2 tes gagal "2 != 1"). Dihapus dalam transaksi tes, dikembalikan oleh rollback.
        super().setUp()
        frappe.db.delete("RN Early Warning")

    def test_parse_handles_single_list_and_garbage(self):
        self.assertEqual(len(ew.parse_quakes(payload())), 1)
        lst = {"Infogempa": {"gempa": [payload()["Infogempa"]["gempa"], {"Magnitude": "x"}]}}
        self.assertEqual(len(ew.parse_quakes(lst)), 1)
        self.assertEqual(ew.parse_quakes({}), [])

    def test_threshold(self):
        q = ew.parse_quakes(payload())[0]
        self.assertTrue(ew.meets_threshold(q))
        self.assertFalse(ew.meets_threshold(ew.parse_quakes(payload(mag="4.2"))[0]))
        self.assertFalse(ew.meets_threshold(ew.parse_quakes(payload(depth="300 km"))[0]))
        self.assertFalse(ew.meets_threshold(ew.parse_quakes(payload(coords="40.0,10.0"))[0]))

    def test_intake_is_idempotent_and_creates_no_disaster(self):
        # owner 2026-11-02: a BMKG notice is an announcement, never an automatic (draft) disaster
        n_events = frappe.db.count("RN Disaster Event")
        self.assertEqual(ew.process([payload()]), 1)
        self.assertEqual(ew.process([payload(), payload()]), 0)
        w = frappe.get_all("RN Early Warning", fields=["name", "draft_event", "meets_threshold", "nearby_poskos"])[0]
        self.assertTrue(w.meets_threshold)
        self.assertFalse(w.draft_event)
        self.assertEqual(frappe.db.count("RN Disaster Event"), n_events)

    def test_below_threshold_stored_without_draft(self):
        ew.process([payload(mag="4.1")])
        w = frappe.get_all("RN Early Warning", fields=["draft_event", "meets_threshold"])[0]
        self.assertFalse(w.meets_threshold)
        self.assertFalse(w.draft_event)

    def test_nearby_poskos_by_radius(self):
        ev = make_event()
        near = make_posko(ev, latitude=-6.3, longitude=106.9)
        far = make_posko(ev, latitude=-2.0, longitude=120.0)
        names = [p["posko"] for p in ew.nearby_poskos(ew.parse_quakes(payload())[0])]
        self.assertIn(near.name, names)
        self.assertNotIn(far.name, names)

    def test_draft_event_not_in_public_disaster_list(self):
        ew.process([payload()])
        with as_guest():
            ids = [d["title"] for d in api_events.disasters()["disasters"]]
        self.assertFalse([t for t in ids if "DRAF BMKG" in t])

    def test_guest_banner_shows_only_public_facts(self):
        ew.process([payload()])
        with as_guest():
            b = ew_api.banner()
        self.assertEqual(len(b["warnings"]), 1)
        self.assertEqual(len(b["latest"]), 1)   # live strip, any magnitude
        self.assertEqual(set(b["latest"][0]), {"title", "magnitude", "depth_km", "issued_at"})
        w = b["warnings"][0]
        self.assertTrue(w["unverified"])
        blob = json.dumps(b)
        for secret in ("draft_event", "nearby_poskos", "raw", "legacy"):
            self.assertNotIn(secret, blob)

    def test_warning_stays_up_the_full_48_hours(self):
        # BMKG time is UTC; the site clock is WIB in production (was ~41 h)
        old = (datetime.now(timezone.utc) - timedelta(hours=44)).replace(microsecond=0).isoformat()
        ew.process([payload(dt=old)])
        with as_guest():
            b = ew_api.banner()
        self.assertEqual(len(b["warnings"]), 1)

    def test_review_is_system_manager_only(self):
        ew.process([payload()])
        name = frappe.get_all("RN Early Warning", pluck="name")[0]
        with as_guest(), self.assertRaises(frappe.PermissionError):
            ew_api.review(name, "dismissed")
        self.assertEqual(ew_api.review(name, "dismissed")["status"], "dismissed")  # Administrator in tests


def nowcast_rss(title="Hujan Lebat disertai Petir di Jambi", guid="2.49.0.1.360.0.2026.11.23.12.15.004", until_hours=2):
    now = datetime.now(timezone.utc)
    wib_until = (now + timedelta(hours=until_hours + 7)).strftime("%d %B %Y, %H:%M")
    for en, idn in (("January", "Januari"), ("February", "Februari"), ("March", "Maret"), ("May", "Mei"), ("June", "Juni"),
                    ("July", "Juli"), ("August", "Agustus"), ("October", "Oktober"), ("December", "Desember")):
        wib_until = wib_until.replace(en, idn)
    pub = now.strftime("%a, %d %b %Y %H:%M:%S +0000")
    return ("""<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Peringatan Dini Cuaca BMKG</title>
<item><title>%s</title><link>https://www.bmkg.go.id/alerts/nowcast/id/X_alert.xml</link>
<description>Hujan lebat disertai petir akan terjadi di sebagian wilayah Jambi. Kondisi diperkirakan dapat berlangsung hingga %s WIB.</description>
<guid isPermaLink="false">%s</guid><pubDate>%s</pubDate></item></channel></rss>""" % (title, wib_until, guid, pub)).encode()


class TestEarlyWarningCuaca(RNTestCase):
    """23 Nov 2026: gempa dirasakan + peringatan dini cuaca BMKG (nowcast)."""

    def test_felt_quake_keeps_felt_area(self):
        p = payload(mag="3.1")
        g = p["Infogempa"]["gempa"]
        g.pop("Potensi")
        g["Dirasakan"] = "II Tahuna"
        q = ew.parse_quakes(p)[0]
        self.assertEqual(q["potential"], "Dirasakan: II Tahuna")
        self.assertFalse(ew.meets_threshold(q))

    def test_nowcast_parse_times_and_area(self):
        w = ew.parse_nowcast(nowcast_rss())[0]
        self.assertEqual(w["area"], "Jambi")
        self.assertTrue(w["identifier"].startswith("bmkg-cuaca-"))
        self.assertGreater(w["until"], w["when"])
        self.assertLess(abs((w["until"] - w["when"]).total_seconds() - 2 * 3600), 120)

    def test_nowcast_rejects_entities(self):
        with self.assertRaises(ValueError):
            ew.parse_nowcast(b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><rss/>')

    def test_weather_idempotent_no_event_and_in_guest_banner(self):
        guid = "uji.%s" % frappe.generate_hash(length=8)
        w = ew.parse_nowcast(nowcast_rss(guid=guid))[0]
        events_before = frappe.db.count("RN Disaster Event")
        self.assertTrue(ew.store_weather(w))
        self.assertIsNone(ew.store_weather(w))
        self.assertEqual(frappe.db.count("RN Disaster Event"), events_before)
        with as_guest():
            b = ew_api.banner()
        titles = [x["title"] for x in b["weather"]]
        self.assertIn(w["title"], titles)
        self.assertNotIn(w["title"], [x["title"] for x in b["warnings"] + b["latest"]])
        self.assertNotIn("raw", b["weather"][0])


class TestEarlyWarningSumberBaru(RNTestCase):
    """14 Des 2026: data.bmkg.go.id/DataMKG/TEWS/*.json 301 -> www.bmkg.go.id/publik/gempa*.
    URL resmi baru dari halaman BMKG "Data Terbuka - Gempa Bumi"; redirect tetap tidak diikuti."""

    def test_urls_resmi_baru_di_host_yang_diizinkan(self):
        self.assertEqual(ew.ALLOWED_HOST, "www.bmkg.go.id")
        self.assertEqual(ew.URLS, (
            "https://www.bmkg.go.id/publik/gempa",
            "https://www.bmkg.go.id/publik/gempa/m5",
            "https://www.bmkg.go.id/publik/gempa/dirasakan",
        ))
        for u in ew.URLS:
            self.assertTrue(u.startswith("https://" + ew.ALLOWED_HOST + "/"))

    def test_host_lain_ditolak_tanpa_jaringan(self):
        for u in ("https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json",
                  "http://www.bmkg.go.id/publik/gempa",
                  "https://www.bmkg.go.id.evil.example/publik/gempa",
                  "https://evil.example/https://www.bmkg.go.id/"):
            with self.assertRaises(ValueError):
                ew._get_raw(u)

    def test_redirect_tidak_diikuti(self):
        from unittest import mock

        self.assertIsNone(ew._NoRedirect().redirect_request(None, None, 301, "Moved", {}, "https://x/"))
        with mock.patch.object(ew.urllib.request, "build_opener", wraps=ew.urllib.request.build_opener) as bo, \
                mock.patch.object(ew.urllib.request.OpenerDirector, "open", side_effect=ew.urllib.error.URLError("x")):
            with self.assertRaises(ew.urllib.error.URLError):
                ew._get_raw("https://www.bmkg.go.id/publik/gempa")
        self.assertIn(ew._NoRedirect, bo.call_args[0])

    def test_format_baru_m5_terbaca_dan_identifier_tetap(self):
        # Bentuk asli www.bmkg.go.id/publik/gempa/m5 (daftar) dan /publik/gempa (satu objek + Shakemap).
        q = {"Tanggal": "x", "Jam": "x WIB", "DateTime": RECENT, "Coordinates": "3.00,126.81",
             "Lintang": "3.00 LU", "Bujur": "126.81 BT", "Magnitude": "5.4", "Kedalaman": "10 km",
             "Wilayah": "111 km Tenggara MELONGUANE-SULUT", "Potensi": "Tidak berpotensi tsunami"}
        daftar = ew.parse_quakes({"Infogempa": {"gempa": [q]}})
        satu = ew.parse_quakes({"Infogempa": {"gempa": dict(q, Dirasakan="", Shakemap="x.mmi.jpg")}})
        self.assertEqual(len(daftar), 1)
        self.assertEqual(daftar[0]["identifier"], satu[0]["identifier"])
        self.assertEqual((daftar[0]["lat"], daftar[0]["lng"], daftar[0]["depth_km"]), (3.0, 126.81, 10.0))
        self.assertEqual(ew.process([{"Infogempa": {"gempa": [q]}}, {"Infogempa": {"gempa": q}}]), 1)

    def test_fetch_gagal_tetap_status_jelas(self):
        from unittest import mock

        with mock.patch.object(ew, "_get_raw", side_effect=ew.urllib.error.URLError("HTTP 301")), \
                mock.patch.object(ew.frappe.db, "commit"):
            r = ew.fetch_and_process()
        st = frappe.cache().get_value(ew.STATUS_KEY)
        self.assertFalse(st["ok"])
        self.assertTrue(any(e.startswith("/publik/gempa/m5:") for e in r["errors"]))
