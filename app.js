/* Folge dem Stern – Weihnachtsweg Dackenheim
 * Plain HTML/CSS/JS progressive web app. Map drawn with Leaflet from an
 * OpenStreetMap extract (data/basemap.geojson), so it also works offline.
 */
(() => {
  'use strict';

  // ---------- content from the flyer ----------
  const STATIONS = [
    { n: 1, title: 'Die Stille', text: 'Ein Ort zum Ankommen und Beten.', ref: '', where: 'In der katholischen Kirche', label: 'right' },
    { n: 2, title: 'Der Engel kommt', text: 'Gott schickt Gabriel zu Maria.', ref: 'Lukas 1', where: 'Im Hof an der Kirchenstraße', label: 'right' },
    { n: 3, title: 'Die Volkszählung', text: 'Maria und Josef ziehen nach Bethlehem.', ref: 'Lukas 2', where: 'Im Hof südlich der Kirchenstraße', label: 'left' },
    { n: 4, title: 'Die Herbergssuche', text: 'Kein Platz für Maria und Josef.', ref: 'Lukas 2', where: 'Am Feldweg', label: 'right' },
    { n: 5, title: 'Die Hirten', text: 'Engel singen, die Hirten eilen zum Stall.', ref: 'Lukas 2', where: 'Am Feldweg hinter der Friedhofstraße – danach auf demselben Weg zurück', label: 'left' },
    { n: 6, title: 'Die Weisen', text: 'Ein Stern führt sie zum Kind.', ref: 'Matthäus 2', where: 'An der Weisenheimer Straße', label: 'right' },
    { n: 7, title: 'Die Geburt', text: 'Jesus ist geboren.', ref: 'Lukas 2', where: 'Ziel des Weges', label: 'right' },
  ];
  const STORE_KEY = 'sternenweg-dackenheim-done';
  const NEAR_M = 25;            // distance that counts as "at the station"
  const FAR_M = 3000;           // further away than this: don't follow the GPS position

  // ---------- small helpers ----------
  const $ = (id) => document.getElementById(id);
  const R_EARTH = 6371000;
  const toRad = (d) => d * Math.PI / 180;
  function dist(a, b) { // a, b = [lat, lng]
    const dLat = toRad(b[0] - a[0]), dLng = toRad(b[1] - a[1]);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
    return 2 * R_EARTH * Math.asin(Math.sqrt(s));
  }
  const fmtDist = (m) => m < 1000 ? `ca. ${Math.round(m / 10) * 10 || 5} m` : `ca. ${(m / 1000).toFixed(1).replace('.', ',')} km`;
  const lngLatToLatLng = (p) => [p[1], p[0]];

  function loadDone() {
    try { return new Set(JSON.parse(localStorage.getItem(STORE_KEY) || '[]')); } catch { return new Set(); }
  }
  function saveDone() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify([...done])); } catch { /* private mode */ }
  }
  let done = loadDone();

  // ---------- map ----------
  const map = L.map('map', {
    zoomControl: true, attributionControl: true, zoomSnap: 0.25, zoomDelta: 0.5,
    minZoom: 15, maxZoom: 20, preferCanvas: false, tap: false,
  });
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende');

  const panes = [['land', 200], ['bldg', 300], ['casing', 340], ['roads', 350], ['labels', 380], ['routeCasing', 400], ['route', 410], ['arrows', 420]];
  panes.forEach(([n, z]) => { map.createPane(n); map.getPane(n).style.zIndex = z; });
  map.getPane('labels').style.pointerEvents = 'none';
  map.getPane('arrows').style.pointerEvents = 'none';
  const canvasLand = L.canvas({ pane: 'land', padding: 0.5 });
  const canvasBldg = L.canvas({ pane: 'bldg', padding: 0.5 });

  const LAND = {
    residential: '#f1ebf7', farm: '#e3ebd3', grass: '#e5eed8', orchard: '#dce8cb', scrub: '#d9e6c8', wood: '#cfe0bf',
    farmyard: '#efe7e3', cemetery: '#d3e3cb', playground: '#efdbe9', water: '#cfe2f4', parking: '#eee9f2',
  };
  const ROAD_M = { tertiary: 8.5, residential: 6.5, living_street: 5.5, service: 4.0 }; // width in metres

  let roadLayers = [];
  function metresPerPixel() {
    const lat = map.getCenter().lat;
    return 156543.03392 * Math.cos(toRad(lat)) / Math.pow(2, map.getZoom());
  }
  function restyleRoads() {
    const mpp = metresPerPixel();
    roadLayers.forEach(({ layer, cls, casing }) => {
      const w = Math.max(2, ROAD_M[cls] / mpp);
      layer.setStyle({ weight: casing ? w + 2 : w });
    });
    map.getContainer().classList.toggle('show-names', map.getZoom() >= 17);
    map.getContainer().classList.toggle('show-streets', map.getZoom() >= 16.5);
    map.getContainer().classList.toggle('small-markers', map.getZoom() < 16.75);
    arrowLayer && (map.getZoom() >= 15.75 ? arrowLayer.addTo(map) : arrowLayer.remove());
  }

  function drawBase(geo) {
    geo.features.forEach((f) => {
      const k = f.properties.k;
      if (LAND[k]) {
        L.geoJSON(f, { renderer: canvasLand, pane: 'land', interactive: false, style: { stroke: false, fillColor: LAND[k], fillOpacity: 1 } }).addTo(map);
      } else if (k === 'building') {
        L.geoJSON(f, { renderer: canvasBldg, pane: 'bldg', interactive: false, style: { color: '#c6b8d6', weight: 0.6, fillColor: '#ddd2e8', fillOpacity: 1 } }).addTo(map);
      } else if (k === 'road') {
        const c = f.properties.c;
        const ll = f.geometry.coordinates.map(lngLatToLatLng);
        if (ROAD_M[c]) {
          const cas = L.polyline(ll, { pane: 'casing', color: '#b9aacb', lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
          const top = L.polyline(ll, { pane: 'roads', color: '#ffffff', lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
          roadLayers.push({ layer: cas, cls: c, casing: true }, { layer: top, cls: c, casing: false });
        } else if (c === 'track') {
          L.polyline(ll, { pane: 'roads', color: '#cbbf9f', weight: 1.5, interactive: false }).addTo(map);
        } else if (c === 'path' || c === 'footway') {
          L.polyline(ll, { pane: 'roads', color: '#bfb0c9', weight: 1.5, dashArray: '4 3', interactive: false }).addTo(map);
        }
      }
    });
  }

  // ---------- route ----------
  let arrowLayer = null;
  const ARROW_SVG = '<svg viewBox="0 0 14 14"><path d="M13 7 L2 1.5 L5 7 L2 12.5 Z" fill="#e0ac3e" stroke="#5c2f78" stroke-width=".6"/></svg>';
  function drawRoute(data) {
    const line = data.route.map(lngLatToLatLng);
    const spurs = data.spurs.map((s) => s.map(lngLatToLatLng));
    spurs.forEach((s) => {
      L.polyline(s, { pane: 'routeCasing', color: '#fff', weight: 7, lineCap: 'round', interactive: false }).addTo(map);
      L.polyline(s, { pane: 'route', color: '#5c2f78', weight: 3.5, lineCap: 'round', interactive: false }).addTo(map);
    });
    L.polyline(line, { pane: 'routeCasing', color: '#fff', weight: 9, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
    L.polyline(line, { pane: 'route', color: '#5c2f78', weight: 5, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);

    // direction arrows every ~55 m
    const arrows = [];
    let acc = 0, next = 30;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1];
      const d = dist(a, b);
      while (d > 0 && acc + d >= next) {
        const t = (next - acc) / d;
        const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const dx = (b[1] - a[1]) * Math.cos(toRad(a[0])), dy = b[0] - a[0];
        const deg = -Math.atan2(dy, dx) * 180 / Math.PI;
        arrows.push(L.marker(p, {
          pane: 'arrows', interactive: false, keyboard: false,
          icon: L.divIcon({ className: 'arrow', iconSize: [14, 14], html: `<div style="transform:rotate(${deg}deg)">${ARROW_SVG}</div>` }),
        }));
        next += 55;
      }
      acc += d;
    }
    arrowLayer = L.layerGroup(arrows);

    // start
    L.marker(lngLatToLatLng(data.start), {
      icon: L.divIcon({ className: '', iconSize: [60, 22], iconAnchor: [-2, -8], html: '<div class="start-marker">START</div>' }),
      interactive: false,
    }).addTo(map);
    L.circleMarker(lngLatToLatLng(data.start), { radius: 6, color: '#fff', weight: 2, fillColor: '#e0ac3e', fillOpacity: 1, pane: 'arrows' }).addTo(map);

    // labels
    data.labels.forEach((l) => {
      L.marker(lngLatToLatLng(l.p), {
        pane: 'labels', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'street-wrap', iconSize: [0, 0], html: `<div class="street-label" style="transform:translate(-50%,-50%) rotate(${l.a}deg)">${l.n}</div>` }),
      }).addTo(map);
    });
    data.pois.forEach((l) => {
      L.marker(lngLatToLatLng(l.p), {
        pane: 'labels', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'poi-wrap', iconSize: [0, 0], html: `<div class="poi-label" style="transform:translate(-50%,-50%)">${l.n}</div>` }),
      }).addTo(map);
    });
    return line;
  }

  // ---------- stations ----------
  const markers = {};
  let stationPos = {};
  function markerHtml(s) {
    const side = s.label === 'left' ? 'right:44px' : 'left:44px';
    return `<div class="st-marker" data-n="${s.n}">${s.n}<span class="tick">✓</span></div>` +
           `<div class="st-name" style="position:absolute;top:8px;${side}">${s.title}</div>`;
  }
  function drawStations(data) {
    STATIONS.forEach((s) => {
      const p = lngLatToLatLng(data.stations[String(s.n)]);
      stationPos[s.n] = p;
      const m = L.marker(p, {
        icon: L.divIcon({ className: 'st-wrap', iconSize: [34, 34], iconAnchor: [17, 17], html: markerHtml(s) }),
        keyboard: true, title: `Station ${s.n}: ${s.title}`, riseOnHover: true, zIndexOffset: 1000,
      }).addTo(map);
      m.on('click', () => openStation(s.n));
      markers[s.n] = m;
    });
  }

  // ---------- progress ----------
  function renderProgress() {
    const n = done.size;
    $('progressCount').textContent = `${n} von ${STATIONS.length} Stationen`;
    $('progressFill').style.width = `${(n / STATIONS.length) * 100}%`;
    STATIONS.forEach((s) => {
      const el = markers[s.n] && markers[s.n].getElement();
      if (el) el.querySelector('.st-marker').classList.toggle('done', done.has(s.n));
      const chip = document.querySelector(`#chips button[data-n="${s.n}"]`);
      if (chip) {
        chip.classList.toggle('done', done.has(s.n));
        chip.setAttribute('aria-label', `Station ${s.n}: ${s.title}${done.has(s.n) ? ' (erledigt)' : ''}`);
      }
    });
  }
  function buildChips() {
    const ol = $('chips');
    STATIONS.forEach((s) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.textContent = s.n; b.dataset.n = s.n;
      b.addEventListener('click', () => openStation(s.n));
      li.appendChild(b); ol.appendChild(li);
    });
  }

  // ---------- sheets ----------
  let current = null;
  function setActive(n) {
    document.querySelectorAll('.st-marker.active').forEach((e) => e.classList.remove('active'));
    if (n && markers[n]) markers[n].getElement()?.querySelector('.st-marker').classList.add('active');
  }
  function openStation(n) {
    const s = STATIONS[n - 1];
    current = n;
    closeInfo();
    hideToast();
    const sheet = $('sheet');
    sheet.classList.remove('celebrate');
    $('sheetBadge').textContent = s.n;
    $('sheetKicker').textContent = `Station ${s.n}${s.n === 7 ? ' · Ziel' : ''}`;
    $('sheetTitle').textContent = s.title;
    $('sheetText').textContent = s.text;
    $('sheetRef').textContent = s.ref ? `(${s.ref})` : '';
    $('sheetWhere').textContent = s.where;
    updateSheetDistance();
    updateDoneBtn();
    $('prevBtn').disabled = n === 1;
    $('nextBtn').disabled = n === STATIONS.length;
    sheet.classList.add('open'); sheet.setAttribute('aria-hidden', 'false');
    setActive(n);
    // centre the station in the part of the map above the sheet
    const target = stationPos[n];
    requestAnimationFrame(() => {
      const h = sheet.getBoundingClientRect().height;
      const pt = map.project(target, map.getZoom()).add([0, h / 2 - 40]);
      map.panTo(map.unproject(pt, map.getZoom()), { animate: true });
    });
  }
  function closeStation() {
    const sheet = $('sheet');
    sheet.classList.remove('open'); sheet.setAttribute('aria-hidden', 'true');
    current = null; setActive(null);
  }
  function updateDoneBtn() {
    const b = $('doneBtn');
    const isDone = done.has(current);
    b.classList.toggle('is-done', isDone);
    b.textContent = isDone ? '✓ Erledigt – rückgängig machen' : 'Station erledigt';
  }
  function updateSheetDistance() {
    const el = $('sheetDist');
    if (current && lastPos) {
      el.hidden = false;
      const d = dist(lastPos, stationPos[current]);
      el.textContent = d <= NEAR_M ? 'Du bist hier! ✨' : `${fmtDist(d)} von dir entfernt (Luftlinie)`;
    } else el.hidden = true;
  }
  function toggleDone() {
    if (!current) return;
    if (done.has(current)) done.delete(current); else done.add(current);
    saveDone(); renderProgress(); updateDoneBtn();
    if (done.size === STATIONS.length && done.has(current)) celebrate();
  }
  function celebrate() {
    showToast('Du hast alle 7 Stationen geschafft! Frohe Weihnachten ⭐', 'Segen', () => openInfo());
  }
  function openInfo() {
    closeStation();
    const s = $('infoSheet'); s.classList.add('open'); s.setAttribute('aria-hidden', 'false');
  }
  function closeInfo() {
    const s = $('infoSheet'); s.classList.remove('open'); s.setAttribute('aria-hidden', 'true');
  }

  // ---------- toast ----------
  let toastTimer = null;
  function showToast(text, actionLabel, action, ms = 6000) {
    $('toastText').textContent = text;
    const b = $('toastAction');
    if (actionLabel) {
      b.hidden = false; b.textContent = actionLabel;
      b.onclick = () => { hideToast(); action(); };
    } else b.hidden = true;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, ms);
  }
  function hideToast() { $('toast').hidden = true; }

  // ---------- GPS ----------
  let lastPos = null, watchId = null, follow = false, meMarker = null, accCircle = null, firstFix = true;
  const notified = new Set();
  function startGps(userInitiated) {
    if (!('geolocation' in navigator)) { showToast('Dein Gerät unterstützt keine Standortbestimmung.'); return; }
    if (watchId !== null) { follow = true; $('locateBtn').classList.add('on'); if (lastPos) map.panTo(lastPos); return; }
    $('locateBtn').classList.add('wait');
    follow = userInitiated;
    watchId = navigator.geolocation.watchPosition(onPos, onPosError, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  }
  function onPos(pos) {
    const p = [pos.coords.latitude, pos.coords.longitude];
    const acc = pos.coords.accuracy;
    lastPos = p;
    $('locateBtn').classList.remove('wait');
    if (!meMarker) {
      accCircle = L.circle(p, { radius: acc, color: '#2d7ff9', weight: 1, fillOpacity: 0.12, interactive: false, pane: 'arrows' }).addTo(map);
      meMarker = L.marker(p, { icon: L.divIcon({ className: '', iconSize: [18, 18], html: '<div class="me-dot"></div>' }), interactive: false, zIndexOffset: 2000 }).addTo(map);
    } else { meMarker.setLatLng(p); accCircle.setLatLng(p).setRadius(acc); }

    const dCentre = dist(p, stationPos[1]);
    if (dCentre > FAR_M) {
      if (firstFix) showToast('Du bist gerade nicht in Dackenheim – die Karte bleibt beim Weg.');
      follow = false; $('locateBtn').classList.remove('on');
    } else if (follow) {
      $('locateBtn').classList.add('on');
      map.panTo(p, { animate: true });
    }
    firstFix = false;

    // near a station?
    STATIONS.forEach((s) => {
      if (done.has(s.n) || notified.has(s.n)) return;
      if (dist(p, stationPos[s.n]) <= Math.max(NEAR_M, Math.min(acc, 40))) {
        notified.add(s.n);
        if ('vibrate' in navigator) navigator.vibrate(80);
        showToast(`Du bist bei Station ${s.n}: ${s.title}`, 'Öffnen', () => openStation(s.n), 10000);
      }
    });
    updateSheetDistance();
  }
  function onPosError(err) {
    $('locateBtn').classList.remove('wait', 'on');
    navigator.geolocation.clearWatch(watchId); watchId = null;
    const msg = err.code === 1
      ? 'Standort nicht erlaubt. Bitte in den Browser-Einstellungen den Standortzugriff für diese Seite erlauben.'
      : 'Standort konnte nicht bestimmt werden. Bitte später noch einmal versuchen.';
    showToast(msg, null, null, 8000);
  }
  map.on('dragstart', () => { follow = false; $('locateBtn').classList.remove('on'); });

  // ---------- wiring ----------
  $('sheetClose').addEventListener('click', closeStation);
  $('infoBtn').addEventListener('click', openInfo);
  $('infoClose').addEventListener('click', closeInfo);
  $('doneBtn').addEventListener('click', toggleDone);
  $('prevBtn').addEventListener('click', () => current > 1 && openStation(current - 1));
  $('nextBtn').addEventListener('click', () => current < STATIONS.length && openStation(current + 1));
  $('locateBtn').addEventListener('click', () => startGps(true));
  $('resetBtn').addEventListener('click', () => {
    if (confirm('Fortschritt wirklich zurücksetzen?')) { done = new Set(); saveDone(); notified.clear(); renderProgress(); }
  });
  map.on('click', () => { closeStation(); closeInfo(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeStation(); closeInfo(); } });

  // ---------- boot ----------
  Promise.all([
    fetch('data/basemap.geojson').then((r) => r.json()),
    fetch('data/route.json').then((r) => r.json()),
  ]).then(([geo, data]) => {
    drawBase(geo);
    const line = drawRoute(data);
    drawStations(data);
    buildChips();
    const b = L.latLngBounds(line);
    map.setMaxBounds(b.pad(1.2));
    map.fitBounds(b, { padding: [24, 24] });
    map.on('zoomend', restyleRoads);
    restyleRoads();
    renderProgress();
    $('routeLen').textContent = `Weg ca. ${(data.length_m / 1000).toFixed(1).replace('.', ',')} km`;
    // start GPS automatically if the user already allowed it before
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((st) => { if (st.state === 'granted') startGps(false); }).catch(() => {});
    }
    if (!localStorage.getItem('sternenweg-seen-info')) {
      openInfo();
      try { localStorage.setItem('sternenweg-seen-info', '1'); } catch { /* ignore */ }
    }
  }).catch((e) => {
    console.error(e);
    showToast('Karte konnte nicht geladen werden.', null, null, 10000);
  });

  // ---------- offline support ----------
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
