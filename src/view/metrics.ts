import { type Watch, modes } from "../protocol.ts";
import { $, el, ns, btn } from "./icons.ts";
import { t, unit, type Label } from "./i18n.ts";
import type { Video } from "./video.ts";
type Sample = { fps: number; mbps: number; ms: number; via: number };
export function duration(seconds: number) {
  const two = (v: number) => String(Math.floor(v)).padStart(2, "0");
  return (
    (seconds >= 3600 ? two(seconds / 3600) + ":" : "") +
    two((seconds / 60) % 60) +
    ":" +
    two(seconds % 60)
  );
}
function graph(title: Label, series: number[], color: string, value: string) {
  const box = el("div", "trace"),
    svg = document.createElementNS(ns, "svg");
  box.style.setProperty("--trace", color);
  svg.setAttribute("viewBox", "0 0 120 28");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  if (series.length) {
    const max = Math.max(1, ...series) * 1.12,
      last = series.length - 1;
    const points = series.map(
      (v, i) => [119 - ((last - i) * 118) / 44, 26 - (v * 24) / max] as const,
    );
    const line = document.createElementNS(ns, "path");
    const path = points
      .map(([x, y], i) => (i ? "L" : "M") + x.toFixed(2) + " " + y.toFixed(2))
      .join("");
    line.setAttribute("d", path);
    const shade = document.createElementNS(ns, "path");
    shade.setAttribute("d", path + "V28H" + points[0][0] + "Z");
    shade.setAttribute("class", "area");
    const point = document.createElementNS(ns, "circle");
    point.setAttribute("r", "1.6");
    point.setAttribute("cx", "119");
    point.setAttribute("cy", String(points[last][1]));
    svg.append(shade, line, point);
  }
  box.append(el("small", "", t(title)), el("strong", "", value), svg);
  return box;
}
export class Telemetry {
  private local = false;
  private start = performance.now();
  private previous = 0;
  private bytes = 0;
  private samples: Sample[] = [];
  private last?: Watch;
  private size = "";
  private skipped = 0;
  private queue = 0;
  private rpcs: number[] = [];
  private current?: Sample;
  private tip = "";
  constructor() {
    btn("telemetry").onclick = () => this.toggle(!!$("stats").hidden);
  }
  toggle(show: boolean) {
    $("stats").hidden = !show;
    btn("telemetry").setAttribute("aria-expanded", String(show));
    this.paint();
  }
  reset(local = false) {
    this.local = local;
    this.start = this.previous = performance.now();
    this.samples = [];
    this.rpcs = [];
    this.current = this.last = undefined;
    this.bytes = 0;
    this.tip = "";
    this.skipped = 0;
    $("stats").replaceChildren();
    for (const id of ["rtt", "rate", "fps"]) $(id).textContent = "—";
    this.toggle(false);
  }
  sample(s: Watch, video: Video, ms: number, canvas: HTMLCanvasElement) {
    const now = performance.now();
    this.rpcs.push(ms);
    const elapsed = now - this.previous;
    if (elapsed < 950) return;
    const fps = Math.round((1000 * video.fps()) / elapsed);
    const mbps = Math.max(0, ((s.bytes - this.bytes) * 8) / elapsed / 1000);
    const via = Math.round(this.rpcs.reduce((a, b) => a + b, 0) / this.rpcs.length);
    this.current = { ms: s.rtt, mbps, fps, via };
    this.rpcs = [];
    this.bytes = s.bytes;
    this.previous = now;
    this.samples.push(this.current);
    if (this.samples.length > 45) this.samples.shift();
    this.size = canvas.hidden ? "—" : canvas.width + " × " + canvas.height;
    this.skipped = video.skipped + s.skipped;
    this.queue = video.queue;
    // Do not retain frame payloads in the diagnostics history.
    this.last = { ...s, frames: [] };
    this.paint();
  }
  paint() {
    const v = this.current,
      s = this.last;
    if (!s || !v) return;
    const lag = v.via + " " + t("ms"),
      fps = v.fps + " " + t("fps"),
      speed = unit(v.mbps, v.mbps < 0.1 ? 2 : 1) + " " + t("mbps");
    $("rtt").textContent = lag;
    $("rate").textContent = speed;
    $("fps").textContent = fps;
    $("rtt").parentElement?.classList.toggle("slow", v.via > 145);
    const codec = s.codec === "avc" ? "H.264" : "JPEG";
    const tip = [
      (s.quality === "auto" ? t("auto") + " · " : "") + t(modes[s.level + 1]),
      this.size,
      codec,
    ].join("   ·   ");
    if (this.tip !== tip || $("tip").textContent !== tip) {
      this.tip = tip;
      $("tip").textContent = tip;
    }
    if ($("stats").hidden) return;
    const root = el("div", "traces");
    root.append(
      graph(
        "response",
        this.samples.map((i) => i.via),
        "var(--ok)",
        lag,
      ),
      graph(
        "speed",
        this.samples.map((i) => i.mbps),
        "var(--violet)",
        speed,
      ),
      graph(
        "display",
        this.samples.map((i) => i.fps),
        "var(--sky)",
        fps,
      ),
    );
    const metrics = el("div", "details");
    const add = (name: Label, value: string) => {
      const item = el("div", "metric");
      item.append(el("small", "", t(name)), el("b", "", value));
      metrics.append(item);
    };
    add(this.local ? "localLink" : "network", v.ms ? v.ms + " " + t("ms") : "—");
    add("time", duration(Math.floor((performance.now() - this.start) / 1000)));
    add("received", String(s.received));
    add("traffic", unit(s.bytes / 1e6) + " " + t("mb"));
    add("dropped", String(this.skipped));
    add("queue", String(this.queue));
    add("source", s.captureFps + " " + t("fps"));
    add("codec", codec);
    $("stats").replaceChildren(
      el("small", "chartTitle", t("chart")),
      root,
      metrics,
      el("p", "chartHint", t(this.local ? "localExplain" : "explain")),
    );
  }
}
