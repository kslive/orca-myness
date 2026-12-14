import { type AppInfo, type Host, isHost, isApp, isQuality, type Quality } from "../protocol.ts";
import { type Label } from "./i18n.ts";
export const categories: Label[] = ["cat0", "cat1", "cat2", "cat3", "cat4", "cat5", "cat6", "cat7"];
export const sections = ["all", "running", "favorites", "recent"] as const;
export type Section = (typeof sections)[number] | number;
export type Group = { title: Label; items: AppInfo[] };
export type Prefs = {
  host?: Host;
  grid: boolean;
  motion: boolean;
  quality: Quality;
  pins: Record<string, string[]>;
  hidden: Record<string, string[]>;
  recent: Record<string, string[]>;
};
const key = "panel.v2";
export function preferences(value: unknown): Prefs {
  const raw = (typeof value === "object" && value ? value : {}) as Partial<Prefs>;
  function IDs(a: unknown): Record<string, string[]> {
    const valid: Record<string, string[]> = {};
    if (typeof a === "object" && a)
      for (const [id, v] of Object.entries(a).slice(0, 64)) {
        if (isHost(id) && Array.isArray(v)) valid[id] = v.filter(isApp).slice(0, 128);
      }
    return valid;
  }
  return {
    host: isHost(raw.host) ? raw.host : undefined,
    grid: raw.grid === true,
    motion: raw.motion !== false,
    quality: isQuality(raw.quality) ? raw.quality : "auto",
    pins: IDs(raw.pins),
    hidden: IDs(raw.hidden),
    recent: IDs(raw.recent),
  };
}
export const prefs = preferences(null);
export async function restore() {
  const raw = await orca.storage.get(key).catch(() => null);
  Object.assign(prefs, preferences(raw));
}
let writing = Promise.resolve();
export function remember() {
  // Host selectors, bundle IDs and display preferences only. No window title,
  // connection data, input, image, telemetry or search terms are persisted.
  const value = JSON.parse(JSON.stringify(prefs));
  writing = writing.then(() => orca.storage.set(key, value)).catch(() => {});
}
function insert(
  table: Record<string, string[]>,
  host: Host,
  id: string,
  add: boolean,
  limit = 128,
) {
  const list = table[host]?.filter((item) => item !== id) ?? [];
  if (add) list.unshift(id);
  table[host] = list.slice(0, limit);
}
export function flag(host: Host, a: AppInfo, p = prefs) {
  if (p.hidden[host]?.includes(a.id)) return false;
  return a.favorite || !!p.pins[host]?.includes(a.id);
}
export function toggle(host: Host, a: AppInfo, p = prefs) {
  const add = !flag(host, a, p);
  insert(p.pins, host, a.id, add);
  insert(p.hidden, host, a.id, !add);
}
export function used(host: Host, a: AppInfo) {
  insert(prefs.recent, host, a.id, true, 15);
  remember();
}
export function group(
  host: Host,
  apps: AppInfo[],
  filter: Section,
  query: string,
  p = prefs,
): Group[] {
  const tokens = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = apps.filter((a) =>
    tokens.every((x) => (a.name + " " + a.id).toLocaleLowerCase().includes(x)),
  );
  const recent = (a: AppInfo) => {
    const slot = p.recent[host]?.indexOf(a.id) ?? -1;
    return slot >= 0 ? slot : a.recent === null ? Infinity : 15 + a.recent;
  };
  if (filter === "recent")
    return [
      {
        title: "recent",
        items: matches
          .filter((a) => Number.isFinite(recent(a)))
          .sort((a, b) => recent(a) - recent(b))
          .slice(0, 24),
      },
    ];
  const favorites = matches.filter((a) => flag(host, a, p));
  const running = matches.filter((a) => a.active);
  if (filter === "favorites") return [{ title: "favorites", items: favorites }];
  if (filter === "running") return [{ title: "running", items: running }];
  if (typeof filter === "number")
    return [{ title: categories[filter], items: matches.filter((a) => a.group === filter) }];
  if (tokens.length) return [{ title: "searchResults", items: matches }];
  // A favorite can be running. Never subtract favorites from Running.
  const rest = matches.filter((a) => !a.active && !flag(host, a, p));
  return [
    { title: "favorites", items: favorites },
    { title: "running", items: running },
    ...categories.map((title, i) => ({ title, items: rest.filter((a) => a.group === i) })),
  ].filter((row) => row.items.length) as Group[];
}
