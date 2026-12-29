import React from 'react';
import { X, AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

export function StatusBadge({ status }) {
  const s = String(status || 'Unknown');
  let cls = 'badge-neutral';
  if (['Approved', 'Completed', 'Success', 'Resolved', 'Paid (Demo)', 'Available', 'Active', 'Cleared'].includes(s)) cls = 'badge-success';
  else if (['Pending', 'Under Review', 'Driver Arriving', 'expiring_soon', 'Flagged for Review', 'Under Investigation'].includes(s)) cls = 'badge-warning';
  else if (['Rejected', 'Cancelled', 'Failed', 'Failed (Demo)', 'expired', 'Inactive'].includes(s)) cls = 'badge-danger';
  else if (['Requested', 'Accepted', 'Open', 'Unpaid'].includes(s)) cls = 'badge-info';
  else if (['Ride Started'].includes(s)) cls = 'badge-purple';
  return <span className={`badge ${cls}`}>{s}</span>;
}

export function StatCard({ label, value, icon: Icon, tone = 'teal', footnote }) {
  return (
    <div className="stat-card">
      <div className="stat-card-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <span className={`stat-icon ${tone}`}>
            <Icon size={18} />
          </span>
        )}
      </div>
      <div className="stat-value">{value ?? 0}</div>
      {footnote && <div className="stat-foot">{footnote}</div>}
    </div>
  );
}

export function Alert({ type = 'info', children }) {
  const icons = {
    info: Info,
    success: CheckCircle2,
    warning: AlertTriangle,
    danger: AlertCircle,
    teal: Info,
  };
  const Icon = icons[type] || Info;
  return (
    <div className={`alert alert-${type}`}>
      <Icon size={17} style={{ flexShrink: 0, marginTop: 1 }} />
      <div>{children}</div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, large = false }) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${large ? 'modal-lg' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ fontSize: 17 }}>{title}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, message, action }) {
  return (
    <div className="empty-state">
      {Icon && <Icon size={36} />}
      <h4 style={{ marginBottom: 6, color: '#334155' }}>{title}</h4>
      {message && <p style={{ margin: '0 auto 14px', maxWidth: 420, fontSize: 13 }}>{message}</p>}
      {action}
    </div>
  );
}

export function LoadingSpinner({ label = 'Loading data...' }) {
  return (
    <div style={{ padding: 36, textAlign: 'center', color: '#64748b' }}>
      <div
        style={{
          width: 28,
          height: 28,
          border: '3px solid #dbe4ee',
          borderTopColor: '#0b868a',
          borderRadius: '50%',
          margin: '0 auto 10px',
          animation: 'spin 0.8s linear infinite',
        }}
      />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <div style={{ fontSize: 13 }}>{label}</div>
    </div>
  );
}
