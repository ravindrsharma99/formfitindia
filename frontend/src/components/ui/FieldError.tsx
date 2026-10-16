interface FieldErrorProps {
  /** The error message, or null/undefined when the field is valid. */
  message?: string | null;
  /** Optional id so the control can reference it via aria-describedby. */
  id?: string;
}

/**
 * Inline validation message for a form field. Renders nothing when there is no
 * error. Announced to assistive tech via `role="alert"`.
 */
export function FieldError({ message, id }: FieldErrorProps) {
  if (!message) return null;
  return (
    <p className="field__error" id={id} role="alert">
      <span aria-hidden="true">⚠</span>
      <span>{message}</span>
    </p>
  );
}
