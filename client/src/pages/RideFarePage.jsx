import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import api, { errorMessage } from '../utils/api';
import toast from '../utils/toast';

// Shown to the passenger. The server works out the real fare with the same rate.
const TK_PER_KM = 25;

export default function RideFarePage() {
  const { state } = useLocation();
  const navigate = useNavigate();

  const { start, dest, distanceKm, routeGeoJson } = state || {};
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!routeGeoJson) return;
    try {
      // Initialize map
      mapInstanceRef.current = L.map(mapRef.current, { zoomControl: true });

      // OSM tiles (free)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(mapInstanceRef.current);

      // Draw route
      const coords = routeGeoJson.coordinates.map(([lon, lat]) => [lat, lon]);
      const routeLine = L.polyline(coords, { color: '#4f46e5', weight: 5 }).addTo(mapInstanceRef.current);

      // Fit map to route
      mapInstanceRef.current.fitBounds(routeLine.getBounds());
    } catch {
      setError('Failed to render map.');
    }

    // Cleanup on unmount
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [routeGeoJson]);

  // Opened directly, without choosing a route first.
  if (!start || !dest) return <Navigate to="/dashboard" replace />;

  const handleRequestRide = async () => {
    setLoading(true);
    setError('');
    try {
      const point = ({ lat, lon }) => ({ lat, lon });
      await api.post('/rides/request', {
        startLocation: start.label.slice(0, 300),
        destination: dest.label.slice(0, 300),
        startCoords: point(start),
        destCoords: point(dest),
        distanceKm,
      });
      toast('Ride request sent! We are looking for a driver.');
      navigate('/dashboard');
    } catch (err) {
      setError(errorMessage(err, 'Failed to send ride request.'));
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center px-4 lg:mt-8">
      <div className="max-w-md w-full bg-white shadow-md rounded-lg p-6">
        <h2 className="text-2xl font-bold text-center text-gray-800 mb-4">Ride Fare</h2>

        {error && (
          <div className="p-3 bg-red-100 border border-red-400 text-red-700 rounded-md mb-4">
            {error}
          </div>
        )}

        <div className="space-y-2 mb-6">
          <div className="text-gray-700">
            <span className="font-medium">From:</span> {start.label}
          </div>
          <div className="text-gray-700">
            <span className="font-medium">To:</span> {dest.label}
          </div>
          <div className="text-gray-700">
            <span className="font-medium">Distance:</span> {distanceKm} km
          </div>
          <div className="text-gray-800 text-xl font-semibold">
            Fare: ৳{Math.round(distanceKm * TK_PER_KM)}
          </div>
          <p className="text-xs text-gray-500">Rate: {TK_PER_KM} tk per km</p>
        </div>

        {/* Map container */}
        <div className="mb-6">
          <div
            ref={mapRef}
            className="w-full"
            style={{ height: 300, borderRadius: 8, border: '1px solid #e5e7eb' }}
          />
        </div>

        <div className="space-y-3">
          <button onClick={handleRequestRide} disabled={loading} className="w-full btn-primary disabled:opacity-60">
            {loading ? 'Sending Request...' : 'Send Ride Request'}
          </button>

          <button
            onClick={() => navigate(-1)}
            className="w-full flex justify-center py-3 px-4 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500"
          >
            Back
          </button>
        </div>
      </div>
    </div>
  );
}