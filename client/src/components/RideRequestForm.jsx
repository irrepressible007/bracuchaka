import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { searchPlaces } from '../utils/nominatim';
import { getDrivingRoute } from '../utils/osrm';

// A text box that suggests real places. value is { label, lat, lon } once chosen.
const PlaceInput = ({ id, label, placeholder, value, onChange }) => {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (value || query.trim().length < 3) return;
    // Wait for a pause in typing, and drop answers to outdated searches.
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus('Searching...');
      try {
        const places = await searchPlaces(query.trim(), controller.signal);
        setSuggestions(places);
        setStatus(places.length ? '' : 'No places found. Try a nearby landmark or area.');
      } catch {
        if (!controller.signal.aborted) setStatus('Place search is not available right now. Please try again.');
      }
    }, 700);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, value]);

  const type = (text) => {
    setQuery(text);
    setSuggestions([]);
    setStatus('');
    onChange(null);
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">{label}</label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        value={query}
        onChange={(e) => type(e.target.value)}
        className="mt-1 block w-full px-4 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-500"
        placeholder={placeholder}
        required
      />
      {status && <p className="mt-1 text-xs text-gray-500" role="status">{status}</p>}
      {suggestions.length > 0 && !value && (
        <ul className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-md shadow-lg max-h-56 overflow-auto">
          {suggestions.map((place) => (
            <li key={`${place.lat},${place.lon},${place.label}`}>
              <button
                type="button"
                className="w-full text-left px-3 py-2 hover:bg-gray-50 focus:bg-brand-50 focus:outline-none text-sm text-gray-700"
                onClick={() => { setQuery(place.label); setSuggestions([]); onChange(place); }}
              >
                {place.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default function RideRequestForm() {
  const navigate = useNavigate();
  const [start, setStart] = useState(null);
  const [dest, setDest] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!start || !dest) {
      setError('Please select both locations from the suggestions.');
      return;
    }

    setLoading(true);
    try {
      const route = await getDrivingRoute(start, dest);
      navigate('/fare', {
        state: { start, dest, distanceKm: Math.round(route.distanceMeters / 100) / 10, routeGeoJson: route.geometry },
      });
    } catch {
      setError('We could not find a route between these places. Please try other locations.');
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 w-full max-w-md">
      {error && <div className="p-3 bg-red-100 border border-red-400 text-red-700 rounded-md" role="alert">{error}</div>}
      <PlaceInput id="start" label="Start Location" placeholder="Search a starting point" value={start} onChange={setStart} />
      <PlaceInput id="destination" label="Destination" placeholder="Search a destination" value={dest} onChange={setDest} />
      <button type="submit" disabled={loading} className="w-full btn-primary disabled:opacity-60">
        {loading ? 'Finding the route...' : 'See Route & Fare'}
      </button>
    </form>
  );
}
