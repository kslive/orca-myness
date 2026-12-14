import { createRequire } from "node:module";

import { join } from "node:path";

import { readFileSync as read } from "node:fs";
import assert from "node:assert/strict";
const require = createRequire(process.argv[3]);
const { chromium, webkit } = require("playwright");
const v = join(process.cwd(), "src", "view") + "/";
const esbuild = require("esbuild");
const JS = esbuild.buildSync({
  entryPoints: [v + "main.ts"],
  tsconfigRaw: {},
  bundle: true,
  format: "iife",
  write: false,
  target: "es2022",
}).outputFiles[0].text;
const html = read(v + "index.html", "utf8").replace('type="module" src="main.ts"', 'src="main.js"');
const mock = read("checks/sample.js", "utf8");
const { version } = JSON.parse(read("orca-plugin.json", "utf8"));
assert.equal(JSON.parse(read("package.json", "utf8")).version, version);
const lock = JSON.parse(read("package-lock.json", "utf8"));
assert.equal(lock.version, version);
assert.equal(lock.packages[""].version, version);
for (const doc of ["README.md", "README.ru.md"]) {
  const ref = read(doc, "utf8").match(/orca plugin install kslive\/orca-myness --ref v(\S+)/);
  assert.equal(ref?.[1], version, doc);
}
const browserFor = (engine) => (engine === "webkit" ? webkit : chromium).launch({ headless: true });
async function make(browser, width = 404, height = 896, lang = "ru", options = {}) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: options.scale ?? 1,
    hasTouch: !!options.touch,
    isMobile: !!options.touch,
    colorScheme: "dark",
    reducedMotion: options.reduce ? "reduce" : "no-preference",
  });
  const errors = [];
  page.errors = errors;
  page.setDefaultTimeout(4500);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("JS ERROR", e.message, (e.stack || "").split("\n").slice(1, 3));
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 164));
  });
  await page.route("**/*", (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    const answer =
      name === "main.js"
        ? { body: JS, contentType: "application/javascript" }
        : name === ""
          ? { body: html, contentType: "text/html; charset=utf-8" }
          : ["view.css", "Geist-Variable.woff2", "ui/orca-ui.css"].includes(name)
            ? {
                body: read(v + name),
                contentType: name.endsWith("woff2") ? "font/woff2" : "text/css",
              }
            : { status: 404 };
    return route.fulfill(answer);
  });
  await page.addInitScript({
    content: mock + '\nwindow.orca.locale="' + lang + '";\n' + (options.before || ""),
  });
  await page.goto("https://myness.invalid/");
  await page.evaluate(() => document.fonts.ready);
  return page;
}
async function overflow(page) {
  return await page.evaluate(() =>
    Array.from(
      document.querySelectorAll(
        "button,.mast,svg,.name>strong,.appStatus,.tile-label>*,.segments,.sheet-head,.query,.metric,.quick,.trace,.choice,.identity,.openApp,.item,.idtext>.strong,.catalogTools,.statNum,#telemetry,#control,#panel,#scroll,#overlay,#body,#player,#home,#stats,#catalog",
      ),
    )
      .filter(
        (n) => n.clientWidth && n.scrollWidth > n.clientWidth + 2 && n.getClientRects().length,
      )
      .map((n) => [
        (n.id || n.className || n.tagName).toString().slice(0, 20),
        n.clientWidth,
        n.scrollWidth,
      ])
      .slice(0, 10),
  );
}
const engine = process.argv[2] || "chromium";
const b = await browserFor(engine);
async function androidPanel(lang, x, y) {
  const p = await make(b, x, y, lang, { touch: true, scale: 2 });
  const local = "w" + "24".padStart(32, "0");
  try {
    await p.waitForSelector(".liveDevice");
    await p.evaluate((id) => {
      test.devices = [[], [], [], [{
        id, app: "org.android.emulator.window", title: "Android Emulator - Demo:5554",
        width: 43, height: 130, visible: true,
      }]];
      test.overrides = { simulator: false };
      const request = orca.plugin.request;
      test.batches = [];
      orca.plugin.request = async (op, data, o) => {
        if (op === "screen.raise") {
          test.overrides.shelved = false;
          return { accepted: true };
        }
        if (op === "screen.read" && data.input.length) test.batches.push(data.input);
        return request(op, data, o);
      };
    }, local);
    await p.locator(".host").last().tap();
    const card = p.locator("#devices .liveDevice");
    await card.waitFor();
    assert.equal(await card.count(), 1);
    assert.equal(await card.locator("strong").textContent(), "Demo:5554");
    assert.equal(await card.locator(".deviceSize").textContent(), lang === "ru" ? "Свёрнуто" : "Hidden");
    assert.equal((await card.getAttribute("title")).includes("43 × 130"), false);
    await card.tap();
    await p.waitForSelector("#panel.live");
    assert.equal(await p.locator("#remote").textContent(), "Demo:5554");
    assert(await p.locator("#touchMode").isHidden());
    const hit = async (fx, fy) => {
      const area = await p.locator("#screen").boundingBox();
      const xx = Math.round(area.x + area.width * fx), yy = Math.round(area.y + area.height * fy);
      const old = await p.evaluate(() => test.batches.length);
      await p.touchscreen.tap(xx, yy);
      await p.waitForFunction((start) => test.batches.slice(start).flat().some(
        (e) => e[0] === "b" && e[2] === 0,
      ), old);
      const seq = await p.evaluate((start) => test.batches.slice(start).flat(), old);
      const hit = seq.findIndex((e) => e[0] === "b" && e[2] === 1);
      assert(hit > 0);
      assert.deepEqual(seq.filter(([kind]) => kind === "b"), [["b", 1, 1], ["b", 1, 0]]);
      const [kind, px, py] = seq[hit - 1];
      assert.equal(kind, "m");
      assert(Math.abs(area.x + area.width * px / 32766 - xx) <= 1);
      assert(Math.abs(area.y + area.height * py / 32766 - yy) <= 1);
    };
    await hit(0.13, 0.17);
    // An iPad can receive a trackpad hover between a finger down and up.
    // The tap belongs to the finger, regardless of earlier pointer position.
    await p.evaluate(() => {
      const stage = document.querySelector("#stage");
      const canvas = document.querySelector("#screen");
      stage.addEventListener("pointerdown", () => {
        const r = canvas.getBoundingClientRect();
        stage.dispatchEvent(new PointerEvent("pointermove", {
          pointerType: "mouse", pointerId: 99, clientX: r.left + 5, clientY: r.top + 5,
        }));
      }, { once: true });
    });
    await hit(0.86, 0.84);
    // Playwright's touchscreen emits full taps. Use a synthetic contact to
    // separate a long hold from its release and exercise interruption.
    await p.evaluate(() => {
      const stage = document.querySelector("#stage");
      const r = document.querySelector("#screen").getBoundingClientRect();
      test.batches = [];
      test.contact = (type, fraction = 0.5) => {
        const original = stage.setPointerCapture;
        stage.setPointerCapture = () => {};
        try {
          stage.dispatchEvent(new PointerEvent(type, {
            pointerId: 91, pointerType: "touch", clientX: r.left + fraction * r.width,
            clientY: r.top + r.height / 2, cancelable: true,
          }));
        } finally {
          stage.setPointerCapture = original;
        }
      };
      test.contact("pointerdown");
    });
    await p.waitForFunction(() => test.batches.flat().some(([k, , down]) => k === "b" && down));
    await p.evaluate(() => {
      const stage = document.querySelector("#stage");
      const r = document.querySelector("#screen").getBoundingClientRect();
      const nearEdge = { clientX: r.left + 2, clientY: r.top + 2 };
      stage.dispatchEvent(new WheelEvent("wheel", { ...nearEdge, deltaY: 40 }));
      stage.dispatchEvent(new PointerEvent("pointermove", {
        ...nearEdge, pointerId: 92, pointerType: "mouse",
      }));
      test.contact("pointermove", 0.7);
      test.contact("pointerup", 0.7);
    });
    await p.waitForFunction(() => test.batches.flat().some(([k, , down]) => k === "b" && !down));
    const drag = await p.evaluate(() => test.batches.flat());
    assert.deepEqual(drag.filter(([k]) => k === "b"), [["b", 1, 1], ["b", 1, 0]]);
    assert(!drag.some(([k]) => k === "w"));
    const moves = drag.filter(([k]) => k === "m");
    assert(Math.abs(moves[0][1] / 32766 - 0.5) < 0.01);
    assert(Math.abs(moves.at(-1)[1] / 32766 - 0.7) < 0.01);
    await p.evaluate(() => {
      test.batches = [];
      test.contact("pointerdown");
      test.contact("pointercancel");
    });
    await p.waitForFunction(() => test.batches.flat().some(([k]) => k === "reset"));
    await p.waitForTimeout(100);
    assert(!await p.evaluate(() => test.batches.flat().some(([k]) => k === "b")));
    await p.tap("#more");
    await hit(0.45, 0.60);
    await p.tap("#fit");
    await p.evaluate(() => { test.overrides.shelved = true; });
    await p.waitForSelector("#retry");
    await p.tap("#retry");
    await p.waitForSelector("#panel.live");
    assert.equal(await p.evaluate(() => test.session), 1);
    for (const [reason, hint] of [
      ["denied", lang === "ru" ? "универсальный доступ" : "Accessibility"],
      ["video", "2.2.4"],
      ["offline", lang === "ru" ? "Этот Mac в Orca" : "This Mac in Orca"],
      ["gone", lang === "ru" ? "Симулятор закрыт" : "simulator is closed"],
    ]) {
      await p.evaluate((reason) => {
        test.overrides = { simulator: false, status: "error", reason, frames: [] };
      }, reason);
      await p.waitForSelector("#failureSign");
      const message = await p.locator("#detail").textContent();
      assert(message.includes(hint), message);
      assert(!message.includes("Bridge"), message);
      await p.evaluate(() => { test.overrides = { simulator: false }; });
      await p.tap("#retry");
      if (reason !== "gone") await p.waitForSelector("#panel.live");
    }
    await p.waitForSelector("#library");
    const report = await p.evaluate(() => ({
      targets: test.calls.filter(([op]) => op === "screen.open").map(([, d]) => [d.host, d.window]),
      launch: test.calls.some(([op]) => op === "library.launch"), peak: test.peak,
    }));
    assert(report.targets.length > 1 && report.targets.every(([mac, id]) => mac === "local" && id === local));
    assert(!report.launch);
    assert.equal(report.peak, 1);
    assert.deepEqual(p.errors, []);
    console.log("PASS Android", lang, x);
  } finally {
    await p.close();
  }
}

async function localSleep(lang) {
  const p = await make(b, 398, 861, lang, { touch: true, before: `
    test.prefs["panel.v2"] = { host: "local" };
    test.asleep = true;
    const run = orca.plugin.request;
    orca.plugin.request = async (op, arg, options) => {
      if (test.asleep && op === "library.hosts")
        return {ok:true, data:{hosts:test.hosts.filter(h => h.id !== "local")}};
      if (test.asleep && arg?.host === "local") {
        if (op === "library.live" && test.stall) {
          await new Promise(resolve => { test.release = resolve; });
          return run(op, arg, options);
        }
        return {ok:false, error:"offline"};
      }
      return run(op, arg, options);
    };` });
  const selected = p.locator('#hosts [aria-pressed="true"]');
  try {
    await selected.waitFor();
    assert.equal(await selected.getAttribute("data-host"), "local");
    await p.waitForSelector("#empty");
    assert((await p.locator("#empty").textContent()).includes(lang === "ru" ? "Разблокируй" : "Unlock"));
    assert.equal(await p.locator("#home").isVisible(), false);
    assert(!await p.evaluate(() => test.calls.some(([, arg]) => arg?.host && arg.host !== "local")));
    await p.evaluate(() => {
      test.devices = [[],[],[],[{
        id: "w" + "9".padStart(32, "0"), app: "org.android.emulator.window",
        title: "Android Emulator - Test:5554", width: 400, height: 900, visible: true,
      }]];
      test.asleep = false;
    });
    await p.waitForSelector("#devices .liveDevice", { timeout: 10000 });
    assert.equal(await selected.getAttribute("data-host"), "local");
    assert.equal(await p.locator("#devices .liveDevice").count(), 1);
    assert.equal(await p.locator("#devices .liveDevice strong").textContent(), "Test:5554");
    // Disappearing while selected must revoke stale targets immediately.
    await p.evaluate(() => { test.asleep = true; });
    if (lang === "en") await p.tap("#refresh");
    await p.waitForSelector("#empty", { timeout: 8000 });
    assert.equal(await selected.getAttribute("data-host"), "local");
    assert.equal(await p.locator("#devices .liveDevice").count(), 0);
    assert.equal(await p.locator("#catalog").textContent(), "");
    assert.equal(await p.evaluate(() => test.prefs["panel.v2"].host), "local");
    assert(!await p.evaluate(() => test.calls.some(([op]) => /screen\.open|library\.launch/.test(op))));
    // A reply from the controller can arrive after a manual switch.
    if (lang === "ru") {
      await p.evaluate(() => { test.stall = true; });
      await p.waitForFunction(() => !!test.release, undefined, { timeout: 8500 });
    }
    const choice = p.locator('#hosts .host').first();
    const id = await choice.getAttribute("data-host");
    assert.notEqual(id, "local");
    await choice.tap();
    await p.waitForSelector("#home");
    await p.evaluate(() => {
      test.asleep = false;
      test.release?.();
    });
    await p.tap("#refresh");
    await p.waitForSelector('#hosts [data-host="local"]:not(.away)');
    assert.equal(await selected.getAttribute("data-host"), id);
    assert.deepEqual(p.errors, []);
    console.log("PASS selected local host through sleep, wake and manual switch", lang);
  } finally { await p.close(); }
}

async function recovery() {
  const p = await make(b, 456, 974, "en", { touch: true });
  try {
    await p.waitForSelector(".liveDevice");
    await p.evaluate(() => {
      const request = orca.plugin.request;
      let limited = true;
      let faults = 0;
      test.input = [];
      orca.plugin.request = async (op, data, o) => {
        if (limited && op === "library.hosts") {
          limited = false;
          throw Object.assign(new Error("limited"), { code: "rate_limited" });
        }
        if (op === "screen.read") {
          test.input.push(...data.input);
          if (data.input.some(([type]) => type === "b")) faults = 3;
          if (faults > 0) {
            faults--;
            throw Object.assign(new Error("stale"), { code: "unavailable" });
          }
        }
        return request(op, data, o);
      };
    });
    await p.tap("#refresh");
    await p.waitForFunction(() =>
      document.querySelector("#summary").textContent.includes("Reconnecting"),
    );
    assert.equal(await p.locator(".liveDevice").count(), 3);
    await p.waitForFunction(() => document.querySelector("#summary").textContent.includes("4 / 4"));
    await p.locator(".liveDevice").first().tap();
    await p.waitForSelector("#panel.live");
    await p.tap("#screen");
    await p.waitForFunction(() => test.session === 2 && document.querySelector("#panel.live"));
    const r = await p.evaluate(() => ({
      targets: test.calls.filter(([op]) => op === "screen.open").map(([, d]) => [d.host, d.window]),
      launches: test.calls.filter(([op]) => op === "library.launch").length,
      peak: test.peak,
      downs: test.input.filter(([k, , v]) => k === "b" && v === 1).length,
    }));
    assert.equal(r.targets.length, 2);
    assert.deepEqual(r.targets[0], r.targets[1]);
    assert.equal(r.launches, 0);
    assert.equal(r.peak, 1);
    assert.equal(r.downs, 1);
    await p.tap("#leave");
    assert.deepEqual(p.errors, []);
    console.log("PASS panel recovery and at-most-once input");
  } finally {
    await p.close();
  }
}
async function bridgeDrop() {
  const p = await make(b, 430, 900, "en", { touch: true });
  try {
    await p.waitForSelector(".liveDevice");
    await p.evaluate(() => {
      const request = orca.plugin.request;
      orca.plugin.request = async (op, data, o) => {
        const answer = await request(op, data, o);
        if (op === "screen.read" && test.drop) {
          const reason = test.drop;
          test.drop = null;
          return { ...answer, status: "error", reason, frames: [] };
        }
        return answer;
      };
    });
    await p.locator(".liveDevice").first().tap();
    await p.waitForSelector("#panel.live");
    await p.evaluate(() => {
      test.drop = "offline";
    });
    await p.waitForFunction(() => test.session === 2 && document.querySelector("#panel.live"));
    const calls = await p.evaluate(() =>
      test.calls.filter(([op]) => op === "screen.open").map(([, d]) => [d.host, d.window]),
    );
    assert.deepEqual(calls[0], calls[1]);
    await p.evaluate(() => {
      test.drop = "offline";
    });
    await p.waitForSelector("#failureSign");
    await p.tap("#leave");
    await p.waitForSelector("#library");
    await p.locator(".liveDevice").first().tap();
    await p.waitForSelector("#panel.live");
    await p.evaluate(() => {
      test.drop = "gone";
    });
    await p.waitForSelector("#failureSign");
    await p.waitForTimeout(820);
    assert.equal(await p.evaluate(() => test.session), 3);
    await p.tap("#leave");
    await p.waitForSelector("#library");
    await p.locator(".liveDevice").first().tap();
    await p.waitForSelector("#panel.live");
    await p.evaluate(() => {
      test.drop = "timeout";
    });
    await p.waitForFunction(() =>
      document.querySelector("#messageTitle").textContent.includes("Reconnecting"),
    );
    await p.tap("#leave");
    await p.waitForTimeout(820);
    const result = await p.evaluate(() => [
      test.streams,
      test.peak,
      test.session,
      test.calls.some(([op]) => op === "library.launch"),
    ]);
    assert.deepEqual(result, [0, 1, 4, false]);
    assert.deepEqual(p.errors, []);
    console.log("PASS Bridge recovery, terminal states and cancellation");
  } finally {
    await p.close();
  }
}
const g = async ([x, y, lang]) => {
  const p = await make(b, x, y, lang, { touch: true, reduce: x === 320 });
  p.setDefaultTimeout(7500);
  try {
    await p.waitForSelector("#devices .liveDevice");
    await p.waitForSelector(".item img");
    assert.equal(await p.locator(".liveDevice").count(), 3);
    assert(await p.locator("#devices").evaluate((el) => el.scrollWidth === el.clientWidth));
    assert.equal(await p.locator("#hosts .host").count(), 4);
    assert(
      await p
        .locator("#hosts .host strong")
        .evaluateAll((items) => items.every((el) => el.clientWidth >= el.scrollWidth - 1)),
    );
    assert.deepEqual(await overflow(p), []);
    await p.tap("#settings");
    await p.waitForSelector("#body .about");
    assert.equal((await p.locator("#body .about").innerText()).split("·").pop().trim(), version);
    await p.tap("#dismiss");
    await p.evaluate(() => {
      window.test.devices = [[], [], [], []];
    });
    await p.waitForSelector("#sim", { state: "hidden" });
    assert.equal(await p.locator("#devices .liveDevice").count(), 0);
    assert.equal(await p.locator("#catalog .openApp[title=Simulator]").count(), 0);
    await p.evaluate(() => {
      const row = {
        title: "Demo",
        app: "com.apple.iphonesimulator",
        width: 452,
        height: 868,
        visible: true,
      };
      test.devices[1] = [21, 22].map((i) => ({ ...row, id: "w" + String(i).padStart(32, "0") }));
      test.devices[3] = [
        { ...row, app: "org.android.emulator.window", id: "w" + "23".padStart(32, "0") },
      ];
    });
    await p.locator(".host").nth(1).tap();
    await p.waitForSelector("#devices .liveDevice");
    assert.equal(await p.locator("#devices .liveDevice").count(), 2);
    assert.deepEqual(await p.locator(".hostName").allTextContents(), ["Atlas", "Atlas"]);
    await p.tap("#sim");
    await p.waitForSelector("#body .windowRow");
    assert.equal(await p.locator(".windowRow").count(), 2);
    await p.evaluate(() => test.devices[1].shift());
    await p.waitForFunction(() => document.querySelectorAll(".windowRow").length === 1);
    await p.tap("#dismiss");
    await p.locator(".host").nth(2).tap();
    await p.waitForSelector("#sim", { state: "hidden" });
    assert.equal(await p.locator("#devices .liveDevice").count(), 0);
    await p.locator(".host").last().tap();
    await p.waitForSelector("#devices .liveDevice");
    assert.equal(await p.locator("#devices .liveDevice").count(), 1);
    await p.tap("#sim");
    await p.waitForSelector("#body .windowRow");
    assert.equal(await p.locator(".windowRow").count(), 1);
    await p.locator(".windowRow .choice").last().tap();
    await p.waitForSelector("#panel.live");
    const [reqs, launch, peak] = await p.evaluate(() => [
      test.calls.filter(([op]) => op === "screen.open"),
      test.calls.some(([op]) => op === "library.launch"),
      test.peak,
    ]);
    assert.equal(peak, 1);
    assert.equal(reqs.length, 1);
    assert.equal(launch, false);
    assert.equal(reqs[0][1].host, "local");
    assert.equal(reqs[0][1].window, "w" + "23".padStart(32, "0"));
    await p.tap("#leave");
    await p.waitForSelector("#library");
    await p.evaluate(() => {
      test.devices = [[], [], [], []];
      test.catalog[2].count = 0;
    });
    await p.waitForSelector("#sim", { state: "hidden" });
    await p.locator(".host").first().tap();
    await p.evaluate(() => {
      test.catalog[2].count = 1;
      test.catalog[2].active = true;
      test.devices[0] = [
        {
          id: "w" + "20".padStart(32, "0"),
          title: "Demo",
          app: "com.apple.iphonesimulator",
          width: 400,
          height: 890,
          visible: true,
        },
      ];
    });
    await p.waitForSelector("#devices .liveDevice");
    await p.evaluate(() => {
      test.catalog[2].count = 0;
      test.devices = [[], [], [], []];
      const orig = orca.plugin.request;
      orca.plugin.request = (op, data, o) =>
        op === "library.windows"
          ? Promise.resolve({ ok: true, data: { windows: [], simulator: true } })
          : orig(op, data, o);
    });
    await p.locator("#catalog .openApp[title=Simulator]").first().tap();
    await p.waitForSelector("#body .noticeIcon");
    assert.equal(await p.evaluate(() => test.calls.some(([op]) => op === "library.launch")), false);
    assert.deepEqual(p.errors, []);
    console.log("PASS", x, lang);
  } finally {
    await p.close();
  }
};
try {
  const results = await Promise.allSettled(
    [
      [320, 698, "en"],
      [375, 815, "ru"],
      [410, 900, "en"],
      [768, 989, "ru"],
      [1300, 974, "en"],
    ]
      .map(g)
      .concat(recovery(), bridgeDrop(), localSleep("en"), localSleep("ru"), androidPanel("ru", 494, 973), androidPanel("en", 376, 820)),
  );
  for (const r of results)
    if (r.status === "rejected") {
      console.log(String(r.reason.stack).slice(0, 600));
      process.exitCode = 1;
    }
} finally {
  await b.close();
}
