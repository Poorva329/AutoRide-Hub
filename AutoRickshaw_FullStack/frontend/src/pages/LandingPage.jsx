import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CarFront, UserCheck, ShieldCheck, MapPin, Calculator, CreditCard,
  AlertTriangle, BarChart3, Clock, FileCheck, CheckCircle2, ArrowRight,
  Database, Phone, Mail, Navigation,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';

export default function LandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [health, setHealth] = useState(null);

  useEffect(() => {
    apiFetch('/health')
      .then((d) => setHealth(d))
      .catch((err) => setHealth(err.data || { status: 'offline', database: { connected: false, error: err.message } }));
  }, []);

  const goDashboard = () => {
    if (!user) return;
    if (user.role === 'passenger') navigate('/passenger');
    else if (user.role === 'driver') navigate('/driver');
    else navigate('/police');
  };

  const features = [
    { icon: MapPin, title: 'GPS & Map-Based Booking', text: 'Pin pickup & drop on OpenStreetMap, use browser GPS, and calculate route distance with graceful offline fallback.' },
    { icon: Calculator, title: 'Transparent Demo Fares', text: 'Admin-configurable base rate, per-km rate, and night multiplier shown clearly before booking confirmation.' },
    { icon: CreditCard, title: 'Demo Prepaid Payments', text: 'Simulate successful or failed digital transactions with unique references, history, and printable receipts.' },
    { icon: FileCheck, title: 'Driver & Vehicle Verification', text: 'Digital submission records for licences, permits, insurance, fitness & PUC with automated expiry warnings.' },
    { icon: AlertTriangle, title: 'Grievance Redressal', text: 'Structured passenger complaints with optional photo evidence, tracking, and official Traffic Police responses.' },
    { icon: BarChart3, title: 'Police Monitoring & Exports', text: 'Live MongoDB KPIs, interactive analytics charts, fare anomaly review flags, and CSV/PDF report exports.' },
  ];

  const steps = [
    { num: '01', title: 'Sign In Securely', desc: 'Passengers and drivers register with hashed credentials. Traffic Police log in using admin-provisioned accounts.' },
    { num: '02', title: 'Book with Fare Clarity', desc: 'Passengers set pickup & destination on the map, review the demo fare breakdown, and generate a unique booking ID.' },
    { num: '03', title: 'Atomic Driver Dispatch', desc: 'Online verified drivers accept rides exclusively (preventing double-booking) and update live journey statuses.' },
    { num: '04', title: 'Police Oversight & Reports', desc: 'Authorised officers monitor rides, review documents, investigate flagged fare differences, and resolve grievances.' },
  ];

  const dbConnected = health?.database?.connected;

  return (
    <div>
      {/* Navbar */}
      <nav className="landing-nav">
        <div className="landing-nav-inner">
          <Link to="/" className="landing-brand">
            <span className="brand-mark"><CarFront size={22} /></span>
            <span>AutoRide <span style={{ color: '#0b868a' }}>Hub</span></span>
          </Link>
          <div className="landing-links">
            <a href="#home">Home</a>
            <a href="#about">About</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#features">Features</a>
            <a href="#portals">Portals</a>
            <a href="#contact">Contact</a>
          </div>
          <div className="landing-cta">
            {user ? (
              <button className="btn btn-primary btn-sm" onClick={goDashboard}>
                Open Dashboard <ArrowRight size={15} />
              </button>
            ) : (
              <a href="#portals" className="btn btn-navy btn-sm">
                Choose Portal <ArrowRight size={15} />
              </a>
            )}
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section id="home" className="hero">
        <div className="hero-inner">
          <div>
            <div className="hero-pill">
              <Database size={14} />
              {health === null
                ? 'Checking MongoDB API status...'
                : dbConnected
                  ? 'Live API & MongoDB Connected'
                  : 'MongoDB Setup Required (See Backend .env)'}
            </div>
            <h1>Safer, Transparent Auto-Rickshaw Mobility for Every City</h1>
            <p>
              AutoRide Hub connects Passengers, Auto-Rickshaw Drivers, and Traffic Police
              on one unified full-stack platform — replacing guesswork with transparent demo
              fare estimates, verified records, digital ride tracking, and organised grievance redressal.
            </p>
            <div className="hero-actions">
              <Link to="/register/passenger" className="btn btn-primary btn-lg">
                Book an Auto <ArrowRight size={18} />
              </Link>
              <Link to="/register/driver" className="btn btn-outline btn-lg" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.35)' }}>
                Register as Driver
              </Link>
              <Link to="/login/police" className="btn btn-outline btn-lg" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,0.28)' }}>
                Traffic Police Login
              </Link>
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-flow-item">
              <span className="hero-flow-icon"><Navigation size={20} /></span>
              <div>
                <b>1. Passenger Portal</b>
                <small>Map booking · Demo fares · Prepaid receipts · Tracking</small>
              </div>
            </div>
            <div className="hero-flow-item">
              <span className="hero-flow-icon" style={{ background: '#163a5f' }}><CarFront size={20} /></span>
              <div>
                <b>2. Auto Driver Portal</b>
                <small>Atomic ride requests · Vehicle docs · Earnings ledger</small>
              </div>
            </div>
            <div className="hero-flow-item">
              <span className="hero-flow-icon" style={{ background: '#076c70' }}><ShieldCheck size={20} /></span>
              <div>
                <b>3. Traffic Police / Admin Portal</b>
                <small>Verifications · Analytics · Fare review · CSV/PDF reports</small>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* About */}
      <section id="about" className="section alt">
        <div className="section-inner">
          <div className="grid-2" style={{ alignItems: 'center', gap: 40 }}>
            <div>
              <div className="section-eyebrow">About The Project</div>
              <h2 style={{ fontSize: 32, marginBottom: 14 }}>Built for PS-06: Modernising Urban Auto-Rickshaw Operations</h2>
              <p style={{ color: '#475569', fontSize: 15, lineHeight: 1.7 }}>
                Commuters often face unpredictable fares, limited accountability, and fragmented grievance channels,
                while Traffic Police lack centralised visibility into driver registrations, vehicle expiry alerts,
                and ride patterns. AutoRide Hub unifies all three stakeholders into a single role-secured web
                application backed by Python Flask and MongoDB Atlas.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 18 }}>
                {[
                  'Role-based access control protecting Passenger, Driver, and Police portals.',
                  'Demonstration fare formulas and simulated prepaid payments clearly labelled.',
                  'Atomic booking locks prevent two drivers from accepting the same ride.',
                ].map((pt) => (
                  <div key={pt} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, color: '#1e3a5f' }}>
                    <CheckCircle2 size={18} color="#0b868a" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{pt}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid-2" style={{ gap: 14 }}>
              <div className="card" style={{ background: '#effafa', borderColor: '#bfe7e7' }}>
                <Clock size={26} color="#0b868a" />
                <h3 style={{ marginTop: 12, fontSize: 20 }}>3 Portals</h3>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#475569' }}>Distinct workspaces for commuters, drivers, and enforcement officers.</p>
              </div>
              <div className="card" style={{ background: '#f1f5fb', borderColor: '#d0dced' }}>
                <Database size={26} color="#0f2b48" />
                <h3 style={{ marginTop: 12, fontSize: 20 }}>11 Collections</h3>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#475569' }}>Indexed MongoDB schema for users, rides, vehicles, payments &amp; audits.</p>
              </div>
              <div className="card" style={{ background: '#f1f5fb', borderColor: '#d0dced' }}>
                <ShieldCheck size={26} color="#0f2b48" />
                <h3 style={{ marginTop: 12, fontSize: 20 }}>RBAC Secured</h3>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#475569' }}>PBKDF2-SHA256 hashing, signed tokens &amp; protected uploads.</p>
              </div>
              <div className="card" style={{ background: '#effafa', borderColor: '#bfe7e7' }}>
                <BarChart3 size={26} color="#0b868a" />
                <h3 style={{ marginTop: 12, fontSize: 20 }}>CSV &amp; PDF</h3>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#475569' }}>Downloadable operational reports directly from live database records.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="section">
        <div className="section-inner">
          <div className="section-head">
            <div className="section-eyebrow">Workflow</div>
            <h2>How AutoRide Hub Works</h2>
            <p>End-to-end connected flow from booking request to Traffic Police oversight.</p>
          </div>
          <div className="grid-2" style={{ gap: 18 }}>
            {steps.map((s) => (
              <div className="step-card" key={s.num}>
                <div className="step-num">{s.num}</div>
                <h3 style={{ fontSize: 18, marginBottom: 8 }}>{s.title}</h3>
                <p style={{ margin: 0, color: '#5a6f86', fontSize: 13.5 }}>{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="section alt">
        <div className="section-inner">
          <div className="section-head">
            <div className="section-eyebrow">Key Capabilities</div>
            <h2>Built Like a Production Mobility System</h2>
            <p>Every action communicates with Flask REST APIs and persists in MongoDB.</p>
          </div>
          <div className="grid-3">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <div className="card" key={f.title}>
                  <div className="stat-icon" style={{ marginBottom: 14 }}>
                    <Icon size={20} />
                  </div>
                  <h3 style={{ fontSize: 16.5, marginBottom: 8 }}>{f.title}</h3>
                  <p style={{ margin: 0, fontSize: 13.5, color: '#5a6f86', lineHeight: 1.6 }}>{f.text}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Three Separate Login Portals */}
      <section id="portals" className="section">
        <div className="section-inner">
          <div className="section-head">
            <div className="section-eyebrow">Portal Access</div>
            <h2>Choose Your AutoRide Hub Portal</h2>
            <p>Strict role-based authentication ensures every user lands in their authorised workspace.</p>
          </div>
          <div className="grid-3">
            <div className="portal-card">
              <div className="portal-card-icon"><Navigation size={24} /></div>
              <h3 style={{ fontSize: 20 }}>Passenger Portal</h3>
              <p style={{ margin: 0, color: '#5a6f86', fontSize: 13.5 }}>Book rides on an interactive map, view demo fares, pay digitally, track autos, and submit feedback or grievances.</p>
              <ul>
                <li>GPS pickup &amp; OpenStreetMap routing</li>
                <li>Transparent demo fare breakdown</li>
                <li>Simulated prepaid payment receipts</li>
                <li>Complaint redressal &amp; 5-star ratings</li>
              </ul>
              <div className="portal-card-actions">
                <Link to="/login/passenger" className="btn btn-primary btn-sm">Passenger Login</Link>
                <Link to="/register/passenger" className="btn btn-outline btn-sm">Register</Link>
              </div>
            </div>

            <div className="portal-card">
              <div className="portal-card-icon navy"><UserCheck size={24} /></div>
              <h3 style={{ fontSize: 20 }}>Auto Driver Portal</h3>
              <p style={{ margin: 0, color: '#5a6f86', fontSize: 13.5 }}>Manage driver profile &amp; vehicles, go online/offline, accept exclusive rides, and track daily/monthly earnings.</p>
              <ul>
                <li>Licence &amp; vehicle document uploads</li>
                <li>Automated expiry warning alerts</li>
                <li>Atomic ride acceptance &amp; status updates</li>
                <li>Estimated vs collected earnings chart</li>
              </ul>
              <div className="portal-card-actions">
                <Link to="/login/driver" className="btn btn-navy btn-sm">Driver Login</Link>
                <Link to="/register/driver" className="btn btn-outline btn-sm">Register</Link>
              </div>
            </div>

            <div className="portal-card" style={{ borderColor: '#cbd5e1', background: '#fafcff' }}>
              <div className="portal-card-icon navy" style={{ background: '#0f2b48', color: '#fff' }}><ShieldCheck size={24} /></div>
              <h3 style={{ fontSize: 20 }}>Traffic Police / Admin</h3>
              <p style={{ margin: 0, color: '#5a6f86', fontSize: 13.5 }}>Centralised monitoring dashboard for authorised officers to verify drivers, review rides, fares, and complaints.</p>
              <ul>
                <li>Real-time KPIs &amp; 5 analytics charts</li>
                <li>Driver &amp; vehicle verification queue</li>
                <li>Fare anomaly flags for manual review</li>
                <li>CSV/PDF exports &amp; audit logs</li>
              </ul>
              <div className="portal-card-actions">
                <Link to="/login/police" className="btn btn-navy btn-sm">Authorised Officer Login</Link>
              </div>
              <small style={{ color: '#7e91a6', fontSize: 11.5 }}>Public registration is disabled for security. Accounts are provisioned by an administrator.</small>
            </div>
          </div>
        </div>
      </section>

      {/* Contact & Footer */}
      <footer id="contact" className="landing-footer">
        <div className="landing-footer-inner">
          <div>
            <div className="landing-brand" style={{ color: '#fff', marginBottom: 12 }}>
              <span className="brand-mark"><CarFront size={20} /></span>
              <span>AutoRide Hub</span>
            </div>
            <p style={{ fontSize: 13, lineHeight: 1.7, maxWidth: 380, margin: 0 }}>
              Full-stack Auto-Rickshaw &amp; Passenger Management System built for college hackathon demonstration.
              Note: Sample fare rates, demo prepaid payments, and manual verification flows are for demonstration only.
            </p>
          </div>
          <div>
            <h4>Portals</h4>
            <Link to="/login/passenger">Passenger Login</Link>
            <Link to="/register/passenger">Passenger Registration</Link>
            <Link to="/login/driver">Driver Login</Link>
            <Link to="/register/driver">Driver Registration</Link>
            <Link to="/login/police">Traffic Police Login</Link>
          </div>
          <div>
            <h4>Hackathon Desk</h4>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 13 }}>
              <Mail size={15} /> support@autoride.local
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 13 }}>
              <Phone size={15} /> +91 80 0000 0606 (Demo Helpdesk)
            </div>
            <div style={{ fontSize: 12, color: '#7fa1bc', marginTop: 12 }}>
              PS-06 · District Innovation Hackathon 2026
            </div>
          </div>
        </div>
        <div className="landing-footer-bottom">
          &copy; 2026 AutoRide Hub · Demonstration project using React, Vite, Flask &amp; MongoDB Atlas. Not affiliated with any government agency.
        </div>
      </footer>
    </div>
  );
}
