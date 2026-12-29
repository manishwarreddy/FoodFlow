import { ArrowLeft, BadgeCheck, Mail, UserRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button, ErrorPanel, Field, LoadingBlock, PageTitle } from "../components/ui";
import { apiRequest } from "../lib/api";
import { useAuth } from "../lib/useAuth";
import { useToast } from "../lib/useToast";
import type { User } from "../types";

export function ProfilePage() {
  const { user, updateUser } = useAuth();
  const { notify } = useToast();
  const [profile, setProfile] = useState<User | null>(null);
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest<{ user: User }>("/users/profile")
      .then(({ user: fetched }) => {
        if (!active) return;
        setProfile(fetched);
        setName(fetched.name);
        setEmail(fetched.email);
        updateUser(fetched);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Profile could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [updateUser]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest<{ message: string; user: User }>(`/users/${user.id}`, {
        method: "PUT",
        body: JSON.stringify({ name, email }),
      });
      setProfile(result.user);
      updateUser(result.user);
      notify("Your profile has been updated.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Profile update failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="section-wrap profile-page">
      <Link className="back-link" to="/"><ArrowLeft size={16} /> Back to discovery</Link>
      <PageTitle eyebrow="YOUR FOODFLOW" title="A little about you." description="Keep your account details up to date." />
      {loading ? <LoadingBlock label="Loading profile" /> : error && !profile ? (
        <ErrorPanel message={error} />
      ) : (
        <div className="profile-layout">
          <aside className="profile-card">
            <span className="profile-avatar-large">{profile?.name.slice(0, 1).toUpperCase()}</span>
            <h2>{profile?.name}</h2>
            <span className="profile-role"><BadgeCheck size={15} /> {profile?.role === "admin" ? "Administrator" : "Customer account"}</span>
            <div className="profile-meta"><Mail size={15} /><span>{profile?.email}</span></div>
            <div className="profile-meta"><UserRound size={15} /><span>FoodFlow {profile?.role === "admin" ? "administrator" : "customer"} account</span></div>
            {profile?.role === "admin" && <Link className="button button-dark profile-studio-button" to="/dashboard">Open FoodFlow studio</Link>}
          </aside>
          <section className="profile-form-card">
            <div className="form-card-heading"><span className="eyebrow">ACCOUNT DETAILS</span><h2>Personal information</h2><p>These details are attached to your FoodFlow account.</p></div>
            {error && <div className="form-error" role="alert">{error}</div>}
            <form className="editor-form" onSubmit={submit}>
              <Field id="profile-name" label="Full name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required />
              <Field id="profile-email" label="Email address" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
              <div className="profile-form-footer"><span>Your role is managed by FoodFlow.</span><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button></div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
