import type { PictureBatch } from "./protocol.ts";
import { Latest } from "./pipe.ts";

// 200 posts per ten seconds across ALL panels, even after switching Macs.
// Leave headroom for scheduling jitter and keep base64 below 256 KiB.
const interval = 56;
const inlineLimit = 181_000;
let nextPost = 0;
export class Delivery {
  readonly images = new Latest();
  private timer?: ReturnType<typeof setTimeout>;
  private session: string;
  private post: (batch: PictureBatch) => void;
  private pumping = false;
  private pullLarge = false;
  private broken = false;
  private sent = 0;
  private seen = 0;

  constructor(session: string, post: (batch: PictureBatch) => void) {
    this.session = session;
    this.post = post;
  }
  reset() {
    this.cancel();
    this.images.reset();
  }
  private cancel() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pullLarge = false;
  }
  private ready() {
    if (
      !this.pumping ||
      this.broken ||
      !this.images.size ||
      this.timer !== undefined ||
      this.pullLarge ||
      this.sent - this.seen >= 9
    )
      return;
    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        if (!this.images.size) return;
        if (performance.now() < nextPost) return this.ready();
        nextPost = performance.now() + interval;
        // Large keyframes travel intact in one ordinary read response.
        this.pullLarge = this.images.size > inlineLimit;
        try {
          this.post({
            session: this.session,
            sequence: this.pullLarge ? this.sent : ++this.sent,
            frames: this.pullLarge ? [] : this.images.read(),
          });
        } catch {
          this.broken = true;
        }
      },
      Math.max(0, Math.ceil(nextPost - performance.now())),
    );
  }
  put(kind: number, stamp: number, body: Buffer) {
    if (!this.images.put(kind, stamp, body)) return false;
    this.ready();
    return true;
  }
  read(enabled: boolean, seen: number) {
    const start = !this.pumping;
    this.pumping = enabled && !this.broken;
    this.seen = Math.min(this.sent, Math.max(this.seen, seen));
    const drain = start || this.pullLarge || !this.pumping;
    if (drain) this.cancel();
    const frames = drain ? this.images.read() : [];
    if (frames.length) this.sent++;
    this.ready();
    return { push: this.pumping, sequence: this.sent, frames };
  }
}
