import { createContext } from "react";
import type { User } from "../types";

export interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  signIn: (email: string, password: string) => Promise<User>;
  updateUser: (user: User) => void;
  signOut: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
