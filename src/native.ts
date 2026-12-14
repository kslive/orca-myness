// The panel never sees a pairing key, network address, path or native command.
// Only this fixed helper in the installed Myness application may talk to Bridge.
import { spawn } from "node:child_process";
import { accessSync, constants, lstatSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  isHost,
  isApp,
  isSimulator,
  localHost,
  isWindow,
  type Activity,
  type Spec,
  type Result,
} from "./protocol.ts";

export function executable(name: "myness-link" | "myness-view"): string {
  for (const root of [join(homedir(), "Applications"), "/Applications"]) {
    const base = join(root, "Myness.app");
    const path = join(base, "Contents", "Helpers", name);
    try {
      if (!lstatSync(base).isDirectory() || !lstatSync(path).isFile()) continue;
      accessSync(path, constants.X_OK);
      return path;
    } catch {
      /* Try the system-wide application. */
    }
  }
  throw new Error("helper");
}
const iconKey = (s: unknown) => typeof s === "string" && /^[a-f0-9]{16}$/.test(s);
export function query(op: keyof Spec, raw: unknown): string | null {
  if (op === "hosts") return raw === null ? '{"op":"hosts"}' : null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { host, app, window, keys } = raw as Record<string, unknown>;
  if (!isHost(host)) return null;
  const count = Object.keys(raw).length;
  if (op === "catalog" || op === "live") return count === 1 ? JSON.stringify({ op, host }) : null;
  if (count !== 2) return null;
  switch (op) {
    case "launch":
      return isApp(app) && !isSimulator(app) ? JSON.stringify({ op, host, app }) : null;
    case "quit":
      if (host === localHost && app === "com.stablyai.orca") return null;
      return isApp(app) ? JSON.stringify({ op, host, app }) : null;
    case "windows":
      return isApp(app) ? JSON.stringify({ op, host, app }) : null;
    case "icons":
      return Array.isArray(keys) && keys.length > 0 && keys.length <= 12 && keys.every(iconKey)
        ? JSON.stringify({ op, host, keys: [...new Set(keys)] })
        : null;
    case "close":
      return isWindow(window) ? JSON.stringify({ op, host, window }) : null;
    default:
      return null;
  }
}
function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function name(v: unknown, max: number) {
  return (
    typeof v === "string" &&
    v.length <= max &&
    !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(v)
  );
}
const count = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
export function validReply(op: keyof Spec, data: unknown): boolean {
  if (!record(data)) return false;
  switch (op) {
    case "live":
      return (
        Array.isArray(data.macs) &&
        data.macs.length <= 64 &&
        data.macs.every(
          (m) =>
            record(m) &&
            isHost(m.host) &&
            Array.isArray(m.active) &&
            m.active.length <= 1800 &&
            m.active.every(
              (p) => Array.isArray(p) && p.length === 2 && isApp(p[0]) && count(p[1]),
            ) &&
            Array.isArray(m.devices) &&
            m.devices.length <= 64 &&
            m.devices.every(
              (d) =>
                record(d) &&
                isSimulator(d.app) &&
                isWindow(d.id) &&
                name(d.title, 320) &&
                d.visible === true &&
                count(d.width) &&
                count(d.height),
            ),
        )
      );
    case "hosts":
      return (
        Array.isArray(data.hosts) &&
        data.hosts.length <= 64 &&
        data.hosts.every(
          (v) =>
            record(v) &&
            isHost(v.id) &&
            name(v.name, 200) &&
            name(v.kind, 60) &&
            typeof v.nearby === "boolean",
        )
      );
    case "catalog":
      return (
        typeof data.control === "boolean" &&
        Array.isArray(data.apps) &&
        data.apps.length <= 1800 &&
        data.apps.every(
          (v) =>
            record(v) &&
            isApp(v.id) &&
            name(v.name, 200) &&
            count(v.group) &&
            count(v.count) &&
            (v.recent === null || count(v.recent)) &&
            (v.icon === "" || iconKey(v.icon)) &&
            [v.simulator, v.active, v.favorite, v.canQuit].every((x) => typeof x === "boolean"),
        )
      );
    case "icons":
      return (
        record(data.icons) &&
        Object.keys(data.icons).length <= 12 &&
        Object.entries(data.icons).every(
          ([k, s]) =>
            iconKey(k) &&
            typeof s === "string" &&
            s.length <= 280000 &&
            s.startsWith("iVBORw0KGgo") &&
            /^[0-9A-Za-z+/]+={0,2}$/.test(s),
        )
      );
    case "windows":
    case "launch":
      return (
        typeof data.simulator === "boolean" &&
        Array.isArray(data.windows) &&
        data.windows.length <= 128 &&
        data.windows.every(
          (v) =>
            record(v) &&
            isWindow(v.id) &&
            name(v.title, 320) &&
            typeof v.visible === "boolean" &&
            count(v.width) &&
            count(v.height),
        )
      );
    case "close":
    case "quit":
      return data.requested === true;
    default:
      return false;
  }
}
const pending = new Set<() => void>();
const mutations = new Set<string>();
export function cancelNative() {
  for (const stop of [...pending]) stop();
}
type Response<K extends keyof Spec> = Result<Spec[K][1]>;
// Early 2.2 controllers may return a live snapshot without the requested Mac
// during discovery. Only read an existing device window from that exact peer.
// The fallback calls are private worker operations, not extra panel requests.
export async function activeMac(
  input: Spec["live"][0],
  signal: AbortSignal,
  read = native,
): Promise<Response<"live">> {
  const cached = await read("live", input, signal);
  if (!cached.ok) return cached;
  const { host } = input;
  const selected = cached.data.macs.find((entry) => entry.host === host);
  if (selected) return { ok: true, data: { macs: [selected] } };
  if (signal.aborted) return { ok: false, error: "cancelled" };
  if (host === localHost) return { ok: false, error: "denied" };
  const catalog = await read("catalog", { host }, signal);
  if (!catalog.ok) return catalog;
  const row: Activity = { host, active: [], devices: [] };
  const requested = new Set<string>();
  for (const app of catalog.data.apps) {
    if (app.active || app.count > 0) row.active.push([app.id, app.count]);
    if (!app.count || !isSimulator(app.id) || requested.has(app.id)) continue;
    requested.add(app.id);
    if (signal.aborted) return { ok: false, error: "cancelled" };
    const result = await read("windows", { host, app: app.id }, signal);
    if (!result.ok) return result;
    if (!result.data.simulator) return { ok: false, error: "version" };
    for (const win of result.data.windows) {
      if (win.visible && row.devices.length < 64) row.devices.push({ ...win, app: app.id });
    }
  }
  return { ok: true, data: { macs: [row] } };
}
export async function native<K extends keyof Spec>(
  op: K,
  input: Spec[K][0],
  signal: AbortSignal,
): Promise<Response<K>> {
  const request = query(op, input);
  if (!request) return { ok: false, error: "invalid" };
  if (signal.aborted) return { ok: false, error: "cancelled" };
  if (pending.size >= 6) return { ok: false, error: "busy" };
  const mutation = (op === "launch" || op === "close" || op === "quit") && input?.host;
  if (mutation && mutations.has(mutation)) return { ok: false, error: "busy" };
  if (mutation) mutations.add(mutation);
  try {
    const child = spawn(executable("myness-link"), ["api"], { stdio: "pipe", shell: false });
    return await new Promise<Response<K>>((resolve) => {
      let length = 0,
        done = false;
      const parts: Buffer[] = [];
      const finish = (answer: Response<K>) => {
        if (done) return;
        done = true;
        clearTimeout(deadline);
        signal.removeEventListener("abort", stop);
        pending.delete(stop);
        if (child.exitCode === null && child.signalCode === null) child.kill();
        resolve(answer);
      };
      const fail = (error: string) => finish({ ok: false, error });
      const stop = () => fail("cancelled");
      const deadline = setTimeout(
        () => fail("timeout"),
        op === "launch" ? 46500 : op === "hosts" ? 3500 : 15000,
      );
      pending.add(stop);
      signal.addEventListener("abort", stop, { once: true });
      child.once("error", () => fail("helper"));
      child.stdin.once("error", () => fail("helper"));
      child.stderr.resume();
      child.stdout.on("error", () => fail("helper"));
      child.stdout.on("data", (bytes: Buffer) => {
        length += bytes.length;
        if (length > 920000) return fail("oversize");
        parts.push(bytes);
      });
      child.once("close", (code) => {
        if (done) return;
        if (code !== 0 || !length) return fail("version");
        try {
          const answer = JSON.parse(Buffer.concat(parts, length).toString("utf8")) as unknown;
          if (record(answer)) {
            if (answer.ok === true && validReply(op, answer.data)) {
              return finish({ ok: true, data: answer.data as Spec[K][1] });
            }
            if (
              answer.ok === false &&
              typeof answer.error === "string" &&
              /^[a-z_]{1,28}$/.test(answer.error)
            )
              return fail(answer.error);
          }
        } catch {
          /* Old or incomplete IPC. Do not expose output in the panel. */
        }
        fail("version");
      });
      child.stdin.end(request);
    });
  } catch {
    return { ok: false, error: "helper" };
  } finally {
    if (mutation) mutations.delete(mutation);
  }
}
