import { createContext } from "react";

import type {
  RegisterResponse,
  ResendVerificationResponse,
  User,
} from "../types/auth";

export interface ProfilePatch {
  display_name?: string | null;
  save_history?: boolean;
}

export interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (
    email: string,
    password: string,
    displayName?: string,
  ) => Promise<RegisterResponse>;
  /** Re-send the email-confirmation link to the signed-in user. */
  resendVerification: (email?: string) => Promise<ResendVerificationResponse>;
  logout: () => void;
  setSaveHistory: (enabled: boolean) => Promise<void>;
  /** Update the signed-in user's profile and refresh the cached user. */
  updateProfile: (patch: ProfilePatch) => Promise<void>;
  /** Change the signed-in user's password. */
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  refresh: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
