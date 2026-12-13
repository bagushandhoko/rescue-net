/* Peta Nasional — api_gis.national_situation */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) { return window.RNUI.esc(s); }
  function n(x) { return Number(x || 0).toLocaleString("id-ID"); }
  var SEV_COLOR = { critical: "#c0392b", urgent: "#d8862f", high: "#d8862f", normal: "#3b82c4", low: "#7aa7cf" };
  var SEV_LABEL = { critical: "kritis", urgent: "mendesak", high: "tinggi", normal: "normal", low: "rendah" };
  function sevLabel(s) { return SEV_LABEL[s] || s || "normal"; }
  function sevChip(s) {
    var c = SEV_COLOR[s] || "#8a7d74";
    return '<span class="chip" style="color:' + c + ';border-color:' + c + '">' + esc(sevLabel(s)) + "</span>";
  }

  var MAP = null, LAYER = null, DATA = null;

  function initMap() {
    if (MAP || !window.L) return;
    MAP = L.map("pnMap", { zoomControl: true }).setView([-2.2, 117.0], 4);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(MAP);
    LAYER = L.layerGroup().addTo(MAP);
    if (window.RNInaRisk) window.RNInaRisk.attach(MAP);
  }

  function drawPoints(filterProv) {
    if (!MAP || !DATA) return;
    LAYER.clearLayers();
    var pts = (DATA.points || []).filter(function (p) {
      return !filterProv || p.province === filterProv;
    });
    var bounds = [];
    pts.forEach(function (p) {
      var lat = Number(p.lat), lng = Number(p.lng);
      if (!isFinite(lat) || !isFinite(lng)) return;
      var col = SEV_COLOR[p.severity] || "#3b82c4";
      var badge = window.RNVerifBadge
        ? window.RNVerifBadge.html(p.verification_status, p.trusted_verifier_count) : esc(p.verification_status);
      L.circleMarker([lat, lng], {
        radius: 7, color: col, weight: 2, fillColor: col, fillOpacity: 0.55,
      }).bindPopup(
        "<b>" + esc(p.title) + "</b><br>" +
        esc(p.posko_type || "") + " · " + esc(p.city || p.province || "") + "<br>" +
        (p.event ? "Bencana: " + esc(p.event) + " (" + esc(sevLabel(p.severity)) + ")<br>" : "") +
        badge + '<br><a href="posko-detail.html?id=' + encodeURIComponent(p.posko) + '">Buka detail posko →</a>'
      ).addTo(LAYER);
      bounds.push([lat, lng]);
    });
    if (bounds.length) {
      try { MAP.fitBounds(bounds, { padding: [30, 30], maxZoom: 11 }); } catch (e) {}
    }
  }

  /* ---------- drill-down: setiap angka bisa diklik; jumlah daftar = angka KPI ---------- */
  var VS_LABEL = { official_verified: "Terverifikasi resmi", verified: "Terverifikasi resmi",
    community_verified: "Terverifikasi komunitas", self_reported: "Lapor mandiri",
    pending: "Menunggu verifikasi", needs_correction: "Perlu koreksi" };
  function rows(prov) {
    return ((DATA && DATA.posko_rows) || []).filter(function (r) { return !prov || r.province === prov; });
  }
  function poskoItem(r, extra, href) {
    return {
      title: r.title || r.posko,
      sub: [r.posko_type, r.city || r.province, r.event ? "Bencana: " + r.event : "",
            VS_LABEL[r.verification_status] || r.verification_status].filter(Boolean).join(" · "),
      num: extra, href: href || ("posko-detail.html?id=" + encodeURIComponent(r.posko)),
    };
  }
  function itemsHtml(items) {
    if (!items.length) return '<p class="rn-muted">Tidak ada data untuk ditampilkan.</p>';
    return '<div class="rn-ba-ditems">' + items.map(function (it) {
      var inner = "<span><b>" + esc(it.title) + "</b><small>" + esc(it.sub || "") + "</small></span>" +
        (it.num != null ? '<span class="pn-ditem-num">' + esc(it.num) + "</span>" : "") +
        '<span class="rn-ba-ditem-go">→</span>';
      if (it.prov != null)
        return '<button type="button" class="rn-ba-ditem" data-prov-drill="' + esc(it.prov) + '" style="width:100%;text-align:left;font:inherit;cursor:pointer">' + inner + "</button>";
      return '<a class="rn-ba-ditem" href="' + esc(it.href || "#") + '">' + inner + "</a>";
    }).join("") + "</div>";
  }
  function eventsOf(prov) {
    var seen = {}, out = [];
    rows(prov).forEach(function (r) {
      if (r.event_id && !seen[r.event_id]) { seen[r.event_id] = 1; out.push(r); }
    });
    return out.map(function (r) {
      var n = rows(prov).filter(function (x) { return x.event_id === r.event_id; }).length;
      return { title: r.event || r.event_id, sub: "Tingkat: " + sevLabel(r.severity) + " · " + n + " posko" + (prov ? " di " + prov : ""),
               href: "war-room.html?event=" + encodeURIComponent(r.event_id) };
    });
  }
  function build(kind, prov) {
    var where = prov ? " — " + prov : " — nasional";
    var t = (DATA && DATA.totals) || {}, list, title, sub;
    if (kind === "prov") {
      title = "Provinsi Terdampak";
      list = (DATA.provinces || []).filter(function (p) { return p.province !== "Belum Terdata"; }).map(function (p) {
        return { title: p.province, sub: p.posko_count + " posko · " + p.event_count + " bencana · " + n(p.open_needs) + " kebutuhan terbuka",
                 prov: p.province };
      });
      sub = list.length + " provinsi (sama dengan angka KPI). Klik provinsi untuk melihat poskonya.";
    } else if (kind === "posko") {
      title = "Posko" + where;
      list = rows(prov).map(function (r) { return poskoItem(r); });
      sub = list.length + " posko" + (prov ? "" : " (sama dengan angka KPI)") + ". Klik untuk membuka detail posko.";
    } else if (kind === "verif") {
      title = "Posko Terverifikasi" + where;
      var vr = rows(prov).filter(function (r) { return r.verified; });
      list = vr.map(function (r) { return poskoItem(r); });
      sub = list.length + " posko terverifikasi, " + vr.filter(function (r) { return r.official; }).length + " di antaranya resmi.";
    } else if (kind === "bencana") {
      title = "Bencana Aktif" + where;
      if (prov) list = eventsOf(prov);
      else list = (DATA.disasters || []).map(function (d) {
        var c = rows("").filter(function (r) { return r.event_id === d.id; }).length;
        return { title: d.title || d.id, sub: "Tingkat: " + (d.severity ? sevLabel(d.severity) : "-") + (d.location ? " · " + d.location : "") + " · " + c + " posko",
                 href: "war-room.html?event=" + encodeURIComponent(d.id) };
      });
      sub = list.length + " bencana. Klik untuk membuka Control Centre bencana itu.";
    } else if (kind === "kebutuhan") {
      title = "Kebutuhan Terbuka per Posko" + where;
      var kr = rows(prov).filter(function (r) { return r.open_needs > 0; })
        .sort(function (a, b) { return b.open_needs - a.open_needs; });
      var tot = kr.reduce(function (s, r) { return s + r.open_needs; }, 0);
      list = kr.map(function (r) { return poskoItem(r, n(r.open_needs) + " kebutuhan", "posko-logistik.html?id=" + encodeURIComponent(r.posko)); });
      sub = n(tot) + " kebutuhan terbuka di " + kr.length + " posko. Klik untuk membuka logistik posko.";
    } else if (kind === "jiwa") {
      title = "Jiwa Dilayani per Posko" + where;
      var jr = rows(prov).filter(function (r) { return r.people_served > 0; })
        .sort(function (a, b) { return b.people_served - a.people_served; });
      var tj = jr.reduce(function (s, r) { return s + r.people_served; }, 0);
      list = jr.map(function (r) { return poskoItem(r, n(r.people_served) + " jiwa"); });
      sub = n(tj) + " jiwa dilayani di " + jr.length + " posko (estimasi dari data posko).";
    }
    return { title: title, sub: sub, body: itemsHtml(list || []) };
  }
  function openDrill(kind, prov) {
    if (!DATA) return;
    var b = build(kind, prov || "");
    $("#pnDrillTitle").textContent = b.title;
    $("#pnDrillSub").textContent = b.sub;
    $("#pnDrillBody").innerHTML = b.body;
    $("#pnDrill").hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeDrill() { $("#pnDrill").hidden = true; document.body.style.overflow = ""; }
  function showProvince(prov) {
    var sel = $("#pnProvFilter");
    if (sel) { sel.value = prov; drawPoints(prov); }
    openDrill("posko", prov);
  }
  document.addEventListener("click", function (e) {
    var k = e.target.closest("[data-kpi]");
    if (k) { openDrill(k.getAttribute("data-kpi"), ""); return; }
    var c = e.target.closest("[data-cell]");
    if (c) { openDrill(c.getAttribute("data-cell"), c.getAttribute("data-prov")); return; }
    var pv = e.target.closest("[data-prov-drill]");
    if (pv) { showProvince(pv.getAttribute("data-prov-drill")); return; }
    if (e.target.closest("#pnDrill [data-close]")) closeDrill();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$("#pnDrill").hidden) closeDrill();
  });

  async function load() {
    var d;
    try {
      d = await window.RN_FRAPPE.call("rescue_net.api_gis.national_situation", { active_only: 1 });
    } catch (e) { $("#pnStatus").textContent = "Gagal memuat: " + (e && e.message || e); return; }
    DATA = d;
    var t = d.totals || {};
    $("#kpiProv").textContent = n(t.provinces_affected);
    $("#kpiPosko").textContent = n(t.posko_total);
    $("#kpiVerif").textContent = n(t.verified_total) + " (" + n(t.official_verified_total) + " resmi)";
    $("#kpiBencana").textContent = n(t.active_disasters);
    $("#kpiJiwa").textContent = n(t.people_served_total);
    $("#kpiKebutuhan").textContent = n(t.open_needs_total);
    $("#pnStatus").textContent = t.provinces_affected + " provinsi · " + t.posko_total + " posko · " +
      t.active_disasters + " bencana aktif · " + n(t.open_needs_total) + " kebutuhan terbuka.";

    var sel = $("#pnProvFilter");
    sel.innerHTML = '<option value="">Semua provinsi</option>' +
      (d.provinces || []).map(function (p) {
        return '<option value="' + esc(p.province) + '">' + esc(p.province) + " (" + p.posko_count + ")</option>";
      }).join("");
    sel.onchange = function () { drawPoints(sel.value); };

    $("#pnBody").innerHTML = (d.provinces || []).map(function (p) {
      function cell(kind, val) {
        return '<button type="button" class="pn-cell-btn" data-cell="' + kind + '" data-prov="' + esc(p.province) +
          '" title="Lihat daftar">' + val + "</button>";
      }
      return "<tr>" +
        '<td><button type="button" class="pn-cell-btn" data-prov-drill="' + esc(p.province) + '" title="Tampilkan di peta + daftar posko"><b>' +
          esc(p.province) + "</b></button><small class=\"rn-muted\">" + esc((p.events || []).join(", ")) + "</small></td>" +
        "<td>" + sevChip(p.severity) + "</td>" +
        "<td>" + cell("bencana", p.event_count) + "</td>" +
        "<td>" + cell("posko", p.posko_count) + "</td>" +
        "<td>" + cell("verif", p.verified) + " <small class=\"rn-muted\">(" + p.official_verified + " resmi)</small></td>" +
        "<td>" + cell("kebutuhan", n(p.open_needs)) + "</td>" +
        "<td>" + cell("jiwa", n(p.people_served)) + "</td>" +
        "</tr>";
    }).join("") || '<tr><td colspan="7"><em class="rn-muted">Belum ada data.</em></td></tr>';

    initMap();
    setTimeout(function () { if (MAP) MAP.invalidateSize(); drawPoints(""); }, 200);
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", load);
  else load();
})();
