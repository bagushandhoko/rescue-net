/* Bimbingan opsional Rescue-Net, diadaptasi dari OSIUN v4.
   Konfigurasi halaman menentukan target dan status langkah. Halaman memanggil
   segarkan() setelah render dan menandai tindakan yang dikonfirmasi server. */
(function () {
  "use strict";
  if (window.RNBimbing) return;
  var CFG = null, TUR = false, POS = 0, PILIH = [], BOX = null, POP = null, rafId = 0;
  function lang() { if (window.RN_I18N) return window.RN_I18N.lang; try { return localStorage.getItem("rn-lang") === "en" ? "en" : "id"; } catch (e) { return "id"; } }
  var TX = {
    id: { judul: "Bimbing saya", pilih: "Pilih langkah yang ingin dibimbing. Langkah yang sudah Anda kuasai atau sudah selesai tidak perlu dicentang.",
          sudah: "sudah selesai", kini: "langkah Anda sekarang", mulai: "Mulai bimbingan", batal: "Batal", semua: "Pilih semua", kosong: "Centang minimal satu langkah.",
          lanjut: "Lanjut →", kembali: "← Kembali", selesai: "Selesai", dari: "Bimbingan {a} dari {b}",
          hilang: "Bagian ini belum tampil di layar. Kerjakan langkah sebelumnya dulu, atau klik tombol di bawah.", buka: "Tampilkan bagian ini",
          tanda: "Setelah bimbingan ditutup, bagian berikutnya yang Anda pilih tetap ditandai cincin kuning sampai selesai.",
          matikan: "Matikan bimbingan", berikut: "Berikutnya: " },
    en: { judul: "Guide me", pilih: "Choose the steps you want to be guided through. Skip steps you already know or have finished.",
          sudah: "done", kini: "your current step", mulai: "Start guide", batal: "Cancel", semua: "Select all", kosong: "Tick at least one step.",
          lanjut: "Next →", kembali: "← Back", selesai: "Done", dari: "Guide {a} of {b}",
          hilang: "This part is not on screen yet. Finish the previous step first, or click the button below.", buka: "Show this part",
          tanda: "After closing, the next chosen part stays marked with a yellow ring until finished.",
          matikan: "Turn guide off", berikut: "Next: " }
  };
  function t(k) { return TX[lang()][k]; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function kunci() { return "rn-bimbing-" + CFG.kunci; }
  function bacaPilih() {
    try { var a = JSON.parse(localStorage.getItem(kunci()) || "[]"); return Array.isArray(a) ? a.filter(function (x) { return typeof x === "number"; }) : []; }
    catch (e) { return []; }
  }
  function simpanPilih() { try { localStorage.setItem(kunci(), JSON.stringify(PILIH)); } catch (e) {} }
  var hasil = new Set(), tutupMenu = null, pemicu = null, mode = null, bahasa = null, target = null;
  function tersedia(l) { return !l.tersedia || l.tersedia(); }
  function selesai(i) {
    var l = CFG.langkah[i];
    return !!(hasil.has(l.hasil) || (l.selesai && l.selesai()));
  }
  function sisa() { return PILIH.filter(function (i) { return !selesai(i) && tersedia(CFG.langkah[i]); }); }
  function teks(l) { return l[lang()] || l.id; }

  var css = document.createElement("style");
  css.textContent =
    "@keyframes rn-guideDenyut{0%,100%{box-shadow:0 0 0 2px #f59e0b,0 0 0 6px rgba(245,158,11,.25)}50%{box-shadow:0 0 0 3px #ae432c,0 0 0 12px rgba(251,191,36,.08)}}" +
    ".rn-guide-berikut{animation:rn-guideDenyut 1.8s ease-in-out infinite;border-radius:8px}" +
    ".rn-guide-label{position:absolute;top:-11px;right:12px;z-index:5;background:#f59e0b;color:#1f1300;font:700 11px/1 system-ui,sans-serif;padding:4px 8px;border-radius:999px;position:absolute;pointer-events:none;white-space:nowrap;max-width:80%;overflow:hidden;text-overflow:ellipsis}" +
    "@media (prefers-reduced-motion:reduce){.rn-guide-berikut{animation:none;box-shadow:0 0 0 3px #f59e0b}}" +
    ".rn-guide-sorot{position:fixed;z-index:9998;border-radius:12px;box-shadow:0 0 0 9999px rgba(2,8,23,.62),0 0 0 3px #ae432c;pointer-events:none;transition:all .25s ease}" +
    ".rn-guide-pop{position:fixed;z-index:9999;width:min(360px,calc(100vw - 24px));box-sizing:border-box;max-height:calc(100dvh - 24px);overflow:auto;background:#fff8f3;color:#39231d;border:1px solid #f59e0b;border-radius:14px;padding:14px 14px 12px;box-shadow:0 14px 40px rgba(0,0,0,.5);font:14px/1.5 system-ui,sans-serif}" +
    ".rn-guide-menu{width:min(240px,calc(100vw - 24px));display:grid;gap:6px}.rn-guide-pop a{color:#9d3722;text-decoration:underline}" +
    ".rn-guide-pop h4{margin:2px 0 6px;font-size:16px;color:#ae432c}.rn-guide-pop .rn-guide-dari{font-size:12px;color:#674b42}.rn-guide-pop p{margin:0 0 10px}" +
    ".rn-guide-row{display:flex;gap:8px;justify-content:space-between;align-items:center;flex-wrap:wrap}" +
    ".rn-guide-pop button{border:1px solid #bc7968;background:transparent;color:#39231d;border-radius:9px;padding:6px 11px;font:600 13px system-ui,sans-serif;cursor:pointer}" +
    ".rn-guide-pop button.rn-guide-p{background:#f59e0b;border-color:#f59e0b;color:#1f1300}.rn-guide-pop button:disabled{opacity:.4;cursor:default}" +
    ".rn-guide-pop .rn-guide-kecil{margin-top:9px;padding-top:8px;border-top:1px solid rgba(147,164,195,.3);font-size:12px;color:#674b42}" +
    ".rn-guide-daftar{list-style:none;margin:0 0 10px;padding:0}.rn-guide-daftar li{border-bottom:1px solid rgba(147,164,195,.2)}" +
    ".rn-guide-daftar label{display:flex;gap:9px;align-items:flex-start;padding:7px 2px;cursor:pointer}.rn-guide-daftar input{margin-top:4px;width:16px;height:16px;accent-color:#f59e0b}" +
    ".rn-guide-daftar small{display:block;color:#674b42}.rn-guide-tag{font-size:11px;font-weight:700;border-radius:999px;padding:1px 7px;margin-left:4px}" +
    ".rn-guide-tag.ok{background:#14532d;color:#86efac}.rn-guide-tag.kini{background:#f59e0b;color:#1f1300}";
  (document.head || document.documentElement).appendChild(css);

  function terlihat(el) {
    if (!el || el.closest("[hidden]") || !el.getClientRects().length) return false;
    var details = el.closest("details:not([open])");
    return !details || details === el || details.querySelector("summary")?.contains(el);
  }
  function cari(sel) {
    var a = [].concat(sel || []);
    for (var k = 0; k < a.length; k++) {
      var el = a[k] && document.querySelector(a[k]);
      if (terlihat(el)) return el;
    }
    return null;
  }
  function wadah() {
    if (!BOX) { BOX = document.createElement("div"); BOX.className = "rn-guide-sorot"; BOX.hidden = true; document.body.appendChild(BOX); }
    if (!POP) {
      POP = document.createElement("div"); POP.className = "rn-guide-pop"; POP.hidden = true;
      POP.setAttribute("role", "dialog"); POP.setAttribute("aria-live", "polite");
      POP.setAttribute("data-no-i18n", "");
      document.body.appendChild(POP);
      POP.addEventListener("click", klik);
    }
  }

  /* ---------- tanda langkah berikutnya: hanya bila bimbingan aktif & langkah itu dipilih ---------- */
  function bersihTanda() {
    [].forEach.call(document.querySelectorAll(".rn-guide-berikut"), function (e) { e.classList.remove("rn-guide-berikut"); });
    [].forEach.call(document.querySelectorAll(".rn-guide-label"), function (e) { e.remove(); });
  }
  function pasangTanda() {
    bersihTanda();
    if (!CFG || TUR || !PILIH.length) return;
    var belum = sisa();
    if (!belum.length) {
      if (PILIH.every(selesai)) { PILIH = []; simpanPilih(); }
      return;
    }
    var l = CFG.langkah[belum[0]], el = l && cari(l.sel);
    if (!el) return;
    el.classList.add("rn-guide-berikut");
    if (el.matches("input, select, textarea")) return;
    if (getComputedStyle(el).position === "static") return;
    var lb = document.createElement("span");
    lb.className = "rn-guide-label";
    lb.textContent = "→ " + t("berikut") + teks(l).j;
    el.appendChild(lb);
  }

  /* ---------- layar pilihan langkah ---------- */
  function pilihan() {
    if (!CFG) return;
    wadah(); TUR = false; mode = "pilih"; bahasa = lang(); bersihTanda();
    var lama = bacaPilih(), n = CFG.langkah.findIndex(function (l, i) { return tersedia(l) && !selesai(i); });
    POP.innerHTML = "<h4>🧭 " + esc(t("judul")) + "</h4><p>" + esc(t("pilih")) + "</p><ul class=\"rn-guide-daftar\">" +
      CFG.langkah.map(function (l, i) {
        if (!tersedia(l)) return "";
        var tx = teks(l), done = selesai(i), now = n === i;
        var cek = lama.length ? lama.indexOf(i) >= 0 : !done;
        return '<li><label><input type="checkbox" value="' + i + '"' + (cek ? " checked" : "") + "><span><b>" + esc(tx.j) + "</b>" +
          (done ? '<span class="rn-guide-tag ok">✓ ' + esc(t("sudah")) + "</span>" : now ? '<span class="rn-guide-tag kini">' + esc(t("kini")) + "</span>" : "") +
          "<small>" + esc(tx.t) + "</small></span></label></li>";
      }).join("") + "</ul>" +
      '<p class="rn-guide-err" style="color:#9b2118;margin:0 0 8px" hidden>' + esc(t("kosong")) + "</p>" +
      '<div class="rn-guide-row"><button type="button" data-rn-guide="semua">' + esc(t("semua")) + "</button>" +
      '<span><button type="button" data-rn-guide="batal">' + esc(t("batal")) + '</button> <button type="button" class="rn-guide-p" data-rn-guide="mulai">' + esc(t("mulai")) + "</button></span></div>" +
      (lama.length ? '<div class="rn-guide-row rn-guide-kecil"><span></span><button type="button" data-rn-guide="matikan">' + esc(t("matikan")) + "</button></div>" : "");
    BOX.hidden = true; POP.hidden = false;
    POP.style.left = Math.max(12, (window.innerWidth - POP.offsetWidth) / 2) + "px";
    POP.style.top = Math.max(12, (window.innerHeight - POP.offsetHeight) / 2) + "px";
    var f = POP.querySelector(".rn-guide-p"); if (f) f.focus({ preventScroll: true });
  }

  /* ---------- tur melayang (hanya langkah terpilih) ---------- */
  function letak() {
    rafId = 0;
    if (!TUR || !POP) return;
    var l = CFG.langkah[PILIH[POS]], el = l && cari(l.sel), vw = window.innerWidth, vh = window.innerHeight;
    if (!el) {
      BOX.hidden = true;
      POP.style.left = Math.max(12, (vw - POP.offsetWidth) / 2) + "px";
      POP.style.top = Math.max(12, (vh - POP.offsetHeight) / 2) + "px";
      return;
    }
    BOX.hidden = false;
    var r = el.getBoundingClientRect(), pad = 6;
    BOX.style.left = (r.left - pad) + "px"; BOX.style.top = (r.top - pad) + "px";
    BOX.style.width = (r.width + pad * 2) + "px"; BOX.style.height = (r.height + pad * 2) + "px";
    var pw = POP.offsetWidth, ph = POP.offsetHeight, top;
    if (r.bottom + 12 + ph < vh) top = r.bottom + 12;
    else if (r.top - 12 - ph > 0) top = r.top - 12 - ph;
    else top = Math.max(12, vh - ph - 12);
    POP.style.left = Math.max(12, Math.min(r.left, vw - pw - 12)) + "px"; POP.style.top = top + "px";
  }
  function jadwal() { if (!rafId) rafId = requestAnimationFrame(letak); }
  function tampil(p, perbarui) {
    POS = Math.max(0, Math.min(p, PILIH.length - 1));
    var l = CFG.langkah[PILIH[POS]], tx = teks(l), el = cari(l.sel);
    mode = "tur"; bahasa = lang(); target = el;
    POP.innerHTML =
      '<div class="rn-guide-dari">' + esc(t("dari").replace("{a}", POS + 1).replace("{b}", PILIH.length)) + "</div>" +
      "<h4>" + esc(tx.j) + "</h4><p>" + esc(tx.t) + "</p>" +
      (l.href ? '<p><a href="' + esc(l.href) + '">' + esc(tx.link) + '</a></p>' : "") +
      (el ? "" : '<p style="color:#ae432c">' + esc(t("hilang")) + "</p>") +
      '<div class="rn-guide-row"><button type="button" data-rn-guide="kembali"' + (POS ? "" : " disabled") + ">" + esc(t("kembali")) + "</button>" +
      (el || !l.siapkan ? "" : '<button type="button" data-rn-guide="siapkan">' + esc(t("buka")) + "</button>") +
      (POS < PILIH.length - 1
        ? '<button type="button" class="rn-guide-p" data-rn-guide="lanjut">' + esc(t("lanjut")) + "</button>"
        : '<button type="button" class="rn-guide-p" data-rn-guide="tutup">' + esc(t("selesai")) + "</button>") + "</div>" +
      '<div class="rn-guide-row rn-guide-kecil"><span style="flex:1;min-width:160px">' + esc(t("tanda")) + '</span><button type="button" data-rn-guide="matikan">' + esc(t("matikan")) + "</button></div>";
    if (el && !perbarui) {
      var r = el.getBoundingClientRect();
      if (r.top < 70 || r.bottom > window.innerHeight - 40) el.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    jadwal(); setTimeout(jadwal, 350);
    var f = POP.querySelector(".rn-guide-p");
    if (f && !perbarui) f.focus({ preventScroll: true });
  }
  function mulaiTur() {
    var cek = [].map.call(POP.querySelectorAll(".rn-guide-daftar input:checked"), function (x) { return +x.value; });
    if (!cek.length) { POP.querySelector(".rn-guide-err").hidden = false; return; }
    PILIH = cek.sort(function (a, b) { return a - b; }); simpanPilih();
    TUR = true; bersihTanda();
    var awal = PILIH.indexOf(sisa()[0]);
    tampil(awal < 0 ? 0 : awal);
  }
  function tutup() {
    TUR = false; mode = null;
    if (POP && POP.contains(document.activeElement)) pemicu?.focus({ preventScroll: true });
    if (BOX) BOX.hidden = true;
    if (POP) POP.hidden = true;
    pasangTanda();
  }
  function selesaiSemua() {
    PILIH = []; simpanPilih(); TUR = false; if (BOX) BOX.hidden = true; bersihTanda();
    mode = "selesai"; bahasa = lang();
    POP.innerHTML = "<h4>🎉 " + esc(lang() === "en" ? "All chosen steps are done" : "Semua langkah pilihan selesai") + "</h4><p>" +
      esc(lang() === "en" ? "Great work. You can open the guide again from the ? button anytime." : "Bagus. Bimbingan bisa dibuka lagi kapan saja dari tombol ?.") +
      '</p><div class="rn-guide-row"><span></span><button type="button" class="rn-guide-p" data-rn-guide="tutup">' + esc(t("selesai")) + "</button></div>";
    POP.hidden = false;
    POP.style.left = Math.max(12, (window.innerWidth - POP.offsetWidth) / 2) + "px";
    POP.style.top = Math.max(12, (window.innerHeight - POP.offsetHeight) / 2) + "px";
    POP.querySelector(".rn-guide-p").focus({ preventScroll: true });
  }
  function matikan() { PILIH = []; simpanPilih(); tutup(); bersihTanda(); }
  function klik(e) {
    var b = e.target.closest("[data-rn-guide]"); if (!b) return;
    var a = b.getAttribute("data-rn-guide");
    if (a === "mulai") mulaiTur();
    else if (a === "semua") [].forEach.call(POP.querySelectorAll(".rn-guide-daftar input"), function (x) { x.checked = true; });
    else if (a === "batal" || a === "tutup") tutup();
    else if (a === "matikan") matikan();
    else if (a === "lanjut") tampil(POS + 1);
    else if (a === "kembali") tampil(POS - 1);
    else if (a === "siapkan") {
      CFG.langkah[PILIH[POS]].siapkan();
      tampil(POS);
    }
  }

  function menuBantuan(b) {
    if (tutupMenu) { tutupMenu(true); return; }
    pemicu = b;
    if (POP && !POP.hidden) tutup();
    var en = lang() === "en", m = document.createElement("div");
    m.id = "rnGuideMenu";
    m.setAttribute("data-no-i18n", "");
    m.setAttribute("role", "group");
    m.setAttribute("aria-label", en ? "Help" : "Bantuan");
    m.className = "rn-guide-pop rn-guide-menu";
    m.innerHTML =
      '<button type="button" data-m="baca">' + (en ? "Read the manual" : "Baca manual") + '</button>' +
      '<button type="button" data-m="bimbing">' + esc(t("judul")) + '</button>' +
      (PILIH.length ? '<button type="button" data-m="matikan">' + esc(t("matikan")) + '</button>' : "");
    document.body.appendChild(m);
    var r = b.getBoundingClientRect();
    m.style.top = Math.max(12, Math.min(r.bottom + 8, innerHeight - m.offsetHeight - 12)) + "px";
    m.style.left = Math.max(12, Math.min(r.left, innerWidth - m.offsetWidth - 12)) + "px";
    b.setAttribute("aria-expanded", "true");
    tutupMenu = function (fokus) {
      m.remove();
      b.setAttribute("aria-expanded", "false");
      if (fokus) b.focus({ preventScroll: true });
      document.removeEventListener("click", luar, true);
      tutupMenu = null;
    };
    function luar(e) { if (!m.contains(e.target) && !b.contains(e.target)) tutupMenu(false); }
    document.addEventListener("click", luar, true);
    m.addEventListener("click", function (e) {
      var action = e.target.closest("[data-m]")?.dataset.m;
      if (!action) return;
      tutupMenu(true);
      if (action === "baca") window.RN_HELP.buka();
      else if (action === "bimbing") pilihan();
      else matikan();
    });
    m.querySelector("button").focus({ preventScroll: true });
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest?.("#rnPoskoHelp");
    if (!b || !window.RN_HELP || !CFG) return;
    e.preventDefault(); e.stopImmediatePropagation();
    menuBantuan(b);
  }, true);
  window.addEventListener("resize", jadwal);
  window.addEventListener("scroll", jadwal, true);
  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.key !== "Escape" || document.querySelector("dialog[open], .rn-ph-ov")) return;
    if (tutupMenu) tutupMenu(true);
    else if (POP && !POP.hidden) tutup();
  });

  window.RNBimbing = {
    segarkan: function (langkah) {
      if (langkah) hasil.add(langkah);
      CFG = CFG || window.RN_BIMBING_CFG;
      if (!CFG) return;
      if (TUR) {
        var aktif = PILIH[POS], l = CFG.langkah[aktif];
        if (selesai(aktif) || !tersedia(l)) {
          var berikut = sisa();
          if (!berikut.length) {
            if (PILIH.every(selesai)) selesaiSemua();
            else tutup();
            return;
          }
          var maju = berikut.find(function (i) { return i > aktif; });
          tampil(PILIH.indexOf(maju ?? berikut[0]));
        } else if (target !== cari(l.sel) || bahasa !== lang()) tampil(POS, true);
        else jadwal();
      } else if (mode !== "pilih") {
        PILIH = bacaPilih().filter(function (i) { return Number.isInteger(i) && CFG.langkah[i]; });
        pasangTanda();
      }
    }
  };
  var perbarui = function () { window.RNBimbing.segarkan(); };
  var tunggu = function () { setTimeout(perbarui, 0); };
  document.addEventListener("input", tunggu);
  document.addEventListener("change", tunggu);
  document.addEventListener("reset", tunggu);
  document.addEventListener("toggle", tunggu, true);
  document.addEventListener("click", function (e) {
    if (!e.target.closest?.(".rn-lang button")) return;
    if (tutupMenu) tutupMenu(false);
    setTimeout(function () {
      if (mode === "pilih") {
        var checked = new Set(Array.from(POP.querySelectorAll("input:checked"), function (el) { return el.value; }));
        pilihan();
        POP.querySelectorAll("input").forEach(function (el) { el.checked = checked.has(el.value); });
      } else if (mode === "selesai") selesaiSemua();
      else perbarui();
    }, 0);
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", perbarui);
  else perbarui();
})();
