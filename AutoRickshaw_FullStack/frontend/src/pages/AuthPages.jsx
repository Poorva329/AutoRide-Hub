import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CarFront, ShieldCheck, Navigation, UserCheck, ArrowLeft } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { Alert } from '../components/UI';

const PORTAL_META = {
  passenger: {
    title: 'Passenger Portal Login',
    subtitle: 'Book rides, inspect demo fares, pay digitally, and track your auto-rickshaw.',
    icon: Navigation,
    accent: 'btn-primary',
    registerLink: '/register/passenger',
    registerLabel: 'Create Passenger Account',
    asideTitle: 'Your everyday ride, made transparent.',
    asideText: 'Access map-based ride booking, printable demo receipts, live status updates, and structured grievance tracking.',
    redirect: '/passenger',
  },
  driver: {
    title: 'Auto Driver Portal Login',
    subtitle: 'Go online, accept ride requests, manage vehicle documents, and track earnings.',
    icon: UserCheck,
    accent: 'btn-navy',
    registerLink: '/register/driver',
    registerLabel: 'Register as Auto Driver',
    asideTitle: 'Empowering verified auto drivers.',
    asideText: 'Exclusive ride assignments prevent double-booking while keeping your vehicle renewal dates and earnings clear.',
    redirect: '/driver',
  },
  police: {
    title: 'Traffic Police / Admin Login',
    subtitle: 'Authorised personnel only. Accounts are provisioned by an administrator.',
    icon: ShieldCheck,
    accent: 'btn-navy',
    registerLink: null,
    asideTitle: 'Centralised city mobility oversight.',
    asideText: 'Review driver and vehicle records, monitor active journeys, investigate fare anomalies, and export CSV/PDF reports.',
    redirect: '/police',
  },
};

export function LoginPage({ portal = 'passenger' }) {
  const meta = PORTAL_META[portal] || PORTAL_META.passenger;
  const Icon = meta.icon;
  const { applySession, notify } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: { email, password, portal },
      });
      applySession(data);
      notify(`Welcome back, ${data.user.name}!`, 'success');
      navigate(meta.redirect, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-aside">
        <Link to="/" className="landing-brand" style={{ color: '#fff' }}>
          <span className="brand-mark"><CarFront size={22} /></span>
          <span>AutoRide Hub</span>
        </Link>
        <div>
          <span className="badge badge-teal" style={{ marginBottom: 12 }}>
            <Icon size={14} /> {portal.toUpperCase()} ACCESS
          </span>
          <h2>{meta.asideTitle}</h2>
          <p>{meta.asideText}</p>
        </div>
        <div style={{ fontSize: 12, color: '#a5c4df' }}>
          Secure role-based login · Protected API routes · MongoDB Atlas persistence
        </div>
      </div>

      <div className="auth-main">
        <div className="auth-card">
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 18 }}>
            <ArrowLeft size={15} /> Back to Home
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
            <span className="stat-icon navy"><Icon size={20} /></span>
            <h2 style={{ fontSize: 22 }}>{meta.title}</h2>
          </div>
          <p style={{ color: '#5a6f86', fontSize: 13.5, margin: '0 0 22px' }}>{meta.subtitle}</p>

          {error && <Alert type="danger">{error}</Alert>}

          {portal === 'police' && (
            <Alert type="warning">
              Public registration is disabled for Traffic Police / Admin accounts. Use an authorised account created by an administrator or via <code>python seed.py</code>.
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="form-grid">
            <div className="form-group full">
              <label className="form-label">Email Address</label>
              <input
                type="email"
                className="form-input"
                placeholder="name@example.com"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="form-group full">
              <label className="form-label">Password</label>
              <input
                type="password"
                className="form-input"
                placeholder="Enter your password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="form-group full">
              <button className={`btn ${meta.accent} btn-block btn-lg`} disabled={submitting}>
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>
            </div>
          </form>

          {meta.registerLink && (
            <p style={{ textAlign: 'center', marginTop: 20, fontSize: 13, color: '#5a6f86' }}>
              New here? <Link to={meta.registerLink} style={{ fontWeight: 600 }}>{meta.registerLabel}</Link>
            </p>
          )}

          <div style={{ borderTop: '1px solid #edf2f7', marginTop: 20, paddingTop: 14, display: 'flex', justifyContent: 'center', gap: 16, fontSize: 12 }}>
            {portal !== 'passenger' && <Link to="/login/passenger">Passenger Login</Link>}
            {portal !== 'driver' && <Link to="/login/driver">Driver Login</Link>}
            {portal !== 'police' && <Link to="/login/police">Police Login</Link>}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PassengerRegisterPage() {
  const { applySession, notify } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '', password: '', confirmPassword: '' });
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('name', form.name);
      fd.append('phone', form.phone);
      fd.append('email', form.email);
      fd.append('address', form.address);
      fd.append('password', form.password);
      if (photo) fd.append('photo', photo);

      const data = await apiFetch('/auth/register/passenger', { method: 'POST', body: fd });
      applySession(data);
      notify('Passenger account created successfully!', 'success');
      navigate('/passenger', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-aside">
        <Link to="/" className="landing-brand" style={{ color: '#fff' }}>
          <span className="brand-mark"><CarFront size={22} /></span>
          <span>AutoRide Hub</span>
        </Link>
        <div>
          <span className="badge badge-teal" style={{ marginBottom: 12 }}>PASSENGER REGISTRATION</span>
          <h2>Start booking transparent auto rides today.</h2>
          <p>Create your personal account to save booking history, view demo payment receipts, and raise grievances anytime.</p>
        </div>
        <div style={{ fontSize: 12, color: '#a5c4df' }}>Never share real sensitive data during hackathon demos.</div>
      </div>

      <div className="auth-main">
        <div className="auth-card" style={{ maxWidth: 560 }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 14 }}>
            <ArrowLeft size={15} /> Back to Home
          </Link>
          <h2 style={{ fontSize: 22, marginBottom: 6 }}>Create Passenger Account</h2>
          <p style={{ color: '#5a6f86', fontSize: 13, margin: '0 0 18px' }}>All fields are stored securely in MongoDB.</p>
          {error && <Alert type="danger">{error}</Alert>}
          <form onSubmit={handleSubmit} className="form-grid">
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Mobile Number *</label>
              <input type="tel" className="form-input" placeholder="98XXXXXXXX" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Email Address *</label>
              <input type="email" className="form-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Address (Optional)</label>
              <input className="form-input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Password *</label>
              <input type="password" className="form-input" minLength={6} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm Password *</label>
              <input type="password" className="form-input" minLength={6} required value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Profile Photo (Optional · PNG/JPG/WebP)</label>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="form-input" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
            </div>
            <div className="form-group full">
              <button className="btn btn-primary btn-block btn-lg" disabled={submitting}>
                {submitting ? 'Creating account...' : 'Register as Passenger'}
              </button>
            </div>
          </form>
          <p style={{ textAlign: 'center', marginTop: 16, fontSize: 13, color: '#5a6f86' }}>
            Already have an account? <Link to="/login/passenger" style={{ fontWeight: 600 }}>Sign In</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function DriverRegisterPage() {
  const { applySession, notify } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '', phone: '', email: '', address: '', license_number: '', password: '', confirmPassword: '',
  });
  const [photo, setPhoto] = useState(null);
  const [licenseDoc, setLicenseDoc] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (k !== 'confirmPassword') fd.append(k, v);
      });
      if (photo) fd.append('photo', photo);
      if (licenseDoc) fd.append('license_document', licenseDoc);

      const data = await apiFetch('/auth/register/driver', { method: 'POST', body: fd });
      applySession(data);
      notify('Driver registration submitted! Status: Pending Police Review.', 'success');
      navigate('/driver', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-aside">
        <Link to="/" className="landing-brand" style={{ color: '#fff' }}>
          <span className="brand-mark"><CarFront size={22} /></span>
          <span>AutoRide Hub</span>
        </Link>
        <div>
          <span className="badge badge-warning" style={{ marginBottom: 12 }}>DRIVER ONBOARDING</span>
          <h2>Register your auto-rickshaw account.</h2>
          <p>Submitted details receive a unique Driver ID and enter the Traffic Police manual review queue. No external government licence verification is claimed.</p>
        </div>
        <div style={{ fontSize: 12, color: '#a5c4df' }}>Use sample demo licence numbers for hackathon testing.</div>
      </div>

      <div className="auth-main">
        <div className="auth-card" style={{ maxWidth: 600 }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 14 }}>
            <ArrowLeft size={15} /> Back to Home
          </Link>
          <h2 style={{ fontSize: 22, marginBottom: 6 }}>Auto Driver Registration</h2>
          <p style={{ color: '#5a6f86', fontSize: 13, margin: '0 0 16px' }}>
            Status starts as <b>Pending</b> until reviewed by an authorised Traffic Police officer.
          </p>
          {error && <Alert type="danger">{error}</Alert>}
          <form onSubmit={handleSubmit} className="form-grid">
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Mobile Number *</label>
              <input type="tel" className="form-input" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Email Address *</label>
              <input type="email" className="form-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Driving Licence Number *</label>
              <input className="form-input" placeholder="e.g. KA03-2020-0012345" required value={form.license_number} onChange={(e) => setForm({ ...form, license_number: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Residential Address *</label>
              <input className="form-input" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Password *</label>
              <input type="password" className="form-input" minLength={6} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm Password *</label>
              <input type="password" className="form-input" minLength={6} required value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Profile Photo (Optional)</label>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="form-input" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
            </div>
            <div className="form-group">
              <label className="form-label">Licence Document (Optional · PNG/JPG/PDF)</label>
              <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="form-input" onChange={(e) => setLicenseDoc(e.target.files?.[0] || null)} />
            </div>
            <div className="form-group full">
              <button className="btn btn-navy btn-block btn-lg" disabled={submitting}>
                {submitting ? 'Submitting registration...' : 'Submit Driver Registration'}
              </button>
            </div>
          </form>
          <p style={{ textAlign: 'center', marginTop: 16, fontSize: 13, color: '#5a6f86' }}>
            Already registered? <Link to="/login/driver" style={{ fontWeight: 600 }}>Driver Sign In</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
