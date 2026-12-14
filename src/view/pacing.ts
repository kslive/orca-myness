// The per-plugin read budget (120 messages in any 10 s) also covers the
// library, the other open panels and settings. Reuse credits across sessions.
export type Priority = "idle" | "hover" | "move" | "edge";
const spacing = { idle: 0, hover: 68, move: 28, edge: 0 };
const cost = 122;
export class Pacing {
  private at = -Infinity;
  private credits = 23;
  private last = -Infinity;
  private block = 0;
  wait(now: number, priority: Priority) {
    this.credits = Math.min(23, this.credits + Math.max(0, now - this.at) / cost);
    this.at = now;
    const reserve = priority === "edge" ? 0 : priority === "move" ? 3 : 6;
    const spacingMs = priority === "move" && this.credits < 10 ? 72 : spacing[priority];
    return Math.max(
      0,
      this.block - now,
      this.last + spacingMs - now,
      Math.ceil((1 + reserve - this.credits) * cost),
    );
  }
  spend(now: number) {
    this.last = now;
    --this.credits;
  }
  backoff(now: number, ms: number) {
    this.block = Math.max(this.block, now + ms);
    this.credits = Math.min(8, this.credits);
  }
}
