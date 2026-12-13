/* ============================================================
 * New dashboard (matches manajemen relawan.png): calls
 * rescue_net.api_volunteer.volunteer_board (guest, event-wide).
 * The legacy per-posko panels below (Ringkasan/Daftar Relawan
 * mentah/Assignments, the 2 forms) keep calling
 * api_volunteer.dashboard / create_profile / create_assignment
 * unchanged.
 * ============================================================ */
(function () {
  "use strict";

  var BOARD_METHOD = "rescue_net.api_volunteer.volunteer_board";
  var BOARD_CACHE = null;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  function esc(s) { return window.RNUI.esc(s); }
  function fmt(n) { return window.RNUI.fmt(n); }
  function getEventId() { return window.RNUI.eventId(); }

  function statusPillClass(status) {
    if (status === "unavailable" || status === "off_duty") return "";
    if (status === "assigned") return "warning";
    if (status === "available") return "ok";
    return "";
  }

  var STATUS_LABEL = { available: "Available", assigned: "Bertugas", limited: "Terbatas", unavailable: "Tidak Aktif", off_duty: "Istirahat" };

  function initials(name) {
    return String(name || "?").split(/\s+/).map(function (w) { return w.charAt(0); }).join("").slice(0, 2).toUpperCase();
  }
  /* raw skill tags ("field_assessment", "4x4_transport") shown as words */
  function skillLabel(s) {
    var t = String(s || "").replace(/_/g, " ").trim();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function durasiLabel(d) {
    return String(d || "-").replace(/\bhours?\b/i, "jam").replace(/\bdays?\b/i, "hari");
  }

  /* category labels come from api_volunteer filter_keterampilan */
  var JENIS_ICON = { "Evakuasi": "alert-triangle", "Medis": "cross", "Dapur & Logistik": "utensils", "Search & Found": "search",
    "Pickup & Transport": "truck", "Komunikasi": "radio", "Shelter": "tent" };

  var DRILL_TITLES = {
    terdaftar: "Relawan Terdaftar", available: "Available Hari Ini",
    bertugas: "Sedang Bertugas", butuh: "Butuh Penugasan", fatigue: "Fatigue Risk",
  };
  var DRILL_FIELD = {
    terdaftar: "terdaftar_items", available: "available_items",
    bertugas: "bertugas_items", butuh: "butuh_items", fatigue: "fatigue_items",
  };

  function drillItemsHtml(items) {
    if (!items || !items.length) return '<p class="rn-muted">Tidak ada data untuk ditampilkan.</p>';
    return items.map(function (it) {
      var inner =
        "<span><b>" + esc(it.title) + "</b><small>" + esc(it.sub || "") + "</small></span>" +
        (it.href ? '<span class="rn-ba-ditem-go">→</span>' : "");
      return it.href
        ? '<a class="rn-ba-ditem" href="' + esc(it.href) + '">' + inner + "</a>"
        : '<div class="rn-ba-ditem" style="cursor:default">' + inner + "</div>";
    }).join("");
  }

  function openDrill(kind) {
    if (!BOARD_CACHE) return;
    var items = ((BOARD_CACHE.kpi_items || {})[DRILL_FIELD[kind]]) || [];
    $("#relawanDrillTitle").textContent = DRILL_TITLES[kind] || kind;
    $("#relawanDrillSub").textContent = items.length + " item";
    $("#relawanDrillBody").innerHTML = drillItemsHtml(items);
    $("#relawanDrill").hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeDrill() { $("#relawanDrill").hidden = true; document.body.style.overflow = ""; }

  function renderKpi(t) {
    $("#kpiTerdaftar").textContent = fmt(t.terdaftar);
    $("#kpiAvailable").textContent = fmt(t.available_hari_ini);
    $("#kpiBertugas").textContent = fmt(t.sedang_bertugas);
    $("#kpiButuh").textContent = fmt(t.butuh_penugasan);
    $("#kpiFatigue").textContent = fmt(t.fatigue_risk);
  }

  /* owner 2026-11-01: filters for the two lists (bencana, kesediaan waktu, keahlian, cari) */
  var FILTER = { dari: "", sampai: "", skill: "", q: "" };
  // owner 2026-11-02: date range — a volunteer matches when their available dates overlap the range;
  // volunteers who have not filled in dates are left out while a range is set
  function matchesDates(r) {
    if (!FILTER.dari && !FILTER.sampai) return true;
    if (!r.tersedia_dari && !r.tersedia_sampai) return false;
    var from = r.tersedia_dari || "0000-01-01", until = r.tersedia_sampai || "9999-12-31";
    if (FILTER.dari && until < FILTER.dari) return false;
    if (FILTER.sampai && from > FILTER.sampai) return false;
    return true;
  }
  function matches(r) {
    if (!matchesDates(r)) return false;
    if (FILTER.skill) {   // typed freely: any skill / tag / main skill containing the text
      var sk = ((r.skills || []).join(" ") + " " + (r.main_skill || "")).toLowerCase();
      if (sk.indexOf(FILTER.skill) === -1) return false;
    }
    if (FILTER.q) {
      var hay = [r.volunteer_name, r.organisasi, r.lokasi, r.posko_ditempatkan, r.jadwal_tersedia, r.peralatan,
        (r.skills || []).join(" ")].join(" ").toLowerCase();
      if (hay.indexOf(FILTER.q) === -1) return false;
    }
    return true;
  }
  function uniq(list) { return list.filter(function (v, i) { return v && list.indexOf(v) === i; }).sort(); }
  function buildFilters(data) {
    var all = (data.relawan_tersedia || []).concat(data.relawan_ditempatkan || []);
    var dl = $("#fSkillList");
    if (dl) dl.innerHTML = uniq([].concat.apply([], all.map(function (r) { return (r.skills || []).map(skillLabel); })))
      .map(function (v) { return '<option value="' + esc(v) + '">'; }).join("");
  }
  function applyFilters() {
    if (!BOARD_CACHE) return;
    var note = $("#fNote");
    if (note) note.hidden = !(FILTER.dari || FILTER.sampai);
    renderTersedia((BOARD_CACHE.relawan_tersedia || []).filter(matches), (BOARD_CACHE.relawan_tersedia || []).length);
    renderDitempatkan((BOARD_CACHE.relawan_ditempatkan || []).filter(matches), (BOARD_CACHE.relawan_ditempatkan || []).length);
  }
  async function setupFilters() {
    var fd = $("#fDari"), fu = $("#fSampai"), fs = $("#fSkill"), q = $("#relawanSearch"), fb = $("#fBencana");
    if (fd) fd.addEventListener("change", function () { FILTER.dari = fd.value; applyFilters(); });
    if (fu) fu.addEventListener("change", function () { FILTER.sampai = fu.value; applyFilters(); });
    if (fs) fs.addEventListener("input", function () { FILTER.skill = fs.value.trim().toLowerCase(); applyFilters(); });
    if (q) q.addEventListener("input", function () { FILTER.q = q.value.trim().toLowerCase(); applyFilters(); });
    if (!fb) return;
    fb.addEventListener("change", function () {
      var u = new URL(location.href);
      u.searchParams.set("event", fb.value);
      history.replaceState(null, "", u);
      loadBoard().catch(function (err) { console.error("[relawan board]", err); });
    });
    try {
      var r = await window.RN_FRAPPE.call("rescue_net.api_events.disasters", { limit: 100 });
      var cur = getEventId();
      var bare = function (n) { return String(n || "").replace(/^disaster_events:/, ""); };
      cur = bare(cur);
      var list = ((r && r.disasters) || []).map(function (d) { return { name: bare(d.name), title: d.title }; });
      if (!list.some(function (d) { return d.name === cur; })) list.unshift({ name: cur, title: cur });
      fb.innerHTML = list.map(function (d) {
        return '<option value="' + esc(d.name) + '"' + (d.name === cur ? " selected" : "") + ">" + esc(d.title || d.name) + "</option>";
      }).join("");
    } catch (e) { fb.innerHTML = '<option value="' + esc(getEventId()) + '">' + esc(getEventId()) + "</option>"; }
  }

  function renderJenisRelawan(rows) {
    var el = $("#jenisRelawan");
    if (!rows.length) { el.innerHTML = '<p class="rn-muted">Belum ada data.</p>'; return; }
    el.innerHTML = rows.map(function (r) {
      return '<div class="rn-rw-jenis-tile"><span class="rn-rw-tile-icon" data-icon="' + (JENIS_ICON[r.label] || "users") + '"></span><b>' + fmt(r.count) + "</b><span>" + esc(r.label) + "</span></div>";
    }).join("");
    if (window.RNIconFill) window.RNIconFill();
  }

  function renderKebutuhan(rows, jenis) {
    var el = $("#kebutuhanRelawan");
    if (!el) return;
    var avail = (jenis || []).map(function (j) { return esc(j.label) + " <b>" + fmt(j.count) + "</b>"; }).join(" · ");
    // tanggal = {date_from, date_to} dari server; kebutuhan identik (bidang+lokasi+tanggal) digabung.
    var tgl = function (t) {
      if (!t || typeof t !== "object") return t || "";
      var nice = function (d) { return d ? (window.RNUI && RNUI.niceTime ? RNUI.niceTime(String(d)) : String(d)) : ""; };
      var a = nice(t.date_from), b = nice(t.date_to);
      return a && b && a !== b ? a + " – " + b : (a || b);
    };
    var merged = [], seen = {};
    rows.forEach(function (k) {
      var key = [String(k.bidang || "").trim().toLowerCase(), k.lokasi || "", tgl(k.tanggal)].join("|");
      if (seen[key]) { seen[key].dibutuhkan = (Number(seen[key].dibutuhkan) || 0) + (Number(k.dibutuhkan) || 0); return; }
      seen[key] = { bidang: k.bidang, dibutuhkan: Number(k.dibutuhkan) || 0, tersedia: k.tersedia, lokasi: k.lokasi, tanggal: tgl(k.tanggal) };
      merged.push(seen[key]);
    });
    rows = merged;
    el.innerHTML = (rows.length ? rows.map(function (k) {
      var kurang = Math.max((Number(k.dibutuhkan) || 0) - (Number(k.tersedia) || 0), 0);
      return '<div class="rs-opt"><div><b>' + esc(k.bidang || "Relawan") + "</b> — dibutuhkan <b>" + fmt(k.dibutuhkan) + "</b>, tersedia <b>" + fmt(k.tersedia) + "</b>" +
        (kurang ? ' <span class="chip warning">kurang ' + fmt(kurang) + "</span>" : ' <span class="chip good">cukup</span>') +
        "<br><small>" + esc([k.lokasi, k.tanggal].filter(Boolean).join(" · ")) + "</small></div></div>";
    }).join("") : '<p class="rn-muted">Belum ada kebutuhan relawan terbuka untuk bencana ini.</p>') +
      (avail ? '<p class="rn-muted" style="margin-top:8px">Relawan tersedia per bidang: ' + avail + "</p>" : "");
  }

  function renderSafety(ak) {
    $("#safetyBeds").textContent = fmt(ak.tempat_tidur_tersedia);
    $("#safetyOccupants").textContent = fmt(ak.relawan_menginap);
    $("#safetyOccupantsPct").textContent = ak.tempat_tidur_tersedia
      ? Math.round((100 * ak.relawan_menginap) / ak.tempat_tidur_tersedia) + "% kapasitas"
      : "-";
    $("#safetyPoints").textContent = fmt(ak.titik_aman);
    $("#safetyBriefingCount").textContent = fmt(ak.briefing_hari_ini);

    var el = $("#safetyBriefingList");
    if (!ak.briefing_list || !ak.briefing_list.length) {
      el.innerHTML = '<article class="event-card"><div class="event-main"><div><h4>Tidak ada briefing hari ini</h4></div></div></article>';
      return;
    }
    el.innerHTML = ak.briefing_list.map(function (b) {
      return (
        '<article class="event-card"><div class="event-main"><div><h4>' + esc(b.title) + "</h4><p>" + esc(b.waktu) + " · " + esc(b.lokasi) + "</p></div>" +
        '<div class="chips"><span class="chip ' + (b.status === "completed" ? "ok" : "") + '">' + esc(b.status) + "</span></div></div></article>"
      );
    }).join("");
  }

  function setupRegisterModal() {
    var openBtn = $("#openRegisterBtn");
    var modal = $("#registerModal");
    if (!openBtn || !modal) return;

    openBtn.addEventListener("click", function () {
      modal.hidden = false;
      document.body.style.overflow = "hidden";
    });
    modal.querySelectorAll("[data-close-register]").forEach(function (el) {
      el.addEventListener("click", function () {
        modal.hidden = true;
        document.body.style.overflow = "";
      });
    });

    var form = $("#registerVolunteerForm");
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var msg = $("#registerMsg");
      msg.textContent = "Mendaftarkan…";
      try {
        var fd = new FormData(form);
        var res = await window.RN_FRAPPE.call(
          "rescue_net.api_volunteer.register_volunteer",
          {
            volunteer_name: fd.get("volunteer_name"),
            contact: fd.get("contact"),
            disaster_event: getEventId(),
            skill_category: fd.get("skill_category"),
            skill_tags: fd.get("skill_tags"),
            duration_available: fd.get("duration_available"),
            current_location: fd.get("current_location"),
            preferences: fd.get("preferences"),
            equipment_owned: fd.get("equipment_owned"),
            needs_transport: form.needs_transport.checked ? 1 : 0,
            notes: fd.get("notes"),
          },
          { method: "POST" }
        );
        msg.textContent = (res && res.message) || "Pendaftaran berhasil.";
        form.reset();
        await loadBoard();
        setTimeout(function () {
          modal.hidden = true;
          document.body.style.overflow = "";
          msg.textContent = "";
        }, 1800);
      } catch (err) {
        msg.textContent = "Gagal: " + (err && err.message || err);
      }
    });
  }

  /* Relawan Tersedia / Ditempatkan (owner 2026-10-25) */
  function yes(v) { return v && v !== "-"; }
  var VEHICLE = { motor: "Motor", mobil: "Mobil", truck: "Truk", lainnya: "Lainnya" };
  function vehicle(v) { return VEHICLE[v] || v; }
  function placeLines(r) {
    var kend = (r.kendaraan || []).map(function (k) {
      return (k.arah === "pulang" ? "↩ " : "🚚 ") + (k.nama || "-") + (k.tanggal ? " (" + k.tanggal + ")" : "");
    }).join(", ");
    return [
      yes(r.bertugas_di) ? "<div><span>Bertugas di</span><b>📍 " + esc(r.bertugas_di) + "</b></div>" : "",
      yes(r.menginap_di) ? "<div><span>Menginap di</span><b>⛺ " + esc(r.menginap_di) + "</b></div>" : "",
      kend ? "<div><span>Ikut armada</span><b>" + esc(kend) + "</b></div>" : "",
    ].join("");
  }
  function placeSub(r) {
    var bits = [];
    if (yes(r.menginap_di)) bits.push("⛺ " + r.menginap_di);
    if ((r.kendaraan || []).length) bits.push("🚚 " + (r.kendaraan[0].nama || "armada"));
    return bits.join(" · ");
  }
  function readyLines(r) {
    return [ placeLines(r),
      yes(r.jadwal_tersedia) ? "<div><span>Jadwal</span><b>" + esc(r.jadwal_tersedia) + "</b></div>" : "",
      (r.tersedia_dari || r.tersedia_sampai) ? "<div><span>Tersedia</span><b>" + esc((r.tersedia_dari || "…") + " s/d " + (r.tersedia_sampai || "…")) + "</b></div>" : "",
      yes(r.kendaraan_bawaan) ? "<div><span>Kendaraan</span><b>" + esc(vehicle(r.kendaraan_bawaan)) + "</b></div>" : "",
      yes(r.area_layanan) ? "<div><span>Area layanan</span><b>" + esc(r.area_layanan) + "</b></div>" : "",
      yes(r.peralatan) ? "<div><span>Peralatan</span><b>" + esc(r.peralatan) + "</b></div>" : "",
      yes(r.preferensi) ? "<div><span>Preferensi</span><b>" + esc(r.preferensi) + "</b></div>" : "",
    ].join("");
  }
  function waLink(n) {
    var d = String(n || "").replace(/[^\d]/g, "");
    if (d.indexOf("0") === 0) d = "62" + d.slice(1);
    return d ? "https://wa.me/" + d : "";
  }
  function personHead(r) {
    // owner 2026-11-13: nama tampil untuk publik; nomor HP hanya setelah login
    var guest = BOARD_CACHE && BOARD_CACHE.logged_in === false;
    var contact = r.kontak
      ? '<div class="rn-rw-contact"><a href="tel:' + esc(String(r.kontak).replace(/[^\d+]/g, "")) + '">' + esc(r.kontak) + "</a>" +
        (waLink(r.kontak) ? ' <a class="chip good" target="_blank" rel="noopener" href="' + esc(waLink(r.kontak)) + '">WhatsApp</a>' : "") + "</div>"
      : (guest ? '<div class="rn-rw-contact rn-muted"><a href="auth.html?next=' + encodeURIComponent(location.pathname + location.search) +
          '">Login</a> untuk melihat nomor HP</div>' : "");
    return '<div class="rn-rw-card-head"><span class="rn-rw-avatar">' + esc(initials(r.volunteer_name)) + "</span>" +
      "<div><b>" + esc(r.volunteer_name) + '</b><small class="rn-muted">' + esc(r.organisasi) +
      (yes(r.lokasi) ? " · " + esc(r.lokasi) : "") + "</small>" + contact + "</div></div>";
  }
  /* one line per volunteer; click opens the detail (owner 2026-11-01) */
  function rowLine(r, sub, chips) {
    var skill = (r.skills || [])[0];
    return '<summary class="rn-rw-line"><span class="rn-rw-avatar">' + esc(initials(r.volunteer_name)) + "</span>" +
      '<b class="rn-rw-line-name">' + esc(r.volunteer_name) + "</b>" +
      (skill ? '<span class="chip rn-rw-skill">' + esc(skillLabel(skill)) + "</span>" : "") +
      '<span class="rn-rw-line-sub rn-muted">' + esc(sub || "") + "</span>" + (chips || "") + "</summary>";
  }
  function countText(shown, total, word) {
    return (shown === total ? total : shown + " dari " + total) + " " + word;
  }
  function renderTersedia(rows, total) {
    var el = $("#relawanTersedia");
    if (!el) return;
    $("#tersediaCount").textContent = countText(rows.length, total == null ? rows.length : total, "siap ditempatkan");
    el.innerHTML = rows.length ? rows.map(function (r) {
      var flags = (r.butuh_jemput ? '<span class="chip warning">Butuh dijemput</span>' : "") +
        (r.butuh_transport ? '<span class="chip warning">Butuh transport</span>' : "") +
        (yes(r.kendaraan_bawaan) ? '<span class="chip good">Bawa kendaraan</span>' : "");
      var sub = [yes(r.lokasi) ? r.lokasi : "", yes(r.durasi) ? durasiLabel(r.durasi) : "", placeSub(r)].filter(Boolean).join(" · ");
      return '<details class="rn-rw-item">' + rowLine(r, sub) + '<div class="rn-rw-item-body">' + personHead(r) +
        '<div class="rn-rw-card-tags">' + (r.skills || []).map(function (s) {
          return '<span class="chip rn-rw-skill">' + esc(skillLabel(s)) + "</span>"; }).join("") + flags + "</div>" +
        '<div class="rn-rw-card-dl">' + readyLines(r) +
          (yes(r.durasi) ? "<div><span>Durasi</span><b>" + esc(durasiLabel(r.durasi)) + "</b></div>" : "") + "</div></div></details>";
    }).join("") : '<p class="rn-muted">' + (total ? "Tidak ada relawan yang cocok dengan filter." : "Belum ada relawan yang tersedia di bencana ini.") + "</p>";
  }
  var TASK_LABEL = { planned: "Menunggu konfirmasi", accepted: "Diterima", checked_in: "Check-in",
    in_progress: "Berjalan", completed: "Selesai", cancelled: "Batal" };
  function renderDitempatkan(rows, total) {
    var el = $("#relawanDitempatkan");
    if (!el) return;
    $("#ditempatkanCount").textContent = countText(rows.length, total == null ? rows.length : total, "sedang bertugas");
    el.innerHTML = rows.length ? rows.map(function (r) {
      var tasks = (r.penugasan || []).map(function (a) {
        return "<li><b>" + esc(a.task_title || "Tugas") + "</b>" + (a.posko ? ' <small class="rn-muted">' + esc(a.posko) + "</small>" : "") +
          ' <span class="chip ' + (/progress|checked/.test(a.assignment_status || "") ? "good" : "neutral") + '">' +
          esc(TASK_LABEL[a.assignment_status] || a.assignment_status || "-") + "</span></li>";
      }).join("");
      return '<details class="rn-rw-item">' + rowLine(r, ["📍 " + (r.posko_ditempatkan || r.bertugas_di || "-"), placeSub(r)].filter(Boolean).join(" · ")) + '<div class="rn-rw-item-body">' + personHead(r) +
        '<div class="rn-rw-card-tags">' + (r.skills || []).map(function (s) {
          return '<span class="chip rn-rw-skill">' + esc(skillLabel(s)) + "</span>"; }).join("") + "</div>" +
        '<div class="rn-rw-card-dl"><div><span>Ditempatkan di</span><b>' + esc(r.posko_ditempatkan) + "</b></div>" + readyLines(r) +
          (yes(r.durasi) ? "<div><span>Durasi</span><b>" + esc(durasiLabel(r.durasi)) + "</b></div>" : "") + "</div>" +
        (tasks ? '<ul class="rn-rw-tasks">' + tasks + "</ul>" : '<p class="rn-muted">Belum ada tugas tercatat.</p>') + "</div></details>";
    }).join("") : '<p class="rn-muted">' + (total ? "Tidak ada relawan yang cocok dengan filter." : "Belum ada relawan yang ditempatkan di bencana ini.") + "</p>";
  }

  function renderPapan(rows) {
    $("#papanCount").textContent = rows.length + " tugas menunggu konfirmasi";
    var el = $("#papanPenugasan");
    if (!rows.length) {
      el.innerHTML = '<article class="event-card"><div class="event-main"><div><h4>Tidak ada tugas menunggu</h4><p>Semua assignment sudah diterima/berjalan.</p></div></div></article>';
      return;
    }
    el.innerHTML = rows.map(function (r) {
      var badge = r.priority === "critical" || r.priority === "urgent" ? "danger" : "";
      return (
        '<a class="event-card rn-sh-alert" href="' + esc(r.href) + '"><div class="event-main"><div><h4>' + esc(r.task_title) + "</h4>" +
        "<p>" + esc(r.posko) + " · menunggu konfirmasi: <b>" + esc(r.volunteer_name) + "</b></p></div>" +
        '<div class="chips"><span class="chip ' + badge + '">' + esc(r.priority) + "</span></div></div></a>"
      );
    }).join("");
  }

  async function loadBoard() {
    var data = await window.RN_FRAPPE.call(BOARD_METHOD, { disaster_event: getEventId() });
    BOARD_CACHE = data;
    $("#relawanUpdated").textContent = "Diperbarui " + String(data.generated_at || "").slice(11, 16);
    renderKpi(data.totals || {});
    buildFilters(data);
    applyFilters();
    renderJenisRelawan(data.jenis_relawan || []);
    renderKebutuhan(data.kebutuhan_relawan || [], data.jenis_relawan || []);
    renderPapan(data.papan_penugasan || []);
    renderSafety(data.akomodasi_keselamatan || { tempat_tidur_tersedia: 0, relawan_menginap: 0, titik_aman: 0, briefing_hari_ini: 0, briefing_list: [] });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!window.RN_FRAPPE) return;
    document.querySelectorAll(".rn-rw-kpi .rn-kpi-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var kind = btn.getAttribute("data-kpi");
        // Available / Bertugas -> the detailed panels below
        var panel = { available: "#panelTersedia", bertugas: "#panelDitempatkan" }[kind];
        if (panel && $(panel)) { $(panel).scrollIntoView({ behavior: "smooth", block: "start" }); return; }
        openDrill(kind);
      });
    });
    document.querySelectorAll("#relawanDrill [data-close]").forEach(function (el) { el.addEventListener("click", closeDrill); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeDrill(); });
    setupFilters();
    setupRegisterModal();
    loadBoard().catch(function (err) { console.error("[relawan board]", err); });
  });
})();

const RELAWAN_DEFAULT_POSKO =
  new URLSearchParams(
    location.search
  ).get("posko") ||
  "posko-sim-logistik";


function safe(v) {
  return (
    v === null ||
    v === undefined ||
    v === ""
  )
    ? "n/a"
    : v;
}


function statusMsg(msg) {
  const el =
    document.querySelector(
      "[data-relawan-status]"
    ) ||
    document.getElementById(
      "relawanStatus"
    );

  if (el) {
    el.textContent = msg;
  }
}


function card(
  title,
  body,
  chip = ""
) {
  return `
    <article class="event-card">
      <div class="event-main">
        <div>
          <h4>${safe(title)}</h4>
          <p>${body}</p>
        </div>

        <div class="chips">
          ${
            chip
              ? `<span class="chip warning">${safe(chip)}</span>`
              : ""
          }
        </div>
      </div>
    </article>
  `;
}


function renderSummary(ctx) {
  const target =
    document.querySelector(
      "[data-relawan-summary]"
    ) ||
    document.getElementById(
      "relawanSummary"
    );

  if (!target) return;

  const profiles =
    ctx.profiles || [];

  const assignments =
    ctx.assignments || [];

  const available =
    profiles.filter(
      x =>
        x.availability_status ===
        "available"
    ).length;

  target.innerHTML = `
    <div>
      <span>Volunteers</span>
      <b>${profiles.length}</b>
    </div>

    <div>
      <span>Available</span>
      <b>${available}</b>
    </div>

    <div>
      <span>Assignments</span>
      <b>${assignments.length}</b>
    </div>

    <div>
      <span>Mode</span>
      <b>${safe(ctx.mode)}</b>
    </div>
  `;
}


function renderVolunteers(items) {
  const target =
    document.querySelector(
      "[data-relawan-list]"
    ) ||
    document.getElementById(
      "relawanList"
    );

  if (!target) return;

  target.innerHTML =
    items.length
      ? items.map(v => card(
          v.volunteer_name,
          `Skill: ${safe(v.main_skill)}<br>` +
          `Tags: ${safe(v.skill_tags)}<br>` +
          `Location: ${safe(v.current_location)}<br>` +
          `Contact: ${safe(v.contact)}`,
          v.availability_status
        )).join("")
      : card(
          "Belum ada volunteer",
          "Belum ada RN Volunteer Profile.",
          "empty"
        );
}


function renderAssignments(items) {
  const target =
    document.querySelector(
      "[data-relawan-assignments]"
    ) ||
    document.getElementById(
      "relawanAssignments"
    );

  if (!target) return;

  target.innerHTML =
    items.length
      ? items.map(a => card(
          a.task_title,
          `Volunteer: ${safe(a.volunteer)}<br>` +
          `Posko: ${safe(a.posko)}<br>` +
          `Priority: ${safe(a.priority)}<br>` +
          `${safe(a.assignment_notes)}`,
          a.assignment_status
        )).join("")
      : card(
          "Belum ada assignment",
          "Belum ada RN Volunteer Assignment.",
          "empty"
        );
}


function fillVolunteerSelect(items) {
  const select =
    document.querySelector(
      "[name='volunteer_id']"
    );

  if (!select) return;

  select.innerHTML =
    `<option value="">Select volunteer</option>` +
    items.map(v => `
      <option value="${v.name}">
        ${safe(v.volunteer_name)}
      </option>
    `).join("");
}


async function loadRelawan() {
  statusMsg(
    ""
  );

  const ctx =
    await RN_FRAPPE.call(
      "rescue_net.api_volunteer.dashboard",
      {
        posko:
          RELAWAN_DEFAULT_POSKO
      }
    );

  renderSummary(ctx);
  renderVolunteers(
    ctx.profiles || []
  );
  renderAssignments(
    ctx.assignments || []
  );
  fillVolunteerSelect(
    ctx.profiles || []
  );

  statusMsg(
    ""
  );
}


function setupVolunteerForm() {
  const form =
    document.querySelector(
      "[data-create-relawan]"
    ) ||
    document.getElementById(
      "relawanForm"
    );

  if (!form) return;

  form.addEventListener(
    "submit",
    async e => {
      e.preventDefault();

      const tags =
        form.skill_tags.value
          .trim();

      const mainSkill =
        (
          tags.split(
            /[,;|]/
          )[0] ||
          "general"
        ).trim();

      await RN_FRAPPE.call(
        "rescue_net.api_volunteer.create_profile",
        {
          volunteer_name:
            form.volunteer_name.value
              .trim(),

          main_skill:
            mainSkill,

          contact:
            form.contact.value.trim(),

          skill_tags:
            tags,

          current_location:
            form.current_location.value
              .trim(),

          notes:
            form.notes.value.trim()
        },
        {
          method: "POST"
        }
      );

      statusMsg(
        "· Profil relawan tersimpan."
      );

      form.reset();

      await loadRelawan();
    }
  );
}


function setupAssignmentForm() {
  const form =
    document.querySelector(
      "[data-create-relawan-assignment]"
    ) ||
    document.getElementById(
      "assignmentForm"
    );

  if (!form) return;

  form.addEventListener(
    "submit",
    async e => {
      e.preventDefault();

      await RN_FRAPPE.call(
        "rescue_net.api_volunteer.create_assignment",
        {
          volunteer:
            form.volunteer_id.value,

          posko:
            form.assigned_to_id.value
              .trim(),

          task_title:
            form.task_name.value
              .trim(),

          assignment_type:
            form.assigned_to_type.value ||
            "posko",

          priority:
            form.priority.value ||
            "normal",

          assignment_notes:
            form.task_description.value
              .trim()
        },
        {
          method: "POST"
        }
      );

      statusMsg(
        "· Penugasan relawan tersimpan."
      );

      form.reset();

      await loadRelawan();
    }
  );
}


document.addEventListener(
  "DOMContentLoaded",
  () => {
    if (!window.RN_FRAPPE) {
      statusMsg(
        "Frappe client tidak tersedia."
      );
      return;
    }

    setupVolunteerForm();
    setupAssignmentForm();

    const btn =
      document.querySelector(
        "[data-refresh-relawan]"
      ) ||
      document.getElementById(
        "refreshRelawan"
      );

    if (btn) {
      btn.addEventListener(
        "click",
        () =>
          loadRelawan()
            .catch(
              err =>
                statusMsg(err.message)
            )
      );
    }

    loadRelawan()
      .catch(
        err =>
          statusMsg(err.message)
      );
  }
);
