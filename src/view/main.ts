import { deviceArt } from "./device.ts";
import { Library } from "./library.ts";
import { Player } from "./player.ts";
import { localize } from "./i18n.ts";
import { Sheet, initIcons, translate, motion } from "./ui.ts";
import { restore } from "./shelf.ts";

async function start() {
  initIcons();
  document
    .querySelectorAll(".tile-graphic")
    .forEach((node, i) => node.replaceChildren(deviceArt(i === 1)));
  let earlyFull = false;
  const earlyLayout = orca.plugin.on("myness.layout", (state) => {
    earlyFull = state.expanded;
    document.getElementById("panel")?.classList.toggle("full", earlyFull);
  });
  const initial = orca.settings.get("language").catch(() => "auto");
  await restore();
  localize(await initial);
  motion();
  translate();
  const sheet = new Sheet();
  const library: Library = new Library(
    sheet,
    (d) => player.connect(d),
    () => player.leave(),
    () => sheet.settings(render),
  );
  const player: Player = new Player(sheet, library);
  earlyLayout?.dispose?.();
  function render() {
    translate();
    library.translate();
    player.translate();
  }
  orca.settings.onDidChange(async ({ key }) => {
    if (key !== "language") return;
    const before = document.documentElement.lang;
    localize(await orca.settings.get("language").catch(() => "auto"));
    if (before !== document.documentElement.lang) render();
  });
  await library.refresh();
}
void start();
