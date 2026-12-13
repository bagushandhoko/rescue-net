(async () => {
  "use strict";

  const find = (selector) => document.querySelector(selector);
  const id = new URLSearchParams(location.search).get("menu");
  const status = find("[data-dms-status]");
  const { load, resolveTemplate, visible } = window.RNDmsMenus;
  const form = find("[data-dms-form]");
  const back = find("[data-dms-back]");

  if (window.RNDmsMenus.strict) {
    back.href = "menu-instansi.html";
    back.target = "_self";
    back.textContent = "← Kembali ke Menu Instansi";
  }

  if (parent !== window) {
    back.addEventListener("click", (event) => {
      const frame = window.frameElement;
      if (!frame?.closest(".rn-edisi-window")) return;
      event.preventDefault();
      frame.closest(".rn-edisi-window").querySelector("[data-close]").click();
    });
  }

  function inputFor(field) {
    if (field.jenis === "teks_panjang") return document.createElement("textarea");
    if (field.jenis === "instansi") {
      // DMS Tahap 1: tujuan permintaan = organisasi tertutup lain (api_dms.agency_options)
      const select = document.createElement("select");
      select.add(new Option("Memuat instansi…", ""));
      window.RNEdisiData.agencies().then((rows) => {
        select.replaceChildren(new Option(rows.length ? "Pilih instansi…" : "Belum ada instansi lain", ""));
        for (const row of rows) select.add(new Option(row.title, row.name));
      }).catch(() => select.replaceChildren(new Option("Instansi belum dapat dimuat", "")));
      return select;
    }
    if (field.jenis === "pilihan" || field.jenis === "ya_tidak") {
      const select = document.createElement("select");
      const choices = field.jenis === "ya_tidak" ? ["Ya", "Tidak"] : field.pilihan;
      select.add(new Option("Pilih…", ""));
      for (const choice of choices) select.add(new Option(choice, choice));
      return select;
    }
    const input = document.createElement("input");
    const types = { angka: "number", tanggal: "date", waktu: "time" };
    input.type = types[field.jenis] || "text";
    if (field.jenis === "angka") input.step = "any";
    return input;
  }

  function appendField(field, index) {
    const label = document.createElement("label");
    const control = inputFor(field);
    control.name = field.id;
    control.id = "dms-field-" + index;
    control.required = field.wajib;
    control.autocomplete = "off";
    label.htmlFor = control.id;
    label.textContent = field.label + (field.wajib ? " *" : "");
    label.append(control);
    find("[data-dms-fields]").append(label);
  }

  function renderRows(columns, rows) {
    const header = find("thead tr");
    const body = find("tbody");
    for (const column of columns) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = column.label;
      header.append(cell);
    }
    for (const record of rows) {
      const row = body.insertRow();
      for (const column of columns) row.insertCell().textContent = record[column.id] ?? "—";
    }
  }

  try {
    const template = parent !== window && window.frameElement?.dataset.dmsTemplate;
    const [menus, selection] = await Promise.all([load(), template ? { value: template } : resolveTemplate()]);
    const menu = visible(menus, selection.value).find((entry) => entry.id === id);
    if (!menu) {
      status.textContent = "Modul tidak ditemukan atau berada di luar template operasi ini.";
      return;
    }
    document.title = menu.judul + " · DMS";
    find("[data-dms-title]").textContent = menu.judul;
    find("[data-dms-summary]").textContent = menu.ringkas;
    const badge = find("[data-dms-classification]");
    badge.textContent = menu.klasifikasi;
    badge.dataset.level = menu.klasifikasi;
    badge.hidden = false;
    menu.isian.forEach(appendField);
    const flow = menu.alur === "antarinstansi";
    const recordFields = flow ? [] : menu.isian.slice(0, 6);
    const flowColumns = [["arah", "Arah"], ["tanggal", "Tanggal"], ["instansi_peminta", "Peminta"], ["instansi_tujuan", "Tujuan"],
      ["jenis_bantuan", "Jenis Bantuan"], ["jumlah", "Jumlah"], ["status", "Status"]];
    const validity = menu.id === "status-keadaan-darurat";
    let orgTitle = "";
    let orgTemplate = "";
    window.RNEdisiData.myOrganizations?.().then((m) => {
      const row = (m.organizations || []).find((o) => o.organization === m.organization);
      orgTitle = row?.title || "";
      orgTemplate = m.template || "";
    }).catch(() => {});

    // Owner 12 Des 2026: pengingat masa berlaku SK status darurat.
    function validityText(data) {
      const end = data?.tanggal_selesai;
      if (!end) return "—";
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const days = Math.round((new Date(end + "T00:00:00") - today) / 86400000);
      if (days < 0) {
        // A later SK (e.g. Siaga -> Tanggap Darurat) replaces this one: no renewal warning.
        const next = (lastRecords || []).map((r) => r.data || {})
          .filter((o) => o !== data && o.tanggal_mulai && o.tanggal_mulai >= end)
          .sort((a, b) => a.tanggal_mulai.localeCompare(b.tanggal_mulai))[0];
        if (next) return "Selesai " + tgl(end) + " — dilanjutkan SK " + (next.nomor_sk || "berikutnya") + (next.tingkat_status ? " (" + next.tingkat_status + ")" : "");
        return "Sudah berakhir " + -days + " hari lalu — perlu perpanjangan/SK baru";
      }
      if (days === 0) return "Berakhir hari ini";
      return (days <= 3 ? "⚠ " : "") + "Sisa " + days + " hari (s/d " + tgl(end) + ")";
    }

    function actionsFor(record) {
      const d = record.data || {};
      const st = d.status || "Diajukan";
      if (!flow) return [];
      if (record.arah === "masuk") {
        if (st === "Diajukan") return ["Disetujui", "Ditolak"];
        if (st === "Disetujui") return ["Dalam Perjalanan", "Selesai"];
        if (st === "Dalam Perjalanan") return ["Selesai"];
        return [];
      }
      const out = [];
      if (st === "Disetujui" || st === "Dalam Perjalanan") out.push("Selesai");
      if (st === "Diajukan" || st === "Disetujui") out.push("Dibatalkan");
      return out;
    }
    const actionLabel = { Disetujui: "Setujui", Ditolak: "Tolak", "Dalam Perjalanan": "Dalam perjalanan", Selesai: "Selesai", Dibatalkan: "Batalkan" };

    async function refresh() {
      const fresh = await window.RNEdisiData.list(menu.id);
      renderRecords(fresh.records || [], fresh.recordNotice);
    }

    let currentLabels = [];
    // ISO dates (2026-11-28) are shown the Indonesian way (28 Nov 2026).
    const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    function tgl(v) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? ""));
      return m ? +m[3] + " " + BULAN[+m[2] - 1] + " " + m[1] : v;
    }
    // Numbers with thousand separators, money with "Rp", stock below its buffer minimum flagged.
    function shown(field, d) {
      const v = d[field.id];
      if (field.jenis !== "angka" || /tahun/i.test(field.id) || v === undefined || v === null || v === "" || isNaN(Number(v))) return v;
      const n = Number(v);
      let out = /rupiah|\(rp\)|biaya|nilai|nominal/i.test(field.label + " " + field.id)
        ? "Rp " + n.toLocaleString("id-ID") : n.toLocaleString("id-ID");
      if (field.id === "jumlah_stok" && d.batas_minimum !== undefined && n < Number(d.batas_minimum)) out += " ⚠ di bawah batas minimum";
      return out;
    }
    function cell(row, text) {
      const td = row.insertCell();
      td.textContent = tgl(text) ?? "—";
      td.dataset.label = currentLabels[td.cellIndex] || "";
    }

    function renderRecords(records, notice) {
      const head = find("[data-dms-records] thead tr");
      const body = find("[data-dms-records] tbody");
      head.replaceChildren(); body.replaceChildren();
      lastRecords = records;
      const labels = flow ? flowColumns.map(([, l]) => l) : recordFields.map((f) => f.label);
      if (validity) labels.push("Masa berlaku");
      labels.push("Tindakan");
      currentLabels = labels;
      for (const label of labels) {
        const th = document.createElement("th");
        th.scope = "col"; th.textContent = label; head.append(th);
      }
      for (const record of records) {
        const row = body.insertRow();
        const d = record.data || {};
        if (flow) {
          for (const [key] of flowColumns) {
            cell(row, key === "arah" ? (record.arah === "masuk" ? "Masuk" : "Keluar") : (key === "status" ? (d.status || "Diajukan") : d[key]));
          }
        } else {
          for (const field of recordFields) cell(row, shown(field, d));
        }
        if (validity) cell(row, validityText(d));
        const tools = row.insertCell();
        tools.className = "dms-actions";
        tools.dataset.label = "Tindakan";
        for (const status of actionsFor(record)) {
          const b = document.createElement("button");
          b.type = "button"; b.className = "dms-mini"; b.textContent = actionLabel[status] || status;
          b.addEventListener("click", async () => {
            const note = status === "Ditolak" || status === "Dibatalkan"
              ? prompt("Alasan (" + (actionLabel[status] || status) + "):", "")
              : prompt("Catatan untuk instansi lain (boleh kosong):", "");
            if (note === null) return;
            b.disabled = true;
            const result = await window.RNEdisiData.respond(record.name, status, note);
            if (result.saved) await refresh(); else b.disabled = false;
            find("[data-dms-records-note]").textContent = result.notice;
          });
          tools.append(b);
        }
        const print = document.createElement("button");
        print.type = "button"; print.className = "dms-mini dms-mini-alt"; print.textContent = "Cetak / PDF";
        print.addEventListener("click", () => printRecords([record]));
        tools.append(print);
      }
      find("[data-dms-records-note]").textContent = notice || (records.length ? records.length + " catatan tersimpan." : "Belum ada catatan tersimpan.");
      lastRecords = records;
    }
    let lastRecords = [];

    // Owner 12 Des 2026: laporan resmi siap cetak berkop instansi (Simpan sebagai PDF lewat dialog cetak).
    const extraLabels = { instansi_peminta: "Instansi Peminta", instansi_tujuan: "Instansi Tujuan", status: "Status", tanggapan: "Tanggapan Instansi Tujuan" };
    function printRecords(records) {
      const area = find("[data-dms-print]");
      area.replaceChildren();
      const kop = document.createElement("header");
      kop.className = "dms-kop";
      const t1 = document.createElement("strong"); t1.textContent = (orgTitle || "Instansi").toUpperCase();
      const t2 = document.createElement("span"); const tpl = orgTemplate || menu.instansi;
      t2.textContent = "Instansi: " + (window.RNDmsMenus.labels[tpl] || tpl);
      kop.append(t1, t2);
      const title = document.createElement("h1"); title.textContent = menu.judul;
      const meta = document.createElement("p");
      meta.textContent = "Klasifikasi: " + menu.klasifikasi + " · Dicetak: " + new Date().toLocaleString("id-ID");
      area.append(kop, title, meta);
      for (const record of records) {
        const d = record.data || {};
        const table = document.createElement("table");
        const add = (label, value) => {
          if (value === undefined || value === null || value === "") return;
          const tr = table.insertRow();
          const th = document.createElement("th"); th.textContent = label; tr.append(th);
          tr.insertCell().textContent = String(tgl(value));
        };
        add("Nomor catatan", record.name);
        for (const field of menu.isian) add(field.label, shown(field, d));
        if (flow) for (const key of ["instansi_peminta", "status", "tanggapan"]) add(extraLabels[key], d[key]);
        if (validity) add("Masa berlaku", validityText(d));
        if (Array.isArray(d.riwayat) && d.riwayat.length) {
          add("Riwayat", d.riwayat.map((h) => h.waktu + " " + h.instansi + ": " + h.status + (h.catatan ? " (" + h.catatan + ")" : "")).join("\n"));
        }
        area.append(table);
      }
      const sign = document.createElement("div");
      sign.className = "dms-sign";
      sign.textContent = "…………………, " + new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })
        + "\nPenanggung jawab,\n\n\n\n( ………………………………… )";
      area.append(sign);
      area.hidden = false;
      document.body.classList.add("dms-printing");
      const done = () => { document.body.classList.remove("dms-printing"); area.hidden = true; };
      window.addEventListener("afterprint", done, { once: true });
      window.print();
      setTimeout(() => { if (!matchMedia("print").matches) done(); }, 1500);
    }
    find("[data-dms-print-all]")?.addEventListener("click", () => {
      if (lastRecords.length) printRecords(lastRecords);
      else find("[data-dms-records-note]").textContent = "Belum ada catatan untuk dicetak.";
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector("button[type=submit]");
      button.disabled = true;
      const record = Object.fromEntries([...new FormData(form)].filter(([, value]) => String(value).trim() !== ""));
      const result = await window.RNEdisiData.save(menu.id, record);
      find("[data-dms-save]").textContent = result.notice;
      button.disabled = false;
      if (result.saved) {
        form.reset();
        await refresh();
      }
    });
    status.hidden = true;
    find("[data-dms-content]").hidden = false;
    if (!menu.sumber_rn) find("#daftar")?.closest("section")?.setAttribute("hidden", "");
    const result = await window.RNEdisiData.list(menu.id);
    renderRows(menu.kolom, result.rows);
    find("[data-dms-source]").textContent = result.notice;
    renderRecords(result.records || [], result.recordNotice);
  } catch (_) {
    status.hidden = false;
    status.textContent = "Modul belum dapat dimuat. Coba muat ulang halaman.";
  }
})();
