// Only opaque local selectors can cross from the webview to the native client.
export type Host = string;
export type Mac = { id: Host; name: string; kind: string; nearby: boolean };
export type AppInfo = {
  id: string;
  name: string;
  group: number;
  icon: string;
  active: boolean;
  canQuit: boolean;
  count: number;
  favorite: boolean;
  recent: number | null;
  simulator: boolean;
};
export type RemoteWindow = {
  id: string;
  title: string;
  visible: boolean;
  width: number;
  height: number;
};
export const localHost = "local";
export const appleSimulator = "com.apple.iphonesimulator";
export const androidEmulator = "org.android.emulator.window";
export const isSimulator = (id: unknown) => id === appleSimulator || id === androidEmulator;
export type DeviceWindow = RemoteWindow & { app: string };
export type Activity = { host: Host; active: [string, number][]; devices: DeviceWindow[] };
export type ActiveMacs = { macs: Activity[] };
export type HostIndex = { hosts: Mac[] };
export type Catalog = { apps: AppInfo[]; control: boolean };
export type Icons = { icons: Record<string, string> };
export type Targets = { windows: RemoteWindow[]; simulator: boolean };
export type Receipt = { requested: boolean };
export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
export type Spec = {
  hosts: [null, HostIndex];
  live: [{ host: Host }, ActiveMacs];
  catalog: [{ host: Host }, Catalog];
  icons: [{ host: Host; keys: string[] }, Icons];
  windows: [{ host: Host; app: string }, Targets];
  launch: [{ host: Host; app: string }, Targets];
  close: [{ host: Host; window: string }, Receipt];
  quit: [{ host: Host; app: string }, Receipt];
};
export function isWindow(v: unknown): v is string {
  return typeof v === "string" && /^w[a-f0-9]{32}$/.test(v);
}
export function isApp(v: unknown): v is string {
  return (
    typeof v === "string" && /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,254}$/.test(v) && !v.includes("..")
  );
}
export const modes = ["auto", "light", "balance", "detail"] as const;
export type Quality = (typeof modes)[number];
export type Codec = "avc" | "jpeg";
export type Input =
  | ["m", number, number]
  | ["p", number, number, number]
  | ["b", number, number]
  | ["k", number, number, number]
  | ["w", number, number]
  | ["t", string]
  | ["reset"];
export type Frame = [number, number, string];
export type PictureBatch = { session: string; sequence: number; frames: Frame[] };
export type Watch = {
  push?: boolean;
  sequence?: number;
  session: string;
  host: Host;
  codec: Codec;
  quality: Quality;
  level: number;
  status: "opening" | "stream" | "error";
  reason?: string;
  presenting?: boolean;
  frames: Frame[];
  window?: string;
  simulator: boolean;
  shelved: boolean;
  notices: number;
  notice?: string;
  bytes: number;
  received: number;
  skipped: number;
  captureFps: number;
  control: boolean;
  width: number;
  height: number;
  fps: number;
  rtt: number;
};
export type Start = { host: Host; window?: string; quality: Quality; avc: boolean };
export type Read = {
  session: string;
  push?: boolean;
  seen?: number;
  input: Input[];
  refresh?: boolean;
  elapsed: number;
  queue: number;
  quality: Quality;
};
export function isHost(x: unknown): x is Host {
  return x === localHost || (typeof x === "string" && /^h[a-f0-9]{20}$/.test(x));
}
export function isQuality(x: unknown): x is Quality {
  return typeof x === "string" && modes.some((m) => m === x);
}
export function goodInput(a: unknown): a is Input {
  if (!Array.isArray(a)) return false;
  const int = (i: number, min: number, max: number) =>
    Number.isInteger(a[i]) && a[i] >= min && a[i] <= max;
  switch (a[0]) {
    case "p":
      return a.length === 4 && int(1, 0, 32766) && int(2, 0, 32766) && int(3, 0, 20);
    case "m":
      return a.length === 3 && int(1, 0, 32766) && int(2, 0, 32766);
    case "b":
      return a.length === 3 && int(1, 1, 3) && int(2, 0, 1);
    case "k":
      return a.length === 4 && int(1, 1, 254) && int(2, 0, 1) && int(3, 0, 15);
    case "w":
      return a.length === 3 && int(1, -3600, 3600) && int(2, -3600, 3600);
    case "t":
      return (
        a.length === 2 &&
        typeof a[1] === "string" &&
        a[1].length > 0 &&
        a[1].length <= 950 &&
        !a[1].includes("\0")
      );
    case "reset":
      return a.length === 1;
    default:
      return false;
  }
}
declare module "orca" {
  interface PluginPanelEvents {
    "myness.layout": { expanded: boolean };
    "myness.video": PictureBatch;
  }
  interface PluginRequests {
    "library.hosts": { input: null; output: Result<HostIndex> };
    "library.live": { input: Spec["live"][0]; output: Result<ActiveMacs> };
    "library.catalog": { input: Spec["catalog"][0]; output: Result<Catalog> };
    "library.icons": { input: Spec["icons"][0]; output: Result<Icons> };
    "library.windows": { input: Spec["windows"][0]; output: Result<Targets> };
    "library.launch": { input: Spec["launch"][0]; output: Result<Targets> };
    "library.close": { input: Spec["close"][0]; output: Result<Receipt> };
    "library.quit": { input: Spec["quit"][0]; output: Result<Receipt> };
    "screen.raise": { input: { session: string }; output: { accepted: boolean } };
    "screen.open": { input: Start; output: Watch };
    "screen.read": { input: Read; output: Watch };
    "screen.expand": { input: { session: string }; output: { shown: boolean } };
    "screen.close": { input: { session: string }; output: { closed: boolean } };
  }
}
