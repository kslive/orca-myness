import { level, AdaptiveQuality } from "./adaptive.ts";
import type { OrcaWorkerApi } from "orca/worker";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomBytes } from "node:crypto";
import { executable, native, cancelNative, activeMac } from "./native.ts";
import { Presentation } from "./presentation.ts";
import { Packets } from "./pipe.ts";
import { Delivery } from "./delivery.ts";
import { lowDelayKey } from "./avc.ts";
import {
  goodInput,
  isHost,
  isQuality,
  isWindow,
  type Read,
  type Start,
  type Watch,
} from "./protocol.ts";

const photo = [
  [704, 53, 5],
  [1088, 69, 9],
  [1600, 81, 11],
] as const;
function invalid(): never {
  throw Object.assign(new Error("invalid"), { code: "invalid_params" });
}
class Stream {
  readonly owner: string;
  readonly state: Watch;
  readonly packets = new Packets();
  readonly delivery: Delivery;
  private viewer: Presentation | undefined;
  private child: ChildProcessWithoutNullStreams;
  private ended: Promise<void>;
  private closing: Promise<void> | undefined;
  private lastRefresh = 0;
  private lastPicture = Date.now();
  private adapt = new AdaptiveQuality();
  private previousLevel = -1;
  private expire: ReturnType<typeof setTimeout> | undefined;

  constructor(owner: string, start: Start, panels: OrcaWorkerApi["panels"]) {
    this.owner = owner;
    const avc = start.avc;
    this.state = {
      session: randomBytes(24).toString("hex"),
      host: start.host,
      quality: start.quality,
      codec: avc ? "avc" : "jpeg",
      level: level(start.quality),
      window: start.window,
      simulator: false,
      shelved: false,
      notices: 0,
      bytes: 0,
      received: 0,
      skipped: 0,
      captureFps: 0,
      control: false,
      status: "opening",
      frames: [],
      width: 0,
      height: 0,
      fps: 0,
      rtt: 0,
    };
    this.delivery = new Delivery(this.state.session, (data) => {
      panels.post("myness.video", data, { panel: owner });
    });
    const child = (this.child = spawn(
      executable("myness-link"),
      [
        start.host,
        avc ? "avc" : "mobile",
        avc ? "avc" : "jpeg",
        ...(start.window ? [start.window] : []),
      ],
      { stdio: "pipe", shell: false },
    ));
    this.ended = new Promise<void>((resolve) => {
      child.once("close", () => {
        if (!this.closing) this.failed("video");
        resolve();
      });
    });
    child.on("error", () => this.failed("helper"));
    child.stdin.on("error", () => this.failed("video"));
    child.stderr.resume();
    child.stdout.on("error", () => this.failed("video"));
    child.stdout.on("data", (chunk: Buffer) => {
      if (this.closing || this.state.status === "error") return;
      try {
        this.packets.push(chunk, (kind, stamp, body) => {
          if (kind === 0) {
            const m = JSON.parse(body.toString("utf8"));
            if (m.event === "error" || m.event === "failure") this.failed(m.reason ?? "video");
            if (m.event === "access") this.state.control = m.control === true;
            if (m.event === "notice") {
              this.state.notice =
                typeof m.code === "string" && /^[a-z_]{1,28}$/.test(m.code) ? m.code : "blocked";
              this.state.notices++;
              this.command('["reset"]');
            }
            if (m.event === "shelved") {
              this.state.shelved = true;
              this.adapt.reset();
              this.command('["reset"]');
              this.delivery.reset();
              this.viewer?.close();
            }
            if (m.event === "connecting") {
              this.state.captureFps = m.fps;
              this.state.simulator = m.simulator === true;
              this.state.shelved = false;
              this.lastPicture = Date.now();
              this.state.width = m.w;
              this.state.height = m.h;
            }
            if (m.event === "stats") {
              this.state.rtt = m.rtt;
              this.state.fps = m.fps;
            }
            if (m.event === "live") this.configure();
            return;
          }
          if (this.state.status === "error") return;
          if ((kind === 3) !== (this.state.codec === "jpeg")) return this.failed("video");
          if (this.state.shelved) return;
          this.state.received++;
          this.state.bytes += body.length;
          if (this.viewer) {
            this.viewer.write(kind, body);
            this.lastPicture = Date.now();
            return;
          }
          if (!this.delivery.put(kind, stamp, kind === 1 ? lowDelayKey(body) : body)) {
            this.refresh();
            return;
          }
          this.state.status = "stream";
          this.lastPicture = Date.now();
        });
      } catch {
        this.failed("video");
      }
    });
    this.touch();
  }

  private failed(reason: string) {
    if (this.state.status === "error" || this.closing) return;
    this.state.status = "error";
    this.viewer?.close();
    this.state.reason =
      typeof reason === "string" && /^[a-z_]{1,28}$/.test(reason) ? reason : "video";
    this.delivery.reset();
    if (this.child.stdin.writable) this.child.stdin.end('["stop"]\n');
  }
  private command(payload: string) {
    if (this.closing || this.state.status === "error" || !this.child.stdin.writable) return;
    if (this.child.stdin.writableLength > 64 * 1024) return this.failed("video");
    this.child.stdin.write(payload + "\n");
  }
  private configure() {
    if (this.previousLevel === this.state.level) return;
    this.previousLevel = this.state.level;
    this.command(JSON.stringify(["quality", ...photo[this.state.level]]));
  }
  private refresh(force = false) {
    if (this.state.codec === "avc" && (force || Date.now() - this.lastRefresh > 400)) {
      this.lastRefresh = Date.now();
      this.command('["refresh"]');
    }
  }
  private touch() {
    if (this.expire) clearTimeout(this.expire);
    this.expire = setTimeout(() => {
      void serial(async () => {
        // The Orca webview may be throttled while covered by this Mac's presentation.
        if (active !== this || Date.now() - this.touched < 6000) return;
        if (this.viewer && Date.now() - this.lastPicture < 4000) this.touch();
        else await dispose();
      });
    }, 6500);
    this.touched = Date.now();
  }
  private touched = 0;
  belongs(owner: string, session: string) {
    return this.owner === owner && this.state.session === session;
  }
  raise() {
    if (
      !this.state.control ||
      !this.state.window ||
      !this.state.shelved ||
      this.closing ||
      this.state.status === "error"
    )
      return false;
    this.touch();
    this.command('["focus"]');
    return true;
  }
  async expand() {
    if (this.state.status !== "stream" || this.state.shelved || this.closing || this.viewer)
      return false;
    this.touch();
    this.delivery.reset();
    this.command('["reset"]');
    try {
      executable("myness-view");
    } catch {
      return false;
    }
    const view = new Presentation(
      this.state,
      (a) => {
        if (this.viewer === view) this.command(JSON.stringify(a));
      },
      () => this.refresh(),
      () => {
        if (this.viewer !== view) return;
        this.viewer = undefined;
        if (this.closing || this.state.status === "error") return;
        this.touch();
        this.delivery.reset();
        this.command('["reset"]');
        this.refresh(true);
      },
    );
    this.adapt.reset();
    this.viewer = view;
    this.refresh(true);
    return view.visible;
  }
  read(input: Read): Watch {
    this.touch();
    if (
      !this.state.shelved &&
      Date.now() - this.lastPicture > (this.state.status === "opening" ? 18000 : 10500)
    )
      this.failed("video");
    if (this.viewer) return { ...this.state, presenting: true, frames: [] };
    if (input.refresh) {
      this.delivery.reset();
      this.refresh();
    }
    const s = this.state;
    if (!s.shelved) {
      this.adapt.observe(s, input, Date.now());
      this.configure();
    }
    s.skipped = this.delivery.images.skipped;
    if (s.status === "stream" && !s.shelved && s.control && input.input.length)
      this.command(JSON.stringify(["batch", input.input]));
    return {
      ...s,
      ...this.delivery.read(
        input.push === true && !s.shelved && s.status === "stream",
        input.seen ?? 0,
      ),
    };
  }
  close(): Promise<void> {
    if (this.closing) return this.closing;
    this.closing = (async () => {
      this.state.status = "error";
      this.viewer?.close();
      if (this.expire) clearTimeout(this.expire);
      this.delivery.reset();
      if (this.child.stdin.writable) this.child.stdin.end('["reset"]\n["stop"]\n');
      const timer = setTimeout(() => {
        this.child.kill("SIGKILL");
      }, 1300);
      try {
        await this.ended;
      } finally {
        clearTimeout(timer);
      }
    })();
    return this.closing;
  }
}

let active: Stream | undefined;
let pending = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const result = pending.then(fn);
  pending = result.then(
    () => {},
    () => {},
  );
  return result;
}
async function dispose() {
  const old = active;
  active = undefined;
  await old?.close();
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle("library.live", (input, { signal }) => activeMac(input, signal));
  orca.panels.handle("library.hosts", (input, { signal }) => native("hosts", input, signal));
  orca.panels.handle("library.catalog", (input, { signal }) => native("catalog", input, signal));
  orca.panels.handle("library.icons", (input, { signal }) => native("icons", input, signal));
  orca.panels.handle("library.windows", (input, { signal }) => native("windows", input, signal));
  orca.panels.handle("library.launch", (input, { signal }) => native("launch", input, signal));
  orca.panels.handle("library.quit", (input, { signal }) => native("quit", input, signal));
  orca.panels.handle("library.close", (input, { signal }) => native("close", input, signal));
  orca.panels.handle("screen.raise", (args, { panel, signal }) => {
    const stream = active;
    return {
      accepted:
        !!args && !signal.aborted && !!stream?.belongs(panel.id, args.session) && stream.raise(),
    };
  });
  orca.panels.handle("screen.open", (args, { panel, signal }) =>
    serial(async () => {
      if (
        !args ||
        !isHost(args.host) ||
        (args.window !== undefined && !isWindow(args.window)) ||
        Object.keys(args).some((k) => !["host", "window", "quality", "avc"].includes(k)) ||
        !isQuality(args.quality) ||
        typeof args.avc !== "boolean"
      )
        return invalid();
      if (active && active.owner !== panel.id && active.state.status !== "error") {
        throw Object.assign(new Error("busy"), {
          code: "conflict",
        });
      }
      await dispose();
      if (signal.aborted) throw new Error("cancelled");
      active = new Stream(panel.id, args, orca.panels);
      return { ...active.state };
    }),
  );
  orca.panels.handle("screen.read", (args, { panel }) => {
    if (!args || !active?.belongs(panel.id, args.session)) {
      throw Object.assign(new Error("closed"), { code: "unavailable" });
    }
    if (
      (args.push !== undefined && typeof args.push !== "boolean") ||
      (args.seen !== undefined && (!Number.isSafeInteger(args.seen) || args.seen < 0)) ||
      !Array.isArray(args.input) ||
      (args.refresh !== undefined && typeof args.refresh !== "boolean") ||
      args.input.length > 96 ||
      !args.input.every(goodInput) ||
      !Number.isFinite(args.elapsed) ||
      !Number.isFinite(args.queue) ||
      !isQuality(args.quality) ||
      Buffer.byteLength(JSON.stringify(args.input)) > 28000
    )
      return invalid();
    return active.read(args);
  });
  orca.panels.handle("screen.expand", async (args, { panel, signal }) => {
    const current = active;
    if (!args || !current?.belongs(panel.id, args.session) || signal.aborted)
      return { shown: false };
    const shown = await current.expand();
    return { shown };
  });
  orca.panels.handle("screen.close", ({ session }, { panel }) =>
    serial(async () => {
      if (!active?.belongs(panel.id, session)) return { closed: false };
      await dispose();
      return { closed: true };
    }),
  );
}
export async function deactivate() {
  cancelNative();
  await serial(dispose);
}
