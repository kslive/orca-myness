// Only a native reply can report a Mac offline. The panel transport knows
// about Orca sessions and budgets, not the availability of the selected Mac.
export function panelError(value: unknown) {
  switch ((value as { code?: string } | null)?.code) {
    case "conflict":
      return "busy";
    case "timeout":
      return "timeout";
    case "rate_limited":
      return "slowDown";
    default:
      return "panelLost";
  }
}
export const temporary = (value: unknown) =>
  value === "panelLost" || value === "slowDown" || value === "timeout";
