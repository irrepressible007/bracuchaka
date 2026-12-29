// client/src/pages/BecomeDriverPage.jsx

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import FormField from '../components/FormField';
import api, { errorMessage } from '../utils/api';
import { useLive } from '../utils/live';
import { setMode, updateUser } from '../utils/session';

const EMPTY = { bikeName: '', bikeModel: '', modelYear: '', color: '', registrationNumber: '', licenseNumber: '' };

function BecomeDriverPage() {
  const [vehicle, setVehicle] = useState(undefined); // undefined: loading, null: not applied yet
  const [formData, setFormData] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useLive(['account_changed'], async () => {
    try {
      setVehicle((await api.get('/vehicles/mine')).data);
    } catch (err) {
      setError(errorMessage(err, 'Failed to load your application.'));
    }
  }, 15000);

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
      setVehicle((await api.post('/vehicles/register', formData)).data.vehicle);
    } catch (err) {
      setError(errorMessage(err, 'Submission failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const startDriving = () => {
    updateUser({ isRider: true }); // approved by the server, which is what isVerified means
    setMode('DRIVER');
    navigate('/driver/dashboard');
  };

  if (vehicle === undefined && !error) {
    return <div className="p-8 text-center text-gray-500">Loading...</div>;
  }

  if (vehicle) {
    return (
      <div className="card shadow-lg max-w-2xl mx-auto">
        <h1 className="text-3xl mb-4">{vehicle.isVerified ? 'You are approved to drive' : 'Your application is being reviewed'}</h1>
        <p className="text-gray-600 mb-6">
          {vehicle.isVerified
            ? 'You can now accept ride requests and offer rides.'
            : 'An admin will check your details. This page updates by itself when they decide, and you can keep booking rides in the meantime.'}
        </p>
        <dl className="grid grid-cols-2 gap-4 bg-surface-50 rounded-lg p-4 text-sm mb-6">
          <div><dt className="text-gray-500">Bike</dt><dd className="font-semibold">{vehicle.bikeName} {vehicle.bikeModel} ({vehicle.modelYear})</dd></div>
          <div><dt className="text-gray-500">Registration</dt><dd className="font-semibold">{vehicle.registrationNumber}</dd></div>
        </dl>
        {vehicle.isVerified && <button onClick={startDriving} className="btn-primary">Start Driving</button>}
      </div>
    );
  }

  return (
    <div className="card shadow-lg max-w-2xl mx-auto">
      <h1 className="text-3xl mb-2">Become a Driver</h1>
      <p className="mb-6 text-gray-600">Submit your vehicle and license details for approval.</p>

      <form onSubmit={handleSubmit} className="space-y-6">
        {error && <div className="p-3 bg-red-100 border border-red-400 text-red-700 rounded-md" role="alert">{error}</div>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <FormField label="Bike Name" placeholder="e.g., Honda" maxLength={60} {...field('bikeName')} />
          <FormField label="Bike Model" placeholder="e.g., Hornet 160R" maxLength={60} {...field('bikeModel')} />
          <FormField label="Model Year" type="number" placeholder="e.g., 2023" min="1980" max={new Date().getFullYear() + 1} {...field('modelYear')} />
          <FormField label="Color" maxLength={30} {...field('color')} />
          <FormField label="Registration Number" maxLength={40} {...field('registrationNumber')} />
          <FormField label="Driver's License Number" maxLength={40} {...field('licenseNumber')} />
        </div>

        <button type="submit" disabled={loading} className="w-full btn-primary disabled:opacity-60">
          {loading ? 'Submitting...' : 'Submit for Approval'}
        </button>
      </form>
    </div>
  );
}

export default BecomeDriverPage;
