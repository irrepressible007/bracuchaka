import React, { useState } from 'react';
import api, { errorMessage } from '../utils/api';
import { useLive } from '../utils/live';
import toast from '../utils/toast';

const BADGE = {
  SCHEDULED: 'bg-blue-100 text-blue-800',
  COMPLETED: 'bg-green-100 text-green-800',
  CANCELLED: 'bg-gray-200 text-gray-700',
};

// The shared rides this driver has offered, and who booked a seat.
const OfferedRides = () => {
  const [rides, setRides] = useState([]);
  const [error, setError] = useState('');

  const refresh = async () => {
    try {
      setRides((await api.get('/rides/mine')).data);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Failed to load your offered rides.'));
    }
  };
  useLive(['offers_changed'], refresh, 20000);

  const close = async (ride, action, question) => {
    if (!window.confirm(question)) return;
    try {
      toast((await api.put(`/rides/${ride._id}/${action}`)).data.message);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
    refresh();
  };

  return (
    <section className="mt-12">
      <h2 className="text-2xl mb-6 border-l-4 border-blue-500 pl-4">My Offered Rides</h2>
      {error && <p className="text-red-700 mb-4" role="alert">{error}</p>}
      {!error && rides.length === 0 && <p className="text-gray-500">You have not offered any rides yet.</p>}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {rides.map((ride) => {
          const departed = new Date(ride.departureTime) <= new Date();
          return (
            <article key={ride._id} className="card">
              <div className="flex justify-between items-start gap-4 mb-3">
                <h3 className="text-lg">{ride.departureLocation} to {ride.destination}</h3>
                <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold ${BADGE[ride.status] || BADGE.CANCELLED}`}>{ride.status}</span>
              </div>
              <p className="text-sm text-gray-600">
                {new Date(ride.departureTime).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}, ৳{ride.fuelCostContribution} per seat, {ride.availableSeats} {ride.availableSeats === 1 ? 'seat' : 'seats'} left
              </p>
              <ul className="mt-3 text-sm space-y-1">
                {ride.passengers.map((p) => (
                  <li key={p._id} className="font-medium">
                    {p.name} {p.phone && <a href={`tel:${p.phone}`} className="text-blue-700 underline ml-1">{p.phone}</a>}
                  </li>
                ))}
                {ride.passengers.length === 0 && <li className="text-gray-500">No passengers yet</li>}
              </ul>
              {ride.status === 'SCHEDULED' && (
                <div className="mt-4 flex gap-3">
                  {departed && (
                    <button onClick={() => close(ride, 'complete', 'Mark this ride as completed?')} className="px-4 py-2 text-sm font-semibold text-white bg-green-700 hover:bg-green-800 rounded-lg">Mark Completed</button>
                  )}
                  <button onClick={() => close(ride, 'cancel', 'Cancel this ride for everyone who booked it?')} className="px-4 py-2 text-sm font-semibold text-red-700 border border-red-200 hover:bg-red-50 rounded-lg">Cancel Ride</button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};

export default OfferedRides;
