// client/src/pages/ProfilePage.jsx

import React, { useState, useEffect } from 'react';
import AccountSettings from '../components/AccountSettings';
import api, { errorMessage } from '../utils/api';
import { updateUser } from '../utils/session';

function ProfilePage() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '', // Added Phone
    department: '',
    year: '',
    bio: '',
    profilePhotoUrl: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [photo, setPhoto] = useState(null); // { file, preview }

  useEffect(() => {
    api.get('/profile/me')
      .then(({ data }) => setFormData({
        name: data.name || '',
        email: data.email || '',
        phone: data.phone || '',
        department: data.department || '',
        year: data.year || '',
        bio: data.bio || '',
        profilePhotoUrl: data.profilePhotoUrl || '/2.png',
      }))
      .catch((err) => setError(errorMessage(err, 'Failed to load profile.')));
  }, []);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('The image is too large (4 MB maximum).');
      return;
    }
    if (photo) URL.revokeObjectURL(photo.preview);
    setPhoto({ file, preview: URL.createObjectURL(file) });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    // Empty fields are sent too, so that they can be cleared.
    const body = new FormData();
    ['name', 'phone', 'department', 'year', 'bio'].forEach((key) => body.append(key, formData[key]));
    if (photo) body.append('profilePhoto', photo.file);

    try {
      const { data } = await api.put('/profile/update', body);
      setSuccess(data.message);
      updateUser({ name: data.user.name, phone: data.user.phone });
      setFormData((prev) => ({ ...prev, profilePhotoUrl: data.user.profilePhotoUrl }));
      setPhoto(null);
    } catch (err) {
      setError(errorMessage(err, 'Profile update failed.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto animate-fade-in">
      <div className="text-center mb-8">
        <h1 className="text-3xl font-heading font-bold text-gray-900">
          My Profile
        </h1>
        <p className="text-gray-500">Manage your personal information</p>
      </div>

      <div className="card shadow-lg border-surface-200">
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && <div className="p-4 bg-red-50 border-l-4 border-red-500 text-red-700 rounded-lg">{error}</div>}
          {success && <div className="p-4 bg-green-50 border-l-4 border-green-500 text-green-700 rounded-lg">{success}</div>}

          {/* Profile Photo Section (Interactive) */}
          <div className="flex items-center space-x-6 pb-6 border-b border-gray-100">
            <div className="relative group cursor-pointer">
              <div className="absolute inset-0 bg-brand-600 rounded-full blur opacity-20 group-hover:opacity-40 transition-opacity"></div>
              <img
                src={photo ? photo.preview : formData.profilePhotoUrl || '/2.png'}
                alt="Profile"
                className="w-24 h-24 rounded-full object-cover border-4 border-white shadow-md relative z-10"
                onError={(e) => { e.target.onerror = null; e.target.src = "/2.png"; }}
              />
              <label className="absolute bottom-0 right-0 bg-white rounded-full p-1.5 shadow-md cursor-pointer z-20 hover:scale-110 transition-transform">
                <svg className="w-4 h-4 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" aria-label="Change profile photo" onChange={handlePhotoChange} className="sr-only" />
              </label>
            </div>
            <div>
              <label className="block text-lg font-bold text-gray-800">
                {formData.name || 'User'}
              </label>
              <p className="text-sm text-gray-500">BRACU Student / Faculty</p>
              <p className="text-xs text-brand-500 mt-1 font-medium bg-brand-50 inline-block px-2 py-1 rounded">
                {photo ? <span className='text-green-600'>New photo selected</span> : 'Click icon to change photo'}
              </p>
            </div>
          </div>

          {/* Text Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label htmlFor="name" className="block text-sm font-semibold text-gray-700 mb-1">Full Name</label>
              <input id="name" required minLength={2} maxLength={80} type="text" name="name" value={formData.name} onChange={handleChange} className="input-field" />
            </div>
            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-gray-700 mb-1">Email</label>
              <input id="email" type="email" name="email" value={formData.email} disabled className="input-field bg-gray-100 text-gray-500 cursor-not-allowed" />
            </div>
            {/* New Phone Field */}
            <div>
              <label htmlFor="phone" className="block text-sm font-semibold text-gray-700 mb-1">Phone Number</label>
              <input id="phone" type="tel" name="phone" value={formData.phone} onChange={handleChange} placeholder="01XXXXXXXXX" className="input-field" />
            </div>
            <div>
              <label htmlFor="department" className="block text-sm font-semibold text-gray-700 mb-1">Department</label>
              <input id="department" maxLength={60} type="text" name="department" value={formData.department} onChange={handleChange} placeholder="e.g., CSE" className="input-field" />
            </div>
            <div>
              <label htmlFor="year" className="block text-sm font-semibold text-gray-700 mb-1">Year/Level</label>
              <input id="year" min="1" max="10" type="number" name="year" value={formData.year} onChange={handleChange} placeholder="e.g., 3" className="input-field" />
            </div>
          </div>

          {/* Bio Textarea */}
          <div>
            <label htmlFor="bio" className="block text-sm font-semibold text-gray-700 mb-1">Bio (Optional)</label>
            <textarea
              id="bio"
              name="bio"
              maxLength={250}
              rows="4"
              value={formData.bio}
              onChange={handleChange}
              placeholder="Tell us a little about yourself..."
              className="input-field resize-none"
            ></textarea>
          </div>

          <div className="pt-4 border-t border-gray-100">
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full md:w-auto flex justify-center items-center space-x-2"
            >
              {loading && <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>}
              <span>{loading ? 'Updating...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>

      <AccountSettings />
    </div>
  );
}

export default ProfilePage;