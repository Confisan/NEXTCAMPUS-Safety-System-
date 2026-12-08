/*
  SafeLink Street View
  --------------------
  1. Ground view: the 3D map flies down to walking height at the spot nearest the student.
  2. Photo panel: shows the real photo of that spot (from streetview/photos/).
  3. Google Street View button: opens Google's street view at the exact location (needs internet).

  Needs: a MapLibre map in a global variable `map`, and window.SPOTS from spots.js.
  Public functions: openStreetView(lat, lon, label), closeStreetView()
*/
(function () {
  const SPOTS = window.SPOTS || [];
  let saved = null;      // camera before entering street view
  let current = null;    // current spot
  let target = null;     // lat/lon we opened street view for
  let bearing = 0;

  // ---------- panel ----------
  const panel = document.createElement('div');
  panel.className = 'sv-panel';
  panel.innerHTML = `
    <div class="sv-photo">
      <img id="sv-img" alt="">
      <div class="sv-nophoto" id="sv-nophoto" hidden></div>
      <span class="sv-tag">STREET VIEW</span>
    </div>
    <div class="sv-body">
      <div class="sv-title" id="sv-title"></div>
      <div class="sv-sub" id="sv-sub"></div>
      <div class="sv-actions">
        <button id="sv-left">⟲ Look left</button>
        <button id="sv-right">Look right ⟳</button>
        <button id="sv-next">Next spot</button>
        <button id="sv-gmap" class="sv-google">Google Maps 3D</button>
        <button id="sv-google" class="sv-google">Google Street View</button>
        <button id="sv-close" class="sv-close">Close</button>
      </div>
    </div>`;
  document.body.appendChild(panel);
  const $ = id => document.getElementById(id);

  // ---------- helpers ----------
  function distanceM(lat1, lon1, lat2, lon2) {
    const R = 6371000, toRad = d => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }
  function nearest(lat, lon) {
    let best = null, bestD = Infinity;
    SPOTS.forEach(s => {
      const d = distanceM(lat, lon, s.lat, s.lon);
      if (d < bestD) { bestD = d; best = s; }
    });
    return best ? { spot: best, d: bestD } : null;
  }
  function groundView(lon, lat, b) {
    map.flyTo({ center: [lon, lat], zoom: 19.8, pitch: 85, bearing: b, speed: 0.7, curve: 1.2 });
  }

  // ---------- show a spot ----------
  function show(spot, d, label) {
    current = spot;
    bearing = spot.bearing || 0;
    const img = $('sv-img'), none = $('sv-nophoto');
    img.hidden = false; none.hidden = true;
    img.alt = 'Photo of ' + spot.name;
    img.onerror = () => {
      img.hidden = true; none.hidden = false;
      none.textContent = 'No photo yet. Save a photo of ' + spot.name + ' as ' + spot.photo;
    };
    img.src = spot.photo;
    $('sv-title').textContent = '📍 ' + spot.name;
    $('sv-sub').textContent = (label ? label + ' · ' : '') +
      (d != null ? Math.round(d) + ' m from this spot' : 'Campus spot');
    panel.classList.add('open');
    groundView(target ? target.lon : spot.lon, target ? target.lat : spot.lat, bearing);
  }

  // ---------- public API ----------
  window.openStreetView = function (lat, lon, label) {
    if (!saved) saved = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
    target = { lat, lon };
    const n = nearest(lat, lon);
    if (!n) { groundView(lon, lat, map.getBearing()); return; }
    show(n.spot, n.d, label);
  };
  window.closeStreetView = function () {
    panel.classList.remove('open');
    if (saved) map.flyTo({ ...saved, speed: 0.8 });
    saved = null; current = null; target = null;
  };

  // ---------- buttons ----------
  $('sv-left').onclick = () => { bearing -= 45; map.easeTo({ bearing, duration: 700 }); };
  $('sv-right').onclick = () => { bearing += 45; map.easeTo({ bearing, duration: 700 }); };
  $('sv-next').onclick = () => {
    if (!SPOTS.length) return;
    const i = current ? (SPOTS.indexOf(current) + 1) % SPOTS.length : 0;
    target = null;
    show(SPOTS[i], null, 'Virtual walk');
  };
  $('sv-google').onclick = () => {
    const p = target || (current ? { lat: current.lat, lon: current.lon } : window.CAMPUS_CENTRE);
    const h = Math.round(((bearing % 360) + 360) % 360);
    window.open('https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + p.lat + ',' + p.lon + '&heading=' + h, '_blank');
  };
  // Satellite view of the exact spot: always works when online (Street View may not cover the campus)
  $('sv-gmap').onclick = () => {
    const p = target || (current ? { lat: current.lat, lon: current.lon } : window.CAMPUS_CENTRE);
    window.open('https://www.google.com/maps/@?api=1&map_action=map&center=' + p.lat + ',' + p.lon + '&zoom=20&basemap=satellite', '_blank');
  };
  $('sv-close').onclick = window.closeStreetView;

  // Toolbar button in map3d.html: street view at the last SOS, or the first spot
  const btn = document.getElementById('bsv');
  if (btn) btn.onclick = () => {
    const s = window.lastSOS;
    if (s) window.openStreetView(s.lat, s.lon, s.name);
    else if (SPOTS.length) { target = null; saved = saved || { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }; show(SPOTS[0], null, 'Virtual walk'); }
  };

  // ---------- camera icons on the map ----------
  function addCams() {
    SPOTS.forEach(s => {
      const el = document.createElement('div');
      el.className = 'sv-cam';
      el.title = 'Street View: ' + s.name;
      el.textContent = '📷';
      el.onclick = e => {
        e.stopPropagation();
        target = null;
        saved = saved || { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
        show(s, null, 'Virtual walk');
      };
      new maplibregl.Marker({ element: el }).setLngLat([s.lon, s.lat]).addTo(map);
    });
  }
  if (map.loaded()) addCams(); else map.on('load', addCams);
})();
