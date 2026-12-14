import type { Input } from "../protocol.ts";
export type Position = { x: number; y: number };
const limit = (n: number) => Math.round(Math.max(0, Math.min(n, 1)) * 32766);
const mid = (a: Position, b: Position) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const difference = (a: Position, b: Position) => ({ x: a.x - b.x, y: a.y - b.y });
const plus = (a: Position, b: Position) => ({ x: a.x + b.x, y: a.y + b.y });

// Use Simulator's own mirrored fingers. Option sets the separation vector.
// Shift+Option translates both fingers without changing their separation.
// Only the two angles/points of this gesture are retained, never saved to storage.
export class DirectTouch {
  private contacts = new Map<number, Position>();
  private origin?: Position;
  private down = false;
  private two = false;
  private shift = false;
  private consumed = false;
  private width = 1;
  private height = 1;
  private previous = 0;
  private center = { x: 0, y: 0 };
  private half = { x: 0, y: 0 };
  private hold?: ReturnType<typeof setTimeout>;
  private timer?: ReturnType<typeof setTimeout>;
  private readonly emit: (v: Input) => void;
  constructor(send: (v: Input) => void) {
    this.emit = send;
  }
  has(id: number) {
    return this.contacts.has(id);
  }
  get paired() {
    return this.two;
  }
  private distance(p: Position) {
    return Math.hypot(p.x * this.width, p.y * this.height);
  }
  private point(p: Position, ms?: number) {
    if (ms === undefined) this.emit(["m", limit(p.x), limit(p.y)]);
    else this.emit(["p", limit(p.x), limit(p.y), Math.max(0, Math.min(20, Math.round(ms)))]);
  }
  private startOne() {
    clearTimeout(this.hold);
    if (this.down || !this.origin || this.contacts.size !== 1 || this.consumed) return;
    this.point(this.origin);
    this.emit(["b", 1, 1]);
    this.down = true;
    this.previous = performance.now();
  }
  private translate(on: boolean) {
    if (this.shift === on) return;
    this.shift = on;
    this.emit(["k", 16, on ? 1 : 0, on ? 5 : 4]);
  }
  private end() {
    clearTimeout(this.hold);
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.down) this.emit(["b", 1, 0]);
    if (this.two) {
      this.translate(false);
      this.emit(["k", 18, 0, 0]);
    }
    this.down = this.two = false;
    this.origin = undefined;
  }
  begin(id: number, p: Position, width: number, height: number) {
    if (this.has(id) || !width || !height) return;
    this.contacts.set(id, p);
    if (this.consumed) return;
    if (this.contacts.size === 1) {
      this.width = width;
      this.height = height;
      this.origin = p;
      // Preserve hold duration, allow a second simultaneous finger to land.
      this.hold = setTimeout(() => this.startOne(), 30);
      return;
    }
    this.end();
    if (this.contacts.size > 2) {
      this.consumed = true;
      return;
    }
    const [a, b] = this.contacts.values();
    this.center = mid(a, b);
    this.half = difference(a, this.center);
    // The toolbar is part of the window, outside the device. Estimate the
    // device center from the aspect ratio for both portrait and landscape.
    const anchor = { x: 0.5, y: 0.5 + Math.min(0.085, 0.036 * Math.max(1, width / height)) };
    const initial = plus(anchor, this.half);
    this.point(initial);
    this.emit(["k", 18, 1, 4]);
    // Let Simulator latch the initial separation, move the center with
    // Shift held and only then press. The link bounds pacing per gesture.
    this.point(initial, 16);
    this.point(initial, 16);
    if (this.distance(difference(anchor, this.center)) > 1.5) {
      this.translate(true);
      this.point(a, 16);
      this.point(a, 17);
      this.translate(false);
    }
    this.point(a, 12);
    this.emit(["b", 1, 1]);
    this.down = this.two = true;
    this.previous = performance.now();
  }
  private flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.down || this.consumed) return;
    const [a, b] = this.contacts.values();
    const now = performance.now(),
      dt = now - this.previous;
    if (!a) return;
    if (!this.two) {
      if (this.origin && this.distance(difference(a, this.origin)) < 0.7) return;
      this.point(a, dt);
      this.origin = a;
    } else {
      if (!b) return;
      const center = mid(a, b),
        half = difference(a, center);
      const pan = this.distance(difference(center, this.center)) >= 1.2;
      const spread = this.distance(difference(half, this.half)) >= 1.2;
      if (!pan && !spread) return;
      if (pan) {
        this.translate(true);
        this.point(plus(center, this.half), spread ? dt / 2 : dt);
        this.center = center;
      }
      if (spread) {
        this.translate(false);
        this.point(plus(this.center, half), pan ? dt / 2 : dt);
        this.half = half;
      }
    }
    this.previous = now;
  }
  move(id: number, p: Position) {
    if (!this.has(id) || this.consumed) return;
    this.contacts.set(id, p);
    if (!this.two && !this.down && this.origin && this.distance(difference(p, this.origin)) > 3)
      this.startOne();
    if (!this.down || this.timer !== undefined) return;
    // Merge the x/y updates from both fingers before deriving pan vs pinch.
    // Avoid a Shift toggle for each individual pointer event.
    this.timer = setTimeout(() => this.flush(), this.two ? 9 : 6);
  }
  lift(id: number, p?: Position) {
    if (!this.has(id)) return;
    if (!this.consumed) {
      if (p) this.contacts.set(id, p);
      if (!this.two && !this.down) this.startOne();
      this.flush();
      this.end();
    }
    this.contacts.delete(id);
    this.consumed = this.contacts.size > 0;
  }
  cancel() {
    clearTimeout(this.timer);
    clearTimeout(this.hold);
    this.timer = undefined;
    this.contacts.clear();
    this.down = this.shift = this.two = this.consumed = false;
    this.origin = undefined;
    // The owner clears its queue and issues a single Bridge reset on cancel.
  }
}
