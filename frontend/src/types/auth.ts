export interface User {
  id: number;
  email: string;
  display_name: string | null;
  save_history: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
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
