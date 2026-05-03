const MapModule = (() => {
  const map = L.map('map', {
    center: [33.6007, 73.0679],
    zoom: 13,
    zoomControl: false,
    attributionControl: false,
  });

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap',
  }).addTo(map);

  L.control.zoom({ position: 'bottomleft' }).addTo(map);

  const zones = [
    [33.6007, 73.0679, 'Saddar'],
    [33.6137, 73.0652, 'Committee Chowk'],
    [33.5887, 73.0521, 'Faizabad'],
    [33.6250, 73.0800, 'Pir Wadhai'],
    [33.5750, 73.0900, 'Chaklala'],
    [33.6440, 73.0500, 'Rawalpindi Cantt'],
  ];

  zones.forEach(([lat, lng, name]) => {
    L.marker([lat, lng], {
      icon: L.divIcon({
        className: '',
        html: `<div style="
          background:rgba(10,6,18,.82);
          border:1px solid rgba(179,102,255,.3);
          border-radius:5px; padding:2px 7px;
          font-family:'Share Tech Mono',monospace;
          font-size:8.5px; color:rgba(179,102,255,.8);
          white-space:nowrap; pointer-events:none;
        ">${name}</div>`,
        iconSize: [null, null],
        iconAnchor: [40, -4],
      }),
    }).addTo(map);
  });

  [
    [33.6137, 73.0652, 0.85, 350],
    [33.5887, 73.0521, 0.70, 300],
    [33.6007, 73.0679, 0.55, 400],
    [33.6250, 73.0800, 0.45, 280],
  ].forEach(([lat, lng, density, radius]) => {
    const h = Math.round(density * 220);
    const col = `rgba(${h}, ${Math.round((1 - density) * 180)}, 60, 0.28)`;
    L.circle([lat, lng], {
      radius,
      color: col,
      fillColor: col,
      fillOpacity: 0.28,
      weight: 1,
    }).addTo(map);
  });

  let vipLayer = null;
  let altLayer = null;

  const ALT_ROUTES = [
    [[33.6000, 73.0500], [33.6055, 73.0582], [33.6105, 73.0655]],
    [[33.5950, 73.0600], [33.6005, 73.0682], [33.6055, 73.0762]],
    [[33.6000, 73.0395], [33.6082, 73.0498], [33.6142, 73.0605]],
  ];

  function makeVehicleIcon(emoji, color, pulsing = false) {
    const anim = pulsing
      ? `style="animation:vg 1s ease-in-out infinite alternate;"`
      : '';
    return L.divIcon({
      className: '',
      html: `<div ${anim} style="
        width:40px; height:40px; background:rgba(0,0,0,.9);
        border:2px solid ${color}; border-radius:50%;
        display:flex; align-items:center; justify-content:center;
        font-size:19px; box-shadow:0 0 16px ${color}, 0 0 32px ${color}44;
        transition:all .5s;
      ">
        ${emoji}
        <style>
          @keyframes vg {
            from { box-shadow: 0 0 16px ${color}; }
            to   { box-shadow: 0 0 34px ${color}, 0 0 60px ${color}55; }
          }
        </style>
      </div>`,
      iconSize: [40, 40],
      iconAnchor: [20, 20],
    });
  }

  function makeIncidentIcon(emoji, color) {
    return L.divIcon({
      className: '',
      html: `<div style="
        width:32px; height:32px; background:rgba(0,0,0,.92);
        border:2px solid ${color}; border-radius:8px;
        display:flex; align-items:center; justify-content:center;
        font-size:16px; box-shadow:0 0 12px ${color};
      ">${emoji}</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
  }

  function drawVIPRoute(coords) {
    clearVIPRoute();
    vipLayer = L.polyline(coords, {
      color: '#b366ff', weight: 7, opacity: 0.9, dashArray: '8,7',
    }).addTo(map);
    map.fitBounds(vipLayer.getBounds(), { padding: [65, 65] });
  }

  function clearVIPRoute() {
    if (vipLayer) { map.removeLayer(vipLayer); vipLayer = null; }
  }

  function showAlt(index) {
    if (altLayer) { map.removeLayer(altLayer); altLayer = null; }
    const coords = ALT_ROUTES[index];
    if (!coords) return;
    altLayer = L.polyline(coords, {
      color: '#39ff88', weight: 4, opacity: 0.78, dashArray: '10,6',
    }).addTo(map);
    map.fitBounds(altLayer.getBounds(), { padding: [60, 60] });
    App.toast('ok', '🗺', 'ALTERNATE ROUTE', 'Route highlighted — clear of incidents', 4000);
    setTimeout(() => {
      if (altLayer) { map.removeLayer(altLayer); altLayer = null; }
    }, 15000);
  }

  function panTo(lat, lng, zoom = 15) {
    map.setView([lat, lng], zoom, { animate: true });
  }

  return {
    map,
    makeVehicleIcon,
    makeIncidentIcon,
    drawVIPRoute,
    clearVIPRoute,
    showAlt,
    panTo,
    invalidateSize: () => map.invalidateSize(),
    ALT_ROUTES,
  };
})();
