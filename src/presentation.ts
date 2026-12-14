import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { executable } from "./native.ts";
import { goodInput, type Input, type Watch } from "./protocol.ts";

// The presentation target can only read the existing stream from stdin. It has no
// addresses, pairing credentials or network client. Never create a second session.
export class Presentation {
  private view: ChildProcessWithoutNullStreams;
  private started = false;
  private stopped = false;
  private waiting = true;
  private payload = "";
  private startDeadline: ReturnType<typeof setTimeout>;
  private ready!: (value: boolean) => void;
  readonly visible = new Promise<boolean>((resolve) => {
    this.ready = resolve;
  });

  private send: (event: Input) => void;
  private refresh: () => void;
  private onStop: () => void;
  constructor(
    state: Pick<Watch, "codec" | "width" | "height">,
    send: (event: Input) => void,
    refresh: () => void,
    onStop: () => void,
  ) {
    this.send = send;
    this.refresh = refresh;
    this.onStop = onStop;
    const view = (this.view = spawn(
      executable("myness-view"),
      [state.codec, String(state.width), String(state.height)],
      { stdio: "pipe", shell: false },
    ));
    this.startDeadline = setTimeout(() => this.close(), 4200);
    view.once("error", () => this.close());
    view.once("close", () => this.close());
    view.stderr.resume();
    view.stdin.on("error", () => this.close());
    view.stdout.on("error", () => this.close());
    view.stdout.setEncoding("utf8").on("data", (part: string) => {
      if (this.stopped) return;
      this.payload += part;
      while (this.payload.includes("\n")) {
        const i = this.payload.indexOf("\n");
        if (i > 8192) return this.close();
        const line = this.payload.slice(0, i);
        this.payload = this.payload.slice(i + 1);
        let a: unknown;
        try {
          a = JSON.parse(line);
        } catch {
          return this.close();
        }
        if (Array.isArray(a) && a.length === 1 && a[0] === "shown") {
          clearTimeout(this.startDeadline);
          this.started = true;
          this.ready(true);
        } else if (Array.isArray(a) && a.length === 1 && a[0] === "refresh") {
          this.waiting = true;
          this.refresh();
        } else if (this.started && goodInput(a)) this.send(a);
      }
      if (this.payload.length > 8192) this.close();
    });
  }
  write(kind: number, body: Buffer) {
    if (this.stopped || !this.view.stdin.writable) return;
    if (this.waiting && kind === 2) return;
    if (this.view.stdin.writableLength > 768 * 1024) {
      this.waiting = true;
      this.refresh();
      return;
    }
    this.waiting = false;
    const h = Buffer.alloc(5);
    h[0] = kind;
    h.writeUInt32BE(body.length, 1);
    const pipe = this.view.stdin;
    pipe.cork();
    pipe.write(h);
    pipe.write(body);
    pipe.uncork();
  }
  close() {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.startDeadline);
    this.ready(false);
    this.view.stdin.end();
    if (this.view.exitCode === null && this.view.signalCode === null) {
      const retire = setTimeout(() => this.view.kill(), 650);
      this.view.once("close", () => clearTimeout(retire));
    }
    this.onStop();
  }
}
