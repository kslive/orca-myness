// Miniatures use vector geometry rather than screenshots of paired machines.
import { ns } from "./icons.ts";
type Props = Record<string, string | number>;
function shape(parent: SVGElement, tag: string, props: Props = {}) {
  const x = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(props)) x.setAttribute(k, String(v));
  parent.append(x);
  return x as SVGElement;
}
function gradient(def: SVGElement, id: string, colors: string[], x2 = 0.36, y2 = 1) {
  const g = shape(def, "linearGradient", { id, x2, y2 });
  colors.forEach((v, i) => shape(g, "stop", { offset: i / (colors.length - 1), "stop-color": v }));
  return "url(#" + id + ")";
}
export function deviceArt(mobile = false) {
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 96 62");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "deviceArt");
  const id = mobile ? "phone" : "desk";
  const defs = shape(svg, "defs");
  const outline = gradient(
    defs,
    id + "steel",
    ["#f0eef9", "#8c919d", "#c0c1cb", "#656879"],
    0.85,
    0.56,
  );
  const chrome = gradient(defs, id + "chrome", ["#737486", "#e6e5f5", "#9190a3"], 1, 0.04);
  const base = gradient(
    defs,
    id + "screen",
    mobile ? ["#0c1838", "#0c427b", "#4d95cc"] : ["#24184d", "#3d2890", "#a38bf7"],
  );
  const wave = gradient(
    defs,
    id + "curve",
    mobile ? ["#3d8ff5", "#8ef4fe", "#fcffff"] : ["#7958f5", "#b4a1ff", "#f6dfff"],
    1,
    0.2,
  );
  const glass = gradient(
    defs,
    id + "glass",
    mobile ? ["#7dbbff", "#2754ab", "#11215c"] : ["#baa8ff", "#7352d2", "#332585"],
  );
  function display(host: SVGElement, tw: number, th: number, r: number, prefix: string) {
    shape(host, "rect", {
      width: tw,
      height: th,
      rx: r,
      fill: "#0f1018",
      stroke: outline,
      "stroke-width": 1,
    });
    const inset = 2.2;
    const clip = shape(defs, "clipPath", { id: prefix + "bounds" });
    const rect = { x: inset, y: inset, width: tw - inset * 2, height: th - inset * 2, rx: r - 1.6 };
    shape(clip, "rect", rect);
    const scene = shape(host, "g", { "clip-path": "url(#" + prefix + "bounds)" });
    shape(scene, "rect", { ...rect, fill: base });
    const terrain = shape(scene, "g", {
      transform: "scale(" + tw / 100 + " " + th / 70 + ")",
      class: "ocean",
    });
    shape(terrain, "path", { d: "M-8 38C25 84 54 12 111 25V80H-8Z", fill: glass });
    shape(terrain, "path", { d: "M-8 42C16 60 39 67 114 9L111 72H-2Z", fill: base });
    for (let i = 0; i < 16; i++) {
      const k = i / 15;
      shape(terrain, "path", {
        d:
          "M-9 " +
          (18 + k * 42) +
          " C24 " +
          (78 - k * 3) +
          " 57 " +
          (3 + 50 * k) +
          " 111 " +
          (27 - 16 * k),
        stroke: wave,
        "stroke-width": 0.6 + k * 0.6,
        opacity: 0.3 + 0.65 * k,
        fill: "none",
      });
    }
  }
  if (mobile) {
    const b = shape(svg, "g", { transform: "translate(10 11) rotate(-8 29 20)", class: "tablet" });
    display(b, 59, 43, 4.6, "tablet");
    const p = shape(svg, "g", { transform: "translate(52 3) rotate(7 14 28)", class: "phone" });
    display(p, 29, 55, 6.6, "phone");
    shape(p, "rect", { x: 10, y: 3.3, width: 9, height: 2.6, rx: 1.3, fill: "#090d14" });
    shape(p, "rect", { x: 9, y: 50, width: 11, height: 1, rx: 0.5, fill: "#fff", opacity: 0.78 });
  } else {
    shape(svg, "path", { d: "M41 47h14l2 11 4 1v1H35v-1l4-1Z", fill: chrome });
    const monitor = shape(svg, "g", { transform: "translate(6 3)" });
    display(monitor, 84, 47, 3.8, "monitor");
  }
  return svg;
}
