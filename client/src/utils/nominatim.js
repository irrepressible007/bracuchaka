// Place search with OpenStreetMap Nominatim. Its usage policy allows about one
// request per second, so callers must wait until the user stops typing.
export async function searchPlaces(query, signal) {
  const params = new URLSearchParams({
    q: query,
    format: 'json',
    limit: '5',
    countrycodes: 'bd', // only places in Bangladesh
  });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) throw new Error('Failed to query places');
  const places = await res.json();
  return places.map((p) => ({ label: p.display_name, lat: parseFloat(p.lat), lon: parseFloat(p.lon) }));
}
