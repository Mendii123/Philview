"""UI audit of every customer screen on the emulator (plan 2026-09-27, task M1).

For each screen x theme (light/dark, the app's own `dark_mode` preference) x system font scale, it
relaunches the app, taps its way to the screen, then records:
  - a screenshot                      <out>/shots/<screen>-<theme>-<scale>.png
  - clickable nodes under 48 dp       (126 px at the AVD's 420 dpi)
  - clickable nodes with no name      (no text / content-desc on the node or any descendant)
  - app errors in logcat              (priority E from the app's process)
and writes one JSON line per capture to <out>/audit.jsonl.

Read-only by design: it navigates and never submits a form. Restores the font scale and the dark
mode preference it found. Sign-in must already be done (see the project notes' signin.py).

Usage (Git Bash):  MSYS_NO_PATHCONV=1 SERIAL=emulator-5554 py ui_audit.py <out> [themes] [scales]
    e.g.           ... py ui_audit.py C:/tmp/audit light,dark 1.0,1.3,2.0
"""
import json
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET  # input is our own emulator's uiautomator dump, not untrusted XML

ADB = os.path.expandvars(r"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe")
SERIAL = os.environ.get("SERIAL", "emulator-5554")
PKG = "com.example.philview_mobile"
MIN_PX = 126  # 48 dp at 420 dpi

PROFILE = ("desc_prefix", "Profile.")
SCREENS = [
    ("home", []),
    ("properties", [("tab", "Properties")]),
    ("properties-map", [("tab", "Properties"), ("text", "Map")]),
    ("property-detail", [("tab", "Properties"), ("scroll_text", "Le Top House")]),
    ("wishlist", [("tab", "Properties"), ("desc", "Saved properties")]),
    ("appointments", [("tab", "Appointment")]),
    ("balance", [("tab", "Balance")]),
    ("my-properties", [("tab", "Balance"), ("scroll_text", "View my properties")]),
    ("activity", [("tab", "Activity")]),
    ("inquiries", [("tab", "Activity"), ("desc_contains", "My Inquiries")]),
    ("documents", [("tab", "Activity"), ("desc_contains", "My Documents")]),
    ("interior-requests", [("tab", "Activity"), ("desc_contains", "My Interior Requests")]),
    ("profile", [PROFILE]),
    ("notifications", [PROFILE, ("text", "Notifications")]),
    ("faq", [PROFILE, ("scroll_text", "FAQ")]),
    ("terms", [PROFILE, ("scroll_text", "Terms and Conditions")]),
    ("privacy", [PROFILE, ("scroll_text", "Privacy Policy")]),
    ("chatbot", [("desc", "Show Ask Philip"), ("desc", "Ask Philip")]),
    ("image-search", [("desc", "Image search a property")]),
]


def adb(*args, check=False, timeout=60):
    return subprocess.run([ADB, "-s", SERIAL, *args], capture_output=True, text=True, encoding="utf-8",
                          errors="replace", check=check, timeout=timeout).stdout


def dump_xml():
    for _ in range(3):
        adb("shell", "uiautomator", "dump", "/data/local/tmp/audit.xml")
        xml = adb("shell", "cat", "/data/local/tmp/audit.xml")
        if xml.strip().startswith("<?xml"):
            return ET.fromstring(xml)
        time.sleep(1)
    return None


def bounds(node):
    m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
    return tuple(map(int, m.groups())) if m else None


def name_of(node):
    own = (node.get("content-desc") or node.get("text") or "").strip()
    if own:
        return own
    for d in node.iter():
        t = (d.get("content-desc") or d.get("text") or "").strip()
        if t:
            return t
    return ""


def find(root, kind, value):
    if kind == "tab":  # the bottom-nav label: the LOWEST node with that exact text
        hits = [n for n in root.iter("node") if n.get("text") == value and bounds(n)]
        return max(hits, key=lambda n: bounds(n)[1]) if hits else None
    for n in root.iter("node"):
        if kind in ("text", "scroll_text") and n.get("text") == value:
            return n
        if kind == "desc" and n.get("content-desc") == value:
            return n
        if kind == "desc_prefix" and (n.get("content-desc") or "").startswith(value):
            return n
        # A row that merges its children's semantics exposes its label only in content-desc.
        if kind == "desc_contains" and (value in (n.get("content-desc") or "") or n.get("text") == value):
            return n
    return None


def tap(node):
    x1, y1, x2, y2 = bounds(node)
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))


def go(steps):
    for kind, value in steps:
        node = None
        for attempt in range(6):
            root = dump_xml()
            node = find(root, kind, value) if root is not None else None
            if node is not None:
                break
            if kind == "scroll_text":
                adb("shell", "input", "swipe", "540", "1800", "540", "900", "400")
            time.sleep(1.5)
        if node is None:
            return f"could not find {kind}={value!r}"
        tap(node)
        time.sleep(2.5)
    return None


def set_dark(dark):
    adb("shell", "am", "force-stop", PKG)
    xml = ("<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n"
           f"    <boolean name=\"dark_mode\" value=\"{'true' if dark else 'false'}\" />\n</map>\n")
    tmp =os.path.join(os.path.dirname(os.path.abspath(__file__)), "_prefs.xml")
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(xml)
    adb("push", tmp, "/data/local/tmp/philview_prefs.xml")
    os.remove(tmp)
    adb("shell", f"run-as {PKG} sh -c 'mkdir -p shared_prefs && cp /data/local/tmp/philview_prefs.xml shared_prefs/philview_prefs.xml'")


def read_dark():
    out = adb("shell", f"run-as {PKG} cat shared_prefs/philview_prefs.xml")
    return 'name="dark_mode" value="true"' in out


def launch():
    adb("shell", "am", "force-stop", PKG)
    adb("logcat", "-c")
    adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(7)


def audit_screen(root):
    small, unnamed = [], []
    for n in root.iter("node"):
        if n.get("clickable") != "true" or n.get("package") != PKG:
            continue
        b = bounds(n)
        if not b:
            continue
        w, h = b[2] - b[0], b[3] - b[1]
        if w <= 0 or h <= 0:
            continue
        name = name_of(n)
        if w < MIN_PX or h < MIN_PX:
            small.append({"name": name[:60], "w": w, "h": h, "bounds": n.get("bounds")})
        if not name:
            unnamed.append({"class": n.get("class"), "bounds": n.get("bounds")})
    return small, unnamed


def app_errors():
    pid = adb("shell", "pidof", PKG).strip()
    if not pid:
        return ["app process not running"]
    log = adb("logcat", "-d", "-v", "brief", "*:E")
    mine = [l for l in log.splitlines() if f"({pid.split()[0]:>5})" in l or f"({pid.split()[0]})" in l]
    # Emulator-only noise: the AVD's Play services build rejects this app's GMS calls, and a shared
    # resource-table lookup logs a miss. Neither reproduces on the phone.
    noise = ("GoogleApiManager", "No package ID", "	at ", "GoogleApiAvailability", "FirebaseInstallations",
             "E/FMQ", "ioctl")  # the last two: the emulator's camera HAL
    return [l for l in mine if not any(k in l for k in noise)][:20]


def main():
    out = sys.argv[1]
    themes = (sys.argv[2] if len(sys.argv) > 2 else "light,dark").split(",")
    scales = (sys.argv[3] if len(sys.argv) > 3 else "1.0,1.3,2.0").split(",")
    only = set(sys.argv[4].split(",")) if len(sys.argv) > 4 else None
    os.makedirs(os.path.join(out, "shots"), exist_ok=True)
    orig_scale = adb("shell", "settings", "get", "system", "font_scale").strip()
    orig_dark = read_dark()
    print(f"original font_scale={orig_scale} dark_mode={orig_dark}", flush=True)
    try:
        with open(os.path.join(out, "audit.jsonl"), "a", encoding="utf-8") as log:
            for theme in themes:
                set_dark(theme == "dark")
                for scale in scales:
                    adb("shell", "settings", "put", "system", "font_scale", scale)
                    got = adb("shell", "settings", "get", "system", "font_scale").strip()
                    if got in ("", "null") or abs(float(got) - float(scale)) > 1e-6:
                        # API 30 rejects values above 1.3 and keeps the old one -- a silent 1.0 run
                        # labelled "2.0" is worse than no run.
                        print(f"SKIP font_scale {scale}: device kept {got}", flush=True)
                        continue
                    for name, steps in SCREENS:
                        if only and name not in only:
                            continue
                        launch()
                        err = go(steps)
                        shot = f"{name}-{theme}-{scale}.png"
                        adb("shell", "screencap", "-p", "/data/local/tmp/audit.png")
                        adb("pull", "/data/local/tmp/audit.png", os.path.join(out, "shots", shot))
                        root = dump_xml()
                        small, unnamed = audit_screen(root) if root is not None else ([], [])
                        rec = {"screen": name, "theme": theme, "scale": scale, "shot": shot,
                               "nav_error": err, "small": small, "unnamed": unnamed, "errors": app_errors()}
                        log.write(json.dumps(rec) + "\n")
                        log.flush()
                        print(f"{name:18} {theme:5} {scale}: small={len(small)} unnamed={len(unnamed)} "
                              f"errors={len(rec['errors'])}{' NAV: ' + err if err else ''}", flush=True)
    finally:
        if orig_scale in ("", "null"):
            adb("shell", "settings", "delete", "system", "font_scale")
        else:
            adb("shell", "settings", "put", "system", "font_scale", orig_scale)
        set_dark(orig_dark)
        print(f"restored font_scale={adb('shell', 'settings', 'get', 'system', 'font_scale').strip()} "
              f"dark_mode={read_dark()}", flush=True)


if __name__ == "__main__":
    main()
