#!/usr/bin/env python3
"""Read the current machine's Myness role and optionally its live device tiles."""
import argparse
import json
import re
import subprocess
from pathlib import Path


def label(value):
    """Treat host and device names as display data."""
    if not isinstance(value, str):
        return ""
    return "".join(c for c in value if c.isprintable())[:160].strip()


def lookup(home):
    for directory in (home / "Applications", Path("/Applications")):
        path = directory / "Myness.app/Contents/Helpers/myness-link"
        if path.is_file() and not path.is_symlink():
            return path
    return None


def api(tool, op, **args):
    try:
        call = subprocess.run(
            [str(tool), "api"], input=json.dumps({"op": op, **args}),
            text=True, capture_output=True, check=True, timeout=7,
        )
        reply = json.loads(call.stdout)
        if reply.get("ok"):
            return reply["data"]
    except (OSError, subprocess.SubprocessError, ValueError, KeyError):
        pass
    return {}


def bridge_info(home):
    store = home / "Library/Application Support/Myness Bridge"
    try:
        public_id = (store / "bonjour-id").read_text().strip()
        if not re.fullmatch(r"[a-f0-9]{20}", public_id):
            return None
    except OSError:
        return None
    try:
        meta = json.loads((store / "agent-label.json").read_text())
        if isinstance(meta, dict) and meta.get("device") == public_id:
            return {"label": label(meta.get("label")) or None}
    except (OSError, ValueError):
        pass
    return {"label": None}


def device_rows(tool, key, data):
    rows = data.get("macs", [])
    if any(row.get("host") == key for row in rows):
        return rows
    if key == "local" or "macs" not in data:
        return rows
    # Older controllers can report an incomplete snapshot during wake.
    # Read only running device windows. Never start, raise or create one.
    catalog = api(tool, "catalog", host=key)
    if "apps" not in catalog:
        return rows
    devices = []
    for app in catalog["apps"]:
        if not app.get("count") or app.get("id") not in (
            "com.apple.iphonesimulator", "org.android.emulator.window"
        ):
            continue
        listing = api(tool, "windows", host=key, app=app["id"])
        if not listing.get("simulator"):
            return rows
        devices.extend(listing.get("windows", []))
    return rows + [{"host": key, "devices": devices}]


def context(home, active=False):
    result = {"bridge": bridge_info(home)}
    tool = lookup(home)
    if not tool:
        result["controller"] = False
        return result
    result["controller"] = True
    index = api(tool, "hosts")
    if "hosts" not in index:
        result["availability"] = "Open Myness to check your paired Macs."
        return result
    hosts = {item["id"]: label(item["name"]) for item in index["hosts"]}
    result["local_sharing"] = "local" in hosts
    result["paired"] = [name for key, name in hosts.items() if key != "local"]
    if not active:
        return result
    result["active"] = []
    visited = set()
    for key in hosts:
        if key in visited:
            continue
        data = api(tool, "live", host=key)
        for mac in device_rows(tool, key, data):
            host = mac.get("host")
            if host not in hosts or host in visited:
                continue
            visited.add(host)
            for position, row in enumerate(mac.get("devices", []), 1):
                if row.get("visible"):
                    result["active"].append({
                        "mac": hosts[host], "position": position,
                        "window": label(row.get("title")),
                        "size": "{} × {}".format(row["width"], row["height"]),
                    })
    result["unavailable"] = [name for key, name in hosts.items() if key not in visited]
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--active", action="store_true", help="Include live device tiles.")
    options = parser.parse_args()
    print(json.dumps(context(Path.home(), options.active), ensure_ascii=False))
