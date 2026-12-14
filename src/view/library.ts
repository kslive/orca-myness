import { localHost, type Activity } from "../protocol.ts";
import { panelError, temporary } from "./replies.ts";
import { updateStatus, visibleApps, windows, type RunningDevice } from "./activity.ts";
import type { Host, Mac, AppInfo, Catalog, RemoteWindow, Result, Spec } from "../protocol.ts";
import { $, btn, el, label, icon, action, type Glyph } from "./icons.ts";
import { t, quantity, connectionText, deviceTitle, windowLabel, type Label } from "./i18n.ts";
import { type Sheet, row, note, message, button, toast, heading } from "./ui.ts";
import {
  sections,
  categories,
  flag,
  toggle,
  group,
  prefs,
  remember,
  used,
  type Section,
} from "./shelf.ts";
export type Destination = { mac: Mac; app?: AppInfo; window?: RemoteWindow; image?: string };
type QueryOp = keyof Spec;
async function get<K extends QueryOp>(
  op: K,
  input: Spec[K][0],
  signal?: AbortSignal,
): Promise<Spec[K][1]> {
  try {
    const call = orca.plugin.request.bind(orca.plugin) as (
      key: string,
      input: unknown,
      options: { signal?: AbortSignal; timeoutMs: number },
    ) => Promise<Result<Spec[K][1]>>;
    const reply = await call("library." + op, input, {
      signal,
      timeoutMs: op === "launch" ? 51000 : 18000,
    });
    if (!reply.ok) throw reply.error;
    return reply.data;
  } catch (e) {
    if (typeof e === "string") throw e;
    throw panelError(e);
  }
}
const groupLabel = (s: Section): Label => (typeof s === "number" ? categories[s] : s);
type Entry = { data: Catalog; time: number };
const query = $<HTMLInputElement>("query");
function placeholder(name: string, cls = "placeholder") {
  return el("span", cls, (Array.from(name.trim())[0] ?? "·").toUpperCase());
}
export function image(name: string, url?: string) {
  if (!url) return placeholder(name);
  const img = el("img", "appArt");
  img.alt = "";
  img.draggable = false;
  img.decoding = "async";
  img.src = url;
  img.onerror = () => img.replaceWith(placeholder(name));
  return img;
}
class Artwork {
  private memory = new Map<string, string>();
  private requested = new Set<string>();
  private fifo = new Map<string, HTMLElement[]>();
  private see: IntersectionObserver;
  private timer: number | undefined;
  private active = 0;
  private mac = "";
  private round = 0;
  private abort?: AbortController;
  private key(id: string) {
    return this.mac + "." + id;
  }
  constructor() {
    this.see = new IntersectionObserver(
      (rows) => {
        for (const r of rows) {
          if (!r.isIntersecting) continue;
          this.see.unobserve(r.target);
          const node = r.target as HTMLElement,
            k = node.dataset.art;
          if (!k || !node.isConnected) continue;
          const cache = this.url(k);
          if (cache) {
            node.replaceChild(image("", cache), node.firstChild!);
            continue;
          }
          const nodes = this.fifo.get(k) ?? [];
          nodes.push(node);
          this.fifo.set(k, nodes);
        }
        this.schedule();
      },
      { root: $("scroll"), rootMargin: "150px 0px" },
    );
  }
  url(k: string) {
    return this.memory.get(this.key(k));
  }
  attach(a: AppInfo) {
    const stage = el("span", "art");
    stage.append(image(a.name, this.url(a.icon)));
    if (a.icon && !this.url(a.icon)) {
      stage.dataset.art = a.icon;
      this.see.observe(stage);
    }
    return stage;
  }
  reset(host: string) {
    this.see.disconnect();
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.fifo.clear();
    if (this.mac === host && this.abort && !this.abort.signal.aborted) return;
    this.abort?.abort();
    this.abort = new AbortController();
    this.round++;
    this.active = 0;
    this.requested.clear();
    this.mac = host;
  }
  forget(host: string) {
    for (const key of this.memory.keys()) if (key.startsWith(host + ".")) this.memory.delete(key);
  }
  private schedule() {
    if (!this.fifo.size || !this.mac || this.active >= 2 || this.timer !== undefined) return;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      void this.fetch();
    }, 24);
  }
  private async fetch() {
    const keys = [...this.fifo.keys()].filter((k) => !this.requested.has(k)).slice(0, 10);
    if (!keys.length) return;
    keys.forEach((k) => this.requested.add(k));
    const host = this.mac,
      turn = this.round;
    this.active++;
    this.schedule();
    try {
      const { icons } = await get("icons", { host, keys }, this.abort?.signal);
      if (turn !== this.round) return;
      for (const k of keys) {
        if (!icons[k]) continue;
        const src = "data:image/png;base64," + icons[k];
        if (this.memory.size >= 144) this.memory.delete(this.memory.keys().next().value!);
        this.memory.set(this.key(k), src);
        for (const node of this.fifo.get(k) ?? [])
          if (node.isConnected && node.dataset.art === k)
            node.replaceChild(image("", src), node.firstChild!);
      }
    } catch {
      /* Leave the monogram in place. A refresh tries this batch again. */
    } finally {
      if (turn === this.round) {
        for (const k of keys) {
          this.requested.delete(k);
          this.fifo.delete(k);
        }
        this.active--;
        this.schedule();
      }
    }
  }
}
export class Library {
  private sheet: Sheet;
  private connect: (d: Destination) => void;
  private disconnect: () => void;
  private all: Mac[] = [];
  private mac?: Mac;
  private current?: Entry;
  private cached = new Map<Host, Entry>();
  private filters = new Map<Host, { section: Section; query: string; scroll: number }>();
  private section: Section = "all";
  private art = new Artwork();
  private refreshTimer?: number;
  private updateId = 0;
  private operation = 0;
  private opening?: AbortController;
  private fetching?: AbortController;
  private lastError?: string;
  private retries = 0;
  private retrying = false;
  private busy = false;
  private liveMacs: Activity[] = [];
  private chooser?: { body: HTMLElement; shown: () => boolean };
  private lastDeviceList = "";
  private livePoll?: number;
  private liveRequest?: AbortController;
  private pollFailures = 0;
  private stopLive() {
    window.clearTimeout(this.livePoll);
    this.liveRequest?.abort();
    this.liveRequest = undefined;
  }
  private startLive(delay = 0) {
    this.stopLive();
    if (document.hidden || $("library").hidden || !this.mac || this.localPaused) return;
    this.livePoll = window.setTimeout(() => void this.activity(), delay);
  }
  private async activity() {
    if (!this.mac || document.hidden || $("library").hidden) return;
    if (this.opening || this.closing || (this.sheet.open && !this.chooser?.shown())) {
      this.startLive(1500);
      return;
    }
    const host = this.mac.id;
    const controller = (this.liveRequest = new AbortController());
    try {
      const data = await get("live", { host }, controller.signal);
      if (controller.signal.aborted || host !== this.mac?.id) return;
      this.pollFailures = 0;
      this.liveMacs = data.macs.filter((m) => m.host === host);
      let refresh = false;
      for (const entry of this.liveMacs) {
        const cached = this.cached.get(entry.host);
        if (!cached) continue;
        const before = cached.data.apps;
        const after = updateStatus(before, entry);
        if (before !== after) {
          cached.data.apps = after;
          if (cached === this.current) refresh = true;
        }
      }
      if (refresh && !this.opening && !this.closing && !this.sheet.open) this.render(true);
      else this.devices();
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e === "offline" && host === localHost && this.mac?.id === host) {
        this.pauseLocal(this.mac);
        return;
      }
      if (++this.pollFailures >= (temporary(e) ? 4 : 2)) {
        this.liveMacs = [];
        this.devices();
      }
    } finally {
      if (this.liveRequest === controller) {
        this.liveRequest = undefined;
        this.startLive(this.pollFailures ? 8500 : 2400);
      }
    }
  }
  private activeWindows() {
    return this.mac ? windows(this.mac, this.liveMacs, (id) => this.cached.get(id)?.data.apps) : [];
  }
  private devices() {
    const list = this.activeWindows();
    const fallback = this.current?.data.apps.find((a) => a.simulator && a.count > 0);
    const n = list.length || (this.liveMacs.length ? 0 : fallback?.count || 0);
    const sim = btn("sim");
    sim.hidden = !n;
    sim.parentElement?.classList.toggle("single", !n);
    sim.disabled = !n;
    $("simHint").textContent = n ? quantity(n) : t("noLive");
    const rail = $("devices");
    const id = JSON.stringify(
      list.map((d) => [
        d.mac.id,
        d.mac.name,
        d.window.id,
        d.window.title,
        d.window.width,
        d.window.height,
      ]),
    );
    if (id === this.lastDeviceList) return;
    this.lastDeviceList = id;
    rail.hidden = !list.length;
    const original = new Map(
      Array.from(rail.querySelectorAll("button")).map((item) => [item.dataset.key, item]),
    );
    const keys = new Map<string, number>();
    const group = (d: RunningDevice) => JSON.stringify([d.mac.id, d.window.title]);
    for (const tile of list) keys.set(group(tile), (keys.get(group(tile)) ?? 0) + 1);
    const numbers = new Map<string, number>();
    list.forEach((d, i) => {
      const w = d.window;
      const key = group(d);
      const n = (numbers.get(key) ?? 0) + 1;
      numbers.set(key, n);
      const name = ((keys.get(key) ?? 0) > 1 ? n + " · " : "") +
        (deviceTitle(d.app.id, w.title) || d.app.name);
      const size = windowLabel(d.app.id, w);
      const title = name + " · " + d.mac.name + " · " + size;
      const item = original.get(w.id) ?? action("liveDevice", title, () => {});
      item.dataset.key = w.id;
      item.dataset.color = String(this.all.findIndex((mac) => mac.id === d.mac.id) % 4);
      item.onclick = () => this.show(d);
      if (!item.firstChild || item.title !== title) {
        const badge = el("span", "modelGlyph");
        badge.append(icon(w.width > w.height ? "monitor" : "device"));
        const body = el("span", "liveLabel");
        const detail = el("small");
        detail.append(
          el("i", "led"),
          el("span", "hostName", d.mac.name),
          el("span", "deviceSize", size),
        );
        body.append(el("strong", "", name), detail);
        item.replaceChildren(badge, body);
        label(item, title);
      }
      if (rail.children[i] !== item) rail.insertBefore(item, rail.children[i] ?? null);
      original.delete(w.id);
    });
    original.forEach((b) => b.remove());
    if (this.chooser?.shown()) this.fillDevices(this.chooser.body, list);
  }
  private fillDevices(body: HTMLElement, list: RunningDevice[]) {
    const top = body.scrollTop;
    const frag = document.createDocumentFragment();
    const mac = this.mac;
    const matches = list.filter((d) => d.mac.id === mac?.id);
    if (mac && matches.length) {
      frag.append(heading(mac.name + "  ·  " + quantity(matches.length)));
      matches.forEach((d, i) => {
        const w = d.window;
        const title = deviceTitle(d.app.id, w.title) || d.app.name;
        const detail = [d.app.name, windowLabel(d.app.id, w)].join("  ·  ");
        const wrap = el("div", "windowRow");
        const choose = row(title, "device", () => this.show(d), detail);
        if (matches.filter(({ window }) => window.title === w.title).length > 1)
          choose.append(el("small", "statNum", String(i + 1)));
        choose.append(icon("forward"));
        wrap.append(
          choose,
          action(
            "ib removeWindow",
            t("closeWindow") + " · " + title,
            () => this.confirmWindow(d, () => this.pickDevices()),
            "close",
          ),
        );
        frag.append(wrap);
      });
    }
    if (!matches.length) frag.append(note(t("noSimulator")));
    body.replaceChildren(frag);
    body.scrollTop = top;
  }
  private pickDevices() {
    const list = this.activeWindows();
    if (!list.length) {
      const fallback = this.current?.data.apps.find((a) => a.simulator && a.count > 0);
      if (fallback && this.mac && !this.liveMacs.length) {
        void this.open(this.mac, fallback, true);
        return;
      }
      toast(t("noSimulator"));
      return;
    }
    const sheet = this.sheet.display(t("activeSims"));
    this.chooser = sheet;
    sheet.signal.addEventListener(
      "abort",
      () => {
        if (this.chooser === sheet) this.chooser = undefined;
      },
      { once: true },
    );
    this.fillDevices(sheet.body, list);
  }
  private sectionNav = sections.map((k) => action("filter", "", () => this.apply(k)));
  constructor(
    sheet: Sheet,
    onConnect: (d: Destination) => void,
    onDisconnect: () => void,
    settings: () => void,
  ) {
    this.sheet = sheet;
    this.connect = onConnect;
    this.disconnect = onDisconnect;
    btn("settings").onclick = settings;
    btn("refresh").onclick = () => this.refresh();
    btn("desktop").onclick = () => {
      if (this.mac) this.show({ mac: this.mac });
    };
    btn("sim").onclick = () => this.pickDevices();
    btn("view").onclick = () => {
      prefs.grid = !prefs.grid;
      remember();
      this.render(true);
    };
    btn("categories").onclick = () => this.categories();
    query.oninput = () => {
      this.render(false);
    };
    btn("clear").onclick = () => {
      query.value = "";
      this.render(false);
      query.focus();
    };
    document.addEventListener("keydown", (ev) => {
      if ($("library").hidden || this.sheet.open) return;
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k" && !$("home").hidden) {
        ev.preventDefault();
        query.focus();
        query.select();
      } else if (ev.key === "Escape" && query.value) {
        ev.preventDefault();
        query.value = "";
        this.render(false);
      } else if (ev.key === "Enter" && ev.target === query) {
        $("catalog").querySelector<HTMLButtonElement>(".openApp")?.click();
      } else if ((ev.metaKey || ev.ctrlKey) && /^[1-9]$/.test(ev.key)) {
        const mac = this.all[Number(ev.key) - 1];
        if (mac) {
          ev.preventDefault();
          void this.choose(mac);
        }
      }
    });
    document.addEventListener("visibilitychange", () => {
      this.startLive();
      if (
        !document.hidden &&
        !$("library").hidden &&
        !this.sheet.open &&
        Date.now() - (this.current?.time ?? 0) > 8000
      )
        void this.refresh();
    });
    this.translate();
  }
  translate() {
    this.lastDeviceList = "";
    for (const mac of this.all) if (mac.id === localHost) mac.name = t("thisMac");
    this.header();
    this.sectionNav.forEach((v, i) => {
      v.textContent = t(sections[i]);
      label(v, v.textContent);
    });
    $("filters").replaceChildren(...this.sectionNav);
    if (this.current) this.render(true);
    else if (this.lastError) this.problem(this.lastError);
  }
  private header() {
    const count = this.all.filter((v) => v.nearby).length;
    $("summary").textContent = this.retrying
      ? t("reconnecting")
      : this.all.length
        ? count + " / " + this.all.length + " " + t("online")
        : this.busy
          ? t("searching")
          : t("offline").split(".")[0];
    document.querySelector(".presence")?.classList.toggle("off", !count || this.retrying);
    $("macBar").hidden = !this.all.length;
    const container = $("hosts");
    const focusLeft = container.scrollLeft;
    const existing = new Map(
      Array.from(container.querySelectorAll("button")).map((n) => [n.dataset.host, n]),
    );
    this.all.forEach((mac, index) => {
      const choice = existing.get(mac.id) ?? el("button", "host");
      const glyph: Glyph =
        mac.kind === "book" ? "laptop" : mac.kind === "mini" ? "mini" : "monitor";
      choice.dataset.host = mac.id;
      label(
        choice,
        mac.name +
          " · " +
          (mac.nearby ? t("online") : t("unavailable")) +
          (index < 9 ? "  ⌘" + (index + 1) : ""),
      );
      choice.setAttribute("aria-pressed", String(this.mac?.id === mac.id));
      choice.classList.toggle("away", !mac.nearby);
      choice.onclick = () => void this.choose(mac);
      choice.replaceChildren(icon(glyph), el("strong", "", mac.name), el("i", "led"));
      if (container.children[index] !== choice)
        container.insertBefore(choice, container.children[index] ?? null);
      existing.delete(mac.id);
    });
    existing.forEach((n) => n.remove());
    container.scrollLeft = focusLeft;
  }
  private loadingState(value: boolean) {
    this.busy = value;
    btn("refresh").classList.toggle("spinning", value);
    btn("refresh").disabled = value;
    $("library").setAttribute("aria-busy", String(value));
    $("skeleton").hidden = !value || !!this.current;
    $("home").hidden = !this.current;
    $("empty").hidden = true;
    this.lastError = undefined;
    this.header();
  }
  private problem(code: string) {
    this.retrying = false;
    this.loadingState(false);
    this.lastError = code;
    $("home").hidden = true;
    $("empty").hidden = false;
    const zero = code === "noMacs";
    message(
      $("empty"),
      zero ? "stack" : this.localPaused ? "laptop" : "warning",
      zero ? t("noMacs") : this.localPaused ? t("localPaused") : t("error"),
      zero ? t("pairHint") : connectionText(code, this.mac?.id),
      t("retry"),
      () => this.refresh(),
    );
  }
  private recovering(code: unknown) {
    if (!temporary(code) || this.retries >= 4) return false;
    this.retrying = true;
    this.retries++;
    this.loadingState(!this.current);
    this.schedule();
    return true;
  }
  private save() {
    if (this.mac && this.current)
      this.filters.set(this.mac.id, {
        query: query.value,
        section: this.section,
        scroll: $("scroll").scrollTop,
      });
  }
  private get localPaused() {
    return this.mac?.id === localHost && !this.mac.nearby && this.lastError === "offline";
  }
  private pauseLocal(mac: Mac) {
    // The local service goes away on sleep. Keep the selection, never an old
    // window or a pending action. Only a fresh catalog may restore the tiles.
    const already = this.localPaused;
    ++this.updateId;
    this.fetching?.abort();
    this.stopLive();
    this.stopOperation();
    this.mac = mac;
    mac.nearby = false;
    if (already) {
      this.header();
    } else {
      this.save();
      if (this.chooser?.shown()) this.sheet.close();
      this.current = undefined;
      this.cached.delete(localHost);
      this.liveMacs = [];
      this.art.reset("");
      this.art.forget(localHost);
      this.devices();
      $("catalog").replaceChildren();
      this.problem("offline");
    }
    this.schedule();
  }
  private async checkLocal() {
    // Check just the controller while waiting. A remote discovery sweep on
    // each retry wastes power and can also cause the header to flicker.
    const turn = this.updateId;
    try {
      await get("live", { host: localHost });
    } catch (e) {
      if (turn !== this.updateId) return;
      if (e === "offline" || temporary(e)) {
        this.schedule();
        return;
      }
    }
    if (turn !== this.updateId || !this.localPaused) return;
    if (document.hidden || $("library").hidden || this.sheet.open) this.schedule();
    else void this.refresh();
  }
  async refresh() {
    const turn = ++this.updateId;
    if (!this.localPaused) this.loadingState(true);
    try {
      const data = await get("hosts", null);
      if (turn !== this.updateId) return;
      // A Mac must not present its own desktop back into itself. The
      // phone/tablet frame uses the same worker but renders on a different device.
      const allowLocal = location.protocol !== "orca-plugin-frame:";
      this.all = data.hosts
        .filter((m) => m.id !== localHost || allowLocal)
        .map((m) => (m.id === localHost ? { ...m, name: t("thisMac") } : m))
        .sort((a, b) => Number(a.id === localHost) - Number(b.id === localHost));
      // A saved mobile selection is also meaningful on a cold launch
      // while the controller is locked. Never infer a different build Mac.
      const keepLocal = allowLocal && (this.mac?.id ?? prefs.host) === localHost;
      if (keepLocal && !this.all.some((m) => m.id === localHost)) {
        this.all.push({
          id: localHost,
          name: t("thisMac"),
          nearby: false,
          kind: this.mac?.kind ?? "monitor",
        });
      }
      for (const h of this.cached.keys())
        if (!this.all.some((m) => m.id === h)) {
          this.cached.delete(h);
          this.art.forget(h);
          this.filters.delete(h);
        }
      const mac =
        this.all.find((m) => m.id === this.mac?.id) ||
        this.all.find((m) => m.id === prefs.host) ||
        this.all.find((m) => m.nearby) ||
        this.all[0];
      if (!mac) {
        this.current = this.mac = undefined;
        this.problem("noMacs");
        return;
      }
      if (mac.id === localHost && !mac.nearby) {
        this.pauseLocal(mac);
        return;
      }
      await this.choose(mac, true);
    } catch (e) {
      if (turn === this.updateId && !this.recovering(e)) {
        this.current = undefined;
        this.problem(String(e));
      }
    } finally {
      $("panel").classList.remove("boot");
      this.schedule();
    }
  }
  private schedule() {
    window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(
      () => {
        if (
          document.hidden ||
          $("library").hidden ||
          (this.busy && !this.retrying) ||
          this.sheet.open ||
          this.opening ||
          query === document.activeElement
        ) {
          this.schedule();
          return;
        }
        if (this.localPaused) void this.checkLocal();
        else void this.refresh();
      },
      this.localPaused
        ? 5000
        : this.retrying
          ? 550 * 2 ** (this.retries - 1)
          : this.current ? 35000 : 18000,
    );
  }
  private async choose(mac: Mac, force = false) {
    this.retrying = false;
    const same = mac.id === this.mac?.id;
    if (same && !force && (this.busy || this.current)) return;
    if (same && this.localPaused && !mac.nearby) return this.refresh();
    if (same && !this.current) this.art.reset(mac.id);
    if (!same) {
      this.save();
      this.stopOperation();
      if (this.chooser?.shown()) this.sheet.close();
      this.liveMacs = [];
      this.pollFailures = 0;
      this.mac = mac;
      const last = this.filters.get(mac.id);
      query.value = last?.query ?? "";
      this.section = last?.section ?? "all";
      this.current = this.cached.get(mac.id);
      prefs.host = mac.id;
      remember();
      this.art.reset(mac.id);
    } else this.mac = mac;
    const turn = ++this.updateId;
    this.startLive();
    this.fetching?.abort();
    const ctrl = (this.fetching = new AbortController());
    const scroll = same ? $("scroll").scrollTop : (this.filters.get(mac.id)?.scroll ?? 0);
    const fresh = !force && this.current && Date.now() - this.current.time < 14000;
    this.loadingState(!fresh);
    if (!same && this.current) {
      this.render(false);
      $("scroll").scrollTop = scroll;
    }
    if (!same) {
      const selected = $("hosts").querySelector<HTMLElement>('[aria-pressed="true"]');
      if (selected) selected.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    if (fresh) {
      this.retries = 0;
      this.schedule();
      return;
    }
    try {
      const data = await get("catalog", { host: mac.id }, ctrl.signal);
      if (turn !== this.updateId) return;
      data.apps = visibleApps(data.apps);
      const changed = !this.current || JSON.stringify(data) !== JSON.stringify(this.current.data);
      this.current = { time: Date.now(), data };
      this.cached.set(mac.id, this.current);
      mac.nearby = true;
      this.retries = 0;
      this.loadingState(false);
      this.schedule();
      if (changed || !same || !$("catalog").children.length) {
        this.render(same);
        if (!same) $("scroll").scrollTop = scroll;
      } else if ($("catalog").querySelector(".placeholder")) this.render(true);
    } catch (e) {
      if (turn === this.updateId && !ctrl.signal.aborted && !this.recovering(e)) {
        if (e === "offline" && mac.id === localHost) {
          this.pauseLocal(mac);
          return;
        }
        if (e === "offline") mac.nearby = false;
        this.current = undefined;
        this.cached.delete(mac.id);
        this.problem(String(e));
      }
    }
  }
  private apply(k: Section) {
    this.section = k;
    this.render(false);
    const selected = $("filters").querySelector<HTMLElement>('[aria-pressed="true"]');
    selected?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  private categories() {
    if (!this.current) return;
    const { body } = this.sheet.display(t("category"));
    const items = this.current.data.apps;
    const add = (name: Label, index: Section, n: number, g: Glyph) => {
      const item = row(t(name), g, () => {
        this.sheet.close();
        this.apply(index);
      });
      item.append(el("small", "statNum", String(n)));
      if (index === this.section) item.append(icon("check"));
      body.append(item);
    };
    add("all", "all", items.length, "apps");
    categories.forEach((v, i) => {
      const n = items.filter((a) => a.group === i).length;
      if (n) add(v, i, n, "stack");
    });
  }
  private render(keep: boolean) {
    if (!this.mac || !this.current) return;
    const mac = this.mac,
      apps = this.current.data.apps,
      host = mac.id;
    this.devices();
    const top = keep ? $("scroll").scrollTop : 0;
    this.art.reset(host);
    const g = prefs.grid ? "list" : "apps";
    btn("view").replaceChildren(icon(g));
    label(btn("view"), t(prefs.grid ? "list" : "grid"));
    $("deskHint").textContent = this.current.data.control ? t("desktopNote") : t("observer");
    $("key").hidden = !!query.value;
    btn("clear").hidden = !query.value;
    btn("categories").setAttribute("aria-pressed", String(typeof this.section === "number"));
    this.sectionNav.forEach((node, i) =>
      node.setAttribute("aria-pressed", String(this.section === sections[i])),
    );
    const results = group(host, apps, this.section, query.value);
    const frag = document.createDocumentFragment();
    for (const { title, items } of results) {
      if (!items.length) continue;
      const section = el("section", "group");
      const head = el("h2", "gtitle", t(title));
      head.append(el("span", "", String(items.length)));
      if (typeof this.section === "number")
        head.append(action("ib", t("clear"), () => this.apply("all"), "close"));
      const cells = el("div", prefs.grid ? "items mosaic" : "items");
      for (const item of items) cells.append(this.cell(mac, item));
      section.append(head, cells);
      frag.append(section);
    }
    const root = $("catalog");
    root.replaceChildren(frag);
    if (!root.children.length) {
      const empty = el("section", "centered noResults");
      const title = query.value
        ? t("noResults")
        : this.section === "favorites"
          ? t("noPinned")
          : this.section === "recent"
            ? t("noRecent")
            : this.section === "running"
              ? t("noneOpen")
              : t("noResults");
      const hint = query.value ? t("trySearch") : this.section === "favorites" ? t("pinTip") : "";
      message(empty, "search", title, hint, t("showAll"), () => {
        query.value = "";
        this.apply("all");
      });
      root.append(empty);
    }
    $("scroll").scrollTop = top;
  }
  private cell(mac: Mac, a: AppInfo) {
    const wrapper = el("div", "item");
    const open = action("openApp", a.name, () => this.open(mac, a));
    const mark = this.art.attach(a);
    const pinned = flag(mac.id, a);
    if (prefs.grid && pinned) mark.append(icon("star"));
    const heading = el("div", "name");
    heading.append(el("strong", "", a.name));
    const meta = el("span", "appStatus");
    if (a.active) {
      const dot = el("i", "led" + (a.count ? "" : " mutedLed"));
      meta.append(dot, el("span", "", a.count ? quantity(a.count) : t("inactive")));
    } else if (!prefs.grid) meta.append(el("span", "cold", t(categories[a.group])));
    if (prefs.grid) heading.append(meta);
    open.append(mark, heading);
    if (!prefs.grid) open.append(meta);
    if (!prefs.grid && pinned) open.append(icon("star"));
    const menu = () => this.details(mac, a);
    open.oncontextmenu = (e) => {
      e.preventDefault();
      menu();
    };
    const more = action("ib appMenu", t("more") + " · " + a.name, menu, "more");
    more.setAttribute("aria-haspopup", "dialog");
    wrapper.append(open, more);
    return wrapper;
  }
  details(mac: Mac, a: AppInfo, watching?: RemoteWindow) {
    const { body } = this.sheet.display(a.name + "  ·  " + mac.name);
    const pin = flag(mac.id, a),
      back = () => this.details(mac, a, watching);
    if (watching) body.append(note(watching.title || t("untitled")));
    if (!watching || a.count > 1 || a.simulator) {
      const x = row(a.active ? t("windows") : t("launch"), a.active ? "windows" : "bolt", () => {
        this.sheet.close();
        this.open(mac, a, true);
      });
      x.append(icon("forward"));
      body.append(x);
    }
    const fav = row(t(pin ? "unpin" : "pin"), "star", () => {
      toggle(mac.id, a);
      remember();
      this.sheet.close();
      this.render(true);
    });
    if (pin) fav.classList.add("pinned");
    body.append(fav);
    if (watching) body.append(row(t("desktop"), "monitor", () => this.show({ mac })));
    if (watching) {
      const close = row(t("closeWindow"), "close", () =>
        this.confirmWindow({ mac, app: a, window: watching }, back),
      );
      close.classList.add("destructive");
      body.append(close);
    }
    if ((a.active || !!watching) && a.canQuit) {
      const quit = row(t("quit"), "power", () => this.askQuit(mac, a, back));
      quit.classList.add("destructive");
      body.append(quit);
    }
  }
  askQuit(mac: Mac, a: AppInfo, back?: () => void) {
    this.sheet.confirm(
      t("quitTitle", { app: a.name }),
      t(a.simulator ? "quitSim" : "quitMessage", { mac: mac.name }),
      t("quit"),
      () => this.closeRemote(mac, undefined, a),
      back,
    );
  }
  confirmWindow(d: Destination, back: () => void) {
    const { mac, app, window } = d;
    if (!app || !window) return;
    this.sheet.confirm(
      t("closeTitle", { mac: mac.name }),
      (window.title || app.name) + "\n" + t(app.simulator ? "closeSim" : "closeMessage"),
      t("closeWindow"),
      () => this.closeRemote(mac, window, app),
      back,
    );
  }
  private async closeRemote(mac: Mac, w: RemoteWindow | undefined, a: AppInfo) {
    this.sheet.close();
    if (this.closing) return;
    this.closing = true;
    const host = mac.id;
    // A native receipt confirms dispatch, not that a document-save prompt was accepted.
    try {
      if (w) await get("close", { host, window: w.id });
      else await get("quit", { host, app: a.id });
      if (
        this.watching?.mac.id === host &&
        this.watching.app?.id === a.id &&
        (!w || this.watching.window?.id === w.id)
      ) {
        this.disconnect();
      }
      toast(t("sent"));
    } catch (error) {
      toast(connectionText(String(error), host, a.id));
    } finally {
      this.closing = false;
      this.cached.delete(host);
      window.setTimeout(() => {
        if (this.mac?.id === host && !$("library").hidden && !this.opening)
          void this.choose(this.mac, true);
      }, 950);
    }
  }
  private closing = false;
  private watching?: Destination;
  private show(destination: Destination) {
    if (destination.mac.id !== this.mac?.id) return;
    this.sheet.close();
    this.stopOperation();
    this.save();
    const { mac, app } = destination;
    if (app) {
      used(mac.id, app);
      if (mac.id === this.mac?.id) destination.image = this.art.url(app.icon);
    }
    this.stopLive();
    this.watching = destination;
    this.art.reset("");
    this.fetching?.abort();
    ++this.updateId;
    this.busy = false;
    this.connect(destination);
  }
  returnToLibrary() {
    this.watching = undefined;
    this.sheet.close();
    this.art.reset(this.mac?.id ?? "");
    this.loadingState(false);
    if (this.current) this.render(true);
    if (this.mac) void this.choose(this.mac, true);
    else void this.refresh();
  }
  private stopOperation() {
    this.opening?.abort();
    this.opening = undefined;
    this.operation++;
  }
  private async open(mac: Mac, a: AppInfo, always = false, requestLaunch = false) {
    if (this.closing || this.opening) return;
    const host = mac.id;
    const turn = ++this.operation;
    const request = (this.opening = new AbortController());
    const sheet = this.sheet.display(a.name + "  ·  " + mac.name);
    const cancelled = () => !sheet.shown() || turn !== this.operation;
    sheet.signal.addEventListener(
      "abort",
      () => {
        if (turn === this.operation) this.stopOperation();
      },
      { once: true },
    );
    const loader = el("div", "opening");
    const name = el("p", "", t(a.active && !requestLaunch ? "opening" : "launching"));
    loader.append(el("i", "spinner"), name);
    sheet.body.append(loader);
    try {
      const data = { host, app: a.id };
      let list =
        a.simulator || (a.active && !requestLaunch)
          ? (await get("windows", data, request.signal)).windows
          : [];
      if (cancelled()) return;
      if (a.simulator && !list.some((v) => v.visible)) {
        message(sheet.body, "device", t("noLive"), t("simGone"), t("back"), () => {
          this.sheet.close();
          this.startLive();
        });
        return;
      }
      if (!a.simulator && (!list.length || !list.some((v) => v.visible))) {
        name.textContent = t("launching");
        list = (await get("launch", data, request.signal)).windows;
      }
      if (cancelled()) return;
      if (!list.length) {
        message(sheet.body, "windows", a.name, t("noWindow"), t("desktop"), () =>
          this.show({ mac }),
        );
        return;
      }
      if (list.length === 1 && (!always || !a.active) && list[0].visible) {
        this.show({ mac, app: a, window: list[0] });
        return;
      }
      this.picker(mac, { ...a, active: true, count: list.length }, list);
    } catch (error) {
      if (!cancelled())
        message(sheet.body, "warning", t("error"), connectionText(String(error), host, a.id), t("back"), () =>
          this.sheet.close(),
        );
    } finally {
      if (turn === this.operation) this.opening = undefined;
    }
  }
  private picker(mac: Mac, a: AppInfo, list: RemoteWindow[]) {
    const { body } = this.sheet.display(t(a.simulator ? "chooseSim" : "windows"));
    const again = () => this.picker(mac, a, list);
    body.append(note(mac.name + "  ·  " + a.name + "  ·  " + quantity(list.length)));
    for (const w of list) {
      const title = deviceTitle(a.id, w.title) || t("untitled"),
        box = el("div", "windowRow");
      const detail = windowLabel(a.id, w);
      const card = row(
        title,
        a.simulator ? "device" : "windows",
        () => this.show({ mac, app: a, window: w }),
        detail,
      );
      label(card, title);
      card.append(icon("forward"));
      box.append(
        card,
        action(
          "ib removeWindow",
          t("closeWindow") + " · " + title,
          () => this.confirmWindow({ mac, app: a, window: w }, again),
          "close",
        ),
      );
      body.append(box);
    }
  }
  reconnect(d: Destination) {
    if (d.app?.simulator) {
      this.disconnect();
      return;
    }
    if (d.app) {
      this.open(d.mac, d.app, false);
      return;
    }
    this.show({ mac: d.mac });
  }
}
