/* Supervisi Posko (owner 10 Des 2026): supervisor / komandan / koordinator melihat semua kerja & aktivitas posko
   di bawah kendalinya, melapor di rencana kerja, dan menulis catatan untuk pusat komando. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var E = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var D = null, FILTER = "";
  var JENIS = { shelter: "Shelter", medical: "Medis", logistics: "Gudang logistik", kitchen: "Dapur umum", transport: "Armada / distribusi",
    sar: "SAR / TRC", field_assessment: "Asesmen lapangan", org_admin: "Posko komando", equipment: "Alat kerja" };
  var STATUS = { planned: "Rencana", in_progress: "Dikerjakan", completed: "Selesai", on_hold: "Ditunda", cancelled: "Dibatalkan" };
  function api(name, data, post) { return window.RN_FRAPPE.call(name, data || {}, { method: post ? "POST" : "GET" }); }
  function err(e) { return String((e && (e.message || e.exc)) || e || "Gagal").replace(/^.*?Error: /, ""); }
  function ok(p) { return !FILTER || p === FILTER; }

  function kpi() {
    var r = D.ringkas;
    $("svKpi").innerHTML = [["Posko diawasi", r.posko], ["Kebutuhan terbuka", r.kebutuhan], ["Kiriman menuju posko", r.kiriman_masuk],
      ["Rencana berjalan", r.rencana_berjalan], ["Catatan menunggu pusat", r.catatan_terbuka]].map(function (x) {
      return "<div><small>" + E(x[0]) + "</small><b>" + E(x[1]) + "</b></div>"; }).join("");
  }
  function poskos() {
    $("svPos").innerHTML = D.poskos.map(function (p) {
      return '<div class="sv-p' + (FILTER === p.id ? " on" : "") + '"><h4>' + E(p.title) + '</h4><small>' + E(JENIS[p.jenis] || p.jenis || "") + (p.organisasi ? " · " + E(p.organisasi) : "") + "</small>" +
        '<div class="sv-n"><span>📦 ' + p.kebutuhan + " kebutuhan</span><span>🚚 " + p.kiriman_masuk + " masuk</span><span>↗ " + p.kiriman_keluar + " keluar</span><span>🗂️ " + p.rencana + " rencana</span></div>" +
        '<div class="sv-a"><a class="btn mini" href="' + E(p.href) + '">Buka posko</a><a class="btn mini" href="' + E(p.kelola) + '">Kelola</a>' +
        '<button class="btn mini" type="button" data-sv-f="' + E(p.id) + '">' + (FILTER === p.id ? "Tampilkan semua" : "Saring kerja posko ini") + "</button></div></div>";
    }).join("");
    $("svFilter").innerHTML = '<button type="button" class="sv-chip' + (FILTER ? "" : " on") + '" data-sv-f="">Semua posko</button>' + D.poskos.map(function (p) {
      return '<button type="button" class="sv-chip' + (FILTER === p.id ? " on" : "") + '" data-sv-f="' + E(p.id) + '">' + E(p.title) + "</button>"; }).join("");
  }
  function plans() {
    var rows = D.plans.filter(function (p) { return ok(p.posko); });
    $("svPlans").innerHTML = rows.length ? rows.map(function (p) {
      var aktif = p.status !== "completed" && p.status !== "cancelled";
      return '<div class="sv-plan" id="svp-' + E(p.id) + '"><div class="sv-plan-top"><div><b>' + E(p.title) + "</b><br><small>" + E(p.posko_title || "") + (p.pic ? " · PIC " + E(p.pic) : "") + (p.target ? " · target " + E(p.target) : "") + "</small></div>" +
        "<div>" + (p.catatan_terbuka ? '<span class="sv-badge">' + p.catatan_terbuka + " catatan menunggu</span> " : "") + '<span class="small">' + E(STATUS[p.status] || p.status) + " · " + p.progress + "%</span></div></div>" +
        '<div class="sv-bar"><span style="width:' + Math.max(0, Math.min(100, p.progress)) + '%"></span></div>' +
        (aktif && p.checklist.length ? '<details><summary>✅ Laporkan progres</summary><form data-lapor="' + E(p.id) + '" data-posko="' + E(p.posko) + '"><ul>' + p.checklist.map(function (c, i) {
          return '<li><label><input type="checkbox" name="c' + i + '"' + (c.done ? " checked disabled" : "") + "> <span>" + E(c.text) + (c.done && c.src ? " <small>(" + E(c.src) + ")</small>" : "") + "</span></label></li>"; }).join("") +
          '</ul><textarea name="n" placeholder="Catatan laporan (opsional): kondisi lapangan, kendala, bukti…" style="width:100%;min-height:56px;box-sizing:border-box"></textarea>' +
          '<div class="rpn-row"><button class="btn mini primary" type="submit">Kirim laporan</button><span class="small" data-m></span></div></form></details>' : "") +
        '<details data-notes="' + E(p.id) + '"' + (p.catatan_terbuka ? " open" : "") + "><summary>📝 Catatan untuk pusat komando</summary></details></div>";
    }).join("") : '<p class="small">Belum ada rencana kerja untuk posko ini.</p>';
    document.querySelectorAll("[data-notes]").forEach(function (d) { window.RNPlanNotes.mount(d, d.getAttribute("data-notes")); });
  }
  function feed() {
    var it = D.aktivitas.filter(function (a) { return ok(a.posko); });
    $("svFeed").innerHTML = it.length ? it.slice(0, 80).map(function (a) {
      return '<a href="' + E(a.href || "#") + '"><b>' + E(a.label || a.jenis) + "</b> · " + E(a.teks) + "<br><small>" + E(a.posko_title || "") + " · " + E(a.waktu) + "</small></a>"; }).join("")
      : '<p class="small">Belum ada aktivitas tercatat.</p>';
    var nm = {}; D.poskos.forEach(function (p) { nm[p.title] = p.id; });
    var ns = D.kebutuhan.filter(function (n) { return ok(nm[n.posko]); });
    $("svNeeds").innerHTML = ns.length ? ns.map(function (n) {
      return '<div class="sv-it"><b>' + E(n.barang) + "</b> " + E(n.jumlah) + " " + E(n.satuan || "") + (n.urgensi === "urgent" || n.urgensi === "critical" ? ' <span class="sv-badge">' + E(n.urgensi) + "</span>" : "") +
        (n.status === "in_progress" ? ' <small>(Diproses · sisa ' + E(n.sisa) + " " + E(n.satuan || "") + ", diterima " + E(n.diterima) + ")</small>" : "") + "<br><small>" + E(n.posko) + "</small></div>"; }).join("") : '<p class="small">Tidak ada kebutuhan terbuka.</p>';
  }
  function all() { kpi(); poskos(); plans(); feed(); }
  function load() {
    return api("rescue_net.api_supervisi.supervisi_board").then(function (d) {
      D = d; $("svBody").hidden = false; $("svNotice").hidden = true; all();
      $("svUpd").textContent = "Diperbarui " + new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    }).catch(function (e) {
      $("svNotice").hidden = false; $("svNotice").innerHTML = "<p>" + E(err(e)) + "</p>"; $("svUpd").textContent = "—";
    });
  }
  document.addEventListener("click", function (e) {
    var f = e.target.closest("[data-sv-f]"); if (!f || !D) return;
    var v = f.getAttribute("data-sv-f"); FILTER = FILTER === v ? "" : v; all();
  });
  document.addEventListener("submit", function (e) {
    var f = e.target.closest("[data-lapor]"); if (!f) return; e.preventDefault();
    var pid = f.getAttribute("data-lapor"), plan = D.plans.filter(function (p) { return p.id === pid; })[0];
    var state = plan.checklist.map(function (c, i) { return !!(c.done || (f["c" + i] && f["c" + i].checked)); });
    var m = f.querySelector("[data-m]"), b = f.querySelector("button"); b.disabled = true; m.textContent = "Mengirim…";
    api("rescue_net.api_org_cc.action_plan_posko_report", { posko: f.getAttribute("data-posko"), project_id: pid,
      checklist_state: JSON.stringify(state), notes: f.n.value.trim() }, true)
      .then(function (r) { m.textContent = "Terkirim. Progres " + r.progress + "%."; setTimeout(load, 900); })
      .catch(function (x) { m.textContent = err(x); b.disabled = false; });
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load); else load();
})();
