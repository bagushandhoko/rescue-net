# [SIMULASI] Data instansi lengkap untuk Control Centre Organisasi (owner 2026-12-01):
# BNPB Pusat (sudah ada) + TNI AD Korem 043/Gatam, PMI Provinsi Lampung, Basarnas Kantor SAR Lampung,
# bencana event-krakatau-2026. Posko khas + GIS, akun & anggota, dapur umum, medis, shelter, stok,
# logistik, kebutuhan, relawan, SAR, alat berat, helikopter/kapal/armada.
# Idempoten: semua nama dokumen berawalan SIM-KR-; dokumen yang sudah ada dilewati.
# Jalankan: bench --site osiun.localhost console < (exec file ini). Hapus: lihat hapus_instansi_krakatau.py.
import random
from datetime import timedelta

import frappe
from frappe.utils import now_datetime
from frappe.utils.password import update_password

EV = "event-krakatau-2026"
PW = "Demo12345"
NOW = now_datetime()
rnd = random.Random(20261201)
CATAT = []


def t(jam):
    return NOW - timedelta(hours=jam)


# status awal wajib (validasi alur); status akhir simulasi dipasang langsung setelah dibuat
STATUS_AWAL = {"RN Kitchen Production": ("production_status", "prepared"), "RN Distribution Flow": ("flow_status", "planned"),
               "RN Volunteer Assignment": ("assignment_status", "planned"), "RN Cash Donation": ("status", "pending")}


def buat(doctype, name, **f):
    if frappe.db.exists(doctype, name):
        return name
    akhir = None
    if doctype in STATUS_AWAL:
        fld, awal = STATUS_AWAL[doctype]
        akhir = f.get(fld)
        f[fld] = awal
    d = frappe.get_doc(dict(doctype=doctype, **f))
    d.flags.ignore_permissions = True
    d.flags.ignore_mandatory = True
    d.flags.ignore_links = True
    try:
        d.insert(set_name=name, ignore_permissions=True, ignore_mandatory=True, ignore_links=True)
    except Exception as e:  # catat lalu lanjut
        CATAT.append(f"{doctype} {name}: {str(e)[:120]}")
        return None
    if akhir and akhir != f[STATUS_AWAL[doctype][0]]:
        frappe.db.set_value(doctype, name, STATUS_AWAL[doctype][0], akhir, update_modified=False)
    return name


BNPB = "rn-org-eff384b8da4de36cca10"
# Owner 2026-12-01: Ming Ming melengkapi BNPB; TNI/PMI/Basarnas dijalankan Nala -> set SEED_ORGS sebelum exec:
#   SEED_ORGS = ["SIM-KR-TNI", "SIM-KR-PMI", "SIM-KR-SAR"]   (bawaan: hanya BNPB)
RUN = set(globals().get("SEED_ORGS") or [BNPB])
ORGS = {
    "SIM-KR-TNI": dict(title="[SIMULASI] TNI AD - Korem 043/Garuda Hitam Lampung", organization_type="government",
                       operation_template="tni", contact_person="Kolonel Inf Hendra Saputra, 0721-000-043"),
    "SIM-KR-PMI": dict(title="[SIMULASI] PMI Provinsi Lampung", organization_type="ngo", operation_template="pmi",
                       contact_person="dr. Lestari Wulan, 0721-000-118"),
    "SIM-KR-SAR": dict(title="[SIMULASI] Basarnas - Kantor SAR Lampung", organization_type="government",
                       operation_template="umum", contact_person="Ardi Nugroho (Kasi Operasi), 0721-000-115"),
}
for oid, f in ORGS.items():
    if oid not in RUN:
        continue
    buat("RN Organization", oid, privacy_mode="closed", verification_status="official_verified", trust_level="official",
         status="active", identity_verification_status="verified", control_centre_share="aggregate",
         coordination_scheme="terpusat", **f)

# ---- posko (GIS nyata sekitar Lampung Selatan) --------------------------------------------------------------
P = {}  # key -> (name, org)
# posko BPBD Lampung yang sudah ada (anak BNPB) sebagai tujuan kiriman BNPB
EXT = {"bpbd_shelter": "rn-posko-3eeac38371403c6a0e61", "bpbd_medis": "rn-posko-5a64af4a1377ad0c030d",
       "bpbd_koord": "rn-posko-7d1a6180ed0590c3f03f", "bnpb_komando": "rn-posko-da61c692a46df16a1402"}
POSKO = [
    # key, org, judul, tipe, lat, lng, alamat, status, fungsi(log, shelter, kitchen), petugas, fasilitas
    ("bnpb_gudang", BNPB, "Gudang Logistik BNPB Bandar Lampung", "logistics", -5.4292, 105.2610, "Jl. Soekarno-Hatta, Bandar Lampung", "active", (1, 0, 0), "Agus Prasetyo (Kasi Logistik)", "Gudang 1.200 m2, forklift, 4 truk"),
    ("bnpb_pendukung", BNPB, "Posko Pendukung BNPB Kalianda", "org_admin", -5.7262, 105.5938, "Kantor Bupati Lampung Selatan, Kalianda", "urgent", (0, 0, 0), "Retno Wulandari (Kepala Pusdalops)", "Ruang komando, VSAT, radio HF/VHF, genset 20 kVA"),
    ("bnpb_pantau", BNPB, "Pos Pantau Gunung Anak Krakatau - Hargopancuran", "field_assessment", -5.8240, 105.6255, "Desa Hargopancuran, Rajabasa", "critical", (0, 0, 0), "Wahyu Hidayat (PVMBG)", "Seismograf, CCTV kawah, sirene EWS"),
    ("bnpb_heli", BNPB, "Helipad Komando BNPB Lapangan Kalianda", "transport", -5.7218, 105.5992, "Lapangan Merdeka Kalianda", "active", (0, 0, 0), "Kapt. (Pnb) Rudi Hartono", "Helipad 2 pesawat, avtur 8.000 L"),
    ("bnpb_dapur", BNPB, "Dapur Umum BNPB-Tagana Kalianda", "kitchen", -5.7311, 105.5969, "Halaman Masjid Agung Kalianda", "active", (0, 0, 1), "Slamet Riyadi (Koordinator Tagana)", "3 dapur lapangan, 2.500 porsi/hari"),
    ("bnpb_kes", BNPB, "Pos Kesehatan Pengungsi BNPB-Kemenkes Kalianda", "medical", -5.7286, 105.6019, "Puskesmas Kalianda (tenda tambahan)", "urgent", (0, 0, 0), "dr. Ratna Dewi (Tim Kesehatan)", "Tenda medis 2, 8 tempat tidur, ambulans 2"),
    ("bnpb_shelter", BNPB, "Tenda Pengungsian BNPB Lapangan Way Urang", "shelter", -5.7402, 105.6045, "Lapangan Desa Way Urang, Kalianda", "urgent", (0, 1, 0), "Dedi Kurniawan (Manajer Shelter)", "80 tenda keluarga, 16 toilet, 6 tandon air, genset"),
    ("bnpb_trc", BNPB, "Posko TRC BNPB Pesisir Rajabasa", "sar", -5.8215, 105.6122, "Balai Desa Kunjir, Rajabasa", "critical", (0, 0, 0), "Fikri Ramadhan (Ketua TRC)", "Tim Reaksi Cepat 12 orang, drone pemetaan, radio"),
    ("tni_kodim", "SIM-KR-TNI", "Posko Satgas TNI Kodim 0421/Lampung Selatan", "org_admin", -5.7301, 105.5884, "Makodim 0421, Kalianda", "active", (0, 0, 0), "Letkol Inf Bayu Aji", "Ruang komando, radio taktis, 2 truk Reo"),
    ("tni_dapur", "SIM-KR-TNI", "Dapur Umum Lapangan Yonif 143 Kalianda", "kitchen", -5.7395, 105.6010, "Lapangan Desa Way Urang, Kalianda", "active", (0, 0, 1), "Serma Joko Santoso", "4 dapur lapangan (Dalap), kapasitas 4.000 porsi/hari"),
    ("tni_rsl", "SIM-KR-TNI", "Rumah Sakit Lapangan Kesdam II/Sriwijaya", "medical", -5.7340, 105.5832, "Stadion Kalianda", "urgent", (0, 0, 0), "Mayor Ckm dr. Andika", "20 tempat tidur, ruang tindakan, ambulans 3"),
    ("tni_zeni", "SIM-KR-TNI", "Pos Alat Berat Yonzipur 2 - Jalur Rajabasa", "field_assessment", -5.8102, 105.6203, "Jalan Lintas Rajabasa km 12", "critical", (0, 0, 0), "Kapten Czi Fajar", "Ekskavator 3, bulldozer 2, dump truck 4"),
    ("tni_heli", "SIM-KR-TNI", "Pangkalan Heli Penerbad Radin Inten II", "transport", -5.2423, 105.1789, "Bandara Radin Inten II, Lampung Selatan", "active", (0, 0, 0), "Mayor Cpn Dimas", "Heli Bell-412 x2, Mi-17 x1"),
    ("pmi_markas", "SIM-KR-PMI", "Posko PMI Kabupaten Lampung Selatan", "org_admin", -5.7279, 105.5961, "Markas PMI Lampung Selatan, Kalianda", "active", (0, 0, 0), "Hendra Gunawan (Kepala Markas)", "Ruang koordinasi, gudang relief, radio"),
    ("pmi_dapur", "SIM-KR-PMI", "Dapur Umum PMI Desa Way Muli", "kitchen", -5.7984, 105.6190, "Balai Desa Way Muli, Rajabasa", "active", (0, 0, 1), "Siti Aminah (Koordinator Dapur)", "2 dapur lapangan, 1.500 porsi/hari"),
    ("pmi_kes", "SIM-KR-PMI", "Pos Kesehatan & Ambulans PMI Canti", "medical", -5.8335, 105.5905, "Dermaga Canti, Rajabasa", "urgent", (0, 0, 0), "dr. Lestari Wulan", "Pos P3K, 4 ambulans, tim PSP (psikososial)"),
    ("pmi_shelter", "SIM-KR-PMI", "Shelter Tenda PMI Lapangan Rajabasa", "shelter", -5.8142, 105.6081, "Lapangan Kec. Rajabasa", "urgent", (0, 1, 0), "Rudi Hartawan", "60 tenda keluarga, 10 toilet, 4 tandon air"),
    ("pmi_udd", "SIM-KR-PMI", "Unit Donor Darah PMI Bandar Lampung", "medical", -5.4180, 105.2585, "UDD PMI, Jl. Sam Ratulangi, Bandar Lampung", "active", (0, 0, 0), "dr. Maya Sari", "Bank darah, mobil donor 2"),
    ("pmi_rfl", "SIM-KR-PMI", "Posko RFL (Pemulihan Hubungan Keluarga) PMI", "volunteer", -5.7290, 105.5975, "Markas PMI Lampung Selatan", "active", (0, 0, 0), "Nur Aini (Koordinator RFL)", "Layanan telepon keluarga, pendataan orang terpisah"),
    ("sar_pos", "SIM-KR-SAR", "Posko Operasi SAR Gabungan Kalianda", "sar", -5.7248, 105.5917, "Pelabuhan Bom Kalianda", "critical", (0, 0, 0), "Ardi Nugroho (SMC)", "Ruang SMC, radio HF/VHF, drone thermal 2"),
    ("sar_canti", "SIM-KR-SAR", "Pos SAR Pantai Canti", "sar", -5.8360, 105.5880, "Pantai Canti, Rajabasa", "urgent", (0, 0, 0), "Yoga Pratama (Koordinator Lapangan)", "Rescue boat 2, perahu karet 4, alat selam"),
    ("sar_bakauheni", "SIM-KR-SAR", "Pangkalan Rescue Boat KN SAR Bakauheni", "transport", -5.8693, 105.7518, "Pelabuhan Bakauheni", "active", (0, 0, 0), "Kapten Bayu (Nakhoda KN 233)", "KN SAR 233 Kamajaya, RIB 2"),
    ("sar_heli", "SIM-KR-SAR", "Helipad SAR Way Muli", "transport", -5.7965, 105.6230, "Lapangan Desa Way Muli", "active", (0, 0, 0), "Kapt. Andre (Pilot Heli SAR)", "Heli Dauphin AS365 Basarnas"),
]
for k, v in EXT.items():
    P[k] = (v, BNPB)
for i, (k, org, judul, tipe, lat, lng, alamat, st, fn, petugas, fas) in enumerate(POSKO):
    if org not in RUN:
        continue
    nm = "SIM-KR-P-" + k.upper()
    P[k] = (nm, org)
    buat("RN Posko", nm, title="[SIMULASI] " + judul, disaster_event=EV, organization=org, posko_type=tipe,
         latitude=lat, longitude=lng, address=alamat, operational_status=st, verification_status="official_verified",
         identity_verification_status="verified", rn_fn_logistics=fn[0], rn_fn_shelter=fn[1], rn_fn_kitchen=fn[2],
         rn_logistics_role="receiver" if tipe in ("kitchen", "shelter", "medical") else ("collector" if tipe == "logistics" else ""),
         officer_in_charge_name=petugas.split(" (")[0], officer_in_charge_role=(petugas.split(" (")[1][:-1] if " (" in petugas else ""),
         officer_in_charge_phone="0812-0000-%04d" % (2100 + i), facilities=fas, rn_comms_status="connected",
         rn_comms_last_contact=t(rnd.uniform(0.2, 3)), active_from=str((NOW - timedelta(days=6)).date()),
         province_name="Lampung", city_name="Kabupaten Lampung Selatan" if lat < -5.6 else "Kota Bandar Lampung",
         notes="Data contoh SIMULASI - bukan posko sungguhan.", public_participation=1, accept_volunteers=1)

# ---- akun & anggota ------------------------------------------------------------------------------------------
ORANG = {
    BNPB: [("deputy", "Bambang Sutrisno", "Deputi Penanganan Darurat"), ("staff", "Dina Puspita", "Staf Pusdalops"),
           ("staff", "Agus Prasetyo", "Kasi Logistik"), ("member", "Rina Kartika", "Analis Data"), ("pending", "Fikri Ramadhan", "Relawan TRC")],
    "SIM-KR-TNI": [("owner", "Hendra Saputra", "Danrem 043/Gatam"), ("deputy", "Bayu Aji", "Dandim 0421"), ("staff", "Joko Santoso", "Bati Ops"),
                   ("staff", "Fajar Nugraha", "Danki Zeni"), ("member", "Andika Pratama", "Dokter Kesdam"), ("member", "Dimas Wicaksono", "Pilot Penerbad"),
                   ("pending", "Rizal Hakim", "Babinsa Rajabasa")],
    "SIM-KR-PMI": [("owner", "Lestari Wulan", "Ketua PMI Provinsi"), ("deputy", "Hendra Gunawan", "Kepala Markas"), ("staff", "Siti Aminah", "Koordinator Dapur"),
                   ("staff", "Nur Aini", "Koordinator RFL"), ("member", "Rudi Hartawan", "Relawan Shelter"), ("member", "Maya Sari", "Dokter UDD"),
                   ("pending", "Galih Permana", "Relawan KSR")],
    "SIM-KR-SAR": [("owner", "Ardi Nugroho", "Kepala Kantor SAR"), ("deputy", "Yoga Pratama", "Kasi Operasi"), ("staff", "Bayu Firmansyah", "Nakhoda KN 233"),
                   ("staff", "Andre Saputra", "Pilot Heli SAR"), ("member", "Putri Ayu", "Rescuer"), ("member", "Rian Hidayat", "Rescuer Selam"),
                   ("pending", "Tono Sugiarto", "Potensi SAR Nelayan")],
}
AKUN = {}
for org, daftar in ORANG.items():
    if org not in RUN:
        continue
    kode = {BNPB: "bnpb", "SIM-KR-TNI": "tni", "SIM-KR-PMI": "pmi", "SIM-KR-SAR": "sar"}[org]
    for j, (peran, nama, jabatan) in enumerate(daftar):
        em = "sim-kr-%s-%s@example.org" % (kode, nama.split()[0].lower())
        if not frappe.db.exists("User", em):
            u = frappe.get_doc({"doctype": "User", "email": em, "first_name": nama, "user_type": "Website User",
                                "send_welcome_email": 0, "enabled": 1})
            u.flags.ignore_permissions = True
            u.insert(ignore_permissions=True)
            update_password(em, PW)
        ua = "SIM-KR-U-%s-%d" % (kode.upper(), j)
        buat("RN User Account", ua, title="%s (%s %s)" % (nama, jabatan, kode.upper()), username=nama, email=em, frappe_user=em,
             role="posko_operator", status="active", organization=org, phone="0813-0000-%04d" % (3000 + len(AKUN)))
        AKUN[(org, j)] = ua
        st = "pending" if peran == "pending" else "approved"
        buat("RN Organization Membership", "SIM-KR-M-%s-%d" % (kode.upper(), j), user_account=ua, organization=org,
             membership_role="member" if peran == "pending" else peran, status=st, requested_at=t(100 + j * 5),
             approved_at=None if st == "pending" else t(90 + j * 4), member_verified=1 if st == "approved" else 0,
             staff_area=jabatan)
        # posko kerja: anggota pertama ditempel ke posko utama organisasi
frappe.db.commit()


def org_poskos(org):
    return [v[0] for v in P.values() if v[1] == org]


# ---- dapur umum ------------------------------------------------------------------------------------------------
MENU = ["Nasi, ayam goreng, sayur sop", "Nasi, telur balado, tumis kangkung", "Nasi, ikan tongkol, sayur asem",
        "Bubur kacang hijau (balita & lansia)", "Nasi, rendang, sayur nangka", "Nasi, tempe orek, sop bakso"]
for k, tujuan in (("bnpb_dapur", ["Tenda Pengungsian BNPB Way Urang", "Shelter GOR Kalianda (BPBD)", "Petugas & relawan posko"]), ("tni_dapur", ["Shelter Tenda PMI Rajabasa", "Pengungsi GOR Kalianda", "Relawan & Satgas"]),
                  ("pmi_dapur", ["Shelter Tenda PMI Rajabasa", "Pengungsi Desa Way Muli", "Pos SAR Canti"])):
    if k not in P:
        continue
    for i in range(10):
        jam = 4 + i * 11
        buat("RN Kitchen Production", "SIM-KR-K-%s-%d" % (k.upper(), i), disaster_event=EV, posko=P[k][0],
             meal_name=MENU[i % len(MENU)], portions=rnd.choice([450, 600, 800, 1200, 1500]) if k == "tni_dapur" else rnd.choice([300, 400, 550, 700]),
             production_time=t(jam), target_distribution_location=tujuan[i % 3],
             production_status="distributed" if i > 1 else ("dispatched" if i == 1 else "prepared"),
             dispatched_at=t(jam - 1) if i > 0 else None, distributed_at=t(jam - 2) if i > 1 else None,
             observed_at=t(jam), verification_status="official_verified", notes="SIMULASI")

# ---- medis ---------------------------------------------------------------------------------------------------
KELUHAN = ["ISPA akibat abu vulkanik", "Iritasi mata (abu)", "Luka robek terkena puing", "Luka bakar ringan", "Hipertensi kambuh",
           "Diare", "Sesak napas (asma)", "Patah tulang lengan", "Demam anak", "Trauma psikologis ringan"]
for k, n in (("bnpb_kes", 12), ("tni_rsl", 14), ("pmi_kes", 12), ("pmi_udd", 3)):
    if k not in P:
        continue
    for i in range(n):
        tri = rnd.choices(["green", "yellow", "red"], [6, 3, 1])[0]
        buat("RN Medical Case", "SIM-KR-MC-%s-%d" % (k.upper(), i), disaster_event=EV, posko=P[k][0],
             patient_code="KR-%s-%03d" % (k[:3].upper(), i + 1), patient_name="Pasien simulasi %d" % (i + 1), patient_kind="manusia",
             age_group=rnd.choice(["child", "adult", "elderly", "adult", "infant"]), gender=rnd.choice(["male", "female"]),
             complaint=("Kebutuhan darah golongan O (transfusi)" if k == "pmi_udd" else KELUHAN[i % len(KELUHAN)]),
             severity={"green": "mild", "yellow": "moderate", "red": "severe"}[tri], triage_status=tri,
             case_status=rnd.choice(["active", "stabilized", "referred", "discharged"]), observed_at=t(rnd.uniform(2, 110)),
             verification_status="official_verified")

# ---- shelter ---------------------------------------------------------------------------------------------------
for sk, sn, kap in (("bnpb_shelter", "Tenda Pengungsian BNPB Lapangan Way Urang", 520), ("pmi_shelter", "Shelter Tenda PMI Lapangan Rajabasa", 400)):
  if sk not in P:
    continue
  for i, (isi, kel) in enumerate([(310, 82), (355, 95), (402, 108), (428, 115)]):
    isi = isi * kap // 400
    buat("RN Shelter Occupancy", "SIM-KR-SH-%s-%d" % (sk.upper(), i), disaster_event=EV, posko=P[sk][0],
         shelter_name=sn, capacity_total=kap, current_occupancy=isi, over_capacity=1 if isi > 400 else 0,
         families_count=kel, female_count=isi // 2 + 8, male_count=isi // 2 - 8, infants_count=21, children_count=96,
         elderly_count=44, pregnant_count=9, disability_count=6, toilet_total=10, toilet_functional=8,
         water_point_total=4, water_point_functional=3, observed_at=t(96 - i * 24))

# ---- stok ------------------------------------------------------------------------------------------------------
STOK = {"bnpb_dapur": [("Beras", 1500, "kg"), ("Mi instan", 400, "dus")], "bnpb_kes": [("Masker N95", 4000, "pcs"), ("Obat ISPA", 800, "strip")],
        "bnpb_shelter": [("Tenda keluarga", 12, "unit"), ("Hygiene kit", 300, "paket")], "bnpb_gudang": [("Beras", 18000, "kg"), ("Masker N95", 25000, "pcs"), ("Tenda keluarga", 180, "unit"), ("Selimut", 3500, "pcs"), ("Air mineral 600 ml", 4200, "dus")],
        "tni_dapur": [("Beras", 2400, "kg"), ("Minyak goreng", 300, "liter"), ("Gas LPG 12 kg", 40, "tabung")],
        "pmi_dapur": [("Beras", 900, "kg"), ("Telur", 1800, "butir")],
        "pmi_kes": [("Obat ISPA", 1200, "strip"), ("Tetes mata", 600, "botol")],
        "pmi_udd": [("Kantong darah gol. O", 38, "kantong"), ("Kantong darah gol. A", 25, "kantong")],
        "pmi_shelter": [("Hygiene kit", 220, "paket"), ("Terpal", 90, "lembar")],
        "sar_pos": [("Avtur", 6000, "liter"), ("Life jacket", 150, "pcs")],
        "tni_zeni": [("Solar", 4500, "liter")]}
for k, rows in STOK.items():
    if k not in P:
        continue
    for i, (it, q, u) in enumerate(rows):
        buat("RN Stock Observation", "SIM-KR-ST-%s-%d" % (k.upper(), i), title="[SIMULASI] " + it, disaster_event=EV,
             posko=P[k][0], item_name=it, quantity=q, unit=u, quantity_mode="exact", stock_state="available", observed_at=t(rnd.uniform(1, 30)))

# ---- kebutuhan -------------------------------------------------------------------------------------------------
NEED = [("bnpb_shelter", "Tenda keluarga", 40, "unit", "tinggi", "alat"), ("bnpb_shelter", "Air bersih", 20000, "liter", "kritis", "makanan_air"),
        ("bnpb_kes", "Oksigen medis 1 m3", 15, "tabung", "kritis", "obat"), ("bnpb_dapur", "Beras", 1500, "kg", "tinggi", "makanan_air"),
        ("bnpb_trc", "Baterai drone pemetaan", 6, "unit", "sedang", "alat"), ("bnpb_heli", "Avtur", 4000, "liter", "tinggi", "lainnya"),
        ("pmi_shelter", "Tenda keluarga", 30, "unit", "tinggi", "alat"), ("pmi_shelter", "Popok bayi", 400, "pcs", "sedang", "sanitasi"),
        ("tni_dapur", "Beras", 2000, "kg", "tinggi", "makanan_air"), ("tni_dapur", "Gas LPG 12 kg", 30, "tabung", "sedang", "lainnya"),
        ("tni_rsl", "Oksigen medis 6 m3", 20, "tabung", "kritis", "obat"), ("pmi_kes", "Masker N95", 3000, "pcs", "tinggi", "obat"),
        ("pmi_udd", "Kantong darah gol. O", 60, "kantong", "kritis", "obat"), ("sar_canti", "Bahan bakar perahu (Pertalite)", 800, "liter", "tinggi", "lainnya"),
        ("tni_zeni", "Solar alat berat", 6000, "liter", "tinggi", "lainnya"), ("bnpb_pendukung", "Genset 20 kVA", 2, "unit", "sedang", "alat"),
        ("sar_pos", "Baterai drone thermal", 8, "unit", "sedang", "alat"), ("pmi_dapur", "Sayur segar", 300, "kg", "sedang", "makanan_air")]
for i, (k, it, q, u, urg, kind) in enumerate(NEED):
    if k not in P:
        continue
    buat("RN Logistic Need", "SIM-KR-N-%d" % i, title="[SIMULASI] " + it, disaster_event=EV, posko=P[k][0], item_name=it,
         quantity=q, unit=u, urgency=urg, need_kind=kind, need_status="open" if i % 4 else "needs_review", jiwa_terdampak=rnd.choice([150, 400, 1200]),
         observed_at=t(rnd.uniform(5, 120)), verification_status="official_verified")

# ---- pergerakan logistik ---------------------------------------------------------------------------------------
FLOW = [("bnpb_gudang", "bnpb_shelter", "Tenda keluarga", 80, "unit", "received", "darat", "Truk BNPB B 9010 XX", 100),
        ("bnpb_gudang", "bnpb_dapur", "Beras", 4000, "kg", "received", "darat", "Truk BNPB B 9011 XX", 70),
        ("bnpb_gudang", "bpbd_shelter", "Selimut & matras", 1200, "pcs", "received", "darat", "Truk BNPB B 9016 XX", 60),
        ("bnpb_gudang", "bpbd_medis", "Masker N95", 6000, "pcs", "in_transit", "darat", "Truk BNPB B 9017 XX", 5),
        ("bnpb_gudang", "bnpb_kes", "Oksigen medis 1 m3", 20, "tabung", "dispatched", "darat", "Truk BNPB B 9018 XX", 3),
        ("bnpb_heli", "bnpb_trc", "Logistik TRC (air & ransum)", 300, "paket", "in_transit", "udara", "Heli BNPB PK-BNP (sewa)", 1),
        ("bnpb_dapur", "bnpb_shelter", "Nasi bungkus", 1800, "porsi", "received", "darat", "Pickup Tagana BE 7711 XX", 6),
        ("bnpb_dapur", "bpbd_shelter", "Nasi bungkus", 900, "porsi", "received", "darat", "Pickup Tagana BE 7712 XX", 7),
        ("bnpb_gudang", "bnpb_heli", "Avtur", 8000, "liter", "assigned_pickup", "darat", "Tangki Pertamina (sewa)", 4),
        ("bnpb_gudang", "tni_dapur", "Beras", 3000, "kg", "received", "darat", "Truk BNPB B 9012 XX", 90),
        ("bnpb_gudang", "pmi_shelter", "Tenda keluarga", 60, "unit", "received", "darat", "Truk BNPB B 9013 XX", 80),
        ("bnpb_gudang", "pmi_kes", "Masker N95", 5000, "pcs", "in_transit", "darat", "Truk BNPB B 9014 XX", 6),
        ("bnpb_gudang", "bnpb_pendukung", "Selimut", 1500, "pcs", "dispatched", "darat", "Truk BNPB B 9015 XX", 3),
        ("bnpb_heli", "pmi_shelter", "Paket makanan siap saji", 800, "paket", "in_transit", "udara", "Heli BNPB PK-BNP (sewa)", 1),
        ("tni_heli", "sar_canti", "Logistik tim SAR (air & ransum)", 400, "paket", "received", "udara", "Heli Bell-412 HA-5172", 30),
        ("tni_heli", "tni_rsl", "Oksigen medis 6 m3", 12, "tabung", "in_transit", "udara", "Heli Mi-17 HA-5141", 2),
        ("pmi_udd", "tni_rsl", "Kantong darah gol. O", 24, "kantong", "received", "darat", "Mobil UDD PMI BE 1188 XX", 20),
        ("pmi_markas", "pmi_dapur", "Telur", 1800, "butir", "received", "darat", "Pickup PMI BE 8811 XX", 50),
        ("bnpb_gudang", "tni_zeni", "Solar alat berat", 4000, "liter", "assigned_pickup", "darat", "Tangki Pertamina (sewa)", 4),
        ("sar_bakauheni", "sar_canti", "Perahu karet + mesin 40 PK", 2, "unit", "received", "laut", "KN SAR 233 Kamajaya", 60),
        ("tni_dapur", "pmi_shelter", "Nasi bungkus", 1200, "porsi", "received", "darat", "Truk Reo Yonif 143", 8)]
for i, (a, b, it, q, u, st, mode, armada, jam) in enumerate(FLOW):
    if a not in P or b not in P:
        continue
    buat("RN Distribution Flow", "SIM-KR-F-%d" % i, title="[SIMULASI] %s ke %s" % (it, b), disaster_event=EV, source_posko=P[a][0],
         destination_posko=P[b][0], item_name=it, quantity=q, unit=u, flow_status=st, transport_type=mode, transport_provider=armada,
         route_origin=a, route_destination=b, observed_at=t(jam), dispatched_at=t(jam) if st != "assigned_pickup" else None,
         in_transit_at=t(jam - 0.5) if st == "in_transit" else None, verification_status="official_verified")

# ---- armada (heli, kapal, lowbed) - posisi GIS ---------------------------------------------------------------
ARMADA = [("bnpb_gudang", "Kapal LCT logistik BNPB (Bakauheni - Canti)", "laut", "in_transit", -5.85, 105.69, "Bakauheni", "Dermaga Canti", 150000, 0, ""),
          ("bnpb_heli", "Heli BNPB Bell-214B (water bombing abu / angkut)", "udara", "available", -5.7218, 105.5992, "Kalianda", "Siaga", 2500, 0, ""),
          ("bnpb_heli", "Heli BNPB PK-BNP (water bombing / angkut logistik)", "udara", "in_transit", -5.78, 105.61, "Kalianda", "Shelter PMI Rajabasa", 1500, 0, ""),
          ("tni_heli", "Heli Bell-412 HA-5172 Penerbad", "udara", "completed", -5.2423, 105.1789, "Radin Inten II", "Pos SAR Canti", 1200, 0, ""),
          ("tni_heli", "Heli Mi-17 HA-5141 Penerbad (angkut berat)", "udara", "in_transit", -5.55, 105.40, "Radin Inten II", "RS Lapangan Kalianda", 4000, 0, ""),
          ("sar_heli", "Heli Dauphin AS365 Basarnas (evakuasi udara)", "udara", "available", -5.7965, 105.6230, "Way Muli", "Pantauan pesisir Rajabasa", 800, 0, ""),
          ("sar_bakauheni", "KN SAR 233 Kamajaya", "laut", "in_transit", -5.86, 105.68, "Bakauheni", "Pantai Canti", 20000, 0, ""),
          ("tni_zeni", "Lowbed Yonzipur 2 (mob ekskavator)", "darat", "arrived", -5.8102, 105.6203, "Bandar Lampung", "Jalur Rajabasa km 12", 30000, 1, "mob"),
          ("bnpb_gudang", "Truk Logistik BNPB 4 unit", "darat", "in_transit", -5.60, 105.50, "Bandar Lampung", "Kalianda", 32000, 0, "")]
for i, (k, judul, mode, st, lat, lng, asal, tuju, kap, heavy, trip) in enumerate(ARMADA):
    if k not in P:
        continue
    buat("RN Transport Space", "SIM-KR-T-%d" % i, title="[SIMULASI] " + judul, disaster_event=EV, coordination_posko=P[k][0],
         provider_name=frappe.db.get_value("RN Organization", P[k][1], "title"), transport_type=mode, route_origin=asal,
         route_destination=tuju, capacity_weight_kg=kap, transport_status=st, position_lat=lat, position_lng=lng, position_at=t(0.3),
         current_location=f"{lat:.4f},{lng:.4f}", departure_at=t(2), eta_at=NOW + timedelta(hours=1), service_mode="space_only",
         carries_heavy_equipment=heavy, heavy_trip=trip or None, heavy_deck_type="lowbed" if heavy else None, heavy_max_ton=30 if heavy else None,
         verification_status="official_verified", observed_at=t(0.3))

# ---- alat berat & sumber daya milik organisasi -----------------------------------------------------------------
ALAT = [("SIM-KR-TNI", "Ekskavator Komatsu PC200 (Yonzipur 2)", "heavy_equipment", "ekskavator", 3, "unit", "limited", "Jalur Rajabasa km 12 - buka akses tertimbun material", "Komatsu", "PC200-8"),
        ("SIM-KR-TNI", "Bulldozer Caterpillar D6 (Yonzipur 2)", "heavy_equipment", "bulldozer", 2, "unit", "limited", "Jalan Kalianda-Canti km 5", "Caterpillar", "D6R"),
        ("SIM-KR-TNI", "Dump truck Zeni", "heavy_equipment", "dump_truck", 4, "unit", "limited", "Angkut material longsoran Rajabasa", "Hino", "FM 260"),
        ("SIM-KR-TNI", "Helikopter Bell-412 / Mi-17 Penerbad", "transport", "helikopter", 3, "unit", "limited", "Pangkalan Radin Inten II", "Bell / Mil", "412EP / Mi-17V5"),
        ("SIM-KR-TNI", "Dapur lapangan (Dalap)", "facility", "dapur_lapangan", 4, "unit", "unavailable", "Dapur Umum Yonif 143 Kalianda", "", ""),
        ("SIM-KR-SAR", "Rescue boat RIB", "transport", "perahu_karet", 2, "unit", "limited", "Pos SAR Canti", "Zodiac", "RIB 7.5"),
        ("SIM-KR-SAR", "Perahu karet + mesin 40 PK", "transport", "perahu_karet", 6, "unit", "limited", "Pesisir Rajabasa", "", ""),
        ("SIM-KR-SAR", "Helikopter Dauphin AS365", "transport", "helikopter", 1, "unit", "available", "Helipad SAR Way Muli", "Airbus", "AS365 N3+"),
        ("SIM-KR-SAR", "Drone thermal pencarian korban", "equipment", "drone", 2, "unit", "limited", "Posko SAR Kalianda", "DJI", "M30T"),
        ("SIM-KR-SAR", "Kapal KN SAR 233 Kamajaya", "transport", "kapal", 1, "unit", "limited", "Selat Sunda - Canti", "", ""),
        ("SIM-KR-PMI", "Ambulans PMI", "transport", "ambulans", 4, "unit", "limited", "Pos Kesehatan PMI Canti", "Toyota", "Hiace"),
        ("SIM-KR-PMI", "Water treatment unit (WTU)", "equipment", "pengolah_air", 1, "unit", "limited", "Shelter PMI Rajabasa - 4.000 L/jam", "", ""),
        ("SIM-KR-PMI", "Mobil donor darah", "transport", "mobil_donor", 2, "unit", "available", "UDD PMI Bandar Lampung", "Isuzu", "Elf"),
        (BNPB, "Helikopter sewa BNPB (water bombing)", "transport", "helikopter", 1, "unit", "limited", "Helipad BNPB Kalianda", "Bell", "214B"),
        (BNPB, "Genset 20 kVA", "heavy_equipment", "genset", 6, "unit", "limited", "Posko pendukung & shelter", "", ""),
        (BNPB, "Forklift gudang", "heavy_equipment", "forklift", 2, "unit", "available", "Gudang BNPB Bandar Lampung", "Toyota", "8FD30"),
        (BNPB, "Ekskavator sewa BNPB (buka jalur pengungsian)", "heavy_equipment", "ekskavator", 2, "unit", "limited", "Jalan Kunjir - Way Muli", "Hitachi", "ZX200"),
        (BNPB, "Mobil tangki air bersih", "transport", "truk_tangki", 4, "unit", "limited", "Distribusi air ke shelter Kalianda", "Hino", "Dutro 5.000 L"),
        (BNPB, "Mobil dapur umum (Tagana)", "facility", "dapur_lapangan", 3, "unit", "unavailable", "Dapur Umum BNPB-Tagana Kalianda", "", ""),
        (BNPB, "Drone pemetaan TRC", "equipment", "drone", 2, "unit", "limited", "Pesisir Rajabasa", "DJI", "Matrice 350")]
for i, (org, nama, tipe, kat, q, u, av, lok, merk, model) in enumerate(ALAT):
    if org not in RUN:
        continue
    buat("RN Resource Profile", "SIM-KR-R-%d" % i, disaster_event=EV, owner_type="organization", owner_id=org, resource_name="[SIMULASI] " + nama,
         resource_type=tipe, category=kat, quantity=q, unit=u, availability_status=av, current_location=lok, coverage_area="Lampung Selatan",
         brand=merk, model=model, tool_condition="baik", operator_included=1, support_operator=1, verification_status="official_verified",
         notes="Data SIMULASI - sedang bekerja di lokasi" if av in ("limited", "unavailable") else "Data SIMULASI - siaga")

# ---- SAR: orang hilang / ditemukan --------------------------------------------------------------------------------
for i in range(18):
    st = "missing" if i % 12 < 5 else ("reunited" if i % 12 < 10 else "closed")
    pk = ("bnpb_trc" if i >= 12 else ("sar_pos" if i % 2 else "sar_canti"))
    if pk not in P:
        continue
    buat("RN Missing Person Report", "SIM-KR-SAR-%d" % i, disaster_event=EV, posko=P[pk][0],
         person_code="KR-SAR-%03d" % (i + 1), person_name="Korban simulasi %d" % (i + 1), subject_type="orang",
         age_years=rnd.choice([7, 15, 34, 46, 62, 71]), gender=rnd.choice(["laki-laki", "perempuan"]),
         last_seen_location=rnd.choice(["Pantai Canti", "Desa Way Muli", "Dermaga Bom Kalianda", "Pulau Sebesi (nelayan)", "Desa Kunjir"]),
         last_seen_time=t(100 - i * 6), report_status=st, observed_at=t(90 - i * 6), reporter_name="Keluarga (simulasi)",
         description="Data SIMULASI" + (" - ditemukan selamat, dipertemukan lewat RFL PMI" if st == "reunited" else ""), verification_status="official_verified")

# ditemukan (RN Found Person Report): dihitung terpisah di angka "ditemukan"
for i in range(10):
    pk = "bnpb_trc" if i < 4 else ("sar_pos" if i % 2 else "sar_canti")
    if pk not in P:
        continue
    buat("RN Found Person Report", "SIM-KR-FD-%d" % i, disaster_event=EV, posko=P[pk][0], person_code="KR-FD-%03d" % (i + 1),
         person_name="Warga ditemukan %d (simulasi)" % (i + 1), subject_type="orang", age_years=rnd.choice([9, 23, 41, 58, 67]),
         gender=rnd.choice(["laki-laki", "perempuan"]), found_location=rnd.choice(["Pesisir Kunjir", "Hutan Desa Way Muli", "Pantai Canti", "Reruntuhan rumah Desa Kerinjing"]),
         found_time=t(80 - i * 7), report_status="reunited" if i % 3 else "found", identification_status="teridentifikasi",
         observed_at=t(80 - i * 7), reporter_name="Tim TRC/SAR (simulasi)", description="Data SIMULASI - ditemukan selamat", verification_status="official_verified")

# ---- relawan & penugasan -------------------------------------------------------------------------------------
TUGAS = {"SIM-KR-TNI": [("tni_dapur", "distribution", "Masak & distribusi nasi bungkus"), ("tni_zeni", "field_assessment", "Operator ekskavator - buka jalur"),
                        ("tni_rsl", "medical", "Perawat RS lapangan"), ("tni_kodim", "logistics", "Pengawalan logistik")],
         "SIM-KR-PMI": [("pmi_dapur", "distribution", "Relawan dapur umum"), ("pmi_shelter", "shelter", "Manajemen shelter & hygiene"),
                        ("pmi_kes", "medical", "Pertolongan pertama & ambulans"), ("pmi_rfl", "posko", "Pendataan RFL keluarga terpisah")],
         "SIM-KR-SAR": [("sar_canti", "field_assessment", "Pencarian pesisir dengan perahu"), ("sar_pos", "posko", "Operator drone thermal"),
                        ("sar_bakauheni", "logistics", "ABK KN SAR 233")],
         BNPB: [("bnpb_gudang", "logistics", "Bongkar muat gudang"), ("bnpb_pendukung", "posko", "Pendataan pengungsi"),
                ("bnpb_dapur", "distribution", "Relawan dapur Tagana"), ("bnpb_shelter", "shelter", "Pengelola shelter & hygiene"),
                ("bnpb_kes", "medical", "Perawat pos kesehatan"), ("bnpb_trc", "field_assessment", "Kaji cepat & pencarian TRC")]}
n = 0
for org, rows in TUGAS.items():
    if org not in RUN:
        continue
    for j in range(len(rows) * 2):
        k, at, judul = rows[j % len(rows)]
        vp = "SIM-KR-V-%d" % n
        buat("RN Volunteer Profile", vp, disaster_event=EV, volunteer_name="Relawan %s %d (simulasi)" % (org[-3:], j + 1),
             contact="0815-0000-%04d" % n, main_skill=judul, availability_status="assigned", assigned_posko=P[k][0],
             current_location="Lampung Selatan", verification_status="official_verified")
        stt = ["in_progress", "checked_in", "accepted", "completed"][j % 4]
        buat("RN Volunteer Assignment", "SIM-KR-VA-%d" % n, disaster_event=EV, volunteer=vp, posko=P[k][0], assignment_type=at,
             task_title=judul, priority=rnd.choice(["normal", "urgent"]), assignment_status=stt, shift_start=t(10 + j), shift_end=t(2 + j),
             accepted_at=t(12 + j), checked_in_at=t(10 + j) if stt != "accepted" else None, completed_at=t(1) if stt == "completed" else None,
             verification_status="official_verified")
        n += 1

# ---- program khusus per organisasi -------------------------------------------------------------------------------
PROG = [("SIM-KR-PMI", "Psikososial & RFL Anak Pengungsi Krakatau", 150000000, 64000000, "Shelter Rajabasa"),
        ("SIM-KR-TNI", "Karya Bakti TNI: Buka Akses Jalan Rajabasa", 400000000, 210000000, "Jalur Rajabasa km 12"),
        ("SIM-KR-SAR", "Perahu & Peralatan SAR Nelayan Siaga Krakatau", 250000000, 85000000, "Pesisir Rajabasa"),
        (BNPB, "Hunian Sementara (Huntara) Warga Rajabasa", 2500000000, 900000000, "Kec. Rajabasa")]
for i, (org, nm, tgt, rcv, lok) in enumerate(PROG):
    if org not in RUN:
        continue
    buat("RN Donor Program", "SIM-KR-DP-%d" % i, disaster_event=EV, program_name="[SIMULASI] " + nm, program_type="special_program",
         owner_type="organization", owner_id=org, status="active", public_visibility="summary_public", target_location=lok,
         budget_target=tgt, budget_received=rcv, location=lok, priority="high", created_by_user=AKUN.get((org, 0)))
    for j, (judul, pct, spent) in enumerate([("Survei & perencanaan", 20, tgt * 0.08), ("Pelaksanaan tahap 1", 45, tgt * 0.2)]):
        buat("RN Donor Program Update", "SIM-KR-DPU-%d-%d" % (i, j), program="SIM-KR-DP-%d" % i, update_title="[SIMULASI] " + judul,
             progress_percent=pct, amount_spent=spent, observed_at=t(70 - j * 30), public_visibility="summary_public")
    for j, amt in enumerate([25000000, 10000000, 5000000]):
        buat("RN Cash Donation", "SIM-KR-CD-%d-%d" % (i, j), donor_program="SIM-KR-DP-%d" % i, amount=amt,
             status="received" if j < 2 else "pending", donor_name="Donatur simulasi %d" % (j + 1), is_anonymous=1 if j == 1 else 0,
             message="contoh data simulasi", confirmed_at=t(50 - j * 10) if j < 2 else None)

frappe.db.commit()
print("SEED selesai; gagal:", len(CATAT))
for c in CATAT[:40]:
    print("SEED GAGAL", c)
