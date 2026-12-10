/* Action Plan Organisasi: memakai RN Recovery Project/Update dan Frappe ToDo untuk PIC + due date. */
(function () {
  "use strict";
  var METHOD = "rescue_net.api_org_cc.";
  var $ = function (id) { return document.getElementById(id); };
  var E = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var LABEL = { planned: "Rencana", in_progress: "Dikerjakan", completed: "Selesai", on_hold: "Ditunda", cancelled: "Dibatalkan",
    deploy_posko: "Pengerahan / aktivasi posko", logistics_shipment: "Rencana pengiriman logistik", member_deployment: "Penugasan anggota",
    emergency_program: "Program tanggap darurat", pemulihan: "Program pemulihan", high: "Tinggi", medium: "Sedang", low: "Rendah" };
  var CACHE = { org: "", sub: false, event: "", options: null, plans: [], dashboard: null, picMode: false, planOrg: {} }, loading = false;
  function api(name, data, method) { return window.RN_FRAPPE.call(METHOD + name, data || {}, { method: method || "GET" }); }
  function val(id) { return $(id) ? $(id).value : ""; }
  function rootScope() { return { root_organization: val("ccoOrg"), include_children: $("ccoSubBox") && $("ccoSubBox").checked ? 1 : 0 }; }
  function statusClass(s) { return s === "completed" ? "active" : s === "in_progress" ? "urgent" : s === "on_hold" || s === "cancelled" ? "critical" : ""; }
  function dueText(s) {
    if (!s) return "Target belum ditentukan";
    var d = new Date(s + "T23:59:59"), days = Math.ceil((d.getTime() - Date.now()) / 86400000);
    if (days < 0) return "Terlambat " + Math.abs(days) + " hari";
    if (days === 0) return "Target hari ini";
    if (days === 1) return "Target besok";
    return "Target " + d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  }
  function fillSelect(id, rows, empty) {
    var s = $(id); if (!s) return;
    s.innerHTML = '<option value="">' + E(empty || "Pilih…") + "</option>" + rows.map(function (r) {
      return '<option value="' + E(r.id) + '">' + E(r.title) + "</option>";
    }).join("");
  }
  function fillFormOptions(d, opt) {
    var orgs = [{ id: d.organisasi.id, title: d.organisasi.title }];
    if (CACHE.sub) orgs = orgs.concat((d.organisasi.anak || []).map(function (x) { return { id: x.id, title: x.title }; }));
    fillSelect("ccoPlanOrg", orgs, "Pilih organisasi");
    if (!CACHE.sub) $("ccoPlanOrg").value = d.organisasi.id;
    var events = d.events || [];
    if (val("ccoEvent")) events = events.filter(function (x) { return x.id === val("ccoEvent"); });
    fillSelect("ccoPlanEvent", events.map(function (x) { return { id: x.id, title: x.title }; }), "Pilih bencana");
    if (val("ccoEvent")) $("ccoPlanEvent").value = val("ccoEvent");
    currentPlanData();
  }
  // owner 10 Des 2026: Action Plan sebagai grafik yang bisa diklik (seperti aplikasi to-do / papan proyek):
  // bar status (klik = saring), linimasa per rencana (bar mulai -> target, isi = progres; klik = buka kartunya).
  var FILTER = "", VIEW = "grafik";
  var KEL = [["terlambat", "Terlambat", "#b42318"], ["in_progress", "Dikerjakan", "#d97706"], ["planned", "Rencana", "#2563eb"],
             ["on_hold", "Ditunda", "#6b7280"], ["completed", "Selesai", "#16836a"]];
  function telat(p) { return p.target_date && new Date(p.target_date + "T23:59:59") < new Date() && !["completed", "cancelled"].includes(p.status); }
  function kelompok(p) { if (telat(p)) return "terlambat"; return p.status === "cancelled" ? "on_hold" : (p.status === "proposed" ? "planned" : (p.status || "planned")); }
  function warna(p) { var k = kelompok(p); for (var i = 0; i < KEL.length; i++) if (KEL[i][0] === k) return KEL[i][2]; return "#2563eb"; }
  function tgl(s) { var d = s ? new Date(String(s).slice(0, 10) + "T00:00:00") : null; return d && !isNaN(d) ? d : null; }
  function tglPendek(d) { return d ? d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }) : "-"; }
  function grafikHtml(rows) {
    if (!rows.length) return "";
    var n = rows.length, hit = {};
    rows.forEach(function (p) { var k = kelompok(p); hit[k] = (hit[k] || 0) + 1; });
    var bar = KEL.filter(function (k) { return hit[k[0]]; }).map(function (k) {
      return '<button type="button" class="cco-gb-seg' + (FILTER === k[0] ? " on" : "") + '" data-plan-filter="' + k[0] + '" style="flex:' + hit[k[0]] + ';background:' + k[2] + '" title="' + E(k[1]) + ": " + hit[k[0]] + '">' + E(k[1]) + " " + hit[k[0]] + "</button>"; }).join("");
    var chips = '<button type="button" class="cco-gb-chip' + (!FILTER ? " on" : "") + '" data-plan-filter="">Semua ' + n + "</button>" +
      KEL.filter(function (k) { return hit[k[0]]; }).map(function (k) { return '<button type="button" class="cco-gb-chip' + (FILTER === k[0] ? " on" : "") + '" data-plan-filter="' + k[0] + '"><i style="background:' + k[2] + '"></i>' + E(k[1]) + " " + hit[k[0]] + "</button>"; }).join("");
    var tampil = rows.filter(function (p) { return !FILTER || kelompok(p) === FILTER; }); if (!tampil.length) tampil = rows;
    var now = new Date(); now.setHours(0, 0, 0, 0);
    var lo = null, hi = null;
    tampil.forEach(function (p) { [tgl(p.start_date), tgl(p.target_date)].forEach(function (d) { if (d) { if (!lo || d < lo) lo = d; if (!hi || d > hi) hi = d; } }); });
    if (!lo || now < lo) lo = new Date(now); if (!hi || now > hi) hi = new Date(now);
    lo = new Date(lo.getTime() - 86400000); hi = new Date(hi.getTime() + 86400000);
    var span = Math.max(1, hi - lo), pos = function (d) { return Math.max(0, Math.min(100, (d - lo) / span * 100)); };
    var hari = Math.round((now - lo) / span * 1000) / 10;
    var baris = tampil.slice().sort(function (a, b) {
      var ka = KEL.findIndex(function (k) { return k[0] === kelompok(a); }), kb = KEL.findIndex(function (k) { return k[0] === kelompok(b); });
      return ka - kb || String(a.target_date || "9").localeCompare(String(b.target_date || "9"));
    }).map(function (p) {
      var pct = Math.max(0, Math.min(100, Math.round(Number(p.progress || 0))));
      var a = tgl(p.start_date), b = tgl(p.target_date), kiri, lebar;
      if (a && b && b >= a) { kiri = pos(a); lebar = Math.max(4, pos(b) - kiri + 100 / (span / 86400000)); }
      else if (b) { kiri = Math.max(0, pos(b) - 8); lebar = 8; }
      else { kiri = a ? pos(a) : hari; lebar = Math.max(6, 100 - kiri); }
      if (kiri + lebar > 100) lebar = 100 - kiri;
      return '<button type="button" class="cco-gt-row" data-plan-open="' + E(p.id) + '" title="Klik untuk membuka rencana ini">' +
        '<span class="cco-gt-name"><b>' + E(p.title) + '</b><small>' + E((p.pic && p.pic !== "Belum ditunjuk" ? p.pic : "PIC belum ditunjuk") + " · " + (b ? "target " + tglPendek(b) : "tanpa target")) + "</small></span>" +
        '<span class="cco-gt-track"><i class="cco-gt-now" style="left:' + hari + '%"></i><span class="cco-gt-bar" style="left:' + kiri + "%;width:" + lebar + "%;border-color:" + warna(p) + '">' +
        '<span class="cco-gt-fill" style="width:' + pct + "%;background:" + warna(p) + '"></span><em>' + pct + "%</em></span></span></button>";
    }).join("");
    return '<div class="cco-graf">' +
      '<div class="cco-gv"><button type="button" class="cco-gb-chip' + (VIEW === "grafik" ? " on" : "") + '" data-plan-view="grafik">📊 Grafik</button><button type="button" class="cco-gb-chip' + (VIEW === "daftar" ? " on" : "") + '" data-plan-view="daftar">📋 Daftar saja</button></div>' +
      (VIEW === "grafik" ? '<div class="cco-gb">' + bar + '</div><div class="cco-gb-chips">' + chips + "</div>" +
      '<div class="cco-gt"><div class="cco-gt-axis"><span>' + tglPendek(lo) + '</span><span class="cco-gt-today" style="left:' + hari + '%">Hari ini</span><span>' + tglPendek(hi) + '</span></div>' +
      '<div class="cco-gt-rows">' + baris + "</div>" +
      '<p class="small cco-gt-help">Bar = dari tanggal mulai sampai target selesai, bagian berwarna = progres. Garis merah = hari ini. Klik bar untuk membuka rencananya; klik warna di atas untuk menyaring.</p></div>' : '<div class="cco-gb-chips">' + chips + "</div>") +
      "</div>";
  }
  document.addEventListener("click", function (e) {
    var f = e.target.closest && e.target.closest("[data-plan-filter]");
    if (f) { FILTER = f.getAttribute("data-plan-filter") === FILTER ? "" : f.getAttribute("data-plan-filter"); if (!f.getAttribute("data-plan-filter")) FILTER = ""; renderPlans(CACHE.plans); return; }
    var v = e.target.closest && e.target.closest("[data-plan-view]");
    if (v) { VIEW = v.getAttribute("data-plan-view"); try { localStorage.setItem("rn_plan_view", VIEW); } catch (x) {} renderPlans(CACHE.plans); return; }
    var o = e.target.closest && e.target.closest("[data-plan-open]");
    if (o) {
      var id = o.getAttribute("data-plan-open"), card = document.querySelector('[data-plan-card="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
      if (!card) { FILTER = ""; renderPlans(CACHE.plans); card = document.querySelector('[data-plan-card="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]'); }
      if (card) {
        var d = card.querySelector("details.cco-plan-update"); if (d) d.open = true;
        card.scrollIntoView({ behavior: "smooth", block: "start" });
        card.classList.add("cco-plan-sorot"); setTimeout(function () { card.classList.remove("cco-plan-sorot"); }, 2200);
      }
    }
  });
  try { VIEW = localStorage.getItem("rn_plan_view") || "grafik"; } catch (x) {}

  // owner 10 Des 2026: catatan petugas/supervisor untuk dipelajari atau dipecahkan pusat komando
  var NOTES_OPEN = {}, NOTES = [];
  function notesInbox() {
    var host = $("ccoNotesInbox");
    if (!host) { host = document.createElement("div"); host.id = "ccoNotesInbox"; var sm = $("ccoActionPlanSummary"); if (!sm) return; sm.parentNode.insertBefore(host, sm); }
    if (!window.RN_FRAPPE) return;
    window.RN_FRAPPE.call("rescue_net.api_supervisi.plan_notes_open", rootScope(), { method: "GET" }).then(function (d) {
      NOTES = d.notes || []; NOTES_OPEN = {};
      NOTES.forEach(function (n) { NOTES_OPEN[n.rencana] = (NOTES_OPEN[n.rencana] || 0) + 1; });
      host.innerHTML = NOTES.length ? '<div class="cco-plan-card" style="border-color:#f59e0b;background:#fffbeb"><b>📝 ' + NOTES.length + ' catatan dari lapangan menunggu pusat</b>' +
        NOTES.slice(0, 8).map(function (n) { return '<button type="button" class="cco-gt-row" data-note-open="' + E(n.rencana) + '"><span><b>' + E(n.jenis_label) + "</b> · " + E(n.teks.slice(0, 110)) + "<br><small>" + E(n.rencana_judul) + " · " + E(n.penulis) + " · " + E(n.waktu) + "</small></span></button>"; }).join("") +
        (NOTES.length > 8 ? '<p class="small">+' + (NOTES.length - 8) + " catatan lain di kartu rencana masing-masing.</p>" : "") + "</div>" : "";
      if (CACHE.plans && CACHE.plans.length) renderPlans(CACHE.plans);
    }).catch(function () { host.innerHTML = ""; });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-note-open]"); if (!b) return;
    var id = b.getAttribute("data-note-open"); FILTER = ""; renderPlans(CACHE.plans);
    var card = document.querySelector('[data-plan-card="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]'); if (!card) return;
    var d = card.querySelector("[data-cco-notes]"); if (d) d.open = true;
    card.scrollIntoView({ block: "start", behavior: "smooth" }); card.classList.add("cco-plan-sorot"); setTimeout(function () { card.classList.remove("cco-plan-sorot"); }, 2500);
  });
  function renderPlans(rows) {
    var box = $("ccoActionPlanList"), sum = $("ccoActionPlanSummary"); if (!box || !sum) return;
    var open = rows.filter(function (x) { return !["completed", "cancelled"].includes(x.status); }).length;
    var done = rows.filter(function (x) { return x.status === "completed"; }).length;
    var late = rows.filter(function (x) { return x.target_date && new Date(x.target_date + "T23:59:59") < new Date() && !["completed", "cancelled"].includes(x.status); }).length;
    sum.innerHTML = '<div class="cco-plan-stats"><span><b>' + rows.length + '</b> total</span><span><b>' + open + '</b> berjalan/rencana</span><span><b>' + done + '</b> selesai</span>' + (late ? '<span class="cco-plan-late"><b>' + late + '</b> terlambat</span>' : "") + "</div>" + grafikHtml(rows);
    var all = rows; rows = rows.filter(function (p) { return !FILTER || kelompok(p) === FILTER; });
    if (FILTER && !rows.length) rows = all;
    box.innerHTML = rows.length ? rows.map(function (p) {
      var pct = Math.max(0, Math.min(100, Math.round(Number(p.progress || 0))));
      var checklist = Array.isArray(p.checklist) ? p.checklist : [];
      var checklistHtml = checklist.length ? '<div class="cco-plan-checklist"><b>Checklist</b><ul>' + checklist.map(function (x, i) {
        var sumber = x.done ? (x.src === "otomatis" ? "✓ otomatis" : (x.src ? "✓ " + x.src : "")) : (x.auto ? "otomatis bila datanya ada" : "");
        return '<li><label><input type="checkbox" name="checklist_item" value="' + i + '"' + (x.done ? " checked" : "") + '> ' + E(x.text) + '</label>' +
          (sumber ? ' <small class="small" style="opacity:.75">' + E(sumber + (x.done && x.at ? " · " + String(x.at).slice(0, 16) : "")) + '</small>' : "") + '</li>';
      }).join("") + "</ul></div>" : "";
      var linked = [
        p.related_recovery_project_title ? "Pemulihan: " + p.related_recovery_project_title : "",
        p.related_donor_program_title ? "Program darurat: " + p.related_donor_program_title : "",
        p.related_flow_title ? "Logistik: " + p.related_flow_title : ""
      ].filter(Boolean);
      return '<article class="cco-plan-card" data-plan-card="' + E(p.id) + '"><div class="cco-plan-top"><div><b>' + E(p.title) + '</b> <span class="cco-chip ' + statusClass(p.status) + '">' + E(LABEL[p.status] || p.status) + '</span>' +
        (CACHE.sub && p.organization_title ? ' <small class="cco-org">' + E(p.organization_title) + '</small>' : "") +
        '<div class="small">' + E(p.type || "Kegiatan") + (p.posko ? " · " + E(p.posko_title || p.posko) : p.location ? " · " + E(p.location) : "") + "</div></div>" +
        '<span class="cco-plan-due' + (p.target_date && new Date(p.target_date + "T23:59:59") < new Date() && !["completed", "cancelled"].includes(p.status) ? " cco-plan-late" : "") + '">' + E(dueText(p.target_date)) + "</span></div>" +
        (p.target ? '<p class="small cco-plan-target">' + E(p.target) + "</p>" : "") +
        (linked.length ? '<div class="cco-plan-meta">' + linked.map(E).join(" · ") + "</div>" : "") +
        '<div class="cco-plan-meta">PIC: <b>' + E(p.pic || "Belum ditunjuk") + "</b> · Prioritas " + E(LABEL[p.priority] || p.priority || "Sedang") + "</div>" +
        '<div class="cco-plan-progress"><span style="width:' + pct + '%"></span></div><div class="cco-plan-meta">Progres <b>' + pct + "%</b>" + (p.last_update ? " · Terakhir: " + E(p.last_update) : "") + "</div>" +
        '<details class="rpn-d" data-cco-notes="' + E(p.id) + '"><summary>📝 Catatan dari lapangan' + (NOTES_OPEN[p.id] ? ' <span class="cco-chip urgent">' + NOTES_OPEN[p.id] + " menunggu</span>" : "") + "</summary></details>" +
        '<details class="cco-plan-update"><summary>Laporkan progres / checklist</summary><form data-plan-update="' + E(p.id) + '"><div class="cco-plan-form-grid">' +
        checklistHtml +
        '<label>Progres (%)<input name="progress" type="number" min="0" max="100" value="' + pct + '"' + (checklist.length ? " readonly" : "") + ' required></label>' +
        '<label>Status<select name="status"><option value="planned"' + (p.status === "planned" ? " selected" : "") + '>Rencana</option><option value="in_progress"' + (p.status === "in_progress" ? " selected" : "") + '>Dikerjakan</option><option value="on_hold"' + (p.status === "on_hold" ? " selected" : "") + '>Ditunda</option><option value="completed"' + (p.status === "completed" ? " selected" : "") + '>Selesai</option></select></label>' +
        '<label class="cco-plan-wide">Ringkasan progres<input name="update_title" required placeholder="Contoh: tenda keluarga mulai dipasang"></label>' +
        '<label class="cco-plan-wide">Catatan<textarea name="update_notes" rows="2" placeholder="Rincian, kendala, atau kebutuhan tindak lanjut"></textarea></label></div><div class="cco-plan-submit"><button class="btn mini" type="submit">Simpan progres</button><span role="status"></span></div></form></details></article>';
    }).join("") : '<p class="small">Belum ada rencana aksi untuk cakupan organisasi dan bencana ini. Tambahkan rencana shelter, dapur umum, logistik, kesehatan, atau kegiatan lain.</p>';
    if (window.RNPlanNotes) box.querySelectorAll("[data-cco-notes]").forEach(function (d) { window.RNPlanNotes.mount(d, d.getAttribute("data-cco-notes")); });
  }
  async function refresh(d) {
    if (loading || !$("ccoBody") || $("ccoBody").hidden || !val("ccoOrg")) return;
    var scope = rootScope(), ev = val("ccoEvent");
    loading = true;
    try {
      if (!CACHE.options || CACHE.org !== scope.root_organization || CACHE.sub !== !!scope.include_children || CACHE.event !== ev) {
        CACHE.options = await api("action_plan_options", Object.assign({}, scope, { disaster_event: ev }));
        CACHE.org = scope.root_organization; CACHE.sub = !!scope.include_children; CACHE.event = ev;
      }
      CACHE.dashboard = d;
      fillFormOptions(d, CACHE.options);
      var res = await api("action_plan_list", Object.assign({}, scope, { disaster_event: ev }));
      CACHE.plans = res.plans || []; CACHE.loaded = true; CACHE.plans.forEach(function (p) { CACHE.planOrg[p.id] = p.organization; }); renderPlans(CACHE.plans); notesInbox();
    } catch (e) {
      $("ccoActionPlanList").innerHTML = '<p class="small">Rencana aksi belum dapat dimuat: ' + E(e.message || e) + "</p>";
    } finally { loading = false; }
  }
  function currentDashboard() { if (CACHE.dashboard) refresh(CACHE.dashboard); }
  function filterPicOptions() {
    if (!CACHE.options || !$("ccoPlanPic")) return;
    var target = val("ccoPlanOrg"), rows = (CACHE.options.pic || []).filter(function (x) { return (x.organisasi || []).includes(target); });
    $("ccoPlanPic").innerHTML = '<option value="">Pilih PIC</option>' + rows.map(function (x) {
      return '<option value="' + E(x.account) + '">' + E(x.nama) + " · " + E(x.jenis) + (x.posko ? " · " + E(x.posko) : "") + "</option>";
    }).join("");
  }
  function currentPlanData() {
    if (!CACHE.options) return;
    var target = val("ccoPlanOrg"), event = val("ccoPlanEvent");
    function byScope(rows) { return (rows || []).filter(function (x) {
      return (!x.organization || x.organization === target) && (!event || !x.event || x.event === event);
    }).map(function (x) { return { id: x.id, title: x.title }; }); }
    fillSelect("ccoPlanPosko", byScope(CACHE.options.posko), "Tanpa posko tertentu");
    fillSelect("ccoPlanRecovery", byScope(CACHE.options.recovery), "Tidak ditautkan");
    fillSelect("ccoPlanProgram", byScope(CACHE.options.program), "Tidak ditautkan");
    fillSelect("ccoPlanFlow", byScope(CACHE.options.flows), "Tidak ditautkan");
    filterPicOptions();
  }
  document.addEventListener("change", function (e) {
    if (!e.target.matches("input[name=checklist_item]")) return;
    var form = e.target.closest("form[data-plan-update]");
    if (!form) return;
    var items = Array.prototype.slice.call(form.querySelectorAll("input[name=checklist_item]"));
    var done = items.filter(function (x) { return x.checked; }).length;
    var progress = form.querySelector("input[name=progress]");
    if (progress && items.length) progress.value = Math.round(done * 100 / items.length);
    var status = form.querySelector("select[name=status]");
    if (status && items.length) status.value = done === items.length ? "completed" : done ? "in_progress" : "planned";
  });
  document.addEventListener("submit", async function (e) {
    var form = e.target;
    if (form.id === "ccoPlanCreateForm") {
      e.preventDefault(); var msg = form.querySelector("[role=status]"); var button = form.querySelector("button[type=submit]");
      msg.textContent = "Menyimpan rencana…"; button.disabled = true;
      try {
        var scope = rootScope();
        await api("action_plan_create", Object.assign({}, scope, { target_organization: val("ccoPlanOrg"), disaster_event: val("ccoPlanEvent"),
          project_name: form.project_name.value.trim(), project_type: form.project_type.value, posko: val("ccoPlanPosko") || null,
          pic_account: val("ccoPlanPic"), target_finish_date: form.target_finish_date.value,
          target_description: form.target_description.value.trim(), priority: form.priority.value, notes: form.notes.value.trim(),
          related_recovery_project: val("ccoPlanRecovery") || null, related_donor_program: val("ccoPlanProgram") || null,
          related_flow: val("ccoPlanFlow") || null,
          checklist_json: JSON.stringify(form.checklist.value.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean)) }), "POST");
        form.reset(); currentDashboard(); msg.textContent = "Rencana tersimpan dan tugas sudah diberikan ke PIC.";
      } catch (err) { msg.textContent = "Gagal menyimpan: " + (err.message || err); }
      finally { button.disabled = false; }
      return;
    }
    var planId = form.getAttribute("data-plan-update");
    if (planId) {
      e.preventDefault(); var status = form.querySelector("[role=status]"); var btn = form.querySelector("button[type=submit]");
      status.textContent = "Menyimpan progres…"; btn.disabled = true;
      try {
        var sc = CACHE.picMode ? { root_organization: CACHE.planOrg[planId], include_children: 0 } : rootScope();
        await api("action_plan_update", Object.assign({}, sc, { project_id: planId, progress: form.progress.value,
          status: form.status.value, update_title: form.update_title.value.trim(), update_notes: form.update_notes.value.trim(),
          checklist_state: JSON.stringify(Array.prototype.map.call(form.querySelectorAll("input[name=checklist_item]"), function (x) { return x.checked; })),
          include_children: sc.include_children }), "POST");
        status.textContent = "Progres tersimpan.";
        if (CACHE.picMode) {
          var mine = await api("action_plan_my_tasks", {}); CACHE.plans = mine.plans || [];
          CACHE.plans.forEach(function (p) { CACHE.planOrg[p.id] = p.organization; }); renderPlans(CACHE.plans);
        } else currentDashboard();
      } catch (err) { status.textContent = "Gagal: " + (err.message || err); }
      finally { btn.disabled = false; }
    }
  });
  ["ccoOrg", "ccoEvent", "ccoSubBox"].forEach(function (id) {
    var el = $(id); if (el) el.addEventListener("change", function () { CACHE.options = null; });
  });
  var f = $("ccoPlanEvent"); if (f) f.addEventListener("change", currentPlanData);
  var s = $("ccoPlanOrg"); if (s) s.addEventListener("change", currentPlanData);
  function showPicTasks(mine) {
    if (!mine || !Array.isArray(mine.plans)) return;
    CACHE.picMode = true; CACHE.plans = mine.plans;
    CACHE.plans.forEach(function (p) { CACHE.planOrg[p.id] = p.organization; });
    var create = document.querySelector("#cc-action-plan .cco-plan-create"); if (create) create.hidden = true;
    $("ccoActionPlanSummary").innerHTML = '<div class="cco-plan-stats"><span>Daftar tugas yang dialokasikan langsung kepada Anda.</span></div>';
    renderPlans(CACHE.plans);
  }
  window.addEventListener("cco:dashboard", function (e) { if (e.detail) refresh(e.detail); });
  window.addEventListener("cco:pic-tasks", function (e) { if (e.detail) showPicTasks(e.detail); });
  if (window.RN_CCO_PIC_TASKS) showPicTasks(window.RN_CCO_PIC_TASKS);
  // owner 10 Des 2026 "rencana aksi nggak keluar": bila sinyal cco:dashboard terlewat (skrip ini datang belakangan),
  // ambil dashboard terakhir yang disimpan cc-organisasi.js; bila masih kosong, tampilkan tombol muat ulang.
  var tries = 0, first = setInterval(function () {
    tries++;
    if (CACHE.loaded || CACHE.picMode) { clearInterval(first); return; }
    if (!loading && val("ccoOrg") && $("ccoBody") && !$("ccoBody").hidden && (CACHE.dashboard || window.RN_CCO_LAST)) {
      if (!CACHE.dashboard || tries % 10 === 0) refresh(CACHE.dashboard || window.RN_CCO_LAST);
    }
    if (tries === 30 && !CACHE.loaded && $("ccoActionPlanList") && /Memuat/.test($("ccoActionPlanList").textContent)) {
      $("ccoActionPlanList").innerHTML = '<p class="small">Rencana aksi belum termuat. <button class="btn mini" type="button" id="ccoPlanRetry">Muat ulang</button></p>';
    }
    if (tries > 60) clearInterval(first);
  }, 500);
  document.addEventListener("click", function (e) {
    if (e.target && e.target.id === "ccoPlanRetry") { CACHE.options = null; refresh(CACHE.dashboard || window.RN_CCO_LAST || {}); }
  });
})();
