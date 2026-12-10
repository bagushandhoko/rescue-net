/* Anggota & tugas (owner 10 Des 2026): pusat komando membuat akun anggota langsung (nama, password, posko) dan
   menugaskannya sebagai operator posko, petugas mobile (beberapa posko), atau supervisor/komandan/koordinator
   yang membawahi beberapa posko. Hanya tampil untuk pemilik/wakil organisasi (server menolak yang lain). */
(function () {
  "use strict";
  var M = "rescue_net.api_org_member.";
  var $ = function (id) { return document.getElementById(id); };
  var E = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var ORG = "", OPT = null, EDIT = null, busy = false;
  var TUGAS_INFO = {
    operator: "Bertugas di <b>satu posko</b>. Setelah login langsung masuk ke posko itu.",
    mobile: "Petugas keliling: bekerja di <b>beberapa posko</b> (mis. tim kesehatan keliling, kurir, asesmen). Bisa mengelola semua posko yang dipilih.",
    koordinator: "Supervisor / komandan / koordinator tim: <b>membawahi beberapa posko</b> (termasuk posko organisasi di bawahnya) dan ikut mengelola posko-posko itu."
  };
  function api(name, data, post) { return window.RN_FRAPPE.call(M + name, data || {}, { method: post ? "POST" : "GET" }); }
  function msg(t, err) { var m = $("ccmMsg"); if (m) { m.textContent = t || ""; m.style.color = err ? "#b42318" : "#067647"; } }
  function errText(e) { return (e && (e.message || e.exc || e)) + ""; }

  function section() {
    var s = $("cc-anggota-tugas"); if (s) return s;
    var host = $("cc-anggota"); if (!host) return null;
    s = document.createElement("section"); s.className = "cco-card"; s.id = "cc-anggota-tugas"; s.hidden = true;
    host.insertAdjacentElement("afterend", s);
    return s;
  }
  function tugasNow() { var r = document.querySelector('input[name="ccmTugas"]:checked'); return r ? r.value : "operator"; }
  function poskoBox() {
    var t = tugasNow(), rows = OPT.posko, byOrg = {};
    rows.forEach(function (p) { (byOrg[p.organisasi] = byOrg[p.organisasi] || []).push(p); });
    var type = t === "operator" ? "radio" : "checkbox";
    return Object.keys(byOrg).map(function (o) {
      return '<div class="ccm-grp"><b>' + E(o) + "</b>" + byOrg[o].map(function (p) {
        return '<label class="ccm-pos"><input type="' + type + '" name="ccmPosko" value="' + E(p.id) + '"> ' + E(p.title) +
          (p.jenis ? ' <small>(' + E(p.jenis) + ")</small>" : "") + "</label>";
      }).join("") + "</div>";
    }).join("");
  }
  function chosen() { return Array.prototype.map.call(document.querySelectorAll('input[name="ccmPosko"]:checked'), function (x) { return x.value; }); }
  function setChosen(ids) {
    document.querySelectorAll('input[name="ccmPosko"]').forEach(function (x) { x.checked = ids.indexOf(x.value) >= 0; });
    countChosen();
  }
  function countChosen() { var c = $("ccmCount"); if (c) c.textContent = chosen().length + " posko dipilih"; }
  function renderTugas() {
    var keep = chosen(), t = tugasNow();
    $("ccmTugasInfo").innerHTML = TUGAS_INFO[t];
    $("ccmJabWrap").querySelector("span").textContent = t === "koordinator" ? "Jabatan (Supervisor / Komandan / Koordinator …)" : "Keterangan tugas (opsional)";
    $("ccmPoskoList").innerHTML = poskoBox();
    setChosen(t === "operator" ? keep.slice(0, 1) : keep);
  }

  function formHtml() {
    var orgs = OPT.organisasi.map(function (o) { return '<option value="' + E(o.id) + '">' + E(o.title) + "</option>"; }).join("");
    return '<div class="panel-header"><div><h3>👤 Tambah &amp; tugaskan anggota</h3><p class="small">Pusat komando membuat akun anggota langsung (siap login) dan menempatkannya di posko. Hanya pemilik / wakil organisasi.</p></div></div>' +
      '<details class="cco-plan-create" id="ccmForm"><summary id="ccmSummary">+ Buat akun anggota baru</summary>' +
      '<form id="ccmF" class="cco-plan-form-grid" style="margin-top:10px" autocomplete="off">' +
      '<label id="ccmNamaWrap">Nama lengkap *<input id="ccmNama" required maxlength="120" placeholder="mis. Siti Rahma"></label>' +
      '<label id="ccmOrgWrap">Anggota organisasi<select id="ccmOrg">' + orgs + "</select></label>" +
      '<label id="ccmEmailWrap">Email (opsional)<input id="ccmEmail" type="email" placeholder="kosongkan bila tidak punya email"></label>' +
      '<label id="ccmHpWrap">No HP (opsional)<input id="ccmHp" inputmode="tel" placeholder="08…"></label>' +
      '<label id="ccmPwWrap" class="cco-plan-wide">Password awal (opsional)<input id="ccmPw" type="text" placeholder="kosongkan = dibuatkan otomatis (min 8, ada huruf besar &amp; angka)"></label>' +
      '<fieldset class="cco-plan-wide ccm-tugas"><legend>Jenis tugas *</legend>' +
      OPT.tugas.map(function (t, i) { return '<label><input type="radio" name="ccmTugas" value="' + E(t.id) + '"' + (i ? "" : " checked") + "> " + E(t.id === "koordinator" ? "Supervisor / Komandan / Koordinator" : t.label) + "</label>"; }).join("") +
      '<p class="small" id="ccmTugasInfo"></p></fieldset>' +
      '<label id="ccmJabWrap" class="cco-plan-wide"><span>Keterangan tugas (opsional)</span><input id="ccmJab" list="ccmJabList" maxlength="80"><datalist id="ccmJabList">' +
      OPT.jabatan_koordinator.map(function (j) { return '<option value="' + E(j) + '">'; }).join("") + "</datalist></label>" +
      '<div class="cco-plan-wide ccm-poslist"><div class="ccm-poshead"><b>Posko tempat bertugas *</b> <span class="small" id="ccmCount"></span>' +
      '<input id="ccmCari" placeholder="Cari posko…" aria-label="Cari posko"></div><div id="ccmPoskoList"></div></div>' +
      '<div class="cco-plan-submit cco-plan-wide"><button class="btn primary" id="ccmSimpan" type="submit">Buat akun</button>' +
      '<button class="btn mini" id="ccmBatal" type="button" hidden>Batal ubah</button><span class="small" id="ccmMsg" role="status"></span></div>' +
      "</form><div id=\"ccmHasil\"></div></details>" +
      '<h4 style="margin:14px 0 6px">Anggota &amp; tugasnya <small class="small" id="ccmJml"></small></h4>' +
      '<input id="ccmCariAng" placeholder="Cari anggota…" aria-label="Cari anggota" style="max-width:260px;margin-bottom:6px">' +
      '<div class="cco-scroll"><table class="cco-tbl" id="ccmTabel"></table></div>';
  }
  var TL = { operator: "Operator posko", mobile: "Petugas mobile", koordinator: "Koordinator", "": "Belum bertugas" };
  function renderList() {
    var q = ($("ccmCariAng") && $("ccmCariAng").value || "").toLowerCase();
    var rows = OPT.anggota.filter(function (a) { return !q || (a.nama + " " + a.jabatan + " " + a.posko.map(function (p) { return p.title; }).join(" ")).toLowerCase().indexOf(q) >= 0; });
    $("ccmJml").textContent = "(" + OPT.anggota.length + ")";
    $("ccmTabel").innerHTML = "<thead><tr><th>Nama</th><th>Tugas</th><th>Posko</th><th></th></tr></thead><tbody>" + (rows.length ? rows.map(function (a) {
      return "<tr><td><b>" + E(a.nama) + "</b><br><small>" + E(a.organisasi || "") + (a.peran_org !== "member" ? " · " + E(a.peran_org) : "") + "</small></td>" +
        '<td><span class="cco-chip ' + (a.tugas === "koordinator" ? "urgent" : a.tugas ? "active" : "") + '">' + E(TL[a.tugas] || a.tugas) + "</span>" +
        (a.jabatan ? "<br><small>" + E(a.jabatan) + "</small>" : "") + "</td><td>" +
        (a.posko.length ? a.posko.map(function (p) { return '<a class="ccm-pchip" href="posko-detail.html?id=' + encodeURIComponent(p.posko) + '">' + E(p.title) + "</a>"; }).join(" ") : '<small>—</small>') +
        '</td><td><button class="btn mini" type="button" data-ccm-ubah="' + E(a.id) + '">Ubah tugas</button></td></tr>';
    }).join("") : '<tr><td colspan="4" class="small">Tidak ada anggota.</td></tr>') + "</tbody>";
  }
  function setEdit(a) {
    EDIT = a; var f = $("ccmForm"); f.open = true;
    ["ccmOrgWrap", "ccmEmailWrap", "ccmHpWrap", "ccmPwWrap"].forEach(function (id) { $(id).hidden = !!a; });
    $("ccmNama").value = a ? a.nama : ""; $("ccmNama").readOnly = !!a;
    $("ccmSummary").textContent = a ? "✏️ Ubah tugas: " + a.nama : "+ Buat akun anggota baru";
    $("ccmSimpan").textContent = a ? "Simpan tugas" : "Buat akun"; $("ccmBatal").hidden = !a;
    var t = a && a.tugas ? a.tugas : "operator";
    document.querySelector('input[name="ccmTugas"][value="' + t + '"]').checked = true;
    $("ccmJab").value = a && a.tugas === "koordinator" ? a.jabatan : a ? (a.jabatan || "").replace(/^(Operator posko|Petugas mobile)( — )?/, "") : "";
    renderTugas(); setChosen(a ? a.posko.map(function (p) { return p.posko; }) : []);
    msg(""); $("ccmHasil").innerHTML = "";
    f.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function wire() {
    var s = section();
    s.addEventListener("change", function (e) {
      if (e.target.name === "ccmTugas") renderTugas();
      if (e.target.name === "ccmPosko") countChosen();
    });
    s.addEventListener("input", function (e) {
      if (e.target.id === "ccmCari") { var q = e.target.value.toLowerCase(); document.querySelectorAll(".ccm-pos").forEach(function (l) { l.hidden = q && l.textContent.toLowerCase().indexOf(q) < 0; }); }
      if (e.target.id === "ccmCariAng") renderList();
    });
    s.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ccm-ubah]");
      if (b) setEdit(OPT.anggota.filter(function (a) { return a.id === b.getAttribute("data-ccm-ubah"); })[0]);
      if (e.target.id === "ccmBatal") setEdit(null);
      if (e.target.id === "ccmSalin") { var t = $("ccmLoginTeks").textContent; if (navigator.clipboard) navigator.clipboard.writeText(t); e.target.textContent = "Tersalin ✓"; }
    });
    s.addEventListener("submit", function (e) {
      e.preventDefault(); if (busy) return;
      var t = tugasNow(), ps = chosen();
      if (!ps.length) { msg("Pilih posko tempat bertugas.", true); $("ccmPoskoList").scrollIntoView({ block: "center" }); return; }
      if (!EDIT && !$("ccmNama").value.trim()) { msg("Nama lengkap wajib diisi.", true); $("ccmNama").focus(); return; }
      busy = true; $("ccmSimpan").disabled = true; msg(EDIT ? "Menyimpan tugas…" : "Membuat akun…");
      var data = { organization: ORG, tugas: t, poskos: JSON.stringify(ps), jabatan: $("ccmJab").value.trim() };
      var p = EDIT ? api("set_member_task", Object.assign(data, { user_account: EDIT.id }), true)
        : api("create_member", Object.assign(data, { full_name: $("ccmNama").value.trim(), email: $("ccmEmail").value.trim(),
          phone: $("ccmHp").value.trim(), password: $("ccmPw").value, member_organization: $("ccmOrg").value }), true);
      p.then(function (r) {
        if (EDIT) { var ok = "Tugas " + EDIT.nama + " disimpan: " + r.tugas + " di " + r.posko.length + " posko.";
          return load(true).then(function () { $("ccmForm").open = true; msg(ok); }); }
        else {
          msg("Akun dibuat.");
          $("ccmHasil").innerHTML = '<div class="ccm-hasil"><b>✅ Akun ' + E(r.nama) + " siap dipakai</b> — " + E(r.tugas) + (r.jabatan ? " (" + E(r.jabatan) + ")" : "") + ", " + r.posko.length + " posko." +
            '<pre id="ccmLoginTeks">Login: ' + E(r.login) + (r.temporary_password ? "\nPassword: " + E(r.temporary_password) : "\nPassword: (yang Anda isi)") + "\nAlamat: " + E(location.origin) + "/rescue-net/pages/auth.html</pre>" +
            '<button class="btn mini" type="button" id="ccmSalin">Salin data login</button>' +
            (r.temporary_password ? '<p class="small" style="color:#b42318">Password sementara hanya tampil sekali. Berikan langsung ke orangnya (jangan di grup).</p>' : "") + "</div>";
          $("ccmF").reset(); renderTugas();
        }
        return load(true);
      }).catch(function (e2) { msg(errText(e2).replace(/^.*?Error: /, ""), true); })
        .then(function () { busy = false; $("ccmSimpan").disabled = false; });
    });
  }
  function load(keepForm) {
    return api("member_task_options", { organization: ORG }).then(function (d) {
      OPT = d; var s = section(); if (!s) return;
      if (!keepForm || !$("ccmF")) { s.innerHTML = formHtml(); renderTugas(); }
      else if (EDIT) { setEdit(null); }
      renderList(); s.hidden = false; if ($("ccoTugasJump")) $("ccoTugasJump").hidden = false;
      if (!s.__wired) { s.__wired = 1; wire(); }
    }).catch(function () { var s = section(); if (s) s.hidden = true; if ($("ccoTugasJump")) $("ccoTugasJump").hidden = true; });   // bukan pemilik/wakil: bagian ini tidak tampil
  }
  function refresh(d) {
    var org = d && d.organisasi && d.organisasi.id;
    if (!org || org === ORG) return;
    ORG = org; EDIT = null; load(false);
  }
  window.addEventListener("cco:dashboard", function (e) { refresh(e.detail); });
  if (window.RN_CCO_LAST) refresh(window.RN_CCO_LAST);
  var tries = 0, t = setInterval(function () { tries++; if (ORG || tries > 30) { clearInterval(t); return; } if (window.RN_CCO_LAST) refresh(window.RN_CCO_LAST); }, 1000);
})();
