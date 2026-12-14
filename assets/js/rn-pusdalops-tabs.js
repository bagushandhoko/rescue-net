/* Pusdalops satu menu bertab (owner 14 Des 2026: "jadi di satu menu saja, bagi dengan tab; ada bagian yang hanya
 * diketahui pusat, tergantung loginnya"). Baris tab di atas halaman yang sudah ada:
 *   Situasi Bencana (war-room, semua) · Instansi (cc-organisasi, pengurus/komando) ·
 *   Log Piket (dms-modul?menu=pusdalops, anggota organisasi tertutup) · Khusus Pusat (komando-pusat, pemilik komando pusat).
 * Tab hanya disembunyikan di layar; batas sebenarnya tetap di server (my_orgs, command_overview, api_dms). */
(function () {
  "use strict";
  const page = (location.pathname.split("/").pop() || "").toLowerCase();
  const params = new URLSearchParams(location.search);
  if (page === "dms-modul.html" && params.get("menu") !== "pusdalops") return;
  const api = "/rescue-net-frappe/api/method/rescue_net.";
  const dms = /disastermanagement/i.test(location.hostname) || document.documentElement.classList.contains("rn-dms-tema");
  const event = params.get("event") || params.get("disaster_event") || "";
  const withEvent = (href) => event ? href + (href.includes("?") ? "&" : "?") + "event=" + encodeURIComponent(event) : href;

  const TABS = [
    { key: "bencana", label: "Situasi Bencana", href: "war-room.html", pages: ["war-room.html"], note: "semua organisasi" },
    { key: "instansi", label: dms ? "Instansi" : "Organisasi", href: "cc-organisasi.html", pages: ["cc-organisasi.html"], note: "pengurus organisasi" },
    { key: "piket", label: "Log Piket", href: "dms-modul.html?asal=rn&menu=pusdalops", pages: ["dms-modul.html"], note: "anggota organisasi tertutup" },
    { key: "pusat", label: "🔒 Khusus Pusat", href: "komando-pusat.html", pages: ["komando-pusat.html"], note: "pemilik komando pusat" }
  ];

  async function get(method) {
    const r = await fetch(api + method, { credentials: "same-origin", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return (await r.json()).message || {};
  }

  // Siapa yang login menentukan tab. Disimpan 5 menit per sesi agar pindah tab tidak memanggil server lagi.
  async function access() {
    // Cache per akun (cookie user_id dari Frappe): hasil saat belum login tidak boleh terbawa setelah login.
    const uid = (document.cookie.match(/(?:^|; )user_id=([^;]*)/) || [])[1] || "Guest";
    if (uid === "Guest") return { instansi: false, piket: false, pusat: false };
    const key = "rn_pusdalops_tabs:" + uid;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || "null");
      if (saved && Date.now() - saved.t < 300000) return saved.v;
    } catch (_) {}
    const [orgs, cmd, tpl] = await Promise.all([
      get("api_org_cc.my_orgs").catch(() => null),
      get("api_command.command_status").catch(() => null),
      get("api_org_profile.my_operation_template").catch(() => null)
    ]);
    const v = {
      instansi: !!(orgs && (orgs.super_admin || (orgs.orgs || []).length)),
      piket: !!(tpl && tpl.template && tpl.template !== "umum"),
      pusat: !!(cmd && ((cmd.owned_centers || []).length || cmd.is_system_manager))
    };
    // Jangan simpan bila ada panggilan gagal: coba lagi di halaman berikutnya.
    if (orgs && cmd && tpl) { try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch (_) {} }
    return v;
  }

  function style() {
    if (document.getElementById("rn-pdl-css")) return;
    const s = document.createElement("style");
    s.id = "rn-pdl-css";
    s.textContent = ".rn-pdl{margin:0 0 14px;padding:10px 12px;border:1px solid rgba(127,140,155,.45);border-radius:10px}"
      + ".rn-pdl b{display:block;margin:0 0 8px;font-size:1rem}"
      + ".rn-pdl nav{display:flex;flex-wrap:wrap;gap:8px}"
      + ".rn-pdl a{display:inline-flex;align-items:center;min-height:42px;padding:6px 14px;border-radius:8px;border:1px solid rgba(127,140,155,.6);color:inherit;text-decoration:none;font-weight:600}"
      + ".rn-pdl a[aria-current=page]{background:#f59e0b;border-color:#f59e0b;color:#111a24}"
      + ".rn-pdl small{display:block;margin-top:8px;opacity:.8;font-size:.82rem}"
      + "html.rn-dms-tema .rn-pdl a:not([aria-current=page]){background:#fff!important;color:#1f2937!important;border-color:#94a3b8!important}"
      + "html.rn-dms-tema .rn-pdl a[aria-current=page]{background:#c2410c!important;border-color:#c2410c!important;color:#fff!important}";
    document.head.append(s);
  }

  async function render() {
    let v;
    try { v = await access(); } catch (_) { return; }
    const shown = TABS.filter((t) => t.key === "bencana" || v[t.key]);  // tab tanpa hak tidak tampil, juga di halamannya sendiri
    if (shown.length < 2) return;  // tamu / akun tanpa organisasi: cukup halaman Situasi Bencana
    style();
    const box = document.createElement("section");
    box.className = "rn-pdl";
    box.setAttribute("aria-label", dms ? "Pusdalops" : "Control Centre");
    const title = document.createElement("b");
    title.textContent = dms ? "Pusdalops" : "Control Centre";
    const nav = document.createElement("nav");
    for (const t of shown) {
      const a = document.createElement("a");
      a.href = withEvent(t.href);
      a.textContent = t.label;
      a.title = "Untuk " + t.note;
      a.dataset.tab = t.key;
      if (t.pages.includes(page)) a.setAttribute("aria-current", "page");
      nav.append(a);
    }
    const note = document.createElement("small");
    note.textContent = "Tab yang tampil mengikuti akun Anda." + (v.pusat ? " Tab 🔒 Khusus Pusat (persetujuan, akun, struktur komando) hanya terlihat oleh pusat." : "");
    box.append(title, nav, note);
    const main = document.querySelector("main");
    if (main) main.prepend(box); else document.body.prepend(box);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", render); else render();
})();
