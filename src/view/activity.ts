import {
  appleSimulator,
  androidEmulator,
  isSimulator,
  type Activity,
  type AppInfo,
  type DeviceWindow,
  type Host,
  type Mac,
} from "../protocol.ts";

export type RunningDevice = { mac: Mac; app: AppInfo; window: DeviceWindow };
export function simulatorInfo(app: string, count: number): AppInfo {
  return {
    id: app,
    name: app === androidEmulator ? "Android Emulator" : "Simulator",
    group: 3,
    icon: "",
    simulator: true,
    active: true,
    count,
    canQuit: app === appleSimulator,
    favorite: false,
    recent: null,
  };
}
// An installed Simulator bundle or a background helper is not a device.
export function visibleApps(apps: AppInfo[]) {
  return apps.filter((app) => !(app.simulator || isSimulator(app.id)) || app.count > 0);
}
export function updateStatus(apps: AppInfo[], mac: Activity) {
  const active = new Map(mac.active);
  const running = new Map<string, number>();
  for (const w of mac.devices) {
    if (w.visible && isSimulator(w.app)) running.set(w.app, (running.get(w.app) ?? 0) + 1);
  }
  const next: AppInfo[] = [];
  let change = false;
  for (const app of apps) {
    const isSim = app.simulator || isSimulator(app.id);
    const count = (isSim ? running.get(app.id) : active.get(app.id)) ?? 0;
    if (isSim && !count) {
      change = true;
      continue;
    }
    const open = count > 0 || active.has(app.id);
    running.delete(app.id);
    if (open !== app.active || app.count !== count) {
      next.push({ ...app, active: open, count });
      change = true;
    } else next.push(app);
  }
  for (const [id, count] of running) {
    next.push(simulatorInfo(id, count));
    change = true;
  }
  return change ? next : apps;
}
export function windows(
  mac: Mac,
  sources: Activity[],
  catalog: (id: Host) => AppInfo[] | undefined,
): RunningDevice[] {
  const rows: RunningDevice[] = [];
  const seen = new Set<string>();
  const entries = sources.find((data) => data.host === mac.id)?.devices ?? [];
  for (const w of entries) {
    if (!w.visible || !isSimulator(w.app) || seen.has(w.id)) continue;
    seen.add(w.id);
    const count = entries.filter((d) => d.app === w.app && d.visible).length;
    const app = catalog(mac.id)?.find((a) => a.id === w.app) ?? simulatorInfo(w.app, count);
    rows.push({ mac, app: { ...app, active: true, count }, window: w });
  }
  return rows;
}
