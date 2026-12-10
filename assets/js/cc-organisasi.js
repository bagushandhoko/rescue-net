/* Control Centre Organisasi (owner 2026-12-01): pengurus organisasi memantau semua aktivitas organisasinya.
   Data: rescue_net.api_org_cc.my_orgs + dashboard. Diperbarui otomatis tiap 30 detik saat tab aktif. */
(function () {
  "use strict";
  var BASE = location.origin + "/rescue-net-frappe/api/method/rescue_net.api_org_cc.";
  var Q = new URLSearchParams(location.search);
  var ORG = Q.get("org") || "", EVENT = Q.get("event") || "", SUB = Q.get("sub") === "1", timer = null, sibuk = false;
  var $ = function (id) { return document.getElementById(id); };
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var LBL = { critical: "kritis", urgent: "urgent", active: "aktif", normal: "normal", self_reported: "lapor mandiri", verified: "terverifikasi",
    community_verified: "diverifikasi komunitas", official_verified: "terverifikasi resmi", planned: "direncanakan", assigned_pickup: "menunggu dijemput",
    dispatched: "diberangkatkan", in_transit: "dalam perjalanan", available: "siaga", reserved: "dipesan", arrived: "tiba", stock_transferred: "stok dipindah", open: "terbuka",
    needs_review: "perlu dicek", accepted: "diterima", checked_in: "hadir", in_progress: "bertugas", completed: "selesai", cancelled: "batal",
    submitted: "baru masuk", pending_verification: "menunggu verifikasi", rejected: "ditolak", approved: "disetujui", pending: "menunggu",
    owner: "pemilik", deputy: "wakil", staff: "staf", member: "anggota" };
  function L(k) { return LBL[k] || k; }
  function n(v) { return Number(v || 0).toLocaleString("id-ID"); }
  function umur(j) { if (j == null) return "-"; if (j < 1) return "< 1 jam"; if (j < 48) return Math.round(j) + " jam"; return Math.round(j / 24) + " hari"; }

  async function get(fn, params) {
    var u = BASE + fn + (params ? "?" + new URLSearchParams(params).toString() : "");
    var r = await fetch(u, { credentials: "include", headers: { Accept: "application/json" } });
    var t = await r.text(), j = {};
    try { j = JSON.parse(t); } catch (e) { j = {}; }
    if (!r.ok) {
      var m = "";
      try { m = JSON.parse(JSON.parse(j._server_messages || "[]")[0] || "{}").message; } catch (e) { }
      var err = new Error(m || ("HTTP " + r.status)); err.status = r.status; throw err;
    }
    return j.message;
  }

  function notice(html) { var el = $("ccoNotice"); el.innerHTML = html; el.hidden = false; $("ccoBody").hidden = true; $("ccoUpdated").textContent = "—"; }

  async function mulai() {
    var d;
    try { d = await get("my_orgs"); }
    catch (e) {
      if (e.status === 403 || e.status === 401) {
        notice('<h3>Masuk dulu</h3><p>Control Centre Organisasi khusus pengurus organisasi (pemilik, wakil, staf, koordinator). <a class="btn" href="auth.html?next=' + encodeURIComponent("cc-organisasi.html") + '">Masuk</a></p>');
      } else notice("<p>Gagal memuat: " + E(e.message) + "</p>");
      return;
    }
    var orgs = d.orgs || [];
    if (!orgs.length) {
      try {
        var mine = await get("action_plan_my_tasks");
        if ((mine.plans || []).length) {
          $("ccoNotice").hidden = true; $("ccoBody").hidden = false;
          $("ccoTitle").textContent = "Action Plan Saya"; document.title = "Rescue-Net | Action Plan Saya";
          Array.prototype.forEach.call($("ccoBody").children, function (el) {
            var actionPanel = el.id === "cc-action-plan";
            el.hidden = !actionPanel; el.style.display = actionPanel ? "" : "none";
          });
          ["ccoOrg", "ccoEvent", "ccoSub", "ccoPlanJump", "ccoTugasJump"].forEach(function (id) {
            if ($(id)) { $(id).hidden = true; $(id).style.display = "none"; }
          });
          var create = document.querySelector("#cc-action-plan .cco-plan-create"); if (create) create.hidden = true;
          window.RN_CCO_PIC_TASKS = mine;
          window.dispatchEvent(new CustomEvent("cco:pic-tasks", { detail: mine }));
          return;
        }
      } catch (e) {}
      notice('<h3>Belum ada organisasi yang Anda kelola</h3><p>Halaman ini untuk pengurus organisasi. Bila Anda ditunjuk sebagai PIC Action Plan, buka tautan tugas dari pemberitahuan ToDo. Untuk keanggotaan, gunakan <a href="koordinasi-organisasi.html">Koordinasi Organisasi</a>.</p>');
      return;
    }
    var sel = $("ccoOrg");
    sel.innerHTML = orgs.map(function (o) { return '<option value="' + E(o.id) + '">' + E(o.title) + " · " + E(o.peran) + "</option>"; }).join("");
    if (!ORG || !orgs.some(function (o) { return o.id === ORG; })) ORG = orgs[0].id;
    sel.value = ORG;
    sel.onchange = function () { ORG = sel.value; EVENT = ""; SUB = false; muat(true); };
    $("ccoSubBox").onchange = function () { SUB = $("ccoSubBox").checked; muat(true); };
    $("ccoEvent").onchange = function () { EVENT = $("ccoEvent").value; muat(true); };
    await muat(true);
    timer = setInterval(function () { if (!document.hidden) muat(false); }, 30000);
  }

  async function muat(penuh) {
    if (sibuk) return; sibuk = true;
    try {
      var p = { organization: ORG, include_children: SUB ? 1 : 0 }; if (EVENT) p.disaster_event = EVENT;
      var d = await get("dashboard", p);
      history.replaceState(null, "", "cc-organisasi.html?org=" + encodeURIComponent(ORG) + (EVENT ? "&event=" + encodeURIComponent(EVENT) : "") + (SUB ? "&sub=1" : ""));
      render(d, penuh);
    } catch (e) {
      notice("<p>" + E(e.message) + "</p>");
    } finally { sibuk = false; }
  }

  function orgTag(x, o) { return SUB && x && x !== o ? ' <small class="cco-org">' + E(x) + "</small>" : ""; }
  function link(href, html) { return href ? '<a href="' + E(href) + '">' + html + "</a>" : html; }

  function render(d, penuh) {
    $("ccoNotice").hidden = true; $("ccoBody").hidden = false;
    // owner 10 Des 2026: Action Plan dimuat walau bagian lain halaman gagal / skripnya datang terlambat
    window.RN_CCO_LAST = d;
    try { window.dispatchEvent(new CustomEvent("cco:dashboard", { detail: d })); } catch (e) {}
    var o = d.organisasi;
    $("ccoTitle").textContent = "Control Centre — " + o.title;
    document.title = "Rescue-Net | CC " + o.title;
    if (penuh) {
      $("ccoEvent").innerHTML = '<option value="">Semua bencana</option>' + (d.events || []).map(function (e) {
        return '<option value="' + E(e.id) + '">' + E(e.title) + "</option>"; }).join("");
      $("ccoEvent").value = d.disaster_event || "";
    }
    var anak = o.anak || [];
    $("ccoSub").hidden = !anak.length;
    $("ccoSubBox").checked = SUB;
    $("ccoSubLbl").textContent = "Termasuk " + anak.length + " organisasi di bawahnya";
    $("ccoScope").innerHTML = SUB
      ? "Menampilkan <b>" + E(o.title) + "</b> + organisasi di bawahnya: " + anak.map(function (a) { return E(a.title); }).join(", ") + ". Tiap baris diberi nama organisasinya."
      : "Menampilkan data <b>" + E(o.title) + "</b> saja." + (anak.length ? " Centang \"Termasuk organisasi di bawahnya\" untuk melihat juga " + anak.map(function (a) { return E(a.title); }).join(", ") + "." : "");
    $("ccoProgNew").href = "program-khusus.html?org=" + encodeURIComponent(o.id) + "&event=" + encodeURIComponent(EVENT || ((d.events || [])[0] || {}).id || "") + "#buat-program";
    $("ccoUpdated").textContent = "● Live · " + String(d.diperbarui).slice(11, 16);
    var r = d.ringkasan || {};
    var kpi = [
      ["Posko", r.posko, r.posko_kritis ? r.posko_kritis + " kritis/urgent" : "semua normal", r.posko_kritis ? "merah" : "", "#cc-posko"],
      ["Anggota", r.anggota_disetujui, r.anggota_menunggu ? r.anggota_menunggu + " menunggu persetujuan" : "tidak ada yang menunggu", r.anggota_menunggu ? "kuning" : "", "#cc-anggota"],
      ["Relawan aktif", r.relawan_aktif, n(r.penugasan_relawan) + " penugasan", "", "management-relawan.html"],
      ["Pengungsi", r.pengungsi, "di shelter organisasi", "", "#cc-posko"],
      ["Dapur umum (porsi)", r.porsi, "total dimasak", "", "#cc-posko"],
      ["Helikopter", r.helikopter, n(r.armada_jalan) + " armada sedang jalan", "", "#cc-armada"],
      ["Alat berat", r.alat_berat, "unit milik organisasi", "", "#cc-armada"],
      ["Pasien", r.pasien, "dilayani posko medis", "", "#cc-posko"],
      ["Kebutuhan terbuka", r.kebutuhan_terbuka, "permintaan logistik", r.kebutuhan_terbuka ? "kuning" : "", "#cc-kebutuhan"],
      ["Kiriman berjalan", r.kiriman_berjalan, n(r.kiriman_diterima) + " diterima · " + n(r.kiriman_keluar) + " keluar", "", "#cc-kiriman"],
      ["Program khusus", r.program, "Rp " + n(r.program_dana) + " terkumpul", "", "#cc-program"],
      ["Laporan warga", r.laporan_warga, r.laporan_menunggu ? r.laporan_menunggu + " belum diverifikasi" : "terverifikasi", r.laporan_menunggu ? "kuning" : "", "laporan-masyarakat.html"],
      ["Orang hilang / ditemukan", n(r.dicari) + " / " + n(r.ditemukan), "laporan SAR", "", "search-found.html" + (EVENT ? "?event=" + encodeURIComponent(EVENT) : "")]
    ];
    $("ccoKpi").innerHTML = kpi.map(function (k) { return '<a class="cco-kpi ' + (k[3] || "") + '" href="' + E(k[4]) + '"><small>' + E(k[0]) + "</small><b>" + (typeof k[1] === "string" ? E(k[1]) : n(k[1])) + "</b><small>" + E(k[2]) + "</small></a>"; }).join("");

    peta(d);
    var am = d.armada || [], al = d.alat || [];
    var IK = { udara: "🚁", laut: "🚢", darat: "🚚", lainnya: "🚜" };
    $("ccoArmada").innerHTML = "<tr><th>Armada</th><th>Rute</th><th>Status</th><th>Update</th></tr>" + (am.map(function (x) {
      return '<tr class="cco-klik" data-href="' + E(x.href) + '"><td>' + (IK[x.moda] || "🚚") + " " + link(x.href, E(x.title)) + (x.alat_berat ? ' <span class="cco-chip">angkut alat berat</span>' : "") + '<br><small class="small">' + E(x.posko || "") + (x.kapasitas_kg ? " · " + n(x.kapasitas_kg) + " kg" : "") + "</small></td><td>" + E(x.dari || "-") + " → " + E(x.ke || "-") + '</td><td><span class="cco-chip">' + E(L(x.status)) + "</span></td><td>" + umur(x.update_jam) + " lalu</td></tr>"; }).join("") || '<tr><td colspan="4">Belum ada armada tercatat.</td></tr>');
    $("ccoAlat").innerHTML = "<tr><th>Alat / sumber daya</th><th>Jumlah</th><th>Lokasi kerja</th><th>Status</th></tr>" + (al.map(function (x) {
      return '<tr class="cco-klik" data-href="' + E(x.href) + '"><td>' + link(x.href, E(x.nama)) + '<br><small class="small">' + E(x.kategori || x.jenis || "") + "</small>" + orgTag(x.organisasi, o.title) + "</td><td>" + n(x.jumlah) + " " + E(x.satuan || "") + "</td><td>" + E(x.lokasi || "-") + '</td><td><span class="cco-chip">' + E({ limited: "sedang bekerja", unavailable: "terpakai penuh", available: "siaga", maintenance: "perawatan" }[x.status] || x.status || "-") + "</span></td></tr>"; }).join("") || '<tr><td colspan="4">Belum ada alat tercatat.</td></tr>');

    renderPrioritas(d, o);

    var ps = d.posko || [];
    $("ccoPosko").innerHTML = "<tr><th>Posko</th><th>Status</th><th>Kebutuhan</th><th>Kiriman jalan</th><th>Update</th></tr>" + (ps.map(function (p) {
      return '<tr class="cco-klik" data-href="' + E(p.href) + '"><td><a href="' + E(p.href) + '">' + E(p.title) + '</a><br><small class="small">' + E(p.type_label || p.type) + (SUB && p.organisasi && p.organisasi !== o.title ? " · <b>" + E(p.organisasi) + "</b>" : "") + (p.kota ? " · " + E(p.kota) : "") + "</small></td>" +
        '<td><span class="cco-chip ' + E(p.status) + '">' + E(L(p.status)) + '</span><br><small class="small">' + E(L(p.verifikasi)) + "</small></td><td>" + n(p.kebutuhan) + "</td><td>" + n(p.kiriman_jalan) + "</td><td>" + umur(p.update_jam) + " lalu</td></tr>"; }).join("") || '<tr><td colspan="5">Belum ada posko.</td></tr>');

    var nd = d.kebutuhan || [];
    $("ccoNeeds").innerHTML = "<tr><th>Barang</th><th>Jumlah</th><th>Posko</th><th>Umur</th></tr>" + (nd.map(function (x) {
      return '<tr class="cco-klik" data-href="' + E(x.href) + '"><td>' + link(x.href, E(x.barang)) + (x.status === "needs_review" ? ' <span class="cco-chip">perlu dicek</span>' : "") + (x.status === "in_progress" ? ' <span class="cco-chip kuning">Diproses</span>' : "") + "</td><td>" + (x.status === "in_progress" ? "sisa <b>" + n(x.sisa) + "</b> dari " : "") + n(x.jumlah) + " " + E(x.satuan || "") + (x.diterima ? '<br><small class="small">sudah diterima ' + n(x.diterima) + "</small>" : "") + "</td><td>" + link(x.href, E(x.posko)) + orgTag(x.organisasi, o.title) + "</td><td>" + umur(x.umur_jam) + "</td></tr>"; }).join("") || '<tr><td colspan="4">Tidak ada kebutuhan terbuka.</td></tr>');

    var fl = d.kiriman || [];
    $("ccoFlows").innerHTML = "<tr><th>Barang</th><th>Dari → Ke</th><th>Status</th><th>Sejak</th></tr>" + (fl.map(function (x) {
      return '<tr class="cco-klik" data-href="' + E(x.href) + '"><td>' + link(x.href, E(x.barang || "(barang tanpa nama)")) + "<br><small class=\"small\">" + n(x.jumlah) + " " + E(x.satuan || "") + "</small></td><td>" + E(x.dari) + " → " + E(x.ke) + '</td><td><span class="cco-chip">' + E(L(x.status)) + "</span></td><td>" + umur(x.umur_jam) + "</td></tr>"; }).join("") || '<tr><td colspan="4">Tidak ada kiriman berjalan.</td></tr>');

    var m = d.anggota || {}, ps2 = m.per_peran || {};
    $("ccoMembers").innerHTML = '<p class="small"><a href="koordinasi-organisasi.html#koMemberSection">Kelola anggota →</a><br>Disetujui: <b>' + n((m.per_status || {}).approved) + "</b> · menunggu: <b>" + n((m.per_status || {}).pending) + "</b> · ditolak: " + n((m.per_status || {}).rejected) +
      "<br>Peran: " + Object.keys(ps2).map(function (k) { return E(L(k)) + " " + n(ps2[k]); }).join(" · ") + "</p>" +
      ((m.menunggu || []).length ? "<b>Menunggu persetujuan</b>" + m.menunggu.map(function (x) { return '<div class="small">• ' + link(x.href, E(x.nama)) + " (" + E(L(x.peran)) + ") · " + E(x.organisasi) + " · " + umur(x.jam) + ' lalu</div>'; }).join("") +
        '<p><a class="btn mini" href="koordinasi-organisasi.html">Proses di Koordinasi Organisasi →</a></p>' : "") +
      ((m.baru || []).length ? "<b>Anggota terbaru</b>" + m.baru.map(function (x) { return '<div class="small">• ' + link(x.href, E(x.nama)) + " (" + E(L(x.peran)) + ") · " + E(x.waktu) + "</div>"; }).join("") : "");

    var rel = d.relawan || {}, lap = d.laporan || {};
    $("ccoRel").innerHTML = '<p class="small"><a href="management-relawan.html"><b>Relawan →</b></a> ' + (Object.keys(rel).map(function (k) { return E(L(k)) + " " + n(rel[k]); }).join(" · ") || "belum ada penugasan") +
      '</p><p class="small"><a href="laporan-masyarakat.html"><b>Laporan warga →</b></a> ' + (Object.keys(lap).map(function (k) { return E(L(k)) + " " + n(lap[k]); }).join(" · ") || "belum ada") + "</p>";

    var pr = d.program || [];
    $("ccoProg").innerHTML = pr.length ? pr.map(function (x) {
      var pct = x.target ? Math.min(100, Math.round((x.terkumpul || 0) * 100 / x.target)) : 0;
      return '<a class="cco-prog" href="' + E(x.href) + '"><b>' + E(x.title) + '</b> <span class="cco-chip">' + E(L(x.status)) + "</span>" + (x.publik ? "" : ' <span class="cco-chip">belum publik</span>') + orgTag(x.organisasi, o.title) +
        '<div class="small">Terkumpul Rp ' + n(x.terkumpul) + " dari Rp " + n(x.target) + " (" + pct + "%) · " + n(x.donatur) + " donatur" + (x.donasi_menunggu ? " · <b>" + n(x.donasi_menunggu) + " donasi menunggu konfirmasi</b>" : "") + " · progres " + n(x.progres) + "%" + (x.update_terakhir ? "<br>Terakhir: " + E(x.update_terakhir) : "") + "</div></a>"; }).join("")
      : '<p class="small">Belum ada program khusus milik organisasi ini.</p>';

    var it = d.aktivitas || [], sum = d.aktivitas_per_jenis || {};
    $("ccoFeedSum").textContent = Object.keys(sum).slice(0, 4).map(function (k) { return k + " " + sum[k]; }).join(" · ");
    $("ccoFeed").innerHTML = it.length ? it.map(function (x) {
      return "<div><small>" + E(x.waktu) + " · " + E(x.label || x.jenis) + (x.bencana ? " · " + E(x.bencana) : "") + "</small><br>" + (x.href ? '<a href="' + E(x.href) + '">' + E(x.teks) + "</a>" : E(x.teks)) + "</div>"; }).join("")
      : '<p class="small">Belum ada aktivitas.</p>';
  }

  // ---- Prioritas Keputusan operasi organisasi (pola sama dengan Control Centre bencana) ----
  var PRI_ALL = false, PRI_TAG = { critical: ["crit", "Kritis"], high: ["high", "Tinggi"], medium: ["med", "Sedang"] };
  function renderPrioritas(d, o) {
    var all = d.prioritas || [], items = PRI_ALL ? all : all.slice(0, 5), more = $("ccoPriMore");
    more.hidden = all.length <= 5;
    more.innerHTML = PRI_ALL ? "Tampilkan 5 teratas &uarr;" : "Lihat semua prioritas (" + all.length + ") &rarr;";
    more.onclick = function () { PRI_ALL = !PRI_ALL; renderPrioritas(d, o); };
    $("ccoAksi").innerHTML = items.length ? items.map(function (x, i) {
      var t = PRI_TAG[x.priority] || PRI_TAG.medium, tag = x.url ? "a" : "div";
      return "<" + tag + ' class="cco-pri' + (x.url ? " link" : "") + '"' + (x.url ? ' href="' + E(x.url) + '" title="Buka detail"' : "") + "><span>" + (i + 1) + "</span><div><strong>" + E(x.title) + (x.url ? " →" : "") + "</strong>" +
        orgTag(x.organisasi, o.title) + "<p>" + E(x.reason || "") + '</p></div><em class="cco-tag ' + t[0] + '">' + t[1] + "</em></" + tag + ">"; }).join("")
      : '<p class="small">Tidak ada keputusan mendesak. Operasi organisasi berjalan normal. 👍</p>';
  }

  // ---- peta GIS: posko (warna status) + armada (posisi terakhir) ----
  var MAP = null, LAY = null, FIT = "";
  function peta(d) {
    var el = $("ccoMap"), LF = window.L; if (!el || !LF || !LF.map) return;  // L = label lokal, Leaflet = window.L
    if (!MAP) {
      MAP = LF.map(el, { scrollWheelZoom: false });
      LF.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(MAP);
      LAY = LF.layerGroup().addTo(MAP);
    }
    LAY.clearLayers();
    var pts = [], WR = { critical: "#b42318", urgent: "#d97706", active: "#15803d", normal: "#15803d" };
    (d.posko || []).forEach(function (p) {
      if (p.lat == null || p.lng == null) return;
      pts.push([p.lat, p.lng]);
      LF.circleMarker([p.lat, p.lng], { radius: 8, color: "#fff", weight: 2, fillColor: WR[p.status] || "#2563eb", fillOpacity: .95 })
        .bindPopup("<b>" + E(p.title) + "</b><br>" + E(p.type_label || p.type) + " · " + E(L(p.status)) + (p.alamat ? "<br>" + E(p.alamat) : "") +
          "<br>Kebutuhan " + n(p.kebutuhan) + " · kiriman jalan " + n(p.kiriman_jalan) + '<br><a href="' + E(p.href) + '">Buka detail →</a>').addTo(LAY);
    });
    var IK = { udara: "🚁", laut: "🚢", darat: "🚚" };
    (d.armada || []).forEach(function (a) {
      if (a.lat == null || a.lng == null) return;
      pts.push([a.lat, a.lng]);
      LF.marker([a.lat, a.lng], { icon: LF.divIcon({ className: "cco-pin", html: IK[a.moda] || "🚜", iconSize: [26, 26] }) })
        .bindPopup("<b>" + E(a.title) + "</b><br>" + E(a.dari || "") + " → " + E(a.ke || "") + "<br>" + E(L(a.status)) + '<br><a href="' + E(a.href) + '">Buka detail →</a>').addTo(LAY);
    });
    $("ccoMapInfo").textContent = (d.posko || []).filter(function (p) { return p.lat != null; }).length + " posko · " + (d.armada || []).filter(function (a) { return a.lat != null; }).length + " armada di peta";
    var key = ORG + "|" + SUB + "|" + EVENT;
    if (pts.length && FIT !== key) { FIT = key; MAP.fitBounds(pts, { padding: [24, 24], maxZoom: 12 }); }
    setTimeout(function () { MAP.invalidateSize(); }, 50);
  }

  // seluruh baris tabel bisa diklik ke detail
  document.addEventListener("click", function (e) {
    var tr = e.target.closest && e.target.closest("tr.cco-klik");
    if (tr && !e.target.closest("a") && tr.getAttribute("data-href")) location.href = tr.getAttribute("data-href");
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mulai); else mulai();
})();
