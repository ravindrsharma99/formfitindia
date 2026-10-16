export interface User {
  id: number;
  email: string;
  display_name: string | null;
  save_history: boolean;
  email_verified: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface RegisterResponse extends TokenResponse {
  /** False when mail is not configured or delivery failed (sign-up still works). */
  email_verification_sent: boolean;
  /** True when the account must be confirmed before signing in again. */
  email_verification_required: boolean;
  /** Present only in local development, where no email is actually sent. */
  dev_token?: string | null;
}

export interface ResendVerificationResponse {
  message: string;
  delivered: boolean;
  dev_token?: string | null;
}

export interface VerifyEmailResponse {
  message: string;
  email: string;
  email_verified: boolean;
}

export interface HistoryItem {
  id: number;
  tool_id: string;
  status: string;
  original_filename: string | null;
  result_filename: string | null;
  result_size: number | null;
  error_message: string | null;
  downloadable: boolean;
  created_at: string;
  expires_at: string | null;
}

export interface HistoryList {
  items: HistoryItem[];
  total: number;
}
