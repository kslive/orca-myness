# Testing the Orca panel

Run these commands from a checkout with the Orca CLI, Node.js 24 and Python 3 available.

```sh
npm run check
npm run typecheck
npm test
python3 -B checks/agent.py
npm run test:panel -- --install-browsers
```

The test runner installs development dependencies in a temporary directory. The CLI writes generated types under `.orca/`. On later runs use `npm run test:panel` if Chromium and WebKit are already installed. No Myness pairing is required for these checks.

## Before testing on a device

Use a demo workspace and a test app with no personal content. Open two different simulators on one Mac and an identically named one on another. Avoid any prompts for unsaved work. The native [Myness test guide](https://github.com/kslive/myness/blob/main/docs/testing.md) includes a disposable test window.

| Scenario | Check |
| --- | --- |
| Choose a Mac | The count, quick tiles and expanded picker include only its live device windows. An idle Simulator app adds no tile. |
| Change Macs quickly | A late response cannot replace the new library. Opening a tile uses that Mac and that window. |
| Start and close one more simulator | Its tile appears and disappears without a refresh. The viewer can disconnect without closing the device. |
| Tap, double tap, hold and swipe | Check the receiving app's events, including the final release. A tap marker on the viewer confirms only local input. |
| Android on This Mac | Tap the active standalone device, including a window in Stage Manager. Check the device name, hidden state and restoration in the list and picker. A denied permission on the main Mac should identify Myness. |
| Pointer accuracy | In a test build, tap a grid at fit and zoom, then hover the trackpad during a finger tap. Check the Android coordinates and one primary click per tap. Confirm a long press stays down until release and that pinch zoom sends no extra clicks. |
| Restart a device | Reuse the old title with a new window ID. The old session should end and offer to return to the library. It must not open another device. |
| Pinch, rotate and pan in Touch mode | In iOS Simulator, verify two contact points in the running app. A third finger or a cancelled gesture must release held input. Zoom mode changes the local view. |
| Switch to full screen and back | Keep one stream and one input target. Check portrait, landscape, a split pane and a folded or unfolded phone. |
| Lock the controller with **This Mac** selected on mobile | Sharing pauses. Local targets disappear and the selection stays on **This Mac**. Reopening the panel keeps that selection. |
| Unlock the controller | The list refreshes without opening a stream. If you switched to another Mac while waiting, that selection stays active even if a pending request completes late. |
| Interrupt a stream | While reconnecting, avoid sending input. Confirm that the viewer only retries the same window and never relaunches an app or repeats a close, tap or drag. |
| Recover another mobile session | A second panel must receive neither the owner's video packets nor control of its stream. |
| Lose the controller inventory | An incomplete snapshot triggers a read on the selected paired Mac. An explicit empty device list stays empty. |
| Close and quit | Close a disposable window while another survives. Quit the test app separately. Check that the host retains any save prompts. |

## Latency

Measure at least ten taps against an app that changes color on touch down. For each tap, measure time to the first changed pixel in the displayed frame. Report median and 95th percentile, sample count, viewer engine, transport, frame size and whether the viewer ran on real hardware. Separate missed taps from slow taps. Transport round trips and decoder time describe different parts of the path. Do not add them together as a substitute for measuring the visible response.

The browser checks use sample data. They cannot establish hardware touch latency or verify a mobile relay. For an outside-network test, use an already paired, authorized client on a separate network. A LAN-only setup should stay disconnected there. No router port forwarding is required.
