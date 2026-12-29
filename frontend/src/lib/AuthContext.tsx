import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiRequest } from "./api";
import type { User } from "../types";
import { AuthContext } from "./AuthContextBase";

function getStoredUser(): User | null {
  try {
    const value = sessionStorage.getItem("foodflow.user");
    if (!value || !sessionStorage.getItem("foodflow.token")) return null;
    const user: unknown = JSON.parse(value);
    if (
      user &&
      typeof user === "object" &&
      "id" in user &&
      typeof user.id === "string" &&
      "name" in user &&
      typeof user.name === "string" &&
      "email" in user &&
      typeof user.email === "string" &&
      "role" in user &&
      (user.role === "admin" ||
        user.role === "restaurant_owner" ||
        user.role === "customer")
    ) {
      return user as User;
    }
  } catch {
    // Invalid session data is discarded below.
  }
  try {
    sessionStorage.removeItem("foodflow.user");
    sessionStorage.removeItem("foodflow.token");
  } catch {
    // Session state remains unauthenticated in memory.
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(getStoredUser);

  const signOut = useCallback(() => {
    try {
      sessionStorage.removeItem("foodflow.token");
      sessionStorage.removeItem("foodflow.user");
    } catch {
      // Signing out still clears the in-memory identity.
    }
    setUser(null);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await apiRequest<{
      token: string;
      user: User;
    }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    try {
      sessionStorage.setItem("foodflow.token", result.token);
      sessionStorage.setItem("foodflow.user", JSON.stringify(result.user));
    } catch {
      throw new Error("This browser cannot securely keep the login session for this tab.");
    }
    setUser(result.user);
    return result.user;
  }, []);

  const updateUser = useCallback((nextUser: User) => {
    try {
      sessionStorage.setItem("foodflow.user", JSON.stringify(nextUser));
    } catch {
      // Keep the current profile in memory for this view.
    }
    setUser(nextUser);
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => setUser(null);
    window.addEventListener("foodflow:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("foodflow:unauthorized", handleUnauthorized);
  }, []);

  const value = useMemo(
    () => ({ user, isAuthenticated: Boolean(user), signIn, updateUser, signOut }),
    [user, signIn, updateUser, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

