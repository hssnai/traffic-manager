/**
 * emergency.js
 * SOS activation, VIP convoy, vehicle selection, broadcasting
 */
const Emergency = (() => {
  let sosActive = false;
  let vipActive = false;
  let _vehicle  = 'ambulance';

  const VIP_ROUTE = [
    [33.5887, 73.0521], [33.5945, 73.0582], [33.5995, 73.0622],
    [33.6025, 73.0645], [33.6065, 73.0665], [33.6095, 73.0682],
    [33.6137, 73.0652], [33.6185, 73.0632], [33.6225, 73.0612],
  ];

  const SOS_ENDPOINTS = {
    fire:      { startLat:33.5887, startLng:73.0521, endLat:33.6250, endLng:73.0800 },
    ambulance: { startLat:33.6137, startLng:73.0652, endLat:33.5887, endLng:73.0521 },
    police:    { startLat:33.6250, startLng:73.0800, endLat:33.6007, endLng:73.0679 },
  };

  // ── VEHICLE SELECTION ──────────────────────────────────────────────────────
  function selectVehicle(type) {
    _vehicle = type;
    document.querySelectorAll('.vc').forEach(c => c.classList.remove('sel'));
    const card = document.querySelector(`[data-v="${type}"]`);
    if (card) card.classList.add('sel');

    const rules = {
      fire:      '🚒 Fire Truck — SOS triggers GLOBAL broadcast (P1)',
      ambulance: '🚑 Ambulance — SOS triggers GLOBAL broadcast (P2)',
      police:    '🚔 Police — LOCAL only, no global alert (P3)',
    };
    const el = document.getElementById('vis-rule');
    if (el) el.textContent = rules[type];

    Vehicles.updateNearestCard(type);

    const hospBtn = document.getElementById('hosp-btn');
    if (hospBtn) {
      hospBtn.style.opacity = type === 'police' ? '0.35' : '1';
      hospBtn.style.cursor  = type === 'police' ? 'not-allowed' : 'pointer';
      hospBtn.title         = type === 'police' ? 'Not available for police' : 'Notify hospital of incoming patient';
    }

    const icos = { fire:'🚒', ambulance:'🚑', police:'🚔' };
    App.toast('info', icos[type], 'UNIT SELECTED',
      `${type.toUpperCase()} — Priority ${rules[type].match(/\((.+)\)/)?.[1] || ''}`);
  }

  // ── SOS TOGGLE ─────────────────────────────────────────────────────────────
  async function toggleSOS() {
    if (!sosActive) await _activateSOS();
    else _deactivateSOS();
  }

  async function _activateSOS() {
    sosActive = true;

    const btn = document.getElementById('sos-btn');
    if (btn) { btn.classList.add('active'); btn.textContent = '⛔ DEACTIVATE SOS'; }

    document.getElementById('sos-ring').style.display  = 'block';
    document.getElementById('sos-dot').style.display   = 'inline-block';

    const st = document.getElementById('sos-status');
    if (st) { st.textContent = '⚡ BROADCASTING'; st.style.color = 'var(--acc-red)'; }

    const isGlobal = _vehicle !== 'police';
    const ico      = { fire:'🚒', ambulance:'🚑', police:'🚔' }[_vehicle];

    if (isGlobal) {
      App.toast('sos', ico, '🚨 SOS ACTIVATED',
        `${_vehicle.toUpperCase()} en route — ALL units clear the way!`, 0);
      App.addUserNotif(ico, `Emergency vehicle approaching — ${_vehicle} on active SOS route. Give way!`);
    } else {
      App.toast('info', '🚔', 'POLICE DISPATCHED', 'Police responding — local incident', 6000);
      App.addUserNotif('🚔', 'Police unit dispatched — local incident');
    }

    TrafficLights.overrideGreen();

    App.addEvent({
      ico,
      t:     `${_vehicle.toUpperCase()} SOS Active`,
      s:     App.nowTime(),
      badge: 'SOS',
      bc:    'b-sos',
    });

    App.G.units++;
    const su = document.getElementById('s-units');
    const bu = document.getElementById('bb-u');
    if (su) su.textContent = App.G.units;
    if (bu) bu.textContent = App.G.units;

    const ep = SOS_ENDPOINTS[_vehicle];

    if (_vehicle === 'police') {
      await Vehicles.showPolice(ep.startLat, ep.startLng, ep.endLat, ep.endLng);
      Vehicles.startNearestVehicleCountdown();
      return;
    }

    App.toast('info', '🗺', 'FETCHING ROUTE', 'Calculating optimal emergency route via road network…', 4000);
    const routeCoords = await Routing.findPath(ep.startLat, ep.startLng, ep.endLat, ep.endLng);
    await Vehicles.startSOSAnimation(_vehicle, routeCoords);
    Vehicles.startNearestVehicleCountdown();
  }

  function _deactivateSOS() {
    sosActive = false;

    const btn = document.getElementById('sos-btn');
    if (btn) { btn.classList.remove('active'); btn.textContent = '🚨 ACTIVATE SOS'; }

    document.getElementById('sos-ring').style.display = 'none';
    document.getElementById('sos-dot').style.display  = 'none';

    const st = document.getElementById('sos-status');
    if (st) { st.textContent = 'STATUS: STANDBY'; st.style.color = ''; }

    Vehicles.stopSOSAnimation();
    Vehicles.hidePolice();
    Vehicles.stopNearestVehicleCountdown();
    TrafficLights.restoreNormal();

    App.G.units = Math.max(3, App.G.units - 1);
    const su = document.getElementById('s-units');
    const bu = document.getElementById('bb-u');
    if (su) su.textContent = App.G.units;
    if (bu) bu.textContent = App.G.units;

    App.toast('ok', '✅', 'SOS CLEARED', 'Emergency vehicle has reached destination — routes restored', 5000);
  }

  function onRouteComplete() {
    if (!sosActive) return;
    App.toast('ok', '✅', 'DESTINATION REACHED', `${_vehicle.toUpperCase()} has arrived on scene`, 5000);
    Vehicles.addResponseLog(_vehicle, 'ARRIVED');
    _deactivateSOS();
  }

  // ── FIELD OPERATIONS ───────────────────────────────────────────────────────
  async function startRoute() {
    if (!sosActive) {
      App.toast('warn', '⚠️', 'SOS REQUIRED', 'Activate SOS first to enable route tracking', 4000);
      return;
    }
    App.toast('info', '▶', 'ROUTE ACTIVE', 'Vehicle is moving along emergency route — tracking live', 4000);
  }

  function sendBroadcast() {
    const msgs = {
      fire:      '🚒 FIRE TRUCK — ALL LANES CLEAR IMMEDIATELY',
      ambulance: '🚑 AMBULANCE ON EMERGENCY RUN — CLEAR THE WAY',
      police:    '🚔 Police responding to local incident',
    };
    const ico = { fire:'🚒', ambulance:'🚑', police:'🚔' }[_vehicle];
    App.toast('sos', ico, 'BROADCAST SENT', msgs[_vehicle], 7000);
    App.addUserNotif(ico, msgs[_vehicle]);
  }

  function notifyHospital() {
    if (_vehicle === 'police') {
      App.toast('warn', '⚠️', 'NOT APPLICABLE', 'Hospital notification is for medical / fire only', 4000);
      return;
    }
    App.toast('info', '🏥', 'HOSPITAL NOTIFIED',
      `Receiving unit at PIMS prepared — ${_vehicle} ETA transmitted`, 6000);
  }

  // ── VIP MODE ───────────────────────────────────────────────────────────────
  function toggleVIP() {
    vipActive = !vipActive;
    const btn = document.getElementById('vip-btn');
    const ban = document.getElementById('vip-banner');
    const bbv = document.getElementById('bb-v');

    if (vipActive) {
      if (btn) { btn.classList.add('active'); btn.textContent = '⛔ DEACTIVATE VIP MODE'; }
      if (ban) { ban.style.display = 'block'; setTimeout(() => { ban.style.display = 'none'; }, 6000); }
      if (bbv) bbv.textContent = 'ACTIVE';

      MapModule.drawVIPRoute(VIP_ROUTE);
      App.toast('vip', '👑', 'VIP CONVOY ACTIVE',
        'Route blocked — all vehicles must stop. Use alternate routes.', 0);
      App.addUserNotif('👑', 'VIP convoy approaching — stop your vehicle and wait');
      App.addEvent({ ico:'👑', t:'VIP Convoy Active', s:App.nowTime(), badge:'VIP', bc:'b-vip' });
      _logVIPEvent('VIP convoy initiated — Faizabad → Islamabad');
    } else {
      if (btn) { btn.classList.remove('active'); btn.textContent = '👑 ACTIVATE VIP MODE'; }
      if (ban) ban.style.display = 'none';
      if (bbv) bbv.textContent = 'OFF';
      MapModule.clearVIPRoute();
      App.toast('ok', '✅', 'VIP MODE ENDED', 'Normal traffic flow resumed', 4000);
      _logVIPEvent('VIP convoy cleared — traffic restored');
    }
  }

  function _logVIPEvent(desc) {
    const log = document.getElementById('vip-log');
    if (!log) return;
    if (log.firstChild && log.firstChild.classList && log.firstChild.classList.contains('empty-log')) {
      log.innerHTML = '';
    }
    const el = document.createElement('div');
    el.className = 'log-e';
    el.innerHTML = `<div class="log-t">${App.nowTime()}</div><div class="log-d">${desc}</div>`;
    log.insertBefore(el, log.firstChild);
    if (log.children.length > 5) log.lastChild.remove();
  }

  function currentVehicle() { return _vehicle; }

  // Select ambulance by default (after DOM ready)
  setTimeout(() => selectVehicle('ambulance'), 150);

  return {
    selectVehicle, toggleSOS, onRouteComplete,
    startRoute, sendBroadcast, notifyHospital,
    toggleVIP, currentVehicle,
  };
})();
