// Straight-line distance in km between two { lat, lon } points (haversine).
function straightLineKm(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// The road distance is measured in the browser, so it cannot be trusted as is.
// A road is never shorter than the straight line, and rarely many times longer.
function isPlausibleRoadKm(roadKm, from, to) {
  const straight = straightLineKm(from, to);
  return roadKm >= straight * 0.95 - 0.1 && roadKm <= straight * 5 + 10;
}

module.exports = { straightLineKm, isPlausibleRoadKm };
