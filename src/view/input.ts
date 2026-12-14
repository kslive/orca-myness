import { DirectTouch } from "./touch.ts";
import type { Input } from "../protocol.ts";
export const byId = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const hotkeys: Array<[string, number, number]> = [
  ["esc", 27, 0],
  ["⇥", 9, 0],
  ["⌘", 91, 8],
  ["⌥", 18, 4],
  ["⇧", 16, 1],
  ["⌃", 17, 2],
  ["←", 37, 0],
  ["↑", 38, 0],
  ["↓", 40, 0],
  ["→", 39, 0],
];
const special: Record<string, number> = {
  MetaLeft: 91,
  MetaRight: 92,
  ShiftLeft: 16,
  ShiftRight: 16,
  AltLeft: 18,
  AltRight: 18,
  ControlLeft: 17,
  ControlRight: 17,
};
type Point = { x: number; y: number };
const center = (p: Point, q: Point) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
const length = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
const button = (e: PointerEvent) => [1, 2, 3][e.button] ?? 0;

export class Controller {
  private stage = byId("stage");
  private canvas = byId<HTMLCanvasElement>("screen");
  private field = byId<HTMLInputElement>("text");
  private scale = 1;
  private x = 0;
  private y = 0;
  private fitWidth = 1;
  private fitHeight = 1;
  private direct = new DirectTouch((event) => this.queue(event));
  private readonly contacts = new Map<number, HTMLElement>();
  private showContact(e: PointerEvent) {
    let ring = this.contacts.get(e.pointerId);
    if (!ring) {
      if (this.contacts.size >= 2) return;
      ring = document.createElement("i");
      ring.className = "touchPoint";
      ring.setAttribute("aria-hidden", "true");
      this.contacts.set(e.pointerId, ring);
      this.stage.append(ring);
    }
    const bounds = this.stage.getBoundingClientRect();
    ring.style.translate = e.clientX - bounds.left + "px " + (e.clientY - bounds.top) + "px";
  }
  private hideContact(id: number) {
    const ring = this.contacts.get(id);
    if (!ring) return;
    this.contacts.delete(id);
    ring.classList.add("lift");
    window.setTimeout(() => ring.remove(), 150);
  }
  private simulator = false;
  private android = false;
  private anchor?: Point;
  private hold?: number;
  private panOnly = false;
  private writable = false;
  private mouse = new Set<number>();
  private touches = new Map<number, Point>();
  private start: Point | undefined;
  private time = 0;
  private dragging = false;
  private scrollY = 0;
  private scrollX = 0;
  private mods = 0;
  private keys = new Set<number>();
  private events: Input[] = [];
  private vs = [0, 0];
  onAction: ((kind: Input[0]) => void) | undefined;
  private live = false;
  private queue(input: Input) {
    if (!this.live || !this.writable) return;
    if (this.events.length >= 88) {
      this.reset();
      return;
    }
    const last = this.events.at(-1);
    if (input[0] === "m" && last?.[0] === "m") this.events.pop();
    if (input[0] === "w" && last?.[0] === "w") {
      input[1] = clamp(input[1] + last[1], -3600, 3600);
      input[2] = clamp(input[2] + last[2], -3600, 3600);
      this.events.pop();
    }
    this.events.push(input);
    this.onAction?.(input[0] === "m" && this.dragging ? "p" : input[0]);
  }
  take(): Input[] {
    const batch = this.events.splice(0);
    // Time between RPCs has already elapsed. Retain the timing within a batch.
    if (batch[0]?.[0] === "p") batch[0][3] = this.direct.paired ? Math.min(batch[0][3], 8) : 0;
    return batch;
  }
  cancel() {
    this.reset();
  }
  private reset() {
    this.contacts.forEach((point) => point.remove());
    this.contacts.clear();
    this.direct.cancel();
    this.keys.clear();
    this.mouse.clear();
    this.touches.clear();
    this.endContact();
    this.scrollX = this.scrollY = 0;
    this.events = this.live && this.writable ? [["reset"]] : [];
    if (this.events.length) this.onAction?.("reset");
    this.mods = 0;
    this.modState();
  }
  disconnect() {
    this.onAction = undefined;
    this.live = this.writable = this.panOnly = this.simulator = this.android = false;
    this.reset();
    this.typing(false);
    this.field.value = "";
    this.scale = 1;
    this.x = this.y = 0;
    this.vs = [0, 0];
    byId("fit").textContent = "100%";
    this.enableButtons(false);
  }
  configure(sim: boolean, allowed: boolean, android = false) {
    if (this.simulator !== sim || this.writable !== allowed || this.android !== android) {
      this.android = android;
      this.reset();
      this.writable = allowed;
      this.simulator = sim;
      this.panOnly = !allowed;
      if (!allowed) this.typing(false);
      this.enableButtons(this.live);
    }
  }
  setPan(enabled: boolean) {
    this.reset();
    this.panOnly = enabled || !this.writable;
  }
  get isPan() {
    return this.panOnly;
  }
  shortcut(key: number, mods = 0) {
    if (!this.live || !this.writable) return;
    this.reset();
    this.mods = mods;
    this.tap(key);
    this.canvas.focus({ preventScroll: true });
  }
  frame() {
    if (!this.live) {
      this.live = true;
      this.canvas.hidden = false;
      this.enableButtons(true);
    }
    if (this.canvas.width !== this.vs[0] || this.canvas.height !== this.vs[1]) {
      this.vs = [this.canvas.width, this.canvas.height];
      this.layout();
    }
  }
  private enableButtons(value: boolean) {
    for (const id of ["less", "more", "fit", "secondary", "keyboard"])
      byId<HTMLButtonElement>(id).disabled =
        !value || (!this.writable && ["keyboard", "secondary"].includes(id));
  }
  private layout() {
    const { clientWidth: w, clientHeight: h } = this.stage;
    if (!w || !h || !this.live) return;
    const scale = Math.min(w / this.canvas.width, h / this.canvas.height);
    this.fitWidth = this.canvas.width * scale;
    this.fitHeight = this.canvas.height * scale;
    const width = this.fitWidth * this.scale;
    const height = this.fitHeight * this.scale;
    const ax = Math.max(0, (width - w) / 2),
      ay = Math.max(0, (height - h) / 2);
    this.x = clamp(this.x, -ax, ax);
    this.y = clamp(this.y, -ay, ay);
    this.canvas.style.width = width + "px";
    this.canvas.style.height = height + "px";
    this.canvas.style.transform =
      "translate3d(" + ((w - width) / 2 + this.x) + "px," + ((h - height) / 2 + this.y) + "px,0)";
    byId("fit").textContent = Math.round(100 * this.scale) + "%";
  }
  private zoom(z: number, p?: Point) {
    const current = this.scale;
    this.scale = clamp(z, 1, 6);
    const r = this.stage.getBoundingClientRect();
    const dx = p ? p.x - r.left - r.width / 2 : 0;
    const dy = p ? p.y - r.top - r.height / 2 : 0;
    this.x = dx - ((dx - this.x) * this.scale) / current;
    this.y = dy - ((dy - this.y) * this.scale) / current;
    this.layout();
  }
  private normalized({ x, y }: Point, drag = false) {
    const r = this.canvas.getBoundingClientRect();
    if (
      !r.width ||
      !r.height ||
      (!drag && (x < r.left || x > r.right || y < r.top || y > r.bottom))
    )
      return;
    return { x: clamp((x - r.left) / r.width, 0, 1), y: clamp((y - r.top) / r.height, 0, 1) };
  }
  private position(p: Point) {
    this.queue(["m", Math.round(32766 * p.x), Math.round(32766 * p.y)]);
  }
  private move(p: Point, drag = false) {
    const point = this.normalized(p, drag);
    if (!point) return false;
    this.position(point);
    return true;
  }
  private endContact() {
    window.clearTimeout(this.hold);
    this.hold = undefined;
    this.anchor = this.start = undefined;
    this.dragging = false;
  }
  private pressContact() {
    if (!this.anchor || this.dragging || this.panOnly || this.touches.size !== 1) return;
    this.dragging = true;
    // Keep the intended position and press in the same request. A hover
    // update from a trackpad or a dropped poll must not redirect a tap.
    this.position(this.anchor);
    this.queue(["b", 1, 1]);
  }
  private scroll(y: number, x: number) {
    this.scrollY += clamp(y, -3600, 3600);
    this.scrollX += clamp(x, -3600, 3600);
    const dy = Math.trunc(this.scrollY),
      dx = Math.trunc(this.scrollX);
    if (dy || dx) {
      this.queue(["w", dy, dx]);
      this.scrollY -= dy;
      this.scrollX -= dx;
    }
  }
  private click(b: number) {
    this.queue(["b", b, 1]);
    this.queue(["b", b, 0]);
  }
  private down(e: PointerEvent) {
    if (!this.live) return;
    const p = { x: e.clientX, y: e.clientY };
    const s = this.stage;
    const point = this.normalized(p);
    if (!point) return;
    if (e.pointerType === "touch") {
      if (this.mouse.size) return;
    } else if (!button(e) || this.touches.size || this.contacts.size) return;
    try {
      s.setPointerCapture(e.pointerId);
    } catch {
      return;
    }
    if (e.pointerType === "touch" && this.simulator && !this.panOnly) {
      const size = this.canvas.getBoundingClientRect();
      this.showContact(e);
      this.direct.begin(e.pointerId, point, size.width, size.height);
      e.preventDefault();
      return;
    }
    if (e.pointerType === "touch") {
      if (this.android && !this.panOnly) this.showContact(e);
      this.touches.set(e.pointerId, p);
      if (this.touches.size === 1) {
        this.start = p;
        this.anchor = point;
        this.time = Date.now();
        // Let two fingers start a local zoom. A held Android touch is
        // a real primary press, never the desktop secondary-click shortcut.
        if (this.android && !this.panOnly)
          this.hold = window.setTimeout(() => this.pressContact(), 50);
      } else {
        if (this.dragging) this.queue(["b", 1, 0]);
        this.endContact();
      }
    } else {
      this.mouse.add(e.pointerId);
      this.move(p);
      this.canvas.focus({ preventScroll: true });
      this.queue(["b", button(e), 1]);
    }
    e.preventDefault();
  }
  private motion(e: PointerEvent) {
    if (!this.live) return;
    const p = { x: e.clientX, y: e.clientY };
    if (e.pointerType !== "touch") {
      if (this.touches.size || this.contacts.size) return;
      this.move(p, e.buttons !== 0);
      return;
    }
    if (this.direct.has(e.pointerId)) {
      this.showContact(e);
      const q = this.normalized(p, true);
      if (q) this.direct.move(e.pointerId, q);
      return;
    }
    const from = this.touches.get(e.pointerId);
    if (!from) return;
    if (this.android && !this.panOnly) this.showContact(e);
    this.touches.set(e.pointerId, p);
    if (this.touches.size === 2) {
      const other = Array.from(this.touches.values()).find((item) => item !== p)!;
      const before = length(from, other),
        after = length(p, other);
      const here = center(p, other),
        was = center(from, other);
      if (before > 12 && after > 12 && (this.scale > 1 || after - before > 1.3)) {
        this.zoom((this.scale * after) / before, here);
      }
      if (this.scale > 1) {
        this.x += here.x - was.x;
        this.y += here.y - was.y;
        this.layout();
      } else if (!this.panOnly) this.scroll((here.y - was.y) * 3, (was.x - here.x) * 3);
      return;
    }
    if (!this.start) return;
    if (this.panOnly) {
      this.x += p.x - from.x;
      this.y += p.y - from.y;
      this.layout();
      return;
    }
    if (!this.dragging && length(p, this.start) > 5) this.pressContact();
    if (this.dragging) this.move(p, true);
  }
  private up(e: PointerEvent) {
    if (!this.live) return;
    if (e.pointerType === "touch") {
      if (this.direct.has(e.pointerId)) {
        this.hideContact(e.pointerId);
        this.direct.lift(e.pointerId, this.normalized({ x: e.clientX, y: e.clientY }, true));
        return;
      }
      if (!this.touches.delete(e.pointerId)) return;
      this.hideContact(e.pointerId);
      if (this.anchor && !this.panOnly) {
        if (this.dragging) {
          this.move({ x: e.clientX, y: e.clientY }, true);
          this.queue(["b", 1, 0]);
        } else {
          this.position(this.anchor);
          this.click(!this.android && Date.now() - this.time >= 520 ? 3 : 1);
        }
      }
      this.endContact();
    } else if (button(e) && this.mouse.delete(e.pointerId)) {
      this.move({ x: e.clientX, y: e.clientY }, true);
      this.queue(["b", button(e), 0]);
    }
  }
  private modState() {
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-mod]"))
      b.setAttribute("aria-pressed", String(!!(this.mods & Number(b.dataset.mod))));
  }
  private tap(key: number) {
    const on = hotkeys.filter((h) => this.mods & h[2]);
    for (const [, code] of on) this.queue(["k", code, 1, this.mods]);
    this.queue(["k", key, 1, this.mods]);
    this.queue(["k", key, 0, this.mods]);
    for (const [, code, flag] of on.reverse()) {
      this.mods &= ~flag;
      this.queue(["k", code, 0, this.mods]);
    }
    this.mods = 0;
    this.modState();
  }
  private write() {
    const txt = this.field.value;
    if (this.mods && /^[a-z0-9 ]$/i.test(txt)) this.tap(txt.toUpperCase().charCodeAt(0));
    else if (txt) this.queue(["t", Array.from(txt).slice(0, 460).join("")]);
    this.field.value = "";
  }
  private typing(on: boolean) {
    byId("typing").hidden = !on;
    byId("keyboard").setAttribute("aria-pressed", String(on));
    if (on) {
      this.field.focus({ preventScroll: true });
      this.field.scrollIntoView({ block: "nearest" });
    } else {
      this.field.blur();
      this.mods = 0;
      this.modState();
    }
  }
  constructor() {
    const s = this.stage;
    new ResizeObserver(() => this.layout()).observe(s);
    s.oncontextmenu = (e) => e.preventDefault();
    s.onpointerdown = (e) => this.down(e);
    s.onpointermove = (e) => this.motion(e);
    s.onpointerup = (e) => this.up(e);
    s.onpointercancel = () => this.reset();
    s.onlostpointercapture = (e) => {
      if (
        this.direct.has(e.pointerId) ||
        this.mouse.has(e.pointerId) ||
        this.touches.has(e.pointerId)
      )
        this.reset();
    };
    for (const ev of ["gesturestart", "gesturechange", "gestureend"])
      s.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.reset();
    });
    s.addEventListener(
      "wheel",
      (e) => {
        if (!this.live) return;
        if (this.touches.size || this.contacts.size) {
          e.preventDefault();
          return;
        }
        if (!this.move({ x: e.clientX, y: e.clientY })) return;
        e.preventDefault();
        if (e.ctrlKey)
          this.zoom(this.scale * Math.exp(-e.deltaY * 0.01), { x: e.clientX, y: e.clientY });
        else
          this.scroll(-e.deltaY * (e.deltaMode ? 40 : 1.75), e.deltaX * (e.deltaMode ? 40 : 1.75));
      },
      { passive: false },
    );
    window.addEventListener("blur", () => this.reset());
    byId("more").onclick = () => this.zoom(this.scale * 1.35);
    byId("less").onclick = () => this.zoom(this.scale / 1.35);
    byId("fit").onclick = () => this.zoom(1);
    byId("secondary").onclick = () => this.click(3);
    byId("keyboard").onclick = () => this.typing(!!byId("typing").hidden);
    for (const [text, code, mod] of hotkeys) {
      const btn = document.createElement("button");
      btn.className = "btn";
      btn.textContent = text;
      if (mod) btn.dataset.mod = String(mod);
      btn.onclick = () => {
        if (mod) {
          this.mods ^= mod;
          this.modState();
        } else this.tap(code);
      };
      byId("hotkeys").append(btn);
    }
    byId("typing").addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest("button")) e.preventDefault();
    });
    byId("enter").onclick = () => this.tap(13);
    byId("erase").onclick = () => this.tap(8);
    this.field.maxLength = 460;
    this.field.onkeydown = (e) => {
      if (e.isComposing) return;
      if (e.key === "Enter" || e.key === "Backspace") {
        e.preventDefault();
        this.tap(e.key === "Enter" ? 13 : 8);
      }
    };
    this.field.onbeforeinput = (e) => {
      if (e.inputType === "deleteContentBackward") {
        e.preventDefault();
        this.tap(8);
      }
    };
    this.field.oninput = (e) => {
      if (!(e as InputEvent).isComposing) this.write();
    };
    this.field.addEventListener("compositionend", () => this.write());
    const key = (e: KeyboardEvent) => {
      if (!this.live || e.isComposing) return;
      const code = special[e.code] ?? e.keyCode;
      if (!code || code >= 229) return;
      e.preventDefault();
      const pressed = e.type === "keydown";
      if (pressed) this.keys.add(code);
      else if (!this.keys.delete(code)) return;
      const mods =
        Number(e.shiftKey) + 2 * Number(e.ctrlKey) + 4 * Number(e.altKey) + 8 * Number(e.metaKey);
      this.queue(["k", code, pressed ? 1 : 0, mods]);
      if (!pressed && (code === 91 || code === 92) && this.keys.size) {
        this.keys.clear();
        this.queue(["reset"]);
      }
    };
    this.canvas.onkeydown = key;
    this.canvas.onkeyup = key;
    this.canvas.onblur = () => {
      this.keys.clear();
      this.queue(["reset"]);
    };
    this.disconnect();
  }
}
