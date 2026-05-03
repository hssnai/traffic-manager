/**
 * dispatch.js — Intelligent Emergency Dispatch Engine
 *
 * When an incident is reported:
 *   1. Find the nearest available emergency unit for that incident type
 *   2. Fetch a real road route (OSRM) from the unit's current position to the incident
 *   3. Animate the unit smoothly along that route
 *   4. Update the admin dispatch panel with live progress
 *   5. Restore the unit to patrol when it arrives
 *
 * Depends on: Routing, MapModule, Vehicles, App
 */
const Dispatch = (() => {

  // ── UNIT REGISTRY ──────────────────────────────────────────────────────────
  // Ground truth positions for each available unit (updated as they move)
  const UNITS = {
    ambulance: {
      id: 'ambulance',
      label: 'Ambulance 1',
      emoji: '🚑',
      color: '#ffbb00',
      priority: 'P2',
      speedKmh: 85,
      pos: [33.6137, 73.0652],   // Committee Chowk — matches patrol start
      available: true,
    },
    fire: {
      id: 'fire',
      label: 'Fire Unit 1',
      emoji: '🚒',
      color: '#ff2255',
      priority: 'P1',
      speedKmh: 90,
      pos: [33.5887, 73.0521],   // Faizabad — matches patrol start
      available: true,
    },
    police: {
      id: 'police',
      label: 'Police Unit A',
      emoji: '🚔',
      color: '#4fc3f7',
      priority: 'P3',
      speedKmh: 100,
      pos: [33.6007, 73.0679],   // Saddar
      available: true,
    },
  };

  // Incident type → preferred unit type
  const PREFERRED = {
    fire:     ['fire', 'ambulance', 'police'],
    accident: ['ambulance', 'police', 'fire'],
  };

  // Active dispatch records keyed by dispatch id
  const activeDispatches = {};

  // ── HAVERSINE DISTANCE (km) ────────────────────────────────────────────────
  function _distKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2
            + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
            * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // ── FIND NEAREST AVAILABLE UNIT ────────────────────────────────────────────
  function _findBestUnit(incidentType) {
    const order = PREFERRED[incidentType] || ['ambulance', 'police', 'fire'];
    let best = null;
    let bestDist = Infinity;

    // First pass: look for preferred types
    for (const typeId of order) {
      const unit = UNITS[typeId];
      if (!unit || !unit.available) continue;
      const dist = _distKm(unit.pos[0], unit.pos[1], 0, 0); // placeholder — compared relatively
      if (dist < bestDist) { bestDist = dist; best = unit; }
    }

    // Fallback: any available unit
    if (!best) {
      for (const unit of Object.values(UNITS)) {
        if (unit.available) { best = unit; break; }
      }
    }

    return best;
  }

  // ── MAIN: DISPATCH UNIT TO INCIDENT ───────────────────────────────────────
  async function dispatchToIncident(incidentId, incLat, incLng, incidentType, incidentLabel) {
    // Pick best unit (closest available by preference)
    const candidates = (PREFERRED[incidentType] || ['ambulance', 'police', 'fire'])
      .map(id => UNITS[id])
      .filter(u => u && u.available);

    // Sort by actual distance to this incident
    candidates.sort((a, b) =>
      _distKm(a.pos[0], a.pos[1], incLat, incLng) -
      _distKm(b.pos[0], b.pos[1], incLat, incLng)
    );

    const unit = candidates[0];
    if (!unit) {
      App.toast('warn', '⚠️', 'NO UNIT AVAILABLE',
        'All emergency units are currently dispatched', 5000);
      return;
    }

    unit.available = false;

    const dispId = `disp_${Date.now()}`;
    const distKm = _distKm(unit.pos[0], unit.pos[1], incLat, incLng).toFixed(1);
    const eta    = Routing.calculateETA(
      [[unit.pos[0], unit.pos[1]], [incLat, incLng]], unit.speedKmh
    );

    // Notify
    App.toast('sos', unit.emoji, `${unit.label} DISPATCHED`,
      `Responding to ${incidentLabel} — ETA ~${eta} min · ${distKm} km`, 0);
    App.addUserNotif(unit.emoji,
      `${unit.label} en route to ${incidentLabel} (${distKm} km away)`);
    App.addEvent({
      ico: unit.emoji,
      t: `${unit.label} → ${incidentLabel}`,
      s: App.nowTime(),
      badge: 'DISPATCH',
      bc: 'b-sos',
    });

    // Add to admin dispatch panel
    const record = _addDispatchEntry(dispId, unit, incidentLabel, distKm, eta);
    activeDispatches[dispId] = record;

    // Fetch real road route
    App.toast('info', '🗺', 'ROUTING', `Calculating road path for ${unit.label}…`, 3000);
    const routeCoords = await Routing.findPath(
      unit.pos[0], unit.pos[1], incLat, incLng
    );

    // Animate on map
    _animateDispatch(dispId, unit, routeCoords, incLat, incLng, incidentLabel, record);
  }

  // ── ANIMATE UNIT ALONG ROUTE ───────────────────────────────────────────────
  function _animateDispatch(dispId, unit, routeCoords, incLat, incLng, incidentLabel, record) {
    // Draw route line
    const routeLayer = L.polyline(routeCoords, {
      color: unit.color, weight: 4, opacity: 0.85, dashArray: '12,8',
    }).addTo(MapModule.map);

    // Place pulsing unit marker at start
    const marker = L.marker(routeCoords[0], {
      icon: _dispatchIcon(unit.emoji, unit.color),
    }).addTo(MapModule.map)
      .bindPopup(`<b style="color:${unit.color}">${unit.label} — RESPONDING</b><br>
                  <small>En route to ${incidentLabel}</small>`);

    MapModule.map.fitBounds(routeLayer.getBounds(), { padding: [60, 60] });

    let step = 0;
    const totalSteps = routeCoords.length;

    const timer = setInterval(() => {
      step++;
      if (step >= totalSteps) {
        clearInterval(timer);
        _onArrival(dispId, unit, marker, routeLayer, incLat, incLng, incidentLabel, record);
        return;
      }

      // Smooth sub-step interpolation (from old app pattern)
      _smoothStep(marker, routeCoords[step]);

      // Update unit's tracked position
      unit.pos = routeCoords[step];

      // Update progress bar
      const progress = Math.round((step / totalSteps) * 100);
      const fill = record.fill;
      if (fill) fill.style.width = `${progress}%`;

      // Update ETA in panel
      const remaining = totalSteps - step;
      const etaLeft = ((remaining / totalSteps) *
        Routing.calculateETA(routeCoords, unit.speedKmh)).toFixed(1);
      const distLeft = Routing.pathDistanceKm(routeCoords.slice(step)).toFixed(1);
      if (record.infoEl) {
        record.infoEl.textContent =
          `ETA: ${etaLeft} min · ${distLeft} km remaining`;
      }

      // Update main telemetry if this unit matches SOS vehicle
      if (typeof Emergency !== 'undefined' &&
          Emergency.currentVehicle() === unit.id) {
        const spd = Math.floor(unit.speedKmh - 10 + Math.random() * 20);
        Vehicles.updateTelemetry(spd, `${etaLeft} min`, `${distLeft} km`);
      }
    }, 800);

    record.timer  = timer;
    record.marker = marker;
    record.layer  = routeLayer;
  }

  // Sub-step smooth move (10 interpolation frames)
  function _smoothStep(marker, target) {
    const start = marker.getLatLng();
    const end   = L.latLng(target);
    let i = 0;
    const t = setInterval(() => {
      i++;
      const p = i / 10;
      const e = p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p; // ease-in-out
      marker.setLatLng([
        start.lat + (end.lat - start.lat) * e,
        start.lng + (end.lng - start.lng) * e,
      ]);
      if (i >= 10) clearInterval(t);
    }, 50);
  }

  // ── ON ARRIVAL ─────────────────────────────────────────────────────────────
  function _onArrival(dispId, unit, marker, routeLayer, incLat, incLng, incidentLabel, record) {
    // Final position
    unit.pos = [incLat, incLng];

    // Update popup
    marker.setPopupContent(
      `<b style="color:${unit.color}">${unit.label} — ARRIVED</b><br>
       <small>On scene: ${incidentLabel}</small>`
    ).openPopup();

    // Update dispatch panel
    if (record.badgeEl) {
      record.badgeEl.className = 'de-badge deb-arrived';
      record.badgeEl.textContent = 'ARRIVED';
    }
    if (record.infoEl) {
      record.infoEl.textContent = `On scene · ${App.nowTime()}`;
    }
    if (record.fill) record.fill.style.width = '100%';

    App.toast('ok', '✅', `${unit.label} ARRIVED`,
      `On scene at ${incidentLabel}`, 6000);
    App.addUserNotif('✅', `${unit.label} has arrived at ${incidentLabel}`);
    Vehicles.addResponseLog(unit.id, 'ARRIVED');

    // Update unit status card in admin panel
    _updateUnitCard(unit.id, 'ARRIVED');

    // After 8s, mark unit available again and clean up
    setTimeout(() => {
      MapModule.map.removeLayer(marker);
      MapModule.map.removeLayer(routeLayer);
      unit.available = true;
      delete activeDispatches[dispId];
      _updateUnitCard(unit.id, 'PATROL');
      App.toast('info', unit.emoji, `${unit.label} CLEAR`,
        'Unit back on patrol', 4000);
    }, 8000);
  }

  // ── DISPATCH PANEL UI ──────────────────────────────────────────────────────
  function _addDispatchEntry(dispId, unit, label, distKm, eta) {
    const panel = document.getElementById('dispatch-queue');
    if (!panel) return {};

    // Remove empty placeholder
    const empty = panel.querySelector('.empty-log');
    if (empty) empty.remove();

    const el = document.createElement('div');
    el.className = 'dispatch-entry';
    el.id = `de-${dispId}`;
    el.innerHTML = `
      <div class="de-head">
        <div class="de-unit">
          <span class="de-ico">${unit.emoji}</span>
          <span>${unit.label}</span>
        </div>
        <span class="de-badge deb-responding" id="deb-${dispId}">RESPONDING</span>
      </div>
      <div class="de-info" id="dei-${dispId}">
        → ${label}<br>
        Dist: ${distKm} km · ETA ~${eta} min
      </div>
      <div class="de-route">
        <div class="de-route-fill" id="def-${dispId}" style="width:0%"></div>
      </div>`;
    panel.insertBefore(el, panel.firstChild);

    // Keep at most 5 entries
    while (panel.children.length > 5) panel.lastChild.remove();

    return {
      el,
      badgeEl: document.getElementById(`deb-${dispId}`),
      infoEl:  document.getElementById(`dei-${dispId}`),
      fill:    document.getElementById(`def-${dispId}`),
    };
  }

  // ── UNIT STATUS CARD UPDATE (admin sidebar) ────────────────────────────────
  function _updateUnitCard(unitId, status) {
    const cardMap = { ambulance: 1, fire: 0, police: 2 };
    const idx = cardMap[unitId];
    const cards = document.querySelectorAll('#unit-status-list .unit-card');
    if (!cards[idx]) return;
    const badge = cards[idx].querySelector('.uc-badge');
    const st    = cards[idx].querySelector('.uc-st');
    if (!badge) return;

    if (status === 'PATROL') {
      badge.className = 'uc-badge ucb-patrol';
      badge.textContent = 'PATROL';
      if (st) st.textContent = 'On patrol route';
    } else if (status === 'ARRIVED') {
      badge.className = 'uc-badge ucb-standby';
      badge.textContent = 'ON SCENE';
      if (st) st.textContent = 'At incident location';
    } else {
      badge.className = 'uc-badge ucb-active';
      badge.textContent = 'RESPONDING';
      if (st) st.textContent = 'En route to incident';
    }
  }

  // ── DISPATCH ICON ──────────────────────────────────────────────────────────
  function _dispatchIcon(emoji, color) {
    return L.divIcon({
      className: '',
      html: `<div style="
        width:42px;height:42px;background:rgba(0,0,0,.92);
        border:2px solid ${color};border-radius:50%;
        display:flex;align-items:center;justify-content:center;
        font-size:20px;
        box-shadow:0 0 18px ${color},0 0 36px ${color}55;
        animation:dispPulse 1s ease-in-out infinite alternate;
      ">${emoji}<style>
        @keyframes dispPulse{
          from{box-shadow:0 0 18px ${color};}
          to{box-shadow:0 0 36px ${color},0 0 70px ${color}66;}
        }
      </style></div>`,
      iconSize:   [42, 42],
      iconAnchor: [21, 21],
    });
  }

  // ── PUBLIC API ─────────────────────────────────────────────────────────────
  return {
    dispatchToIncident,

    /** Update a unit's known position (called from patrol timer if needed) */
    updateUnitPosition(unitId, lat, lng) {
      if (UNITS[unitId]) UNITS[unitId].pos = [lat, lng];
    },

    /** Check if a unit is available */
    isAvailable(unitId) {
      return UNITS[unitId] ? UNITS[unitId].available : false;
    },

    /** Get all unit states (for admin panel) */
    getUnits() { return UNITS; },
  };
})();
