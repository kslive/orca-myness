# Myness for Orca

[Русский](README.ru.md) · [Myness for macOS](https://github.com/kslive/myness) · [Agent handoff](skills/myness/SKILL.md)

![Myness panel in Orca showing the Mac library and a sample app in Simulator](docs/orca-en.webp)

Control a Mac app, a running simulator or a whole desktop inside Orca. Start a build on one Mac, then test it from a phone, tablet or another Mac. One stream at a time.

## Install

1. Install **Myness 2.2 or newer** in Applications on the Mac that serves your Orca workspace. Pair your other Macs in Myness. Keep Myness open to include this Mac on mobile.
2. To include the controller on a phone or tablet, enable **This Mac in Orca** in Myness settings. Allow Screen & System Audio Recording and Accessibility for Myness when macOS asks. No extra app or network listener is required on the controller.
3. In **Orca → Settings → Plugins**, look for **Myness** by **kslive** in **Community**. You can also install this release directly from GitHub with the Orca CLI.

```sh
orca plugin install kslive/orca-myness --ref v2.1.4 --json
```

Review the publisher, version and access. If Orca asks for approval, use the exact fingerprint in its response. The plugin runs a trusted Node worker as your account to launch the helpers bundled with Myness. Only install it in a workspace you trust.

Open **Myness** in Orca's plugins. Use the same workspace on your phone or tablet. If you already have a folder install (`local.myness`), disable that copy before enabling `kslive.myness` to avoid duplicate panels.

Use Orca 1.4.291 or newer on the controller. For two-finger gestures in iOS Simulator, use Myness 2.2.1 or newer. For Android Emulator, use Myness 2.2.4 or later on the controller and the matching Bridge version on a remote build Mac.

### Android on the main Mac

Open Myness on the Mac that runs Orca. Enable **This Mac in Orca** and allow screen recording and Accessibility for **Myness**. On a phone or tablet, select **This Mac** and tap the running device. If Stage Manager moved the window into the strip, tap its **Hidden** tile to bring it back.

If a build moved to a different emulator, go back and select its new tile. A retry stays with the original window. Disconnecting leaves the emulator running.

## Use it

- **Live devices** appear automatically. Select the build Mac first. Only devices running on that Mac appear in the panel. When an agent starts another simulator, its window appears alongside existing devices. Closing a device removes its tile. There is no boot menu.
- Choose a Mac to browse its apps. Filter, search, switch between grid and list or pin a favorite. Open an app to launch it or pick one of its existing windows. The Desktop button streams the entire display.
- Tap, hold, drag, swipe or double-tap in iOS Simulator. In **Touch** mode, two fingers can pan, pinch and rotate using Simulator's own input conventions. Switch to **Zoom** to enlarge the video instead. In a standalone Android Emulator window, tap, hold and drag use primary pointer input. Use two fingers to zoom the video.
- Start with **Auto** quality. Use the telemetry button to inspect decoded frame rate, bitrate, round-trip times, frame size and skipped frames. Adjust quality in the viewer. Expand where supported by your Orca client.
- **Disconnect** leaves the app running. **Close Window** targets just one window. **Quit App** sends a normal quit request. Save dialogs remain on the host.

Only use the panel with clients you trust to see and control your Mac. The Orca host invokes the installed Myness helpers. It does not need your SSH key or a copy of the Myness pairing database. Disable controller sharing in Myness settings to end local access. Uninstalling the plugin does not revoke a separate Bridge pairing.

![App grid, window picker for one Mac, and live connection graphs](docs/panel-en.webp)

_The pictures show the actual panel with sample data. The graphs illustrate the controls and use simulated values._

## Share a build from a chat

Copy [skills/myness](skills/myness) into the agent's skills directory on each build Mac. For an agent that supports Agent Skills, use `~/.agents/skills/myness` if that path is free. The folder includes instructions for the agent and a Python 3 status script.

Ask the agent to show the build it is testing. It identifies the build Mac and tells you which running window to select in Myness. This handoff leaves your current mobile session and the booted devices alone.

## Where the stream goes

Orca stores the panel language, selected Mac, view, quality, animation preference, favorites and recent app selections. The connected device can see window titles and live content. See the [Myness security notes](https://github.com/kslive/myness/blob/main/SECURITY.md) for details.

The controller Mac talks to paired Bridges on its local network. The phone or tablet talks to that Mac through Orca. A paired mobile client may also reach the controller remotely if its Orca connection allows a relay. For LAN-only use, restrict the mobile connection in Orca as well. Myness never needs a port forwarded from your router.

The controller can share its own windows through Myness while **This Mac in Orca** is enabled. Locking this Mac pauses local sharing. If **This Mac** is selected on your phone or tablet, the panel keeps that selection until you choose another Mac. After you unlock, the list of windows refreshes automatically. Tap a window to resume viewing it.

Pair only devices that you trust with access to your windows and input. To disconnect a lost mobile client, revoke its pairing in Orca.

## Development

See the [test guide](docs/testing.md) for recovery, gesture and latency checks. Run `python3 -B checks/agent.py` to verify the agent handoff. For a development install, run `orca plugin check . --json` and `orca plugin install . --json` from the plugin folder.

Use Node.js 24, npm and the Orca CLI. Run `npm run check`, `npm run typecheck`, `npm test` and `npm run test:panel -- --install-browsers`. The latter runs synthetic sessions in Chromium and WebKit. Later runs can omit the browser installation flag. Dependencies are resolved outside the plugin directory to avoid shipping development files.

[License](LICENSE) · [Geist](licenses/Geist.txt)
