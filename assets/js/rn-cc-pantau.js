/* Control Centre — tombol "Pantau" di Peta Situasi (owner 2026-12-12: "ya tambahkan armada bergerak").
 * Lapisan yang bisa dinyalakan/dimatikan:
 *   - Posko (titik posko yang sudah digambar rn-control-centre-final.js)
 *   - Armada bergerak: posisi GPS armada (aplikasi pelacak / peramban HP) dari rescue_net.api_armada.armada_finder,
 *     diperbarui tiap 60 detik; klik armada -> "Lihat jejak" (armada_trail, 3 hari terakhir).
 * Peta dibuat ulang oleh rn-control-centre-final.js (variabel global `mapInstance`), jadi kontrol dipasang ulang
 * setiap kali peta berganti. Pilihan disimpan di localStorage. */
(function () {
  "use strict";
  var KEY = "rn-cc-pantau";
  var BASI_MENIT = 30;                // posisi lebih tua dari ini ditandai "belum diperbarui"
  var COLOR = { tersedia: "#2f9a5c", penuh: "#e08a1e", dipakai: "#d23c3c", lewat: "#a89a91", selesai: "#7d8a99" };
  var peta = null, ctl = null, lapArmada = null, jejak = null, timer = null, jumlah = null;
  var pilih = (function () {
    try { return Object.assign({ posko: true, armada: true }, JSON.parse(localStorage.getItem(KEY) || "{}")); }
    catch (e) { return { posko: true, armada: true }; }
  })();

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function simpan() { try { localStorage.setItem(KEY, JSON.stringify(pilih)); } catch (e) { /* mode privat */ } }
  function eventId() {
    var v = new URLSearchParams(location.search).get("event") || "";
    return v.replace(/^disaster_events:/, "") || null;
  }
  function petaKini() { try { return typeof mapInstance !== "undefined" ? mapInstance : null; } catch (e) { return null; } }
  function poskoLayers() {
    var out = [];
    if (!peta) return out;
    peta.eachLayer(function (l) {
      var h = l && l.options && l.options.icon && l.options.icon.options && l.options.icon.options.html;
      if (h && String(h).indexOf("cc-posko-marker") >= 0) out.push(l);
    });
    return out;
  }
  var poskoSimpanan = [];
  function terapkanPosko() {
    if (!peta) return;
    if (pilih.posko) {
      poskoSimpanan.forEach(function (l) { if (!peta.hasLayer(l)) l.addTo(peta); });
      poskoSimpanan = [];
    } else {
      poskoSimpanan = poskoSimpanan.concat(poskoLayers());
      poskoSimpanan.forEach(function (l) { peta.removeLayer(l); });
    }
  }

  function menitLalu(t) {
    if (!t) return null;
    var d = new Date(String(t).replace(" ", "T"));
    // waktu server = WIB; peramban di zona lain bisa memberi selisih negatif -> anggap baru
    return isNaN(d) ? null : Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  }
  function ikonArmada(a, basi) {
    var w = COLOR[a.status] || "#c4442f";
    var html = '<span class="rn-cc-armada' + (basi ? " basi" : "") + '" style="background:' + w + '" title="' +
      esc(a.title) + '">' + (a.type === "udara" ? "✈" : a.type === "laut" ? "⛴" : "🚚") + "</span>";
    return L.divIcon({ className: "", html: html, iconSize: [26, 26], iconAnchor: [13, 13] });
  }

  async function muatArmada() {
    if (!peta || !pilih.armada || !window.RN_FRAPPE) return;
    try {
      var r = await window.RN_FRAPPE.call("rescue_net.api_armada.armada_finder", { disaster_event: eventId() });
      if (!lapArmada || !peta) return;
      lapArmada.clearLayers();
      var hidup = (r.rows || []).filter(function (a) { return a.pos_live && a.pos; });
      hidup.forEach(function (a) {
        var m = menitLalu(a.pos_at), basi = m != null && m > BASI_MENIT;
        L.marker(a.pos, { icon: ikonArmada(a, basi), zIndexOffset: 2000, title: a.title })
          .bindPopup("<b>" + esc(a.title) + "</b><br>" + esc(a.type_label) + " · " + esc(a.status_label) +
            "<br>" + esc(a.route) + "<br>📍 GPS " + esc(a.pos_at) + (m != null ? " (" + m + " menit lalu)" : "") +
            (basi ? '<br><b style="color:#b45309">Posisi belum diperbarui &gt; ' + BASI_MENIT + " menit</b>" : "") +
            '<br><a href="#" data-cc-jejak="' + esc(a.name) + '">Lihat jejak</a> · <a href="' + esc(a.href) +
            '">Buka posko</a>')
          .addTo(lapArmada);
      });
      var orang = [];
      if (r.logged_in) {   // owner 12 Des: petugas/relawan dalam perjalanan — hanya pengelola posko yang menerima baris
        try {
          orang = ((await window.RN_FRAPPE.call("rescue_net.api_person_tracker.board", { disaster_event: eventId() })).rows || [])
            .filter(function (o) { return o.last_pos; });
        } catch (e2) { orang = []; }
        orang.forEach(function (o) {
          var m = menitLalu(o.last_at), basi = m != null && m > BASI_MENIT;
          L.marker(o.last_pos, { zIndexOffset: 2100, title: o.person, icon: L.divIcon({ className: "",
            html: '<span class="rn-cc-armada' + (basi ? " basi" : "") + '" style="background:#7c3aed">🧍</span>',
            iconSize: [26, 26], iconAnchor: [13, 13] }) })
            .bindPopup("<b>" + esc(o.person) + "</b><br>" + esc(o.role_label) + (o.purpose ? " · " + esc(o.purpose) : "") +
              "<br>Posko: " + esc(o.posko_title || o.posko) + "<br>📍 " + esc(o.last_at) + (m != null ? " (" + m + " menit lalu)" : "") +
              '<br><small>Hanya terlihat oleh pengelola posko.</small><br><a href="#" data-cc-jejak-orang="' + esc(o.name) + '">Lihat jejak</a>')
            .addTo(lapArmada);
        });
      }
      if (jumlah) jumlah.textContent = "(" + hidup.length + (orang.length ? " + " + orang.length + " orang" : "") + ")";
    } catch (e) {
      if (jumlah) jumlah.textContent = "(gagal dimuat)";
    }
  }

  async function tampilJejak(id, orang) {
    try {
      var r = orang ? await window.RN_FRAPPE.call("rescue_net.api_person_tracker.trail", { tracker: id })
        : await window.RN_FRAPPE.call("rescue_net.api_armada.armada_trail", { transport_space: id });
      if (jejak) { peta.removeLayer(jejak); jejak = null; }
      var pts = (r.points || []).map(function (p) { return [p[0], p[1]]; });
      if (!pts.length) { alert("Belum ada jejak GPS untuk armada ini."); return; }
      jejak = L.layerGroup([L.polyline(pts, { color: "#c4442f", weight: 4, opacity: 0.8 })].concat(
        (r.points || []).map(function (p, i) {
          return L.circleMarker([p[0], p[1]], { radius: i === pts.length - 1 ? 6 : 3, color: "#c4442f", fillOpacity: 1 })
            .bindTooltip(esc(p[2]));
        }))).addTo(peta);
      peta.fitBounds(pts, { padding: [30, 30], maxZoom: 14 });
    } catch (e) { alert((e && e.message) || e); }
  }

  function pasang(m) {
    peta = m; poskoSimpanan = []; jejak = null;
    lapArmada = L.layerGroup();
    if (pilih.armada) lapArmada.addTo(peta);
    var Kontrol = L.Control.extend({
      options: { position: "topright" },
      onAdd: function () {
        var d = L.DomUtil.create("div", "rn-cc-pantau leaflet-bar");
        d.innerHTML = '<b>Pantau</b>' +
          '<label><input type="checkbox" data-p="posko"' + (pilih.posko ? " checked" : "") + "> Posko</label>" +
          '<label><input type="checkbox" data-p="armada"' + (pilih.armada ? " checked" : "") +
          '> Armada & petugas bergerak <span data-jml></span></label>' +
          '<small>GPS dari aplikasi pelacak / HP armada</small>';
        L.DomEvent.disableClickPropagation(d);
        L.DomEvent.disableScrollPropagation(d);
        jumlah = d.querySelector("[data-jml]");
        d.addEventListener("change", function (e) {
          var k = e.target && e.target.dataset.p;
          if (!k) return;
          pilih[k] = e.target.checked; simpan();
          if (k === "posko") terapkanPosko();
          if (k === "armada") {
            if (pilih.armada) { lapArmada.addTo(peta); muatArmada(); }
            else { peta.removeLayer(lapArmada); if (jejak) { peta.removeLayer(jejak); jejak = null; } if (jumlah) jumlah.textContent = ""; }
          }
        });
        return d;
      }
    });
    ctl = new Kontrol().addTo(peta);
    peta.getContainer().addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("[data-cc-jejak]");
      if (a) { e.preventDefault(); tampilJejak(a.getAttribute("data-cc-jejak")); }
      var o = e.target.closest && e.target.closest("[data-cc-jejak-orang]");
      if (o) { e.preventDefault(); tampilJejak(o.getAttribute("data-cc-jejak-orang"), true); }
    });
    terapkanPosko();
    muatArmada();
  }

  function periksa() {
    var m = petaKini();
    if (m && m !== peta && typeof L !== "undefined") {
      try { pasang(m); } catch (e) { console.warn("Pantau peta gagal", e); }
    } else if (m && m === peta && !pilih.posko && poskoLayers().length) {
      terapkanPosko();   // titik posko digambar ulang setelah data diperbarui
    }
  }
  setInterval(periksa, 1500);
  timer = setInterval(function () { if (!document.hidden) muatArmada(); }, 60000);
})();
