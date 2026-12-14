/* Posko & Aktivitas Publik — struktur menu DMS bagian B + C (owner 14 Des 2026).
 * ?posko=ID: menu per posko C1-C7 (api_dms.org_posko_menu). Tab "Aktivitas Publik Lain": C8 (api_dms.org_public_activities).
 * Tab "Posko Instansi": posko milik instansi per kelompok layanan, saklar Publik/Tertutup (api_privacy.update_posko,
 * izin + alur persetujuan pusat di server), dan menu per posko (C) yang membuka halaman RN yang sudah ada.
 * Tab "Upaya Publik": posko lain yang terlihat di RN pada bencana terpilih (komunitas, relawan, instansi lain). */
(function () {
  "use strict";
  const data = window.RNEdisiData;
  const status = document.querySelector("[data-pp-status]");
  const panels = {};
  document.querySelectorAll("[data-pp-panel]").forEach((p) => { panels[p.dataset.ppPanel] = p; });

  const KELOMPOK = [
    ["info", "Posko Informasi & Pengaduan"], ["shelter", "Pengungsian / Shelter"], ["dapur", "Dapur Umum"],
    ["kesehatan", "Layanan Kesehatan"], ["bantuan", "Titik Penerimaan & Penyaluran Bantuan"], ["air", "Air Bersih & Sanitasi"],
    ["pencarian", "Pencarian Orang Hilang"], ["akses", "Layanan Dasar & Akses"], ["lain", "Lainnya"]
  ];
  const STATUS = { active: "aktif", inactive: "tidak aktif", closed: "ditutup", full: "penuh", standby: "siaga", planned: "direncanakan",
    urgent: "mendesak", critical: "kritis", warning: "waspada", safe: "aman", operational: "beroperasi" };

  function kelompok(p) {
    const t = String(p.posko_type || "").toLowerCase();
    const f = p.functions || [];
    if (t === "shelter" || f.includes("shelter")) return "shelter";
    if (t === "kitchen" || f.includes("kitchen")) return "dapur";
    if (/medic|medis|kesehatan|health|clinic/.test(t)) return "kesehatan";
    if (/logistic|collection|warehouse|gudang/.test(t) || f.includes("logistics")) return "bantuan";
    if (/wash|water|air|sanit/.test(t)) return "air";
    if (/^sar$|search/.test(t)) return "pencarian";
    if (/transport|access|akses|field_assessment/.test(t)) return "akses";
    if (/org_admin|command|komando|posko_operator|volunteer|info/.test(t)) return "info";
    return "lain";
  }
  function halamanPublik(p, k, event) {
    const page = { shelter: "shelter-detail.html", dapur: "dapur-umum.html", kesehatan: "posko-medis-detail.html" }[k] || "posko-detail.html";
    return page + "?posko=" + encodeURIComponent(p.posko || p.posko_id || p.id) + (event ? "&event=" + encodeURIComponent(event) : "");
  }
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const link = (href, text) => { const a = el("a", null, text); a.href = href; return a; };
  const tgl = (v) => { const d = new Date(String(v).replace(" ", "T")); return isNaN(d) ? "" : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }); };

  function grouped(list, keyOf) {
    const by = new Map(KELOMPOK.map(([k]) => [k, []]));
    for (const p of list) by.get(keyOf(p)).push(p);
    return KELOMPOK.filter(([k]) => by.get(k).length).map(([k, judul]) => [k, judul, by.get(k)]);
  }

  // ---- Tab 1: posko instansi ----
  async function renderKami() {
    const panel = panels.kami;
    let r;
    try {
      r = await data.orgPublicPoskos();
    } catch (error) {
      panel.replaceChildren(el("p", null, /Login|403|anggota|tertutup/i.test(String(error))
        ? "Halaman ini untuk anggota organisasi tertutup. Masuk dengan akun instansi."
        : "Daftar posko belum dapat dimuat. Coba muat ulang halaman."));
      return;
    }
    const nPublik = r.poskos.filter((p) => p.publik).length;
    const head = el("div", "dms-module-panel");
    head.append(el("h2", null, r.org_title || "Posko instansi"),
      el("p", null, r.poskos.length + " posko milik instansi · " + nPublik + " dibuka ke publik · " + (r.poskos.length - nPublik) + " tertutup."));
    if (!r.allow_public_choice) {
      const note = el("p", "dms-mi-ket", "Pengaturan instansi belum mengizinkan posko dibuka ke publik. ");
      if (r.org_manager) note.append(link("koordinasi-organisasi.html", "Ubah di Pengaturan Instansi"));
      else note.append("Hubungi pemilik/wakil instansi.");
      head.append(note);
    }
    head.append(el("p", "dms-mi-ket", "Yang tampil ke publik hanya data umum: nama, lokasi, jam, kontak resmi, kapasitas, dan kebutuhan. Data korban dan personel tidak pernah tampil."));
    panel.replaceChildren(head);
    if (!r.poskos.length) { panel.append(el("p", null, "Instansi belum punya posko. Tambah posko dari menu Posko & Satgas.")); return; }
    for (const [k, judul, items] of grouped(r.poskos, kelompok)) {
      const sec = el("section", "dms-module-panel dms-pp-kel");
      sec.dataset.kelompok = k;
      sec.append(el("h3", null, judul + " (" + items.length + ")"));
      for (const p of items) sec.append(rowKami(p, k, r));
      panel.append(sec);
    }
  }

  function rowKami(p, k, r) {
    const row = el("div", "dms-pp-row");
    row.dataset.posko = p.posko;
    const info = el("div");
    info.append(el("strong", null, p.title));
    const terima = [p.accept_volunteers && "relawan", p.accept_goods && "barang", p.accept_donations && "donasi", p.accept_partners && "mitra"].filter(Boolean);
    const baris = [p.event_title, STATUS[p.status] || p.status, p.verified ? "terverifikasi" : "", p.updated ? "diperbarui " + tgl(p.updated) : ""].filter(Boolean).join(" · ");
    info.append(el("small", null, baris));
    if (p.publik) {
      info.append(el("small", null, "Ke publik: " + (terima.length ? "menerima " + terima.join(", ") : "belum menerima bantuan/relawan")
        + (p.public_service_access ? " · layanan untuk warga dibuka" : "") + (p.public_participation ? " · ajakan relawan aktif" : "")));
    }
    const chip = el("span", "dms-pp-status", p.publik ? "PUBLIK" : "TERTUTUP");
    chip.dataset.publik = p.publik ? "1" : "0";
    const aksi = el("div", "dms-pp-aksi");
    const ev = p.disaster_event;
    // Menu C per posko (C1-C7) di halaman ini; halaman RN publik tetap ditautkan.
    aksi.append(link("posko-publik.html?posko=" + encodeURIComponent(p.posko), "Menu posko"),
      link(halamanPublik(p, k, ev), "Info layanan"),
      link("kebutuhan-publik.html" + (ev ? "?event=" + encodeURIComponent(ev) : ""), "Kebutuhan & bantuan"),
      link("evidence.html?posko=" + encodeURIComponent(p.posko) + (ev ? "&event=" + encodeURIComponent(ev) : ""), "Bukti lapangan"),
      link("laporan-masyarakat.html" + (ev ? "?event=" + encodeURIComponent(ev) : ""), "Laporan masyarakat"));
    if (p.can_manage && (p.publik || r.allow_public_choice)) {
      const b = el("button", null, p.publik ? "Tutup dari publik" : "Buka ke publik");
      b.type = "button";
      b.addEventListener("click", () => toggle(p, b));
      aksi.append(b);
    }
    row.append(info, chip, aksi);
    return row;
  }

  async function toggle(p, button) {
    const buka = !p.publik;
    const tanya = buka
      ? "Buka \"" + p.title + "\" ke publik? Nama, lokasi, kontak resmi, kapasitas, dan kebutuhan akan tampil di rescue-net.online."
      : "Tutup \"" + p.title + "\" dari publik? Posko tidak lagi tampil rinci untuk masyarakat.";
    if (!window.confirm(tanya)) return;
    button.disabled = true;
    try {
      const res = await data.setPoskoPublic(p, buka);
      status.textContent = res && res.public_detail
        ? "\"" + p.title + "\" sekarang " + (res.public_allowed ? "dibuka ke publik." : "tertutup dari publik.")
        : "Permintaan dikirim ke pusat instansi dan menunggu persetujuan.";
      await renderKami();
    } catch (error) {
      status.textContent = "Belum tersimpan: " + (error.message || error);
      button.disabled = false;
    }
  }

  // ---- Tab 2: upaya publik di lokasi bencana ----
  let publikLoaded = false;
  async function renderPublik() {
    if (publikLoaded) return;
    publikLoaded = true;
    const panel = panels.publik;
    panel.replaceChildren(el("p", null, "Memuat upaya publik dari Rescue-Net…"));
    let r, mine = new Set(), myOrg = "";
    try {
      const [efforts, own] = await Promise.all([data.publicEfforts(), data.orgPublicPoskos().catch(() => null)]);
      r = efforts;
      if (own) { myOrg = own.organization; mine = new Set(own.poskos.map((p) => p.posko)); }
    } catch (_) {
      publikLoaded = false;
      panel.replaceChildren(el("p", null, "Upaya publik belum dapat dimuat. Coba muat ulang halaman."));
      return;
    }
    if (!r.event) { panel.replaceChildren(el("p", null, "Belum ada bencana aktif untuk dipantau.")); return; }
    const ev = r.event.event_id;
    const lain = r.points.filter((pt) => !mine.has(pt.posko_id || pt.id) && pt.organization !== myOrg);
    const head = el("div", "dms-module-panel");
    head.append(el("h2", null, r.event.name),
      el("p", null, lain.length + " posko organisasi lain/komunitas terlihat di Rescue-Net · " + lain.filter((p) => p.public_participation).length + " membuka ajakan relawan."));
    const pintas = el("div", "dms-pp-aksi");
    const q = "?event=" + encodeURIComponent(ev);
    pintas.append(link("kebutuhan-publik.html" + q, "Kebutuhan publik"), link("laporan-masyarakat.html" + q, "Laporan masyarakat"),
      link("search-found.html" + q, "Pencarian orang"), link("management-relawan.html" + q, "Relawan"), link("war-room.html" + q, "Pusdalops (peta)"));
    head.append(pintas);
    panel.replaceChildren(head);
    for (const [k, judul, items] of grouped(lain, (pt) => kelompok({ posko_type: pt.posko_type, functions: pt.functions }))) {
      const sec = el("section", "dms-module-panel dms-pp-kel");
      sec.dataset.kelompok = k;
      sec.append(el("h3", null, judul + " (" + items.length + ")"));
      for (const pt of items) {
        const row = el("div", "dms-pp-row");
        const info = el("div");
        info.append(el("strong", null, pt.name || pt.posko_id),
          el("small", null, [pt.address, STATUS[pt.status] || pt.status, pt.public_participation ? "menerima relawan" : ""].filter(Boolean).join(" · ")));
        const aksi = el("div", "dms-pp-aksi");
        aksi.append(link(halamanPublik(pt, k, ev), "Lihat posko"));
        if (pt.google_maps_url) { const a = link(pt.google_maps_url, "Rute"); a.target = "_blank"; a.rel = "noopener"; aksi.append(a); }
        row.append(info, el("span"), aksi);
        sec.append(row);
      }
      panel.append(sec);
    }
    if (!lain.length) panel.append(el("p", null, "Belum ada posko organisasi lain yang terlihat untuk bencana ini."));
  }

  // ---- Tab 3 (C8): aktivitas publik non-posko milik instansi ----
  let aktivitasLoaded = false;
  async function renderAktivitas() {
    if (aktivitasLoaded) return;
    aktivitasLoaded = true;
    const panel = panels.aktivitas;
    panel.replaceChildren(el("p", null, "Memuat aktivitas publik instansi…"));
    let r;
    try { r = await data.orgPublicActivities(); } catch (error) {
      aktivitasLoaded = false;
      panel.replaceChildren(el("p", null, /Login|403|anggota|tertutup/i.test(String(error))
        ? "Halaman ini untuk anggota organisasi tertutup. Masuk dengan akun instansi."
        : "Aktivitas publik belum dapat dimuat. Coba muat ulang halaman."));
      return;
    }
    const head = el("div", "dms-module-panel");
    head.append(el("h2", null, "Aktivitas publik di luar posko"),
      el("p", null, "Kegiatan instansi yang langsung melayani masyarakat: putaran distribusi bantuan, program khusus/donasi, dan kiriman dapur umum ke lokasi warga (7 hari terakhir)."));
    panel.replaceChildren(head);
    const daftar = (judul, items, baris, kosong, aksi) => {
      const sec = el("section", "dms-module-panel dms-pp-kel");
      sec.append(el("h3", null, judul + " (" + items.length + ")"));
      if (!items.length) sec.append(el("p", "dms-mi-ket", kosong));
      for (const it of items) {
        const row = el("div", "dms-pp-row");
        const info = el("div");
        const [t, ket] = baris(it);
        info.append(el("strong", null, t), el("small", null, ket));
        row.append(info, el("span"));
        if (aksi) { const a = el("div", "dms-pp-aksi"); a.append(aksi(it)); row.append(a); }
        sec.append(row);
      }
      if (aksi === undefined && judul.startsWith("Putaran")) sec.append(link("management-distribusi.html", "Kelola distribusi di Rescue-Net"));
      panel.append(sec);
    };
    daftar("Putaran distribusi bantuan", r.distribusi, (d) => [d.title || "Putaran distribusi",
      [d.posko_title, d.status === "open" ? "dibuka" : "ditutup", d.opens_at && "mulai " + tgl(d.opens_at), d.items].filter(Boolean).join(" · ")],
      "Belum ada putaran distribusi dari posko instansi.");
    daftar("Program khusus & donasi", r.program, (g) => [g.title, [g.type, STATUS[g.status] || g.status, g.location,
      g.visibility === "summary_public" ? "ringkasan tampil ke publik" : "internal"].filter(Boolean).join(" · ")],
      "Belum ada program khusus aktif atas nama instansi.", (g) => link("donor-program.html?id=" + encodeURIComponent(g.program), "Lihat program"));
    daftar("Dapur umum keliling / kiriman makanan", r.dapur_keliling, (d) => [d.meal || "Kiriman makanan",
      [d.posko_title, d.portions + " porsi", "ke " + d.to, tgl(d.at)].filter(Boolean).join(" · ")],
      "Belum ada kiriman dapur umum ke lokasi warga 7 hari terakhir.");
    if ((r.belum_ada_data || []).length) {
      panel.append(el("p", "dms-mi-ket", "Belum ada pencatatan khusus di Rescue-Net untuk: " + r.belum_ada_data.join(", ")
        + ". Sementara dicatat lewat menu instansi atau Program Khusus."));
    }
  }

  // ---- Menu per posko (C1-C7) ----
  const LAPORAN = { new: "baru", open: "baru", submitted: "baru", verified: "terverifikasi", in_progress: "ditangani",
    assigned: "ditugaskan", resolved: "selesai", closed: "selesai", rejected: "ditolak", converted: "jadi kebutuhan" };
  const URGENSI = { critical: "kritis", urgent: "mendesak", high: "tinggi", medium: "sedang", normal: "biasa", low: "rendah" };
  const kotak = (kode, judul) => {
    const sec = el("section", "dms-module-panel dms-pp-kel");
    sec.dataset.menu = kode;
    sec.append(el("h3", null, judul));
    return sec;
  };
  const baris = (label, value) => { const p = el("p"); p.append(el("strong", null, label + ": "), String(value)); return p; };

  async function renderPosko(id) {
    document.querySelector(".dms-pp-tabs").hidden = true;
    for (const p of Object.values(panels)) p.hidden = true;
    const panel = panels.posko;
    panel.hidden = false;
    let m;
    try { m = await data.orgPoskoMenu(id); } catch (error) {
      panel.replaceChildren(el("p", null, /Login|403|anggota|tertutup|bukan milik/i.test(String(error))
        ? "Menu posko hanya untuk anggota organisasi pemilik posko. Masuk dengan akun instansi."
        : "Menu posko belum dapat dimuat. Coba muat ulang halaman."));
      status.textContent = "";
      return;
    }
    const i = m.info, ev = m.disaster_event, q = ev ? "?event=" + encodeURIComponent(ev) : "";
    const k = kelompok({ posko_type: i.posko_type, functions: i.functions });
    const head = el("div", "dms-module-panel");
    const chip = el("span", "dms-pp-status", m.publik ? "PUBLIK" : "TERTUTUP");
    chip.dataset.publik = m.publik ? "1" : "0";
    const h = el("h2", null, i.title + " ");
    h.append(chip);
    head.append(h, el("p", null, [KELOMPOK.find(([x]) => x === k)[1], m.pengumuman.event?.title, STATUS[i.status] || i.status,
      i.verified ? "terverifikasi" : ""].filter(Boolean).join(" · ")));
    if (!m.publik) head.append(el("p", "dms-mi-ket", "Posko ini TERTUTUP: menu di bawah hanya terlihat anggota instansi. Buka ke publik dari halaman Posko & Aktivitas Publik."));
    const lompat = el("div", "dms-pp-aksi");
    [["c1", "Info"], ["c2", "Kebutuhan"], ["c3", "Layanan"], ["c4", "Relawan"], ["c5", "Pengumuman"], ["c6", "Laporan"], ["c7", "Bukti"]]
      .forEach(([c, t]) => lompat.append(link("#menu-" + c, t)));
    head.append(lompat);
    panel.replaceChildren(head);

    // C1 Info layanan
    const c1 = kotak("c1", "Info Layanan");
    c1.id = "menu-c1";
    const jam = [i.active_from && "mulai " + tgl(i.active_from), i.active_until && "sampai " + tgl(i.active_until)].filter(Boolean).join(" ");
    c1.append(baris("Lokasi", [i.address, i.wilayah].filter(Boolean).join(" — ") || "belum diisi"),
      baris("Masa layanan", jam || "belum diisi"),
      baris("Penanggung jawab", [i.officer_name, i.officer_role].filter(Boolean).join(", ") || "belum diisi"),
      baris("Kontak resmi posko", i.contact || "belum diisi"));
    if (i.emergency_contact) c1.append(baris("Kontak darurat", i.emergency_contact));
    if (i.capacity || i.occupancy) c1.append(baris("Kapasitas / terisi", i.occupancy + " dari " + (i.capacity || "?") + " orang" + (i.families ? " (" + i.families + " KK)" : "")));
    if (i.functions.includes("kitchen") || k === "dapur") c1.append(baris("Porsi dapur hari ini", i.portions_today));
    if (i.beneficiaries) c1.append(baris("Penerima manfaat", i.beneficiaries + " jiwa"));
    if (i.facilities) c1.append(baris("Fasilitas", i.facilities));
    const a1 = el("div", "dms-pp-aksi");
    a1.append(link(halamanPublik({ posko: m.posko }, k, ev), "Halaman posko di Rescue-Net"));
    if (i.latitude && i.longitude) {
      const r = link("https://www.google.com/maps/dir/?api=1&destination=" + i.latitude + "," + i.longitude, "Rute");
      r.target = "_blank"; r.rel = "noopener"; a1.append(r);
    }
    c1.append(a1);

    // C2 Kebutuhan & bantuan
    const kb = m.kebutuhan;
    const c2 = kotak("c2", "Kebutuhan & Bantuan");
    c2.id = "menu-c2";
    c2.append(el("p", null, kb.open_count + " kebutuhan terbuka · " + kb.urgent_count + " mendesak/kritis · "
      + (kb.accept_goods ? "menerima barang" : "belum menerima barang") + " · " + (kb.accept_donations ? "menerima donasi" : "belum menerima donasi")));
    if (kb.items.length) {
      const ul = el("ul");
      for (const n of kb.items) ul.append(el("li", null, n.item + (n.quantity ? " — " + n.quantity + " " + n.unit : "")
        + (n.urgency ? " (" + (URGENSI[n.urgency] || n.urgency) + ")" : "") + (n.needed_before ? " sebelum " + tgl(n.needed_before) : "")));
      c2.append(ul);
    }
    const form = el("form", "dms-pp-catatan");
    const f1 = el("textarea"); f1.name = "not_needed"; f1.rows = 2; f1.maxLength = 500; f1.value = kb.not_needed;
    const f2 = el("textarea"); f2.name = "packaging"; f2.rows = 2; f2.maxLength = 500; f2.value = kb.not_accepted_packaging;
    const l1 = el("label", null, "Barang yang TIDAK dibutuhkan"); l1.append(f1);
    const l2 = el("label", null, "Kemasan yang TIDAK diterima"); l2.append(f2);
    form.append(l1, l2);
    if (kb.can_edit_notes) {
      const simpan = el("button", null, "Simpan catatan publik"); simpan.type = "submit";
      form.append(simpan, el("small", null, "Tampil di papan Kebutuhan Publik bila posko dibuka ke publik. Tanpa nomor HP/email/tautan."));
      form.addEventListener("submit", async (e) => {
        e.preventDefault(); simpan.disabled = true;
        try { await data.setPublicNotes(m.posko, f1.value, f2.value); status.textContent = "Catatan publik tersimpan."; }
        catch (error) { status.textContent = "Belum tersimpan: " + (error.message || error); }
        simpan.disabled = false;
      });
    } else {
      f1.readOnly = f2.readOnly = true;
      form.append(el("small", null, "Hanya pengelola posko/instansi yang dapat mengubah catatan ini."));
    }
    c2.append(form);
    const a2 = el("div", "dms-pp-aksi");
    a2.append(link("kebutuhan-publik.html" + q, "Papan Kebutuhan Publik"), link("posko-detail.html?posko=" + encodeURIComponent(m.posko) + (ev ? "&event=" + encodeURIComponent(ev) : ""), "Kelola kebutuhan posko"));
    c2.append(a2);

    // C3 Layanan warga + C4 Ajakan relawan (saklar lewat api_privacy.update_posko)
    const saklar = (sec, label, aktif, key) => {
      sec.append(baris(label, aktif ? "DIBUKA" : "belum dibuka"));
      if (!m.can_manage) return;
      const b = el("button", null, aktif ? "Tutup" : "Buka"); b.type = "button";
      b.addEventListener("click", async () => {
        if (!window.confirm((aktif ? "Tutup " : "Buka ") + label.toLowerCase() + " untuk posko ini?")) return;
        b.disabled = true;
        try {
          const res = await data.setPoskoFlags(m, { [key]: aktif ? 0 : 1 });
          status.textContent = res && res.public_detail !== undefined ? "Tersimpan." : "Permintaan dikirim ke pusat instansi dan menunggu persetujuan.";
          await renderPosko(id);
        } catch (error) { status.textContent = "Belum tersimpan: " + (error.message || error); b.disabled = false; }
      });
      const a = el("div", "dms-pp-aksi"); a.append(b); sec.append(a);
    };
    const c3 = kotak("c3", "Layanan untuk Warga");
    c3.id = "menu-c3";
    const fungsi = { shelter: "pengungsian", kitchen: "dapur umum", logistics: "logistik/bantuan" };
    c3.append(el("p", null, "Layanan posko: " + ([...i.functions.map((f) => fungsi[f] || f), KELOMPOK.find(([x]) => x === k)[1]]
      .filter((v, n, all) => all.indexOf(v) === n).join(", "))));
    saklar(c3, "Layanan langsung untuk warga", m.layanan.public_service_access, "public_service_access");

    const c4 = kotak("c4", "Ajakan Relawan");
    c4.id = "menu-c4";
    saklar(c4, "Ajakan relawan publik", m.relawan.public_participation, "public_participation");
    c4.append(baris("Menerima relawan", m.relawan.accept_volunteers ? "ya" : "tidak"),
      baris("Menerima mitra", m.relawan.accept_partners ? "ya" : "tidak"));
    if (m.relawan.event_needs.length) {
      c4.append(el("p", null, "Kebutuhan relawan pemulihan di bencana ini:"));
      const ul = el("ul");
      for (const v of m.relawan.event_needs) ul.append(el("li", null, [v.role_needed, v.people_needed && v.people_needed + " orang",
        v.location, v.date_from && tgl(v.date_from) + (v.date_to ? "–" + tgl(v.date_to) : ""), v.requirements].filter(Boolean).join(" · ")));
      c4.append(ul);
    } else c4.append(el("p", "dms-mi-ket", "Belum ada kuota/keahlian relawan yang dicatat untuk bencana ini."));
    const a4 = el("div", "dms-pp-aksi"); a4.append(link("management-relawan.html" + q, "Manajemen relawan")); c4.append(a4);

    // C5 Pengumuman resmi
    const c5 = kotak("c5", "Pengumuman Resmi");
    c5.id = "menu-c5";
    const e = m.pengumuman.event;
    if (e) c5.append(baris("Status bencana", [e.title, STATUS[e.status] || e.status, e.severity && "tingkat " + (URGENSI[e.severity] || e.severity),
      e.started_at && "sejak " + tgl(e.started_at), e.drill ? "LATIHAN" : ""].filter(Boolean).join(" · ")));
    else c5.append(el("p", "dms-mi-ket", "Posko belum terhubung ke kejadian bencana."));
    if (m.pengumuman.warnings.length) {
      for (const w of m.pengumuman.warnings) c5.append(baris("Peringatan dini BMKG", [w.title, w.km != null && w.km + " km dari posko",
        w.potential, "berlaku sampai " + tgl(w.expires_at)].filter(Boolean).join(" · ")));
    } else c5.append(el("p", "dms-mi-ket", "Tidak ada peringatan dini aktif di sekitar posko."));
    const a5 = el("div", "dms-pp-aksi"); a5.append(link("war-room.html" + q, "Pusdalops (peta & peringatan)")); c5.append(a5);

    // C6 Laporan masyarakat
    const c6 = kotak("c6", "Laporan & Pertanyaan Masyarakat (" + m.laporan.total + ")");
    c6.id = "menu-c6";
    if (!m.laporan.items.length) c6.append(el("p", "dms-mi-ket", "Belum ada laporan masyarakat yang diarahkan ke posko ini."));
    for (const r of m.laporan.items) {
      const row = el("div", "dms-pp-row");
      const info = el("div");
      info.append(el("strong", null, r.title || "Laporan"),
        el("small", null, [LAPORAN[r.status] || r.status, URGENSI[r.priority] || r.priority, r.location, r.affected && r.affected + " jiwa", tgl(r.created)].filter(Boolean).join(" · ")),
        el("small", null, r.reply ? "Tanggapan terakhir: " + r.reply.body : "Belum ada tanggapan."));
      row.append(info, el("span"));
      c6.append(row);
    }
    const a6 = el("div", "dms-pp-aksi"); a6.append(link("laporan-masyarakat.html" + q, "Buka antrean Laporan Masyarakat")); c6.append(a6);

    // C7 Bukti lapangan
    const c7 = kotak("c7", "Bukti Lapangan");
    c7.id = "menu-c7";
    c7.append(el("p", null, m.bukti.total + " bukti · " + m.bukti.public_total + " tampil ke publik. Jangan unggah wajah korban/anak ke bukti publik."));
    const JENIS = { photo: "foto", document: "dokumen", receipt: "tanda terima", handover: "serah terima", transport: "pengiriman", verification: "verifikasi", other: "lainnya" };
    if (m.bukti.items.length) {
      const ul = el("ul");
      for (const b of m.bukti.items) ul.append(el("li", null, [JENIS[b.type] || b.type, b.caption, tgl(b.at), b.public ? "publik" : "terbatas"].filter(Boolean).join(" · ")));
      c7.append(ul);
    }
    const a7 = el("div", "dms-pp-aksi"); a7.append(link("evidence.html?posko=" + encodeURIComponent(m.posko) + (ev ? "&event=" + encodeURIComponent(ev) : ""), "Kelola bukti lapangan")); c7.append(a7);

    panel.append(c1, c2, c3, c4, c5, c6, c7);
    status.textContent = "";
  }

  document.querySelectorAll("[data-tab]").forEach((tab) => tab.addEventListener("click", () => {
    document.querySelectorAll("[data-tab]").forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
    for (const [k, p] of Object.entries(panels)) p.hidden = k !== tab.dataset.tab;
    if (tab.dataset.tab === "publik") renderPublik();
    if (tab.dataset.tab === "aktivitas") renderAktivitas();
  }));
  const params = new URLSearchParams(location.search);
  if (params.get("posko")) {
    renderPosko(params.get("posko"));
  } else {
    const t = params.get("tab");
    if (t === "publik" || t === "aktivitas") document.querySelector('[data-tab="' + t + '"]').click();
    renderKami().then(() => { if (status.textContent === "Memuat…") status.textContent = ""; });
  }
})();
