interface AdSlotProps {
  variant?: "leaderboard" | "rectangle";
  /** Short label describing where the slot sits, for analytics. */
  slot: string;
  label?: string;
}

/**
 * Reserved advertising space. Kept visually separate from controls and the
 * download area, and never overlay/interfering. Replace the inner markup with
 * your ad network's snippet when going live.
 */
export function AdSlot({ variant = "leaderboard", slot, label }: AdSlotProps) {
  return (
    <aside
      className={`ad-slot ad-slot--${variant}`}
      data-ad-slot={slot}
      aria-label="Advertisement"
    >
      <span>{label ?? "Advertisement"}</span>
    </aside>
  );
}
