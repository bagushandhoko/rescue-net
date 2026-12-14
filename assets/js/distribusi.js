/* ============================================================
 * New dashboard (matches manajemen distribusi.png): calls
 * rescue_net.api_control_centre.distribusi_board (guest, event-wide)
 * + auto_match_distribution (login required, real write action).
 * Legacy per-posko panels below (Bantuan Perlu Pickup/Transport
 * Space/Distribution Flow + both forms) keep calling
 * api_logistics.dashboard / create_transport_space / create_flow.
 * ============================================================ */
(function () {
  "use strict";

  var BOARD_METHOD = "rescue_net.api_control_centre.distribusi_board";
  var BOARD_CACHE = null;
  var activeTransportTab = "darat";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  function esc(s) { return window.RNUI.esc(s); }
  function fmt(n) { return window.RNUI.fmt(n); }
  function getEventId() { return window.RNUI.eventId(); }

  function statusPillClass(status) {
    var l = String(status || "").toLowerCase();
    if (l === "in_transit" || l === "dispatched" || l === "assigned_pickup") return "warning";
    if (l === "arrived" || l === "arrived_at_posko" || l === "partially_received" || l === "received" || l === "received_verified" || l === "stock_transferred") return "ok";
    if (l === "cancelled") return "danger";
    return "";
  }

  /* ---------- KPI drill ---------- */

  var DRILL_TITLES = {
    transport: "Transport Space — Utilisasi Keseluruhan",
    darat: "Kapasitas Darat", laut: "Kapasitas Laut", udara: "Kapasitas Udara",
    kebutuhan: "Kebutuhan Belum Match", terhambat: "Distribusi Terhambat",
  };

  function capInfoHtml(bucket) {
    var volumeBased = Number(bucket.total_m3) > 0;
    var capacityUnit = volumeBased ? "m³" : "kg";
    var availableTotal = volumeBased ? bucket.tersedia_m3 : bucket.tersedia_kg;
    var usedTotal = volumeBased ? bucket.terpakai_m3 : bucket.terpakai_kg;
    var totalCapacity = volumeBased ? bucket.total_m3 : bucket.total_kg;
    var groups = {};
    ((bucket && bucket.units) || []).forEach(function (unit) {
      if (String(unit.status || "").toLowerCase() !== "available") return;
      var availableM3 = Number(unit.available_m3) || 0;
      var availableKg = Number(unit.available_kg) || 0;
      if (availableM3 <= 0 && availableKg <= 0) return;
      var poskoId = String(unit.posko_id || "");
      var key = poskoId ? "posko:" + poskoId : "unlinked:" + String(unit.provider || "");
      if (!groups[key]) {
        groups[key] = { poskoId: poskoId, posko: unit.posko || "Posko belum ditautkan", units: [], m3: 0, kg: 0 };
      }
      groups[key].units.push(unit);
      groups[key].m3 += availableM3;
      groups[key].kg += availableKg;
    });

    var poskoHtml = Object.keys(groups).sort(function (a, b) {
      return String(groups[a].posko).localeCompare(String(groups[b].posko), "id");
    }).map(function (key) {
      var group = groups[key];
      var capacity = [];
      if (group.m3 > 0) capacity.push(fmt(group.m3) + " m³ tersedia");
      if (group.kg > 0) capacity.push(fmt(group.kg) + " kg tersedia");
      var units = group.units.map(function (unit) {
        var route = unit.route && unit.route !== "-" ? " (" + unit.route + ")" : "";
        return String(unit.provider || "Armada") + route;
      }).join("; ");
      var sub = capacity.join(" · ") + (units ? " · Armada: " + units : "");
      var content = "<span><b>" + esc(group.posko) + "</b><small>" + esc(sub) + "</small></span>" +
        (group.poskoId ? '<span class="rn-ba-ditem-go">→</span>' : "");
      if (!group.poskoId) return '<div class="rn-ba-ditem">' + content + "</div>";
      var href = "posko-distribusi.html?posko=" + encodeURIComponent(group.poskoId);
      var eventId = getEventId();
      if (eventId) href += "&event=" + encodeURIComponent(eventId);
      return '<a class="rn-ba-ditem" href="' + esc(href) + '">' + content + "</a>";
    }).join("");

    return (
      '<div class="rn-dp-target rn-dp-target-modal">' +
      "<div><span>Tersedia</span><b>" + fmt(availableTotal) + "</b><small>" + capacityUnit + "</small></div>" +
      "<div><span>Terpakai</span><b>" + fmt(usedTotal) + "</b><small>" + capacityUnit + "</small></div>" +
      "<div><span>Total</span><b>" + fmt(totalCapacity) + "</b><small>" + capacityUnit + " · " + bucket.pct + "%</small></div>" +
      "</div><h4>Posko dengan kapasitas tersedia</h4>" +
      (poskoHtml
        ? '<div class="rn-ba-ditems">' + poskoHtml + "</div>"
        : '<p class="rn-muted">Tidak ada posko dengan armada dan sisa kapasitas tersedia untuk moda ini.</p>')
    );
  }

  function drillItemsHtml(items) {
    if (!items || !items.length) return '<p class="rn-muted">Tidak ada data untuk ditampilkan.</p>';
    return items.map(function (it) {
      return (
        '<a class="rn-ba-ditem" href="' + esc(it.href || "#") + '">' +
        "<span><b>" + esc(it.title) + "</b><small>" + esc(it.sub || "") + "</small></span>" +
        '<span class="rn-ba-ditem-go">→</span></a>'
      );
    }).join("");
  }

  function openDrill(kind) {
    if (!BOARD_CACHE) return;
    $("#distribusiDrillTitle").textContent = DRILL_TITLES[kind] || kind;
    if (kind === "transport" || kind === "darat" || kind === "laut" || kind === "udara") {
      var bucket = kind === "transport" ? BOARD_CACHE.ruang_transportasi.overall : BOARD_CACHE.ruang_transportasi.by_type[kind];
      $("#distribusiDrillSub").textContent = "Rincian kapasitas dan posko penyedia";
      $("#distribusiDrillBody").innerHTML = capInfoHtml(bucket);
    } else {
      var field = kind === "kebutuhan" ? "kebutuhan_items" : "terhambat_items";
      var items = ((BOARD_CACHE.kpi_items || {})[field]) || [];
      $("#distribusiDrillSub").textContent = items.length + " item";
      $("#distribusiDrillBody").innerHTML = drillItemsHtml(items);
    }
    $("#distribusiDrill").hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeDrill() { $("#distribusiDrill").hidden = true; document.body.style.overflow = ""; }

  /* ---------- render ---------- */

  function renderKpi(t) {
    $("#kpiTransport").textContent = t.transport_space_pct + "%";
    $("#kpiDarat").textContent = t.kapasitas_darat_pct + "%";
    $("#kpiLaut").textContent = t.kapasitas_laut_pct + "%";
    $("#kpiUdara").textContent = t.kapasitas_udara_pct + "%";
    $("#kpiKebutuhan").textContent = fmt(t.kebutuhan_belum_match);
    ["Transport", "Darat", "Laut", "Udara"].forEach(function (k) {
      var pct = t[k === "Transport" ? "transport_space_pct" : "kapasitas_" + k.toLowerCase() + "_pct"] || 0;
      $("#kpi" + k + "Bar").style.width = Math.min(100, pct) + "%";
    });
    $("#kpiTerhambat").textContent = fmt(t.distribusi_terhambat);
  }

  /* "terpakai / total m³" under the capacity KPIs, from the same by_type buckets as Ruang Transportasi */
  function renderKpiM3(rt) {
    function m3(b) { return fmt((b && b.terpakai_m3) || 0) + " / " + fmt((b && b.total_m3) || 0) + " m³"; }
    ["darat", "laut", "udara"].forEach(function (k) {
      $("#kpi" + k.charAt(0).toUpperCase() + k.slice(1) + "Sub").textContent = m3(rt.by_type[k]);
    });
    /* overall also counts moda "lainnya" — same bucket as transport_space_pct */
    $("#kpiTransportSub").textContent = m3(rt.overall);
  }

  /* RN Transport Space.transport_status options */
  var UNIT_STATUS = { available: "Tersedia", reserved: "Dipesan", assigned: "Ditugaskan", in_transit: "Dalam Perjalanan", arrived: "Tiba", completed: "Selesai", cancelled: "Dibatalkan" };

  /* urgency / aid-offer status codes shown on the matching board */
  var BOARD_LABEL = { critical: "Kritis", urgent: "Mendesak", high: "Tinggi", medium: "Sedang", normal: "Normal", low: "Rendah",
    ready: "Siap", need_pickup: "Perlu Jemput", available: "Tersedia", offered: "Ditawarkan", matched: "Cocok", pledged: "Dijanjikan" };

  function boardItemHtml(it, extra) {
    return (
      '<div class="rn-md-board-item">' +
      '<b title="' + esc(it.title) + '">' + esc(it.title) + "</b>" +
      '<small title="' + esc(it.sub || "") + '">' +
      (extra ? '<span class="chip ' + esc(extra.cls || "") + '">' + esc(BOARD_LABEL[extra.label] || extra.label) + "</span> " : "") +
      esc(it.sub || "") + "</small>" +
      "</div>"
    );
  }

  function renderMatchingBoard(mb) {
    $("#boardKebutuhanCount").textContent = fmt(mb.kebutuhan.total);
    $("#boardKebutuhan").innerHTML = mb.kebutuhan.items.length
      ? mb.kebutuhan.items.map(function (it) {
          var urgent = ["critical", "urgent", "tinggi", "darurat"].indexOf(String(it.urgency).toLowerCase()) !== -1;
          return boardItemHtml(it, { label: it.urgency, cls: urgent ? "danger" : "" });
        }).join("")
      : '<p class="rn-muted">Semua kebutuhan sudah cocok.</p>';

    $("#boardBantuanCount").textContent = fmt(mb.bantuan.total);
    $("#boardBantuan").innerHTML = mb.bantuan.items.length
      ? mb.bantuan.items.map(function (it) { return boardItemHtml(it, { label: it.status }); }).join("")
      : '<p class="rn-muted">Tidak ada bantuan menunggu.</p>';

    $("#boardRelawanCount").textContent = fmt(mb.relawan_pickup.total);
    $("#boardRelawan").innerHTML = mb.relawan_pickup.items.length
      ? mb.relawan_pickup.items.map(function (it) { return boardItemHtml(it); }).join("")
      : '<p class="rn-muted">Belum ada relawan pickup bertugas.</p>';

    $("#boardTransportCount").textContent = fmt(mb.transportasi.total);
    $("#boardTransport").innerHTML = mb.transportasi.items.length
      ? mb.transportasi.items.map(function (it) { return boardItemHtml(it); }).join("")
      : '<p class="rn-muted">Tidak ada transport tersedia.</p>';
  }

  var DONUT_COLORS = { tersedia: "#3b82c4", terpakai: "#e8835d" };

  function renderTransportTab(byType) {
    var bucket = byType[activeTransportTab];
    var total = bucket.total_m3 || 0;
    var pct = bucket.pct || 0;
    var blocked = bucket.blocked_m3 || 0;
    var usedPct = total ? Math.round(100 * bucket.terpakai_m3 / total) : 0;
    var blkPct = total ? Math.round(100 * blocked / total) : 0;
    $("#transportPct").textContent = pct + "%";
    $("#transportM3").textContent = fmt(bucket.terpakai_m3) + "/" + fmt(total) + " m³";
    $("#transportDonut").style.background =
      "conic-gradient(#e8835d 0% " + usedPct + "%, #e0a300 " + usedPct + "% " + (usedPct + blkPct) + "%, #e5e0da " + (usedPct + blkPct) + "% 100%)";
    $("#transportLegend").innerHTML =
      '<li><span class="rn-donut-dot" style="background:#3b82c4"></span><span>Tersedia</span><b>' + fmt(bucket.tersedia_m3) + ' m³</b></li>' +
      '<li><span class="rn-donut-dot" style="background:#e8835d"></span><span>Terpakai</span><b>' + fmt(bucket.terpakai_m3) + ' m³</b></li>' +
      '<li><span class="rn-donut-dot" style="background:#e0a300"></span><span>Blocked</span><b>' + fmt(blocked) + ' m³</b></li>';

    var body = $("#transportUnitBody");
    body.innerHTML = bucket.units.length
      ? bucket.units.map(function (u) {
          return (
            '<tr><td title="' + esc(u.provider) + '"><b>' + esc(u.provider) + "</b></td><td>" + fmt(u.capacity_m3) + ' m³</td><td title="' + esc(u.route) + '">' + esc(u.route) + "</td>" +
            '<td><span class="chip ' + statusPillClass(u.status) + '">' + esc(UNIT_STATUS[u.status] || u.status) + "</span></td></tr>"
          );
        }).join("")
      : '<tr><td colspan="4"><em class="rn-muted">Belum ada unit ' + activeTransportTab + '.</em></td></tr>';
  }

  function setupTransportTabs() {
    document.querySelectorAll("#transportTabs .rn-tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        document.querySelectorAll("#transportTabs .rn-tab").forEach(function (t) { t.classList.remove("is-active"); });
        tab.classList.add("is-active");
        activeTransportTab = tab.getAttribute("data-type");
        if (BOARD_CACHE) renderTransportTab(BOARD_CACHE.ruang_transportasi.by_type);
      });
    });
  }

  var ALUR_ALL = [];

  function applyAlurFilter() {
    var q = ($("#distribusiSearch") && $("#distribusiSearch").value || "").trim().toLowerCase();
    var st = ($("#distribusiFilter") && $("#distribusiFilter").value || "");
    var rows = ALUR_ALL.filter(function (r) {
      if (st && String(r.status || "") !== st) return false;
      if (!q) return true;
      return [r.id, r.kebutuhan, r.bantuan, r.pickup_oleh, r.transportasi, r.rute, r.status_label, r.trace]
        .join(" ").toLowerCase().indexOf(q) !== -1;
    });
    renderAlur(rows, ALUR_ALL.length);
  }

  function renderAlur(rows, totalCount) {
    var body = $("#alurBody");
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="9"><em class="rn-muted">' +
        (totalCount ? "Tidak ada distribusi yang cocok dengan pencarian/filter." : "Belum ada alur distribusi untuk event ini.") +
        "</em></td></tr>";
      $("#alurShown").textContent = "0 distribusi";
      return;
    }
    body.innerHTML = rows.map(function (r) {
      return (
        '<tr class="rn-ba-row" data-href="' + esc(r.href) + '">' +
        '<td title="' + esc(r.id) + '"><b>' + esc(r.id) + '</b></td><td title="' + esc(r.kebutuhan) + '">' + esc(r.kebutuhan) + '</td><td title="' + esc(r.bantuan) + '">' + esc(r.bantuan) + "</td>" +
        '<td title="' + esc(r.pickup_oleh) + '">' + esc(r.pickup_oleh) + "</td><td>" + esc(r.transportasi) + '</td><td title="' + esc(r.rute) + '">' + esc(r.rute) + "</td>" +
        "<td>" + esc(r.eta) + "</td>" +
        '<td><span class="chip ' + statusPillClass(r.status) + '">' + esc(r.status_label) + "</span></td>" +
        '<td><button type="button" class="rn-lacak-btn" data-lacak="' + esc(r.id) +
        '" data-trace="' + esc(r.trace) + '" data-route="' + esc(r.rute) +
        '" title="Buka QR pelacakan"><code>' + esc(r.trace) + "</code> · QR</button></td></tr>"
      );
    }).join("");
    body.querySelectorAll("tr[data-href]").forEach(function (tr) {
      tr.addEventListener("click", function (e) {
        if (e.target.closest("[data-lacak]")) return;
        window.location.href = tr.getAttribute("data-href");
      });
    });
    body.querySelectorAll("[data-lacak]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        openLacakQr(btn.getAttribute("data-lacak"), btn.getAttribute("data-trace"), btn.getAttribute("data-route"));
      });
    });
    $("#alurShown").textContent = totalCount && totalCount !== rows.length
      ? "Menampilkan " + rows.length + " dari " + totalCount + " distribusi"
      : "Menampilkan " + rows.length + " distribusi";
  }

  function renderPeringatan(rows) {
    var el = $("#peringatanList");
    if (!rows.length) {
      el.innerHTML = '<article class="event-card"><div class="event-main"><div><h4>Aman</h4><p>Tidak ada peringatan distribusi saat ini.</p></div></div></article>';
      return;
    }
    el.innerHTML = rows.map(function (r) {
      var inner =
        '<div class="event-main"><div><h4>⚠ ' + esc(r.title) + "</h4><p>" + esc(r.sub) + "</p></div>" +
        '<div class="chips"><span class="chip ' + (r.level === "critical" ? "danger" : "warning") + '">' + (r.level === "critical" ? "Kritis" : "Perhatian") + "</span></div></div>";
      return r.href
        ? '<a class="event-card rn-sh-alert" href="' + esc(r.href) + '">' + inner + "</a>"
        : '<article class="event-card">' + inner + "</article>";
    }).join("");
  }

  function renderConversions(rows) {
    var body = $("#conversionBody");
    body.innerHTML = rows.map(function (r) {
      return "<tr><td>" + esc(r.item) + "</td><td>" + esc(r.base_unit) + "</td><td>" + fmt(r.factor) + "</td><td>" + esc(r.target_unit) + "</td></tr>";
    }).join("");
  }

  function setupAutoMatch() {
    var btn = $("#autoMatchBtn");
    if (!btn) return;
    btn.addEventListener("click", async function () {
      var msg = $("#autoMatchMsg");
      msg.textContent = "Mencocokkan…";
      try {
        await window.RN_FRAPPE.call(
          "rescue_net.api_control_centre.auto_match_distribution",
          { disaster_event: getEventId(), limit: 5 },
          { method: "POST" }
        );
        msg.textContent = "Selesai — memuat ulang…";
        await loadBoard();
        msg.textContent = "";
      } catch (err) {
        msg.textContent = "Gagal: " + (err && err.message || err) + (
          /login|permission|akses/i.test(String(err && err.message)) ? " (perlu login sebagai operator)" : ""
        );
      }
    });
  }

  /* ---------- QR pelacakan logistik ---------- */
  function lacakUrl(flowId) {
    return location.origin + location.pathname.replace(/[^/]*$/, "") +
      "lacak-logistik.html?flow=" + encodeURIComponent(flowId);
  }

  function openLacakQr(flowId, trace, route) {
    var modal = $("#lacakQrModal");
    if (!modal) return;
    var url = lacakUrl(flowId);
    $("#lacakQrSub").textContent = "Flow " + flowId;
    $("#lacakQrTrace").textContent = trace || "";
    $("#lacakQrRoute").textContent = route || "";
    var link = $("#lacakQrLink");
    link.textContent = url;
    link.href = url;
    $("#lacakQrOpen").href = url;

    var box = $("#lacakQrCode");
    box.innerHTML = "";
    if (typeof QRCode === "function") {
      new QRCode(box, { text: url, width: 176, height: 176, correctLevel: QRCode.CorrectLevel.M });
    } else {
      box.innerHTML = '<span class="rn-muted" style="font-size:13px">Pustaka QR gagal dimuat — pakai tautan di bawah.</span>';
    }
    modal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeLacakQr() {
    var modal = $("#lacakQrModal");
    if (modal) modal.hidden = true;
    document.body.style.overflow = "";
  }

  function printLacakLabel() {
    var box = $("#lacakQrCode");
    var canvas = box && box.querySelector("canvas");
    var img = box && box.querySelector("img");
    var src = "";
    try { if (canvas) src = canvas.toDataURL("image/png"); } catch (e) { src = ""; }
    if (!src && img && img.src) src = img.src;

    var trace = esc($("#lacakQrTrace").textContent || "");
    var route = esc($("#lacakQrRoute").textContent || "");
    var link = esc($("#lacakQrLink").textContent || "");
    var w = window.open("", "_blank", "width=420,height=560");
    if (!w) return;
    w.document.write(
      '<!doctype html><title>Label QR — ' + trace + '</title>' +
      '<style>body{font-family:system-ui,Segoe UI,Roboto,sans-serif;margin:0;padding:24px;text-align:center}' +
      'img{width:220px;height:220px}.t{font-family:monospace;font-weight:700;font-size:18px;letter-spacing:1px;margin-top:8px}' +
      '.r{font-size:13px;color:#444;margin-top:4px}.u{font-size:13px;color:#666;margin-top:8px;word-break:break-all}' +
      '@media print{@page{margin:8mm}}</style>' +
      '<div style="font-weight:700;font-size:13px">RESCUE-NET · LACAK LOGISTIK</div>' +
      (src ? '<div><img src="' + src + '" alt="QR"></div>' : '<p>(QR gagal dirender)</p>') +
      '<div class="t">' + trace + '</div><div class="r">' + route + '</div>' +
      '<div class="u">' + link + '</div>'
    );
    w.document.close();
    w.focus();
    setTimeout(function () { w.print(); }, 300);
  }

  async function loadBoard() {
    var data = await window.RN_FRAPPE.call(BOARD_METHOD, { disaster_event: getEventId() });
    BOARD_CACHE = data;
    $("#distribusiUpdated").textContent = "Diperbarui " + String(data.generated_at || "").slice(11, 16);
    renderKpiM3(data.ruang_transportasi);

    renderKpi(data.totals || {});
    renderMatchingBoard(data.matching_board || {});
    // owner 2026-11-09: buka tab moda yang punya unit (dulu selalu Darat walau kosong)
    if (!window.__mdTabPicked) {
      window.__mdTabPicked = true;
      var bt = data.ruang_transportasi.by_type;
      if (!(bt[activeTransportTab].units || []).length) {
        var first = ["darat", "laut", "udara"].filter(function (k) { return (bt[k].units || []).length; })[0];
        if (first) {
          activeTransportTab = first;
          document.querySelectorAll("#transportTabs .rn-tab").forEach(function (t) {
            t.classList.toggle("is-active", t.getAttribute("data-type") === first);
          });
        }
      }
    }
    renderTransportTab(data.ruang_transportasi.by_type);
    ALUR_ALL = data.alur_distribusi || [];
    applyAlurFilter();
    renderPeringatan(data.peringatan || []);
    renderConversions(data.conversions || []);
    $("#matchedTodayLabel").textContent = fmt(data.matched_today) + " distribusi berhasil dicocokkan hari ini";
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!window.RN_FRAPPE) return;
    document.querySelectorAll(".rn-md-kpi .rn-kpi-btn").forEach(function (btn) {
      btn.addEventListener("click", function () { openDrill(btn.getAttribute("data-kpi")); });
    });
    document.querySelectorAll("#distribusiDrill [data-close]").forEach(function (el) { el.addEventListener("click", closeDrill); });
    document.querySelectorAll("#lacakQrModal [data-close]").forEach(function (el) { el.addEventListener("click", closeLacakQr); });
    var qrPrint = $("#lacakQrPrint");
    if (qrPrint) qrPrint.addEventListener("click", printLacakLabel);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeDrill(); closeLacakQr(); } });
    setupTransportTabs();
    setupAutoMatch();

    var search = $("#distribusiSearch");
    if (search) search.addEventListener("input", applyAlurFilter);
    var filter = $("#distribusiFilter");
    if (filter) filter.addEventListener("change", applyAlurFilter);
    var buat = $("#buatDistribusiBtn");
    var flowDrawer = $("#flowDrawer");
    if (buat && flowDrawer) {
      buat.addEventListener("click", function () {
        flowDrawer.open = true;
        flowDrawer.scrollIntoView({ behavior: "smooth", block: "center" });
        var f = flowDrawer.querySelector('[data-create-flow] input, [data-create-flow] select');
        if (f) setTimeout(function () { f.focus(); }, 300);
      });
    }

    loadBoard().catch(function (err) { console.error("[distribusi board]", err); });
  });
})();

let DISTRIBUTION_CACHE = null;

function safe(v) {
  return (
    v === null ||
    v === undefined ||
    v === ""
  ) ? "n/a" : v;
}

function rowId(row) {
  return (
    row?.name ||
    row?.id ||
    row?.legacy_id ||
    ""
  );
}

function getDistributionPosko() {
  const params =
    new URLSearchParams(
      location.search
    );

  return (
    params.get("id") ||
    params.get("posko") ||
    "posko-sim-logistik"
  );
}

function chipClass(status) {
  if (
    status === "in_transit" ||
    status === "assigned_pickup"
  ) {
    return "warning";
  }

  if (
    status === "arrived_at_posko"
  ) {
    return "danger";
  }

  return "neutral";
}

async function dashboard() {
  // Feeds the legacy per-posko <details> panels only — the mockup board is
  // loaded separately (loadBoard → distribusi_board, guest). api_logistics.
  // dashboard 403s for a logged-in user who doesn't manage the fallback
  // posko; degrade to an empty ctx instead of rejecting the init chain.
  let ctx = {};
  try {
    ctx = await RN_FRAPPE.call(
      "rescue_net.api_logistics.dashboard",
      { posko: getDistributionPosko() }
    );
  } catch (e) {
    ctx = { poskos: [], needs: [], stocks: [], flows: [], transport_spaces: [], aid_offers: [] };
  }

  DISTRIBUTION_CACHE = ctx;

  return ctx;
}

function renderOffer(a) {
  return `
    <article class="event-card">
      <div class="event-main">
        <div>
          <h4>
            ${safe(a.item_name)}
            · ${safe(a.quantity)}
            ${safe(a.unit)}
          </h4>
          <p>
            Donatur:
            ${safe(a.donor_name)}
          </p>
          <p>
            Tujuan:
            ${safe(a.target_posko)}
          </p>
        </div>
        <div class="chips">
          <span class="chip ${chipClass(a.offer_status)}">
            ${safe(window.RNUI && RNUI.statusLabel ? RNUI.statusLabel(a.offer_status) : a.offer_status)}
          </span>
        </div>
      </div>
    </article>
  `;
}

async function loadAidOffers() {
  const needPickup =
    document.querySelector(
      "[data-need-pickup]"
    );

  const selfDelivery =
    document.querySelector(
      "[data-self-delivery]"
    );

  if (
    !needPickup &&
    !selfDelivery
  ) {
    return;
  }

  try {
    const ctx =
      DISTRIBUTION_CACHE ||
      await dashboard();

    const offers =
      ctx.offers || [];

    const available =
      offers.filter(
        a =>
          [
            "available",
            "need_pickup"
          ].includes(
            a.offer_status
          )
      );

    if (needPickup) {
      needPickup.innerHTML =
        available.length
          ? available
              .map(renderOffer)
              .join("")
          : `
            <article class="event-card">
              <h4>Tidak ada bantuan perlu pickup</h4>
              <p>Tidak ada Aid Offer tersedia.</p>
            </article>
          `;
    }

    if (selfDelivery) {
      selfDelivery.innerHTML = `
        <article class="event-card">
          <h4>Frappe-native Aid Offer</h4>
          <p>
            Self-delivery legacy digantikan oleh lifecycle
            Aid Offer dan Distribution Flow.
          </p>
        </article>
      `;
    }

  } catch (err) {
    if (needPickup) {
      needPickup.innerHTML =
        `<article class="event-card">` +
        `<h4>Gagal load Aid Offer</h4>` +
        `<p>${safe(err.message)}</p>` +
        `</article>`;
    }
  }
}

async function loadTransportSpaces() {
  const target =
    document.querySelector(
      "[data-transport-spaces]"
    );

  if (!target) return;

  try {
    const ctx =
      DISTRIBUTION_CACHE ||
      await dashboard();

    const transports =
      ctx.transports || [];

    target.innerHTML =
      transports.length
        ? transports.map(t => `
          <article class="event-card">
            <div class="event-main">
              <div>
                <h4>${safe(t.provider_name)}</h4>
                <p>
                  ${safe(t.transport_type)}
                  · ${safe(t.route_origin)}
                  →
                  ${safe(t.route_destination)}
                </p>
                <p>
                  Kapasitas:
                  ${safe(t.capacity_weight_kg)} kg
                  · ${safe(t.capacity_volume_m3)} m³
                  · Berangkat: ${safe(t.departure_time)}
                  · ETA: ${safe(t.eta)}
                </p>
                <p>
                  Lokasi kini: ${safe(t.current_location)}
                  · Serah terima: ${safe(t.handover_location)}
                </p>
                <p>
                  Koordinasi: ${safe(t.handover_contact_person)}
                  ${t.handover_contact_phone ? "· ☎ " + safe(t.handover_contact_phone) : ""}
                </p>
              </div>
              <div class="chips">
                <span class="chip neutral">
                  ${safe(window.RNUI && RNUI.statusLabel ? RNUI.statusLabel(t.transport_status) : t.transport_status)}
                </span>
                <span class="chip neutral">
                  ${safe(rowId(t))}
                </span>
              </div>
            </div>
          </article>
        `).join("")
        : `
          <article class="event-card">
            <h4>Belum ada transport</h4>
          </article>
        `;

  } catch (err) {
    target.innerHTML =
      `<article class="event-card">` +
      `<h4>Gagal load transport</h4>` +
      `<p>${safe(err.message)}</p>` +
      `</article>`;
  }
}

async function loadDistributionFlows() {
  const target =
    document.querySelector(
      "[data-distribution-flows]"
    );

  if (!target) return;

  try {
    // Riwayat harus lintas semua posko yang boleh dilihat operator. Cache
    // dashboard lama dibatasi ke posko fallback sehingga kiriman yang sudah
    // diterima di posko lain tidak pernah muncul.
    const ctx = await RN_FRAPPE.call(
      "rescue_net.api_logistics.dashboard",
      { posko: null }
    );

    // Owner 14 Des 2026: Riwayat menampilkan kiriman MASUK (flows) dan KELUAR (flows_out).
    const flows = [
      ...(ctx.flows || []).map(f => ({ ...f, arah: "masuk" })),
      ...(ctx.flows_out || []).map(f => ({ ...f, arah: "keluar" })),
    ].sort((a, b) => String(b.modified || "").localeCompare(String(a.modified || "")));
    const label = s => (window.RNUI && RNUI.statusLabel ? RNUI.statusLabel(s) : s);

    target.innerHTML =
      flows.length
        ? flows.map(f => `
          <article class="event-card">
            <div class="event-main">
              <div>
                <h4>${safe(f.item_name || f.title || rowId(f))} — ${safe(f.quantity)} ${safe(f.unit)}</h4>
                <p>
                  Dari: ${safe(f.source_title || f.source_posko || "-")}
                  → Ke: ${safe(f.destination_title || f.destination_posko || "-")}
                </p>
                <p class="rn-muted">
                  ${safe(rowId(f))}${f.eta_final ? " · Perkiraan tiba: " + safe(f.eta_final) : ""}${f.received_quantity ? " · Diterima: " + safe(f.received_quantity) + " " + safe(f.received_unit || f.unit) : ""}
                </p>
              </div>
              <div class="chips">
                <span class="chip ${f.arah === "keluar" ? "warning" : "good"}">${f.arah === "keluar" ? "Keluar" : "Masuk"}</span>
                <span class="chip ${chipClass(f.flow_status)}">${safe(label(f.flow_status))}</span>
              </div>
            </div>
          </article>
        `).join("")
        : `
          <article class="event-card">
            <h4>Belum ada kiriman</h4>
            <p>
              Belum ada kiriman masuk atau keluar di posko yang Anda kelola.
            </p>
          </article>
        `;

  } catch (err) {
    target.innerHTML =
      `<article class="event-card">` +
      `<h4>Gagal load flow</h4>` +
      `<p>${safe(err.message)}</p>` +
      `</article>`;
  }
}

function setupTransportForm() {
  const form =
    document.querySelector(
      "[data-create-transport]"
    );

  const msg =
    document.querySelector(
      "[data-transport-message]"
    );

  if (!form) return;

  form.addEventListener(
    "submit",
    async e => {
      e.preventDefault();

      try {
        if (msg) {
          msg.textContent =
            "Menyimpan transport...";
        }

        const field = (n) => (form[n] && form[n].value ? form[n].value.trim() : "");

        await RN_FRAPPE.call(
          "rescue_net.api_logistics.create_transport_space",
          {
            coordination_posko:
              field("coordination_posko") || getDistributionPosko(),

            disaster_event:
              field("disaster_event_id") || null,

            provider_name: field("provider_name"),
            transport_type: field("transport_type"),
            route_origin: field("route_origin"),
            route_destination: field("route_destination"),

            capacity_weight_kg:
              Number(form.capacity_weight_kg.value || 0),

            capacity_volume_m3:
              Number(form.capacity_volume_m3.value || 0),

            departure_at: field("departure_at").replace("T", " "),
            eta_at: field("eta_at").replace("T", " "),
            service_mode: field("service_mode"),
            booking_policy: field("booking_policy"),
            current_location: field("current_location"),
            handover_location: field("handover_location"),
            handover_contact_person: field("handover_contact_person"),
            handover_contact_phone: field("handover_contact_phone"),
            coordination_notes: field("coordination_notes")
          },
          {
            method: "POST"
          }
        );

        DISTRIBUTION_CACHE = null;

        if (msg) {
          msg.textContent =
            "Armada berhasil disimpan.";
        }
        form.reset();

        await loadTransportSpaces();
        if (typeof window.__distribusiReloadBoard === "function") {
          try { await window.__distribusiReloadBoard(); } catch (e) {}
        }

      } catch (err) {
        if (msg) {
          msg.textContent =
            err.message;
        }
      }
    }
  );
}

function findReference(
  list,
  id
) {
  return (
    list || []
  ).find(
    row =>
      rowId(row) === id ||
      row.legacy_id === id
  );
}

async function fillFlowDisasterEvents() {
  const sel = document.querySelector('[data-create-flow] [name="disaster_event_id"]');
  if (!sel || sel.tagName !== "SELECT") return;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const bare = x => String(x || "").replace(/^disaster_events:/, "");
  const want = new URLSearchParams(location.search).get("event") || "event-sim-001";
  let list = [];
  try { list = await window.RN_FRAPPE.call("rescue_net.api_ai.public_active_disasters"); } catch (e) {}
  list = Array.isArray(list) ? list : [];
  const matched = list.some(ev => bare(ev.id || ev.name) === bare(want));
  const opts = list.map(ev => {
    const v = ev.id || ev.name;
    const s = bare(v) === bare(want) ? " selected" : "";
    return `<option value="${esc(v)}"${s}>${esc(ev.title || v)}</option>`;
  });
  if (!matched && want) opts.unshift(`<option value="${esc(want)}" selected>${esc(want)} (dari tautan)</option>`);
  if (!opts.length) opts.push(`<option value="${esc(want)}" selected>${esc(want)}</option>`);
  sel.innerHTML = opts.join("");
}

function setupFlowForm() {
  const form =
    document.querySelector(
      "[data-create-flow]"
    );

  const msg =
    document.querySelector(
      "[data-flow-message]"
    );

  if (!form) return;
  fillFlowDisasterEvents();

  form.addEventListener(
    "submit",
    async e => {
      e.preventDefault();

      try {
        const ctx =
          DISTRIBUTION_CACHE ||
          await dashboard();

        const needId =
          form.need_id.value.trim();

        const aidId =
          form.aid_offer_id.value.trim();

        const transportId =
          form.transport_space_id.value.trim();

        const need =
          findReference(
            ctx.needs,
            needId
          );

        const aid =
          findReference(
            ctx.offers,
            aidId
          );

        const selected =
          need ||
          aid ||
          {};

        const destination =
          form.destination_node_id
            .value
            .trim() ||
          selected.posko ||
          selected.target_posko ||
          getDistributionPosko();

        const item =
          selected.item_name ||
          "Distribution";

        if (msg) {
          msg.textContent =
            "Menyimpan alur distribusi...";
        }

        await RN_FRAPPE.call(
          "rescue_net.api_logistics.create_flow",
          {
            destination_posko:
              destination,

            item_text:
              item,

            quantity:
              selected.quantity || null,

            unit:
              selected.unit || null,

            quantity_mode:
              selected.quantity_mode ||
              "unknown",

            logistic_need:
              needId || null,

            aid_offer:
              aidId || null,

            transport_space:
              transportId || null,

            eta_final:
              form.eta_final.value.trim()
          },
          {
            method: "POST"
          }
        );

        DISTRIBUTION_CACHE = null;

        if (msg) {
          msg.textContent =
            "Alur distribusi berhasil disimpan.";
        }

        await loadDistributionFlows();

      } catch (err) {
        if (msg) {
          msg.textContent =
            err.message;
        }
      }
    }
  );
}

document.addEventListener(
  "DOMContentLoaded",
  () => {
    if (!window.RN_FRAPPE) {
      console.error(
        "RN_FRAPPE unavailable"
      );
      return;
    }

    setupTransportForm();
    setupFlowForm();

    dashboard()
      .then(() =>
        Promise.all([
          loadAidOffers(),
          loadTransportSpaces(),
          loadDistributionFlows()
        ])
      )
      .catch(console.error);
  }
);
