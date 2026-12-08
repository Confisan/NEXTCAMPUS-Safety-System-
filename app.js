/* ==========================================================================
   SafeLink · Campus Out — BITM Student Safety Dashboard (Full-Stack + 360° Orbit)
   ========================================================================== */

(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  /* ------------------------------------------------------------------------
     1. Offline Pure-JS QR Code SVG Generator
     ------------------------------------------------------------------------ */
  const QR = (() => {
    const EXP = new Uint8Array(512);
    const LOG = new Uint8Array(256);
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
    const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

    function rsGenPoly(deg) {
      let poly = [1];
      for (let i = 0; i < deg; i++) {
        const next = new Array(poly.length + 1).fill(0);
        for (let j = 0; j < poly.length; j++) {
          next[j] ^= poly[j];
          next[j + 1] ^= gfMul(poly[j], EXP[i]);
        }
        poly = next;
      }
      return poly;
    }

    function rsEncode(data, ecLen) {
      const gen = rsGenPoly(ecLen);
      const res = new Array(data.length + ecLen).fill(0);
      for (let i = 0; i < data.length; i++) res[i] = data[i];
      for (let i = 0; i < data.length; i++) {
        const coef = res[i];
        if (coef !== 0) for (let j = 0; j < gen.length; j++) res[i + j] ^= gfMul(gen[j], coef);
      }
      return res.slice(data.length);
    }

    const VERSIONS = [
      { ver: 2, size: 25, dataBytes: 28, ecBytes: 16, align: [6, 18] },
      { ver: 3, size: 29, dataBytes: 44, ecBytes: 26, align: [6, 22] },
      { ver: 4, size: 33, dataBytes: 64, ecBytes: 36, align: [6, 26] },
    ];

    function buildMatrix(text) {
      const bytes = Array.from(new TextEncoder().encode(text));
      const cfg = VERSIONS.find((v) => bytes.length + 2 <= v.dataBytes) || VERSIONS[VERSIONS.length - 1];
      const bits = [];
      const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
      };
      pushBits(0b0100, 4);
      const len = Math.min(bytes.length, cfg.dataBytes - 2);
      pushBits(len, 8);
      for (let i = 0; i < len; i++) pushBits(bytes[i], 8);
      pushBits(0, 4);
      while (bits.length % 8 !== 0) bits.push(0);

      const data = [];
      for (let i = 0; i < bits.length; i += 8) {
        let b = 0;
        for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
        data.push(b);
      }
      for (let pad = 0; data.length < cfg.dataBytes; pad++) data.push(pad % 2 === 0 ? 0xec : 0x11);
      const full = [...data, ...rsEncode(data, cfg.ecBytes)];
      const stream = [];
      for (const byte of full) for (let i = 7; i >= 0; i--) stream.push((byte >> i) & 1);

      const n = cfg.size;
      const mat = Array.from({ length: n }, () => Array(n).fill(null));
      const fixed = Array.from({ length: n }, () => Array(n).fill(false));
      const setMod = (r, c, val) => {
        if (r < 0 || r >= n || c < 0 || c >= n) return;
        mat[r][c] = val ? 1 : 0;
        fixed[r][c] = true;
      };
      const drawFinder = (r0, c0) => {
        for (let r = -1; r <= 7; r++) {
          for (let c = -1; c <= 7; c++) {
            const onBorder = r === -1 || r === 7 || c === -1 || c === 7;
            const inOuter = r === 0 || r === 6 || c === 0 || c === 6;
            const inInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
            setMod(r0 + r, c0 + c, !onBorder && (inOuter || inInner));
          }
        }
      };
      drawFinder(0, 0);
      drawFinder(0, n - 7);
      drawFinder(n - 7, 0);
      const ar = cfg.align[1];
      for (let r = -2; r <= 2; r++)
        for (let c = -2; c <= 2; c++)
          setMod(ar + r, ar + c, Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0));
      for (let i = 8; i < n - 8; i++) {
        setMod(6, i, i % 2 === 0);
        setMod(i, 6, i % 2 === 0);
      }
      setMod(n - 8, 8, 1);
      for (let i = 0; i < 9; i++) {
        if (!fixed[8][i]) setMod(8, i, 0);
        if (!fixed[i][8]) setMod(i, 8, 0);
      }
      for (let i = n - 8; i < n; i++) {
        if (!fixed[8][i]) setMod(8, i, 0);
        if (!fixed[i][8]) setMod(i, 8, 0);
      }
      let idx = 0;
      let dir = -1;
      for (let col = n - 1; col > 0; col -= 2) {
        if (col === 6) col--;
        for (let i = 0; i < n; i++) {
          const r = dir === -1 ? n - 1 - i : i;
          for (let dx = 0; dx < 2; dx++) {
            const c = col - dx;
            if (!fixed[r][c]) {
              const bit = idx < stream.length ? stream[idx++] : 0;
              mat[r][c] = (r + c) % 2 === 0 ? bit ^ 1 : bit;
            }
          }
        }
        dir *= -1;
      }
      const fmtBits = "101010000010010";
      const f1 = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
      const f2 = [[n-1,8],[n-2,8],[n-3,8],[n-4,8],[n-5,8],[n-6,8],[n-7,8],[8,n-8],[8,n-7],[8,n-6],[8,n-5],[8,n-4],[8,n-3],[8,n-2],[8,n-1]];
      for (let i = 0; i < 15; i++) {
        const b = Number(fmtBits[i]);
        mat[f1[i][0]][f1[i][1]] = b;
        mat[f2[i][0]][f2[i][1]] = b;
      }
      return mat;
    }

    function toSVG(text, px = 92) {
      if (typeof window.qrcode === "function") {
        const qr = window.qrcode(0, "M");
        qr.addData(text);
        qr.make();
        const n = qr.getModuleCount();
        const total = n + 4;
        let rects = "";
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) {
            if (qr.isDark(r, c)) rects += `<rect x="${c + 2}" y="${r + 2}" width="1" height="1"/>`;
          }
        }
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#fff"/><g fill="#0f172a">${rects}</g></svg>`;
      }
      const mat = buildMatrix(text);
      const n = mat.length;
      const total = n + 4;
      let rects = "";
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++)
          if (mat[r][c] === 1) rects += `<rect x="${c + 2}" y="${r + 2}" width="1" height="1"/>`;
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#fff"/><g fill="#0f172a">${rects}</g></svg>`;
    }
    return { toSVG };
  })();

  /* ------------------------------------------------------------------------
     2. BITM Campus Blocks (3D World Coordinates + Map Offsets)
     ------------------------------------------------------------------------ */
  const CAMPUS_BUILDINGS = [
    { id: "main", name: "Main Block", x: 360, y: 310, w: 150, h: 72, wx: 0, wz: 75, bw: 95, bd: 42, bh: 32, solar: true },
    { id: "library", name: "Central Library", x: 220, y: 210, w: 115, h: 72, wx: -115, wz: 10, bw: 62, bd: 46, bh: 26, solar: false },
    { id: "cblock", name: "C Block (ECE/CSE)", x: 380, y: 195, w: 135, h: 78, wx: 5, wz: -5, bw: 86, bd: 44, bh: 34, solar: true },
    { id: "eblock", name: "E Block (EEE/Mech)", x: 565, y: 245, w: 145, h: 76, wx: 125, wz: 35, bw: 80, bd: 46, bh: 30, solar: true },
    { id: "audi", name: "Auditorium", x: 565, y: 135, w: 130, h: 74, wx: 120, wz: -55, bw: 68, bd: 48, bh: 22, solar: false },
    { id: "hostel-n", name: "Boys Hostel", x: 160, y: 55, w: 165, h: 64, wx: -95, wz: -120, bw: 88, bd: 36, bh: 38, solar: false },
    { id: "hostel-s", name: "Girls Hostel", x: 550, y: 55, w: 165, h: 64, wx: 95, wz: -120, bw: 88, bd: 36, bh: 38, solar: false },
    { id: "cafeteria", name: "Cafeteria", x: 365, y: 95, w: 96, h: 56, wx: 0, wz: -85, bw: 54, bd: 34, bh: 16, solar: false },
    { id: "health", name: "Health Centre", x: 745, y: 255, w: 92, h: 60, wx: 185, wz: 45, bw: 44, bd: 32, bh: 16, solar: false },
  ];

  const appState = {
    theme: "dark",
    mapMode: "satellite", // street | satellite | orbit360
    boardFilter: "ALL",
    centre: { lat: 15.166793, lon: 76.850267 },
    students: [],
    activeSOS: null,
    sosHistory: [],
    campusOut: [],
    camStream: null,
    orbit: { yaw: 0.55, pitch: 0.42, auto: false, dragging: false, lastX: 0, lastY: 0 },
  };

  /* ------------------------------------------------------------------------
     3. API Helper
     ------------------------------------------------------------------------ */
  async function api(path, opts = {}) {
    const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }

  function applyServerState(s) {
    appState.centre = s.centre;
    appState.students = s.students;
    appState.activeSOS = s.active_sos;
    appState.sosHistory = s.sos_history || [];
    appState.campusOut = s.campus_out;
    $("#centre-lat").value = s.centre.lat;
    $("#centre-lon").value = s.centre.lon;
    $("#hdr-coords").textContent = `${s.centre.lat.toFixed(4)}, ${s.centre.lon.toFixed(4)}`;
    renderAll();
  }

  async function loadState() {
    try {
      applyServerState(await api("/api/state"));
    } catch (e) {
      appendLog("Backend error: " + e.message, "sos");
    }
  }

  /* ------------------------------------------------------------------------
     4. Clock, Logs, Navigation, Theme
     ------------------------------------------------------------------------ */
  function tickClock() {
    const d = new Date();
    const datePart = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    const timePart = d.toLocaleTimeString("en-IN", { hour12: false });
    $("#live-clock").textContent = `${datePart} · ${timePart}`;
  }
  setInterval(tickClock, 1000);
  tickClock();

  function appendLog(msg, kind = "info") {
    const ul = $("#packet-log");
    const li = document.createElement("li");
    li.className = `log-item ${kind}`;
    li.textContent = `[${new Date().toLocaleTimeString("en-IN", { hour12: false })}] ${msg}`;
    ul.prepend(li);
    while (ul.children.length > 20) ul.removeChild(ul.lastChild);
  }

  $$(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$(".nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      $$(".tab-panel").forEach((p) => p.classList.remove("active"));
      $(`#tab-${btn.dataset.tab}`).classList.add("active");
      if (btn.dataset.tab === "home" && glMap) {
        setTimeout(() => glMap.resize(), 60);
      }
      if (btn.dataset.tab === "checkout") {
        if (!coCamStream) startCheckoutCam();
      } else if (coCamStream) {
        stopCheckoutCam();
      }
    });
  });

  $("#theme-toggle").addEventListener("click", () => {
    appState.theme = appState.theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", appState.theme);
  });

  /* ------------------------------------------------------------------------
     5. Rotatable 3D MapLibre GL + Google Satellite Hybrid & 360° Campus
     ------------------------------------------------------------------------ */
  let glMap = null;
  let glMarkers = [];
  let sosMarker = null;

  function buildGoogleStyle(mode) {
    const lyrs = mode === "street" ? "m" : "y"; // y = Google Satellite + Road/Building Labels
    return {
      version: 8,
      sources: {
        google: {
          type: "raster",
          tiles: [`https://mt1.google.com/vt/lyrs=${lyrs}&hl=en&scale=2&x={x}&y={y}&z={z}`],
          tileSize: 256,
          maxzoom: 20,
        },
      },
      layers: [{ id: "google-layer", type: "raster", source: "google" }],
    };
  }

  function buildingToLatLon(b) {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const dLat = ((240 - cy) / 400) * 0.0028;
    const dLon = ((cx - 460) / 700) * 0.0036;
    return [Number((appState.centre.lat + dLat).toFixed(6)), Number((appState.centre.lon + dLon).toFixed(6))];
  }

  function initMap() {
    if (typeof maplibregl === "undefined") return;
    glMap = new maplibregl.Map({
      container: "maplibre-map",
      style: buildGoogleStyle(appState.mapMode === "street" ? "street" : "satellite"),
      center: [appState.centre.lon, appState.centre.lat],
      zoom: 17.6,
      pitch: 0,
      bearing: 0,
      maxZoom: 23,
      attributionControl: false,
    });
    window.map = glMap;
    glMap.on("load", () => {
      glMap.resize();
      renderMapMarkers();
    });
    setMapMode(appState.mapMode);
  }

  function setMapMode(mode) {
    appState.mapMode = mode === "street" ? "street" : "satellite";
    $$(".mm-btn[data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === appState.mapMode));

    if (!glMap) return;
    glMap.setStyle(buildGoogleStyle(appState.mapMode));
    glMap.once("styledata", renderMapMarkers);
    setTimeout(() => glMap.resize(), 80);
  }

  let lastCenteredSosId = null;

  function getEffectiveSosLatLon(sos) {
    if (!sos) return null;
    if (sos.has_gps && sos.lat != null && sos.lon != null) {
      return { lat: sos.lat, lon: sos.lon, estimated: false };
    }
    const b = CAMPUS_BUILDINGS.find((item) => item.id === sos.building_id) || CAMPUS_BUILDINGS[0];
    const [lat, lon] = buildingToLatLon(b);
    return { lat, lon, estimated: true };
  }

  function renderMapMarkers() {
    if (!glMap || appState.mapMode === "orbit360") return;
    glMarkers.forEach((m) => m.remove());
    glMarkers = [];
    if (sosMarker) {
      sosMarker.remove();
      sosMarker = null;
    }

    // Remove previous red danger area layer if present
    if (glMap.getLayer("sos-zone-fill")) glMap.removeLayer("sos-zone-fill");
    if (glMap.getLayer("sos-zone-line")) glMap.removeLayer("sos-zone-line");
    if (glMap.getSource("sos-zone")) glMap.removeSource("sos-zone");

    const sos = appState.activeSOS;
    if (sos) {
      const pos = getEffectiveSosLatLon(sos);
      const isAck = sos.status === "ACK";
      const zoneColor = isAck ? "#f59e0b" : "#ef4444";

      // Build ~55m red danger area polygon around SOS point
      const pts = [];
      const rLat = 0.0005, rLon = 0.00052;
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        pts.push([pos.lon + Math.cos(a) * rLon, pos.lat + Math.sin(a) * rLat]);
      }
      if (glMap.isStyleLoaded()) {
        glMap.addSource("sos-zone", {
          type: "geojson",
          data: { type: "Feature", geometry: { type: "Polygon", coordinates: [pts] } },
        });
        glMap.addLayer({
          id: "sos-zone-fill",
          type: "fill",
          source: "sos-zone",
          paint: { "fill-color": zoneColor, "fill-opacity": 0.34 },
        });
        glMap.addLayer({
          id: "sos-zone-line",
          type: "line",
          source: "sos-zone",
          paint: { "line-color": zoneColor, "line-width": 2.5, "line-opacity": 0.95 },
        });
      }

      const el = document.createElement("div");
      el.className = `sos-pin-marker ${isAck ? "ack" : ""}`;
      el.innerHTML = `<span class="sos-pin-wave"></span><span class="sos-pin-core"></span>`;
      sosMarker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([pos.lon, pos.lat])
        .setPopup(
          new maplibregl.Popup({ offset: 18 }).setHTML(
            `<strong>SOS: ${sos.student_name}</strong> (${sos.roll})<br/>${
              pos.estimated ? `Est. LoRa Zone: ${sos.building_name}` : sos.building_name
            }`
          )
        )
        .addTo(glMap);

      // Only fly to the SOS once when it first arrives so user can freely pan/zoom!
      if (sos.id !== lastCenteredSosId) {
        lastCenteredSosId = sos.id;
        glMap.flyTo({ center: [pos.lon, pos.lat], zoom: 19.2, duration: 800 });
      }
    } else {
      lastCenteredSosId = null;
    }
  }

  $$(".mm-btn[data-mode]").forEach((b) => b.addEventListener("click", () => setMapMode(b.dataset.mode)));
  $("#btn-zoom-in").addEventListener("click", () => glMap && glMap.zoomIn({ duration: 250 }));
  $("#btn-zoom-out").addEventListener("click", () => glMap && glMap.zoomOut({ duration: 250 }));
  $("#btn-rot-left").addEventListener("click", () => glMap && glMap.rotateTo(glMap.getBearing() - 35, { duration: 300 }));
  $("#btn-rot-right").addEventListener("click", () => glMap && glMap.rotateTo(glMap.getBearing() + 35, { duration: 300 }));
  $("#btn-tilt").addEventListener("click", () => {
    if (!glMap) return;
    glMap.easeTo({ pitch: glMap.getPitch() > 20 ? 0 : 52, duration: 350 });
  });
  $("#btn-recenter").addEventListener("click", () => {
    if (glMap) glMap.flyTo({ center: [appState.centre.lon, appState.centre.lat], zoom: 17.5, pitch: 48, bearing: 0, duration: 600 });
  });
  $("#btn-fullscreen").addEventListener("click", () => {
    const stage = $("#map-stage");
    if (!document.fullscreenElement) stage.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
    setTimeout(() => glMap && glMap.resize(), 180);
  });

  /* ------------------------------------------------------------------------
     6. Calibration & Safety UI
     ------------------------------------------------------------------------ */
  $("#btn-set-centre").addEventListener("click", async () => {
    const lat = parseFloat($("#centre-lat").value);
    const lon = parseFloat($("#centre-lon").value);
    if (Number.isNaN(lat) || Number.isNaN(lon)) return;
    applyServerState((await api("/api/config/centre", { method: "POST", body: JSON.stringify({ lat, lon }) })).state);
    $("#coord-status").textContent = `Saved in SQLite: (${lat.toFixed(6)}, ${lon.toFixed(6)})`;
  });

  $("#btn-use-location").addEventListener("click", () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lon = Number(pos.coords.longitude.toFixed(6));
        applyServerState((await api("/api/config/centre", { method: "POST", body: JSON.stringify({ lat, lon }) })).state);
        $("#coord-status").textContent = `Centred on precise GPS & saved (${lat}, ${lon})`;
      },
      (err) => {
        $("#coord-status").textContent = `GPS error (${err.message}). Keeping BITM coordinates.`;
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
    );
  });

  $("#btn-reset-bitm").addEventListener("click", async () => {
    applyServerState(
      (await api("/api/config/centre", { method: "POST", body: JSON.stringify({ lat: 15.166793, lon: 76.850267 }) })).state
    );
    $("#coord-status").textContent = "Reset to BITM Campus (15.166793, 76.850267).";
  });

  function renderSafetyUI() {
    const sos = appState.activeSOS;
    const banner = $("#sos-banner");
    const navBadge = $("#nav-sos-count");
    const floatPill = $("#floating-sos-pill");

    if (!sos) {
      banner.classList.add("hidden");
      navBadge.classList.add("hidden");
      floatPill.classList.add("hidden");
      $("#sos-popup-modal").classList.add("hidden");
      $("#ack-dock-card").classList.add("hidden");
      const strip = $("#home-status-strip");
      if (strip) {
        strip.classList.remove("hidden");
        $("#hss-students-count").textContent = String(appState.students.length || 0);
        const outCount = (appState.campusOut || []).filter((c) => c.status === "OUT").length;
        $("#hss-out-count").textContent = String(outCount);
        const lastHist = (appState.sosHistory || [])[0];
        if (lastHist) {
          $("#hss-last-sos").textContent = lastHist.student_name;
          $("#hss-last-sos-sub").textContent = `${lastHist.status} · ${lastHist.created_at}`;
        } else {
          $("#hss-last-sos").textContent = "All Clear";
          $("#hss-last-sos-sub").textContent = "No active SOS alerts";
        }
      }
      window.lastSOS = null;
      renderMapMarkers();
      return;
    }
    const strip = $("#home-status-strip");
    if (strip) strip.classList.add("hidden");

    navBadge.textContent = "1";
    navBadge.classList.remove("hidden");
    banner.classList.remove("hidden");
    banner.classList.toggle("acknowledged", sos.status === "ACK");
    $("#sos-banner-title").textContent = sos.status === "ACTIVE" ? "SOS ALERT!" : "SOS ACKNOWLEDGED";
    $("#sos-banner-sub").textContent = `${sos.student_name} (${sos.roll}) · Near ${sos.building_name}`;
    $("#sos-time-pill").textContent = `Time: ${(sos.created_at || "").split(" ")[1] || sos.created_at}`;
    $("#sos-dup-badge").classList.toggle("hidden", sos.duplicates <= 0);
    $("#sos-dup-badge").textContent = `Duplicates: ${sos.duplicates}`;
    $("#banner-ack-btn").disabled = sos.status === "ACK";

    $("#alert-avatar").textContent = sos.student_name.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();
    $("#alert-student-name").textContent = sos.student_name;
    $("#alert-roll").textContent = sos.roll;
    $("#alert-residency").textContent = sos.residency || "Hosteller";
    $("#alert-dept").textContent = sos.dept;
    $("#alert-sem").textContent = sos.sem || "5th Sem";
    $("#alert-year").textContent = sos.year || "3rd Year";
    $("#alert-room").textContent = sos.room_info || "Block A · Room 101 · Bed 1";
    $("#alert-device").textContent = sos.pico;
    $("#alert-phone").textContent = sos.phone;
    $("#alert-parent-phone").textContent = sos.parent_phone || "—";
    $("#alert-rssi").textContent = `${sos.rssi} / ${sos.snr}`;
    $("#alert-dups").textContent = String(sos.duplicates);

    const pill = $("#alert-status-pill");
    pill.textContent = sos.status === "ACTIVE" ? "ACTIVE SOS" : "ACKNOWLEDGED";
    pill.className = `status-pill ${sos.status === "ACTIVE" ? "status-active" : "status-ack"}`;
    $("#btn-acknowledge").disabled = sos.status === "ACK";

    const pos = getEffectiveSosLatLon(sos);
    $("#geo-qr-box").classList.remove("hidden");
    $("#alert-lat").textContent = pos.lat;
    $("#alert-lon").textContent = pos.lon;
    $("#alert-zone").textContent = `Near ${sos.building_name}, BITM Campus`;
    const gmapsUrl = `https://maps.google.com/?q=${pos.lat},${pos.lon}`;
    $("#sos-qr-container").innerHTML = QR.toSVG(gmapsUrl, 120);
    $("#open-gmaps-link").href = gmapsUrl;

    floatPill.classList.remove("hidden");
    $("#fsp-name").textContent = `${sos.student_name} (${sos.roll})`;
    $("#fsp-coords").textContent = `${pos.lat}, ${pos.lon}`;
    window.lastSOS = { name: `${sos.student_name} (${sos.roll})`, lat: pos.lat, lon: pos.lon };

    // Show Student Info + Google Maps QR directly below the map on BOTH Active SOS & Acknowledge!
    const dock = $("#ack-dock-card");
    dock.classList.remove("hidden");
    const dockPill = $("#dock-status-pill");
    dockPill.textContent = sos.status === "ACK" ? "ACKNOWLEDGED" : "ACTIVE SOS";
    dockPill.className = `status-pill ${sos.status === "ACK" ? "status-ack" : "status-active"}`;
    $("#dock-ack-btn").disabled = sos.status === "ACK";

    $("#dock-avatar").textContent = sos.student_name.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();
    $("#dock-name").textContent = sos.student_name;
    $("#dock-roll").textContent = sos.roll;
    $("#dock-residency").textContent = sos.residency || "Hosteller";
    $("#dock-dept").textContent = sos.dept;
    $("#dock-sem").textContent = sos.sem || "5th Sem";
    $("#dock-year").textContent = sos.year || "3rd Year";
    $("#dock-room").textContent = sos.room_info || "Block A · Room 101 · Bed 1";
    $("#dock-phone").textContent = sos.phone;
    $("#dock-parent").textContent = sos.parent_phone || "—";
    $("#dock-lat").textContent = pos.lat;
    $("#dock-lon").textContent = pos.lon;
    $("#dock-zone").textContent = `Near ${sos.building_name}, BITM Campus`;
    $("#dock-gmaps-link").href = gmapsUrl;
    $("#dock-qr-container").innerHTML = QR.toSVG(gmapsUrl, 128);

    if (sos.status === "ACK") {
      $("#sos-popup-modal").classList.add("hidden");
    }

    renderMapMarkers();
  }

  function renderAlertsTables() {
    const rows = appState.sosHistory;
    $("#history-tbody").innerHTML = rows
      .map(
        (a) => `
      <tr>
        <td class="mono">#${a.id}</td>
        <td><strong>${a.student_name}</strong> (${a.roll})</td>
        <td class="mono">${a.pico}</td>
        <td>${a.has_gps ? a.building_name : "LoRa Zone"}</td>
        <td class="mono">${a.has_gps ? `${a.lat}, ${a.lon}` : "—"}</td>
        <td class="mono">${a.duplicates}</td>
        <td class="mono">${a.created_at}</td>
        <td><span class="gate-status-badge gs-${a.status}">${a.status}</span></td>
      </tr>`
      )
      .join("");
  }

  $("#btn-close-sos-popup").addEventListener("click", () => $("#sos-popup-modal").classList.add("hidden"));
  $("#btn-test-sos").addEventListener("click", async () => {
    const res = await api("/api/sos/simulate", { method: "POST", body: JSON.stringify({ with_gps: true }) });
    applyServerState(res.state);
    const s = res.state.active_sos;
    if (s) appendLog(`TEST SOS: ${s.student_name} (${s.pico}) near ${s.building_name}`, "sos");
  });

  async function ackSOS() {
    if (!appState.activeSOS) return;
    applyServerState((await api(`/api/sos/${appState.activeSOS.id}/ack`, { method: "POST" })).state);
    $("#sos-popup-modal").classList.add("hidden");
    const dock = $("#ack-dock-card");
    if (dock && !dock.classList.contains("hidden")) {
      dock.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }
  $("#btn-acknowledge").addEventListener("click", ackSOS);
  $("#banner-ack-btn").addEventListener("click", ackSOS);
  $("#dock-ack-btn").addEventListener("click", ackSOS);
  $("#btn-resolve").addEventListener("click", () => $("#confirm-modal").classList.remove("hidden"));
  $("#banner-resolve-btn").addEventListener("click", () => $("#confirm-modal").classList.remove("hidden"));
  $("#dock-resolve-btn").addEventListener("click", () => $("#confirm-modal").classList.remove("hidden"));
  $("#modal-cancel").addEventListener("click", () => $("#confirm-modal").classList.add("hidden"));
  $("#modal-confirm").addEventListener("click", async () => {
    if (appState.activeSOS) {
      applyServerState((await api(`/api/sos/${appState.activeSOS.id}/resolve`, { method: "POST" })).state);
    }
    $("#confirm-modal").classList.add("hidden");
    $("#sos-popup-modal").classList.add("hidden");
  });

  /* ------------------------------------------------------------------------
     6B. Checkout Camera Scanner Popup (Allow / Deny) inside Alerts (jsQR + BarcodeDetector)
     ------------------------------------------------------------------------ */
  let coCamStream = null;
  let coScanTimer = null;
  let lastScannedCode = "";

  function stopCheckoutCam() {
    if (coScanTimer) {
      clearTimeout(coScanTimer);
      coScanTimer = null;
    }
    if (coCamStream) {
      coCamStream.getTracks().forEach((t) => t.stop());
      coCamStream = null;
    }
    const btn = $("#btn-toggle-checkout-cam");
    if (btn) btn.textContent = "Start Camera";
    const status = $("#co-cam-status");
    if (status && status.textContent.startsWith("Camera active")) {
      status.textContent = 'Camera paused — click "Start Camera" to scan again';
    }
  }

  async function startCheckoutCam() {
    lastScannedCode = "";
    const video = $("#co-video");
    const status = $("#co-cam-status");
    const btn = $("#btn-toggle-checkout-cam");
    try {
      coCamStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      video.srcObject = coCamStream;
      await video.play();
      if (btn) btn.textContent = "Stop Camera";
      status.textContent = "Camera active — hold QR steady in front of webcam...";

      const offCanvas = document.createElement("canvas");
      const offCtx = offCanvas.getContext("2d", { willReadFrequently: true });
      const detector = "BarcodeDetector" in window ? new BarcodeDetector({ formats: ["qr_code"] }) : null;

      const scanLoop = async () => {
        if (!coCamStream) return;
        try {
          if (video.readyState >= 2 && video.videoWidth > 0) {
            let detected = null;
            if (typeof window.jsQR === "function") {
              offCanvas.width = video.videoWidth;
              offCanvas.height = video.videoHeight;
              offCtx.drawImage(video, 0, 0, offCanvas.width, offCanvas.height);
              const imgData = offCtx.getImageData(0, 0, offCanvas.width, offCanvas.height);
              const qr = window.jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: "attemptBoth",
              });
              if (qr && qr.data) detected = qr.data;
            } else if (detector) {
              const codes = await detector.detect(video);
              if (codes.length > 0) detected = codes[0].rawValue;
            }

            if (detected && detected !== lastScannedCode) {
              lastScannedCode = detected;
              status.textContent = `QR Detected: ${detected}`;
              $("#co-manual-input").value = detected;
              playAlertBeep();
              handleCheckoutQR(detected);
            }
          }
        } catch {}
        coScanTimer = setTimeout(scanLoop, 140);
      };
      scanLoop();
    } catch (err) {
      status.textContent = "Camera permission not granted: " + err.message;
    }
  }

  let pendingScannedStudent = null;

  async function handleCheckoutQR(query) {
    try {
      const data = await api("/api/checkout/lookup", { method: "POST", body: JSON.stringify({ query }) });
      const stu = data.student;
      pendingScannedStudent = stu;

      // Pause scanner immediately and open Accept / Deny decision modal
      stopCheckoutCam();
      $("#co-decision-summary").innerHTML = `Detected <strong>${stu.name}</strong> (<span class="mono">${stu.roll}</span>) · ${stu.dept} · ${stu.sem}`;
      $("#checkout-decision-modal").classList.remove("hidden");
    } catch (err) {
      $("#co-cam-status").textContent = "Invalid QR: " + err.message;
    }
  }

  $("#co-btn-accept").addEventListener("click", async () => {
    if (!pendingScannedStudent) return;
    const stu = pendingScannedStudent;
    const out = await api("/api/guard/grant", {
      method: "POST",
      body: JSON.stringify({ student_id: stu.id, reason: "ID Card Gate Checkout" }),
    });
    applyServerState(out.state);
    $("#checkout-decision-modal").classList.add("hidden");

    // Show accepted student info card (Name, USN, College Name, Branch, Sem)
    $("#co-accepted-card").classList.remove("hidden");
    $("#co-accepted-info").innerHTML = `
      <div><span>Name :</span> <strong>${stu.name}</strong></div>
      <div><span>USN :</span> <strong class="mono">${stu.roll}</strong></div>
      <div><span>College Name :</span> <strong>Bellary Institute of Technology and Management</strong></div>
      <div><span>Branch :</span> <strong>${stu.dept}</strong> · <span>Sem :</span> <strong>${stu.sem}</strong></div>
      <div><span>Out Time :</span> <strong class="mono">${out.out_time}</strong></div>
    `;
  });

  $("#co-btn-deny").addEventListener("click", async () => {
    if (!pendingScannedStudent) return;
    const stu = pendingScannedStudent;
    const out = await api("/api/guard/deny", {
      method: "POST",
      body: JSON.stringify({ student_id: stu.id, reason: "Denied at Checkout" }),
    });
    applyServerState(out.state);
    $("#checkout-decision-modal").classList.add("hidden");
    $("#co-accepted-card").classList.add("hidden");
  });

  $("#btn-toggle-checkout-cam").addEventListener("click", () => {
    if (coCamStream) stopCheckoutCam();
    else startCheckoutCam();
  });
  $("#co-manual-form").addEventListener("submit", (e) => {
    e.preventDefault();
    handleCheckoutQR($("#co-manual-input").value);
  });
  $("#btn-test-sanjana").addEventListener("click", () => {
    const code = "NEXTCAMPUS:ID:STU001:23ECE056";
    $("#co-manual-input").value = code;
    handleCheckoutQR(code);
  });
  $("#btn-test-ameena").addEventListener("click", () => {
    const code = "NEXTCAMPUS:ID:STU012:23ECE062";
    $("#co-manual-input").value = code;
    handleCheckoutQR(code);
  });

  function renderAlertsCheckoutTable() {
    const tbody = $("#alerts-checkout-tbody");
    if (!tbody) return;
    tbody.innerHTML = appState.campusOut
      .map(
        (c) => `
      <tr>
        <td><strong>${c.student_name}</strong><br/><span class="mono" style="font-size:11px;color:var(--text-dim)">${c.roll}</span></td>
        <td>${c.dept} · <span class="mono">${c.phone || ""}</span></td>
        <td class="mono">${c.out_time || "—"}</td>
        <td><span class="gate-status-badge gs-${c.status}">${c.status === "OUT" ? "ALLOWED · OUT" : c.status}</span></td>
        <td>${c.status === "OUT" ? `<button class="btn btn-sm btn-secondary co-ret-btn" data-id="${c.id}" type="button">Return</button>` : "—"}</td>
      </tr>`
      )
      .join("");
    $$(".co-ret-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        applyServerState((await api(`/api/campus-out/${b.dataset.id}/return`, { method: "POST", body: "{}" })).state);
      })
    );
  }

  /* ------------------------------------------------------------------------
     7. Students Registry
     ------------------------------------------------------------------------ */
  function renderStudents() {
    const q = ($("#student-search").value || "").trim().toLowerCase();
    const filtered = appState.students.filter(
      (s) => s.name.toLowerCase().includes(q) || s.roll.toLowerCase().includes(q) || s.dept.toLowerCase().includes(q) || s.pico.toLowerCase().includes(q)
    );
    $("#students-tbody").innerHTML = filtered
      .map(
        (s) => `
      <tr>
        <td class="mono">${s.id}</td>
        <td><strong>${s.name}</strong></td>
        <td class="mono">${s.roll}</td>
        <td>${s.dept} · ${s.sem || "5th Sem"} (${s.year || "3rd Year"})</td>
        <td class="mono">${s.pico}</td>
        <td class="mono">${s.phone}</td>
        <td class="mono">${s.parent_phone || "—"}</td>
        <td>${s.residency}</td>
        <td><button class="btn btn-sm btn-secondary edit-stu-btn" data-id="${s.id}" type="button">Edit</button></td>
      </tr>`
      )
      .join("");
    const navStu = $("#nav-student-count");
    if (navStu) navStu.textContent = String(appState.students.length);

    $$(".edit-stu-btn").forEach((b) => b.addEventListener("click", () => openStudentModal(b.dataset.id)));
  }

  function openStudentModal(stuId = null) {
    $("#student-form-error").classList.add("hidden");
    if (stuId) {
      const s = appState.students.find((x) => x.id === stuId);
      $("#student-modal-title").textContent = `Edit ${s.id}`;
      $("#edit-stu-id").value = s.id;
      $("#stu-name").value = s.name;
      $("#stu-roll").value = s.roll;
      $("#stu-dept").value = s.dept;
      $("#stu-sem").value = s.sem || "5th Sem";
      $("#stu-year").value = s.year || "3rd Year";
      $("#stu-pico").value = s.pico;
      $("#stu-phone").value = s.phone;
      $("#stu-parent-phone").value = s.parent_phone || "";
      $("#stu-residency").value = s.residency;
    } else {
      $("#student-modal-title").textContent = "Add Student";
      $("#edit-stu-id").value = "";
      $("#student-form").reset();
      $("#stu-sem").value = "5th Sem";
      $("#stu-year").value = "3rd Year";
      $("#stu-pico").value = `PICO-${String(appState.students.length + 1).padStart(3, "0")}`;
    }
    $("#student-modal").classList.remove("hidden");
  }

  $("#student-search").addEventListener("input", renderStudents);
  $("#btn-add-student").addEventListener("click", () => openStudentModal(null));
  $("#stu-modal-cancel").addEventListener("click", () => $("#student-modal").classList.add("hidden"));
  $("#student-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = $("#edit-stu-id").value;
    const payload = {
      name: $("#stu-name").value,
      roll: $("#stu-roll").value,
      dept: $("#stu-dept").value,
      sem: $("#stu-sem").value,
      year: $("#stu-year").value,
      pico: $("#stu-pico").value,
      phone: $("#stu-phone").value,
      parent_phone: $("#stu-parent-phone").value,
      residency: $("#stu-residency").value,
    };
    try {
      const res = editId
        ? await api(`/api/students/${editId}`, { method: "PUT", body: JSON.stringify(payload) })
        : await api("/api/students", { method: "POST", body: JSON.stringify(payload) });
      $("#student-modal").classList.add("hidden");
      applyServerState(res.state);
    } catch (err) {
      $("#student-form-error").textContent = err.message;
      $("#student-form-error").classList.remove("hidden");
    }
  });

  function renderAll() {
    renderStudents();
    renderSafetyUI();
    renderAlertsTables();
    renderAlertsCheckoutTable();
  }

  function playAlertBeep() {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + 0.18);
    } catch {}
  }

  let lastSosId = null;
  const origApply = applyServerState;
  applyServerState = function (s) {
    const newId = s.active_sos ? s.active_sos.id : null;
    if (newId && newId !== lastSosId && s.active_sos.status === "ACTIVE") {
      playAlertBeep();
      $("#sos-popup-modal").classList.remove("hidden");
    }
    lastSosId = newId;
    origApply(s);
  };

  async function initAdminAuth() {
    const card = $("#admin-login-card");
    const form = $("#admin-login-form");
    const emailInput = $("#login-email");
    const passInput = $("#login-password");
    const errEl = $("#login-error");
    const enterBtn = $("#btn-enter-dashboard");
    const logoutBtn = $("#btn-admin-logout");

    function setLoggedIn(isAuth) {
      if (isAuth) {
        card.classList.add("hidden");
        enterBtn.classList.remove("hidden");
      } else {
        card.classList.remove("hidden");
        enterBtn.classList.add("hidden");
      }
    }

    // Always require Admin Login when entering / opening the site
    form.reset();
    setLoggedIn(false);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errEl.classList.add("hidden");
      try {
        await api("/api/login", {
          method: "POST",
          body: JSON.stringify({
            email: emailInput.value.trim(),
            password: passInput.value,
          }),
        });
        setLoggedIn(true);
        if (window.__ncIntro) window.__ncIntro.close();
      } catch (err) {
        errEl.textContent = err.message || "Invalid Gmail or password.";
        errEl.classList.remove("hidden");
      }
    });

    if (logoutBtn) {
      logoutBtn.addEventListener("click", async () => {
        try {
          await api("/api/logout", { method: "POST" });
        } catch {}
        form.reset();
        errEl.classList.add("hidden");
        setLoggedIn(false);
        if (window.__ncIntro) window.__ncIntro.open();
      });
    }
  }

  initAdminAuth();
  initMap();
  loadState();
  setInterval(loadState, 2000);
})();
