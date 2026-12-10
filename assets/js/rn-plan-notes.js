/* Catatan rencana kerja untuk pusat komando (owner 10 Des 2026): petugas / supervisor menulis masalah, usulan,
   atau pelajaran; pusat komando menanggapi dan menandai Sedang dipelajari / Sudah dipecahkan / Dicatat.
   Pakai: RNPlanNotes.mount(elemen, projectId) — elemen boleh <details> atau <div>. */
(function () {
  "use strict";
  var M = "rescue_net.api_supervisi.";
  var E = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function api(name, data, post) { return window.RN_FRAPPE.call(M + name, data || {}, { method: post ? "POST" : "GET" }); }
  function err(e) { return String((e && (e.message || e.exc)) || e || "Gagal").replace(/^.*?Error: /, ""); }

  function item(n, d) {
    var h = '<div class="rpn-it" data-note="' + E(n.id) + '"><div class="rpn-h"><b>' + E(n.jenis_label) + '</b><span class="rpn-st ' + E(n.status) + '">' + E(n.status_label) + "</span></div>" +
      '<div style="white-space:pre-wrap;margin:4px 0">' + E(n.teks) + '</div><small>' + E(n.penulis || "") + " · " + E(n.waktu) + "</small>";
    if (n.tanggapan) h += '<div class="rpn-res"><b>Tanggapan pusat</b> — ' + E(n.penanggap) + " · " + E(n.ditanggapi) + '<div style="white-space:pre-wrap">' + E(n.tanggapan) + "</div></div>";
    if (d.pusat) {
      h += '<form data-respond="' + E(n.id) + '"><textarea name="r" placeholder="Tanggapan / jalan keluar dari pusat…" maxlength="3000">' + "</textarea>" +
        '<div class="rpn-row"><select name="s">' + d.status.filter(function (s) { return s.id !== "open"; }).map(function (s) {
          return '<option value="' + E(s.id) + '"' + (s.id === "solved" ? " selected" : "") + ">" + E(s.label) + "</option>"; }).join("") +
        '</select><button class="btn mini" type="submit">Simpan tanggapan</button><span class="small" data-m></span></div></form>';
    }
    return h + "</div>";
  }
  function render(box, pid, d) {
    var open = d.notes.filter(function (n) { return n.status === "open" || n.status === "in_review"; }).length;
    box.innerHTML = '<div class="rpn"><b>📝 Catatan untuk pusat komando</b> <small class="small">(' + d.notes.length + " catatan" + (open ? ", " + open + " menunggu" : "") + ")</small>" +
      '<form data-add><div class="rpn-row"><select name="k" aria-label="Jenis catatan">' + d.jenis.map(function (j) { return '<option value="' + E(j.id) + '">' + E(j.label) + "</option>"; }).join("") +
      '</select></div><textarea name="t" required maxlength="3000" placeholder="Tulis masalah yang perlu dipecahkan pusat, usulan, atau pelajaran dari lapangan…"></textarea>' +
      '<div class="rpn-row"><button class="btn mini primary" type="submit">Kirim ke pusat</button><span class="small" data-m></span></div></form>' +
      (d.notes.length ? d.notes.map(function (n) { return item(n, d); }).join("") : '<p class="small">Belum ada catatan.</p>') + "</div>";
    box.querySelector("[data-add]").onsubmit = function (e) {
      e.preventDefault(); var f = e.target, m = f.querySelector("[data-m]"), b = f.querySelector("button");
      if (!f.t.value.trim()) { m.textContent = "Isi catatan dulu."; return; }
      b.disabled = true; m.textContent = "Mengirim…";
      api("plan_note_add", { project_id: pid, note_text: f.t.value.trim(), note_kind: f.k.value }, true)
        .then(function () { load(box, pid); }).catch(function (x) { m.textContent = err(x); b.disabled = false; });
    };
    box.querySelectorAll("[data-respond]").forEach(function (f) {
      f.onsubmit = function (e) {
        e.preventDefault(); var m = f.querySelector("[data-m]"), b = f.querySelector("button"); b.disabled = true; m.textContent = "Menyimpan…";
        api("plan_note_respond", { note: f.getAttribute("data-respond"), response: f.r.value.trim(), status: f.s.value }, true)
          .then(function () { load(box, pid); if (window.RNPlanNotes.onChange) window.RNPlanNotes.onChange(); })
          .catch(function (x) { m.textContent = err(x); b.disabled = false; });
      };
    });
  }
  function load(box, pid) {
    box.innerHTML = '<p class="small">Memuat catatan…</p>';
    return api("plan_notes", { project_id: pid }).then(function (d) { render(box, pid, d); })
      .catch(function (x) { box.innerHTML = '<p class="small">' + E(err(x)) + "</p>"; });
  }
  if (!document.getElementById("rpn-css")) {
    var st = document.createElement("style"); st.id = "rpn-css";
    st.textContent = ".rpn{margin-top:8px;border-top:1px dashed #e3d6d0;padding-top:8px}.rpn-it{border:1px solid #eee4df;border-radius:10px;padding:8px;margin:6px 0;font-size:13px}.rpn-it .rpn-h{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.rpn-st{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:700;background:#fef0c7;color:#b54708}.rpn-st.solved,.rpn-st.noted{background:#dcfae6;color:#067647}.rpn-st.in_review{background:#e0eaff;color:#1d4ed8}.rpn-res{margin-top:6px;background:#f0fdf4;border-radius:8px;padding:6px 8px}.rpn form{display:grid;gap:6px;margin-top:6px}.rpn textarea{min-height:64px;width:100%;box-sizing:border-box}.rpn-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}details.rpn-d{margin-top:8px;border-top:1px solid #eee4df;padding-top:6px}details.rpn-d>summary{cursor:pointer;font-weight:700;color:#8f321f}";
    (document.head || document.documentElement).appendChild(st);
  }
  window.RNPlanNotes = {
    mount: function (el, pid) {
      if (!el || !pid) return;
      if (el.tagName === "DETAILS") {
        var inner = el.querySelector(".rpn-box") || el.appendChild(Object.assign(document.createElement("div"), { className: "rpn-box" }));
        el.addEventListener("toggle", function () { if (el.open && !inner.__loaded) { inner.__loaded = 1; load(inner, pid); } });
        if (el.open) { inner.__loaded = 1; load(inner, pid); }
      } else load(el, pid);
    },
    load: load
  };
})();
