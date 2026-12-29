import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Field } from "../components/ui";
import { ApiError, apiRequest } from "../lib/api";
import { useAuth } from "../lib/useAuth";
import { useToast } from "../lib/useToast";
import type { User } from "../types";

function AuthFrame({ children, title, subtitle, sideTitle, sideCopy }: {
  children: ReactNode;
  title: string;
  subtitle: string;
  sideTitle: ReactNode;
  sideCopy: string;
}) {
  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="auth-panel-inner">
          <Link to="/" className="back-link auth-back"><ArrowLeft size={16} /> Back to FoodFlow</Link>
          <div className="auth-heading">
            <span className="brand-mark auth-mark"><UserRound size={18} /></span>
            <p className="eyebrow">A SEAT AT THE TABLE</p>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          {children}
        </div>
      </section>
      <aside className="auth-story">
        <div className="auth-story-photo" />
        <div className="auth-story-overlay" />
        <div className="auth-story-copy">
          <span className="auth-story-label">THE FOODFLOW WAY</span>
          <h2>{sideTitle}</h2>
          <p>{sideCopy}</p>
          <span className="auth-story-mark">F<span>F</span></span>
        </div>
        <div className="auth-story-foot"><span>GOOD FOOD IS A GOOD PLACE TO START.</span><span>FOODFLOW · EST. FOR EVERYDAY</span></div>
      </aside>
    </main>
  );
}

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { notify } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const from = (location.state as { from?: string } | null)?.from;
  const registered = (location.state as { registered?: boolean } | null)?.registered;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const user = await signIn(email, password);
      notify("Welcome back.");
      navigate(
        from ||
          (user?.role === "admin"
            ? "/dashboard"
            : user?.role === "restaurant_owner"
              ? "/owner"
              : "/"),
        { replace: true },
      );
    } catch (submitError) {
      const message =
        submitError instanceof ApiError && submitError.status === 401
          ? "Those details don’t match an account. Try again."
          : submitError instanceof Error
            ? submitError.message
            : "Sign in failed.";
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame
      title="Welcome back."
      subtitle="Sign in to keep the good stuff flowing."
      sideTitle={<>Come hungry.<br />Leave happy.</>}
      sideCopy="Find the neighborhood kitchens that make ordinary days taste a little better."
    >
      {registered && <div className="form-success" role="status">Your account is ready. Sign in to continue.</div>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <form className="auth-form" onSubmit={submit}>
        <Field
          id="login-email"
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <label className="field" htmlFor="login-password">
          <span>Password</span>
          <span className="password-input">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </label>
        <button className="button button-dark auth-submit" type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"} <ArrowRight size={16} />
        </button>
      </form>
      <p className="auth-switch">New to FoodFlow? <Link to="/register">Create an account</Link></p>
      <p className="auth-security"><LockKeyhole size={13} /> Your sign-in is protected by your FoodFlow account.</p>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest<{ message: string; user: User }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      navigate("/login", { replace: true, state: { registered: true } });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Registration failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame
      title="Make yourself at home."
      subtitle="One account. Plenty of good things to find."
      sideTitle={<>There’s always<br />room for one more.</>}
      sideCopy="A better meal can be just around the corner. Let’s find yours."
    >
      {error && <div className="form-error" role="alert">{error}</div>}
      <form className="auth-form" onSubmit={submit}>
        <Field id="register-name" label="Your name" autoComplete="name" placeholder="How should we call you?" value={name} onChange={(event) => setName(event.target.value)} required />
        <Field id="register-email" label="Email address" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <Field id="register-password" label="Create a password" type="password" autoComplete="new-password" minLength={8} hint="At least 8 characters." placeholder="Make it a good one" value={password} onChange={(event) => setPassword(event.target.value)} required />
        <button className="button button-dark auth-submit" type="submit" disabled={busy}>
          {busy ? "Creating account…" : "Create account"} <ArrowRight size={16} />
        </button>
      </form>
      <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
      <p className="auth-security"><Mail size={13} /> We’ll use your email for your FoodFlow account.</p>
    </AuthFrame>
  );
}
