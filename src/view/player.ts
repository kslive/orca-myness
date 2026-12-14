import { androidEmulator, appleSimulator, localHost } from "../protocol.ts";
import { panelError, temporary } from "./replies.ts";
import { Pacing, type Priority } from "./pacing.ts";
import type { PictureBatch, Watch } from "../protocol.ts";
import { t, connectionText, deviceTitle, type Label } from "./i18n.ts";
import { $, btn, label, icon } from "./icons.ts";
import { prefs } from "./shelf.ts";
import { Controller } from "./input.ts";
import { Video, videoAvailable } from "./video.ts";
import { Telemetry } from "./metrics.ts";
import { image, type Destination, type Library } from "./library.ts";
import { type Sheet, toast, note, row, qualitySelector } from "./ui.ts";
const desktop = location.protocol === "orca-plugin-frame:";
const capable = videoAvailable();
const now = () => performance.now();
export class Player {
  private epoch = 0;
  private pacing = new Pacing();
  private resumeAfter = 0;
  private reconnecting = false;
  private accept?: (packet: PictureBatch) => void;
  private serial = Promise.resolve();
  private session?: string;
  private controls = new Controller();
  private screen = $<HTMLCanvasElement>("screen");
  private info = new Telemetry();
  private timer?: number;
  private restoring?: number;
  private video?: Video;
  private live = false;
  private target?: Destination;
  private presenting = false;
  private expanding = false;
  private message?: string;
  private state?: Watch;
  private sheet: Sheet;
  private library: Library;
  constructor(sheet: Sheet, library: Library) {
    this.sheet = sheet;
    this.library = library;
    orca.plugin.on("myness.video", (packet) => {
      if (this.session && packet.session === this.session) this.accept?.(packet);
    });
    btn("leave").onclick = btn("disconnect").onclick = () => this.leave();
    btn("expand").onclick = (ev) => {
      if (ev.isTrusted) void this.expand();
    };
    btn("tools").onclick = () => this.tools(!$("panel").classList.contains("show-controls"));
    btn("touchMode").onclick = () => this.switchTouch();
    btn("options").onclick = btn("moreControls").onclick = () => this.menu();
    btn("toHome").onclick = () => this.controls.shortcut(72, 9);
    btn("retry").onclick = () => this.retry();
    btn("closeKeyboard").onclick = () => btn("keyboard").click();
    $("text").addEventListener("focus", () => this.info.toggle(false));
    window.addEventListener("pagehide", () => this.release());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.target && !this.presenting && !this.expanding) this.leave();
    });
    orca.plugin.on("myness.layout", (state) => {
      $("panel").classList.toggle("full", state.expanded);
      this.tools(false);
    });
  }
  private tools(show: boolean) {
    btn("tools").setAttribute("aria-expanded", String(show));
    $("panel").classList.toggle("show-controls", show);
    if (!show && !$("typing").hidden) btn("keyboard").click();
  }
  private touchLabels() {
    const on = this.controls.isPan;
    btn("touchMode").setAttribute("aria-pressed", String(on));
    label(btn("touchMode"), t(on ? "touchMode" : "panMode"));
    btn("touchMode").replaceChildren(icon(on ? "search" : "touch"));
  }
  private switchTouch() {
    this.controls.setPan(!this.controls.isPan);
    this.touchLabels();
    toast(t(this.controls.isPan ? "panHint" : "gestureHint"));
  }
  private menu() {
    const ref = this.target;
    if (!ref) return;
    const { mac, app, window: win } = ref;
    const { body } = this.sheet.display((app?.name ?? t("desktop")) + "  ·  " + mac.name);
    const item = (text: Label, graphic: Parameters<typeof row>[1], run: () => void) => {
      const entry = row(t(text), graphic, () => {
        this.sheet.close();
        run();
      });
      body.append(entry);
      return entry;
    };
    if (this.live && this.state?.control && app?.id === appleSimulator) {
      item("home", "home", () => this.controls.shortcut(72, 9));
      item("rotateLeft", "rotate", () => this.controls.shortcut(37, 8));
      item("rotateRight", "rotate", () => this.controls.shortcut(39, 8)).classList.add("mirrored");
      item(this.controls.isPan ? "touchMode" : "panMode", "touch", () => this.switchTouch());
      body.append(note(t(this.controls.isPan ? "panHint" : "gestureHint")));
    }
    if (this.live) {
      item("metrics", "stats", () => {
        this.tools(true);
        this.info.toggle(true);
      });
      if (this.state?.control)
        item("keyboard", "keyboard", () => {
          this.tools(true);
          if ($("typing").hidden) btn("keyboard").click();
        });
    }
    if (app && win) {
      const button = row(t("more") + " · " + app.name, "apps", () =>
        this.library.details(mac, app, win),
      );
      button.append(icon("forward"));
      body.append(button);
      if (this.state?.control || this.message === "gone") {
        if (this.message !== "gone")
          item("closeWindow", "close", () =>
            this.library.confirmWindow(ref, () => this.menu()),
          ).classList.add("destructive");
        if (app.canQuit)
          item("quit", "power", () =>
            this.library.askQuit(mac, app, () => this.menu()),
          ).classList.add("destructive");
      }
    }
    item("disconnect", "power", () => this.leave());
  }
  private release() {
    ++this.epoch;
    this.accept = undefined;
    this.reconnecting = false;
    this.expanding = false;
    this.presenting = false;
    window.clearTimeout(this.timer);
    this.clearRestore();
    const s = this.session;
    this.session = undefined;
    this.live = false;
    this.tools(false);
    this.controls.disconnect();
    this.video?.close();
    this.video = undefined;
    this.state = undefined;
    this.message = undefined;
    if (s)
      this.serial = this.serial.then(async () => {
        await orca.plugin
          .request("screen.close", { session: s }, { timeoutMs: 4000 })
          .catch(() => {});
      });
  }
  leave() {
    this.release();
    this.sheet.close();
    this.target = undefined;
    $("player").hidden = true;
    $("library").hidden = false;
    $("panel").classList.remove("live", "watching");
    this.library.returnToLibrary();
  }
  private title() {
    const ref = this.target;
    if (!ref) return;
    const name = ref.app?.name ?? t("desktop");
    const art = $("remoteIcon");
    art.replaceChildren(ref.app ? image(ref.app.name, ref.image) : icon("monitor"));
    $("remote").textContent =
      ref.app?.simulator && ref.window?.title ? deviceTitle(ref.app.id, ref.window.title) : name;
    $("remote").title = ref.window?.title ?? name;
  }
  translate() {
    this.title();
    qualitySelector($("profiles"), $("tip"));
    this.info.paint();
    this.status();
  }
  private status() {
    const ref = this.target;
    if (!ref) return;
    const held = this.state?.shelved;
    const sim = !!(this.state?.simulator && this.state.control);
    const ok = this.live && !this.message && !held && !this.presenting;
    const text = this.presenting
      ? t("expanded")
      : held
        ? t("hidden")
        : this.message
          ? t("unavailable")
          : this.live
            ? t(this.state?.control ? "connected" : "observer")
            : t(this.reconnecting ? "reconnecting" : "connecting");
    $("status").textContent = ref.mac.name + "  ·  " + text;
    $("panel").classList.toggle("live", ok);
    $("message").hidden = ok;
    $("message").classList.toggle("over", !!held || this.presenting);
    $("spinner").hidden = !!this.message || !!held || this.presenting;
    $("failureSign").hidden = !this.message;
    $("messageTitle").textContent = this.message ? t("failed") : text;
    $("detail").textContent = held
      ? t("sleeping")
      : this.presenting
        ? t("returnTip")
        : this.message
          ? connectionText(this.message, ref.mac.id, ref.app?.id)
          : "";
    btn("retry").disabled = this.restoring !== undefined;
    btn("retry").hidden = !this.message && !(held && this.state?.control);
    btn("retry").textContent = held
      ? t(this.restoring !== undefined ? "restoring" : "show")
      : this.message === "gone"
        ? t(ref.app?.simulator ? "backToApps" : "open")
        : t("retry");
    btn("expand").hidden = !(desktop && ok);
    btn("expand").disabled = this.expanding;
    btn("touchMode").hidden = !sim;
    btn("toHome").hidden = !sim;
    this.touchLabels();
    if (!ok) this.tools(false);
  }
  private async expand() {
    const session = this.session,
      turn = this.epoch;
    if (!desktop || this.expanding || this.presenting || !this.live || !session) return;
    this.controls.cancel();
    this.expanding = true;
    this.status();
    const { shown } = await orca.plugin
      .request("screen.expand", { session })
      .catch(() => ({ shown: false }));
    if (turn !== this.epoch) return;
    this.expanding = false;
    if (shown) {
      this.video?.invalidate();
      this.presenting = true;
    } else toast(t("expandError"));
    this.status();
  }
  private clearRestore() {
    window.clearTimeout(this.restoring);
    this.restoring = undefined;
  }
  private retry() {
    if (!this.target) return;
    if (this.state?.shelved && this.session) {
      if (this.restoring !== undefined) return;
      const d = this.target, turn = this.epoch;
      const done = () => {
        if (turn !== this.epoch || !this.state?.shelved) return;
        this.clearRestore();
        if (d.app?.id === androidEmulator && d.mac.id === localHost && !document.hidden)
          this.connect(d);
        else {
          this.status();
          toast(t("blocked"));
        }
      };
      this.restoring = window.setTimeout(done, 2400);
      this.status();
      void orca.plugin
        .request("screen.raise", { session: this.session })
        .then(({ accepted }) => {
          if (!accepted) done();
        })
        .catch(done);
      return;
    }
    if (this.message === "gone") this.library.reconnect(this.target);
    else this.connect(this.target);
  }
  private fail(code: string) {
    this.release();
    this.message = code;
    this.status();
  }
  // Only resume the exact selection. Do not replay a launch, a click or a
  // keystroke. A denial, a closed window or a different panel stays terminal.
  private recover(d: Destination, photo: boolean) {
    if (
      this.target !== d ||
      this.presenting ||
      this.state?.shelved ||
      this.expanding ||
      document.hidden ||
      now() < this.resumeAfter
    )
      return false;
    this.resumeAfter = now() + 20000;
    this.release();
    const turn = this.epoch;
    this.reconnecting = true;
    this.status();
    this.timer = window.setTimeout(() => {
      if (turn !== this.epoch || this.target !== d || document.hidden) return;
      this.connect(d, photo, true);
    }, 650);
    return true;
  }
  connect(d: Destination, photo = false, recovering = false) {
    this.release();
    if (this.target !== d) this.resumeAfter = 0;
    this.reconnecting = recovering;
    this.target = d;
    $("player").hidden = false;
    $("library").hidden = true;
    $("panel").classList.add("watching");
    this.info.reset(d.mac.id === localHost);
    this.translate();
    const turn = this.epoch,
      host = d.mac.id;
    this.serial = this.serial
      .then(async () => {
        const avc = !photo && (await capable);
        if (turn !== this.epoch) return;
        const begin = await orca.plugin.request("screen.open", {
          host,
          ...(d.window ? { window: d.window.id } : {}),
          quality: prefs.quality,
          avc,
        });
        const session = begin.session;
        if (turn !== this.epoch) {
          await orca.plugin.request("screen.close", { session }).catch(() => {});
          return;
        }
        this.session = session;
        this.play(turn, session, d, avc);
      })
      .catch((e: unknown) => {
        if (turn === this.epoch) this.fail(panelError(e));
      });
  }
  private play(turn: number, session: string, d: Destination, avc: boolean) {
    const fallback = () => {
      if (turn !== this.epoch) return;
      if (avc) this.connect(d, true);
      else this.fail("video");
    };
    let lastImage = now(),
      firstData = 0,
      requestKey = false,
      gaps = 0,
      failed = 0,
      notices = 0;
    const video = (this.video = new Video(
      this.screen,
      () => {
        if (turn !== this.epoch) return;
        lastImage = now();
        this.controls.frame();
        if (!this.live) {
          this.live = true;
          this.status();
        }
      },
      fallback,
    ));
    let measured = 0,
      sending = false,
      push = true,
      seen = 0,
      lastPost = 0;
    let activePush = false,
      inlineReady = false,
      priority: Priority = "idle";
    let next = Infinity;
    const schedule = (delay: number) => {
      if (turn !== this.epoch || sending) return;
      const due = now() + Math.max(0, delay);
      if (due >= next) return;
      window.clearTimeout(this.timer);
      next = due;
      this.timer = window.setTimeout(poll, Math.max(0, Math.ceil(delay)));
    };
    this.controls.onAction = (kind) => {
      if (kind !== "m" && kind !== "reset") video.interactive();
      if (kind === "m") {
        if (priority === "idle") priority = "hover";
      } else if (kind === "p" || kind === "w") {
        if (priority !== "edge") priority = "move";
      } else priority = "edge";
      schedule(0);
    };
    const receive = (batch: PictureBatch) => {
      if (turn !== this.epoch || this.presenting || this.state?.shelved) return;
      if (batch.sequence <= seen) return;
      if (batch.sequence !== seen + 1 && batch.frames[0]?.[0] === 2) {
        video.invalidate();
        requestKey = true;
        schedule(0);
      }
      seen = batch.sequence;
      if (!firstData) firstData = now();
      video.push(batch.frames);
    };
    this.accept = (batch) => {
      if (!push || turn !== this.epoch) return;
      lastPost = now();
      if (!batch.frames.length) {
        inlineReady = true;
        schedule(0);
      } else receive(batch);
    };
    const poll = async () => {
      if (turn !== this.epoch) return;
      next = Infinity;
      const sent = now();
      const wait = this.pacing.wait(sent, priority);
      if (wait > 0) {
        schedule(wait);
        return;
      }
      this.pacing.spend(sent);
      inlineReady = false;
      priority = "idle";
      sending = true;
      const refresh = requestKey;
      requestKey = false;
      const input = this.controls.take();
      try {
        const reply = await orca.plugin.request(
          "screen.read",
          {
            session,
            input,
            elapsed: Math.round(measured),
            queue: video.queue,
            quality: prefs.quality,
            refresh,
            push,
            seen,
          },
          { timeoutMs: 4800 },
        );
        if (turn !== this.epoch) return;
        measured = now() - sent;
        failed = 0;
        if (reply.push && !activePush) lastPost = now();
        activePush = !!reply.push;
        if (
          activePush &&
          !reply.frames.length &&
          (reply.sequence ?? 0) > seen &&
          now() - lastPost > 800
        ) {
          // A host can support posts without a live mobile subscription.
          push = activePush = false;
          video.invalidate();
          requestKey = true;
        }
        if (reply.status === "error") {
          if ((reply.reason === "offline" || reply.reason === "timeout") && this.recover(d, !avc))
            return;
          if (avc && reply.reason === "video") fallback();
          else this.fail(reply.reason ?? "closed");
          return;
        }
        if (reply.notices > notices) {
          notices = reply.notices;
          this.controls.cancel();
          toast(connectionText(reply.notice, d.mac.id, d.app?.id));
        }
        const changed =
          !!reply.presenting !== this.presenting ||
          reply.shelved !== this.state?.shelved ||
          reply.control !== this.state?.control ||
          reply.simulator !== this.state?.simulator;
        this.state = { ...reply, frames: [] };
        this.presenting = !!reply.presenting;
        const paused = this.presenting || reply.shelved;
        if (changed) {
          if (!reply.shelved) this.clearRestore();
          if (paused) {
            this.controls.cancel();
            video.invalidate();
          }
          this.controls.configure(
            reply.simulator && d.app?.id !== androidEmulator,
            reply.control && !paused,
            d.app?.id === androidEmulator,
          );
          lastImage = now();
          gaps = 0;
          this.status();
        }
        if (paused) {
          sending = false;
          schedule(250);
          return;
        }
        if (reply.frames.length)
          receive({ session, sequence: reply.sequence ?? seen + 1, frames: reply.frames });
        if (turn !== this.epoch) return;
        if (this.live) this.info.sample(reply, video, measured, this.screen);
        if (firstData && !this.live && now() - firstData > 3300) {
          fallback();
          return;
        }
        if (this.live && now() - lastImage > 2200) {
          if (!gaps) requestKey = true;
          if (++gaps > 2 && now() - lastImage > 7300) {
            fallback();
            return;
          }
        } else gaps = 0;
        sending = false;
        schedule(
          priority !== "idle" || inlineReady || requestKey
            ? 0
            : (activePush ? 322 : this.live ? 124 : 122) - measured,
        );
      } catch (e) {
        if (turn !== this.epoch) return;
        const code = panelError(e);
        const throttled = code === "slowDown";
        if (++failed > (throttled ? 4 : 2)) {
          if (!this.live || !temporary(code) || throttled || !this.recover(d, !avc))
            this.fail(code);
          return;
        }
        // A lost response does not imply the input failed. Reset instead of replaying.
        requestKey = true;
        if (!activePush) video.invalidate();
        this.controls.cancel();
        const delay = throttled ? 420 * failed : 185 * failed;
        this.pacing.backoff(now(), delay);
        sending = false;
        schedule(delay);
      }
    };
    void poll();
  }
}
