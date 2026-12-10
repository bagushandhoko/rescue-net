/* Langkah dan status bimbingan untuk halaman Rescue-Net yang mendukungnya. */
(function () {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const visible = (selector) => {
    const el = $(selector);
    return !!(el?.getClientRects().length && !el.closest("[hidden]"));
  };
  const field = (form, name) => $(form)?.elements.namedItem(name);
  const value = (form, name) => field(form, name)?.value.trim() || "";
  const filled = (form, ...names) => names.every((name) => {
    const el = field(form, name);
    return !!(el?.value.trim() && el.validity.valid);
  });
  const step = (sel, id, en, state = {}) => ({
    sel, id: { j: id[0], t: id[1], link: id[2] },
    en: { j: en[0], t: en[1], link: en[2] }, ...state, href: state.href || id[2] || en[2]
  });
  const reg = "#regForm";
  const aid = "[data-public-aid-form]";
  const inHub = () => visible("#kpHub");
  const orgMember = () => visible("#koMemberSection");
  const orgAdmin = () => visible("#koMemberAdmin");

  const pages = {
    "registrasi-posko": () => [
      step("#regForm [name=title]",
        ["Identitas posko", "Isi nama posko dan pilih jenis utamanya."],
        ["Post identity", "Enter the post name and choose its main type."],
        { selesai: () => filled(reg, "title", "posko_type"), hasil: "posko-saved" }),
      step("#regForm [name=address]",
        ["Alamat posko", "Isi alamat lengkap. Untuk GPS, gunakan lokasi saat ini, pilih di peta, atau isi koordinat."],
        ["Post location", "Enter the full address. For GPS, use your current location, choose on the map, or enter coordinates."],
        { selesai: () => filled(reg, "address"), hasil: "posko-saved" }),
      step("#regForm [name=officer_in_charge_name]",
        ["Penanggung jawab", "Isi nama, nomor HP dan email penanggung jawab posko."],
        ["Person in charge", "Enter the name, phone number and email of the person in charge."],
        { selesai: () => filled(reg, "officer_in_charge_name", "officer_in_charge_phone", "officer_in_charge_email"), hasil: "posko-saved" }),
      step("#regForm [name=privacy_consent]",
        ["Persetujuan data pribadi", "Baca Kebijakan Privasi dan centang persetujuan untuk menyimpan posko."],
        ["Privacy consent", "Read the Privacy Policy and check the consent box to save the post."],
        { selesai: () => !!field(reg, "privacy_consent")?.checked, hasil: "posko-saved" }),
      step("#regEventPicker",
        ["Bencana yang ditangani", "Centang minimal satu bencana yang ditangani posko."],
        ["Disasters served", "Check at least one disaster this post serves."],
        { selesai: () => Number($("#regEventPicker")?.dataset.guideSelected) > 0, hasil: "posko-saved" }),
      step("#regForm button[type=submit]",
        ["Simpan posko", "Periksa isian lalu tekan Simpan Posko. Ikuti status yang muncul setelah data dikirim."],
        ["Save the post", "Check the form, select Save Post, and read the status shown after submission."],
        { hasil: "posko-saved" })
    ],
    "kirim-bantuan": () => [
      step("[data-public-aid-form] [data-disaster-picker]",
        ["Pilih bencana", "Periksa bencana yang dipilih dan ubah bila perlu, terutama bila Anda sedang berlatih dalam mode Simulasi."],
        ["Choose the disaster", "Check the selected disaster and change it if needed, especially when practicing in Simulation mode."],
        { hasil: "aid-sent", selesai: () => $("[data-disaster-picker]")?.dataset.guideConfirmed === "1" }),
      step("[data-public-aid-form] [name=donor_name]",
        ["Data donatur", "Isi nama donatur dan nomor HP atau WhatsApp yang bisa dihubungi."],
        ["Donor details", "Enter the donor name and a reachable phone or WhatsApp number."],
        { selesai: () => filled(aid, "donor_name", "donor_contact"), hasil: "aid-sent" }),
      step("[data-public-aid-form] [name=pickup_location]",
        ["Lokasi dan cara pengiriman", "Isi lokasi barang, pilih cara pengiriman, dan pilih posko tujuan bila mengantar sendiri."],
        ["Location and delivery", "Enter the item location, choose a delivery method, and select a destination post if delivering it yourself."],
        { selesai: () => filled(aid, "pickup_location") &&
            (value(aid, "delivery_mode") !== "self_deliver_to_posko" || !!value(aid, "target_node_id")), hasil: "aid-sent" }),
      step("[data-aid-items] [data-f=item_name]",
        ["Barang bantuan", "Isi nama barang, jumlah dan satuan. Tekan Tambah item untuk barang lain."],
        ["Aid items", "Enter the item name, quantity and unit. Select Add item for other goods."],
        { selesai: () => {
          const items = $(aid)?.__collectAidItems?.() || [];
          return items.length > 0 && items.every((item) => item.quantity > 0 && item.unit);
        }, hasil: "aid-sent" }),
      step("[data-public-aid-form] button[type=submit]",
        ["Kirim data bantuan", "Periksa isian, lalu kirim. Simpan Aid ID dan Kode Edit yang muncul."],
        ["Send aid details", "Check the form, then send it. Keep the Aid ID and Edit Code shown afterwards."],
        { hasil: "aid-sent" })
    ],
    "kelola-posko": () => [
      step(["#kpList a.kp-item", "#kpPick .panel-header", "#kpLogin a", "#kpTitle"],
        ["Buka posko yang Anda kelola", "Masuk dan pilih salah satu posko dari daftar Anda."],
        ["Open a post you manage", "Sign in and select a post from your list."],
        { selesai: inHub }),
      step("#kpNeedForm [name=item_text]",
        ["Catat kebutuhan", "Buka Tambah kebutuhan. Isi barang, jumlah dan satuan. Untuk kebutuhan mendesak atau kritis, isi jumlah jiwa terdampak, lalu simpan."],
        ["Record a need", "Open Add need. Enter the item, quantity and unit. For urgent or critical needs, enter the number of people affected, then save."],
        { tersedia: inHub, hasil: "need-saved", siapkan: () => openDetails("#kpNeedForm") }),
      step("#kpStockForm [name=item_text]",
        ["Perbarui stok", "Buka Catat stok. Isi barang, jumlah yang tersedia dan satuan, lalu simpan."],
        ["Update stock", "Open Record stock. Enter the item, the current quantity and the unit, then save."],
        { tersedia: inHub, hasil: "stock-saved", siapkan: () => openDetails("#kpStockForm") }),
      step(["#kpVolList [data-vol]", "#kpVolunteers .panel-header"],
        ["Tinjau permintaan relawan", "Baca permintaan yang menunggu. Pilih Setujui atau Tolak bila Anda sudah mengambil keputusan."],
        ["Review volunteer requests", "Read any pending requests. Select Approve or Reject when you have made a decision."],
        { tersedia: inHub, hasil: "volunteer-reviewed", selesai: () => $("#kpVolList")?.dataset.guideEmpty === "1" })
    ],
    "koordinasi-organisasi": () => [
      step(["#koMemberSelf a[href='organisasi-posko.html']", "#koTitle"],
        ["Buat organisasi", "Buka Organisasi & Posko, lalu pilih Tambah Kelompok. Periksa keterbukaan yang Anda inginkan sebelum menyimpan.", "Buka Organisasi & Posko"],
        ["Create an organization", "Open Organizations & Posts and select Add Group. Check the visibility you want before saving.", "Open Organizations & Posts"],
        { href: "organisasi-posko.html" }),
      step(["#koMemberSelf", "#koLoginBtn", "#koTitle"],
        ["Lihat keanggotaan Anda", "Masuk untuk melihat organisasi yang Anda ikuti, status keanggotaan dan peran Anda."],
        ["View your memberships", "Sign in to see your organizations, membership status and role."],
        { selesai: orgMember }),
      step(["#koMemberPending [data-mid]", "#koMemberPending"],
        ["Tinjau permohonan anggota", "Periksa pemohon dan organisasinya. Pilih Setujui atau Tolak, lalu isi alasan bila menolak."],
        ["Review membership requests", "Check the applicant and organization. Select Approve or Reject, and give a reason if you reject a request."],
        { tersedia: orgAdmin, hasil: "membership-reviewed", selesai: () => orgAdmin() && !$("#koMemberPending [data-mid]") }),
      step("#koAddMemberForm [name=email]",
        ["Tambahkan anggota langsung", "Pilih organisasi, isi email anggota lalu tekan Tambahkan. Jika muncul kata sandi sementara, sampaikan secara pribadi."],
        ["Add a member directly", "Choose the organization, enter the member’s email and select Add. If a temporary password appears, share it privately."],
        { tersedia: orgAdmin, hasil: "member-added", siapkan: () => openDetails("#koAddMemberForm") }),
      step("#koMemberRoster",
        ["Kelola anggota", "Buka daftar anggota untuk memeriksa peran dan penempatan. Gunakan tindakan yang tersedia sesuai hak Anda."],
        ["Manage members", "Open the member list to check roles and assignments. Use the actions available to your role."],
        { tersedia: orgAdmin, hasil: "member-managed" })
    ]
  };

  function openDetails(selector) {
    const details = $(selector)?.closest("details");
    if (details) details.open = true;
  }

  const key = location.pathname.split("/").pop().replace(/\.html$/, "");
  if (pages[key] && !(key === "kelola-posko" && new URLSearchParams(location.search).get("settings") === "1")) {
    window.RN_BIMBING_CFG = {
      kunci: key,
      langkah: pages[key]()
    };
  }
})();

document.addEventListener("DOMContentLoaded", () => {
  const cfg = window.RN_BIMBING_CFG;
  if (!cfg) return;
  const mark = (name) => window.RNBimbing?.segarkan(name);
  document.querySelectorAll("form").forEach((form) => form.addEventListener("submit", () => {
    if (form.id === "regForm") mark("posko-saved");
    if (form.matches("[data-public-aid-form]")) mark("aid-sent");
    if (form.id === "kpNeedForm") mark("need-saved");
    if (form.id === "kpStockForm") mark("stock-saved");
    if (form.id === "koAddMemberForm") mark("member-added");
  }));
  document.addEventListener("change", (event) => {
    if (event.target.matches("#regEventPicker input[type=checkbox]")) {
      const root = document.querySelector("#regEventPicker");
      root.dataset.guideSelected = root.querySelectorAll("input:checked").length;
      mark();
    }
  });
});
