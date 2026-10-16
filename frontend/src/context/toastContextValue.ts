import { createContext } from "react";

export type ToastTone = "success" | "error" | "info";

export interface ToastOptions {
  /** Visual tone; defaults to "info". */
  tone?: ToastTone;
  /** Auto-dismiss delay in ms. Use 0 to keep it until dismissed. */
  duration?: number;
}

export interface ToastContextValue {
  /** Show a transient notification. */
  notify: (message: string, options?: ToastOptions) => void;
  /** Dismiss a notification by id. */
  dismiss: (id: number) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);
