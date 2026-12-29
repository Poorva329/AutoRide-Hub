import React, { useState, useEffect, useCallback } from 'react';
import { Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, MapPin, Navigation, CreditCard, AlertCircle,
  Star, Bell, User, LocateFixed, CheckCircle2, Printer, CarFront,
} from 'lucide-react';
import { apiFetch, authFileUrl, formatCurrency, formatDateTime } from '../../api';
import { useAuth } from '../../context/AuthContext';
import PortalLayout from '../../components/PortalLayout';
import MapWidget from '../../components/MapWidget';
import NotificationsPanel from '../../components/NotificationsPanel';
import ChangePasswordCard from '../../components/ChangePasswordCard';
import { Alert, EmptyState, LoadingSpinner, Modal, StatCard, StatusBadge } from '../../components/UI';

const RIDE_STEPS = ['Requested', 'Accepted', 'Driver Arriving', 'Ride Started', 'Completed'];

export default function PassengerPortal() {
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  const navItems = [
    { key: 'overview', to: '/passenger', end: true, label: 'Dashboard', icon: LayoutDashboard },
    { key: 'book', to: '/passenger/book', label: 'Book an Auto', icon: MapPin },
    { key: 'rides', to: '/passenger/rides', label: 'Track & History', icon: Navigation },
    { key: 'payments', to: '/passenger/payments', label: 'Prepaid Payments', icon: CreditCard },
    { key: 'complaints', to: '/passenger/complaints', label: 'Complaints', icon: AlertCircle },
    { key: 'feedback', to: '/passenger/feedback', label: 'Ratings & Feedback', icon: Star },
    { key: 'notifications', to: '/passenger/notifications', label: 'Notifications', icon: Bell, badge: unread },
    { key: 'profile', to: '/passenger/profile', label: 'Profile & Security', icon: User },
  ];

  const titles = {
    '/passenger': 'Passenger Dashboard',
    '/passenger/book': 'Book an Auto-Rickshaw',
    '/passenger/rides': 'Ride Tracking & History',
    '/passenger/payments': 'Prepaid Demo Payments',
    '/passenger/complaints': 'Complaint & Grievance Portal',
    '/passenger/feedback': 'Ratings & Feedback',
    '/passenger/notifications': 'Notifications',
    '/passenger/profile': 'Profile & Security',
  };

  useEffect(() => {
    apiFetch('/notifications').then((d) => setUnread(d.unread_count || 0)).catch(() => {});
  }, [refreshTick, location.pathname]);

  return (
    <PortalLayout
      portalLabel="Passenger Portal"
      eyebrow="PASSENGER WORKSPACE"
      pageTitle={titles[location.pathname] || 'Passenger Dashboard'}
      navItems={navItems}
      unreadCount={unread}
      onRefresh={() => setRefreshTick((t) => t + 1)}
    >
      <Routes>
        <Route index element={<PassengerOverview key={refreshTick} />} />
        <Route path="book" element={<BookAutoView key={refreshTick} />} />
        <Route path="rides" element={<TrackRidesView key={refreshTick} />} />
        <Route path="payments" element={<PaymentsView key={refreshTick} />} />
        <Route path="complaints" element={<ComplaintsView key={refreshTick} />} />
        <Route path="feedback" element={<FeedbackView key={refreshTick} />} />
        <Route path="notifications" element={<NotificationsPanel onCountChange={setUnread} />} />
        <Route path="profile" element={<PassengerProfileView />} />
      </Routes>
    </PortalLayout>
  );
}

/* ---------------- Overview ---------------- */
function PassengerOverview() {
  const navigate = useNavigate();
  const { notify } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/passenger/dashboard')
      .then(setData)
      .catch((e) => notify(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  if (loading) return <LoadingSpinner />;
  if (!data) return <Alert type="danger">Could not load dashboard data. Verify MongoDB connectivity.</Alert>;

  const { stats, active_booking, recent_bookings, fare_settings, profile } = data;

  return (
    <>
      <div
        className="card"
        style={{
          background: 'linear-gradient(120deg, #0f2b48 0%, #0b868a 100%)',
          color: '#fff',
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 16,
          padding: 26,
        }}
      >
        <div>
          <span className="badge badge-teal" style={{ marginBottom: 8 }}>ID: {profile?.passenger_id}</span>
          <h2 style={{ color: '#fff', fontSize: 24, marginBottom: 6 }}>Hello, {profile?.name}</h2>
          <p style={{ margin: 0, color: '#d0e8ee', fontSize: 13.5 }}>
            {stats.available_drivers_now} verified driver(s) currently online &amp; available · Demo fare: ₹{fare_settings?.base_fare} base + ₹{fare_settings?.per_km_rate}/km
          </p>
        </div>
        <button className="btn btn-lg" style={{ background: '#fff', color: '#0f2b48' }} onClick={() => navigate('/passenger/book')}>
          <MapPin size={18} /> Request an Auto
        </button>
      </div>

      {active_booking && (
        <Alert type="teal">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, width: '100%' }}>
            <div>
              <b>Active Booking {active_booking.booking_id}</b> — {active_booking.pickup} → {active_booking.destination} · Status: <StatusBadge status={active_booking.status} />
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => navigate('/passenger/rides')}>Track Ride</button>
          </div>
        </Alert>
      )}

      <div className="stats-grid">
        <StatCard label="Total Bookings" value={stats.total_bookings} icon={Navigation} tone="navy" />
        <StatCard label="Completed Rides" value={stats.completed_rides} icon={CheckCircle2} tone="green" />
        <StatCard label="Available Drivers" value={stats.available_drivers_now} icon={CarFront} tone="teal" />
        <StatCard label="Demo Paid Total" value={formatCurrency(stats.total_paid)} icon={CreditCard} tone="navy" />
        <StatCard label="Open Complaints" value={stats.open_complaints} icon={AlertCircle} tone="amber" />
        <StatCard label="Ratings Submitted" value={stats.ratings_given} icon={Star} tone="teal" />
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Recent Bookings</h3>
            <p className="card-subtitle">Your latest ride activity from MongoDB</p>
          </div>
          <button className="btn btn-outline btn-sm" onClick={() => navigate('/passenger/rides')}>View All</button>
        </div>
        {!recent_bookings?.length ? (
          <EmptyState
            icon={MapPin}
            title="No rides yet"
            message="Book your first auto-rickshaw ride with transparent fare calculation."
            action={<button className="btn btn-primary btn-sm" onClick={() => navigate('/passenger/book')}>Book Now</button>}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Booking ID</th><th>Route</th><th>Est. Fare</th><th>Final Fare</th><th>Status</th><th>Payment</th></tr>
              </thead>
              <tbody>
                {recent_bookings.map((b) => (
                  <tr key={b.booking_id}>
                    <td><b>{b.booking_id}</b><span className="td-sub">{formatDateTime(b.created_at)}</span></td>
                    <td>{b.pickup} → {b.destination}<span className="td-sub">{b.distance_km} km</span></td>
                    <td>{formatCurrency(b.estimated_fare)}</td>
                    <td>{b.final_fare != null ? formatCurrency(b.final_fare) : '—'}</td>
                    <td><StatusBadge status={b.status} /></td>
                    <td><StatusBadge status={b.payment_status || 'Unpaid'} /></td>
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

/* ---------------- Book an Auto ---------------- */
function BookAutoView() {
  const { notify } = useAuth();
  const navigate = useNavigate();
  const [pickup, setPickup] = useState('');
  const [destination, setDestination] = useState('');
  const [pickupCoords, setPickupCoords] = useState(null);
  const [dropCoords, setDropCoords] = useState(null);
  const [pinMode, setPinMode] = useState('pickup');
  const [manualKm, setManualKm] = useState('3.5');
  const [isNight, setIsNight] = useState(false);
  const [notes, setNotes] = useState('');
  const [estimate, setEstimate] = useState(null);
  const [drivers, setDrivers] = useState([]);
  const [estimating, setEstimating] = useState(false);
  const [booking, setBooking] = useState(false);
  const [confirmed, setConfirmed] = useState(null);

  useEffect(() => {
    apiFetch('/bookings/available-drivers').then(setDrivers).catch(() => {});
  }, []);

  const useCurrentGPS = () => {
    if (!navigator.geolocation) {
      notify('Browser geolocation is not supported on this device.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setPickupCoords(coords);
        if (!pickup) setPickup(`Current GPS (${coords.lat}, ${coords.lng})`);
        setPinMode('drop');
        notify('Current GPS location captured for pickup!', 'success');
      },
      (err) => notify(`GPS permission unavailable: ${err.message}. Click the map to set pickup.`, 'error'),
      { timeout: 8000 }
    );
  };

  const handleMapClick = useCallback(
    (coords) => {
      if (pinMode === 'pickup') {
        setPickupCoords(coords);
        if (!pickup) setPickup(`Pinned Pickup (${coords.lat}, ${coords.lng})`);
        setPinMode('drop');
      } else {
        setDropCoords(coords);
        if (!destination) setDestination(`Pinned Drop (${coords.lat}, ${coords.lng})`);
      }
    },
    [pinMode, pickup, destination]
  );

  const calcEstimate = async () => {
    setEstimating(true);
    try {
      const res = await apiFetch('/bookings/estimate', {
        method: 'POST',
        body: {
          pickup_coords: pickupCoords,
          drop_coords: dropCoords,
          distance_km: Number(manualKm) || 3.0,
          is_night: isNight,
        },
      });
      setEstimate(res);
      setManualKm(String(res.distance_km));
      if (res.notice) notify(res.notice, 'info');
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setEstimating(false);
    }
  };

  const submitBooking = async (e) => {
    e.preventDefault();
    setBooking(true);
    try {
      const res = await apiFetch('/bookings', {
        method: 'POST',
        body: {
          pickup,
          destination,
          pickup_coords: pickupCoords,
          drop_coords: dropCoords,
          distance_km: Number(manualKm) || 3.0,
          is_night: isNight,
          notes,
        },
      });
      setConfirmed(res);
      notify(`Booking ${res.booking_id} requested successfully!`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBooking(false);
    }
  };

  return (
    <>
      <Alert type="warning">
        <b>Demonstration Fare Notice:</b> Rates shown below are administrator-configurable sample rates for hackathon demonstration — <b>not officially approved government fares</b>.
      </Alert>

      <div className="grid-booking">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Journey Details</h3>
              <p className="card-subtitle">Enter addresses, use GPS, or click on the map to pin coordinates.</p>
            </div>
          </div>

          <form onSubmit={submitBooking} className="form-grid">
            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="form-label">Pickup Location *</label>
                <button type="button" className="btn btn-outline btn-sm" onClick={useCurrentGPS}>
                  <LocateFixed size={14} /> Use Current GPS
                </button>
              </div>
              <input className="form-input" placeholder="e.g. MG Road Metro Station" required value={pickup} onChange={(e) => setPickup(e.target.value)} />
              {pickupCoords && <span className="form-hint">Pin: {pickupCoords.lat}, {pickupCoords.lng}</span>}
            </div>

            <div className="form-group full">
              <label className="form-label">Destination *</label>
              <input className="form-input" placeholder="e.g. Indiranagar 100ft Road" required value={destination} onChange={(e) => setDestination(e.target.value)} />
              {dropCoords && <span className="form-hint">Pin: {dropCoords.lat}, {dropCoords.lng}</span>}
            </div>

            <div className="form-group">
              <label className="form-label">Estimated Distance (km)</label>
              <input type="number" step="0.1" min="0.5" max="500" className="form-input" value={manualKm} onChange={(e) => setManualKm(e.target.value)} />
              <span className="form-hint">Auto-updated when using map pins.</span>
            </div>

            <div className="form-group" style={{ justifyContent: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600, paddingBottom: 10 }}>
                <input type="checkbox" checked={isNight} onChange={(e) => setIsNight(e.target.checked)} />
                Apply Night Multiplier Rate
              </label>
            </div>

            <div className="form-group full">
              <label className="form-label">Notes for Driver (Optional)</label>
              <input className="form-input" placeholder="Landmark, gate number, luggage info..." value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            <div className="form-group full" style={{ display: 'flex', flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-outline" onClick={calcEstimate} disabled={estimating}>
                {estimating ? 'Calculating...' : 'Calculate Fare Breakdown'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={booking}>
                {booking ? 'Requesting...' : 'Confirm & Request Auto'}
              </button>
            </div>
          </form>

          {estimate && (
            <div className="fare-box" style={{ marginTop: 18 }}>
              <div style={{ fontWeight: 700, marginBottom: 8, color: '#0f2b48' }}>Fare Breakdown (Demo Rate)</div>
              <div className="fare-row"><span>Distance ({estimate.route_source})</span><b>{estimate.distance_km} km (~{estimate.duration_min} min)</b></div>
              <div className="fare-row"><span>Base Fare</span><b>{formatCurrency(estimate.base_fare)}</b></div>
              <div className="fare-row"><span>Distance Charge (₹{estimate.per_km_rate}/km)</span><b>{formatCurrency(estimate.distance_charge)}</b></div>
              {estimate.is_night_rate && (
                <div className="fare-row"><span>Night Surcharge (×{estimate.night_multiplier})</span><b>{formatCurrency(estimate.night_surcharge)}</b></div>
              )}
              <div className="fare-row total"><span>Estimated Total</span><span>{formatCurrency(estimate.estimated_fare)}</span></div>
              <small style={{ display: 'block', marginTop: 8, color: '#4c6f73', fontSize: 11.5 }}>{estimate.disclaimer}</small>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Interactive Route Map</h3>
                <p className="card-subtitle">OpenStreetMap + OSRM routing (falls back to Haversine if offline)</p>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className={`btn btn-sm ${pinMode === 'pickup' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setPinMode('pickup')}>Set Pickup</button>
                <button type="button" className={`btn btn-sm ${pinMode === 'drop' ? 'btn-danger' : 'btn-outline'}`} onClick={() => setPinMode('drop')}>Set Drop</button>
              </div>
            </div>
            <MapWidget
              pickup={pickupCoords}
              drop={dropCoords}
              routeGeometry={estimate?.route_geometry || []}
              onMapClick={handleMapClick}
              height={330}
            />
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Online Verified Drivers ({drivers.length})</h3>
                <p className="card-subtitle">Based on real MongoDB availability records</p>
              </div>
            </div>
            {!drivers.length ? (
              <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>No verified drivers are marked online right now. You can still submit a booking request — it stays queued for the next driver.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {drivers.map((d) => (
                  <div key={d.driver_id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                    <div>
                      <b>{d.name}</b>
                      <span className="td-sub">{d.vehicle_registration || 'Vehicle pending'} · {d.vehicle_model || 'Auto-Rickshaw'}</span>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span className="badge badge-success">Available</span>
                      <span className="td-sub">★ {Number(d.rating_avg || 0).toFixed(1)} ({d.rating_count})</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(confirmed)}
        onClose={() => setConfirmed(null)}
        title="Booking Confirmed!"
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setConfirmed(null)}>Book Another</button>
            <button className="btn btn-primary" onClick={() => navigate('/passenger/payments')}>Pay Prepaid (Demo)</button>
            <button className="btn btn-navy" onClick={() => navigate('/passenger/rides')}>Track Ride</button>
          </>
        }
      >
        {confirmed && (
          <div>
            <Alert type="success">Your auto-rickshaw request has been recorded and sent to available verified drivers.</Alert>
            <div className="fare-box">
              <div className="fare-row"><span>Booking ID</span><b>{confirmed.booking_id}</b></div>
              <div className="fare-row"><span>Pickup</span><b>{confirmed.pickup}</b></div>
              <div className="fare-row"><span>Destination</span><b>{confirmed.destination}</b></div>
              <div className="fare-row"><span>Distance</span><b>{confirmed.distance_km} km</b></div>
              <div className="fare-row"><span>Status</span><StatusBadge status={confirmed.status} /></div>
              <div className="fare-row total"><span>Estimated Demo Fare</span><span>{formatCurrency(confirmed.estimated_fare)}</span></div>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

/* ---------------- Track & History ---------------- */
function TrackRidesView() {
  const { notify } = useAuth();
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiFetch('/bookings');
      setBookings(list);
      if (list.length) {
        const keep = selected ? list.find((x) => x.booking_id === selected.booking_id) : null;
        setSelected(keep || list[0]);
      }
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const refreshSelected = async (id) => {
    try {
      const detail = await apiFetch(`/bookings/${id}`);
      setSelected(detail);
      setBookings((prev) => prev.map((b) => (b.booking_id === id ? detail : b)));
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      await apiFetch(`/bookings/${cancelTarget.booking_id}/status`, {
        method: 'PUT',
        body: { status: 'Cancelled', reason: cancelReason || 'Cancelled by passenger' },
      });
      notify('Booking cancelled.', 'info');
      setCancelTarget(null);
      setCancelReason('');
      load();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  if (loading) return <LoadingSpinner />;

  if (!bookings.length) {
    return (
      <div className="card">
        <EmptyState
          icon={Navigation}
          title="No bookings found"
          message="Request your first ride to track its progress here."
          action={<button className="btn btn-primary btn-sm" onClick={() => navigate('/passenger/book')}>Book an Auto</button>}
        />
      </div>
    );
  }

  const curIdx = selected ? RIDE_STEPS.indexOf(selected.status) : -1;

  return (
    <div className="grid-booking">
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">My Bookings ({bookings.length})</h3>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {bookings.map((b) => (
            <button
              key={b.booking_id}
              onClick={() => refreshSelected(b.booking_id)}
              style={{
                textAlign: 'left',
                padding: 14,
                borderRadius: 10,
                border: `1.5px solid ${selected?.booking_id === b.booking_id ? '#0b868a' : '#e2e8f0'}`,
                background: selected?.booking_id === b.booking_id ? '#f2fbfb' : '#fff',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <b style={{ color: '#0f2b48' }}>{b.booking_id}</b>
                <StatusBadge status={b.status} />
              </div>
              <div style={{ fontSize: 13, color: '#334155' }}>{b.pickup} → {b.destination}</div>
              <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
                {formatDateTime(b.created_at)} · Est. {formatCurrency(b.estimated_fare)}
                {b.final_fare != null && ` · Final ${formatCurrency(b.final_fare)}`}
              </div>
            </button>
          ))}
        </div>
      </div>

      {selected && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{selected.booking_id}</h3>
              <p className="card-subtitle">{selected.pickup} → {selected.destination}</p>
            </div>
            <StatusBadge status={selected.status} />
          </div>

          {selected.status !== 'Cancelled' ? (
            <div className="step-bar">
              {RIDE_STEPS.map((st, idx) => (
                <div key={st} className={`step-chip ${idx < curIdx ? 'done' : idx === curIdx ? 'current' : ''}`}>
                  {st}
                </div>
              ))}
            </div>
          ) : (
            <Alert type="danger"><b>Cancelled:</b> {selected.cancellation_reason || 'No reason recorded.'} (by {selected.cancelled_by_role || 'user'})</Alert>
          )}

          <div className="form-grid" style={{ marginBottom: 16 }}>
            <div className="card" style={{ padding: 14, background: '#f8fafc' }}>
              <small style={{ color: '#64748b', fontWeight: 600 }}>ASSIGNED DRIVER</small>
              <div style={{ marginTop: 4, fontWeight: 700 }}>{selected.driver_name || 'Awaiting driver acceptance'}</div>
              <div style={{ fontSize: 12.5, color: '#475569' }}>
                {selected.vehicle_registration ? `Vehicle: ${selected.vehicle_registration}` : 'No vehicle assigned yet'}
              </div>
              {selected.driver_phone && <div style={{ fontSize: 12.5, color: '#0b868a', marginTop: 2 }}>Phone: {selected.driver_phone}</div>}
            </div>
            <div className="card" style={{ padding: 14, background: '#f8fafc' }}>
              <small style={{ color: '#64748b', fontWeight: 600 }}>FARE &amp; ETA</small>
              <div style={{ marginTop: 4 }}>Est. Fare: <b>{formatCurrency(selected.estimated_fare)}</b></div>
              <div>Final Fare: <b>{selected.final_fare != null ? formatCurrency(selected.final_fare) : 'Not completed yet'}</b></div>
              {selected.eta_minutes != null && selected.status !== 'Completed' && selected.status !== 'Cancelled' && (
                <div style={{ fontSize: 12.5, color: '#0b868a', marginTop: 2 }}>Est. Arrival: ~{selected.eta_minutes} min</div>
              )}
            </div>
          </div>

          {selected.driver_location_sharing && selected.driver_location ? (
            <>
              <Alert type="success">Driver has enabled location sharing. Last updated: {formatDateTime(selected.driver_location.updated_at)}</Alert>
              <MapWidget
                pickup={selected.pickup_coords}
                drop={selected.drop_coords}
                driverLocation={selected.driver_location}
                routeGeometry={selected.route_geometry || []}
                height={240}
              />
            </>
          ) : (
            <Alert type="info">
              Live GPS driver marker is shown only when the assigned driver has enabled location sharing and updates are available.
            </Alert>
          )}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
            <button className="btn btn-outline btn-sm" onClick={() => refreshSelected(selected.booking_id)}>Refresh Status</button>
            {selected.status !== 'Cancelled' && selected.payment_status !== 'Paid (Demo)' && (
              <button className="btn btn-primary btn-sm" onClick={() => navigate('/passenger/payments')}>Pay Prepaid (Demo)</button>
            )}
            {selected.status === 'Completed' && !selected.feedback_submitted && (
              <button className="btn btn-navy btn-sm" onClick={() => navigate('/passenger/feedback')}>Rate Ride</button>
            )}
            {['Requested', 'Accepted', 'Driver Arriving'].includes(selected.status) && (
              <button className="btn btn-danger btn-sm" onClick={() => setCancelTarget(selected)}>Cancel Booking</button>
            )}
          </div>

          {selected.status_history?.length > 0 && (
            <div style={{ marginTop: 22 }}>
              <h4 style={{ fontSize: 14, marginBottom: 12 }}>Status History</h4>
              <div className="timeline">
                {selected.status_history.map((h, i) => (
                  <div className="timeline-item" key={i}>
                    <span className={`timeline-dot ${h.status === 'Cancelled' ? 'danger' : 'done'}`} />
                    <div>
                      <b style={{ fontSize: 13 }}>{h.status}</b>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{h.note}</div>
                      <small style={{ color: '#94a3b8' }}>{formatDateTime(h.at)}</small>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Cancel Booking ${cancelTarget?.booking_id || ''}`}
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setCancelTarget(null)}>Keep Ride</button>
            <button className="btn btn-danger" onClick={confirmCancel}>Confirm Cancellation</button>
          </>
        }
      >
        <div className="form-group">
          <label className="form-label">Reason for cancellation</label>
          <textarea className="form-textarea" rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Optional reason..." />
        </div>
      </Modal>
    </div>
  );
}

/* ---------------- Prepaid Demo Payments ---------------- */
function PaymentsView() {
  const { notify } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [payments, setPayments] = useState([]);
  const [bookingId, setBookingId] = useState('');
  const [method, setMethod] = useState('Demo UPI');
  const [outcome, setOutcome] = useState('Success');
  const [receipt, setReceipt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [b, p] = await Promise.all([apiFetch('/bookings'), apiFetch('/payments')]);
      const payable = b.filter((x) => x.status !== 'Cancelled' && x.payment_status !== 'Paid (Demo)');
      setBookings(payable);
      setPayments(p);
      setBookingId((prev) => (payable.some((x) => x.booking_id === prev) ? prev : payable[0]?.booking_id || ''));
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const pay = async (e) => {
    e.preventDefault();
    if (!bookingId) return;
    setSubmitting(true);
    try {
      const res = await apiFetch('/payments/demo-pay', {
        method: 'POST',
        body: { booking_id: bookingId, method, outcome },
      });
      notify(
        outcome === 'Success' ? `Demo payment ${res.payment_ref} succeeded!` : `Simulated payment failure recorded (${res.payment_ref}).`,
        outcome === 'Success' ? 'success' : 'error'
      );
      if (outcome === 'Success') setReceipt(res);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedBooking = bookings.find((b) => b.booking_id === bookingId);

  if (loading) return <LoadingSpinner />;

  return (
    <>
      <Alert type="warning">
        <b>Simulated Demo Payment Mode:</b> No real money is charged and no external payment gateway is integrated. Use the controls below to simulate both successful and failed prepaid transactions.
      </Alert>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header"><h3 className="card-title">Demo Prepaid Checkout</h3></div>
          {!bookings.length ? (
            <EmptyState icon={CreditCard} title="No unpaid bookings" message="All eligible bookings are already paid or none exist yet." />
          ) : (
            <form onSubmit={pay} className="form-grid">
              <div className="form-group full">
                <label className="form-label">Select Booking</label>
                <select className="form-select" value={bookingId} onChange={(e) => setBookingId(e.target.value)}>
                  {bookings.map((b) => (
                    <option key={b.booking_id} value={b.booking_id}>
                      {b.booking_id} — {b.pickup} → {b.destination} ({formatCurrency(b.final_fare ?? b.estimated_fare)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Demo Payment Method</label>
                <select className="form-select" value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option>Demo UPI</option>
                  <option>Demo Card</option>
                  <option>Demo Wallet</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Simulate Outcome</label>
                <select className="form-select" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                  <option value="Success">Simulate Successful Transaction</option>
                  <option value="Failed">Simulate Failed Transaction</option>
                </select>
              </div>
              {selectedBooking && (
                <div className="form-group full">
                  <div className="fare-box">
                    <div className="fare-row total">
                      <span>Amount Payable (Demo)</span>
                      <span>{formatCurrency(selectedBooking.final_fare ?? selectedBooking.estimated_fare)}</span>
                    </div>
                  </div>
                </div>
              )}
              <div className="form-group full">
                <button className={`btn ${outcome === 'Success' ? 'btn-primary' : 'btn-danger'} btn-block`} disabled={submitting}>
                  {submitting ? 'Processing demo...' : outcome === 'Success' ? 'Complete Demo Payment' : 'Simulate Failed Payment'}
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="card">
          <div className="card-header"><h3 className="card-title">Payment History ({payments.length})</h3></div>
          {!payments.length ? (
            <EmptyState icon={CreditCard} title="No transactions yet" message="Completed and failed simulated payments will appear here." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Reference</th><th>Booking</th><th>Amount</th><th>Status</th><th>Receipt</th></tr></thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.payment_ref}>
                      <td><b>{p.payment_ref}</b><span className="td-sub">{p.method} · {formatDateTime(p.created_at)}</span></td>
                      <td>{p.booking_id}</td>
                      <td>{formatCurrency(p.amount)}</td>
                      <td><StatusBadge status={p.status} /></td>
                      <td>
                        <button className="btn btn-outline btn-sm" onClick={() => setReceipt(p)}>
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title="Payment Receipt (Demo Mode)"
        footer={
          <>
            <button className="btn btn-outline" onClick={() => window.print()}><Printer size={15} /> Print</button>
            <button className="btn btn-navy" onClick={() => setReceipt(null)}>Close</button>
          </>
        }
      >
        {receipt && (
          <div className="receipt-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 style={{ fontSize: 18 }}>AutoRide Hub Receipt</h3>
                <small style={{ color: '#64748b' }}>Reference: {receipt.payment_ref}</small>
              </div>
              <StatusBadge status={receipt.status} />
            </div>
            <div className="fare-row"><span>Receipt No.</span><b>{receipt.receipt_number || 'N/A (Failed)'}</b></div>
            <div className="fare-row"><span>Booking ID</span><b>{receipt.booking_id}</b></div>
            <div className="fare-row"><span>Passenger</span><b>{receipt.passenger_name}</b></div>
            <div className="fare-row"><span>Route</span><b>{receipt.pickup} → {receipt.destination}</b></div>
            <div className="fare-row"><span>Method</span><b>{receipt.method}</b></div>
            <div className="fare-row"><span>Timestamp</span><b>{formatDateTime(receipt.created_at)}</b></div>
            <div className="fare-row total"><span>Amount</span><span>{formatCurrency(receipt.amount)}</span></div>
            <Alert type="warning">
              <small>{receipt.demo_notice || 'Simulated transaction for demonstration only. No real funds processed.'}</small>
            </Alert>
          </div>
        )}
      </Modal>
    </>
  );
}

/* ---------------- Complaints ---------------- */
function ComplaintsView() {
  const { notify } = useAuth();
  const [complaints, setComplaints] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({ booking_id: '', category: 'Overcharging', description: '' });
  const [evidence, setEvidence] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [c, b, cats] = await Promise.all([
        apiFetch('/complaints'),
        apiFetch('/bookings'),
        apiFetch('/complaints/categories'),
      ]);
      setComplaints(c);
      setBookings(b);
      setCategories(cats);
      if (cats.length && !cats.includes(form.category)) setForm((f) => ({ ...f, category: cats[0] }));
    } catch (e) {
      notify(e.message, 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      if (form.booking_id) fd.append('booking_id', form.booking_id);
      fd.append('category', form.category);
      fd.append('description', form.description);
      if (evidence) fd.append('evidence', evidence);
      const res = await apiFetch('/complaints', { method: 'POST', body: fd });
      notify(`Complaint ${res.complaint_id} submitted to Traffic Police.`, 'success');
      setForm({ booking_id: '', category: categories[0] || 'Overcharging', description: '' });
      setEvidence(null);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid-booking">
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Register a Complaint</h3>
            <p className="card-subtitle">Submitted directly to the Traffic Police grievance queue.</p>
          </div>
        </div>
        <form onSubmit={submit} className="form-grid">
          <div className="form-group full">
            <label className="form-label">Related Booking ID (Optional)</label>
            <select className="form-select" value={form.booking_id} onChange={(e) => setForm({ ...form, booking_id: e.target.value })}>
              <option value="">-- Not linked to a specific booking --</option>
              {bookings.map((b) => (
                <option key={b.booking_id} value={b.booking_id}>{b.booking_id} ({b.pickup} → {b.destination})</option>
              ))}
            </select>
          </div>
          <div className="form-group full">
            <label className="form-label">Complaint Category *</label>
            <select className="form-select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="form-group full">
            <label className="form-label">Description *</label>
            <textarea className="form-textarea" rows={4} minLength={10} required placeholder="Describe what happened with relevant details..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="form-group full">
            <label className="form-label">Supporting Image Evidence (Optional · PNG/JPG/WebP)</label>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="form-input" onChange={(e) => setEvidence(e.target.files?.[0] || null)} />
          </div>
          <div className="form-group full">
            <button className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Grievance'}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header"><h3 className="card-title">My Complaints ({complaints.length})</h3></div>
        {!complaints.length ? (
          <EmptyState icon={AlertCircle} title="No complaints submitted" message="Any grievances you raise will be tracked here with official responses." />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {complaints.map((c) => (
              <div key={c.complaint_id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <b>{c.complaint_id} · {c.category}</b>
                  <StatusBadge status={c.status} />
                </div>
                {c.booking_id && <div style={{ fontSize: 12, color: '#0b868a', marginBottom: 4 }}>Booking: {c.booking_id}</div>}
                <p style={{ margin: '0 0 8px', fontSize: 13, color: '#334155' }}>{c.description}</p>
                {c.evidence_url && (
                  <a href={authFileUrl(c.evidence_url)} target="_blank" rel="noreferrer" style={{ fontSize: 12, fontWeight: 600 }}>
                    View uploaded evidence →
                  </a>
                )}
                {c.official_response && (
                  <div style={{ marginTop: 10, padding: '10px 12px', background: '#effafa', borderRadius: 8, fontSize: 12.5 }}>
                    <b style={{ color: '#0f2b48' }}>Traffic Police Response:</b> {c.official_response}
                    {c.resolution_details && <div style={{ marginTop: 4 }}><b>Resolution:</b> {c.resolution_details}</div>}
                  </div>
                )}
                <small style={{ display: 'block', marginTop: 8, color: '#94a3b8' }}>Filed {formatDateTime(c.created_at)}</small>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Feedback ---------------- */
function FeedbackView() {
  const { notify } = useAuth();
  const [eligible, setEligible] = useState([]);
  const [history, setHistory] = useState([]);
  const [bookingId, setBookingId] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [b, fb] = await Promise.all([apiFetch('/bookings'), apiFetch('/feedback')]);
      const completedUnrated = b.filter((x) => x.status === 'Completed' && !x.feedback_submitted);
      setEligible(completedUnrated);
      setHistory(fb);
      setBookingId((prev) => (completedUnrated.some((x) => x.booking_id === prev) ? prev : completedUnrated[0]?.booking_id || ''));
    } catch (e) {
      notify(e.message, 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    if (!bookingId) return;
    setSaving(true);
    try {
      await apiFetch('/feedback', { method: 'POST', body: { booking_id: bookingId, rating, comment } });
      notify('Thank you for rating your ride!', 'success');
      setComment('');
      setRating(5);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-header"><h3 className="card-title">Rate a Completed Ride</h3></div>
        {!eligible.length ? (
          <EmptyState icon={Star} title="No rides awaiting feedback" message="Feedback is allowed only for eligible completed bookings." />
        ) : (
          <form onSubmit={submit} className="form-grid">
            <div className="form-group full">
              <label className="form-label">Select Completed Booking</label>
              <select className="form-select" value={bookingId} onChange={(e) => setBookingId(e.target.value)}>
                {eligible.map((b) => (
                  <option key={b.booking_id} value={b.booking_id}>
                    {b.booking_id} — {b.driver_name || 'Driver'} ({b.pickup} → {b.destination})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group full">
              <label className="form-label">Star Rating</label>
              <div>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button type="button" key={n} className={`star-btn ${n <= rating ? 'filled' : ''}`} onClick={() => setRating(n)} aria-label={`Rate ${n} stars`}>
                    <Star size={28} fill={n <= rating ? '#f59e0b' : 'none'} />
                  </button>
                ))}
                <span style={{ marginLeft: 8, fontWeight: 700, color: '#0f2b48' }}>{rating}/5</span>
              </div>
            </div>
            <div className="form-group full">
              <label className="form-label">Comments (Optional)</label>
              <textarea className="form-textarea" rows={3} placeholder="Share your ride experience..." value={comment} onChange={(e) => setComment(e.target.value)} />
            </div>
            <div className="form-group full">
              <button className="btn btn-primary btn-block" disabled={saving}>{saving ? 'Submitting...' : 'Submit Feedback'}</button>
            </div>
          </form>
        )}
      </div>

      <div className="card">
        <div className="card-header"><h3 className="card-title">Previous Feedback ({history.length})</h3></div>
        {!history.length ? (
          <EmptyState icon={Star} title="No previous ratings" message="Your submitted ratings will appear here." />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {history.map((f) => (
              <div key={f.feedback_id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <b>{f.booking_id} · {f.driver_name}</b>
                  <span style={{ color: '#d97706', fontWeight: 700 }}>{'★'.repeat(f.rating)}{'☆'.repeat(5 - f.rating)}</span>
                </div>
                <p style={{ margin: '0 0 4px', fontSize: 13, color: '#475569' }}>{f.comment || 'No comment provided.'}</p>
                <small style={{ color: '#94a3b8' }}>{formatDateTime(f.created_at)}</small>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Profile ---------------- */
function PassengerProfileView() {
  const { profile, setProfile, setUser, notify } = useAuth();
  const [form, setForm] = useState({ name: profile?.name || '', phone: profile?.phone || '', address: profile?.address || '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch('/passenger/profile').then((d) => {
      setProfile(d);
      setForm({ name: d.name || '', phone: d.phone || '', address: d.address || '' });
    }).catch(() => {});
  }, [setProfile]);

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await apiFetch('/passenger/profile', { method: 'PUT', body: form });
      setProfile(updated);
      setUser((u) => ({ ...u, name: updated.name, phone: updated.phone }));
      notify('Profile updated!', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('photo', file);
    try {
      const res = await apiFetch('/passenger/photo', { method: 'POST', body: fd });
      setProfile((p) => ({ ...p, photo_url: res.photo_url }));
      notify('Profile photo updated!', 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Personal Information</h3>
            <p className="card-subtitle">Passenger ID: {profile?.passenger_id}</p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 18 }}>
          <div className="avatar light" style={{ width: 64, height: 64, fontSize: 20 }}>
            {profile?.photo_url ? <img src={authFileUrl(profile.photo_url)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (profile?.name || 'P').slice(0, 1).toUpperCase()}
          </div>
          <div>
            <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
              Upload New Photo
              <input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => uploadPhoto(e.target.files?.[0])} />
            </label>
            <span className="td-sub">PNG, JPG, or WebP (max 5 MB)</span>
          </div>
        </div>
        <form onSubmit={saveProfile} className="form-grid">
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Mobile Number</label>
            <input className="form-input" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="form-group full">
            <label className="form-label">Email (read-only)</label>
            <input className="form-input" disabled value={profile?.email || ''} />
          </div>
          <div className="form-group full">
            <label className="form-label">Address</label>
            <input className="form-input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="form-group full">
            <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Profile'}</button>
          </div>
        </form>
      </div>
      <ChangePasswordCard />
    </div>
  );
}
