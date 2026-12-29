import React, { useEffect, useState, useCallback } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { apiFetch, formatDateTime } from '../api';
import { useAuth } from '../context/AuthContext';
import { EmptyState, LoadingSpinner, StatusBadge } from './UI';

export default function NotificationsPanel({ onCountChange }) {
  const { notify } = useAuth();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/notifications');
      setItems(data.items || []);
      setUnread(data.unread_count || 0);
      if (onCountChange) onCountChange(data.unread_count || 0);
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, onCountChange]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id) => {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: 'PUT' });
      load();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const markAll = async () => {
    try {
      await apiFetch('/notifications/read-all', { method: 'PUT' });
      notify('All notifications marked as read.', 'success');
      load();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">In-App Notifications</h3>
          <p className="card-subtitle">{unread} unread notification(s)</p>
        </div>
        {unread > 0 && (
          <button className="btn btn-outline btn-sm" onClick={markAll}>
            <CheckCheck size={15} /> Mark all read
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : !items.length ? (
        <EmptyState icon={Bell} title="No notifications yet" message="Ride updates, verification alerts, and reminders will appear here." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {items.map((n) => (
            <div
              key={n.notification_id}
              style={{
                padding: '13px 15px',
                borderRadius: 10,
                border: `1px solid ${n.is_read ? '#e2e8f0' : '#9ad8da'}`,
                background: n.is_read ? '#fff' : '#f1fbfb',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <b style={{ color: '#0f2b48' }}>{n.title}</b>
                  {!n.is_read && <StatusBadge status="Open" />}
                  {n.severity === 'danger' && <span className="badge badge-danger">Urgent</span>}
                  {n.severity === 'warning' && <span className="badge badge-warning">Notice</span>}
                </div>
                <p style={{ margin: '0 0 4px', fontSize: 13, color: '#475569' }}>{n.message}</p>
                <small style={{ color: '#7e91a6' }}>{formatDateTime(n.created_at)}</small>
              </div>
              {!n.is_read && (
                <button className="btn btn-outline btn-sm" onClick={() => markRead(n.notification_id)}>
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
