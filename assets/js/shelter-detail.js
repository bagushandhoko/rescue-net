/* Shelter & Akomodasi dashboard — pages/shelter-detail.html
 * New overview dashboard: rescue_net.api_shelter.shelter_board (guest,
 * cross-shelter for the whole disaster event).
 * Legacy per-posko panels (Shelter Occupancy riwayat, Shelter Needs, Shelter
 * Stock, Distribution Flows, the 3 input forms) keep calling
 * api_shelter.dashboard / api_logistics.dashboard for the posko in `?id=`.
 */
(function () {
  "use strict";

  var BOARD_METHOD = "rescue_net.api_shelter.shelter_board";

  var BOARD_CACHE = null;
  var SHELTER_CONTEXT_CACHE = null;

  var $ = function (sel, root) {
    return (root || document).querySelector(sel);
  };

  function esc(s) { return window.RNUI.esc(s); }

  function fmt(n) { return window.RNUI.fmt(n); }

  function safe(v) {
    return v === null || v === undefined || v === "" ? "n/a" : v;
  }

  function getShelterPoskoId() {
    var params = new URLSearchParams(window.location.search);
    var value = params.get("id") || "posko-sim-shelter";
    value = String(value).trim();
    if (value && !value.includes(":") && value.startsWith("posko-")) {
      value = "posko_nodes:" + value;
    }
    return value;
  }

  function getEventId() { return window.RNUI.eventId(); }

  function statusMsg(msg) {
    var el = document.getElementById("shelterStatus");
    if (el) el.textContent = msg;
  }

  function rowId(row) {
    return (row && (row.name || row.id || row.legacy_id)) || "";
  }

  function statusPillClass(status) {
    if (status === "kritis" || status === "overcapacity") return "danger";
    if (status === "waspada" || status === "perlu") return "warning";
    if (status === "aman" || status === "cukup") return "ok";
    return "";
  }

  function statusLabel(status) {
    var map = { overcapacity: "Overcapacity", aman: "Aman", kritis: "Kritis", perlu: "Perlu", cukup: "Cukup" };
    return map[status] || status;
  }

  /* ---------- KPI drill-down modal (reuses .rn-ba-modal) ---------- */

  var DRILL_TITLES = {
    shelter: "Daftar Shelter",
    overcapacity: "Shelter Overcapacity",
    air_bersih: "Air Bersih Kritis",
    sanitasi: "Sanitasi Kritis",
  };
  var DRILL_FIELD = {
    shelter: "shelter_items",
    overcapacity: "overcapacity_items",
    air_bersih: "air_bersih_items",
    sanitasi: "sanitasi_items",
  };

  function drillItemsHtml(items) {
    if (!items || !items.length) {
      return '<p class="rn-muted">Tidak ada data untuk ditampilkan.</p>';
    }
    return items
      .map(function (it) {
        return (
          '<a class="rn-ba-ditem" href="' + esc(it.href || "#") + '">' +
          "<span><b>" + esc(it.title) + "</b><small>" + esc(it.sub || "") + "</small></span>" +
          '<span class="rn-ba-ditem-go">→</span></a>'
        );
      })
      .join("");
  }

  function openDrill(kind) {
    var data = BOARD_CACHE;
    if (!data) return;
    var items = ((data.kpi_items || {})[DRILL_FIELD[kind]]) || [];
    $("#shelterDrillTitle").textContent = DRILL_TITLES[kind] || kind;
    $("#shelterDrillSub").textContent = items.length + " item";
    $("#shelterDrillBody").innerHTML = drillItemsHtml(items);
    var m = $("#shelterDrill");
    m.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeDrill() {
    $("#shelterDrill").hidden = true;
    document.body.style.overflow = "";
  }

  function setupDrill() {
    document.querySelectorAll(".rn-sh-kpi .rn-kpi-btn").forEach(function (btn) {
      btn.addEventListener("click", function () { openDrill(btn.getAttribute("data-kpi")); });
    });
    document.querySelectorAll("#shelterDrill [data-close]").forEach(function (el) {
      el.addEventListener("click", closeDrill);
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeDrill(); });
  }

  /* ---------- donut ---------- */

  function renderOkupansiDonut(ko) {
    $("#okupansiPct").textContent = (ko.pct || 0) + "%";
    RNUI.donut.paint(document.getElementById("okupansiDonut"), document.getElementById("okupansiLegend"), {
      title: "Kapasitas dan okupansi", unit: "orang", segments: [
        {label: "Terisi", value: ko.terisi, color: "#e8835d"},
        {label: "Tersedia", value: ko.tersedia, color: "#3b82c4"}]
    });
    var capacity = document.createElement("li");
    capacity.textContent = "Kapasitas maksimum: " + fmt(ko.kapasitas_max) + " orang";
    document.getElementById("okupansiLegend").appendChild(capacity);
  }

  /* ---------- render main board ---------- */

  function renderKpi(t) {
    $("#kpiPenghuni").textContent = fmt(t.total_penghuni);
    $("#kpiKapasitas").textContent = fmt(t.kapasitas_maksimal);
    $("#kpiOvercapacity").textContent = fmt(t.overcapacity);
    $("#kpiRentan").textContent = fmt(t.kelompok_rentan);
    var rentanNote = document.querySelector('#kpiRentan + small');
    if (rentanNote) {
      rentanNote.textContent = t.total_penghuni
        ? Math.round(100 * t.kelompok_rentan / t.total_penghuni) + "% dari penghuni"
        : "dari penghuni";
      rentanNote.title = "bayi, anak, lansia, ibu hamil, disabilitas";
    }
    $("#kpiAirKritis").textContent = fmt(t.air_bersih_kritis) + " Lokasi";
    $("#kpiSanitasiKritis").textContent = fmt(t.sanitasi_kritis) + " Lokasi";
  }

  function renderDaftarShelter(rows) {
    var body = $("#daftarShelterBody");
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="6"><em class="rn-muted">Belum ada shelter tercatat untuk event ini.</em></td></tr>';
      $("#daftarShelterShown").textContent = "0 shelter";
      return;
    }
    body.innerHTML = rows
      .map(function (r) {
        return (
          '<tr class="rn-ba-row" data-href="' + esc(r.href) + '">' +
          '<td title="' + esc(r.title) + '"><b>' + esc(r.title) + '</b></td><td title="' + esc(r.lokasi) + '">' + esc(r.lokasi) + "</td>" +
          "<td>" + fmt(r.penghuni) + "</td><td>" + fmt(r.kapasitas) + "</td>" +
          "<td>" + (r.okupansi_pct == null ? "-" : Math.round(r.okupansi_pct) + "%") + "</td>" +
          '<td><span class="chip ' + statusPillClass(r.status) + '">' + esc(statusLabel(r.status)) + "</span></td></tr>"
        );
      })
      .join("");
    body.querySelectorAll("tr[data-href]").forEach(function (tr) {
      tr.addEventListener("click", function () { window.location.href = tr.getAttribute("data-href"); });
    });
    $("#daftarShelterShown").textContent = "Menampilkan " + rows.length + " dari " + rows.length + " shelter";
  }

  function kebutuhanIcon(label) {
    var l = String(label || "").toLowerCase();
    if (/makan|pangan/.test(l)) return "utensils";
    if (/air/.test(l)) return "droplet";
    if (/sanitasi|toilet|mck/.test(l)) return "droplet";
    if (/selimut/.test(l)) return "box";
    if (/bayi|balita/.test(l)) return "hand-heart";
    return "box";
  }

  function renderKebutuhanDasar(rows) {
    var el = $("#kebutuhanDasar");
    el.innerHTML = rows
      .map(function (r) {
        return (
          '<article class="event-card"><div class="event-main"><div><h4>' +
          '<span class="rn-sh-need-icon" data-icon="' + kebutuhanIcon(r.label) + '"></span>' +
          esc(r.label) + "</h4>" +
          (r.open_count ? "<p>" + r.open_count + " kebutuhan terbuka</p>" : "<p>Tidak ada kebutuhan terbuka</p>") + "</div>" +
          '<div class="chips"><span class="chip ' + statusPillClass(r.status) + '">' + esc(statusLabel(r.status)) + "</span></div></div></article>"
        );
      })
      .join("");
    document.dispatchEvent(new CustomEvent("rn:icons-refresh"));
  }

  function renderAkomodasiRelawan(rows) {
    var body = $("#akomodasiRelawanBody");
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="5"><em class="rn-muted">Belum ada akomodasi relawan/petugas tercatat.</em></td></tr>';
      return;
    }
    body.innerHTML = rows
      .map(function (r) {
        return (
          "<tr><td><b>" + esc(r.lokasi) + "</b></td><td>" + fmt(r.terisi) + " / " + fmt(r.kapasitas) + "</td>" +
          "<td>" + fmt(r.kapasitas) + "</td><td>" + fmt(r.tersedia) + "</td><td>" + r.pct + "%</td></tr>"
        );
      })
      .join("");
  }

  function renderSanitasiAir(t, sa) {
    var el = $("#sanitasiAir");
    sa = sa || {};
    function tile(icon, title, total, fn, ratio, std, bad, usedLabel, usedVal) {
        var warn = ratio != null && ratio > std;
        return (
          '<div class="rn-sh-wash-tile">' +
          '<h4><span class="rn-sh-need-icon" data-icon="' + icon + '"></span>' + esc(title) + "</h4>" +
          '<div class="rn-sh-wash-row"><span>Tersedia</span><b>' + fmt(total) + "</b></div>" +
          '<div class="rn-sh-wash-row"><span>' + usedLabel + "</span><b>" + fmt(usedVal) + "</b></div>" +
          '<div class="rn-sh-wash-row' + (warn ? " is-bad" : "") + '" title="Standar Sphere 1:' + std + '"><span>Rasio</span><b>' +
          (ratio == null ? "-" : "1 : " + fmt(ratio) + " org") + (warn ? " ⚠" : "") + "</b></div>" +
          "</div>"
        );
    }
    if (!sa.reported) {
      el.innerHTML =
        '<p class="rn-muted rn-sh-gap-note">Belum ada shelter yang melaporkan jumlah toilet/MCK &amp; titik air bersih. ' +
        'Isi di <b>Catat Okupansi</b> di bawah (per shelter).</p>' +
        '<div class="rn-sh-sanitasi-row"><span>Kebutuhan air/sanitasi mendesak terbuka</span><b>' +
        fmt(t.air_bersih_kritis) + " / " + fmt(t.sanitasi_kritis) + " lokasi</b></div>";
      return;
    }
    el.innerHTML =
      '<div class="rn-sh-wash">' +
      tile("droplet", "Toilet / MCK", sa.toilet_total, sa.toilet_functional, sa.toilet_ratio, sa.toilet_standard, sa.toilet_bad, "Berfungsi", sa.toilet_functional) +
      tile("droplet", "Titik Air Bersih", sa.water_total, sa.water_functional, sa.water_ratio, sa.water_standard, sa.water_bad, "Berfungsi", sa.water_functional) +
      "</div>" +
      ((sa.missing || []).length
        ? '<p class="rn-muted rn-sh-gap-note">Belum melapor: ' + esc(sa.missing.join(", ")) + ".</p>"
        : "");
    if (window.RNIconFill) window.RNIconFill(el);
  }

  function renderCheckinOut(c) {
    var el = $("#checkinOut");
    el.innerHTML =
      '<div class="rn-sh-checkinout-row"><span>Check-in</span><b class="rn-in">+' + fmt(c.checkin_people) + '</b><small>' + c.checkin_households + ' keluarga</small></div>' +
      '<div class="rn-sh-checkinout-row"><span>Check-out</span><b class="rn-out">-' + fmt(c.checkout_people) + '</b><small>' + c.checkout_households + ' keluarga</small></div>' +
      '<div class="rn-sh-checkinout-row"><span>Perpindahan Shelter</span><b>' + fmt(c.moved_people) + '</b><small>' + c.moved_households + ' keluarga</small></div>';
  }

  function renderKelompokRentan(rows) {
    var body = $("#kelompokRentanBody");
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="4"><em class="rn-muted">Belum ada data kelompok rentan.</em></td></tr>';
      return;
    }
    body.innerHTML = rows
      .map(function (r) {
        return (
          "<tr><td>" + esc(r.label) + "</td><td>" + fmt(r.jumlah) + "</td><td>" + r.pct + "%</td><td>" + esc(r.lokasi_terbanyak) + "</td></tr>"
        );
      })
      .join("");
  }

  function renderPeringatan(rows) {
    var el = $("#peringatanList");
    if (!rows.length) {
      el.innerHTML = '<article class="event-card"><div class="event-main"><div><h4>Aman</h4><p>Tidak ada peringatan keselamatan saat ini.</p></div></div></article>';
      return;
    }
    el.innerHTML = rows
      .map(function (r) {
        return (
          '<a class="event-card rn-sh-alert" href="' + esc(r.href) + '"><div class="event-main"><div><h4>⚠ ' + esc(r.title) + "</h4><p>" + esc(r.sub) + "</p></div>" +
          '<div class="chips"><span class="chip ' + (r.level === "critical" ? "danger" : "warning") + '">' +
          (r.level === "critical" ? "Penting" : "Perhatian") + "</span></div></div></a>"
        );
      })
      .join("");
  }

  var PLACEHOLDER_ICONS = ["🏕️", "🧺", "💧"];

  function renderBukti(rows, uploadHref) {
    var el = $("#buktiGrid");
    var real = rows
      .map(function (r) {
        var url = r.evidence_url || r.file_url || "";
        var cap = String(r.evidence_caption || r.caption || r.title || "Bukti shelter")
          .replace(/^\s*\[[^\]]+\]\s*/, "");
        var meta = [r.location_text, r.reporter_name || r.uploader].filter(Boolean).join(" · ");
        return (
          '<a class="rn-bukti-thumb" href="' + esc(url) + '" target="_blank" rel="noopener"' +
          ' data-caption="' + esc(cap) + '" data-meta="' + esc(meta) + '">' +
          '<img src="' + esc(url) + '" alt="' + esc(cap) + '" loading="lazy"></a>'
        );
      })
      .join("");

    var placeholders = "";
    if (!rows.length) {
      placeholders = PLACEHOLDER_ICONS.map(function (icon) {
        return (
          '<div class="rn-dp-photo-placeholder" title="Simulasi — belum ada foto asli">' +
          "<span>" + icon + "</span><small>Simulasi</small></div>"
        );
      }).join("");
    }

    var upload = '<a class="rn-dp-upload-tile" href="' + esc(uploadHref || "#") + '"><span>＋</span>Unggah Foto</a>';
    el.innerHTML = real + placeholders + upload;
  }

  async function loadBoard() {
    statusMsg("Memuat dashboard shelter…");
    var eventId = getEventId();
    // ?id= -> this shelter's own workspace; no id -> all shelters of the event
    var scopeId = new URLSearchParams(window.location.search).get("id") || "";
    var args = { disaster_event: eventId };
    if (scopeId) args.posko = scopeId;
    var data = await window.RN_FRAPPE.call(BOARD_METHOD, args);
    BOARD_CACHE = data;

    $("#shelterUpdated").textContent = "Shelter · Diperbarui " + String(data.generated_at || "").slice(11, 16);

    renderKpi(data.totals || {});
    renderDaftarShelter(data.daftar_shelter || []);
    renderOkupansiDonut(data.kapasitas_okupansi || { terisi: 0, tersedia: 0, kapasitas_max: 0, pct: 0 });
    renderKebutuhanDasar(data.kebutuhan_dasar || []);
    renderSanitasiAir(data.totals || {}, data.sanitasi_air);
    renderCheckinOut(data.checkin_checkout || { checkin_people: 0, checkin_households: 0, checkout_people: 0, checkout_households: 0, moved_people: 0, moved_households: 0 });
    renderKelompokRentan(data.kelompok_rentan || []);
    renderPeringatan(data.peringatan || []);
    renderAkomodasiRelawan(data.akomodasi_relawan || []);
    var akPanel = $("#akomodasiRelawanBody") && $("#akomodasiRelawanBody").closest(".panel");
    if (akPanel) akPanel.hidden = !!data.scope_posko;

    var evidenceHref =
      "evidence.html?event=" + encodeURIComponent(data.disaster_event || "") + "&object_type=shelter";
    renderBukti(data.bukti || [], evidenceHref);
    var seeAll = $("#evidenceSeeAll");
    if (seeAll) seeAll.href = evidenceHref;

    statusMsg("Dimuat pukul " + String(data.generated_at || "").slice(11, 16));
    var st = document.getElementById("shelterStatus");
    if (st) {
      var allHref = "shelter-detail.html?event=" + encodeURIComponent(data.disaster_event || eventId || "");
      var name = (data.daftar_shelter && data.daftar_shelter[0] && (data.daftar_shelter[0].title)) || scopeId;
      st.insertAdjacentHTML("beforeend", scopeId
        ? ' · Data shelter ini saja (' + esc(safe(name)) + '). <a href="' + esc(allHref) + '">Semua shelter di bencana ini →</a>'
        : " · Ringkasan semua shelter di bencana ini.");
    }
  }

  /* ---------- legacy per-posko panels (unchanged behaviour) ---------- */

  function card(title, body, chip) {
    return (
      '<article class="event-card"><div class="event-main"><div><h4>' + esc(safe(title)) + "</h4><p>" + body + "</p></div>" +
      '<div class="chips">' + (chip ? '<span class="chip warning">' + esc(safe(chip)) + "</span>" : "") + "</div></div></article>"
    );
  }

  function latestOccupancy(items) { return items && items.length ? items[0] : null; }

  function renderLegacyOccupancies(items) {
    var el = document.getElementById("shelterOccupancies");
    if (!el) return;
    document.getElementById("occLegacyCount").textContent = items.length;
    el.innerHTML = items.length
      ? items.map(function (o) {
          return card(
            o.shelter_name,
            "Occupancy: " + safe(o.current_occupancy) + "/" + safe(o.capacity_total) + "<br>" +
              "Families: " + safe(o.families_count) + "<br>" +
              "Children: " + safe(o.children_count) + " · Elderly: " + safe(o.elderly_count) + " · Disabled: " + safe(o.disability_count),
            o.verification_status
          );
        }).join("")
      : card("Belum ada occupancy", "Catat data hunian shelter.", "empty");
  }

  function renderLegacyNeeds(items) {
    var el = document.getElementById("shelterNeeds");
    if (!el) return;
    el.innerHTML = items.length
      ? items.map(function (n) {
          return card(
            n.item_name,
            "Kebutuhan: " + safe(n.quantity_needed) + " " + safe(n.unit) + "<br>Prioritas: " + safe(n.priority) + "<br>Sebelum: " + safe(window.RNUI && RNUI.niceTime ? RNUI.niceTime(n.needed_before) : n.needed_before),
            (window.RNUI && RNUI.statusLabel ? RNUI.statusLabel(n.need_status) : n.need_status)
          );
        }).join("")
      : card("Belum ada kebutuhan shelter", "Tambahkan kebutuhan shelter.", "empty");
  }

  function renderLegacyStock(items) {
    var el = document.getElementById("shelterStock");
    if (!el) return;
    el.innerHTML = items.length
      ? items.map(function (s) { return card(s.item_name, "Stok saat ini: <b>" + safe(s.quantity) + "</b> " + safe(s.unit), (window.RNUI && RNUI.statusLabel ? RNUI.statusLabel(s.stock_state) : s.stock_state)); }).join("")
      : card("Belum ada stok shelter", "Belum ada Stock Observation.", "empty");
  }

  function renderLegacyFlows(items) {
    var el = document.getElementById("shelterFlows");
    if (!el) return;
    el.innerHTML = items.length
      ? items.map(function (f) { return card(rowId(f), "Item: " + safe(f.item_name) + "<br>Source: " + safe(f.source_posko) + "<br>ETA: " + safe(f.eta_final), (window.RNUI && RNUI.statusLabel ? RNUI.statusLabel(f.flow_status) : f.flow_status)); }).join("")
      : card("Belum ada distribution flow", "Belum ada distribusi menuju shelter.", "empty");
  }

  async function loadLegacy() {
    var poskoId = getShelterPoskoId();
    var results = await Promise.all([
      window.RN_FRAPPE.call("rescue_net.api_shelter.dashboard", { posko: poskoId }),
      window.RN_FRAPPE.call("rescue_net.api_logistics.dashboard", { posko: poskoId }),
    ]);
    var shelter = results[0] || {};
    var logistics = results[1] || {};
    var posko = (shelter.poskos && shelter.poskos[0]) || (logistics.poskos && logistics.poskos[0]) || { name: poskoId };

    SHELTER_CONTEXT_CACHE = {
      posko: posko,
      occupancies: shelter.occupancies || [],
      households: shelter.households || [],
      needs: shelter.needs || [],
      stocks: logistics.stocks || [],
      flows: logistics.flows || [],
    };

    renderLegacyOccupancies(SHELTER_CONTEXT_CACHE.occupancies);
    renderLegacyNeeds(SHELTER_CONTEXT_CACHE.needs);
    renderLegacyStock(SHELTER_CONTEXT_CACHE.stocks);
    renderLegacyFlows(SHELTER_CONTEXT_CACHE.flows);

    var form = document.getElementById("occupancyForm");
    if (form && form.posko_id) form.posko_id.value = poskoId;
  }

  // Owner 14 Des 2026 (temuan simulasi): pesan hasil simpan di samping tombol, berbahasa Indonesia, tanpa awalan teknis.
  function rnPesanGagal(err) {
    var t = String((err && err.message) || err || "");
    if (!t || /^Frappe HTTP/.test(t)) { try { t = JSON.parse(JSON.parse((err.payload || {})._server_messages)[0]).message || t; } catch (_) {} }
    t = t.replace(/frappe\.exceptions\.\w+:\s*/g, "").replace(/dateutil\.parser\.\S+:\s*Unknown string format:.*/, "format tanggal-jam tidak dikenali");
    return "Gagal menyimpan: " + (t || "periksa koneksi lalu coba lagi.");
  }
  function rnJam(v) { v = String(v || "").trim(); return v ? v.replace("T", " ") + (v.length === 16 ? ":00" : "") : ""; }
  async function rnSimpan(form, msgId, kerja, okText) {
    var msg = document.getElementById(msgId), btn = form.querySelector("button[type=submit]");
    function say(t, bad) { if (msg) { msg.textContent = t; msg.style.color = bad ? "var(--red, #c0392b)" : ""; } }
    if (btn) btn.disabled = true; say("Menyimpan…");
    try { await kerja(); } catch (err) { say(rnPesanGagal(err), true); if (btn) btn.disabled = false; return false; }
    if (btn) btn.disabled = false; say(okText); return true;
  }

  function setupOccupancyForm() {
    var form = document.getElementById("occupancyForm");
    if (!form) return;
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var ok = await rnSimpan(form, "occMsg", function () { return window.RN_FRAPPE.call("rescue_net.api_shelter.create_occupancy", {
        posko: form.posko_id.value.trim(),
        shelter_name: form.shelter_name.value.trim(),
        capacity_total: Number(form.capacity_total.value || 0),
        current_occupancy: Number(form.current_occupancy.value || 0),
        families_count: Number(form.families_count.value || 0),
        children_count: Number(form.children_count.value || 0),
        elderly_count: Number(form.elderly_count.value || 0),
        disability_count: Number(form.disabled_count.value || 0),
        female_count: form.female_count && form.female_count.value !== "" ? Number(form.female_count.value) : null,
        male_count: form.male_count && form.male_count.value !== "" ? Number(form.male_count.value) : null,
        toilet_total: form.toilet_total && form.toilet_total.value !== "" ? Number(form.toilet_total.value) : null,
        toilet_functional: form.toilet_functional && form.toilet_functional.value !== "" ? Number(form.toilet_functional.value) : null,
        water_point_total: form.water_point_total && form.water_point_total.value !== "" ? Number(form.water_point_total.value) : null,
        water_point_functional: form.water_point_functional && form.water_point_functional.value !== "" ? Number(form.water_point_functional.value) : null,
      }, { method: "POST" }); }, "Okupansi pengungsian tersimpan.");
      if (ok) await refreshAll();
    });
  }

  function setupNeedForm() {
    var form = document.getElementById("needForm");
    if (!form) return;
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var ok = await rnSimpan(form, "shelterNeedMsg", function () { return window.RN_FRAPPE.call("rescue_net.api_shelter.create_need", {
        posko: getShelterPoskoId(),
        item_name: form.item_name.value.trim(),
        quantity_mode: "exact",
        quantity_needed: Number(form.quantity_needed.value || 0),
        unit: form.unit.value.trim(),
        priority: form.priority.value,
        needed_before: rnJam(form.needed_before.value) || null,
        notes: form.notes.value.trim(),
      }, { method: "POST" }); }, "Kebutuhan pengungsian tersimpan.");
      if (ok) { form.reset(); await refreshAll(); }
    });
  }

  async function refreshAll() {
    await Promise.all([
      loadBoard().catch(function (err) { statusMsg("Gagal memuat dashboard: " + err.message); }),
      loadLegacy().catch(function (err) { console.error("[shelter-detail legacy]", err); }),
    ]);
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!window.RN_FRAPPE) {
      statusMsg("Frappe client tidak tersedia.");
      return;
    }

    setupDrill();
    setupOccupancyForm();
    setupNeedForm();

    var btn = document.getElementById("refreshShelter");
    if (btn) btn.addEventListener("click", function () { refreshAll(); });

    refreshAll();
  });
})();
