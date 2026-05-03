/**
 * navigation.js — Civilian Route Navigation
 *
 * Features (from old app2 DriverDashboard + CityMap):
 *  - Real OSRM road routing
 *  - Civilian car icon: cyan glowing circle with pulsing ping ring (app2 UserIcon style)
 *  - Smooth ease-in-out movement between every route waypoint — no teleporting
 *  - Traffic-aware ETA: adds delay when SOS/VIP is active (mirrors app2 logic)
 *  - Live progress display updates as the car moves
 *  - Route clears cleanly on demand
 */
const Navigation = (() => {

  // ── NAMED LOCATIONS ────────────────────────────────────────────────────────
  const LOCATIONS = {
    saddar:    { lat: 33.6007, lng: 73.0679, label: 'Saddar' },
    committee: { lat: 33.6137, lng: 73.0652, label: 'Committee Chowk' },
    faizabad:  { lat: 33.5887, lng: 73.0521, label: 'Faizabad' },
    pirwadhai: { lat: 33.6250, lng: 73.0800, label: 'Pir Wadhai' },
    chaklala:  { lat: 33.5750, lng: 73.0900, label: 'Chaklala' },
    cantt:     { lat: 33.6440, lng: 73.0500, label: 'Rawalpindi Cantt' },
  };

  // ── STATE ──────────────────────────────────────────────────────────────────
  let routeLayer = null;
  let userMarker = null;
  let animTimer  = null;
  let animStep   = 0;
  let animPath   = [];
  let _toLabel   = '';
  let _isActive  = false;

  // ── CIVILIAN CAR ICON (app2 UserIcon — pulsing cyan dot with ping ring) ───
  function _carIcon() {
    return L.divIcon({
      className: '',
      html: `
        <div style="position:relative;width:28px;height:28px;">
          <div style="
            position:absolute;inset:-8px;border-radius:50%;
            background:rgba(0,229,255,0.22);
            animation:civPing 1.4s ease-out infinite;
          "></div>
          <div style="
            width:28px;height:28px;background:rgba(0,0,0,.9);
            border:2px solid #00e5ff;border-radius:50%;
            display:flex;align-items:center;justify-content:center;
            font-size:14px;box-shadow:0 0 14px #00e5ff,0 0 28px #00e5ff44;
          ">🚗</div>
        </div>
        <style>
          @keyframes civPing {
            0%   { transform:scale(1);   opacity:.6; }
            70%  { transform:scale(2);   opacity:0;  }
            100% { transform:scale(2.2); opacity:0;  }
          }
        </style>`,
      iconSize:   [28, 28],
      iconAnchor: [14, 14],
    });
  }

  // ── SMOOTH MOVE — ease-in-out quad, same as vehicles.js patrol ─────────────
  function _smoothMove(marker, targetLatLng, onDone) {
    const start = marker.getLatLng();
    const end   = L.latLng(targetLatLng);
    const steps = 14;
    let   i     = 0;
    const t     = setInterval(() => {
      i++;
      const p = i / steps;
      const e = p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p;
      marker.setLatLng([
        start.lat + (end.lat - start.lat) * e,
        start.lng + (end.lng - start.lng) * e,
      ]);
      if (i >= steps) { clearInterval(t); if (onDone) onDone(); }
    }, 55);
  }

  // ── TRAFFIC-AWARE ETA (mirrors app2: +10 min SOS, +15 min VIP) ─────────────
  function _getETA(coords, baseSpeedKmh) {
    let eta = Routing.calculateETA(coords, baseSpeedKmh);
    const sosDot = document.getElementById('sos-dot');
    const bbv    = document.getElementById('bb-v');
    if (sosDot && sosDot.style.display !== 'none') eta += 10;
    if (bbv    && bbv.textContent === 'ACTIVE')    eta += 15;
    return eta;
  }

  // ── PROGRESS UPDATE ────────────────────────────────────────────────────────
  function _updateProgress() {
    const info = document.getElementById('nav-eta-info');
    if (!info || animPath.length === 0) return;
    const distLeft = Routing.pathDistanceKm(animPath.slice(animStep)).toFixed(1);
    const pct      = Math.round((animStep / Math.max(animPath.length - 1, 1)) * 100);
    info.textContent = `${distLeft} km remaining · ${pct}% complete`;
  }

  // ── DRIVE STEP (recursive, smooth) ─────────────────────────────────────────
  function _driveStep() {
    if (!_isActive) return;
    animTimer = setTimeout(() => {
      animStep++;
      if (animStep >= animPath.length) {
        _isActive = false;
        const info = document.getElementById('nav-eta-info');
        if (info) info.textContent = `Arrived at ${_toLabel}`;
        App.toast('ok', '✅', 'ARRIVED', `Your vehicle has reached ${_toLabel}`, 5000);
        App.addUserNotif('✅', `Arrived at ${_toLabel}`);
        return;
      }
      _smoothMove(userMarker, animPath[animStep], _driveStep);
      _updateProgress();
    }, 750);
  }

  // ── START ROUTE ────────────────────────────────────────────────────────────
  async function startRoute() {
    const fromKey = document.getElementById('nav-from').value;
    const toKey   = document.getElementById('nav-to').value;

    if (!fromKey || !toKey) {
      App.toast('warn', '⚠️', 'SELECT LOCATIONS', 'Please choose both origin and destination', 4000);
      return;
    }
    if (fromKey === toKey) {
      App.toast('warn', '⚠️', 'SAME LOCATION', 'Origin and destination must be different', 4000);
      return;
    }

    const from = LOCATIONS[fromKey];
    const to   = LOCATIONS[toKey];
    _toLabel   = to.label;

    clearRoute();
    _isActive = true;

    App.toast('info', '🗺', 'ROUTING', `Calculating road route to ${to.label}…`, 3000);

    const coords = await Routing.findPath(from.lat, from.lng, to.lat, to.lng);
    animPath = coords;
    animStep = 0;

    // Draw route
    routeLayer = L.polyline(coords, {
      color: '#00e5ff', weight: 4, opacity: 0.85, dashArray: '10,6',
    }).addTo(MapModule.map);
    MapModule.map.fitBounds(routeLayer.getBounds(), { padding: [60, 60] });

    // Place car
    userMarker = L.marker(coords[0], { icon: _carIcon() })
      .addTo(MapModule.map)
      .bindPopup(`<b style="color:#00e5ff">Your vehicle</b><br><small>En route to ${to.label}</small>`);

    // Stats
    const dist = Routing.pathDistanceKm(coords);
    const eta  = _getETA(coords, 50);

    const box  = document.getElementById('nav-eta-display');
    const info = document.getElementById('nav-eta-info');
    if (box)  box.style.display = 'flex';
    if (info) info.textContent  = `${dist} km · ETA ${eta} min · via road`;

    App.toast('ok', '🚗', 'ROUTE ACTIVE', `${dist} km to ${to.label} · ETA ${eta} min`, 5000);
    App.addUserNotif('🗺', `Route to ${to.label} — ${dist} km, ETA ${eta} min`);

    _driveStep();
  }

  // ── CLEAR ROUTE ────────────────────────────────────────────────────────────
  function clearRoute() {
    _isActive = false;
    if (animTimer)  { clearTimeout(animTimer);               animTimer  = null; }
    if (routeLayer) { MapModule.map.removeLayer(routeLayer); routeLayer = null; }
    if (userMarker) { MapModule.map.removeLayer(userMarker); userMarker = null; }
    animPath = []; animStep = 0; _toLabel = '';
    const box = document.getElementById('nav-eta-display');
    if (box) box.style.display = 'none';
  }

  return { startRoute, clearRoute };
})();
