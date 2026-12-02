/* WebGIS Sekolah dan Pariwisata - Kelompok 4
   Data utama tetap menggunakan GeoJSON proyek Kelompok 4. */
const CONFIG = {
  center: [0.7357, 124.3130],
  zoom: 13,
  dataUrl: "data/sekolah_pariwisata.geojson",
  boundaryKabupatenUrl: "data/batas_kabupaten.geojson",
  boundaryKecamatanUrl: "data/batas_kecamatan.geojson"
};

const COLORS = { Sekolah: "#2563eb", Pariwisata: "#f97316", Lainnya: "#64748b" };
const EMPTY = "Tidak tersedia";
let allFeatures = [];
let homeBounds = null;
let userLocation = null;
let bufferCircle = null;
let userMarker = null;
let chart = null;

const map = L.map("map", { zoomControl: false }).setView(CONFIG.center, CONFIG.zoom);
L.control.zoom({ position: "bottomright" }).addTo(map);

const basemaps = {
  "OpenStreetMap": L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, attribution: "&copy; OpenStreetMap contributors"
  }),
  "Satelit": L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19, attribution: "Tiles &copy; Esri"
  }),
  "Terrain": L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
    maxZoom: 17, attribution: "Map data &copy; OpenStreetMap contributors, SRTM"
  })
};
basemaps.OpenStreetMap.addTo(map);

const markerCluster = L.markerClusterGroup({
  showCoverageOnHover: false,
  spiderfyOnMaxZoom: true,
  maxClusterRadius: 48
}).addTo(map);

const overlayLayers = {};
const layerControl = L.control.layers(basemaps, overlayLayers, { position: "topright", collapsed: true }).addTo(map);

const iconFor = category => L.divIcon({
  className: "custom-map-marker",
  html: `<span style="display:block;width:17px;height:17px;border:3px solid white;border-radius:50%;background:${COLORS[category] || COLORS.Lainnya};box-shadow:0 1px 7px #33415599"></span>`,
  iconSize: [17, 17],
  iconAnchor: [8, 8]
});

function pick(properties, ...keys) {
  for (const key of keys) {
    const value = properties?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return value;
  }
  return null;
}
function safeText(value) {
  return String(value ?? EMPTY).replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}
function categoryOf(properties) {
  const value = String(pick(properties, "Kategori", "KATEGORI") || "").toLowerCase();
  if (value === "pendidikan" || value === "sekolah") return "Sekolah";
  if (value === "pariwisata" || value === "wisata") return "Pariwisata";
  return "Lainnya";
}
function nameOf(properties) {
  return pick(properties, "Nama_Objek", "NAMA_OBJ", "Nama", "nama") || EMPTY;
}
function validPoint(feature) {
  const c = feature?.geometry?.coordinates;
  return feature.geometry?.type === "Point" && Array.isArray(c) &&
    Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1])) &&
    Math.abs(Number(c[0])) <= 180 && Math.abs(Number(c[1])) <= 90;
}
function popupContent(properties) {
  const rows = [
    ["Kategori", pick(properties, "Kategori", "KATEGORI")],
    ["Subkategori", pick(properties, "Sub_Katego", "SUB_KAT")],
    ["Kecamatan", pick(properties, "Kecamatan", "KECAMATAN")],
    ["Alamat", pick(properties, "Alamat", "ALAMAT")],
    ["Kabupaten/Kota", pick(properties, "Kabupaten", "KABUPATEN")]
  ];
  const table = rows.map(([label, value]) =>
    `<tr><td>${safeText(label)}</td><td>${safeText(value)}</td></tr>`).join("");
  const [lng, lat] = properties._coordinates;
  const route = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  return `<div class="popup"><h3>${safeText(nameOf(properties))}</h3>
    <table>${table}</table>
    <div class="popup-links"><a href="${route}" target="_blank" rel="noopener noreferrer"> <i class="fa-solid fa-route"></i> Petunjuk arah</a></div></div>`;
}
function getFilteredFeatures() {
  const category = document.querySelector('input[name="kategori"]:checked')?.value || "Semua";
  const kecamatan = document.getElementById("filterKecamatan").value;
  const query = document.getElementById("searchInput").value.trim().toLocaleLowerCase("id");
  const radius = Number(document.querySelector('input[name="buffer"]:checked')?.value || 0);
  return allFeatures.filter(feature => {
    const p = feature.properties;
    const matchCategory = category === "Semua" || p._category === category;
    const kec = String(pick(p, "Kecamatan", "KECAMATAN") || "");
    const matchKecamatan = kecamatan === "Semua" || kec === kecamatan;
    const matchName = nameOf(p).toLocaleLowerCase("id").includes(query);
    const [lng, lat] = p._coordinates;
    const matchRadius = !radius || !userLocation || map.distance(userLocation, L.latLng(lat, lng)) <= radius;
    return matchCategory && matchKecamatan && matchName && matchRadius;
  });
}
function renderMarkers() {
  markerCluster.clearLayers();
  const filtered = getFilteredFeatures();
  filtered.forEach(feature => {
    const p = feature.properties;
    const [lng, lat] = p._coordinates;
    const marker = L.marker([lat, lng], { icon: iconFor(p._category) });
    marker.bindPopup(popupContent(p));
    marker.bindTooltip(safeText(nameOf(p)), { direction: "top", offset: [0, -8] });
    markerCluster.addLayer(marker);
  });
  document.getElementById("countVisible").textContent = filtered.length;
  document.getElementById("mapCount").textContent = filtered.length;
  const radius = Number(document.querySelector('input[name="buffer"]:checked')?.value || 0);
  const info = document.getElementById("bufferStats");
  info.hidden = radius === 0;
  if (radius > 0) document.getElementById("bufferCount").textContent = filtered.length;
  return filtered;
}
function updateStats() {
  const school = allFeatures.filter(f => f.properties._category === "Sekolah").length;
  const tourism = allFeatures.filter(f => f.properties._category === "Pariwisata").length;
  document.getElementById("countSekolah").textContent = school;
  document.getElementById("countPariwisata").textContent = tourism;
  document.getElementById("countTotal").textContent = allFeatures.length;
  if (chart) {
    chart.data.datasets[0].data = [school, tourism];
    chart.update();
  }
  const counts = {};
  allFeatures.forEach(f => {
    const kec = pick(f.properties, "Kecamatan", "KECAMATAN") || "Tidak diketahui";
    counts[kec] = (counts[kec] || 0) + 1;
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  document.getElementById("rankingList").innerHTML = sorted.map(([name, count], i) =>
    `<div class="ranking-item"><span>${i + 1}. ${safeText(name)}</span><strong>${count} objek</strong></div>`
  ).join("");
}
function showNotice(message) {
  const notice = document.getElementById("dataNotice");
  document.getElementById("dataNoticeText").textContent = message;
  notice.hidden = false;
}
function populateDistricts() {
  const select = document.getElementById("filterKecamatan");
  const districts = [...new Set(allFeatures.map(f =>
    pick(f.properties, "Kecamatan", "KECAMATAN")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
  districts.forEach(name => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  });
}
function downloadBlob(content, mime, filename) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
function exportRows() {
  return getFilteredFeatures().map(f => {
    const p = f.properties;
    const [lng, lat] = p._coordinates;
    return {
      ID: pick(p, "ID"),
      Nama: nameOf(p),
      Kategori: p._category,
      Subkategori: pick(p, "Sub_Katego", "SUB_KAT") || "",
      Kecamatan: pick(p, "Kecamatan", "KECAMATAN") || "",
      Alamat: pick(p, "Alamat", "ALAMAT") || "",
      Latitude: lat,
      Longitude: lng
    };
  });
}

// Chart
const chartCanvas = document.getElementById("statsChart");
if (window.Chart && chartCanvas) {
  chart = new Chart(chartCanvas, {
    type: "doughnut",
    data: {
      labels: ["Sekolah", "Pariwisata"],
      datasets: [{ data: [0, 0], backgroundColor: ["#2563eb", "#f97316"], borderWidth: 0, hoverOffset: 5 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: "66%",
      plugins: { legend: { position: "bottom", labels: { usePointStyle: true, boxWidth: 8, padding: 18, font: { size: 10 } } } }
    }
  });
}

// Load GeoJSON utama
fetch(CONFIG.dataUrl)
  .then(response => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  })
  .then(data => {
    const features = Array.isArray(data.features) ? data.features : [];
    allFeatures = features.filter(validPoint).map(feature => {
      const p = feature.properties || {};
      p._category = categoryOf(p);
      p._coordinates = [Number(feature.geometry.coordinates[0]), Number(feature.geometry.coordinates[1])];
      return feature;
    });
    const skipped = features.length - allFeatures.length;
    populateDistricts();
    updateStats();
    renderMarkers();
    if (allFeatures.length) {
      homeBounds = L.latLngBounds(allFeatures.map(f => [f.properties._coordinates[1], f.properties._coordinates[0]]));
      map.fitBounds(homeBounds, { padding: [35, 35] });
    }
    document.getElementById("mapLoading").hidden = true;
    if (skipped) showNotice(`${skipped} data dilewati karena geometri atau koordinat tidak valid.`);
    if (data.metadata?.sumber) document.getElementById("dataSource").textContent = data.metadata.sumber;
    if (data.metadata?.tahun) document.getElementById("dataYear").textContent = data.metadata.tahun;
  })
  .catch(error => {
    console.error("Gagal memuat GeoJSON:", error);
    document.getElementById("mapLoading").innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Data peta gagal dimuat.';
    showNotice("Pastikan file data/sekolah_pariwisata.geojson tersedia dan website dibuka melalui GitHub Pages atau Live Server.");
  });

// Load batas administrasi
function loadBoundary(url, label, style) {
  return fetch(url).then(r => {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }).then(data => {
    const layer = L.geoJSON(data, {
      style,
      onEachFeature: (feature, layerFeature) => {
        const p = feature.properties || {};
        const name = pick(p, "WADMKC", "WADMKK", "NAMOBJ", "NAMA", "nama");
        if (name) layerFeature.bindTooltip(String(name));
      }
    });
    layer.addTo(map);
    overlayLayers[label] = layer;
    return layer;
  }).catch(error => {
    console.info(`Layer ${label} tidak tersedia:`, error.message);
    return null;
  });
}
Promise.all([
  loadBoundary(CONFIG.boundaryKabupatenUrl, "Batas Kota", { color: "#7c3aed", weight: 2.5, fillOpacity: 0, dashArray: "6 5" }),
  loadBoundary(CONFIG.boundaryKecamatanUrl, "Batas Kecamatan", { color: "#16a34a", weight: 1.2, fillOpacity: 0 })
]).then(layers => {
  layers.forEach((layer, index) => {
    if (layer) layerControl.addOverlay(layer, index === 0 ? "Batas Kota" : "Batas Kecamatan");
  });
});

// Event handlers
document.querySelectorAll('input[name="kategori"]').forEach(input => input.addEventListener("change", renderMarkers));
document.getElementById("filterKecamatan").addEventListener("change", renderMarkers);
document.getElementById("searchInput").addEventListener("input", renderMarkers);

document.getElementById("resetView").addEventListener("click", () => {
  document.getElementById("searchInput").value = "";
  document.getElementById("filterKecamatan").value = "Semua";
  document.querySelector('input[name="kategori"][value="Semua"]').checked = true;
  document.querySelector('input[name="buffer"][value="0"]').checked = true;
  if (bufferCircle) { map.removeLayer(bufferCircle); bufferCircle = null; }
  renderMarkers();
  if (homeBounds) map.fitBounds(homeBounds, { padding: [35, 35] });
  else map.setView(CONFIG.center, CONFIG.zoom);
});

document.getElementById("locateMe").addEventListener("click", () => {
  if (!navigator.geolocation) {
    showNotice("Browser ini tidak mendukung fitur lokasi.");
    return;
  }
  map.locate({ setView: true, maxZoom: 16, enableHighAccuracy: true });
});
map.on("locationfound", event => {
  userLocation = event.latlng;
  if (userMarker) map.removeLayer(userMarker);
  userMarker = L.circleMarker(userLocation, {
    radius: 8, color: "#fff", weight: 3, fillColor: "#0f9f75", fillOpacity: 1
  }).addTo(map).bindPopup("Lokasi Anda");
  const radius = Number(document.querySelector('input[name="buffer"]:checked')?.value || 0);
  if (radius > 0) {
    if (bufferCircle) map.removeLayer(bufferCircle);
    bufferCircle = L.circle(userLocation, { radius, color: "#0f9f75", weight: 2, fillColor: "#0f9f75", fillOpacity: .09 }).addTo(map);
  }
  renderMarkers();
});
map.on("locationerror", () => showNotice("Lokasi tidak berhasil diperoleh. Izinkan akses lokasi pada browser dan coba kembali."));

document.querySelectorAll('input[name="buffer"]').forEach(input => input.addEventListener("change", event => {
  const radius = Number(event.target.value);
  if (radius > 0 && !userLocation) {
    alert("Klik tombol Lokasi Saya terlebih dahulu untuk menggunakan analisis radius.");
    document.querySelector('input[name="buffer"][value="0"]').checked = true;
    return;
  }
  if (bufferCircle) { map.removeLayer(bufferCircle); bufferCircle = null; }
  if (radius > 0) bufferCircle = L.circle(userLocation, {
    radius, color: "#0f9f75", weight: 2, fillColor: "#0f9f75", fillOpacity: .09
  }).addTo(map);
  renderMarkers();
}));

document.getElementById("exportExcel").addEventListener("click", () => {
  const rows = exportRows();
  if (!rows.length) { alert("Tidak ada data untuk diekspor."); return; }
  if (!window.XLSX) { alert("Library Excel belum termuat. Periksa koneksi internet."); return; }
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Data WebGIS");
  XLSX.writeFile(workbook, "Data_WebGIS_Kotamobagu.xlsx");
});
document.getElementById("exportCSV").addEventListener("click", () => {
  const rows = exportRows();
  if (!rows.length) { alert("Tidak ada data untuk diekspor."); return; }
  const headers = Object.keys(rows[0]);
  const csv = [headers, ...rows.map(row => headers.map(h => row[h] ?? ""))]
    .map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  downloadBlob("\uFEFF" + csv, "text/csv;charset=utf-8", "Data_WebGIS_Kotamobagu.csv");
});
document.getElementById("printMap").addEventListener("click", () => window.print());

// Dark mode
const darkToggle = document.getElementById("darkModeToggle");
darkToggle.addEventListener("click", () => {
  const dark = document.body.classList.toggle("dark-mode");
  darkToggle.innerHTML = dark ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
});

// Mobile panel
const sidePanel = document.getElementById("sidePanel");
const panelToggle = document.getElementById("panelToggle");
panelToggle.addEventListener("click", () => {
  const collapsed = sidePanel.classList.toggle("is-collapsed");
  panelToggle.setAttribute("aria-expanded", String(!collapsed));
  panelToggle.innerHTML = collapsed ? '<i class="fa-solid fa-bars"></i>' : '<i class="fa-solid fa-xmark"></i>';
  setTimeout(() => map.invalidateSize(), 250);
});
window.addEventListener("resize", () => map.invalidateSize());
