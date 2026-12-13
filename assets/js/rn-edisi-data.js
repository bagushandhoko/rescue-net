(() => {
  "use strict";

  const { load, getJSON, api } = window.RNDmsMenus;
  const federation = "Data akan masuk dari node instansi (federasi)";
  let csrf = null;

  // Catatan menu disimpan di RN (api_dms) sampai backend instansi tersambung lewat federasi (owner 22 Nov 2026).
  async function csrfToken() {
    if (csrf) return csrf;
    const { message } = await getJSON(api + "rescue_net.api_auth.session_info");
    csrf = message?.csrf_token || "";
    return csrf;
  }

  async function post(method, args) {
    const body = new URLSearchParams(args);
    const response = await fetch(api + "rescue_net." + method, {
      method: "POST", credentials: "same-origin", body,
      headers: { Accept: "application/json", "X-Frappe-CSRF-Token": await csrfToken() },
      signal: AbortSignal.timeout(12000)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      let text = "";
      try { text = JSON.parse(JSON.parse(payload._server_messages || "[]")[0] || "{}").message || ""; } catch (_) {}
      throw new Error((text || payload.exception || ("HTTP " + response.status)).replace(/^[\w.]+Error:\s*/, ""));
    }
    return payload.message;
  }

  async function stored(menuId) {
    try {
      const message = await read("api_dms.list_records", { menu_id: menuId });
      return { records: message.records || [], recordNotice: "" };
    } catch (error) {
      let notice = "Catatan instansi belum dapat dimuat.";
      if (/403|Login/.test(String(error))) {
        const menu = (await load().catch(() => [])).find((entry) => entry.id === menuId);
        notice = menu?.klasifikasi === "RAHASIA"
          ? "Data RAHASIA hanya dapat dibuka pemilik/wakil organisasi tertutup."
          : "Login sebagai anggota organisasi tertutup untuk melihat dan menyimpan catatan.";
      }
      return { records: [], recordNotice: notice };
    }
  }

  async function read(method, args = {}) {
    const query = new URLSearchParams(args);
    const { message } = await getJSON(api + "rescue_net." + method + "?" + query);
    if (!message || typeof message !== "object") throw new Error("Respons RN tidak valid");
    return message;
  }

  // Scope operational feeds to one active event, never an unscoped inventory.
  // Follow the site view (riil/simulasi cookie): forcing "riil" left every list empty in simulation view.
  const viewMode = () => (/(?:^|;\s*)rn_tampilan=simulasi(?:;|$)/.test(document.cookie) ? "simulasi" : "riil");
  let eventsCache;
  async function activeEvents() {
    eventsCache ??= read("api_control_centre.active_disasters_board", { rn_tampilan: viewMode() }).then((d) => d.events || []);
    return eventsCache;
  }
  const bare = (v) => String(v || "").replace(/^disaster_events:/, "");
  let chosenEvent = null;

  // Chosen event: ?event=, then the event last picked elsewhere in RN, then the one with most people at risk.
  async function currentEvent() {
    const events = await activeEvents();
    let stored = "";
    try { stored = localStorage.getItem("rn_active_event") || ""; } catch (_) {}
    const want = [new URLSearchParams(location.search).get("event"), stored].map(bare).filter(Boolean);
    for (const id of want) {
      const hit = events.find((row) => bare(row.event_id) === id || bare(row.id) === id);
      if (hit) return hit;
    }
    return [...events].sort((a, b) => (b.jiwa_berisiko || 0) - (a.jiwa_berisiko || 0))[0] || null;
  }

  async function withEvent(readEvent) {
    const event = await currentEvent();
    chosenEvent = event;
    return event ? readEvent(event) : [];
  }

  const STATUS = { active: "aktif", inactive: "tidak aktif", closed: "ditutup", draft: "draf", open: "terbuka", planned: "direncanakan",
    in_progress: "berjalan", completed: "selesai", done: "selesai", verified: "terverifikasi", pending: "menunggu", new: "baru",
    full: "penuh", operational: "beroperasi", standby: "siaga", maintenance: "perawatan", damaged: "rusak", available: "tersedia",
    in_use: "dipakai", resolved: "selesai", pending_verification: "menunggu verifikasi", needs_info: "perlu info", in_review: "ditinjau", duplicate: "duplikat", rejected: "ditolak", accepted: "diterima", converted: "ditindaklanjuti" };
  const st = (v) => STATUS[v] || v;

  function poskos(types, service, namePattern) {
    return () => withEvent(async (event) => {
      const { points } = await read("api_control_centre.event_poskos", { disaster_event: event.event_id });
      return points.filter((point) => types.includes(point.posko_type) || point.functions?.includes(service)
          || (namePattern && namePattern.test(point.name || "")))
        .map((point) => ({ nama: point.name, wilayah: event.location, status: st(point.status) }));
    });
  }

  const sources = {
    // Command posts are often registered as org_admin/posko_operator: also match by name.
    "posko-komando": poskos(["command", "command_center", "coordination"], null, /komando|pusdalops|koordinasi/i),
    "posko-logistik": poskos(["logistics", "collection_hub"], "logistics"),
    "posko-medis": poskos(["medical"]),
    "posko-shelter": poskos(["shelter"], "shelter"),
    "posko-distribusi": poskos(["transport", "distribution"]),
    relawan: poskos(["volunteer"]),
    // Same riil/simulasi view as the rest of the site (api_events.disasters mixed both).
    async bencana() {
      return (await activeEvents()).map((row) => ({ nama: row.name, wilayah: row.location, status: row.status_label || "aktif" }));
    },
    async korban() {
      return (await activeEvents()).map((event) => ({ nama: event.name, wilayah: event.location, jumlah: event.jiwa_berisiko }));
    },
    laporan: () => withEvent(async (event) => {
      const reports = await read("api_frontend_bridge.community_reports", { disaster_event: event.event_id });
      return reports.map((row) => ({ judul: row.title, wilayah: row.location_text, status: st(row.status) }));
    }),
    kebutuhan: () => withEvent(async (event) => {
      const { needs } = await read("api_public_needs.board", { event: event.event_id });
      return needs.map((row) => ({ nama: row.item, jumlah: row.gap, satuan: row.unit }));
    }),
    sitrep: () => withEvent(async (event) => {
      const row = await read("api_sitrep.sitrep", { disaster_event: event.event_id });
      return [{ nama: row.bencana.title, mulai: row.periode.dari, selesai: row.periode.sampai }];
    }),
    async bmkg() {
      const data = await read("api_early_warning.banner");
      if (data.source_ok === false && !data.warnings.length) {
        const e = new Error("BMKG belum terjangkau");
        e.notice = "Sumber gempa BMKG sedang tidak dapat diakses server" + (data.checked_at ? " (cek terakhir " + String(data.checked_at).slice(11, 16) + ")" : "") + ". Catat peringatan manual lewat formulir di bawah.";
        throw e;
      }
      return data.warnings.map((row) => ({ nama: row.title, wilayah: row.area_desc, waktu: row.issued_at }));
    },
    recovery: () => withEvent(async (event) => {
      const rows = await read("api_recovery.list_projects", { disaster_event_id: event.event_id });
      return rows.map((row) => ({ nama: row.project_name, wilayah: row.location, status: st(row.status) }));
    }),
    alat: () => withEvent(async (event) => {
      const { asset_registry: rows } = await read("api_resource_tools.tools_board", { disaster_event: event.event_id });
      return rows.map((row) => ({ nama: row.resource_name, wilayah: row.location, status: st(row.status) }));
    }),
    akses: () => withEvent(async (event) => {
      const { items } = await read("api_access_status.board", { disaster_event: event.event_id });
      return items.map((row) => ({ nama: row.place_name, wilayah: event.location, status: st(row.status) }));
    }),
    pencarian: () => withEvent(async (event) => {
      const { kpis } = await read("api_search_found.dashboard", { disaster_event: event.event_id });
      return [{ nama: event.name, hilang: kpis.orang_hilang.n, ditemukan: kpis.korban_ditemukan.n }];
    }),
    komunikasi: () => withEvent(async (event) => {
      const { frekuensi } = await read("api_comms.comms_board", { disaster_event: event.event_id });
      return frekuensi.map((row) => ({ kanal: row.band_label, jenis: row.network_label, pengelola: row.provider }));
    }),
    // DMS per organisasi tahap 1 (owner 13 Des 2026): armada RN untuk TNI, pengungsian RN per desa untuk Pemda.
    armada: () => withEvent(async (event) => {
      const { rows } = await read("api_armada.armada_finder", { disaster_event: event.event_id });
      return (rows || []).map((row) => ({ nama: row.title + " (" + row.type_label + ")", wilayah: row.route, status: row.status_label }));
    }),
    "pengungsi-desa": () => withEvent(async (event) => {
      const { plans, totals, detail_hidden: hidden } = await read("api_displacement.displacement_board", { disaster_event: event.event_id });
      // Per KK hanya untuk pengelola posko (bencana riil); yang lain cukup angka total.
      if (hidden || !(plans || []).length) {
        return totals?.household_count ? [{ desa: "Semua desa (rincian khusus pengelola posko)", jumlah_kk: totals.household_count,
          jumlah_jiwa: totals.people_total, rentan: totals.vulnerable_total }] : [];
      }
      const desa = new Map();
      for (const plan of plans) {
        const key = plan.origin_area || "Tanpa desa asal";
        const row = desa.get(key) || { desa: key, jumlah_kk: 0, jumlah_jiwa: 0, rentan: 0 };
        row.jumlah_kk += 1;
        row.jumlah_jiwa += Number(plan.people_count) || 0;
        row.rentan += Number(plan.vulnerable_count) || 0;
        desa.set(key, row);
      }
      return [...desa.values()].sort((a, b) => b.jumlah_jiwa - a.jumlah_jiwa);
    }),
    donor: () => withEvent(async (event) => {
      const { programs } = await read("api_donor_program.program_board", { disaster_event: event.event_id });
      return programs.map((row) => ({ nama: row.program_name, wilayah: row.location, status: st(row.status) }));
    })
  };

  const adapters = {
    RN: {
      async list(menuId) {
        const menu = (await load()).find((entry) => entry.id === menuId);
        const source = menu?.sumber_rn;
        const saved = await stored(menuId);
        if (!Object.hasOwn(sources, source)) return { rows: [], notice: "Tidak ada data RN untuk menu ini; isi lewat formulir di bawah.", ...saved };
        try {
          const rows = await sources[source]();
          let label = source === "bmkg" ? "Sumber: BMKG melalui Rescue-Net." : "Sumber: Rescue-Net.";
          if (chosenEvent) label = "Sumber: Rescue-Net · " + chosenEvent.name + ".";
          return { rows, notice: rows.length ? label : label + " Belum ada data yang dapat ditampilkan.", ...saved };
        } catch (error) {
          return { rows: [], notice: error?.notice || "Data RN belum dapat dimuat. Periksa koneksi dan izin akun.", ...saved };
        }
      },
      async save(menuId, record) {
        try {
          const row = await post("api_dms.save_record", { menu_id: menuId, data: JSON.stringify(record) });
          return { saved: true, row, notice: "Tersimpan di Rescue-Net (" + row.classification + ")." };
        } catch (error) {
          csrf = null;
          return { saved: false, notice: "Belum tersimpan: " + (error.message || error) };
        }
      }
    }
  };
  // DMS Tahap 1 (owner 12 Des 2026): permintaan bantuan antarinstansi + kop laporan.
  adapters.RN.agencies = () => read("api_dms.agency_options");
  adapters.RN.respond = async (name, status, note) => {
    try {
      const row = await post("api_dms.respond_request", { name, status, note: note || "" });
      return { saved: true, row, notice: "Status permintaan: " + status + "." };
    } catch (error) {
      csrf = null;
      return { saved: false, notice: "Belum tersimpan: " + (error.message || error) };
    }
  };
  adapters.RN.myOrganizations = () => read("api_org_profile.my_operation_template");
  window.RNEdisiData = adapters.RN;
})();
