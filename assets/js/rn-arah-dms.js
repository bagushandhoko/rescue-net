/* Owner 14 Des 2026: "supaya tidak terkesan sama, forward user instansi resmi ke DMS. Registrasi & menu RN hanya
 * organisasi kemasyarakatan dan komunitas; instansi resmi diarahkan ke DMS dengan menu spesifiknya."
 * Hanya berjalan di rescue-net.online (DMS memakai berkas yang sama, jadi host lain dibiarkan):
 *  1. Halaman khusus instansi (Menu Instansi, modul instansi) dibuka di DMS.
 *  2. Akun yang organisasinya instansi resmi (organisasi tertutup bertemplate BNPB-BPBD / TNI-POLRI / PMI /
 *     Kementerian / Pemda, lihat api_org_profile.my_operation_template) dialihkan ke halaman yang sama di DMS.
 *     Super admin (System Manager) tidak dialihkan.
 *  3. Di RN, pilihan instansi disembunyikan (registrasi, template operasi, menu) lewat kelas html.rn-tanpa-instansi.
 * Server tetap sama (DMS memakai backend RN), jadi tidak ada data yang dipindah. */
(function () {
  "use strict";
  if (window.__rnArahDms) return;
  window.__rnArahDms = true;
  if (!/^(www\.)?rescue-net\.online$/i.test(location.hostname) && !window.RN_ARAH_DMS_UJI) return;

  const DMS = "https://disastermanagement.online/rescue-net/";
  const page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const INSTANSI_PAGES = ["menu-instansi.html", "dms-modul.html"];
  const api = "/rescue-net-frappe/api/method/rescue_net.";

  document.documentElement.classList.add("rn-tanpa-instansi");
  const css = document.createElement("style");
  css.textContent = "html.rn-tanpa-instansi .rn-hanya-dms,html.rn-tanpa-instansi [data-rn-instansi],"
    + "html.rn-tanpa-instansi a[href*='menu-instansi.html'],html.rn-tanpa-instansi a[href*='dms-modul.html']{display:none!important}"
    + "html:not(.rn-tanpa-instansi) .rn-hanya-rn{display:none!important}";
  (document.head || document.documentElement).appendChild(css);

  function target() {
    if (page === "index.html" || page === "") return DMS;
    if (page === "auth.html") return DMS + "pages/menu-instansi.html";
    return DMS + "pages/" + page + location.search + location.hash;
  }
  function go(message) {
    try {
      const box = document.createElement("div");
      box.setAttribute("role", "status");
      box.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;"
        + "background:rgba(9,14,26,.92);color:#fff;font:600 17px/1.5 system-ui,sans-serif;padding:24px;text-align:center";
      box.textContent = message;
      (document.body || document.documentElement).appendChild(box);
    } catch (_) {}
    setTimeout(function () { location.replace(target()); }, 1200);
  }

  if (INSTANSI_PAGES.includes(page)) {
    go("Menu instansi resmi ada di DMS (Disaster Management System). Mengalihkan…");
    return;
  }

  const uid = (document.cookie.match(/(?:^|; )user_id=([^;]*)/) || [])[1] || "Guest";
  if (uid === "Guest") return;
  const key = "rn_arah_dms:" + uid;
  let saved = null;
  try { saved = sessionStorage.getItem(key); } catch (_) {}
  if (saved === "rn") return;
  if (saved === "dms") { go("Akun instansi resmi memakai DMS. Mengalihkan…"); return; }

  async function get(method) {
    const r = await fetch(api + method, { credentials: "same-origin", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return (await r.json()).message || {};
  }
  Promise.all([get("api_auth.session_info"), get("api_org_profile.my_operation_template")]).then(function (res) {
    const sess = res[0] || {}, tpl = res[1] || {};
    if (!sess.user || sess.user === "Guest") return;
    const instansi = !!(tpl.template && tpl.template !== "umum") && !sess.is_system_manager;
    try { sessionStorage.setItem(key, instansi ? "dms" : "rn"); } catch (_) {}
    if (!instansi) return;
    const org = (tpl.organizations || []).find(function (o) { return o.template !== "umum"; });
    const nama = org ? (org.title || org.organization || "") : "";
    go("Akun instansi resmi" + (nama ? " (" + nama + ")" : "") + " memakai DMS. Mengalihkan…");
  }).catch(function () { /* gagal cek: tetap di RN, coba lagi di halaman berikutnya */ });
})();
