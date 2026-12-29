import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { apiFetch, setToken } from '../api';
import { useAuth } from '../context/AuthContext';

export default function ChangePasswordCard() {
  const { notify } = useAuth();
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (form.new_password !== form.confirm_password) {
      notify('New passwords do not match.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch('/auth/change-password', {
        method: 'POST',
        body: { current_password: form.current_password, new_password: form.new_password },
      });
      if (res.token) setToken(res.token);
      setForm({ current_password: '', new_password: '', confirm_password: '' });
      notify('Password updated successfully.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Change Password</h3>
          <p className="card-subtitle">Passwords are hashed securely with PBKDF2-SHA256.</p>
        </div>
        <Lock size={18} color="#0b868a" />
      </div>
      <form onSubmit={submit} className="form-grid">
        <div className="form-group full">
          <label className="form-label">Current Password</label>
          <input
            type="password"
            className="form-input"
            required
            value={form.current_password}
            onChange={(e) => setForm({ ...form, current_password: e.target.value })}
          />
        </div>
        <div className="form-group">
          <label className="form-label">New Password</label>
          <input
            type="password"
            className="form-input"
            minLength={6}
            required
            value={form.new_password}
            onChange={(e) => setForm({ ...form, new_password: e.target.value })}
          />
        </div>
        <div className="form-group">
          <label className="form-label">Confirm New Password</label>
          <input
            type="password"
            className="form-input"
            minLength={6}
            required
            value={form.confirm_password}
            onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
          />
        </div>
        <div className="form-group full">
          <button className="btn btn-navy" disabled={saving}>
            {saving ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>
    </div>
  );
}
