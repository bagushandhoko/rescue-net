(function () {
  "use strict";

  const CONFIG = {
    version: "2.5.0",

    posko: [
      {
        // kamera HP biasa membaca QR / barcode label kiriman (owner 2026-10-25)
        label: "Pindai Barcode / QR",
        href: "scan.html",
        icon: "search"
      },
      {
        label: "Dashboard Posko",
        href: "organisasi-posko.html",
        icon: "organisasi"
      },
      {
        label: "Koordinasi Organisasi",
        href: "koordinasi-organisasi.html?event=event-sim-001",
        icon: "organisasi"
      },
      {
        // owner 2026-11-22: menu khusus organisasi tertutup sesuai template operasi (BNPB/TNI/PMI)
        label: "Menu Instansi",
        href: "menu-instansi.html",
        icon: "organisasi"
      },
      {
        label: "Registrasi & Verifikasi Posko",
        href: "registrasi-posko.html?event=event-sim-001",
        icon: "registrasi-posko"
      },
      {
        // owner 2026-11-02: buat / daftarkan bencana dari menu registrasi
        label: "Registrasi Bencana Baru",
        href: "kelola-bencana.html#kbCreatePanel",
        icon: "registrasi-posko"
      },
      {
        label: "Posko Detail",
        href: "posko-detail.html?id=posko-sim-logistik",
        icon: "posko"
      },
      {
        label: "Posko Logistik",
        href: "posko-logistik.html?event=event-sim-001",
        icon: "logistik"
      },
      {
        label: "Manajemen Distribusi",
        href: "management-distribusi.html",
        icon: "distribusi"
      },
      {
        label: "Posko Distribusi",
        href: "posko-distribusi.html?event=event-sim-001",
        icon: "posko-distribusi"
      },
      {
        label: "Posko Relawan",
        href: "management-relawan.html",
        icon: "relawan"
      },
      {
        // hub khusus pemilik / pengelola posko (owner 2026-11-01)
        label: "Kelola Posko Saya",
        href: "kelola-posko.html",
        icon: "posko"
      },
      {
        label: "Recovery Program & Alat Kerja",
        href: "alat-kerja.html?event=event-sim-001",
        icon: "alat-kerja"
      },
      {
        label: "Posko Alat Komunikasi",
        href: "alat-komunikasi.html?event=event-sim-001",
        icon: "komunikasi"
      },
      {
        label: "Posko Medis",
        href: "posko-medis-detail.html?event=event-sim-001",
        icon: "medis"
      },
      {
        label: "Posko Shelter",
        href: "shelter-detail.html?event=event-sim-001",
        icon: "shelter"
      },
      {
        label: "Posko Dapur Umum",
        href: "dapur-umum.html?event=event-sim-001",
        icon: "dapur"
      },
      {
        label: "Posko Resource",
        href: "resource-profile.html?event=event-sim-001",
        icon: "resource"
      },
      {
        label: "Posko Evidence",
        href: "evidence.html?event=event-sim-001",
        icon: "evidence"
      },
      {
        label: "Perencanaan Pengungsi",
        href: "perencanaan-pengungsi.html?event=event-sim-001",
        icon: "clipboard-check"
      }
    ],

    modules: [
      {
        // automatic situation report per operational period (2026-10-26)
        label: "Laporan Situasi (SITREP)",
        href: "sitrep.html",
        icon: "program"
      },
      {
        label: "Peta Nasional",
        href: "peta-nasional.html",
        icon: "map"
      },
      {
        label: "Organisasi",
        href: "organisasi-posko.html",
        icon: "organisasi"
      },
      {
        label: "Search & Found",
        href: "search-found.html",
        icon: "search-found"
      },
      {
        label: "Sistem Verifikasi",
        href: "verification-approval.html",
        icon: "verification"
      },
      {
        label: "Masukan Masyarakat",
        href: "masukan-masyarakat.html?event=event-sim-001",
        icon: "hand-heart"
      },
      {
        label: "AI Analyst",
        href: "ai-analyst.html?event=event-sim-001",
        icon: "ai-analyst"
      },
      {
        label: "Contact Directory",
        href: "contact-directory.html",
        icon: "contact-directory"
      }
    ],

    // Donasi & Program Khusus: donor-program.html is the main donation
    // landing (every program, cash + project-base, one list -> click for
    // detail -> click further for the donor list). program-khusus.html
    // keeps the fuller KPI/milestone tracking dashboard for the same
    // underlying data; Pengadaan & Tender is where a project-base
    // program's RAB/bidding actually lives. Grouped together per owner
    // request instead of 3 separate top-level items.
    donasi: [
      {
        label: "Program Donasi",
        href: "program-khusus.html?event=event-sim-001",
        icon: "donor"
      },
      {
        label: "Pengadaan & Tender",
        href: "pengadaan-tender.html?event=event-sim-001",
        icon: "scale"
      }
    ],

    komando: [
      {
        label: "Persetujuan Anggota",
        href: "koordinasi-organisasi.html#koMemberSection",
        icon: "relawan"
      },
      {
        // buat bencana baru (cek kembar) + super admin: verifikasi & gabung (SOP 2026-11-01)
        label: "Kelola Bencana",
        href: "kelola-bencana.html",
        icon: "alert-triangle"
      },
      {
        // System Manager & Control Centre: who changed sensitive data (2026-10-26)
        label: "Jejak Audit",
        href: "jejak-audit.html",
        icon: "verification"
      },
      {
        // organisasi berskema Terpusat (mis. TNI): pusat membuat akun anggota
        // daerah, reset/nonaktifkan, dan memutus pengajuan (owner 2026-10-25)
        label: "Komando Pusat",
        href: "komando-pusat.html",
        icon: "verification"
      }
    ]
  };

  const OPERATIONAL_LINKS = [
    "posko-detail.html",
    "posko-logistik.html",
    "management-distribusi.html",
    "management-relawan.html",
    "dapur-umum.html",
    "posko-medis-detail.html",
    "shelter-detail.html",
    "alat-kerja.html",
    "posko-alat.html",
    "resource-profile.html",
    "evidence.html"
  ];

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function currentFile() {
    const pathname = window.location.pathname;
    return pathname.substring(pathname.lastIndexOf("/") + 1) || "index.html";
  }

  function hrefFile(href) {
    return String(href || "")
      .split("?")[0]
      .split("#")[0]
      .split("/")
      .pop();
  }

  function isActive(href) {
    return hrefFile(href) === currentFile();
  }

  function linkHtml(item, child) {
    const active = isActive(item.href);
    const classes = [
      "rn-nav-v2-link",
      child ? "rn-nav-v2-child" : "",
      active ? "active" : ""
    ].filter(Boolean).join(" ");

    const icon = item.icon
      ? `<span class="rn-nav-v2-icon" data-icon="${escapeHtml(item.icon)}"></span>`
      : "";

    return `
      <a
        class="${classes}"
        href="${escapeHtml(item.href)}"
        ${active ? 'aria-current="page"' : ""}
      >${icon}<span class="rn-nav-v2-label">${escapeHtml(item.label)}</span></a>
    `;
  }

  function findOperationalNavigation() {
    const navs = Array.from(document.querySelectorAll("nav"));

    const excluded = nav =>
      nav.classList.contains("rn-public-links") ||
      nav.classList.contains("welcome-links") ||
      nav.closest(".rn-public-header") ||
      nav.closest(".rn-drawer-public") ||
      nav.closest(".welcome-nav");

    let best = null;
    let bestScore = 0;

    for (const nav of navs) {
      if (excluded(nav)) continue;

      const hrefs = Array.from(nav.querySelectorAll("a[href]"))
        .map(anchor => anchor.getAttribute("href") || "");

      const score = OPERATIONAL_LINKS.reduce((total, fragment) => {
        return total + (hrefs.some(href => href.includes(fragment)) ? 1 : 0);
      }, 0);

      if (score > bestScore) {
        best = nav;
        bestScore = score;
      }
    }

    // owner 2026-11-09: halaman dengan sidebar pendek (Peta Nasional, Ekosistem, dll.) ikut memakai menu yang sama
    // 2026-11-24: jangan ambil menu publik yang sudah dipindah ke laci HP (Home, Control Centre, ...) -
    // dulu tertimpa grup tanpa gaya di Manual/Laporan Masyarakat dsb.
    const fallback = Array.from(document.querySelectorAll(".sidebar nav")).find(n => !excluded(n));
    return bestScore >= 3 ? best : (fallback || null);
  }

  function groupHtml(label, items, groupId, forceOpen) {
    // owner 2026-11-02: submenus never open by themselves — only when clicked (the active page link is still highlighted)
    const active = false;

    return `
      <details class="rn-nav-v2-group" data-rn-group="${groupId}" ${active ? "open" : ""}>
        <summary class="rn-nav-v2-summary">
          <span>${escapeHtml(label)}</span>
          <span class="rn-nav-v2-chevron" aria-hidden="true">›</span>
        </summary>

        <div class="rn-nav-v2-children">
          ${items.map(item => linkHtml(item, true)).join("")}
        </div>
      </details>
    `;
  }

  // Accordion: only one group open at a time. Idempotent per group.
  function wireAccordion(nav) {
    const groups = Array.from(nav.querySelectorAll(".rn-nav-v2-group"));
    groups.forEach(group => {
      if (group.dataset.rnAccordionWired) return;
      group.dataset.rnAccordionWired = "1";
      group.addEventListener("toggle", () => {
        if (!group.open) return;
        groups.forEach(other => {
          if (other !== group) other.open = false;
        });
      });
    });
  }

  // owner 10 Des 2026: "Control Centre Organisasi" jadi menu tersendiri paling atas (dulu di grup Posko),
  // hanya untuk pengurus organisasi (pemilik/wakil/staf) dan super admin.
  const CC_ORG = { label: "Control Centre Organisasi", href: "cc-organisasi.html", icon: "organisasi" };
  async function showCcOrg() {
    const session = await window.RNAccount?.session();
    if (!session?.user || session.user === "Guest") return false;
    return !!(session.org_command || session.manages_org || session.is_system_manager);
  }
  function ccOrgHtml(prefix) {
    return linkHtml(Object.assign({}, CC_ORG, { href: (prefix || "") + CC_ORG.href }), false)
      .replace('class="rn-nav-v2-link', 'data-rn-cc-org="1" class="rn-nav-v2-link rn-nav-v2-top');
  }
  // owner 10 Des 2026: supervisor / komandan / koordinator -> "Supervisi Posko" (posko di bawah kendalinya)
  const SUPERVISI = { label: "Supervisi Posko", href: "supervisi.html", icon: "clipboard-check" };
  async function showSupervisi() {
    const session = await window.RNAccount?.session();
    return !!(session?.user && session.user !== "Guest" && session.supervises);
  }
  function supervisiHtml(prefix) {
    return linkHtml(Object.assign({}, SUPERVISI, { href: (prefix || "") + SUPERVISI.href }), false)
      .replace('class="rn-nav-v2-link', 'data-rn-supervisi="1" class="rn-nav-v2-link rn-nav-v2-top');
  }
  function ensureCcOrgTop(nav) {
    const top = nav && nav.querySelector("[data-rn-cc-org]");
    if (top && nav.firstElementChild !== top) nav.insertBefore(top, nav.firstElementChild);
    const sv = nav && nav.querySelector("[data-rn-supervisi]");
    if (sv) { const after = nav.querySelector("[data-rn-cc-org]"); if (after) after.insertAdjacentElement("afterend", sv); else if (nav.firstElementChild !== sv) nav.insertBefore(sv, nav.firstElementChild); }
  }

  async function accountGroups() {
    const session = await window.RNAccount?.session();
    if (!session?.user || session.user === "Guest") return [];
    const admin = session.manages_org || session.is_system_manager;
    const audit = session.is_system_manager || session.role === "command_center";
    const poskoHref = await window.RNAccount.poskoSettingsHref();
    const settings = [{ label: "Pengaturan Akun", href: "ai-settings.html", icon: "ai-settings" }];
    if (poskoHref) settings.push({ label: "Pengaturan Posko", href: poskoHref, icon: "posko" });
    return [
      ["Pengaturan", settings, "pengaturan"],
      ["Komando & Admin", CONFIG.komando.filter(item => {
        if (item.href === "kelola-bencana.html") return admin || audit || !!session.runs_posko;
        if (item.href === "jejak-audit.html") return audit;
        return admin;
      }), "komando"]
    ].filter(group => group[1].length);   // grup kosong (pengguna biasa) tidak ditampilkan
  }

  // owner 2026-11-24: "publik masuk di halaman donasi nggak perlu tampil menu pengelola donasi/posko, buat bingung" +
  // "menu pengaturan pengelola/posko hanya muncul saat login sebagai pengelola atau admin".
  // Tamu & pengguna biasa: grup Posko hanya "Daftarkan Posko Baru"; di halaman donasi hanya grup Donasi.
  // Pengelola posko/organisasi, Control Centre, super admin: menu lengkap. Hasil terakhir diingat per tab
  // (sessionStorage) supaya menu pengelola tidak berkedip setiap pindah halaman.
  const PUBLIC_DONATION_PAGES = ["program-khusus.html", "donor-program.html", "pengadaan-tender.html"];
  const POSKO_PUBLIC = [{ label: "Daftarkan Posko Baru", href: "registrasi-posko.html", icon: "posko" }];
  const RUNS_KEY = "rn_nav_runs";

  function onPublicDonationPage() {
    const page = (location.pathname.split("/").pop() || "").toLowerCase();
    return PUBLIC_DONATION_PAGES.includes(page);
  }

  async function viewerRunsSomething() {
    const session = await window.RNAccount?.session();
    if (!session?.user || session.user === "Guest") return false;
    // peran sungguhan dari server (runs_posko), BUKAN Simulasi Terbuka: akun masyarakat yang boleh mengubah data
    // simulasi tetap melihat menu publik
    return !!(session.runs_posko || session.manages_org || session.is_system_manager || session.role === "command_center");
  }

  function navGroupsHtml(runs) {
    if (onPublicDonationPage() && !runs) return groupHtml("Donasi & Program Khusus", CONFIG.donasi, "donasi");
    return groupHtml("Posko", runs ? CONFIG.posko : POSKO_PUBLIC, "posko") +
      groupHtml("Donasi & Program Khusus", CONFIG.donasi, "donasi") +
      groupHtml("Modul", CONFIG.modules, "modul");
  }

  function renderNavigation(nav) {
    nav.classList.add("rn-nav-v2");
    nav.setAttribute("data-rn-navigation-version", CONFIG.version);
    nav.setAttribute("aria-label", "Navigasi operasional Rescue-Net");
    let cached = false;
    try { cached = isLoggedIn() && sessionStorage.getItem(RUNS_KEY) === "1"; } catch (e) { /* mode privat */ }
    nav.innerHTML = navGroupsHtml(cached);
    wireAccordion(nav);
    if (window.RNIconFill) window.RNIconFill(nav);
    viewerRunsSomething().then(runs => {
      try { sessionStorage.setItem(RUNS_KEY, runs ? "1" : "0"); } catch (e) { /* mode privat */ }
      if (runs === cached) return;
      nav.querySelectorAll('[data-rn-group="posko"], [data-rn-group="donasi"], [data-rn-group="modul"]').forEach(g => g.remove());
      nav.insertAdjacentHTML("afterbegin", navGroupsHtml(runs));
      ensureCcOrgTop(nav);
      wireAccordion(nav);
      if (window.RNIconFill) window.RNIconFill(nav);
    }).catch(() => {});
    showCcOrg().then(show => {
      if (!show || nav.querySelector("[data-rn-cc-org]")) return;
      nav.insertAdjacentHTML("afterbegin", ccOrgHtml(""));
      if (window.RNIconFill) window.RNIconFill(nav);
    }).catch(() => {});
    showSupervisi().then(show => {
      if (!show || nav.querySelector("[data-rn-supervisi]")) return;
      nav.insertAdjacentHTML("afterbegin", supervisiHtml(""));
      ensureCcOrgTop(nav);
      if (window.RNIconFill) window.RNIconFill(nav);
    }).catch(() => {});
    accountGroups().then(groups => {
      nav.insertAdjacentHTML("beforeend", groups.map(args => groupHtml(...args)).join(""));
      wireAccordion(nav);
      if (window.RNIconFill) window.RNIconFill(nav);
    });
  }

  /* ---- Top group: function switcher for a merged posko ---- */

  const FN_PAGES = {
    logistics: { label: "Logistik", href: "posko-logistik.html?event=event-sim-001", icon: "logistik" },
    shelter: { label: "Shelter", href: "shelter-detail.html", icon: "shelter" },
    kitchen: { label: "Dapur Umum", href: "dapur-umum.html", icon: "dapur" }
  };

  function urlParam(names) {
    const params = new URLSearchParams(window.location.search);
    for (const n of names) {
      const v = params.get(n);
      if (v) return v;
    }
    return "";
  }

  function removePoskoFunctionGroup(nav) {
    const g = nav.querySelector('[data-rn-group="posko-fn"]');
    if (g) g.remove();
  }

  // The merged-posko switcher is an operator tool: a merged posko is run by
  // ONE logged-in user handling all 3 functions. Hide it for guests.
  function isLoggedIn() {
    try {
      const u = window.RN_SESSION && window.RN_SESSION.getUser();
      return !!(u && (u.user_id || u.username || u.user || u.email));
    } catch (e) {
      return false;
    }
  }

  async function mountPoskoFunctionGroup(nav) {
    if (!window.RN_FRAPPE) return;

    const poskoId = urlParam(["id", "posko"]);
    if (!poskoId) { removePoskoFunctionGroup(nav); return; }

    if (!isLoggedIn()) { removePoskoFunctionGroup(nav); return; }

    let info = null;
    try {
      info = await window.RN_FRAPPE.call(
        "rescue_net.api_control_centre.posko_functions",
        { posko: poskoId }
      );
    } catch (e) {
      return;
    }

    const fns = (info && info.functions || []).filter(f => FN_PAGES[f]);
    if (fns.length < 2) { // not a merged posko — nothing to switch
      removePoskoFunctionGroup(nav);
      return;
    }

    const event = urlParam(["event", "disaster_event_id"]);
    const q = id =>
      "?id=" + encodeURIComponent(id) +
      (event ? "&event=" + encodeURIComponent(event) : "");

    const items = fns.map(f => ({
      label: FN_PAGES[f].label,
      href: FN_PAGES[f].href + q(poskoId),
      icon: FN_PAGES[f].icon
    }));

    let title = (info.title || poskoId).replace(/^\[SIMULASI\]\s*/i, "");
    if (title.length > 34) title = title.slice(0, 33) + "…";

    // Remove a stale copy (e.g. re-init) then prepend as the top group.
    removePoskoFunctionGroup(nav);
    nav.insertAdjacentHTML(
      "afterbegin",
      groupHtml("Posko: " + title, items, "posko-fn", true)
    );
    ensureCcOrgTop(nav);
    wireAccordion(nav);
    if (window.RNIconFill) window.RNIconFill(nav);

    // owner 2026-11-02: submenus stay closed until clicked
  }

  function preserveEventContext(nav) {
    const params = new URLSearchParams(window.location.search);
    // owner 2026-11-09: tanpa ?event= di alamat, pakai bencana terakhir yang dipilih (bukan contoh Aceh)
    let eventId = params.get("event") || params.get("disaster_event_id");
    if (!eventId) {
      try { eventId = localStorage.getItem("rn_active_event") || localStorage.getItem("rn-active-event"); } catch (e) {}
    }
    eventId = String(eventId || "").replace(/^disaster_events:/, "");

    if (!eventId) return;

    nav.querySelectorAll('a[href*="event=event-sim-001"]').forEach(anchor => {
      const url = new URL(anchor.href, window.location.href);
      url.searchParams.set("event", eventId);

      anchor.href =
        url.pathname.substring(url.pathname.lastIndexOf("/") + 1) +
        url.search +
        url.hash;
    });
  }

  function initialize() {
    if (document.body.classList.contains("home-page")) return;

    const nav = findOperationalNavigation();

    if (!nav) {
      console.debug("[RN Navigation v2] operational navigation not found");
      return;
    }

    renderNavigation(nav);
    preserveEventContext(nav);
    mountPoskoFunctionGroup(nav).catch(() => {});

    // Re-evaluate once session-role.js confirms/denies the login (async).
    window.addEventListener("rn:frappe-session", () => {
      mountPoskoFunctionGroup(nav).catch(() => {});
    });

    document.documentElement.classList.add("rn-navigation-v2-ready");

    console.info(
      `[RN Navigation v${CONFIG.version}] initialized`,
      currentFile()
    );
  }

  // Phone menu on pages without the operational sidebar (Home, public and
  // field pages): the same groups, closed, for rn-mobile-drawer.js. Posko
  // pages are readable by everyone; adding data still needs a login.
  window.RNNav = {
    // Posko / Donasi / Modul: langsung (tidak menunggu server). Pengaturan + Komando & Admin
    // menyusul lewat accountGroupsHtml() setelah sesi diketahui (2026-11-24).
    groupsHtml(prefix) {
      return drawerGroupsHtml(prefix, [
        ["Posko", CONFIG.posko, "posko"],
        ["Donasi & Program Khusus", CONFIG.donasi, "donasi"],
        ["Modul", CONFIG.modules, "modul"]
      ]);
    },
    async accountGroupsHtml(prefix) {
      try { return drawerGroupsHtml(prefix, await accountGroups()); } catch (e) { return ""; }
    },
    // menu HP: tautan Control Centre Organisasi (pengurus organisasi saja), ditaruh paling atas oleh rn-mobile-drawer.js
    async ccOrgHtml(prefix) {
      let out = "";
      try { out = (await showCcOrg()) ? ccOrgHtml(prefix) : ""; } catch (e) { out = ""; }
      try { if (await showSupervisi()) out += supervisiHtml(prefix); } catch (e) { /* menu supervisi opsional */ }
      return out;
    }
  };

  function drawerGroupsHtml(prefix, groups) {
    const pre = prefix || "";
    const fix = items => items.map(it => Object.assign({}, it, { href: pre + it.href }));
    return groups.map(([label, items, id]) =>
      groupHtml(label, fix(items), id, false).replace('class="rn-nav-v2-group"', 'class="rn-nav-v2-group rn-drawer-group"').replace(" open>", ">")
    ).join("");
  }

  // Let a page (e.g. posko-logistik.html's posko dropdown) refresh the top
  // function group after it changes the active posko / URL.
  window.rnRefreshPoskoFunctionGroup = function () {
    const nav = findOperationalNavigation();
    if (nav) mountPoskoFunctionGroup(nav).catch(() => {});
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();

// Banner "kuota AI bersama habis" (pasang kunci sendiri) — dimuat sekali di semua halaman aplikasi.
(function () {
  if (document.querySelector("script[data-rn-ai-notice]")) return;
  var s = document.createElement("script");
  s.src = (document.currentScript && document.currentScript.src
    ? document.currentScript.src.replace(/rn-navigation-v2\.js.*$/, "")
    : "../assets/js/") + "rn-ai-notice.js?v=dua-20261123";
  s.defer = true; s.setAttribute("data-rn-ai-notice", "1");
  document.head.appendChild(s);
})();

// Owner 2026-11-08 (temuan simulasi): form tidak boleh diam-diam memakai bencana contoh "event-sim-001".
// Kolom bencana yang masih bernilai contoh diisi bencana yang sedang dibuka (?event= / pilihan terakhir) dan dikunci.
(function () {
  function active() {
    var q = new URLSearchParams(location.search).get("event");
    if (q) return q.replace(/^disaster_events:/, "");
    try { var v = localStorage.getItem("rn-active-event") || localStorage.getItem("rn_active_event"); if (v) return v.replace(/^disaster_events:/, ""); } catch (e) {}
    return "";
  }
  function fix() {
    var ev = active();
    if (!ev) return;
    document.querySelectorAll('input[name="disaster_event"], input[name="disaster_event_id"]').forEach(function (i) {
      if (i.type === "hidden" || i.value === "event-sim-001" || !i.value) {
        if (i.value === ev) return;
        if (i.value && i.value !== "event-sim-001") return;      // a deliberate value stays
        i.value = ev;
        if (i.type !== "hidden") { i.readOnly = true; i.title = "Mengikuti bencana yang sedang dibuka. Ganti bencana dari pilihan di header."; }
      }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fix); else fix();
})();

// Owner 2026-11-08: pilihan "posko yang Anda kelola" untuk semua form (select[data-my-posko] + datalist#rnMyPoskoList),
// menggantikan kolom ID posko yang diketik manual. Posko yang sedang dibuka (?id= / ?posko=) dipilih otomatis.
(function () {
  function want(sel) {
    var p = new URLSearchParams(location.search);
    return sel.value || p.get("id") || p.get("posko") || "";
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function run() {
    var sels = Array.prototype.slice.call(document.querySelectorAll("select[data-my-posko]"));
    var lists = document.querySelectorAll("input[list=rnMyPoskoList]");
    if (!sels.length && !lists.length) return;
    var call = window.RN_FRAPPE && window.RN_FRAPPE.call
      ? window.RN_FRAPPE.call("rescue_net.api_posko_manage.my_managed_poskos", {})
      : fetch("/rescue-net-frappe/api/method/rescue_net.api_posko_manage.my_managed_poskos", { credentials: "include" })
          .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { return j && j.message; });
    Promise.resolve(call).then(function (r) {
      var ps = (r && r.poskos) || [];
      sels.forEach(function (sel) {
        var keep = want(sel), req = sel.getAttribute("data-my-posko") === "required";
        var head = req ? (ps.length ? "" : '<option value="">Anda belum mengelola posko</option>')
                       : '<option value="">' + esc((sel.options[0] && sel.options[0].text) || "— tanpa posko —") + "</option>";
        sel.innerHTML = head + ps.map(function (p) {
          return '<option value="' + esc(p.posko) + '">' + esc(p.title) + (p.type_label ? " (" + esc(p.type_label) + ")" : "") + "</option>";
        }).join("");
        if (keep && !ps.some(function (p) { return p.posko === keep; })) {
          var o = document.createElement("option"); o.value = keep; o.textContent = keep + " (posko yang sedang dibuka)"; sel.appendChild(o);
        }
        if (keep) sel.value = keep;
      });
      if (lists.length && !document.getElementById("rnMyPoskoList")) {
        var dl = document.createElement("datalist"); dl.id = "rnMyPoskoList";
        dl.innerHTML = ps.map(function (p) { return '<option value="' + esc(p.posko) + '">' + esc(p.title) + "</option>"; }).join("");
        document.body.appendChild(dl);
      }
    }).catch(function () {
      sels.forEach(function (sel) {
        var keep = want(sel);
        if (keep) { sel.innerHTML = '<option value="' + esc(keep) + '">' + esc(keep) + "</option>"; sel.value = keep; }
        else if (sel.getAttribute("data-my-posko") === "required") sel.innerHTML = '<option value="">Login sebagai pengelola posko dulu</option>';
      });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(run, 50); });
  else setTimeout(run, 50);
})();

// Owner 2026-11-08: kolom posko tujuan (input[list=rnEventPoskoList]) memakai daftar posko di bencana yang sedang dibuka.
(function () {
  function run() {
    var inputs = document.querySelectorAll("input[list=rnEventPoskoList]");
    if (!inputs.length || document.getElementById("rnEventPoskoList")) return;
    var p = new URLSearchParams(location.search), ev = (p.get("event") || "").replace(/^disaster_events:/, "");
    if (!ev) { try { ev = (localStorage.getItem("rn_active_event") || "").replace(/^disaster_events:/, ""); } catch (e) {} }
    if (!ev) return;
    fetch("/rescue-net-frappe/api/method/rescue_net.api_control_centre.event_poskos?disaster_event=" + encodeURIComponent(ev), { credentials: "include" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var pts = (j && j.message && j.message.points) || [];
        var dl = document.createElement("datalist"); dl.id = "rnEventPoskoList";
        pts.forEach(function (pt) { var o = document.createElement("option"); o.value = pt.posko_id || pt.id; o.label = pt.name || ""; o.textContent = pt.name || ""; dl.appendChild(o); });
        document.body.appendChild(dl);
      }).catch(function () {});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else setTimeout(run, 0);
})();
