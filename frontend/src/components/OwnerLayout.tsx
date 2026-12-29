import {
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Package,
  Store,
  TrendingUp,
  Utensils,
} from "lucide-react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../lib/useAuth";

const ownerLinks = [
  { to: "/owner", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/owner/restaurants", label: "My restaurants", icon: Store },
  { to: "/owner/menu", label: "Menu studio", icon: Utensils },
  { to: "/owner/orders", label: "Orders", icon: Package },
  { to: "/owner/analytics", label: "Sales analytics", icon: TrendingUp },
];

export function OwnerLayout() {
  const { user, signOut } = useAuth();
  return (
    <div className="dashboard-shell">
      <aside className="dashboard-sidebar">
        <Link to="/" className="dashboard-brand">
          <span className="brand-mark"><Utensils size={18} /></span>
          <span>food<span>flow</span></span>
        </Link>
        <div className="sidebar-workspace">
          <span className="workspace-icon"><Store size={16} /></span>
          <span><small>OWNER PORTAL</small><strong>My kitchen</strong></span>
          <ChevronRight size={14} />
        </div>
        <nav className="dashboard-nav" aria-label="Restaurant owner workspace">
          <span className="sidebar-label">MANAGE</span>
          {ownerLinks.map(({ to, label, icon: Icon, end }) => (
            <NavLink to={to} key={to} end={end} className={({ isActive }) => `dashboard-nav-link ${isActive ? "active" : ""}`}>
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <span className="avatar avatar-dark">{user?.name.slice(0, 1).toUpperCase()}</span>
            <div><strong>{user?.name}</strong><span>Restaurant owner</span></div>
          </div>
          <button className="sidebar-bottom-link" type="button" onClick={signOut}>
            <LogOut size={17} /> Sign out
          </button>
          <Link to="/" className="sidebar-bottom-link"><ArrowLeft size={17} /> Back to FoodFlow</Link>
        </div>
      </aside>
      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <div>
            <span className="topbar-kicker"><span className="online-dot" /> OWNER WORKSPACE</span>
            <span className="topbar-divider">/</span>
            <span>Good day, {user?.name.split(" ")[0]}</span>
          </div>
          <Link to="/" className="view-store-link">View storefront <ArrowLeft size={15} /></Link>
        </header>
        <div className="dashboard-content"><Outlet /></div>
        <footer className="dashboard-footer"><ClipboardList size={14} /> FoodFlow Owner Portal · Only assigned restaurants are accessible</footer>
      </main>
    </div>
  );
}
