// Tombol "Layar penuh" + "Tutup" otomatis untuk SEMUA peta Leaflet di situs.
// Peta dibuat oleh skrip halaman masing-masing; di sini hanya mengamati
// .leaflet-container baru lalu memasang tombol (tanpa mengubah kodenya).
(function () {
  "use strict";
  var CLS = "rn-mapfs";
  var openMap = null;

  function relayout() {
    // Leaflet menghitung ulang ukuran saat window di-resize
    [50, 250].forEach(function (ms) { setTimeout(function () { window.dispatchEvent(new Event("resize")); }, ms); });
  }

  function close() {
    if (!openMap) return;
    openMap.classList.remove(CLS);
    document.documentElement.classList.remove("rn-mapfs-lock");
    var b = openMap.querySelector(".rn-mapfs-btn"); if (b) { b.textContent = "⛶ Layar penuh"; b.setAttribute("aria-label", "Layar penuh"); }
    var x = openMap.querySelector(".rn-mapfs-close"); if (x) x.remove();
    openMap = null;
    relayout();
  }

  function open(el) {
    if (openMap) close();
    openMap = el;
    el.classList.add(CLS);
    document.documentElement.classList.add("rn-mapfs-lock");
    var x = document.createElement("button");
    x.type = "button"; x.className = "rn-mapfs-close"; x.textContent = "← Kembali / Tutup";
    x.setAttribute("aria-label", "Tutup peta layar penuh");
    x.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); close(); });
    el.appendChild(x);
    var b = el.querySelector(".rn-mapfs-btn"); if (b) b.textContent = "✕ Tutup";
    relayout();
  }

  function attach(el) {
    if (el.__rnFs) return;
    el.__rnFs = true;
    var b = document.createElement("button");
    b.type = "button"; b.className = "rn-mapfs-btn"; b.textContent = "⛶ Layar penuh";
    b.setAttribute("aria-label", "Layar penuh");
    ["click", "dblclick", "mousedown", "touchstart"].forEach(function (t) {
      b.addEventListener(t, function (e) { e.stopPropagation(); });
    });
    b.addEventListener("click", function (e) {
      e.preventDefault();
      if (el.classList.contains(CLS)) close(); else open(el);
    });
    el.appendChild(b);
  }

  // CSS ikut skrip: halaman tanpa style.css (mis. Control Centre) sebelumnya
  // menampilkan tombol sebagai kotak kosong di bawah zoom.
  function css() {
    if (document.getElementById("rn-mapfs-css")) return;
    var st = document.createElement("style"); st.id = "rn-mapfs-css";
    st.textContent =
      ".rn-mapfs-btn,.rn-mapfs-close{position:absolute;z-index:1200;border:1px solid rgba(0,0,0,.25);border-radius:8px;background:#fff;color:#222;font:600 14px/1 system-ui,sans-serif;padding:8px 12px;cursor:pointer;box-shadow:0 1px 5px rgba(0,0,0,.3)}" +
      ".rn-mapfs-btn{top:auto!important;right:auto!important;bottom:24px;left:10px}.leaflet-container.rn-mapfs .rn-mapfs-btn{display:none}" +
      ".rn-mapfs-close{top:12px;left:50%;transform:translateX(-50%);font-size:15px;padding:11px 16px;background:#c0392b;color:#fff;border-color:#c0392b}" +
      ".leaflet-container.rn-mapfs{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;height:100dvh!important;max-width:none!important;max-height:none!important;z-index:99999!important;border-radius:0!important;margin:0!important}" +
      "html.rn-mapfs-lock,html.rn-mapfs-lock body{overflow:hidden}";
    (document.head || document.documentElement).appendChild(st);
  }

  function scan() { document.querySelectorAll(".leaflet-container").forEach(attach); }

  css();
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  scan();
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("load", scan);
})();
