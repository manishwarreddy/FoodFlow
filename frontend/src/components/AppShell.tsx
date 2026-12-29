import {
  ArrowUpRight,
  Leaf,
  Menu,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../lib/useAuth";
import { useCart } from "../lib/useCart";

const CURRENT_YEAR = new Date().getFullYear();

function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link className={`brand ${inverse ? "brand-inverse" : ""}`} to="/" aria-label="FoodFlow home">
      <span className="brand-mark"><Leaf size={18} strokeWidth={2.4} /></span>
      <span>food<span>flow</span></span>
    </Link>
  );
}

export function SiteLayout() {
  const { user, signOut } = useAuth();
  const { itemCount } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);

  const closeMenu = () => setMenuOpen(false);
  return (
    <div className="site-frame">
      <div className="announcement">
        <span>Good food travels farther when we share it.</span>
        <span className="announcement-dot">●</span>
        <span>Meet your neighborhood kitchens</span>
      </div>
      <header className="site-header">
        <div className="site-header-inner">
          <Brand />
          <nav className={`primary-nav ${menuOpen ? "nav-open" : ""}`} aria-label="Main navigation">
            <NavLink to="/" onClick={closeMenu} end>Discover</NavLink>
            <a href="/#how-it-works" onClick={closeMenu}>Our approach</a>
            {user?.role === "admin" && (
              <Link className="mobile-dashboard-link" to="/dashboard" onClick={closeMenu}>Studio</Link>
            )}
            {user?.role === "restaurant_owner" && (
              <Link className="mobile-dashboard-link" to="/owner" onClick={closeMenu}>Owner portal</Link>
            )}
            {user && (
              <>
                <Link className="mobile-dashboard-link" to="/orders" onClick={closeMenu}>My orders</Link>
                <Link className="mobile-dashboard-link" to="/profile" onClick={closeMenu}>My profile</Link>
              </>
            )}
            <div className="mobile-nav-actions">
              {user ? (
                <button type="button" className="text-action" onClick={() => { signOut(); closeMenu(); }}>
                  Sign out
                </button>
              ) : (
                <>
                  <Link to="/login" onClick={closeMenu}>Sign in</Link>
                  <Link className="button button-primary" to="/register" onClick={closeMenu}>Create account</Link>
                </>
              )}
            </div>
          </nav>
          <div className="header-actions">
            <Link to="/cart" className="bag-link" aria-label={`Your bag, ${itemCount} items`}>
              <ShoppingBag size={19} strokeWidth={1.8} />
              <span>Bag</span>
              {itemCount > 0 && <b>{itemCount}</b>}
            </Link>
            {user ? (
              <div className="header-user">
                {user.role === "admin" && <Link to="/dashboard" className="studio-link">Studio <ArrowUpRight size={14} /></Link>}
                {user.role === "restaurant_owner" && <Link to="/owner" className="studio-link">Owner portal <ArrowUpRight size={14} /></Link>}
                <Link to="/orders" className="sign-out-link">Orders</Link>
                <Link className="profile-link" to="/profile" aria-label="Open profile">
                  <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
                </Link>
                <button className="sign-out-link" type="button" onClick={signOut}>Sign out</button>
              </div>
            ) : (
              <Link className="button button-dark header-sign-in" to="/login">
                <UserRound size={16} /> Sign in
              </Link>
            )}
          </div>
          <button
            className="mobile-menu-toggle"
            type="button"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>
      <Outlet />
      <footer className="site-footer" id="how-it-works">
        <div className="footer-main">
          <div>
            <Brand inverse />
            <p>Good food, thoughtfully found.<br />A little more local. A lot more delicious.</p>
          </div>
          <div className="footer-links">
            <span className="eyebrow">Explore</span>
            <Link to="/">Restaurants</Link>
            <Link to="/cart">Your bag</Link>
          </div>
          <div className="footer-links">
            <span className="eyebrow">Your account</span>
            {user ? <Link to="/profile">Profile</Link> : <Link to="/login">Sign in</Link>}
            {user?.role === "admin" && <Link to="/dashboard">FoodFlow studio</Link>}
          </div>
          <div className="footer-note">
            <span className="footer-flourish">A table is better<br />when it’s shared.</span>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {CURRENT_YEAR} FoodFlow</span>
          <span>Made for the love of a good meal.</span>
        </div>
      </footer>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <main className="narrow-page">
      <p className="eyebrow">Page not found</p>
      <h1>This table is still empty.</h1>
      <p className="page-description">The link may have moved. Let’s find something good instead.</p>
      <Link className="button button-primary" to="/">Back to discovery</Link>
    </main>
  );
}
