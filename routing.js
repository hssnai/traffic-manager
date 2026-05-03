const Routing = (() => {
  const OSRM = 'https://router.project-osrm.org/route/v1/driving';

  async function findPath(startLat, startLng, endLat, endLng) {
    try {
      const url = `${OSRM}/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
      const data = await res.json();
      if (data.code !== 'Ok' || !data.routes || !data.routes.length) {
        throw new Error('No route returned');
      }
      return data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    } catch (err) {
      console.warn('[Routing] OSRM failed, using straight line:', err.message);
      const steps = 8;
      const result = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        result.push([
          startLat + (endLat - startLat) * t,
          startLng + (endLng - startLng) * t,
        ]);
      }
      return result;
    }
  }

  function calculateETA(path, speedKmh = 60) {
    if (!path || path.length < 2) return 0;
    const R = 6371;
    let totalKm = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const [lat1, lon1] = path[i];
      const [lat2, lon2] = path[i + 1];
      const dLat = (lat2 - lat1) * Math.PI / 180;
      const dLon = (lon2 - lon1) * Math.PI / 180;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2;
      totalKm += R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
    return Math.max(1, Math.round((totalKm / speedKmh) * 60));
  }

  function pathDistanceKm(path) {
    if (!path || path.length < 2) return 0;
    const R = 6371;
    let d = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const [lat1, lon1] = path[i];
      const [lat2, lon2] = path[i + 1];
      const dLat = (lat2 - lat1) * Math.PI / 180;
      const dLon = (lon2 - lon1) * Math.PI / 180;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2;
      d += R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
    return Math.round(d * 10) / 10;
  }

  return { findPath, calculateETA, pathDistanceKm };
})();
