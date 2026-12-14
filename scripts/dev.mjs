// Orca refuses symlinks in an installed plugin, including npm's local shims.
// Resolve test packages in a disposable directory outside the trusted plugin.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "myness-check-"));
const run = (bin, args, cwd = root) => execFileSync(bin, args, { cwd, stdio: "inherit" });
try {
  const panel = process.argv[2] === "test";
  if (!panel) run("orca", ["plugin", "types", ".", "--json"]);
  for (const name of ["package.json", "package-lock.json"])
    copyFileSync(join(root, name), join(dir, name));
  run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], dir);
  const pkg = (...parts) => join(dir, "node_modules", ...parts);
  if (panel) {
    if (process.argv.includes("--install-browsers")) {
      run(process.execPath, [pkg("playwright", "cli.js"), "install", "chromium", "webkit"], dir);
    }
    for (const browser of ["chromium", "webkit"])
      run(process.execPath, ["checks/panel.mjs", browser, join(dir, "package.json")]);
  } else {
    run(process.execPath, [
      pkg("typescript", "bin", "tsc"),
      "-p",
      ".",
      "--noEmit",
      "--typeRoots",
      ["./.orca/types", pkg("@types")].join(","),
    ]);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
