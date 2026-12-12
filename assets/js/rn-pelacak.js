/* Pelacak gratis lewat aplikasi Traccar Client (owner 2026-12-12: "pelacak gratis install").
   Peramban berhenti mengirim GPS saat layar HP mati; Traccar Client tetap mengirim di latar belakang.
   window.RNPelacak.tombol(armadaId) -> HTML tombol; klik membuka jendela petunjuk + kode rahasia armada.
   Backend: api_armada.tracker_status / tracker_token (create|rotate|revoke) / osmand. */
(function () {
  "use strict";
  var API = "rescue_net.api_armada.";
  var PLAY = "https://play.google.com/store/apps/details?id=org.traccar.client";
  var IOS = "https://apps.apple.com/app/traccar-client/id843156974";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function call(fn, args, post) { return window.RN_FRAPPE.call(API + fn, args, post ? { method: "POST" } : undefined); }

  function css() {
    if (document.getElementById("rn-pelacak-css")) return;
    var s = document.createElement("style"); s.id = "rn-pelacak-css";
    s.textContent = ".rn-plk-bg{position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.6);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:16px}" +
      ".rn-plk{background:#fff;color:#0f172a;max-width:560px;width:100%;border-radius:12px;padding:18px;box-shadow:0 10px 40px rgba(0,0,0,.3);font-size:15px;line-height:1.5}" +
      ".rn-plk h3{margin:0 0 6px;font-size:18px}.rn-plk ol{padding-left:20px;margin:8px 0}.rn-plk li{margin:6px 0}" +
      ".rn-plk-isi{display:block;margin:4px 0}.rn-plk-isi code{display:block;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:6px;padding:6px 8px;word-break:break-all;font-size:13px;margin-bottom:4px}" +
      ".rn-plk .rn-plk-isi button{width:auto!important;min-height:34px;padding:4px 14px}.rn-plk-aksi button{width:auto!important}" +
      ".rn-plk-st{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;margin:8px 0}.rn-plk-ok{color:#15803d;font-weight:600}.rn-plk-warn{color:#b45309}" +
      ".rn-plk-aksi{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.rn-plk button{min-height:40px}";
    document.head.appendChild(s);
  }
  function salin(btn, teks) {
    var ok = function () { var t = btn.textContent; btn.textContent = "✓ Tersalin"; setTimeout(function () { btn.textContent = t; }, 1500); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(teks).then(ok, function () { prompt("Salin:", teks); });
    else prompt("Salin:", teks);
  }

  function buka(id, judul) {
    css();
    var bg = document.createElement("div"); bg.className = "rn-plk-bg";
    bg.innerHTML = '<div class="rn-plk" role="dialog" aria-label="Pasang pelacak gratis"><p>Memuat…</p></div>';
    document.body.appendChild(bg); document.body.style.overflow = "hidden";
    var box = bg.firstChild, token = null, st = null;
    function tutup() { bg.remove(); document.body.style.overflow = ""; }
    bg.addEventListener("click", function (e) { if (e.target === bg) tutup(); });

    function gambar(pesan) {
      var aktif = st && st.active;
      var kode = token ? '<div class="rn-plk-isi"><code data-v="kode">' + esc(token) + '</code><button class="btn mini" data-salin="kode">Salin</button></div>' +
          '<small class="rn-plk-warn">Kode ini hanya tampil sekarang. Simpan atau langsung isi di aplikasi.</small>'
        : aktif ? '<p class="rn-muted">Kode sudah dibuat ' + esc(st.created_at) + ' dan sudah tersimpan di HP armada. Kode lama tidak bisa dilihat lagi; buat kode baru bila HP diganti.</p>'
        : '<p class="rn-muted">Belum ada kode. Klik "Buat kode pelacak".</p>';
      var status = !st ? "" : '<div class="rn-plk-st">' + (aktif ? '<span class="rn-plk-ok">● Pelacak aktif</span>' : "○ Pelacak belum aktif") +
        (st.last_at ? "<br>Posisi terakhir dari aplikasi: <b>" + esc(st.last_at) + "</b>" : aktif ? "<br>Belum ada posisi masuk dari aplikasi." : "") + "</div>";
      box.innerHTML = '<h3>📱 Pasang pelacak gratis</h3><div class="rn-muted">' + esc(judul || id) + "</div>" + status +
        "<p>Aplikasi <b>Traccar Client</b> (gratis) mengirim posisi armada terus-menerus walau layar HP mati. Pasang di HP yang selalu ikut di kendaraan.</p>" +
        "<ol><li>Pasang aplikasi: <a href='" + PLAY + "' target='_blank' rel='noopener'>Android (Play Store)</a> · <a href='" + IOS + "' target='_blank' rel='noopener'>iPhone (App Store)</a></li>" +
        "<li>Buka aplikasi. Isi <b>Device identifier</b> dengan kode armada:" + kode + "</li>" +
        "<li>Isi <b>Server URL</b>:<div class='rn-plk-isi'><code data-v='url'>" + esc(st ? st.server_url : "") + "</code><button class='btn mini' data-salin='url'>Salin</button></div></li>" +
        "<li>Atur <b>Location accuracy</b> = High dan <b>Frequency</b> = 60 (detik).</li>" +
        "<li>Nyalakan <b>Service status</b>. Izinkan lokasi <b>Selalu / Allow all the time</b>, dan matikan penghemat baterai untuk aplikasi ini.</li></ol>" +
        "<p class='rn-muted'>Posisi tampil di Cari Armada dan Peta Control Centre (Armada bergerak). Matikan pelacak bila HP tidak lagi di armada.</p>" +
        (pesan ? "<p class='rn-plk-warn'>" + esc(pesan) + "</p>" : "") +
        '<div class="rn-plk-aksi">' + (aktif ? '<button class="btn" data-aksi="rotate">Buat kode baru (HP diganti)</button><button class="btn" data-aksi="revoke">Matikan pelacak</button>'
          : '<button class="btn primary" data-aksi="create">Buat kode pelacak</button>') +
        '<button class="btn" data-aksi="tutup">Tutup</button></div>';
    }
    box.addEventListener("click", function (e) {
      var s = e.target.closest("[data-salin]"); if (s) { salin(s, box.querySelector("[data-v='" + s.dataset.salin + "']").textContent); return; }
      var a = e.target.closest("[data-aksi]"); if (!a) return;
      var aksi = a.dataset.aksi;
      if (aksi === "tutup") return tutup();
      if (aksi === "rotate" && !confirm("Kode lama berhenti berlaku. HP yang memakai kode lama harus diisi kode baru. Lanjut?")) return;
      if (aksi === "revoke" && !confirm("Matikan pelacak armada ini? Aplikasi di HP tidak bisa mengirim posisi lagi.")) return;
      a.disabled = true;
      call("tracker_token", { transport_space: id, action: aksi }, true).then(function (r) {
        token = r.token || null; return muat();
      }).catch(function (err) { a.disabled = false; gambar("Gagal: " + ((err && err.message) || err)); });
    });
    function muat() {
      return call("tracker_status", { transport_space: id }).then(function (r) { st = r; gambar(); })
        .catch(function (err) { box.innerHTML = "<p>Gagal memuat: " + esc((err && err.message) || err) + '</p><button class="btn" data-aksi="tutup">Tutup</button>'; });
    }
    muat();
  }

  window.RNPelacak = {
    buka: buka,
    tombol: function (id, judul) {
      return '<button class="btn mini" type="button" data-pelacak="' + esc(id) + '" data-pelacak-judul="' + esc(judul || "") + '">📱 Pasang pelacak gratis (aplikasi Traccar Client)</button>';
    }
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-pelacak]");
    if (b) { e.preventDefault(); buka(b.dataset.pelacak, b.dataset.pelacakJudul); }
  });
})();
