// client/src/pages/CreateRidePage.jsx

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import FormField from '../components/FormField';
import api, { errorMessage } from '../utils/api';
import toast from '../utils/toast';

// The current local time in the format a datetime-local input expects.
const localNow = () => {
  const now = new Date();
  return new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function CreateRidePage() {
  const [formData, setFormData] = useState({
    departureLocation: '',
    destination: '',
    departureTime: '',
    availableSeats: '1',
    fuelCostContribution: '0',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const field = (name) => ({
    name,
    value: formData[name],
    onChange: (e) => setFormData((prev) => ({ ...prev, [name]: e.target.value })),
    required: true,
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      // The input holds local time without a zone, so send the exact moment.
      const res = await api.post('/rides/create', { ...formData, departureTime: new Date(formData.departureTime).toISOString() });
      toast(res.data.message);
      navigate('/driver/dashboard');
    } catch (err) {
      setError(errorMessage(err, 'Failed to create ride. Please try again.'));
      setLoading(false);
    }
  };

  return (
    <div className="card shadow-lg max-w-2xl mx-auto">
      <h1 className="text-3xl mb-2">Offer a New Ride</h1>
      <p className="mb-6 text-gray-600">Fill out the details below to post your ride for students.</p>

      <form onSubmit={handleSubmit} className="space-y-6">
        {error && <div className="p-3 bg-red-100 border border-red-400 text-red-700 rounded-md" role="alert">{error}</div>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <FormField label="Departure Location" placeholder="e.g., BRACU" maxLength={200} {...field('departureLocation')} />
          <FormField label="Destination" placeholder="e.g., Mirpur 10" maxLength={200} {...field('destination')} />
          <FormField label="Departure Time" type="datetime-local" min={localNow()} {...field('departureTime')} />
          <FormField label="Available Seats" type="number" min="1" max="6" {...field('availableSeats')} />
          <FormField label="Fuel Cost per Seat (TK)" type="number" min="0" max="5000" {...field('fuelCostContribution')} />
        </div>

        <button type="submit" disabled={loading} className="w-full btn-primary disabled:opacity-60">
          {loading ? 'Creating Ride...' : 'Publish Ride Offer'}
        </button>
      </form>
    </div>
  );
}

export default CreateRidePage;
