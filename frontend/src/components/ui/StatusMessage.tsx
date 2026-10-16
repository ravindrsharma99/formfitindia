import { classNames } from "../../utils/format";

type StatusTone = "info" | "error" | "success";

interface StatusMessageProps {
  tone?: StatusTone;
  children: React.ReactNode;
  role?: "status" | "alert";
}

export function StatusMessage({ tone = "info", children, role }: StatusMessageProps) {
  const icon = tone === "error" ? "⚠️" : tone === "success" ? "✅" : "ℹ️";
  return (
    <div
      className={classNames("status", `status--${tone}`)}
      role={role ?? (tone === "error" ? "alert" : "status")}
      aria-live={tone === "error" ? "assertive" : "polite"}
    >
      <span aria-hidden="true">{icon}</span>
      <span>{children}</span>
    </div>
  );
}
