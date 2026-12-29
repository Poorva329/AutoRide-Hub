import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { CarFront, LogOut, Menu, X, Bell, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authFileUrl } from '../api';

export default function PortalLayout({
  portalLabel,
  themeClass = '',
  navItems,
  pageTitle,
  eyebrow,
  unreadCount = 0,
  onRefresh,
  children,
}) {
  const { user, profile, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const initials = (user?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="portal-shell">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />
      <aside className={`sidebar ${themeClass} ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-mark">
            <CarFront size={22} />
          </span>
          <div>
            <b>AutoRide Hub</b>
            <small>{portalLabel}</small>
          </div>
          <button
            className="btn btn-ghost btn-sm menu-toggle"
            style={{ marginLeft: 'auto', color: '#fff' }}
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sidebar-section-label">Navigation</div>
        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.badge > 0 && <span className="nav-pill">{item.badge}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="avatar">
              {profile?.photo_url ? (
                <img src={authFileUrl(profile.photo_url)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                initials
              )}
            </div>
            <div className="sidebar-user-meta">
              <b>{user?.name}</b>
              <small>{user?.email}</small>
            </div>
          </div>
          <button className="btn btn-outline btn-sm btn-block" onClick={handleLogout} style={{ background: 'rgba(255,255,255,0.08)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}>
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </aside>

      <div className="portal-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="btn btn-outline btn-sm menu-toggle"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <div>
              <div className="topbar-eyebrow">{eyebrow || portalLabel}</div>
              <h1 className="topbar-title">{pageTitle}</h1>
            </div>
          </div>
          <div className="topbar-actions">
            {onRefresh && (
              <button className="btn btn-outline btn-sm" onClick={onRefresh}>
                <RefreshCw size={15} /> Refresh
              </button>
            )}
            {navItems.find((i) => i.key === 'notifications') && (
              <button
                className="btn btn-outline btn-sm"
                onClick={() => navigate(navItems.find((i) => i.key === 'notifications').to)}
                style={{ position: 'relative' }}
                aria-label="Notifications"
              >
                <Bell size={16} />
                {unreadCount > 0 && (
                  <span className="nav-pill" style={{ position: 'absolute', top: -6, right: -6, marginLeft: 0 }}>
                    {unreadCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </header>

        <main className="portal-content">{children}</main>

        <footer className="portal-footer">
          AutoRide Hub — Auto-Rickshaw &amp; Passenger Management System · Hackathon Demonstration Platform · Sample fare rates &amp; demo payments only
        </footer>
      </div>
    </div>
  );
}
