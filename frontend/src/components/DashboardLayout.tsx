import {
  ArrowLeft,
  BarChart3,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Package,
  Store,
  Tag,
  TrendingUp,
  Users,
  Utensils,
} from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../lib/useAuth";
import { Link } from "react-router-dom";

const dashboardLinks = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/dashboard/orders", label: "Orders", icon: Package },
  { to: "/dashboard/analytics", label: "Sales analytics", icon: TrendingUp },
  { to: "/dashboard/promotions", label: "Promotions", icon: Tag },
  { to: "/dashboard/restaurants", label: "Restaurants", icon: Store },
  { to: "/dashboard/menu", label: "Menu studio", icon: Utensils },
  { to: "/dashboard/customers", label: "Customers", icon: Users },
  { to: "/dashboard/reports", label: "Reports", icon: BarChart3 },
];

export function DashboardLayout() {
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
          <span><small>WORKSPACE</small><strong>FoodFlow studio</strong></span>
          <ChevronRight size={14} />
        </div>
        <nav className="dashboard-nav" aria-label="Admin workspace">
          <span className="sidebar-label">MANAGE</span>
          {dashboardLinks.map(({ to, label, icon: Icon, end }) => (
            <NavLink to={to} key={to} end={end} className={({ isActive }) => `dashboard-nav-link ${isActive ? "active" : ""}`}>
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <span className="avatar avatar-dark">{user?.name.slice(0, 1).toUpperCase()}</span>
            <div><strong>{user?.name}</strong><span>Administrator</span></div>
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
            <span className="topbar-kicker"><span className="online-dot" /> OPERATIONS</span>
            <span className="topbar-divider">/</span>
            <span>Good day, {user?.name.split(" ")[0]}</span>
          </div>
          <Link to="/" className="view-store-link">View storefront <ArrowLeft size={15} /></Link>
        </header>
        <div className="dashboard-content"><Outlet /></div>
        <footer className="dashboard-footer"><ClipboardList size={14} /> FoodFlow operations · Data from your live workspace</footer>
      </main>
    </div>
  );
}
