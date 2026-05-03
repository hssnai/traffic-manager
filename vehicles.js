/**
 * vehicles.js
 * Smooth civilian and emergency vehicle animation along real road routes (OSRM).
 * Patrol movement uses predefined waypoints; SOS uses live OSRM-fetched paths.
 */
const Vehicles = (() => {
  // ── PATROL WAYPOINTS (predefined loops for ambient vehicles) ──────────────
  const PATROL = {
    ambulance: [
      [33.6137, 73.0652], [33.6100, 73.0700], [33.6055, 73.0715],
      [33.6010, 73.0730], [33.5970, 73.0770], [33.5930, 73.0810],
      [33.5890, 73.0855], [33.5930, 73.0810], [33.5970, 73.0770],
      [33.6010, 73.0730], [33.6055, 73.0715], [33.6100, 73.0700],
    ],
    fire: [
      [33.5887, 73.0521], [33.5930, 73.0570], [33.5970, 73.0625],
      [33.6010, 73.0670], [33.6050, 73.0685], [33.6010, 73.0670],
      [33.5970, 73.0625], [33.5930, 73.0570],
    ],
  };

  // ── VEHICLE CONFIG ─────────────────────────────────────────────────────────
  const VEHICLE_CFG = {
    fire:      { emoji: '🚒', color: '#ff2255', label: 'Fire Unit 1',   priority: 'P1', speedKmh: 90 },
    ambulance: { emoji: '🚑', color: '#ffbb00', label: 'Ambulance 1',   priority: 'P2', speedKmh: 80 },
    police:    { emoji: '🚔', color: '#4fc3f7', label: 'Police Unit A', priority: 'P3', speedKmh: 100 },
  };

  // ── HELPERS ────────────────────────────────────────────────────────────────
  function makeVehicleIcon(emoji, color, pulsing = false) {
    const anim = pulsing ? `animation:vglow 1s ease-in-out infinite alternate;` : '';
    return L.divIcon({
      className: '',
      html: `<div style="
        width:40px;height:40px;background:rgba(0,0,0,.9);
        border:2px solid ${color};border-radius:50%;
        display:flex;align-items:center;justify-content:center;
        font-size:19px;
        box-shadow:0 0 16px ${color},0 0 32px ${color}44;
        transition:all .6s linear;${anim}
      ">
        ${emoji}
        <style>@keyframes vglow{from{box-shadow:0 0 16px ${color};}to{box-shadow:0 0 34px ${color},0 0 60px ${color}55;}}</style>
      </div>`,
      iconSize:   [40, 40],
      iconAnchor: [20, 20],
    });
  }

  // ── PATROL VEHICLES ────────────────────────────────────────────────────────
  const ambMarker  = L.marker(PATROL.ambulance[0], {
    icon: makeVehicleIcon('🚑', '#ffbb00'),
  }).addTo(MapModule.map).bindPopup('<b style="color:#ffbb00">Ambulance 1 — PATROL</b>');

  const fireMarker = L.marker(PATROL.fire[0], {
    icon: makeVehicleIcon('🚒', '#ff2255'),
  }).addTo(MapModule.map).bindPopup('<b style="color:#ff2255">Fire Unit 1 — PATROL</b>');

  let ambStep = 0, fireStep = 0;
  let ambPatrolTimer = null, firePatrolTimer = null;

  function startPatrol() {
    ambPatrolTimer = setInterval(() => {
      ambStep = (ambStep + 1) % PATROL.ambulance.length;
      _smoothMove(ambMarker, PATROL.ambulance[ambStep]);
    }, 3200);

    firePatrolTimer = setInterval(() => {
      fireStep = (fireStep + 1) % PATROL.fire.length;
      _smoothMove(fireMarker, PATROL.fire[fireStep]);
    }, 4500);
  }

  /**
   * Smooth interpolation between two lat/lng points.
   * Moves the marker in 12 substeps over the interval.
   */
  function _smoothMove(marker, targetLatLng) {
    const start  = marker.getLatLng();
    const end    = L.latLng(targetLatLng);
    const steps  = 12;
    let   i      = 0;
    const timer  = setInterval(() => {
      i++;
      const t = i / steps;
      const easedT = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; // ease-in-out quad
      marker.setLatLng([
        start.lat + (end.lat - start.lat) * easedT,
        start.lng + (end.lng - start.lng) * easedT,
      ]);
      if (i >= steps) clearInterval(timer);
    }, 80);
  }

  function stopPatrol() {
    if (ambPatrolTimer)  { clearInterval(ambPatrolTimer);  ambPatrolTimer  = null; }
    if (firePatrolTimer) { clearInterval(firePatrolTimer); firePatrolTimer = null; }
  }

  // ── SOS ANIMATION ──────────────────────────────────────────────────────────
  let sosMarker     = null;
  let sosRouteLayer = null;
  let sosAnimTimer  = null;
  let sosStep       = 0;
  let sosRoute      = [];

  async function startSOSAnimation(vehicleType, routeCoords) {
    stopSOSAnimation();

    const cfg = VEHICLE_CFG[vehicleType];
    if (!cfg) return;

    sosRoute = routeCoords;
    sosStep  = 0;

    // Remove patrol vehicles during SOS
    if (vehicleType === 'ambulance') { stopPatrol(); MapModule.map.removeLayer(ambMarker); }
    if (vehicleType === 'fire')      { stopPatrol(); MapModule.map.removeLayer(fireMarker); }

    // Draw route
    sosRouteLayer = L.polyline(sosRoute, {
      color: cfg.color, weight: 5, opacity: 0.9, dashArray: '14,9',
    }).addTo(MapModule.map);

    // Place vehicle marker at start
    sosMarker = L.marker(sosRoute[0], {
      icon: makeVehicleIcon(cfg.emoji, cfg.color, true),
    }).addTo(MapModule.map)
      .bindPopup(`<b style="color:${cfg.color}">${cfg.label} — SOS ACTIVE</b>`);

    MapModule.map.fitBounds(sosRouteLayer.getBounds(), { padding: [70, 70] });

    // Smooth step-by-step movement along route
    sosAnimTimer = setInterval(() => {
      sosStep++;
      if (sosStep >= sosRoute.length) {
        clearInterval(sosAnimTimer);
        sosAnimTimer = null;
        if (typeof Emergency !== 'undefined') Emergency.onRouteComplete();
        return;
      }

      // Smooth interpolation to next waypoint
      _smoothMoveDirect(sosMarker, sosRoute[sosStep]);

      // Update telemetry
      const remaining    = sosRoute.length - sosStep;
      const eta          = ((remaining / sosRoute.length) * Routing.calculateETA(sosRoute, cfg.speedKmh)).toFixed(1);
      const dist         = Routing.pathDistanceKm(sosRoute.slice(sosStep)).toFixed(1);
      const speedDisplay = Math.floor(cfg.speedKmh - 10 + Math.random() * 20);
      updateTelemetry(speedDisplay, `${eta} min`, `${dist} km`);
    }, 900);
  }

  // Direct smooth move for SOS (no sub-timer — route has many dense points from OSRM)
  function _smoothMoveDirect(marker, targetLatLng) {
    const start = marker.getLatLng();
    const end   = L.latLng(targetLatLng);
    const steps = 10;
    let i = 0;
    const t = setInterval(() => {
      i++;
      const p = i / steps;
      marker.setLatLng([
        start.lat + (end.lat - start.lat) * p,
        start.lng + (end.lng - start.lng) * p,
      ]);
      if (i >= steps) clearInterval(t);
    }, 60);
  }

  function stopSOSAnimation() {
    if (sosAnimTimer)    { clearInterval(sosAnimTimer);  sosAnimTimer    = null; }
    if (sosRouteLayer)   { MapModule.map.removeLayer(sosRouteLayer);  sosRouteLayer = null; }
    if (sosMarker)       { MapModule.map.removeLayer(sosMarker);      sosMarker     = null; }

    // Restore patrol vehicles
    ambMarker.addTo(MapModule.map);
    fireMarker.addTo(MapModule.map);
    ambStep = 0; fireStep = 0;
    startPatrol();

    updateTelemetry(0, '--', '--');
  }

  // ── POLICE VEHICLE ─────────────────────────────────────────────────────────
  let policeMarker    = null;
  let policeRouteLayer = null;
  let policeTimer     = null;

  async function showPolice(startLat, startLng, endLat, endLng) {
    hidePolice();

    policeMarker = L.marker([startLat, startLng], {
      icon: makeVehicleIcon('🚔', '#4fc3f7', true),
    }).addTo(MapModule.map).bindPopup('<b style="color:#4fc3f7">Police Unit A — DISPATCHED</b>');

    if (endLat && endLng) {
      const coords = await Routing.findPath(startLat, startLng, endLat, endLng);
      policeRouteLayer = L.polyline(coords, {
        color: '#4fc3f7', weight: 4, opacity: 0.75, dashArray: '10,6',
      }).addTo(MapModule.map);

      let step = 0;
      policeTimer = setInterval(() => {
        step++;
        if (step >= coords.length) { clearInterval(policeTimer); policeTimer = null; return; }
        _smoothMoveDirect(policeMarker, coords[step]);
      }, 900);
    }
  }

  function hidePolice() {
    if (policeTimer)      { clearInterval(policeTimer);  policeTimer      = null; }
    if (policeRouteLayer) { MapModule.map.removeLayer(policeRouteLayer); policeRouteLayer = null; }
    if (policeMarker)     { MapModule.map.removeLayer(policeMarker);     policeMarker     = null; }
  }

  // ── TELEMETRY UPDATE ───────────────────────────────────────────────────────
  function updateTelemetry(speed, eta, dist) {
    const sv = document.getElementById('spd-v');
    const sb = document.getElementById('spd-bar');
    const ev = document.getElementById('eta-v');
    const dv = document.getElementById('dist-v');
    if (sv) sv.textContent  = speed;
    if (sb) sb.style.width  = `${Math.min(speed, 140) / 140 * 100}%`;
    if (ev) ev.textContent  = eta;
    if (dv) dv.textContent  = dist;
  }

  // ── NEAREST VEHICLE CARD ───────────────────────────────────────────────────
  function updateNearestCard(type) {
    const data = {
      fire:      { ico:'🚒', name:'Fire Unit 1',    eta:(3.0+Math.random()).toFixed(1), dist:(1.0+Math.random()*0.8).toFixed(1), spd:Math.floor(75+Math.random()*30), prio:'P1' },
      ambulance: { ico:'🚑', name:'Ambulance 1',    eta:(4.0+Math.random()).toFixed(1), dist:(1.5+Math.random()*1.0).toFixed(1), spd:Math.floor(70+Math.random()*35), prio:'P2' },
      police:    { ico:'🚔', name:'Police Unit A',  eta:(2.5+Math.random()).toFixed(1), dist:(0.8+Math.random()*0.7).toFixed(1), spd:Math.floor(60+Math.random()*25), prio:'P3' },
    }[type];
    if (!data) return;
    const _s = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    _s('nv-ico', data.ico); _s('nv-name', data.name);
    _s('nv-eta', data.eta); _s('nv-dist', data.dist);
    _s('nv-speed', data.spd); _s('nv-prio', data.prio);
  }

  let nvTimer = null;
  function startNearestVehicleCountdown() {
    stopNearestVehicleCountdown();
    nvTimer = setInterval(() => {
      const el  = document.getElementById('nv-eta');
      if (!el) return;
      const cur  = parseFloat(el.textContent);
      if (isNaN(cur)) return;
      const next = Math.max(0.3, cur - 0.12 + Math.random() * 0.05);
      el.textContent = next.toFixed(1);
      const spd = document.getElementById('nv-speed');
      if (spd) spd.textContent = Math.floor(65 + Math.random() * 40);
      if (next < 0.5) {
        if (typeof Emergency !== 'undefined') addResponseLog(Emergency.currentVehicle(), 'ARRIVED');
        stopNearestVehicleCountdown();
      }
    }, 2000);
  }

  function stopNearestVehicleCountdown() {
    if (nvTimer) { clearInterval(nvTimer); nvTimer = null; }
  }

  function addResponseLog(vehicleType, status) {
    const id   = `INC#${Math.floor(Math.random() * 9000 + 1000)}`;
    const t    = new Date().toLocaleTimeString('en-PK', { hour:'2-digit', minute:'2-digit', hour12:false });
    const msgs = { fire:'Fire unit responding', ambulance:'Ambulance dispatched', police:'Police unit dispatched' };
    const cls  = { RESPONDING:'rs-responding', ARRIVED:'rs-arrived', 'EN ROUTE':'rs-enroute' };
    const rl   = document.getElementById('resp-log');
    if (!rl) return;
    // Remove empty-log placeholder if present
    if (rl.firstChild && rl.firstChild.classList && rl.firstChild.classList.contains('empty-log')) rl.innerHTML = '';
    const d    = document.createElement('div');
    d.className = 'resp-item';
    d.innerHTML = `
      <div class="ri-head"><span class="ri-id">${id}</span><span class="ri-time">${t}</span></div>
      <div class="ri-msg">${msgs[vehicleType] || 'Emergency response'}</div>
      <span class="ri-status ${cls[status] || 'rs-responding'}">${status}</span>`;
    rl.insertBefore(d, rl.firstChild);
    if (rl.children.length > 6) rl.lastChild.remove();
  }

  // Start patrol immediately
  startPatrol();

  return {
    startSOSAnimation, stopSOSAnimation,
    showPolice, hidePolice,
    updateNearestCard,
    startNearestVehicleCountdown, stopNearestVehicleCountdown,
    addResponseLog, updateTelemetry,
    makeVehicleIcon,
  };
})();
