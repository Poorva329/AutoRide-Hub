import React, { useState, useEffect, useCallback } from 'react';
import { Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Inbox, History, CarFront, Wallet, Bell, User,
  LocateFixed, CheckCircle2, XCircle, AlertTriangle, Star,
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from 'recharts';
import { apiFetch, authFileUrl, formatCurrency, formatDateTime } from '../../api';
import { useAuth } from '../../context/AuthContext';
import PortalLayout from '../../components/PortalLayout';
import NotificationsPanel from '../../components/NotificationsPanel';
import ChangePasswordCard from '../../components/ChangePasswordCard';
import { Alert, EmptyState, LoadingSpinner, Modal, StatCard, StatusBadge } from '../../components/UI';

export default function DriverPortal() {
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  const navItems = [
    { key: 'overview', to: '/driver', end: true, label: 'Dashboard', icon: LayoutDashboard },
    { key: 'requests', to: '/driver/requests', label: 'Ride Requests', icon: Inbox },
    { key: 'rides', to: '/driver/rides', label: 'Ride History', icon: History },
    { key: 'vehicles', to: '/driver/vehicles', label: 'My Vehicles', icon: CarFront },
    { key: 'earnings', to: '/driver/earnings', label: 'Earnings', icon: Wallet },
    { key: 'notifications', to: '/driver/notifications', label: 'Notifications', icon: Bell, badge: unread },
    { key: 'profile', to: '/driver/profile', label: 'Profile & Docs', icon: User },
  ];

  const titles = {
    '/driver': 'Driver Command Center',
    '/driver/requests': 'Ride Request Management',
    '/driver/rides': 'Ride History & Status Control',
    '/driver/vehicles': 'Vehicle Registration & Compliance',
    '/driver/earnings': 'Earnings Dashboard',
    '/driver/notifications': 'Driver Notifications',
    '/driver/profile': 'Profile & Licence Documents',
  };

  useEffect(() => {
    apiFetch('/notifications').then((d) => setUnread(d.unread_count || 0)).catch(() => {});
  }, [refreshTick, location.pathname]);

  return (
    <PortalLayout
      portalLabel="Auto Driver Portal"
      themeClass="driver-theme"
      eyebrow="DRIVER OPERATIONS"
      pageTitle={titles[location.pathname] || 'Driver Dashboard'}
      navItems={navItems}
      unreadCount={unread}
      onRefresh={() => setRefreshTick((t) => t + 1)}
    >
      <Routes>
        <Route index element={<DriverOverview key={refreshTick} />} />
        <Route path="requests" element={<RideRequestsView key={refreshTick} />} />
        <Route path="rides" element={<DriverRidesView key={refreshTick} />} />
        <Route path="vehicles" element={<VehiclesView key={refreshTick} />} />
        <Route path="earnings" element={<EarningsView key={refreshTick} />} />
        <Route path="notifications" element={<NotificationsPanel onCountChange={setUnread} />} />
        <Route path="profile" element={<DriverProfileView />} />
      </Routes>
    </PortalLayout>
  );
}

/* ---------------- Overview ---------------- */
function DriverOverview() {
  const { notify, setProfile } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyToggle, setBusyToggle] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/driver/dashboard');
      setData(res);
      setProfile(res.profile);
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, setProfile]);

  useEffect(() => {
    load();
  }, [load]);

  const updateAvailability = async (patch) => {
    setBusyToggle(true);
    try {
      await apiFetch('/driver/availability', { method: 'PUT', body: patch });
      await load();
      notify('Availability updated.', 'success');
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setBusyToggle(false);
    }
  };

  const pushGPS = () => {
    if (!navigator.geolocation) {
      notify('Browser GPS unavailable.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await updateAvailability({
          location_sharing_enabled: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      (err) => notify(`GPS error: ${err.message}`, 'error')
    );
  };

  if (loading) return <LoadingSpinner />;
  if (!data) return <Alert type="danger">Failed to load driver dashboard.</Alert>;

  const { profile, stats, active_ride, vehicles } = data;

  return (
    <>
      {profile.verification_status === 'Pending' && (
        <Alert type="warning">
          <b>Verification Pending:</b> Driver ID <b>{profile.driver_id}</b> is awaiting manual review by Traffic Police. You can register vehicles now, and ride acceptance unlocks once approved. (No external govt. verification claimed.)
        </Alert>
      )}
      {profile.verification_status === 'Rejected' && (
        <Alert type="danger">
          <b>Verification Rejected:</b> {profile.verification_note}. Update your documents under Profile &amp; Docs.
        </Alert>
      )}
      {stats.expiry_alerts > 0 && (
        <Alert type="warning">
          <b>Document Expiry Warning:</b> {stats.expiry_alerts} vehicle(s) have an expired or soon-expiring document requiring review. Check <b>My Vehicles</b>.
        </Alert>
      )}

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              <h2 style={{ fontSize: 22 }}>{profile.name}</h2>
              <StatusBadge status={profile.verification_status} />
            </div>
            <div style={{ fontSize: 13, color: '#64748b' }}>
              Driver ID: <b>{profile.driver_id}</b> · Licence: <b>{profile.license_number}</b>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button
              className={`toggle-btn ${profile.is_online ? 'on' : ''}`}
              disabled={busyToggle}
              onClick={() => updateAvailability({ is_online: !profile.is_online })}
            >
              <span className="toggle-dot" />
              {profile.is_online ? 'Online' : 'Offline'}
            </button>
            <button
              className={`toggle-btn ${profile.availability_status === 'Available' ? 'on' : ''}`}
              disabled={busyToggle || !profile.is_online}
              onClick={() => updateAvailability({ availability_status: profile.availability_status === 'Available' ? 'Busy' : 'Available' })}
            >
              Status: {profile.availability_status}
            </button>
            <button
              className={`toggle-btn ${profile.location_sharing_enabled ? 'on' : ''}`}
              disabled={busyToggle}
              onClick={() => updateAvailability({ location_sharing_enabled: !profile.location_sharing_enabled })}
            >
              GPS Share: {profile.location_sharing_enabled ? 'ON' : 'OFF'}
            </button>
            <button className="btn btn-outline btn-sm" disabled={busyToggle} onClick={pushGPS}>
              <LocateFixed size={14} /> Update GPS
            </button>
          </div>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard label="Pending Requests" value={stats.pending_requests_count} icon={Inbox} tone="amber" />
        <StatCard label="Completed Rides" value={stats.completed_rides} icon={CheckCircle2} tone="green" />
        <StatCard label="Estimated Earnings" value={formatCurrency(stats.estimated_earnings)} icon={Wallet} tone="teal" footnote="Completed ride fares (demo)" />
        <StatCard label="Collected Payments" value={formatCurrency(stats.collected_payments)} icon={Wallet} tone="navy" footnote="Simulated prepaid paid" />
        <StatCard label="Driver Rating" value={`${stats.rating_avg.toFixed(1)} ★`} icon={Star} tone="amber" footnote={`${stats.rating_count} review(s)`} />
        <StatCard label="Registered Vehicles" value={vehicles.length} icon={CarFront} tone="navy" />
      </div>

      {active_ride ? (
        <div className="card" style={{ borderColor: '#0b868a', background: '#f4fbfb' }}>
          <div className="card-header">
            <div>
              <h3 className="card-title">Current Assigned Ride: {active_ride.booking_id}</h3>
              <p className="card-subtitle">{active_ride.pickup} → {active_ride.destination}</p>
            </div>
            <StatusBadge status={active_ride.status} />
          </div>
          <p style={{ margin: '0 0 12px', fontSize: 13.5 }}>
            Passenger: <b>{active_ride.passenger_name}</b> ({active_ride.passenger_phone}) · Est. Fare: <b>{formatCurrency(active_ride.estimated_fare)}</b>
          </p>
          <button className="btn btn-primary btn-sm" onClick={() => navigate('/driver/rides')}>
            Manage Active Ride Status
          </button>
        </div>
      ) : (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Ready for Rides</h3>
            <button className="btn btn-primary btn-sm" onClick={() => navigate('/driver/requests')}>View Pending Requests ({stats.pending_requests_count})</button>
          </div>
          <p style={{ margin: 0, color: '#64748b', fontSize: 13.5 }}>No active ride currently assigned. Stay online and check the Ride Requests tab.</p>
        </div>
      )}
    </>
  );
}

/* ---------------- Ride Requests ---------------- */
function RideRequestsView() {
  const { notify } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRequests(await apiFetch('/driver/requests'));
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const accept = async (bookingId) => {
    setActing(bookingId);
    try {
      await apiFetch(`/bookings/${bookingId}/accept`, { method: 'POST' });
      notify(`Ride ${bookingId} accepted exclusively!`, 'success');
      navigate('/driver/rides');
    } catch (e) {
      notify(e.message, 'error');
      load();
    } finally {
      setActing('');
    }
  };

  const decline = async (bookingId) => {
    setActing(bookingId);
    try {
      await apiFetch(`/bookings/${bookingId}/reject`, { method: 'POST' });
      notify(`Ride ${bookingId} declined.`, 'info');
      load();
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setActing('');
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Incoming Ride Requests ({requests.length})</h3>
          <p className="card-subtitle">Passenger contact numbers remain hidden until you accept the ride. Atomic locking prevents double acceptance.</p>
        </div>
        <button className="btn btn-outline btn-sm" onClick={load}>Refresh</button>
      </div>

      {!requests.length ? (
        <EmptyState icon={Inbox} title="No open ride requests" message="New passenger bookings will appear here in real time when you refresh." />
      ) : (
        <div className="grid-2">
          {requests.map((r) => (
            <div key={r.booking_id} className="card" style={{ borderColor: '#cbd5e1' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <b>{r.booking_id}</b>
                <StatusBadge status={r.status} />
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#0f2b48', marginBottom: 4 }}>
                {r.pickup} → {r.destination}
              </div>
              <div style={{ fontSize: 12.5, color: '#64748b', marginBottom: 10 }}>
                Distance: <b>{r.distance_km} km</b> · Est. Demo Fare: <b>{formatCurrency(r.estimated_fare)}</b><br />
                Passenger: {r.passenger_name} · Contact: <i>{r.passenger_phone}</i><br />
                Requested: {formatDateTime(r.created_at)}
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="btn btn-primary btn-sm" disabled={acting === r.booking_id} onClick={() => accept(r.booking_id)}>
                  <CheckCircle2 size={15} /> {acting === r.booking_id ? 'Processing...' : 'Accept Ride'}
                </button>
                <button className="btn btn-outline btn-sm" disabled={acting === r.booking_id} onClick={() => decline(r.booking_id)}>
                  <XCircle size={15} /> Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Ride History & Status Transitions ---------------- */
function DriverRidesView() {
  const { notify } = useAuth();
  const [rides, setRides] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [completeModal, setCompleteModal] = useState(null);
  const [finalFare, setFinalFare] = useState('');
  const [completeNote, setCompleteNote] = useState('');
  const [cancelModal, setCancelModal] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = filter ? `?status=${encodeURIComponent(filter)}` : '';
      setRides(await apiFetch(`/driver/rides${qs}`));
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, filter]);

  useEffect(() => {
    load();
  }, [load]);

  const changeStatus = async (bookingId, payload) => {
    try {
      const res = await apiFetch(`/bookings/${bookingId}/status`, { method: 'PUT', body: payload });
      if (res.fare_anomaly?.is_flagged) {
        notify('Ride completed. Note: fare difference was flagged for routine manual review.', 'info');
      } else {
        notify(`Ride status updated to ${res.status}.`, 'success');
      }
      setCompleteModal(null);
      setCancelModal(null);
      setCancelReason('');
      setCompleteNote('');
      load();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">My Assigned &amp; Historical Rides</h3>
          <p className="card-subtitle">Manage arrival, ride start, completion fare recording, and cancellations.</p>
        </div>
        <select className="form-select" style={{ width: 180 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Accepted</option>
          <option>Driver Arriving</option>
          <option>Ride Started</option>
          <option>Completed</option>
          <option>Cancelled</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : !rides.length ? (
        <EmptyState icon={History} title="No rides found" message="Accepted rides will appear here." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Booking ID</th><th>Passenger</th><th>Route</th><th>Est. / Final Fare</th><th>Status</th><th>Payment</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {rides.map((r) => (
                <tr key={r.booking_id}>
                  <td><b>{r.booking_id}</b><span className="td-sub">{formatDateTime(r.created_at)}</span></td>
                  <td>{r.passenger_name}<span className="td-sub">{r.passenger_phone}</span></td>
                  <td>{r.pickup} → {r.destination}<span className="td-sub">{r.distance_km} km</span></td>
                  <td>
                    Est: {formatCurrency(r.estimated_fare)}
                    <span className="td-sub">Final: {r.final_fare != null ? formatCurrency(r.final_fare) : '—'}</span>
                  </td>
                  <td><StatusBadge status={r.status} /></td>
                  <td><StatusBadge status={r.payment_status || 'Unpaid'} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {r.status === 'Accepted' && (
                        <button className="btn btn-outline btn-sm" onClick={() => changeStatus(r.booking_id, { status: 'Driver Arriving' })}>Arriving</button>
                      )}
                      {(r.status === 'Accepted' || r.status === 'Driver Arriving') && (
                        <button className="btn btn-primary btn-sm" onClick={() => changeStatus(r.booking_id, { status: 'Ride Started' })}>Start Ride</button>
                      )}
                      {r.status === 'Ride Started' && (
                        <button className="btn btn-success btn-sm" onClick={() => { setCompleteModal(r); setFinalFare(String(r.estimated_fare)); }}>Complete</button>
                      )}
                      {['Accepted', 'Driver Arriving', 'Ride Started'].includes(r.status) && (
                        <button className="btn btn-danger btn-sm" onClick={() => setCancelModal(r)}>Cancel</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(completeModal)}
        onClose={() => setCompleteModal(null)}
        title={`Complete Ride ${completeModal?.booking_id || ''}`}
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setCompleteModal(null)}>Back</button>
            <button
              className="btn btn-success"
              onClick={() => changeStatus(completeModal.booking_id, { status: 'Completed', final_fare: Number(finalFare), note: completeNote })}
            >
              Confirm Completion
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group full">
            <Alert type="info">Estimated demo fare was <b>{formatCurrency(completeModal?.estimated_fare)}</b>. Large differences are flagged automatically for neutral manual review.</Alert>
          </div>
          <div className="form-group full">
            <label className="form-label">Recorded Final Fare (INR)</label>
            <input type="number" step="0.01" min="0" className="form-input" value={finalFare} onChange={(e) => setFinalFare(e.target.value)} />
          </div>
          <div className="form-group full">
            <label className="form-label">Completion Note (Optional)</label>
            <input className="form-input" placeholder="e.g. Route detour due to traffic..." value={completeNote} onChange={(e) => setCompleteNote(e.target.value)} />
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(cancelModal)}
        onClose={() => setCancelModal(null)}
        title={`Cancel Ride ${cancelModal?.booking_id || ''}`}
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setCancelModal(null)}>Back</button>
            <button className="btn btn-danger" onClick={() => changeStatus(cancelModal.booking_id, { status: 'Cancelled', reason: cancelReason })}>
              Confirm Cancel
            </button>
          </>
        }
      >
        <div className="form-group">
          <label className="form-label">Cancellation Reason (required)</label>
          <textarea className="form-textarea" rows={3} required value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Provide reason for cancelling..." />
        </div>
      </Modal>
    </div>
  );
}

/* ---------------- Vehicle Registration ---------------- */
function VehiclesView() {
  const { notify } = useAuth();
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    registration_number: '', model: '', vehicle_type: 'Auto-Rickshaw (CNG)',
    permit_details: '', permit_expiry: '', insurance_expiry: '', fitness_expiry: '', pollution_expiry: '',
  });
  const [docs, setDocs] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setVehicles(await apiFetch('/vehicles'));
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      Object.entries(docs).forEach(([k, file]) => {
        if (file) fd.append(k, file);
      });
      if (editing) {
        await apiFetch(`/vehicles/${editing.vehicle_id}`, { method: 'PUT', body: fd });
        notify('Vehicle record updated!', 'success');
      } else {
        await apiFetch('/vehicles', { method: 'POST', body: fd });
        notify('Vehicle registered and submitted for review!', 'success');
      }
      setEditing(null);
      setForm({ registration_number: '', model: '', vehicle_type: 'Auto-Rickshaw (CNG)', permit_details: '', permit_expiry: '', insurance_expiry: '', fitness_expiry: '', pollution_expiry: '' });
      setDocs({});
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (v) => {
    setEditing(v);
    setForm({
      registration_number: v.registration_number,
      model: v.model || '',
      vehicle_type: v.vehicle_type || 'Auto-Rickshaw (CNG)',
      permit_details: v.permit_details || '',
      permit_expiry: v.permit_expiry || '',
      insurance_expiry: v.insurance_expiry || '',
      fitness_expiry: v.fitness_expiry || '',
      pollution_expiry: v.pollution_expiry || '',
    });
    setDocs({});
  };

  return (
    <div className="grid-booking">
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">{editing ? `Update Vehicle ${editing.registration_number}` : 'Register Auto-Rickshaw'}</h3>
            <p className="card-subtitle">Digital records with automated expiry warning checks.</p>
          </div>
          {editing && <button className="btn btn-outline btn-sm" onClick={() => setEditing(null)}>Cancel Edit</button>}
        </div>
        <form onSubmit={submit} className="form-grid">
          <div className="form-group">
            <label className="form-label">Registration Number *</label>
            <input className="form-input" disabled={Boolean(editing)} placeholder="e.g. KA-01-AR-4821" required value={form.registration_number} onChange={(e) => setForm({ ...form, registration_number: e.target.value.toUpperCase() })} />
          </div>
          <div className="form-group">
            <label className="form-label">Vehicle Model *</label>
            <input className="form-input" placeholder="e.g. Bajaj RE Compact" required value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Vehicle Type</label>
            <select className="form-select" value={form.vehicle_type} onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })}>
              <option>Auto-Rickshaw (CNG)</option>
              <option>Auto-Rickshaw (Electric)</option>
              <option>Auto-Rickshaw (Petrol/LPG)</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Permit Details</label>
            <input className="form-input" placeholder="Permit number / zone" value={form.permit_details} onChange={(e) => setForm({ ...form, permit_details: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Permit Expiry Date *</label>
            <input type="date" className="form-input" required value={form.permit_expiry} onChange={(e) => setForm({ ...form, permit_expiry: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Insurance Expiry Date *</label>
            <input type="date" className="form-input" required value={form.insurance_expiry} onChange={(e) => setForm({ ...form, insurance_expiry: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Fitness Certificate Expiry</label>
            <input type="date" className="form-input" value={form.fitness_expiry} onChange={(e) => setForm({ ...form, fitness_expiry: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Pollution (PUC) Expiry</label>
            <input type="date" className="form-input" value={form.pollution_expiry} onChange={(e) => setForm({ ...form, pollution_expiry: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">RC / Permit Doc (optional)</label>
            <input type="file" accept="image/*,application/pdf" className="form-input" onChange={(e) => setDocs({ ...docs, permit_document: e.target.files?.[0] })} />
          </div>
          <div className="form-group">
            <label className="form-label">Insurance Doc (optional)</label>
            <input type="file" accept="image/*,application/pdf" className="form-input" onChange={(e) => setDocs({ ...docs, insurance_document: e.target.files?.[0] })} />
          </div>
          <div className="form-group full">
            <button className="btn btn-navy btn-block" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save Vehicle Updates' : 'Submit Vehicle Registration'}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header"><h3 className="card-title">My Registered Vehicles ({vehicles.length})</h3></div>
        {loading ? (
          <LoadingSpinner />
        ) : !vehicles.length ? (
          <EmptyState icon={CarFront} title="No vehicles registered" message="Register your auto-rickshaw to become eligible to accept rides." />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {vehicles.map((v) => (
              <div key={v.vehicle_id} style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 15 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <div>
                    <b style={{ fontSize: 15 }}>{v.registration_number}</b>
                    <span className="td-sub">{v.model} · {v.vehicle_type}</span>
                  </div>
                  <StatusBadge status={v.verification_status} />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '10px 0' }}>
                  {(v.expiry_warnings || []).map((w) => (
                    <span
                      key={w.field}
                      className={`badge ${w.status === 'expired' ? 'badge-danger' : w.status === 'expiring_soon' ? 'badge-warning' : w.status === 'valid' ? 'badge-success' : 'badge-neutral'}`}
                      title={w.message}
                    >
                      {w.status === 'expired' || w.status === 'expiring_soon' ? <AlertTriangle size={12} /> : null}
                      {w.label}: {w.expiry_date || 'Not set'}
                    </span>
                  ))}
                </div>
                {v.has_expiry_warning && (
                  <small style={{ color: '#9a6004', display: 'block', marginBottom: 8 }}>{v.document_status_note}</small>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn btn-outline btn-sm" onClick={() => startEdit(v)}>Edit / Update Dates</button>
                  {Object.entries(v.document_urls || {}).map(([k, url]) => (
                    <a key={k} href={authFileUrl(url)} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">View {k.replace('_document', '')}</a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Earnings ---------------- */
function EarningsView() {
  const { notify } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/driver/earnings')
      .then(setData)
      .catch((e) => notify(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  if (loading) return <LoadingSpinner />;
  if (!data) return <Alert type="danger">Could not load earnings data.</Alert>;

  const { summary, daily_breakdown, monthly_breakdown, ledger } = data;

  return (
    <>
      <Alert type="info">{summary.note}</Alert>
      <div className="stats-grid">
        <StatCard label="Completed Rides" value={summary.total_completed_rides} icon={CheckCircle2} tone="green" />
        <StatCard label="Total Estimated Earnings" value={formatCurrency(summary.total_estimated_earnings)} icon={Wallet} tone="teal" footnote="From completed ride records" />
        <StatCard label="Total Collected (Demo)" value={formatCurrency(summary.total_collected_payments)} icon={Wallet} tone="navy" footnote="Simulated prepaid paid" />
        <StatCard label="Today (Estimated)" value={formatCurrency(summary.daily_estimated_earnings)} icon={Wallet} tone="amber" footnote={`Collected: ${formatCurrency(summary.daily_collected_payments)}`} />
        <StatCard label="This Month (Estimated)" value={formatCurrency(summary.monthly_estimated_earnings)} icon={Wallet} tone="teal" footnote={`Collected: ${formatCurrency(summary.monthly_collected_payments)}`} />
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header"><h3 className="card-title">Daily Earnings vs Collected</h3></div>
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={daily_breakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Legend />
                <Bar dataKey="estimated" name="Estimated (INR)" fill="#0b868a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="collected" name="Collected Demo (INR)" fill="#0f2b48" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <div className="card-header"><h3 className="card-title">Monthly Overview</h3></div>
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={monthly_breakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Legend />
                <Bar dataKey="estimated" name="Estimated (INR)" fill="#14a3a8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="collected" name="Collected Demo (INR)" fill="#163a5f" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header"><h3 className="card-title">Completed Ride Earnings Ledger</h3></div>
        {!ledger.length ? (
          <EmptyState icon={Wallet} title="No completed rides yet" message="Earnings appear automatically once rides are marked Completed." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Booking</th><th>Date</th><th>Route</th><th>Est. Fare</th><th>Final Fare</th><th>Collected (Demo)</th><th>Payment</th></tr></thead>
              <tbody>
                {ledger.map((row) => (
                  <tr key={row.booking_id}>
                    <td><b>{row.booking_id}</b></td>
                    <td>{formatDateTime(row.date)}</td>
                    <td>{row.route}</td>
                    <td>{formatCurrency(row.estimated_fare)}</td>
                    <td><b>{formatCurrency(row.final_fare)}</b></td>
                    <td>{formatCurrency(row.collected_payment)}</td>
                    <td><StatusBadge status={row.payment_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

/* ---------------- Profile & Docs ---------------- */
function DriverProfileView() {
  const { profile, setProfile, setUser, notify } = useAuth();
  const [form, setForm] = useState({ name: '', phone: '', address: '' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await apiFetch('/driver/profile');
      setProfile(d);
      setForm({ name: d.name || '', phone: d.phone || '', address: d.address || '' });
    } catch {}
  }, [setProfile]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const d = await apiFetch('/driver/profile', { method: 'PUT', body: form });
      setProfile(d);
      setUser((u) => ({ ...u, name: d.name, phone: d.phone }));
      notify('Driver profile updated!', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const uploadDoc = async (field, file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append(field, file);
    try {
      const d = await apiFetch('/driver/documents', { method: 'POST', body: fd });
      setProfile(d);
      notify('Document uploaded successfully!', 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Driver Profile</h3>
            <p className="card-subtitle">ID: {profile?.driver_id} · Licence: {profile?.license_number}</p>
          </div>
          <StatusBadge status={profile?.verification_status} />
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
          <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
            Upload Photo
            <input type="file" hidden accept="image/*" onChange={(e) => uploadDoc('photo', e.target.files?.[0])} />
          </label>
          <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
            Upload Licence Doc
            <input type="file" hidden accept="image/*,application/pdf" onChange={(e) => uploadDoc('license_document', e.target.files?.[0])} />
          </label>
          {profile?.license_doc_url && (
            <a href={authFileUrl(profile.license_doc_url)} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">View Current Licence</a>
          )}
        </div>
        <form onSubmit={save} className="form-grid">
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Mobile Number</label>
            <input className="form-input" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="form-group full">
            <label className="form-label">Residential Address</label>
            <input className="form-input" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="form-group full">
            <button className="btn btn-navy" disabled={saving}>{saving ? 'Saving...' : 'Save Profile'}</button>
          </div>
        </form>
      </div>
      <ChangePasswordCard />
    </div>
  );
}
