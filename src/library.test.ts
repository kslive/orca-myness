import { test, assert } from "orca/testing";
import { query, validReply, activeMac, type native } from "./native.ts";
import { AdaptiveQuality } from "./adaptive.ts";
import { preferences, group, toggle, flag } from "./view/shelf.ts";
import { DirectTouch } from "./view/touch.ts";
import type { AppInfo, Input, Quality, Read } from "./protocol.ts";
const host = "h" + "a".repeat(20),
  app = "org.example.App",
  window = "w" + "b".repeat(32);
test("panel selectors only, no arbitrary names, paths, or commands", () => {
  for (const bad of [
    "",
    "-x",
    ".foo",
    "a..b",
    "file://app",
    "https://example.org",
    "a b",
    "a/b",
    "a\u0000",
    "a\n",
    "a".repeat(256),
  ]) {
    for (const op of ["launch", "quit", "windows"] as const)
      assert.equal(query(op, { host, app: bad }), null);
  }
  for (const v of [{ host, app, path: "other" }, { host, window }, { host }, null, "bad"])
    assert.equal(query("launch", v), null);
  assert.equal(query("close", { host, app }), null);
  assert.equal(query("catalog", { host, app }), null);
  assert.equal(query("hosts", { host }), null);
  assert.equal(query("icons", { host, keys: Array(13).fill("a".repeat(16)) }), null);
  assert.deepEqual(JSON.parse(query("launch", { host, app })!), { op: "launch", host, app });
  assert.deepEqual(JSON.parse(query("close", { host, window })!), { op: "close", host, window });
});
test("do not render malformed native replies", () => {
  assert.ok(
    validReply("hosts", { hosts: [{ name: "Desktop", id: host, nearby: true, kind: "mini" }] }),
  );
  assert.equal(
    validReply("hosts", { hosts: [{ name: "Bad\u202E", id: host, nearby: true, kind: "mini" }] }),
    false,
  );
  assert.equal(
    validReply("windows", {
      simulator: false,
      windows: [{ id: app, title: "Test", visible: true, width: 1, height: 1 }],
    }),
    false,
  );
  assert.equal(validReply("icons", { icons: { ["b".repeat(16)]: "<svg/>" } }), false);
});
const example: AppInfo = {
  id: app,
  name: "Notes",
  group: 0,
  favorite: true,
  recent: 0,
  active: true,
  count: 1,
  icon: "",
  canQuit: true,
  simulator: false,
};
test("favorites and running are independent, search is unique and flags stay per Mac", () => {
  const apps = [
    example,
    {
      ...example,
      id: "org.example.Other",
      name: "Journal",
      favorite: false,
      active: false,
      recent: null,
    },
  ];
  const prefs = preferences(null);
  assert.deepEqual(
    group(host, apps, "all", "", prefs).map((g) => [g.title, g.items.map((v) => v.name)]),
    [
      ["favorites", ["Notes"]],
      ["running", ["Notes"]],
      ["cat0", ["Journal"]],
    ],
  );
  assert.equal(group(host, apps, "all", "notes", prefs).flatMap((g) => g.items).length, 1);
  toggle(host, example, prefs);
  assert.equal(flag(host, example, prefs), false);
  assert.ok(flag("h" + "f".repeat(20), example, prefs));
  assert.equal(group(host, apps, "running", "", prefs)[0].items.length, 1);
  assert.equal(group(host, apps, 0, "", prefs)[0].items.length, 2);
  assert.equal(group(host, apps, "recent", "", prefs)[0].items.length, 1);
  const clean = preferences({
    host: "private",
    quality: "bad",
    pins: { [host]: [app, "--arg"] },
    keys: "bad",
    title: "not saved",
  });
  assert.equal(clean.host, undefined);
  assert.equal(clean.quality, "auto");
  assert.deepEqual(clean.pins[host], [app]);
  assert.equal("title" in clean, false);
});
test("touch taps are primary clicks, cancel can never commit a pending tap", () => {
  const queue: Input[] = [];
  const pad = new DirectTouch((v) => queue.push(v)),
    point = { x: 0.5, y: 0.25 };
  pad.begin(1, point, 360, 760);
  pad.lift(1, point);
  assert.deepEqual(queue, [
    ["m", 16383, 8192],
    ["b", 1, 1],
    ["b", 1, 0],
  ]);
  queue.length = 0;
  pad.begin(2, point, 360, 760);
  pad.cancel();
  pad.lift(2);
  assert.deepEqual(queue, []);
  pad.begin(3, point, 360, 760);
  pad.move(3, { x: 0.5, y: 0.85 });
  pad.lift(3, { x: 0.5, y: 1.04 });
  assert.equal(queue[2][0], "p");
  assert.equal(queue[2][2], 32766);
  assert.deepEqual(queue.at(-1), ["b", 1, 0]);
});
test("two simultaneous contacts move the pinch center and release Option and Shift", () => {
  const q: Input[] = [],
    pad = new DirectTouch((v) => q.push(v));
  pad.begin(1, { x: 0.2, y: 0.3 }, 420, 800);
  pad.begin(2, { x: 0.5, y: 0.3 }, 420, 800);
  pad.move(1, { x: 0.12, y: 0.2 });
  pad.move(2, { x: 0.6, y: 0.23 });
  pad.lift(1);
  const n = q.length;
  pad.lift(2);
  assert.equal(q.length, n);
  assert.deepEqual(
    q.filter((v) => v[0] === "b"),
    [
      ["b", 1, 1],
      ["b", 1, 0],
    ],
  );
  const keys = q.filter((v) => v[0] === "k");
  assert.deepEqual(keys[0], ["k", 18, 1, 4]);
  assert.deepEqual(keys.at(-1), ["k", 18, 0, 0]);
  assert.ok(keys.some((v) => v[1] === 16 && v[2] === 1));
  assert.equal(keys.filter((v) => v[2] === 1).length, keys.filter((v) => v[2] === 0).length);
});
test("hysteresis, bounded profile and no encoder change in the middle of a gesture", () => {
  const controller = new AdaptiveQuality();
  const state = { status: "stream" as const, quality: "auto" as Quality, rtt: 190, level: 2 };
  const read: Read = { session: "test", quality: "auto", elapsed: 180, queue: 5, input: [] };
  const sample = (n: number, input: Input[] = []) =>
    controller.observe(state, { ...read, input }, n * 600);
  sample(1, [["b", 1, 1]]);
  for (let n = 2; n < 10; n++) sample(n);
  assert.equal(state.level, 2);
  sample(10, [["b", 1, 0]]);
  sample(11);
  assert.equal(state.level, 2);
  for (let n = 12; n < 16; n++) sample(n);
  assert.equal(state.level, 1);
  state.rtt = 18;
  read.queue = 0;
  read.elapsed = 25;
  for (let n = 16; n < 34; n++) sample(n);
  assert.equal(state.level, 2);
  read.quality = "light";
  sample(35);
  assert.equal(state.level, 0);
  read.quality = "detail";
  sample(36);
  assert.equal(state.level, 2);
});

import { appleSimulator, androidEmulator, type Activity } from "./protocol.ts";
import { visibleApps, updateStatus, windows } from "./view/activity.ts";
test("incomplete controller snapshots query only the requested Mac's active windows", async () => {
  const signal = new AbortController().signal;
  const other = { host: "local", active: [], devices: [] };
  const request = { host };
  const calls: string[] = [];
  const w = { id: window, title: "Phone", width: 390, height: 848, visible: true };
  const read = (async (op: string, value: { host: string; app?: string }) => {
    assert.equal(value.host, host);
    calls.push(op);
    if (op === "live") return { ok: true, data: { macs: [other] } };
    if (op === "catalog")
      return {
        ok: true,
        data: {
          apps: [
            { id: app, active: true, count: 1 },
            { id: appleSimulator, active: true, count: 1 },
            { id: androidEmulator, active: false, count: 0 },
          ],
        },
      };
    assert.equal(op, "windows");
    assert.equal(value.app, appleSimulator);
    return { ok: true, data: { simulator: true, windows: [w, { ...w, visible: false }] } };
  }) as typeof native;
  const result = await activeMac(request, signal, read);
  assert.deepEqual(calls, ["live", "catalog", "windows"]);
  assert.deepEqual(result, {
    ok: true,
    data: {
      macs: [
        {
          host,
          active: [
            [app, 1],
            [appleSimulator, 1],
          ],
          devices: [{ ...w, app: appleSimulator }],
        },
      ],
    },
  });
});
test("a real zero, loss of local sharing and an offline result never cause a second lookup", async () => {
  const signal = new AbortController().signal;
  const empty = { host, active: [], devices: [] };
  const items = { ok: true, data: { macs: [empty] } };
  const read = (async (op: string) => {
    assert.equal(op, "live");
    return items;
  }) as typeof native;
  assert.deepEqual(await activeMac({ host }, signal, read), items);
  assert.deepEqual(await activeMac({ host: "local" }, signal, read), {
    ok: false,
    error: "denied",
  });
  const fail = (async (op: string) => {
    assert.equal(op, "live");
    return { ok: false, error: "offline" };
  }) as typeof native;
  assert.deepEqual(await activeMac({ host }, signal, fail), { ok: false, error: "offline" });
});
test("running devices are present by identity, not just by bundle or identical names", () => {
  const host2 = "h" + "c".repeat(20);
  const app = appleSimulator;
  const w = { id: window, app, title: "Phone", width: 390, height: 848, visible: true };
  const alt = { ...w, id: "w" + "c".repeat(32) };
  const state: Activity = { host, active: [[app, 2]], devices: [w, alt] };
  assert.equal(query("launch", { host, app }), null);
  assert.equal(query("launch", { host: "local", app: androidEmulator }), null);
  assert.equal(query("quit", { host: "local", app: "com.stablyai.orca" }), null);
  assert.equal(validReply("live", { macs: [state] }), true);
  assert.equal(validReply("live", { macs: [{ ...state, devices: [{ ...w, id: "bad" }] }] }), false);
  assert.equal(
    validReply("live", { macs: [{ ...state, devices: [{ ...w, app: example.id }] }] }),
    false,
  );
  const inactive = { ...example, id: app, simulator: true, active: true, count: 0 };
  assert.deepEqual(visibleApps([inactive]), []);
  const live = updateStatus([], state);
  assert.equal(live.length, 1);
  assert.equal(live[0].count, 2);
  assert.equal(updateStatus(live, state), live);
  assert.deepEqual(updateStatus(live, { ...state, devices: [] }), []);
  const sources = [
    state,
    { host: host2, active: [], devices: [{ ...w, id: "w" + "1".repeat(32) }] },
  ];
  const select = (id: string) =>
    windows({ id, name: "Mac", kind: "book", nearby: true }, sources, () => undefined).map((x) => [
      x.mac.id,
      x.window.id,
    ]);
  assert.deepEqual(select(host), [
    [host, w.id],
    [host, alt.id],
  ]);
  assert.deepEqual(select(host2), [[host2, "w" + "1".repeat(32)]]);
  assert.deepEqual(select("local"), []);
});
