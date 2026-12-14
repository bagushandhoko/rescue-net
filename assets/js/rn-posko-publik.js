/* Posko & Aktivitas Publik — struktur menu DMS bagian B + C (owner 14 Des 2026).
 * Tab "Posko Instansi": posko milik instansi per kelompok layanan, saklar Publik/Tertutup (api_privacy.update_posko,
 * izin + alur persetujuan pusat di server), dan menu per posko (C) yang membuka halaman RN yang sudah ada.
 * Tab "Upaya Publik": posko lain yang terlihat di RN pada bencana terpilih (komunitas, relawan, instansi lain). */
(function () {
  "use strict";
  const data = window.RNEdisiData;
  const status = document.querySelector("[data-pp-status]");
  const panels = { kami: document.querySelector('[data-pp-panel="kami"]'), publik: document.querySelector('[data-pp-panel="publik"]') };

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
    // Menu C per posko: halaman RN yang sudah ada.
    aksi.append(link(halamanPublik(p, k, ev), "Info layanan"),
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

  document.querySelectorAll("[data-tab]").forEach((tab) => tab.addEventListener("click", () => {
    document.querySelectorAll("[data-tab]").forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
    for (const [k, p] of Object.entries(panels)) p.hidden = k !== tab.dataset.tab;
    if (tab.dataset.tab === "publik") renderPublik();
  }));
  if (new URLSearchParams(location.search).get("tab") === "publik") document.querySelector('[data-tab="publik"]').click();

  renderKami().then(() => { if (status.textContent === "Memuat…") status.textContent = ""; });
})();
