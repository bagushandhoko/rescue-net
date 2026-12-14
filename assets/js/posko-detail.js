let POSKO_CONTEXT_CACHE = null;


// jenis posko untuk manusia (kode mentah seperti "collection_hub" melebar keluar kotak KPI)
const RN_POSKO_TYPE_LABEL = {
  logistics: "Logistik", collection_hub: "Gudang Pengumpul", collector: "Pengumpul", receiver: "Penerima",
  transport: "Transport", medical: "Medis", shelter: "Shelter", kitchen: "Dapur Umum",
  field_assessment: "Assessment Lapangan", command: "Komando", communication: "Komunikasi", equipment: "Alat Kerja / Support", volunteer: "Relawan", sar: "SAR"
};
function poskoTypeLabel(t) { return RN_POSKO_TYPE_LABEL[String(t || "").toLowerCase()] || t || "-"; }

function getPoskoId() {
  const params =
    new URLSearchParams(
      window.location.search
    );

  return (
    params.get("id") ||
    "posko-sim-logistik"
  );
}


function safe(v) {
  return (
    v === null ||
    v === undefined ||
    v === ""
  )
    ? "n/a"
    : v;
}


function rowId(row) {
  return (
    row?.name ||
    row?.id ||
    row?.legacy_id ||
    ""
  );
}


const METHOD_LABEL_VF = {
  site_visit: "kunjungan langsung",
  network_vouch: "rekomendasi jaringan",
  document_review: "telaah dokumen",
};

async function renderVerifPanel(poskoName) {
  const el = document.getElementById("poskoVerifPanel");
  if (!el || !poskoName) return;
  let d;
  try {
    d = await RN_FRAPPE.call(
      "rescue_net.api_verifier.posko_verification_public",
      { posko: poskoName }
    );
  } catch (e) { el.hidden = true; return; }
  if (!d || !d.found) { el.hidden = true; return; }

  const badge = window.RNVerifBadge
    ? window.RNVerifBadge.html(d.verification_status, d.trusted_verifier_count)
    : safe(d.verification_status);
  const ends = d.endorsements || [];
  const list = ends.length
    ? ends.map(e => `
        <div class="rn-vf-end">
          <b>${safe(e.verifier)}</b> <span class="rn-muted">(${safe(e.role)})</span>
          — ${safe(METHOD_LABEL_VF[e.method] || e.method)}
          ${e.vouched_via ? `· via ${safe(e.vouched_via)}` : ""}
          ${e.verified_at ? `· ${String(e.verified_at).slice(0, 10)}` : ""}
          ${e.statement ? `<div class="rn-muted">"${safe(e.statement)}"</div>` : ""}
        </div>`).join("")
    : `<p class="rn-muted">Belum ada endorsement verifikator.
       <a href="verification-approval.html#pengajuan/permintaan">Minta verifikasi ke verifikator wilayah →</a></p>`;

  el.innerHTML = `
    <div class="panel-header">
      <div><h3>Kredibilitas &amp; Verifikasi</h3>
      <p>Endorsement dari jaringan verifikator wilayah (lurah / polsek / tokoh publik).</p></div>
      ${badge}
    </div>
    <div class="rn-vf-ends">${list}</div>`;
  el.hidden = false;
}


function setStatus(msg) {
  const el =
    document.getElementById(
      "poskoStatus"
    );

  if (el) {
    el.textContent = msg;
  }
}


function logistikHref(item) {
  const q = new URLSearchParams(location.search);
  return `posko-logistik.html?id=${encodeURIComponent(getPoskoId())}` +
    `&event=${encodeURIComponent(currentEventParam())}` +
    (item ? `&penuhi=${encodeURIComponent(item)}` : "");
}


function kirimHref() {
  return `kirim-bantuan.html?event=${encodeURIComponent(currentEventParam())}`;
}


// KPI tiles → scroll to the matching section (or open a page).
function wireKpiLinks() {
  document.querySelectorAll(".kpi-card[data-go]").forEach(card => {
    const go = () => {
      const t = card.dataset.go;
      if (t === "@logistik") {
        location.href = logistikHref("");
        return;
      }
      if (card.dataset.tab === "masuk") {
        document.getElementById("movTabMasuk")?.click();
      }
      const el = document.querySelector(t);
      if (!el) return;
      (el.closest(".panel") || el).scrollIntoView({ behavior: "smooth", block: "start" });
    };
    card.addEventListener("click", go);
    card.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); }
    });
  });
}


function card(
  title,
  body,
  chip = "",
  href = ""
) {
  return `
    <article class="event-card">
      <div class="event-main">
        <div>
          <h4>${
            href
              ? `<a href="${href}">${safe(title)}</a>`
              : safe(title)
          }</h4>
          <p>${body}</p>
        </div>

        <div class="chips">
          ${
            chip
              ? `<span class="chip warning">${safe(chip)}</span>`
              : ""
          }
        </div>
      </div>
    </article>
  `;
}


function renderOverview(ctx) {
  const posko =
    ctx.posko || {};

  const title =
    document.getElementById(
      "poskoTitle"
    );

  const subtitle =
    document.getElementById(
      "poskoSubtitle"
    );

  if (title) {
    title.textContent =
      posko.title ||
      posko.name ||
      getPoskoId();
  }

  if (subtitle) {
    const vb = window.RNVerifBadge
      ? window.RNVerifBadge.html(posko.verification_status, posko.trusted_verifier_count)
      : safe(posko.verification_status);
    subtitle.innerHTML =
      `${safe(poskoTypeLabel(posko.posko_type))} · ` +
      `${safe(posko.operational_status)} &nbsp; ${vb}`;
  }

  const overview =
    document.getElementById(
      "poskoOverview"
    );

  if (overview) {
    overview.innerHTML = `
      <div>
        <span>Posko</span>
        <b>${safe(posko.title)}</b>
      </div>

      <div>
        <span>Canonical ID</span>
        <b>${safe(posko.name)}</b>
      </div>

      <div>
        <span>Type</span>
        <b>${safe(poskoTypeLabel(posko.posko_type))}</b>
      </div>

      <div>
        <span>Organization</span>
        <b>${posko.organization_id ? `<a href="profil-organisasi.html?id=${encodeURIComponent(posko.organization_id)}" title="Profil kerja organisasi">${safe(posko.organization)}</a>` : safe(posko.organization)}</b>
      </div>

      <div>
        <span>Status</span>
        <b>${safe(posko.operational_status)}</b>
      </div>

      <div>
        <span>Level Verifikasi</span>
        <b>${window.RNVerifBadge ? window.RNVerifBadge.html(posko.verification_status, posko.trusted_verifier_count) : safe(posko.verification_status)}</b>
      </div>
    `;
  }

  renderVerifPanel(posko.name);

  const values = {
    kpiRole:
      poskoTypeLabel(posko.posko_type),

    kpiNeeds:
      (ctx.needs || []).length,

    kpiStock:
      (ctx.stocks || []).length,

    kpiFlows:
      (ctx.flows || []).length
  };

  Object.entries(values)
    .forEach(
      ([id, value]) => {
        const el =
          document.getElementById(id);

        if (el) {
          el.textContent = value;
          // a word (not a number) gets a smaller font so it stays inside the card
          el.classList.toggle("rn-kpi-word", !/^[\d.,\s%-]*$/.test(String(value)));
        }
      }
    );
}


// Ringkasan Stok memakai stok hidup yang sama dengan Daftar Barang (observasi − kiriman keluar
// − pemakaian), bukan angka observasi mentah — dulu dua angka berbeda tampil di satu halaman.
let LIVE_STOCK_BOARD = null;
function renderStockSummaryLive(board) {
  const el = document.getElementById("stockSummary");
  const cards = (board && board.stock_cards) || [];
  if (!el || !cards.length) return;
  el.innerHTML = cards.map(c => card(
    c.item,
    `Stok sekarang: <b>${safe(c.stok_ada)}</b> ${c.unit ? safe(c.unit) : ""}` +
    (c.masuk_7h || c.keluar_7h ? `<br>Masuk 7 hari: ${safe(c.masuk_7h || 0)} · Keluar 7 hari: ${safe(c.keluar_7h || 0)}` : ""),
    Number(c.stok_ada) > 0 ? "available" : "empty",
    logistikHref(c.item)
  )).join("");
  const cap = el.closest(".panel") && el.closest(".panel").querySelector(".panel-header p");
  if (cap) cap.textContent = "Stok sekarang setelah barang masuk, keluar, dan dipakai.";
}

function renderStockSummary(items) {
  const el =
    document.getElementById(
      "stockSummary"
    );

  if (!el) {
    return;
  }

  el.innerHTML =
    items.length
      ? items.map(s => card(
          s.item_name,
          `Quantity: <b>${safe(s.quantity)}</b> ` +
          `${safe(s.unit)}<br>` +
          `Mode: ${safe(s.quantity_mode)}<br>` +
          `Observed: ${safe(s.observed_at)}`,
          s.stock_state,
          logistikHref(s.item_name)
        )).join("")
      : card(
          "Belum ada stock observation",
          "Belum ada snapshot stok.",
          "empty"
        );
}


function renderStockObservations(items) {
  const el =
    document.getElementById(
      "stockMovements"
    );

  if (!el) {
    return;
  }

  el.innerHTML =
    items.length
      ? items.map(s => card(
          s.item_name,
          `${safe(s.quantity)} ${safe(s.unit)}<br>` +
          `${safe(s.notes)}<br>` +
          `Observed: ${safe(s.observed_at)}`,
          s.quantity_mode,
          logistikHref(s.item_name)
        )).join("")
      : card(
          "Belum ada observation",
          "Belum ada riwayat snapshot stok.",
          "empty"
        );
}


function renderNeeds(items) {
  const el =
    document.getElementById(
      "logisticNeeds"
    );

  if (!el) {
    return;
  }

  el.innerHTML =
    items.length
      ? items.map(n => card(
          n.item_name,
          `Need: ${safe(n.quantity)} ${safe(n.unit)}<br>` +
          `Urgency: ${safe(n.urgency)}<br>` +
          `Status: ${safe(n.need_status)}`,
          n.need_status,
          logistikHref(n.item_name)
        )).join("")
      : card(
          "Belum ada kebutuhan",
          "Tidak ada kebutuhan aktif.",
          "empty"
        );
}


function renderIncomingAid(items) {
  const el =
    document.getElementById(
      "incomingAid"
    );

  if (!el) {
    return;
  }

  el.innerHTML =
    items.length
      ? items.map(a => card(
          a.item_name,
          `${safe(a.quantity)} ${safe(a.unit)}<br>` +
          `Donor: ${safe(a.donor_name)}<br>` +
          `Status: ${safe(a.offer_status)}`,
          a.offer_status,
          kirimHref()
        )).join("")
      : card(
          "Belum ada incoming aid",
          "Belum ada Aid Offer menuju Posko ini.",
          "empty"
        );
}


function canReceiveFlow(flow) {
  return [
    "arrived_at_posko",
    "partially_received"
  ].includes(
    String(
      flow.flow_status || ""
    )
  );
}


function renderFlows(items) {
  const el =
    document.getElementById(
      "distributionFlows"
    );

  if (!el) {
    return;
  }

  el.innerHTML =
    items.length
      ? items.map(f => {
          const id =
            rowId(f);

          const button =
            canReceiveFlow(f)
              ? `
                <button
                  class="btn primary"
                  type="button"
                  onclick="receiveFlow('${id}')"
                >
                  Terima ke Stok
                </button>
              `
              : "";

          return `
            <article class="event-card">
              <div class="event-main">
                <div>
                  <h4>${
                    id
                      ? `<a href="lacak-logistik.html?flow=${encodeURIComponent(id)}" title="Lacak kiriman">${safe(f.item_name)}</a>`
                      : safe(f.item_name)
                  }</h4>

                  <p>
                    Flow: ${safe(id)}<br>
                    Source: ${safe(f.source_posko)}<br>
                    Destination: ${safe(f.destination_posko)}<br>
                    Quantity:
                    ${safe(f.quantity)}
                    ${safe(f.unit)}<br>
                    ETA: ${safe(f.eta_final)}
                  </p>
                </div>

                <div class="chips">
                  <span class="chip warning">
                    ${safe(window.RNUI && RNUI.statusLabel ? RNUI.statusLabel(f.flow_status) : f.flow_status)}
                  </span>

                  ${button}
                </div>
              </div>
            </article>
          `;
        }).join("")
      : card(
          "Belum ada distribution flow",
          "Belum ada distribusi menuju Posko ini.",
          "empty"
        );
}


function currentEventParam() {
  const p = new URLSearchParams(location.search);
  return p.get("event") || p.get("disaster_event_id") || "";
}


function renderShareBanner(res) {
  const el = document.getElementById("poskoShareBanner");
  if (!el) return;

  const orgTitle =
    (res.organization && res.organization.title) || "organisasi ini";

  if (res.detail_allowed) {
    el.className = "rn-share-banner is-full";
    el.innerHTML =
      `<b>Detail penuh</b> — ${safe(orgTitle)} membuka koordinasi penuh ` +
      `untuk Control Centre.`;
  } else {
    el.className = "rn-share-banner is-summary";
    el.innerHTML =
      `<b>Ringkasan saja</b> — ${safe(orgTitle)} menutup koordinasi detail. ` +
      `Yang tampil hanya angka gabungan. Login sebagai anggota/operator ` +
      `${safe(orgTitle)} untuk melihat detail per-record.`;
  }

  el.hidden = false;
}


function renderSummaryRollup(summary) {
  const panel = document.getElementById("poskoSummaryPanel");
  const el = document.getElementById("poskoSummaryRollup");
  if (!el || !panel) return;

  const s = summary || {};

  const rows = [
    ["Kebutuhan terbuka", s.open_need_count],
    ["Kebutuhan kritis", s.critical_need_count],
    [
      "Realisasi kebutuhan",
      `${Number(s.need_realization_percent || 0).toFixed(0)}% ` +
      `(${safe(s.need_realized_total)} / ${safe(s.need_required_total)})`
    ],
    ["Item stok", s.stock_item_count],
    ["Distribusi masuk", s.incoming_flow_count],
    ["Distribusi keluar", s.outgoing_flow_count],
    ["Tawaran bantuan", s.aid_offer_count],
    ["Kasus medis", s.medical_case_count],
    ["Penugasan relawan", s.volunteer_assignment_count],
    ["Okupansi shelter", s.shelter_occupancy_count]
  ];

  el.innerHTML = rows
    .map(
      ([label, value]) => `
        <div>
          <span>${label}</span>
          <b>${safe(value)}</b>
        </div>
      `
    )
    .join("");

  panel.hidden = false;
}


async function loadPosko() {
  LIVE_STOCK_BOARD = null;
  setStatus(
    "Loading Frappe Posko context..."
  );

  const res =
    await RN_FRAPPE.call(
      "rescue_net.api_control_centre.posko_detail",
      {
        posko: getPoskoId(),
        disaster_event: currentEventParam()
      }
    );

  renderShareBanner(res);
  renderSummaryRollup(res.summary);

  // Only the posko's own operators / organisation (or a System Manager) may
  // record or transfer here; everyone else views it read-only (owner
  // 2026-10-19: an open posko is visible to all, editable only by its owner).
  const canEdit = !!res.can_manage;
  document
    .querySelectorAll(".create-panel")
    .forEach(el => { el.hidden = !canEdit; });
  const stockPanel =
    document.getElementById("stockForm") &&
    document.getElementById("stockForm").closest(".panel");
  if (stockPanel) stockPanel.hidden = !canEdit;

  const manageLink = document.getElementById("logistikManageLink");
  if (manageLink) {
    manageLink.hidden = !res.detail_allowed;      // the logistics board itself is viewable
    const a = document.getElementById("logistikManageLinkHref");
    if (a) {
      a.href = `posko-logistik.html?id=${encodeURIComponent(getPoskoId())}&event=${encodeURIComponent(currentEventParam())}`;
      // tamu / bukan pengelola hanya melihat papan logistik — jangan beri label "Kelola"
      a.textContent = canEdit ? "Kelola Logistik Posko Ini →" : "Lihat Papan Logistik Posko Ini →";
    }
  }

  LIVE_STOCK_BOARD = null;
  try {
    const logBoard = await RN_FRAPPE.call(
      "rescue_net.api_control_centre.logistik_board",
      { posko: getPoskoId(), disaster_event: currentEventParam() }
    );
    if (window.RNLogistikInfo) {
      RNLogistikInfo.renderKpi(logBoard);
      RNLogistikInfo.renderUrgentNeeds(logBoard);
      LIVE_STOCK_BOARD = logBoard;
      RNLogistikInfo.renderPublicShipmentsInfo(logBoard);
      RNLogistikInfo.renderItemList(logBoard, {
        onOpen: r => {
          const q = new URLSearchParams({ id: getPoskoId(), item: r.item });
          if (currentEventParam()) q.set("event", currentEventParam());
          location.href = "posko-logistik.html?" + q.toString();
        },
      });
    }
  } catch (e) {
    // Kondisi Logistik is supplementary info — a failure here shouldn't
    // block the rest of Posko Detail from rendering.
  }

  const d = res.detail || {};
  if (res.posko && res.posko.posko_type === "transport") renderArmadaPanel(getPoskoId(), currentEventParam());

  const ctx = {
    posko: {
      name: res.posko && res.posko.name || getPoskoId(),
      title: res.posko && res.posko.title,
      posko_type: res.posko && res.posko.posko_type,
      organization:
        (res.organization && res.organization.title) ||
        (res.organization && res.organization.id) ||
        "-",
      operational_status: res.posko && res.posko.operational_status,
      organization_id: res.organization && res.organization.id,
      verification_status: res.posko && res.posko.verification_status
    },

    needs: (d.needs || []).map(n => ({
      item_name: n.item_name,
      quantity: n.quantity_required,
      unit: n.unit,
      urgency: n.priority,
      need_status: n.status
    })),

    stocks: d.stocks || [],

    offers: (d.aid_offers || []).map(a => ({
      item_name: a.item_name,
      quantity: a.quantity,
      unit: a.unit,
      offer_status: a.offer_status || a.status,
      donor_name:
        (res.organization && res.organization.title) || ""
    })),

    flows: [
      ...(d.incoming_flows || []).map(f => ({
        ...f,
        destination_posko: res.posko && res.posko.title
      })),
      ...(d.outgoing_flows || []).map(f => ({
        ...f,
        source_posko: res.posko && res.posko.title
      }))
    ]
  };

  POSKO_CONTEXT_CACHE = ctx;

  if (res.detail_allowed) {
    RNPoskoCharts.mount("rnPoskoCharts", [RNPoskoCharts.needs(d.needs || []),
      RNPoskoCharts.stocks(LIVE_STOCK_BOARD ? LIVE_STOCK_BOARD.stock_cards : ctx.stocks)]);
  } else if (LIVE_STOCK_BOARD) {
    RNPoskoCharts.logistics(LIVE_STOCK_BOARD);
  } else {
    RNPoskoCharts.mount("rnPoskoCharts", [{title: "Kebutuhan & ketersediaan", unavailable: true, segments: [],
      note: "Rincian dibatasi oleh pengaturan berbagi posko."}]);
  }
  renderOverview(ctx);
  if (LIVE_STOCK_BOARD && (LIVE_STOCK_BOARD.stock_cards || []).length) renderStockSummaryLive(LIVE_STOCK_BOARD);
  else renderStockSummary(ctx.stocks);
  renderStockObservations(ctx.stocks);
  renderNeeds(ctx.needs);
  renderIncomingAid(ctx.offers);
  renderFlows(ctx.flows);

  setStatus(
    (res.detail_allowed
      ? "Detail penuh"
      : "Ringkasan (koordinasi organisasi tertutup)") +
    (res.can_manage ? "" : " · mode lihat saja (bukan posko Anda)")
  );
}


async function receiveFlow(flowId) {
  if (!POSKO_CONTEXT_CACHE) {
    await loadPosko();
  }

  const flow =
    (
      POSKO_CONTEXT_CACHE.flows ||
      []
    ).find(
      item =>
        rowId(item) === flowId
    );

  if (!flow) {
    setStatus(
      "Kiriman tidak ditemukan."
    );

    return;
  }

  const quantity =
    Number(
      prompt(
        `Jumlah diterima untuk ${safe(flow.item_name)} ` +
        `(${safe(flow.unit)})`,
        flow.quantity || 1
      )
    );

  if (
    !quantity ||
    quantity <= 0
  ) {
    setStatus(
      "Penerimaan dibatalkan."
    );

    return;
  }

  setStatus(
    "Mencatat penerimaan…"
  );

  const result =
    await RN_FRAPPE.call(
      "rescue_net.api_logistics." +
      "receive_flow_and_update_stock",
      {
        flow:
          flowId,

        received_quantity:
          quantity,

        received_unit:
          flow.unit || null,

        receipt_note:
          "Diverifikasi melalui Posko Detail."
      },
      {
        method: "POST"
      }
    );

  setStatus(
    `Penerimaan terverifikasi. Stok saat ini: ` +
    `${safe(result.current_quantity)} ` +
    `${safe(result.unit)}`
  );

  await loadPosko();
}


function setupStockForm() {
  const form =
    document.getElementById(
      "stockForm"
    );

  if (!form) {
    return;
  }

  form.addEventListener(
    "submit",
    async event => {
      event.preventDefault();

      const quantity =
        Number(
          form.quantity.value || 0
        );

      if (quantity < 0) {
        setStatus(
          "Quantity tidak boleh negatif."
        );

        return;
      }

      setStatus(
        "Saving stock observation..."
      );

      await RN_FRAPPE.call(
        "rescue_net.api_logistics." +
        "create_stock_observation",
        {
          posko:
            getPoskoId(),

          item_text:
            form.item_name
              .value
              .trim(),

          quantity,

          unit:
            form.unit
              .value
              .trim(),

          quantity_mode:
            "exact",

          stock_state:
            "available",

          notes:
            form.notes
              .value
              .trim()
        },
        {
          method: "POST"
        }
      );

      setStatus(
        "Stock observation saved."
      );

      await loadPosko();
    }
  );
}


function setupTransferForm() {
  const form =
    document.getElementById(
      "transferForm"
    );

  if (!form) {
    return;
  }

  form.addEventListener(
    "submit",
    async event => {
      event.preventDefault();

      const quantity =
        Number(
          form.quantity.value || 0
        );

      if (
        !quantity ||
        quantity <= 0
      ) {
        setStatus(
          "Quantity transfer harus lebih dari 0."
        );

        return;
      }

      setStatus(
        "Creating Distribution Flow..."
      );

      const result =
        await RN_FRAPPE.call(
          "rescue_net.api_logistics." +
          "create_flow",
          {
            source_posko:
              getPoskoId(),

            destination_posko:
              form.destination_posko_id
                .value
                .trim(),

            item_text:
              form.item_name
                .value
                .trim(),

            quantity,

            unit:
              form.unit
                .value
                .trim(),

            quantity_mode:
              "exact"
          },
          {
            method: "POST"
          }
        );

      setStatus(
        "Distribution Flow created: " +
        safe(
          result.flow ||
          result.name
        )
      );

      await loadPosko();
    }
  );
}


document.addEventListener(
  "DOMContentLoaded",
  () => {
    if (!window.RN_FRAPPE) {
      setStatus(
        "Frappe client tidak tersedia."
      );

      return;
    }

    setupStockForm();
    setupTransferForm();
    wireKpiLinks();

    loadOperatorRequest();
    loadPosko()
      .catch(
        err =>
          setStatus(
            err.message
          )
      );
  }
);


// owner 14 Des 2026 (temuan simulasi): gagal terima tampil jelas, tanpa awalan teknis
window.receiveFlow = async function (flowId) {
  try {
    await receiveFlow(flowId);
  } catch (err) {
    setStatus("Gagal menerima kiriman: " +
      String((err && err.message) || err || "").replace(/frappe\.exceptions\.\w+:\s*/g, ""));
  }
};


// owner 2026-11-08: posko tanpa pengelola — pengguna login bisa mengajukan diri jadi petugas (disetujui super admin)
async function loadOperatorRequest() {
  const panel = document.getElementById("opRequestPanel");
  if (!panel || !window.RN_FRAPPE) return;
  let st;
  try { st = await RN_FRAPPE.call("rescue_net.api_operator_approval.posko_operator_status", { posko: getPoskoId() }); }
  catch (e) { return; }
  if (!st || st.login_required || st.is_operator) return;
  if (!(st.can_request || st.pending)) return;      // managed poskos: the organisation route is shown elsewhere
  panel.hidden = false;
  document.getElementById("opRequestReason").textContent = st.reason || "";
  const btn = document.getElementById("opRequestBtn"), msg = document.getElementById("opRequestMsg");
  btn.hidden = !st.can_request;
  btn.onclick = async () => {
    msg.textContent = "Mengirim…";
    try {
      await RN_FRAPPE.call("rescue_net.api_operator_approval.request_posko_operator", { posko: getPoskoId() }, { method: "POST" });
      msg.textContent = "Terkirim — menunggu persetujuan super admin di Verifikasi.";
      btn.hidden = true;
    } catch (err) { msg.textContent = "Gagal: " + ((err && err.message) || err); }
  };
}


/* owner 2026-11-09: "TNI posko terbuka, diklik nggak muncul kapasitas dll seperti posko distribusi lainnya" —
   posko transport menampilkan armada & kapasitasnya (data sama dengan Posko Distribusi, terbuka untuk tamu karena
   dipakai untuk memesan ruang muat; stok/kontak tetap mengikuti aturan privasi organisasi). */
async function renderArmadaPanel(poskoId, eventId) {
  const panel = document.getElementById("armadaPanel");
  if (!panel) return;
  let b;
  try {
    b = await RN_FRAPPE.call("rescue_net.api_control_centre.posko_distribusi_board", { posko: poskoId, disaster_event: eventId || "" });
  } catch (e) { return; }
  const list = (b && b.armada) || [];
  if (!b || (!b.is_transport_posko && !list.length)) return;
  const t = b.totals || {};
  const n = v => Number(v || 0).toLocaleString("id-ID");
  panel.hidden = false;
  document.getElementById("armadaPanelCount").textContent = list.length + " armada";
  document.getElementById("armadaPanelKpi").innerHTML = [
    ["Armada", n(t.armada_count), "unit transport"],
    ["Kapasitas Total", n(t.kapasitas_total_kg) + " kg", n(t.kapasitas_total_m3) + " m³"],
    ["Masih Tersedia", n(t.kapasitas_bisa_dibooking_kg != null ? t.kapasitas_bisa_dibooking_kg
      : list.filter(a => a.avail !== "selesai").reduce((x, a) => x + Number(a.kapasitas_tersedia_kg || 0), 0)) + " kg",
      list.some(a => a.avail !== "selesai") ? "ruang yang bisa dipesan" : "semua perjalanan sudah selesai"],
    ["Booking", n(t.booking_terkonfirmasi), n(t.booking_menunggu) + " menunggu konfirmasi"],
  ].map(k => `<div class="kpi-card"><span>${safe(k[0])}</span><strong>${safe(k[1])}</strong><small>${safe(k[2])}</small></div>`).join("");
  const JENIS = { darat: "Darat", laut: "Laut", udara: "Udara", lainnya: "Lainnya" };
  document.getElementById("armadaPanelBody").innerHTML = list.length ? list.map(a => `<tr>
      <td><b>${safe(a.provider)}</b>${a.service_mode_label ? `<br><small class="rn-muted">${safe(a.service_mode_label)}</small>` : ""}</td>
      <td>${safe(JENIS[a.jenis] || a.jenis || "-")}</td>
      <td>${n(a.kapasitas_total_kg)} kg${a.kapasitas_total_m3 ? " · " + n(a.kapasitas_total_m3) + " m³" : ""}</td>
      <td>${a.avail === "selesai" ? "-" : n(a.kapasitas_tersedia_kg) + " kg"}</td>
      <td>${safe(a.berangkat || "-")} → ${safe(a.eta || "-")}</td>
      <td>${safe(a.rute || "-")}</td>
      <td><span class="chip">${safe(a.status_label || a.status || "-")}</span></td></tr>`).join("")
    : '<tr><td colspan="7"><em class="rn-muted">Posko ini belum mendaftarkan armada.</em></td></tr>';
  const q = new URLSearchParams({ id: poskoId });
  if (eventId) q.set("event", eventId);
  document.getElementById("armadaPanelLink").href = "posko-distribusi.html?" + q.toString();
}
