import React, { useEffect, useState } from 'react';
import FormField from './FormField';
import api, { errorMessage } from '../utils/api';
import { getSession, saveSession, useSession } from '../utils/session';
import toast from '../utils/toast';

const ChangePassword = () => {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', repeat: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const field = (name) => ({
    name,
    type: 'password',
    value: form[name],
    onChange: (e) => setForm((prev) => ({ ...prev, [name]: e.target.value })),
    required: true,
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.newPassword !== form.repeat) {
      setError('The new passwords do not match.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const { currentPassword, newPassword } = form;
      const { data } = await api.post('/auth/change-password', { currentPassword, newPassword });
      saveSession(data, getSession().mode); // the old login token has just stopped working
      setForm({ currentPassword: '', newPassword: '', repeat: '' });
      toast(data.message);
    } catch (err) {
      setError(errorMessage(err, 'Could not change the password.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="card mt-6 space-y-4">
      <h2 className="text-xl">Change password</h2>
      {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg" role="alert">{error}</div>}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <FormField label="Current password" autoComplete="current-password" {...field('currentPassword')} />
        <FormField label="New password" autoComplete="new-password" minLength={8} {...field('newPassword')} />
        <FormField label="Repeat new password" autoComplete="new-password" minLength={8} {...field('repeat')} />
      </div>
      <button type="submit" disabled={loading} className="btn-outline disabled:opacity-60">{loading ? 'Saving...' : 'Change password'}</button>
    </form>
  );
};

const BlockedUsers = () => {
  const [blocked, setBlocked] = useState([]);

  useEffect(() => {
    api.get('/support/blocked').then((res) => setBlocked(res.data)).catch(() => {});
  }, []);

  const unblock = async (person) => {
    try {
      await api.post('/support/unblock', { userIdToUnblock: person._id });
      setBlocked((prev) => prev.filter((p) => p._id !== person._id));
      toast(`${person.name} is no longer blocked.`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  if (blocked.length === 0) return null;
  return (
    <section className="card mt-6">
      <h2 className="text-xl mb-4">People you have blocked</h2>
      <ul className="divide-y divide-gray-100">
        {blocked.map((person) => (
          <li key={person._id} className="py-3 flex justify-between items-center">
            <span className="font-medium">{person.name}</span>
            <button onClick={() => unblock(person)} className="text-sm font-semibold text-brand-600 hover:text-brand-700 px-3 py-1.5 rounded-md hover:bg-brand-50">Unblock</button>
          </li>
        ))}
      </ul>
    </section>
  );
};

const AccountSettings = () => {
  const { user } = useSession();
  return (
    <>
      <ChangePassword />
      {user?.role === 'USER' && <BlockedUsers />}
    </>
  );
};

export default AccountSettings;
