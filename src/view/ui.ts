import { modes, type Quality } from "../protocol.ts";
import { $, btn, action, icon, label, el, type Glyph } from "./icons.ts";
import { t, qualityHint, language, localize, type Language, type Label } from "./i18n.ts";
import { prefs, remember } from "./shelf.ts";

export function translate() {
  document.querySelectorAll<HTMLElement>("[data-text]").forEach((v) => {
    v.textContent = t(v.dataset.text as Label);
  });
  document.querySelectorAll<HTMLElement>("[data-tip]").forEach((v) => {
    const text = t(v.dataset.tip as Label);
    if (v instanceof HTMLButtonElement) label(v, text);
    else v.setAttribute("aria-label", text);
  });
  for (const [id, title] of [
    ["query", "search"],
    ["text", "type"],
  ] as const) {
    const node = $<HTMLInputElement>(id);
    node.placeholder = t(title);
    node.setAttribute("aria-label", node.placeholder);
  }
}
export function initIcons() {
  document.querySelectorAll("[data-g]").forEach((v) => {
    const g = (v as HTMLElement).dataset.g as Glyph;
    v.prepend(icon(g));
  });
}
let hide: number | undefined;
export function toast(text: string) {
  const e = $("toast");
  e.textContent = text;
  e.hidden = false;
  window.clearTimeout(hide);
  hide = window.setTimeout(() => (e.hidden = true), 3200);
}
export function note(text: string) {
  return el("p", "subtle", text);
}
export function heading(text: string) {
  return el("h3", "section-heading", text);
}
export function row(text: string, g: Glyph, fn: () => void, secondary?: string) {
  const a = action("choice", text, fn, g),
    body = el("span", "choiceText");
  body.append(el("span", "", text));
  if (secondary) body.append(el("small", "", secondary));
  a.append(body);
  return a;
}
export function button(text: string, fn: () => void, cls = "primaryButton") {
  const b = action(cls, text, fn);
  b.textContent = text;
  return b;
}
export function message(
  root: Element,
  g: Glyph,
  title: string,
  hint?: string,
  actionName?: string,
  doIt?: () => void,
) {
  const fragment = document.createDocumentFragment(),
    sign = el("i", "noticeIcon");
  sign.append(icon(g));
  fragment.append(sign, el("strong", "", title));
  if (hint) fragment.append(el("p", "", hint));
  if (actionName && doIt) fragment.append(button(actionName, doIt));
  root.replaceChildren(fragment);
}
export function segments<K extends string>(
  root: HTMLElement,
  items: readonly K[],
  chosen: K,
  name: (v: K) => string,
  choose: (v: K) => void,
) {
  root.style.setProperty("--n", String(items.length));
  const marker = el("i", "segmentPill");
  function sync() {
    root.style.setProperty("--i", String(Math.max(0, items.indexOf(chosen))));
    root
      .querySelectorAll("button")
      .forEach((b, i) => b.setAttribute("aria-pressed", String(chosen === items[i])));
  }
  root.replaceChildren(
    marker,
    ...items.map((v) =>
      button(
        name(v),
        () => {
          if (v === chosen) return;
          chosen = v;
          sync();
          choose(v);
        },
        "segment",
      ),
    ),
  );
  sync();
}
export function qualitySelector(
  root: HTMLElement,
  hint: HTMLElement,
  onchange?: (q: Quality) => void,
) {
  segments(root, modes, prefs.quality, t, (value) => {
    prefs.quality = value;
    remember();
    hint.textContent = qualityHint(value);
    onchange?.(value);
  });
  hint.textContent = qualityHint(prefs.quality);
}
export function motion() {
  document.documentElement.classList.toggle("still", !prefs.motion);
}
export class Sheet {
  private back?: () => void;
  private prev?: HTMLElement;
  private token = 0;
  private abort?: AbortController;
  private overlay = $("overlay");
  private sheet = $("sheet");
  private body = $("body");
  get open() {
    return !this.overlay.hidden;
  }
  constructor() {
    btn("dismiss").onclick = () => this.close();
    btn("goBack").onclick = () => this.back?.();
    this.overlay.onpointerdown = (e) => {
      if (e.target === this.overlay) this.close();
    };
    document.addEventListener(
      "keydown",
      (e) => {
        if (!this.open) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (this.back) this.back();
          else this.close();
          return;
        }
        if (e.key !== "Tab") return;
        const list = Array.from(
          this.sheet.querySelectorAll<HTMLElement>(
            "button:not([disabled]),input:not([disabled]),[tabindex='0']",
          ),
        ).filter((n) => n.getClientRects().length);
        const ix = list.indexOf(document.activeElement as HTMLElement);
        if (!list.length || ix < 0 || (e.shiftKey ? ix === 0 : ix === list.length - 1)) {
          e.preventDefault();
          (e.shiftKey ? list.at(-1) : list[0])?.focus({ preventScroll: true });
        }
      },
      true,
    );
  }
  close() {
    if (!this.open) return;
    ++this.token;
    this.abort?.abort();
    this.abort = undefined;
    this.overlay.hidden = true;
    this.body.replaceChildren();
    $("library").inert = $("player").inert = false;
    const prev = this.prev;
    this.prev = undefined;
    this.back = undefined;
    if (prev?.isConnected) prev.focus({ preventScroll: true });
  }
  display(title: string, back?: () => void) {
    if (!this.open) {
      this.prev =
        document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      $("library").inert = $("player").inert = true;
      this.overlay.hidden = false;
    }
    const token = ++this.token;
    this.abort?.abort();
    const ctrl = (this.abort = new AbortController());
    $("sheetTitle").textContent = title;
    this.back = back;
    btn("goBack").hidden = !back;
    this.body.replaceChildren();
    this.body.scrollTop = 0;
    this.sheet.focus({ preventScroll: true });
    return { body: this.body, signal: ctrl.signal, shown: () => this.open && token === this.token };
  }
  confirm(title: string, message: string, yes: string, perform: () => void, back?: () => void) {
    const { body } = this.display(title, back);
    const line = el("div", "confirm");
    line.append(
      button(t("cancel"), () => (back ? back() : this.close()), "quietButton"),
      button(yes, perform, "dangerButton"),
    );
    body.append(el("p", "explain", message), line);
  }
  settings(update: () => void) {
    const { body } = this.display(t("settings"));
    const lang = el("div", "segments"),
      quality = el("div", "segments"),
      hint = note("");
    const langs: Language[] = ["auto", "ru", "en"];
    segments(
      lang,
      langs,
      language,
      (v) => (v === "auto" ? t("system") : v === "ru" ? "Русский" : "English"),
      async (v) => {
        const before = language;
        localize(v);
        update();
        this.settings(update);
        try {
          await orca.settings.set("language", v);
        } catch {
          if (language === v) {
            localize(before);
            update();
            if (this.open) this.settings(update);
            toast(t("rejected"));
          }
        }
      },
    );
    qualitySelector(quality, hint);
    const toggler = row(
      t("animation"),
      "bolt",
      () => {
        prefs.motion = !prefs.motion;
        motion();
        remember();
        toggler.setAttribute("aria-checked", String(prefs.motion));
      },
      t("reduce"),
    );
    toggler.setAttribute("role", "switch");
    toggler.setAttribute("aria-checked", String(prefs.motion));
    toggler.append(el("span", "toggle"));
    const meta = el("div", "about", "Myness  ·  2.1.4");
    body.append(heading(t("language")), lang, heading(t("quality")), quality, hint, toggler, meta);
  }
}
