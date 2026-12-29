import React, { useState, useEffect, useCallback } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, UserCheck, CarFront, Navigation, Scale,
  AlertCircle, FileSpreadsheet, Settings, Bell, Search,
  Download, CheckCircle2, XCircle, ShieldAlert, Eye, Users,
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from 'recharts';
import { apiFetch, authFileUrl, downloadAuthorizedFile, formatCurrency, formatDateTime } from '../../api';
import { useAuth } from '../../context/AuthContext';
import PortalLayout from '../../components/PortalLayout';
import MapWidget from '../../components/MapWidget';
import NotificationsPanel from '../../components/NotificationsPanel';
import ChangePasswordCard from '../../components/ChangePasswordCard';
import { Alert, EmptyState, LoadingSpinner, Modal, StatCard, StatusBadge } from '../../components/UI';

const CHART_COLORS = ['#0b868a', '#0f2b48', '#f59e0b', '#dc2626', '#6366f1', '#10b981', '#64748b'];

export default function PolicePortal() {
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  const navItems = [
    { key: 'overview', to: '/police', end: true, label: 'Command Dashboard', icon: LayoutDashboard },
    { key: 'drivers', to: '/police/drivers', label: 'Driver Verification', icon: UserCheck },
    { key: 'vehicles', to: '/police/vehicles', label: 'Vehicle Verification', icon: CarFront },
    { key: 'rides', to: '/police/rides', label: 'Ride Monitoring', icon: Navigation },
    { key: 'fares', to: '/police/fares', label: 'Fare Monitoring', icon: Scale },
    { key: 'complaints', to: '/police/complaints', label: 'Complaints', icon: AlertCircle },
    { key: 'reports', to: '/police/reports', label: 'Reports & Export', icon: FileSpreadsheet },
    { key: 'admin', to: '/police/admin', label: 'Admin Management', icon: Settings },
    { key: 'notifications', to: '/police/notifications', label: 'Notifications', icon: Bell, badge: unread },
  ];

  const titles = {
    '/police': 'Traffic Police Monitoring Dashboard',
    '/police/drivers': 'Driver Registration Verification',
    '/police/vehicles': 'Vehicle Compliance Verification',
    '/police/rides': 'Live Ride Monitoring',
    '/police/fares': 'Fare Monitoring & Review',
    '/police/complaints': 'Complaint Redressal Queue',
    '/police/reports': 'Reports & Analytics Exports',
    '/police/admin': 'Administration & System Settings',
    '/police/notifications': 'Officer Notifications',
  };

  useEffect(() => {
    apiFetch('/notifications').then((d) => setUnread(d.unread_count || 0)).catch(() => {});
  }, [refreshTick, location.pathname]);

  return (
    <PortalLayout
      portalLabel="Traffic Police / Admin"
      themeClass="police-theme"
      eyebrow="TRAFFIC POLICE COMMAND"
      pageTitle={titles[location.pathname] || 'Traffic Police Portal'}
      navItems={navItems}
      unreadCount={unread}
      onRefresh={() => setRefreshTick((t) => t + 1)}
    >
      <Routes>
        <Route index element={<PoliceOverview key={refreshTick} />} />
        <Route path="drivers" element={<DriverVerificationView key={refreshTick} />} />
        <Route path="vehicles" element={<VehicleVerificationView key={refreshTick} />} />
        <Route path="rides" element={<RideMonitoringView key={refreshTick} />} />
        <Route path="fares" element={<FareMonitoringView key={refreshTick} />} />
        <Route path="complaints" element={<PoliceComplaintsView key={refreshTick} />} />
        <Route path="reports" element={<ReportsView key={refreshTick} />} />
        <Route path="admin" element={<AdminManagementView key={refreshTick} />} />
        <Route path="notifications" element={<NotificationsPanel onCountChange={setUnread} />} />
      </Routes>
    </PortalLayout>
  );
}

/* ---------------- Module 1: Dashboard & Charts ---------------- */
function PoliceOverview() {
  const { notify } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/police/dashboard')
      .then(setData)
      .catch((e) => notify(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  if (loading) return <LoadingSpinner />;
  if (!data) return <Alert type="danger">Could not load monitoring dashboard. Verify MongoDB connectivity.</Alert>;

  const { stats, charts, recent_bookings, recent_complaints } = data;

  return (
    <>
      <div className="stats-grid">
        <StatCard label="Registered Passengers" value={stats.total_passengers} icon={Users} tone="navy" />
        <StatCard label="Registered Drivers" value={stats.total_drivers} icon={UserCheck} tone="teal" />
        <StatCard label="Registered Vehicles" value={stats.total_vehicles} icon={CarFront} tone="navy" />
        <StatCard label="Total Bookings" value={stats.total_bookings} icon={Navigation} tone="teal" />
        <StatCard label="Pending Bookings" value={stats.pending_bookings} icon={Navigation} tone="amber" />
        <StatCard label="Completed Rides" value={stats.completed_rides} icon={CheckCircle2} tone="green" />
        <StatCard label="Cancelled Rides" value={stats.cancelled_rides} icon={XCircle} tone="red" />
        <StatCard label="Open Complaints" value={stats.open_complaints} icon={AlertCircle} tone="amber" />
        <StatCard label="Resolved Complaints" value={stats.resolved_complaints} icon={CheckCircle2} tone="green" />
        <StatCard label="Pending Driver Reviews" value={stats.pending_driver_verifications} icon={UserCheck} tone="amber" />
        <StatCard label="Pending Vehicle Reviews" value={stats.pending_vehicle_verifications} icon={CarFront} tone="amber" />
        <StatCard label="Flagged Fare Reviews" value={stats.flagged_fares} icon={Scale} tone="red" footnote={`${stats.expiry_warnings} doc expiry alert(s)`} />
      </div>

      {/* Charts Row 1 */}
      <div className="grid-2" style={{ marginBottom: 18 }}>
        <div className="card">
          <div className="card-header"><h3 className="card-title">Daily Bookings (Last 14 Days)</h3></div>
          <div style={{ width: '100%', height: 250 }}>
            <ResponsiveContainer>
              <LineChart data={charts.daily_bookings}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" fontSize={11} />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip />
                <Line type="monotone" dataKey="bookings" stroke="#0b868a" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h3 className="card-title">Monthly Bookings</h3></div>
          <div style={{ width: '100%', height: 250 }}>
            <ResponsiveContainer>
              <BarChart data={charts.monthly_bookings}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" fontSize={11} />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip />
                <Bar dataKey="bookings" fill="#0f2b48" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid-3" style={{ marginBottom: 18 }}>
        <div className="card">
          <div className="card-header"><h3 className="card-title">Complaint Categories</h3></div>
          <div style={{ width: '100%', height: 230 }}>
            {charts.complaint_categories.length ? (
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={charts.complaint_categories} dataKey="value" nameKey="name" outerRadius={75} label>
                    {charts.complaint_categories.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : <EmptyState title="No complaints" />}
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h3 className="card-title">Driver Verification Status</h3></div>
          <div style={{ width: '100%', height: 230 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={charts.driver_verification} dataKey="value" nameKey="name" innerRadius={42} outerRadius={75} label>
                  <Cell fill="#10b981" />
                  <Cell fill="#f59e0b" />
                  <Cell fill="#dc2626" />
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h3 className="card-title">Ride Status Distribution</h3></div>
          <div style={{ width: '100%', height: 230 }}>
            <ResponsiveContainer>
              <BarChart data={charts.ride_statuses} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} fontSize={11} />
                <YAxis type="category" dataKey="name" width={92} fontSize={11} />
                <Tooltip />
                <Bar dataKey="value" fill="#14a3a8" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent tables */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header"><h3 className="card-title">Recent Bookings</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>ID</th><th>Passenger</th><th>Est. Fare</th><th>Status</th></tr></thead>
              <tbody>
                {recent_bookings.map((b) => (
                  <tr key={b.booking_id}>
                    <td><b>{b.booking_id}</b><span className="td-sub">{b.pickup} → {b.destination}</span></td>
                    <td>{b.passenger_name}</td>
                    <td>{formatCurrency(b.estimated_fare)}</td>
                    <td><StatusBadge status={b.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="card-header"><h3 className="card-title">Recent Complaints</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>ID</th><th>Category</th><th>Passenger</th><th>Status</th></tr></thead>
              <tbody>
                {recent_complaints.map((c) => (
                  <tr key={c.complaint_id}>
                    <td><b>{c.complaint_id}</b><span className="td-sub">{formatDateTime(c.created_at)}</span></td>
                    <td>{c.category}</td>
                    <td>{c.passenger_name}</td>
                    <td><StatusBadge status={c.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

/* ---------------- Module 2: Driver Verification ---------------- */
function DriverVerificationView() {
  const { notify } = useAuth();
  const [drivers, setDrivers] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [decision, setDecision] = useState('Approved');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (status) params.set('status', status);
      setDrivers(await apiFetch(`/police/drivers?${params}`));
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, q, status]);

  useEffect(() => {
    load();
  }, [load]);

  const submitDecision = async () => {
    if (!selected) return;
    try {
      await apiFetch(`/police/drivers/${selected.driver_id}/verify`, {
        method: 'PUT',
        body: { status: decision, note },
      });
      notify(`Driver ${selected.driver_id} marked ${decision}.`, 'success');
      setSelected(null);
      setNote('');
      load();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Driver Verification Queue</h3>
          <p className="card-subtitle">Manual authorised review only. No automated government licence verification claimed.</p>
        </div>
      </div>
      <div className="toolbar">
        <div className="search-box">
          <Search size={16} />
          <input className="form-input" placeholder="Search by driver name, ID, or licence number..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="form-select" style={{ width: 170 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Pending</option>
          <option>Approved</option>
          <option>Rejected</option>
        </select>
      </div>

      {loading ? <LoadingSpinner /> : !drivers.length ? (
        <EmptyState icon={UserCheck} title="No drivers matched" message="Try adjusting your search or filter." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Driver</th><th>Driver ID</th><th>Licence No</th><th>Documents</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {drivers.map((d) => (
                <tr key={d.driver_id}>
                  <td><b>{d.name}</b><span className="td-sub">{d.phone} · {d.email}</span></td>
                  <td>{d.driver_id}</td>
                  <td><b>{d.license_number}</b></td>
                  <td>
                    {d.license_doc_url ? (
                      <a href={authFileUrl(d.license_doc_url)} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm"><Eye size={14} /> View Doc</a>
                    ) : <span style={{ color: '#94a3b8', fontSize: 12 }}>Not uploaded</span>}
                  </td>
                  <td><StatusBadge status={d.verification_status} /></td>
                  <td>
                    <button className="btn btn-navy btn-sm" onClick={() => { setSelected(d); setDecision(d.verification_status === 'Pending' ? 'Approved' : d.verification_status); setNote(''); }}>
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Review Driver: ${selected?.name || ''}`}
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setSelected(null)}>Cancel</button>
            <button className={`btn ${decision === 'Rejected' ? 'btn-danger' : 'btn-primary'}`} onClick={submitDecision}>Save Decision</button>
          </>
        }
      >
        {selected && (
          <div>
            <div className="fare-box" style={{ marginBottom: 16 }}>
              <div className="fare-row"><span>Driver ID</span><b>{selected.driver_id}</b></div>
              <div className="fare-row"><span>Licence Number</span><b>{selected.license_number}</b></div>
              <div className="fare-row"><span>Address</span><b>{selected.address}</b></div>
              <div className="fare-row"><span>Current Status</span><StatusBadge status={selected.verification_status} /></div>
            </div>
            <div className="form-group" style={{ marginBottom: 12 }}>
              <label className="form-label">Decision</label>
              <select className="form-select" value={decision} onChange={(e) => setDecision(e.target.value)}>
                <option value="Approved">Approve Registration</option>
                <option value="Rejected">Reject Registration (reason required)</option>
                <option value="Pending">Keep Pending</option>
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 14 }}>
              <label className="form-label">Review Note / Rejection Reason</label>
              <textarea className="form-textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add verification remarks..." />
            </div>
            {selected.verification_history?.length > 0 && (
              <div>
                <h4 style={{ fontSize: 13, marginBottom: 8 }}>Verification History</h4>
                {selected.verification_history.map((h, i) => (
                  <div key={i} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid #edf2f7' }}>
                    <StatusBadge status={h.status} /> — {h.note} <span style={{ color: '#94a3b8' }}>({h.by}, {formatDateTime(h.at)})</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ---------------- Module 3: Vehicle Verification ---------------- */
function VehicleVerificationView() {
  const { notify } = useAuth();
  const [vehicles, setVehicles] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [decision, setDecision] = useState('Approved');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (status) params.set('status', status);
      setVehicles(await apiFetch(`/police/vehicles?${params}`));
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, q, status]);

  useEffect(() => {
    load();
  }, [load]);

  const submitDecision = async () => {
    try {
      await apiFetch(`/police/vehicles/${selected.vehicle_id}/verify`, {
        method: 'PUT',
        body: { status: decision, note },
      });
      notify(`Vehicle ${selected.registration_number} marked ${decision}.`, 'success');
      setSelected(null);
      setNote('');
      load();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Vehicle Registration &amp; Compliance Review</h3>
          <p className="card-subtitle">Expired dates appear as <b>expiry warnings requiring authorised review</b>, not confirmed legal violations.</p>
        </div>
      </div>
      <div className="toolbar">
        <div className="search-box">
          <Search size={16} />
          <input className="form-input" placeholder="Search registration number, driver, or vehicle ID..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="form-select" style={{ width: 170 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Pending</option>
          <option>Approved</option>
          <option>Rejected</option>
        </select>
      </div>

      {loading ? <LoadingSpinner /> : !vehicles.length ? (
        <EmptyState icon={CarFront} title="No vehicles found" />
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Registration</th><th>Driver</th><th>Expiry Checks</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {vehicles.map((v) => (
                <tr key={v.vehicle_id}>
                  <td><b>{v.registration_number}</b><span className="td-sub">{v.model} · {v.vehicle_id}</span></td>
                  <td>{v.driver_name}<span className="td-sub">{v.driver_id}</span></td>
                  <td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {(v.expiry_warnings || []).map((w) => (
                        <span
                          key={w.field}
                          className={`badge ${w.status === 'expired' ? 'badge-danger' : w.status === 'expiring_soon' ? 'badge-warning' : w.status === 'valid' ? 'badge-success' : 'badge-neutral'}`}
                        >
                          {w.label.split(' ')[0]}: {w.status === 'expired' ? 'Expired Warn' : w.status === 'expiring_soon' ? `${w.days_remaining}d` : w.status}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td><StatusBadge status={v.verification_status} /></td>
                  <td>
                    <button className="btn btn-navy btn-sm" onClick={() => { setSelected(v); setDecision('Approved'); setNote(''); }}>
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Vehicle Review: ${selected?.registration_number || ''}`}
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setSelected(null)}>Cancel</button>
            <button className={`btn ${decision === 'Rejected' ? 'btn-danger' : 'btn-primary'}`} onClick={submitDecision}>Save Review</button>
          </>
        }
      >
        {selected && (
          <div>
            <Alert type={selected.has_expired_document ? 'warning' : 'info'}>{selected.document_status_note}</Alert>
            <div className="fare-box" style={{ marginBottom: 14 }}>
              {(selected.expiry_warnings || []).map((w) => (
                <div className="fare-row" key={w.field}>
                  <span>{w.label}</span>
                  <b>{w.expiry_date || 'Not recorded'} ({w.status})</b>
                </div>
              ))}
            </div>
            {Object.keys(selected.document_urls || {}).length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                {Object.entries(selected.document_urls).map(([k, url]) => (
                  <a key={k} href={authFileUrl(url)} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">View {k}</a>
                ))}
              </div>
            )}
            <div className="form-group" style={{ marginBottom: 12 }}>
              <label className="form-label">Decision</label>
              <select className="form-select" value={decision} onChange={(e) => setDecision(e.target.value)}>
                <option value="Approved">Approve Vehicle</option>
                <option value="Rejected">Reject Submission (reason required)</option>
                <option value="Pending">Keep Pending</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Official Remarks</label>
              <textarea className="form-textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ---------------- Module 4: Ride Monitoring ---------------- */
function RideMonitoringView() {
  const { notify } = useAuth();
  const [rides, setRides] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (q) p.set('q', q);
      if (status) p.set('status', status);
      if (dateFrom) p.set('date_from', dateFrom);
      if (dateTo) p.set('date_to', dateTo);
      setRides(await apiFetch(`/police/rides?${p}`));
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, q, status, dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="card">
      <div className="toolbar">
        <div className="search-box">
          <Search size={16} />
          <input className="form-input" placeholder="Search booking ID, passenger, driver, vehicle..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="form-select" style={{ width: 165 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Requested</option>
          <option>Accepted</option>
          <option>Driver Arriving</option>
          <option>Ride Started</option>
          <option>Completed</option>
          <option>Cancelled</option>
        </select>
        <input type="date" className="form-input" style={{ width: 150 }} value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" />
        <input type="date" className="form-input" style={{ width: 150 }} value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" />
      </div>

      {loading ? <LoadingSpinner /> : !rides.length ? (
        <EmptyState icon={Navigation} title="No matching rides" />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Booking ID</th><th>Passenger</th><th>Driver / Vehicle</th><th>Pickup → Destination</th><th>Est. / Actual</th><th>Status</th><th>Date</th><th>View</th></tr>
            </thead>
            <tbody>
              {rides.map((r) => (
                <tr key={r.booking_id}>
                  <td><b>{r.booking_id}</b></td>
                  <td>{r.passenger_name}</td>
                  <td>{r.driver_name || 'Unassigned'}<span className="td-sub">{r.vehicle_registration || '—'}</span></td>
                  <td>{r.pickup} → {r.destination}<span className="td-sub">{r.distance_km} km</span></td>
                  <td>{formatCurrency(r.estimated_fare)}<span className="td-sub">Actual: {r.final_fare != null ? formatCurrency(r.final_fare) : '—'}</span></td>
                  <td><StatusBadge status={r.status} /></td>
                  <td>{formatDateTime(r.created_at)}</td>
                  <td><button className="btn btn-outline btn-sm" onClick={() => setSelected(r)}>Details</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={`Ride Details: ${selected?.booking_id || ''}`} large>
        {selected && (
          <div>
            <div className="grid-2" style={{ marginBottom: 14 }}>
              <div className="fare-box">
                <div className="fare-row"><span>Passenger</span><b>{selected.passenger_name} ({selected.passenger_phone})</b></div>
                <div className="fare-row"><span>Driver</span><b>{selected.driver_name || 'Unassigned'}</b></div>
                <div className="fare-row"><span>Vehicle</span><b>{selected.vehicle_registration || '—'}</b></div>
                <div className="fare-row"><span>Status</span><StatusBadge status={selected.status} /></div>
              </div>
              <div className="fare-box">
                <div className="fare-row"><span>Estimated Fare</span><b>{formatCurrency(selected.estimated_fare)}</b></div>
                <div className="fare-row"><span>Final Fare</span><b>{selected.final_fare != null ? formatCurrency(selected.final_fare) : 'Not recorded'}</b></div>
                <div className="fare-row"><span>Payment</span><StatusBadge status={selected.payment_status || 'Unpaid'} /></div>
                <div className="fare-row"><span>GPS Sharing</span><b>{selected.driver_location_sharing ? 'Enabled' : 'Off / unavailable'}</b></div>
              </div>
            </div>
            {selected.cancellation_reason && <Alert type="danger"><b>Cancelled ({selected.cancelled_by_role}):</b> {selected.cancellation_reason}</Alert>}
            {(selected.pickup_coords || selected.drop_coords || selected.driver_location) && (
              <MapWidget
                pickup={selected.pickup_coords}
                drop={selected.drop_coords}
                driverLocation={selected.driver_location_sharing ? selected.driver_location : null}
                routeGeometry={selected.route_geometry || []}
                height={240}
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ---------------- Module 5: Fare Monitoring ---------------- */
function FareMonitoringView() {
  const { notify } = useAuth();
  const [data, setData] = useState(null);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [selected, setSelected] = useState(null);
  const [invStatus, setInvStatus] = useState('Under Investigation');
  const [remarks, setRemarks] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await apiFetch(`/police/fare-monitoring?flagged=${onlyFlagged}`));
    } catch (e) {
      notify(e.message, 'error');
    }
  }, [notify, onlyFlagged]);

  useEffect(() => {
    load();
  }, [load]);

  const saveFlag = async () => {
    try {
      await apiFetch(`/police/fare-monitoring/${selected.booking_id}/flag`, {
        method: 'PUT',
        body: { investigation_status: invStatus, remarks },
      });
      notify('Investigation record updated.', 'success');
      setSelected(null);
      load();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  if (!data) return <LoadingSpinner />;

  return (
    <>
      <Alert type="warning">
        <ShieldAlert size={16} /> {data.thresholds.disclaimer} (Threshold: &gt; ₹{data.thresholds.fare_anomaly_flat} and &gt; {data.thresholds.fare_anomaly_percent}% difference)
      </Alert>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Estimated vs Final Fare Comparison</h3>
            <p className="card-subtitle">{data.records.length} record(s) · {data.overcharge_complaints.length} overcharging complaint(s) filed</p>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />
            Show Flagged Only
          </label>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Booking</th><th>Driver / Vehicle</th><th>Est. Fare</th><th>Final Fare</th><th>Difference</th><th>Complaints</th><th>Investigation</th><th>Action</th></tr></thead>
            <tbody>
              {data.records.map((r) => (
                <tr key={r.booking_id}>
                  <td><b>{r.booking_id}</b><span className="td-sub">{r.pickup} → {r.destination}</span></td>
                  <td>{r.driver_name || '—'}<span className="td-sub">{r.vehicle_registration || '—'}</span></td>
                  <td>{formatCurrency(r.estimated_fare)}</td>
                  <td><b>{r.final_fare != null ? formatCurrency(r.final_fare) : '—'}</b></td>
                  <td>
                    <span className={`badge ${r.is_flagged ? 'badge-danger' : 'badge-neutral'}`}>
                      {r.difference >= 0 ? '+' : ''}{r.difference.toFixed(2)} ({r.difference_percent}%)
                    </span>
                  </td>
                  <td>{r.linked_overcharge_complaints}</td>
                  <td><StatusBadge status={r.investigation_status} /></td>
                  <td>
                    <button className="btn btn-outline btn-sm" onClick={() => { setSelected(r); setInvStatus(r.investigation_status === 'None' ? 'Flagged for Review' : r.investigation_status); setRemarks(r.investigation_remarks || ''); }}>
                      Investigate
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Fare Review: ${selected?.booking_id || ''}`}
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setSelected(null)}>Cancel</button>
            <button className="btn btn-navy" onClick={saveFlag}>Save Remarks</button>
          </>
        }
      >
        {selected && (
          <div>
            {selected.anomaly_reason && <Alert type="warning">{selected.anomaly_reason}</Alert>}
            <div className="form-group" style={{ marginBottom: 12 }}>
              <label className="form-label">Investigation Status</label>
              <select className="form-select" value={invStatus} onChange={(e) => setInvStatus(e.target.value)}>
                <option>Flagged for Review</option>
                <option>Under Investigation</option>
                <option>Cleared</option>
                <option>Action Recorded</option>
                <option>None</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Officer Investigation Remarks</label>
              <textarea className="form-textarea" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Record findings (route detour, passenger confirmation, etc.)" />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

/* ---------------- Module 6: Complaint Management ---------------- */
function PoliceComplaintsView() {
  const { notify } = useAuth();
  const [complaints, setComplaints] = useState([]);
  const [categories, setCategories] = useState([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({ status: 'Under Review', official_response: '', resolution_details: '' });

  const load = useCallback(async () => {
    try {
      const p = new URLSearchParams();
      if (q) p.set('q', q);
      if (category) p.set('category', category);
      if (status) p.set('status', status);
      const [c, cats] = await Promise.all([apiFetch(`/complaints?${p}`), apiFetch('/complaints/categories')]);
      setComplaints(c);
      setCategories(cats);
    } catch (e) {
      notify(e.message, 'error');
    }
  }, [notify, q, category, status]);

  useEffect(() => {
    load();
  }, [load]);

  const update = async () => {
    try {
      await apiFetch(`/complaints/${selected.complaint_id}`, { method: 'PUT', body: form });
      notify(`Complaint ${selected.complaint_id} updated to ${form.status}.`, 'success');
      setSelected(null);
      load();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  return (
    <div className="card">
      <div className="toolbar">
        <div className="search-box">
          <Search size={16} />
          <input className="form-input" placeholder="Search complaint ID, passenger, booking..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="form-select" style={{ width: 200 }} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="form-select" style={{ width: 160 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Open</option>
          <option>Under Review</option>
          <option>Resolved</option>
          <option>Rejected</option>
        </select>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Complaint ID</th><th>Category</th><th>Passenger</th><th>Booking</th><th>Assigned</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {complaints.map((c) => (
              <tr key={c.complaint_id}>
                <td><b>{c.complaint_id}</b><span className="td-sub">{formatDateTime(c.created_at)}</span></td>
                <td>{c.category}</td>
                <td>{c.passenger_name}<span className="td-sub">{c.passenger_phone}</span></td>
                <td>{c.booking_id || '—'}</td>
                <td>{c.assigned_to || 'Unassigned'}</td>
                <td><StatusBadge status={c.status} /></td>
                <td>
                  <button className="btn btn-navy btn-sm" onClick={() => {
                    setSelected(c);
                    setForm({ status: c.status, official_response: c.official_response || '', resolution_details: c.resolution_details || '' });
                  }}>Manage</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Complaint ${selected?.complaint_id || ''}`}
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setSelected(null)}>Close</button>
            <button className="btn btn-primary" onClick={update}>Update Complaint</button>
          </>
        }
      >
        {selected && (
          <div>
            <div className="fare-box" style={{ marginBottom: 14 }}>
              <div className="fare-row"><span>Passenger</span><b>{selected.passenger_name} ({selected.passenger_phone})</b></div>
              <div className="fare-row"><span>Category</span><b>{selected.category}</b></div>
              <div className="fare-row"><span>Linked Booking</span><b>{selected.booking_id || 'None'}</b></div>
              {selected.driver_name && <div className="fare-row"><span>Driver / Vehicle</span><b>{selected.driver_name} ({selected.vehicle_registration || '—'})</b></div>}
            </div>
            <p style={{ fontSize: 13.5, background: '#f8fafc', padding: 12, borderRadius: 8 }}>{selected.description}</p>
            {selected.evidence_url && (
              <a href={authFileUrl(selected.evidence_url)} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm" style={{ marginBottom: 14 }}>
                <Eye size={14} /> View Uploaded Evidence
              </a>
            )}
            <div className="form-group" style={{ marginBottom: 12 }}>
              <label className="form-label">Update Status</label>
              <select className="form-select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option>Open</option>
                <option>Under Review</option>
                <option>Resolved</option>
                <option>Rejected</option>
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 12 }}>
              <label className="form-label">Official Response (visible to passenger)</label>
              <textarea className="form-textarea" rows={3} value={form.official_response} onChange={(e) => setForm({ ...form, official_response: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Resolution Details</label>
              <textarea className="form-textarea" rows={2} value={form.resolution_details} onChange={(e) => setForm({ ...form, resolution_details: e.target.value })} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ---------------- Module 7: Reports & Exports ---------------- */
const REPORT_TYPES = [
  { id: 'drivers', label: 'Driver Registration Report', desc: 'All registered drivers, licences, verification & ratings.' },
  { id: 'vehicles', label: 'Vehicle Registration Report', desc: 'Vehicle records, expiry dates, and compliance alerts.' },
  { id: 'rides', label: 'Ride Monitoring Report', desc: 'All bookings, routes, estimated vs final fares & statuses.' },
  { id: 'complaints', label: 'Complaint & Grievance Report', desc: 'All submitted grievances, assignments & resolutions.' },
  { id: 'fare_monitoring', label: 'Fare Monitoring Report', desc: 'Completed ride fare comparisons & manual review flags.' },
  { id: 'monthly_stats', label: 'Monthly Statistics Report', desc: 'Month-by-month aggregated rides, complaints & demo revenue.' },
];

function ReportsView() {
  const { notify } = useAuth();
  const [preview, setPreview] = useState(null);

  const exportFile = async (type, fmt) => {
    try {
      await downloadAuthorizedFile(`/police/reports/${type}?format=${fmt}`, `autoride_${type}.${fmt}`);
      notify(`Downloaded ${type} report (${fmt.toUpperCase()}).`, 'success');
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const viewPreview = async (type) => {
    try {
      setPreview(await apiFetch(`/police/reports/${type}?format=json`));
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  return (
    <>
      <div className="grid-3" style={{ marginBottom: 20 }}>
        {REPORT_TYPES.map((r) => (
          <div className="card" key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <FileSpreadsheet size={24} color="#0b868a" />
            <h3 style={{ fontSize: 16 }}>{r.label}</h3>
            <p style={{ margin: 0, fontSize: 13, color: '#64748b', flex: 1 }}>{r.desc}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 6 }}>
              <button className="btn btn-outline btn-sm" onClick={() => viewPreview(r.id)}>Preview</button>
              <button className="btn btn-primary btn-sm" onClick={() => exportFile(r.id, 'csv')}><Download size={14} /> CSV</button>
              <button className="btn btn-navy btn-sm" onClick={() => exportFile(r.id, 'pdf')}><Download size={14} /> PDF</button>
            </div>
          </div>
        ))}
      </div>

      {preview && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{preview.title}</h3>
              <p className="card-subtitle">{preview.subtitle}</p>
            </div>
            <button className="btn btn-outline btn-sm" onClick={() => setPreview(null)}>Close Preview</button>
          </div>
          {preview.summary?.length > 0 && (
            <Alert type="teal">{preview.summary.join(' · ')}</Alert>
          )}
          <div className="table-wrap">
            <table>
              <thead><tr>{preview.headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {preview.rows.map((row, idx) => (
                  <tr key={idx}>{row.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- Module 8: Admin Management ---------------- */
function AdminManagementView() {
  const { user, notify } = useAuth();
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [fare, setFare] = useState(null);
  const [logs, setLogs] = useState([]);
  const [officerForm, setOfficerForm] = useState({ name: '', email: '', phone: '', role: 'police', department: 'Traffic Police', designation: 'Monitoring Officer', password: '' });

  const load = useCallback(async () => {
    try {
      const [u, f, l] = await Promise.all([
        apiFetch('/police/admin/users'),
        apiFetch('/police/admin/fare-settings'),
        apiFetch('/police/admin/audit-logs'),
      ]);
      setUsers(u);
      setFare(f);
      setLogs(l);
    } catch (e) {
      notify(e.message, 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleActive = async (target) => {
    try {
      await apiFetch(`/police/admin/users/${target.id}/status`, {
        method: 'PUT',
        body: { is_active: !target.is_active },
      });
      notify(`Account ${!target.is_active ? 'activated' : 'deactivated'}.`, 'success');
      load();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const createOfficer = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/police/admin/officers', { method: 'POST', body: officerForm });
      notify('Authorised officer account created!', 'success');
      setOfficerForm({ name: '', email: '', phone: '', role: 'police', department: 'Traffic Police', designation: 'Monitoring Officer', password: '' });
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const saveFare = async (e) => {
    e.preventDefault();
    try {
      const updated = await apiFetch('/police/admin/fare-settings', {
        method: 'PUT',
        body: {
          base_fare: fare.base_fare,
          per_km_rate: fare.per_km_rate,
          minimum_fare: fare.minimum_fare,
          night_multiplier: fare.night_multiplier,
          fare_anomaly_percent: fare.fare_anomaly_percent,
          fare_anomaly_flat: fare.fare_anomaly_flat,
          auto_expiry_warning_days: fare.auto_expiry_warning_days,
          demo_disclaimer: fare.demo_disclaimer,
        },
      });
      setFare(updated);
      notify('Demonstration fare settings updated!', 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {[
          ['users', 'User Accounts'],
          ['fares', 'Demo Fare Settings'],
          ['logs', 'Audit Logs'],
          ['security', 'My Password'],
        ].map(([id, label]) => (
          <button key={id} className={`btn btn-sm ${tab === id ? 'btn-navy' : 'btn-outline'}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === 'users' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {user?.role === 'admin' && (
            <div className="card">
              <div className="card-header"><h3 className="card-title">Create Authorised Police / Admin Account</h3></div>
              <form onSubmit={createOfficer} className="form-grid">
                <div className="form-group"><label className="form-label">Full Name *</label><input className="form-input" required value={officerForm.name} onChange={(e) => setOfficerForm({ ...officerForm, name: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Email *</label><input type="email" className="form-input" required value={officerForm.email} onChange={(e) => setOfficerForm({ ...officerForm, email: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Phone *</label><input className="form-input" required value={officerForm.phone} onChange={(e) => setOfficerForm({ ...officerForm, phone: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Role</label><select className="form-select" value={officerForm.role} onChange={(e) => setOfficerForm({ ...officerForm, role: e.target.value })}><option value="police">Traffic Police</option><option value="admin">Administrator</option></select></div>
                <div className="form-group"><label className="form-label">Department</label><input className="form-input" value={officerForm.department} onChange={(e) => setOfficerForm({ ...officerForm, department: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Temporary Password *</label><input type="password" minLength={6} className="form-input" required value={officerForm.password} onChange={(e) => setOfficerForm({ ...officerForm, password: e.target.value })} /></div>
                <div className="form-group full"><button className="btn btn-primary">Provision Account</button></div>
              </form>
            </div>
          )}

          <div className="card">
            <div className="card-header"><h3 className="card-title">All Registered Accounts ({users.length})</h3></div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Name</th><th>Email / Phone</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td><b>{u.name}</b></td>
                      <td>{u.email}<span className="td-sub">{u.phone}</span></td>
                      <td><span className="badge badge-teal">{u.role}</span></td>
                      <td><StatusBadge status={u.is_active ? 'Active' : 'Inactive'} /></td>
                      <td>
                        {u.id !== user?.id && (user?.role === 'admin' || !['admin', 'police'].includes(u.role)) ? (
                          <button className={`btn btn-sm ${u.is_active ? 'btn-danger' : 'btn-success'}`} onClick={() => toggleActive(u)}>
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        ) : <span style={{ fontSize: 12, color: '#94a3b8' }}>Protected</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'fares' && fare && (
        <div className="card" style={{ maxWidth: 760 }}>
          <div className="card-header">
            <div>
              <h3 className="card-title">Configure Demonstration Fare Rates</h3>
              <p className="card-subtitle">All rates are strictly demonstration values — not official government fares.</p>
            </div>
          </div>
          <form onSubmit={saveFare} className="form-grid">
            <div className="form-group"><label className="form-label">Base Fare (INR)</label><input type="number" step="0.5" className="form-input" value={fare.base_fare} onChange={(e) => setFare({ ...fare, base_fare: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Per-km Rate (INR)</label><input type="number" step="0.5" className="form-input" value={fare.per_km_rate} onChange={(e) => setFare({ ...fare, per_km_rate: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Minimum Fare (INR)</label><input type="number" step="0.5" className="form-input" value={fare.minimum_fare} onChange={(e) => setFare({ ...fare, minimum_fare: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Night Multiplier</label><input type="number" step="0.05" className="form-input" value={fare.night_multiplier} onChange={(e) => setFare({ ...fare, night_multiplier: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Fare Review Threshold (%)</label><input type="number" className="form-input" value={fare.fare_anomaly_percent} onChange={(e) => setFare({ ...fare, fare_anomaly_percent: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Fare Review Threshold (INR)</label><input type="number" className="form-input" value={fare.fare_anomaly_flat} onChange={(e) => setFare({ ...fare, fare_anomaly_flat: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Expiry Warning Window (days)</label><input type="number" className="form-input" value={fare.auto_expiry_warning_days} onChange={(e) => setFare({ ...fare, auto_expiry_warning_days: e.target.value })} /></div>
            <div className="form-group full"><label className="form-label">Demo Disclaimer Text</label><textarea className="form-textarea" rows={2} value={fare.demo_disclaimer || ''} onChange={(e) => setFare({ ...fare, demo_disclaimer: e.target.value })} /></div>
            <div className="form-group full"><button className="btn btn-primary">Save Fare Configuration</button></div>
          </form>
        </div>
      )}

      {tab === 'logs' && (
        <div className="card">
          <div className="card-header"><h3 className="card-title">System Audit Logs (Latest {logs.length})</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.audit_id}>
                    <td>{formatDateTime(l.created_at)}</td>
                    <td><b>{l.actor_email}</b><span className="td-sub">{l.actor_role}</span></td>
                    <td><span className="badge badge-info">{l.action}</span></td>
                    <td>{l.entity_type} · {l.entity_id || '—'}</td>
                    <td style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{JSON.stringify(l.details || {})}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'security' && <div style={{ maxWidth: 620 }}><ChangePasswordCard /></div>}
    </>
  );
}
