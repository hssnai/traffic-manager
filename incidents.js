/**
 * incidents.js
 * Manual incident reporting with automatic intelligent dispatch.
 *
 * Flow:
 *  User clicks report type → clicks map → marker placed → Dispatch.dispatchToIncident() called
 */
const Incidents = (() => {
  let pendingType = null;

  // Pre-seeded incidents shown on load (no auto-dispatch for these — they are historical)
  const INITIAL = [
    { id: 'pre1', lat: 33.6137, lng: 73.0652, type: 'accident', label: 'Collision — Committee Chowk' },
    { id: 'pre2', lat: 33.5887, lng: 73.0521, type: 'fire',     label: 'Fire — Faizabad' },
  ];

  const allIncidents = [...INITIAL];
  const markers = {};

  // Place pre-seeded incident markers (no dispatch triggered)
  INITIAL.forEach(inc => {
    const color = inc.type === 'fire' ? '#ff2255' : '#ffbb00';
    const emoji = inc.type === 'fire' ? '🔥' : '💥';
    const m = L.marker([inc.lat, inc.lng], {
      icon: MapModule.makeIncidentIcon(emoji, color),
    }).addTo(MapModule.map)
      .bindPopup(`<b style="color:${color}">${inc.label}</b><br><small>Historical — no active dispatch</small>`);
    markers[inc.id] = m;
  });

  // ── BEGIN REPORT (user clicks fire/accident button) ────────────────────────
  function beginReport(type) {
    if (pendingType) cancelPendingReport();
    pendingType = type;

    document.querySelectorAll('.rc, .inc-type-btn').forEach(el => {
      const match = el.dataset.r === type || el.dataset.inc === type;
      el.classList.toggle('pending', match);
    });

    const banner = document.getElementById('map-pending-banner');
    const text   = document.getElementById('map-pending-text');
    const label  = type === 'fire' ? '🔥 FIRE' : '💥 COLLISION';
    text.textContent = `📍 Click the map to place a ${label} report`;
    banner.style.display = 'flex';
    MapModule.map.getContainer().style.cursor = 'crosshair';
    MapModule.map.once('click', _onMapClick);

    App.toast('warn', type === 'fire' ? '🔥' : '💥',
      'CLICK MAP TO PLACE REPORT',
      `Tap anywhere on the map to mark the ${type} location`, 8000);
  }

  function _onMapClick(e) {
    if (!pendingType) return;
    _placeIncident(e.latlng.lat, e.latlng.lng, pendingType);
    _resetPendingState();
  }

  // ── PLACE INCIDENT MARKER + TRIGGER DISPATCH ───────────────────────────────
  function _placeIncident(lat, lng, type) {
    const id     = `usr_${Date.now()}`;
    const isFire = type === 'fire';
    const color  = isFire ? '#ff2255' : '#ffbb00';
    const emoji  = isFire ? '🔥' : '💥';
    const label  = isFire ? 'User-reported Fire' : 'User-reported Collision';
    const time   = new Date().toLocaleTimeString('en-PK',
      { hour: '2-digit', minute: '2-digit', hour12: false });

    // Place marker on map
    const m = L.marker([lat, lng], {
      icon: MapModule.makeIncidentIcon(emoji, color),
    }).addTo(MapModule.map)
      .bindPopup(`<b style="color:${color}">${label}</b><br><small>Reported ${time} — dispatch in progress</small>`)
      .openPopup();

    markers[id] = m;
    allIncidents.push({ id, lat, lng, type, label, time });

    // Update stat counters
    if (isFire) {
      App.G.fire++;
      _setEl('s-fire', App.G.fire);
      const cfBar = document.getElementById('cf-bar');
      const cfVal = document.getElementById('cf-val');
      if (cfBar) cfBar.style.width = `${Math.min(App.G.fire * 18, 100)}%`;
      if (cfVal) cfVal.textContent = App.G.fire;
    } else {
      App.G.acc++;
      _setEl('s-acc', App.G.acc);
    }
    _setEl('bb-i',    App.G.acc + App.G.fire);
    _setEl('now-val', App.G.acc + App.G.fire);

    // Event feed
    App.addEvent({ ico: emoji, t: label, s: time, badge: 'REPORT', bc: 'b-rep' });

    // Admin report log
    _addAdminReport(emoji, label, time);

    // User notifications
    App.addUserNotif(emoji, `${label} logged — nearest unit being dispatched`);
    App.toast(isFire ? 'sos' : 'warn', emoji, 'INCIDENT REPORTED',
      `${label} — dispatching nearest unit now…`, 6000);

    // ── INTELLIGENT DISPATCH ──────────────────────────────────────────────
    // Slight delay so toast appears first
    setTimeout(() => {
      Dispatch.dispatchToIncident(id, lat, lng, type, label);
    }, 600);
  }

  // ── HELPERS ────────────────────────────────────────────────────────────────
  function _setEl(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }

  function cancelPendingReport() {
    MapModule.map.off('click', _onMapClick);
    _resetPendingState();
  }

  function _resetPendingState() {
    pendingType = null;
    document.querySelectorAll('.rc, .inc-type-btn').forEach(el => el.classList.remove('pending'));
    const banner = document.getElementById('map-pending-banner');
    if (banner) banner.style.display = 'none';
    MapModule.map.getContainer().style.cursor = '';
  }

  function _addAdminReport(emoji, label, time) {
    const panel = document.getElementById('admin-reports');
    if (!panel) return;
    const empty = panel.querySelector('.empty-log');
    if (empty) empty.remove();
    const el = document.createElement('div');
    el.className = 'dispatch-item';
    el.innerHTML = `
      <div class="di-ico">${emoji}</div>
      <div class="di-info">
        <div class="di-t">${label}</div>
        <div class="di-s">${time} · User report — dispatch triggered</div>
      </div>`;
    panel.insertBefore(el, panel.firstChild);
    if (panel.children.length > 8) panel.lastChild.remove();
  }

  function focusIncident(id) {
    const inc = allIncidents.find(i => i.id === id);
    if (!inc) return;
    MapModule.panTo(inc.lat, inc.lng, 16);
    if (markers[id]) markers[id].openPopup();
  }

  return { beginReport, cancelPendingReport, focusIncident, allIncidents };
})();
