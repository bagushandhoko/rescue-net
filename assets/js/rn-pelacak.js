/* Pelacak gratis lewat aplikasi Traccar Client (owner 2026-12-12: "pelacak gratis install").
   Peramban berhenti mengirim GPS saat layar HP mati; Traccar Client tetap mengirim di latar belakang.
   window.RNPelacak.tombol(armadaId) -> HTML tombol; klik membuka jendela petunjuk + kode rahasia armada.
   Backend: api_armada.tracker_status / tracker_token (create|rotate|revoke) / osmand. */
(function () {
  "use strict";
  if (window.RNPelacak) return;   // may be loaded twice (page tag + rn-armada-settings.js)
  var API = "rescue_net.api_armada.";
  var PLAY = "https://play.google.com/store/apps/details?id=org.traccar.client";
  var IOS = "https://apps.apple.com/app/traccar-client/id843156974";
  var ANDROID = /Android/i.test(navigator.userAgent), IOS_DEV = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  /* Traccar Client >= 9.6.1 reads org.traccar.client://config?url=..&id=..&interval=.. (owner 12 Des: "terlalu rumit, bisa otomatis?") */
  function linkOtomatis(url, kode) {
    var q = "url=" + encodeURIComponent(url) + "&id=" + encodeURIComponent(kode) + "&interval=60&accuracy=high";
    if (ANDROID) return "intent://config?" + q + "#Intent;scheme=org.traccar.client;package=org.traccar.client;S.browser_fallback_url=" +
      encodeURIComponent(PLAY) + ";end";
    return "org.traccar.client://config?" + q;
  }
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
      ".rn-plk-aksi{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.rn-plk button{min-height:40px}" +
      // Form "Lacak perjalanan saya" (owner 13 Des: rapikan): label di atas kotak, kotak selebar kolom, 2 kolom di layar lebar
      ".rn-plk-form{display:grid;grid-template-columns:1fr;gap:12px 16px;margin-top:10px}" +
      "@media(min-width:700px){.rn-plk-form{grid-template-columns:1fr 1fr}}" +
      ".rn-plk-form label{display:flex;flex-direction:column;gap:4px;margin:0;font-size:14px;font-weight:600;color:#334155}" +
      ".rn-plk-form select,.rn-plk-form input{width:100%!important;box-sizing:border-box;min-height:42px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;font:400 15px/1.3 inherit;color:#0f172a}" +
      ".rn-plk-form .rn-plk-penuh{grid-column:1/-1;margin:0}" +
      ".rn-plk-form button[type=submit]{grid-column:1/-1;justify-self:start;width:auto;min-height:42px;padding:8px 18px;border-radius:8px;font-weight:700}" +
      ".rn-plk-judul{font-size:16px;margin:0 0 4px;display:block}.rn-plk-form .rn-plk-warn{font-size:14px}";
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
      var hp = ANDROID || IOS_DEV;
      var aktif = st && st.active;
      var kode = token ? '<div class="rn-plk-isi"><code data-v="kode">' + esc(token) + '</code><button class="btn mini" data-salin="kode">Salin</button></div>' +
          '<small class="rn-plk-warn">Kode ini hanya tampil sekarang. Simpan atau langsung isi di aplikasi.</small>'
        : aktif ? '<p class="rn-muted">Kode sudah dibuat ' + esc(st.created_at) + ' dan sudah tersimpan di HP armada. Kode lama tidak bisa dilihat lagi; buat kode baru bila HP diganti.</p>'
        : '<p class="rn-muted">Belum ada kode.</p>' + (hp ? '<button class="btn mini" data-aksi="create">Buat kode pelacak</button>' : "");
      var status = !st ? "" : '<div class="rn-plk-st">' + (aktif ? '<span class="rn-plk-ok">● Pelacak aktif</span>' : "○ Pelacak belum aktif") +
        (st.last_at ? "<br>Posisi terakhir dari aplikasi: <b>" + esc(st.last_at) + "</b>" : aktif ? "<br>Belum ada posisi masuk dari aplikasi." : "") + "</div>";
      var otomatis = '<div class="rn-plk-st" style="background:#ecfdf5;border-color:#a7f3d0">' +
        "<b>Cara cepat (2 langkah, di HP yang ikut di kendaraan):</b><ol style='margin:6px 0 4px'>" +
        "<li>Pasang aplikasi gratis <b>Traccar Client</b>: <a href='" + PLAY + "' target='_blank' rel='noopener'>Play Store</a> · <a href='" + IOS + "' target='_blank' rel='noopener'>App Store</a></li>" +
        "<li>Tekan tombol hijau di bawah. Aplikasi terbuka dan terisi sendiri; tinggal nyalakan <b>Service status</b> dan izinkan lokasi <b>Selalu</b>.</li></ol>" +
        (hp ? '<button class="btn" data-aksi="otomatis" style="background:#16a34a;color:#fff;border:0;font-weight:700;width:100%!important;min-height:48px">⚡ Pasang otomatis di HP ini</button>' +
              (aktif ? '<small class="rn-muted">Kode lama diganti kode baru secara otomatis.</small>' : "")
            : '<p class="rn-plk-warn" style="margin:4px 0">Buka halaman ini di HP yang akan dipasang pelacak (bukan laptop), lalu tekan tombol hijau.</p>') +
        "</div>";
      box.innerHTML = '<h3>📱 Pasang pelacak gratis</h3><div class="rn-muted">' + esc(judul || id) + "</div>" + status + otomatis +
        '<details style="margin-top:8px"><summary>Cara manual (bila tombol otomatis tidak berhasil)</summary>' +
        "<p>Aplikasi <b>Traccar Client</b> (gratis) mengirim posisi armada terus-menerus walau layar HP mati. Pasang di HP yang selalu ikut di kendaraan.</p>" +
        "<ol><li>Pasang aplikasi: <a href='" + PLAY + "' target='_blank' rel='noopener'>Android (Play Store)</a> · <a href='" + IOS + "' target='_blank' rel='noopener'>iPhone (App Store)</a></li>" +
        "<li>Buka aplikasi. Isi <b>Device identifier</b> dengan kode armada:" + kode + "</li>" +
        "<li>Isi <b>Server URL</b>:<div class='rn-plk-isi'><code data-v='url'>" + esc(st ? st.server_url : "") + "</code><button class='btn mini' data-salin='url'>Salin</button></div></li>" +
        "<li>Atur <b>Location accuracy</b> = High dan <b>Frequency</b> = 60 (detik).</li>" +
        "<li>Nyalakan <b>Service status</b>. Izinkan lokasi <b>Selalu / Allow all the time</b>, dan matikan penghemat baterai untuk aplikasi ini.</li></ol>" +
        "<p class='rn-muted'>Aplikasi versi lama (sebelum 9.6.1) tidak bisa diisi otomatis: perbarui dari Play Store, atau isi manual.</p></details>" +
        "<p class='rn-muted'>Posisi tampil di Cari Armada dan Peta Control Centre (Armada bergerak). Matikan pelacak bila HP tidak lagi di armada.</p>" +
        (pesan ? "<p class='rn-plk-warn'>" + esc(pesan) + "</p>" : "") +
        '<div class="rn-plk-aksi">' + (aktif ? (hp ? "" : '<button class="btn" data-aksi="rotate">Buat kode baru (HP diganti)</button>') +
            '<button class="btn" data-aksi="revoke">Matikan pelacak</button>'
          : hp ? "" : '<button class="btn primary" data-aksi="create">Buat kode pelacak</button>') +
        '<button class="btn" data-aksi="tutup">Tutup</button></div>';
    }
    box.addEventListener("click", function (e) {
      var s = e.target.closest("[data-salin]"); if (s) { salin(s, box.querySelector("[data-v='" + s.dataset.salin + "']").textContent); return; }
      var a = e.target.closest("[data-aksi]"); if (!a) return;
      var aksi = a.dataset.aksi;
      if (aksi === "tutup") return tutup();
      if (aksi === "otomatis") {
        a.disabled = true; a.textContent = "Menyiapkan…";
        call("tracker_token", { transport_space: id, action: st && st.active ? "rotate" : "create" }, true).then(function (r) {
          token = r.token; var url = r.server_url || (st && st.server_url);
          return muat().then(function () {
            gambar("Aplikasi Traccar dibuka. Bila tidak terbuka: perbarui Traccar Client dari Play Store, atau pakai cara manual (kode di bawah).");
            location.href = linkOtomatis(url, token);
          });
        }).catch(function (err) { a.disabled = false; gambar("Gagal: " + ((err && err.message) || err)); });
        return;
      }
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

  /* Pilih armada dulu (dipakai Control Centre): daftar [{name, title, posko_title}] */
  function pilih(daftar) {
    css();
    var bg = document.createElement("div"); bg.className = "rn-plk-bg";
    var isi = (daftar || []).map(function (a) {
      return '<li><a href="#" data-pilih="' + esc(a.name) + '" data-judul="' + esc(a.title) + '"><b>' + esc(a.title) + "</b></a>" +
        (a.posko_title ? '<br><small class="rn-muted">' + esc(a.posko_title) + "</small>" : "") + "</li>";
    }).join("");
    bg.innerHTML = '<div class="rn-plk" role="dialog"><h3>📱 Pasang pelacak gratis</h3>' +
      "<p>Pilih armada yang HP-nya akan dipasangi aplikasi <b>Traccar Client</b>. Hanya posko pengelola armada yang bisa membuat kodenya.</p>" +
      (isi ? '<ol>' + isi + "</ol>" : "<p>Belum ada armada di bencana ini.</p>") +
      '<div class="rn-plk-aksi"><button class="btn" data-aksi="tutup">Tutup</button></div></div>';
    document.body.appendChild(bg); document.body.style.overflow = "hidden";
    function tutup() { bg.remove(); document.body.style.overflow = ""; }
    bg.addEventListener("click", function (e) {
      if (e.target === bg || e.target.closest("[data-aksi=tutup]")) return tutup();
      var a = e.target.closest("[data-pilih]"); if (!a) return;
      e.preventDefault(); tutup(); buka(a.dataset.pilih, a.dataset.judul);
    });
  }

  /* Pelacak perjalanan ORANG (owner 12 Des): pengelola posko / petugas kawal logistik / relawan dalam perjalanan.
     Tidak publik: hanya pengelola posko yang melihat. Mati sendiri saat "Sudah sampai" atau maks 24 jam.
     host = elemen; opt = {posko, poskoTitle} (Pengaturan Posko) atau {} (halaman pelacak.html: pilih posko). */
  var PT = "rescue_net.api_person_tracker.";
  function orang(host, opt) {
    css(); opt = opt || {};
    var hp = ANDROID || IOS_DEV, pesan = "", kodeManual = null, info = null;
    function pt(fn, args, post) { return window.RN_FRAPPE.call(PT + fn, args || {}, post ? { method: "POST" } : undefined); }
    function lokasi(r) {
      return r.last_pos ? '<a href="https://www.openstreetmap.org/?mlat=' + r.last_pos[0] + "&mlon=" + r.last_pos[1] + "#map=15/" +
        r.last_pos[0] + "/" + r.last_pos[1] + '" target="_blank" rel="noopener">' + esc(r.last_at) + " (lihat peta)</a>" : "belum ada posisi masuk";
    }
    function render(mine, board, poskos) {
      var aktif = (mine || []).filter(function (r) { return r.status === "aktif"; })[0];
      var h = '<div class="rn-plk-st" style="background:#f0f9ff;border-color:#bae6fd">' +
        (opt.judul === false ? "" : "<b class='rn-plk-judul'>📍 Lacak perjalanan saya</b>") + "<div class='rn-muted' style='font-size:13px'>Untuk pengelola posko, petugas kawal logistik, atau relawan yang sedang menuju lokasi. " +
        "Posisi Anda <b>hanya terlihat oleh pengelola posko</b>, tidak untuk umum, dan pelacak <b>mati sendiri</b> saat Anda menekan Sudah sampai atau paling lama 24 jam.</div>";
      if (aktif) {
        h += '<p style="margin:8px 0"><span class="rn-plk-ok">● Sedang dilacak</span> · ' + esc(aktif.role_label) + (aktif.purpose ? " · " + esc(aktif.purpose) : "") +
          "<br>Posko: " + esc(aktif.posko_title || aktif.posko) + "<br>Posisi terakhir: " + lokasi(aktif) + "<br>Mati otomatis: " + esc(aktif.expires_at) + "</p>" +
          '<button class="btn primary" type="button" data-pt="stop" data-id="' + esc(aktif.name) + '">✅ Sudah sampai — matikan pelacak</button>' +
          (kodeManual ? '<details style="margin-top:6px"><summary>Cara manual</summary>Device identifier:<div class="rn-plk-isi"><code data-v="kode">' + esc(kodeManual) +
            '</code></div>Server URL:<div class="rn-plk-isi"><code data-v="url">' + esc(info) + "</code></div></details>" : "");
      } else {
        var pilihPosko = opt.posko ? "<input type='hidden' name='posko' value='" + esc(opt.posko) + "'>" :
          "<label>Posko tujuan / penugasan<select name='posko' required>" + ((poskos || []).length ? poskos.map(function (p) {
            return "<option value='" + esc(p.name) + "'>" + esc(p.title) + "</option>"; }).join("") : "<option value=''>— tidak ada posko penugasan —</option>") + "</select></label>";
        h += "<form data-pt-form class='rn-plk-form'>" + pilihPosko +
          "<label>Saya sebagai<select name='person_role'><option value='pengelola_posko'>Pengelola posko</option>" +
          "<option value='petugas_kawal'>Petugas kawal logistik</option><option value='relawan' selected>Relawan dalam perjalanan</option><option value='lainnya'>Lainnya</option></select></label>" +
          "<label>Tujuan perjalanan (boleh kosong)<input name='purpose' maxlength='140' placeholder='mis. Kawal truk beras ke Kalianda'></label>" +
          "<label>Mati otomatis setelah<select name='hours'><option value='4'>4 jam</option><option value='8'>8 jam</option><option value='12'>12 jam</option><option value='24' selected>24 jam</option></select></label>" +
          "<p class='rn-muted rn-plk-penuh' style='font-size:13px'>1) Pasang aplikasi gratis <b>Traccar Client</b> (<a href='" + PLAY + "' target='_blank' rel='noopener'>Play Store</a> · <a href='" + IOS + "' target='_blank' rel='noopener'>App Store</a>). 2) Tekan tombol hijau. Aplikasi terbuka dan terisi sendiri; nyalakan <b>Service status</b>.</p>" +
          (hp ? '<button class="btn" type="submit" style="background:#16a34a;color:#fff;border:0;font-weight:700;width:100%!important;min-height:48px">⚡ Mulai lacak saya (otomatis)</button>'
              : '<p class="rn-plk-warn rn-plk-penuh">Buka halaman ini di HP yang Anda bawa, lalu tekan tombol hijau.</p><button class="btn primary" type="submit">Buat kode (isi manual di aplikasi)</button>') +
          "</form>" + (kodeManual ? "" : "");
      }
      h += (pesan ? "<p class='rn-plk-warn'>" + esc(pesan) + "</p>" : "") + "</div>";
      if (board && board.length) {
        h += '<div class="rn-plk-st"><b>👥 Petugas & relawan yang sedang dilacak (hanya pengelola posko)</b><ul style="margin:6px 0;padding-left:18px">' +
          board.map(function (r) {
            return "<li><b>" + esc(r.person) + "</b> · " + esc(r.role_label) + (r.purpose ? " · " + esc(r.purpose) : "") +
              "<br><small>Posisi terakhir: " + lokasi(r) + " · mati " + esc(r.expires_at) + "</small> " +
              '<button class="btn mini" type="button" data-pt="stop" data-id="' + esc(r.name) + '">Matikan</button></li>';
          }).join("") + "</ul></div>";
      }
      host.innerHTML = h;
    }
    function muat() {
      var tasks = [pt("mine"), opt.posko ? pt("board", { posko: opt.posko }).catch(function () { return { rows: [] }; }) : Promise.resolve({ rows: [] }),
        opt.posko ? Promise.resolve({ poskos: [] }) : pt("my_poskos")];
      return Promise.all(tasks).then(function (r) { render(r[0].rows, r[1].rows, r[2].poskos); })
        .catch(function (e) { host.innerHTML = "<p class='rn-muted'>Pelacak perjalanan: " + esc((e && e.message) || e) + "</p>"; });
    }
    host.addEventListener("submit", function (e) {
      var f = e.target.closest("[data-pt-form]"); if (!f) return;
      e.preventDefault();
      var d = Object.fromEntries(new FormData(f).entries());
      if (!d.posko) { pesan = "Pilih posko dulu."; return muat(); }
      var b = f.querySelector("[type=submit]"); b.disabled = true; b.textContent = "Menyiapkan…";
      pt("start", d, true).then(function (r) {
        kodeManual = r.token; info = r.server_url;
        pesan = hp ? "Aplikasi Traccar dibuka. Nyalakan Service status. Bila tidak terbuka: perbarui Traccar Client (9.6.1+) atau isi manual (lihat Cara manual)."
          : "Kode dibuat. Isi di aplikasi Traccar: Device identifier dan Server URL (lihat Cara manual).";
        return muat().then(function () { if (hp) location.href = linkOtomatis(r.server_url, r.token); });
      }).catch(function (err) { pesan = "Gagal: " + ((err && err.message) || err); muat(); });
    });
    host.addEventListener("click", function (e) {
      var b = e.target.closest("[data-pt=stop]"); if (!b) return;
      if (!confirm("Matikan pelacak perjalanan ini?")) return;
      b.disabled = true;
      pt("stop", { tracker: b.dataset.id, reason: "sudah sampai" }, true).then(function () { pesan = "Pelacak dimatikan. Matikan juga Service status di aplikasi."; kodeManual = null; muat(); })
        .catch(function (err) { pesan = "Gagal: " + ((err && err.message) || err); muat(); });
    });
    host.innerHTML = "<p class='rn-muted'>Memuat pelacak perjalanan…</p>";
    muat();
  }

  window.RNPelacak = {
    buka: buka, pilih: pilih, orang: orang,
    tombol: function (id, judul) {
      return '<button class="btn mini" type="button" data-pelacak="' + esc(id) + '" data-pelacak-judul="' + esc(judul || "") + '">📱 Pasang pelacak gratis (aplikasi Traccar Client)</button>';
    }
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-pelacak]");
    if (b) { e.preventDefault(); buka(b.dataset.pelacak, b.dataset.pelacakJudul); }
  });
})();
