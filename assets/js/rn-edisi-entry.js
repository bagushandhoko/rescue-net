// DMS di disastermanagement.online (owner 23 Nov 2026): halaman pertama = login DMS; sesudah login memakai
// halaman RN apa adanya, hanya warnanya tema DMS (biru tua + oranye, assets/css/rn-dms-tema.css).
// Bingkai lama (edisi-tertutup.html: peta tengah + jendela) tidak dipakai lagi.
(() => {
  "use strict";
  if (!["disastermanagement.online", "www.disastermanagement.online"].includes(location.hostname) && !window.RN_DMS_FORCE) return;
  const script = document.currentScript;
  const html = document.documentElement;
  html.classList.add("rn-dms-tema");
  if (!document.querySelector('link[href*="rn-dms-tema.css"]')) {
    const theme = document.createElement("link");
    theme.rel = "stylesheet";
    theme.href = new URL("../css/rn-dms-tema.css?v=tema-20261210", script.src).href;
    document.head.append(theme);
  }
  // Nama komersial DMS (keputusan owner 22 Nov): ganti nama merek di header & judul tab.
  const brand = () => {
    document.querySelectorAll(".rn-public-brand-name").forEach((n) => { if (n.textContent.trim() !== "DMS") n.textContent = "DMS"; });
    if (/Rescue-?Net/i.test(document.title)) document.title = document.title.replace(/Rescue-?Net/gi, "DMS");
  };
  // Owner 11 Des 2026: "samakan menu DMS dengan RN, hilangkan registrasi dan menu yang terasa publik
  // (DMS untuk organisasi formal pemerintah)". Menu tetap menu RN; di DMS saja disaring & diberi label resmi.
  const MENU_PUBLIK = ["index.html", "mockup.html", "scenario-tested.html", "manual-teknis.html",
    "laporan-masyarakat.html", "kirim-bantuan.html", "saran.html", "auth.html"];
  const LABEL_PUBLIK = ["Home", "Beranda", "Donasi", "Rancangan Arsitektur", "Login/registrasi", "Login / Registrasi"];
  const LABEL_RESMI = {
    "About Us": "Panduan", "Tentang Kami": "Panduan",
    "Registrasi & Verifikasi Posko": "Verifikasi Posko", "Registrasi Bencana Baru": "Tetapkan Bencana Baru",
    "Daftarkan Posko Baru": "Tambah Posko", "Program Donasi": "Program Khusus",
    "Donasi & Program Khusus": "Program Khusus", "Manual Rescue Net": "Manual DMS",
    // owner 11 Des 2026: istilah resmi penanggulangan bencana (gaya BNPB/BPBD), hanya di DMS
    "Control Centre": "Pusdalops", "Control Centre Organisasi": "Pusdalops Instansi", "Bencana Aktif": "Status Kejadian Bencana",
    "Posko": "Posko & Satgas", "Modul": "Klaster Penanganan", "Komando & Admin": "Komando & Administrasi",
    "Koordinasi Organisasi": "Koordinasi Antarinstansi", "Organisasi": "Instansi", "Install App": "Pasang Aplikasi",
    "Contact Directory": "Direktori Kontak", "Posko Evidence": "Bukti Lapangan", "Posko Resource": "Sumber Daya Posko",
    "Recovery Program & Alat Kerja": "Pemulihan & Alat Kerja", "AI Analyst": "Analisis AI", "Search & Found": "Pencarian & Penemuan",
    "Sistem Verifikasi": "Verifikasi Data", "Dashboard Posko": "Dasbor Posko", "Pindai Barcode / QR": "Pindai Kode QR"
  };
  const AREA_MENU = "header,nav,aside,footer,.rn-public-header,[class*=drawer],[class*=menu],[class*=sidebar]";
  const ubahLabel = (el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.nodeValue.trim();
      if (LABEL_RESMI[t]) n.nodeValue = n.nodeValue.replace(t, LABEL_RESMI[t]);
    }
  };
  const rapikanMenu = () => {
    document.querySelectorAll("a, button, summary").forEach((el) => {
      if (!el.closest(AREA_MENU) || el.dataset.dmsMenu) return;
      const href = el.getAttribute("href") || "";
      const hal = (href.split("#")[0].split("?")[0].split("/").pop() || "").toLowerCase();
      const label = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (el.classList.contains("rn-public-brand") || el.querySelector(".rn-public-brand-name")) {
        el.setAttribute("href", "war-room.html"); el.dataset.dmsMenu = "1"; return;  // logo DMS -> Control Centre
      }
      if ((hal && MENU_PUBLIK.includes(hal)) || LABEL_PUBLIK.includes(label) || href.includes("manual.html#arsitektur")) {
        el.classList.add("dms-menu-publik"); el.style.setProperty("display", "none", "important");  // laci HP RN memakai display:flex !important
        const li = el.closest("li"); if (li && li.querySelectorAll("a,button").length === 1) { li.classList.add("dms-menu-publik"); li.style.setProperty("display", "none", "important"); }
      } else ubahLabel(el);
      el.dataset.dmsMenu = "1";
    });
  };
  const gayaMenu = document.createElement("style");
  gayaMenu.textContent = "html .dms-menu-publik,html body .dms-menu-publik[class]{display:none!important}";
  document.head.append(gayaMenu);
  document.addEventListener("DOMContentLoaded", () => {
    brand(); rapikanMenu();
    const header = document.querySelector(".rn-public-header") || document.body;
    new MutationObserver(brand).observe(header, { childList: true, subtree: true });
    let jadwal = 0;  // menu RN dibangun bertahap (laci HP, grup dari server): saring ulang setiap ada perubahan
    new MutationObserver(() => { if (!jadwal) jadwal = requestAnimationFrame(() => { jadwal = 0; rapikanMenu(); }); })
      .observe(document.body, { childList: true, subtree: true });
  });
  const page = (location.pathname.split("/").pop() || "").toLowerCase();
  // Owner 11 Des 2026: DMS tanpa registrasi umum. auth.html RN (login + daftar) dialihkan ke Masuk DMS.
  if (page === "auth.html") {
    const nx = new URLSearchParams(location.search).get("next") || "";
    const bersih = (nx.split("/").pop() || "").match(/^[a-z0-9-]+\.html([?#][^\s\\]*)?$/i) ? nx.split("/").pop() : "";
    location.replace(new URL("dms-login.html" + (bersih ? "?next=" + encodeURIComponent(bersih) : ""), location.href).href);
    return;
  }
  // Halaman yang boleh dibuka tanpa login.
  const open = ["auth.html", "dms-login.html", "offline.html", "kebijakan-privasi.html", "install.html"];
  if (open.includes(page)) return;
  html.classList.add("dms-auth-check");
  const style = document.createElement("style");
  style.textContent = "html.dms-auth-check body{visibility:hidden}html.dms-auth-check{background:#090e1a}";
  document.head.append(style);
  const reveal = () => html.classList.remove("dms-auth-check");
  const timer = setTimeout(reveal, 5000);
  fetch("/rescue-net-frappe/api/method/rescue_net.api_auth.session_info", {
    credentials: "include", headers: { Accept: "application/json" }, cache: "no-store"
  }).then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
    .then((p) => {
      const user = (p && p.message && p.message.user) || "Guest";
      if (user === "Guest") {
        const here = page + location.search + location.hash;
        location.replace(new URL("dms-login.html?next=" + encodeURIComponent(here), location.href).href);
        return;
      }
      clearTimeout(timer); reveal();
      // Owner 11 Des 2026: lencana "Peran:" memakai peran pengurus organisasi bila ada (RN tetap jenis akun dasar).
      const LABEL_ORG = { owner: "Pengurus Organisasi", deputy: "Wakil Pengurus", staff: "Staf Organisasi" };
      const peranOrg = LABEL_ORG[(p.message && p.message.peran_org) || ""];
      if (peranOrg) {
        const lencana = () => document.querySelectorAll("[data-rn-session-pill]").forEach((el) => {
          if (el.innerHTML.includes("Peran: ") && !el.innerHTML.includes("Peran: " + peranOrg))
            el.innerHTML = el.innerHTML.replace(/Peran: [^<]*/, "Peran: " + peranOrg);
        });
        const mulai = () => { lencana(); new MutationObserver(lencana).observe(document.body, { childList: true, subtree: true, characterData: true }); };
        if (document.body) mulai(); else document.addEventListener("DOMContentLoaded", mulai);
      }
    })
    .catch(() => { clearTimeout(timer); reveal(); });
})();
