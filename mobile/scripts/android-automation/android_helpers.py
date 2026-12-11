"""
Reusable adb/uiautomator helpers for driving the Philview Android app on an
emulator or device without a physical phone in hand -- the Android analog of
the `browser-use` workflow used on the web side of this project.

Requires: ANDROID_HOME set (or edit ADB below), an emulator/device already
booted and visible to `adb devices`, and the app already installed.

Usage (from a Python shell or script):

    import android_helpers as a

    a.launch_app("com.example.philview_mobile")
    tree = a.dump_ui()
    email_field = a.find(tree, cls="android.widget.EditText", index=0)
    a.tap_center(email_field)
    a.type_text("demo+client@philview.local")
    a.screenshot("after_email.png")

Design note: mirrors browser-use's own pattern (accessibility tree -> element
bounds -> center point -> tap, screenshot to verify) but built on adb +
uiautomator instead of CDP, since there is no packaged "android-use" tool.
"""

import os
import re
import subprocess
import time
import defusedxml.ElementTree as ET  # stdlib xml.etree is vulnerable to XXE/billion-laughs; use defusedxml instead

ANDROID_HOME = os.environ.get("ANDROID_HOME", r"C:\Users\user\AppData\Local\Android\Sdk")
ADB = os.path.join(ANDROID_HOME, "platform-tools", "adb.exe")
EMULATOR = os.path.join(ANDROID_HOME, "emulator", "emulator.exe")


def adb(*args, timeout=30):
    """Run `adb <args>` and return (stdout, stderr, returncode)."""
    result = subprocess.run([ADB, *args], capture_output=True, text=True, timeout=timeout)
    return result.stdout, result.stderr, result.returncode


def wait_for_boot(timeout_s=180):
    """Block until the device reports sys.boot_completed=1."""
    deadline = time.time() + timeout_s
    adb("wait-for-device")
    while time.time() < deadline:
        out, _, _ = adb("shell", "getprop", "sys.boot_completed")
        if out.strip() == "1":
            return True
        time.sleep(2)
    raise TimeoutError("Emulator did not finish booting in time")


def launch_app(package: str, activity: str | None = None):
    """Launch an app by package name (uses the LAUNCHER intent, like tapping its icon)."""
    if activity:
        adb("shell", "am", "start", "-n", f"{package}/{activity}")
    else:
        adb("shell", "monkey", "-p", package, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(2)


def current_focus() -> str:
    """Return the mCurrentFocus line from dumpsys window (which app/activity has focus)."""
    out, _, _ = adb("shell", "dumpsys", "window")
    m = re.search(r"mCurrentFocus=(\S+.*)", out)
    return m.group(1) if m else ""


def screenshot(local_path: str):
    """Capture the current screen to a local PNG file."""
    result = subprocess.run([ADB, "exec-out", "screencap", "-p"], capture_output=True, timeout=30)
    with open(local_path, "wb") as f:
        f.write(result.stdout)


def dump_ui() -> ET.Element:
    """
    Dump the current UI hierarchy (uiautomator) and return the parsed XML root.
    This is the Android equivalent of browser-use's accessibility tree.
    """
    remote = "/sdcard/_android_helpers_dump.xml"
    adb("shell", "uiautomator", "dump", remote)
    out, _, _ = adb("exec-out", "cat", remote)
    # uiautomator's stdout dump via exec-out sometimes prefixes/suffixes a status line;
    # isolate the actual XML document.
    start = out.find("<?xml")
    xml_text = out[start:] if start >= 0 else out
    return ET.fromstring(xml_text)


def find(tree: ET.Element, text: str | None = None, resource_id: str | None = None,
         cls: str | None = None, content_desc: str | None = None, index: int = 0):
    """
    Find the Nth node (0-indexed) matching all given filters. Returns the node's
    bounds as (x1, y1, x2, y2), or None if not found. Filters are exact matches.
    """
    matches = []
    for node in tree.iter("node"):
        if text is not None and node.get("text") != text:
            continue
        if resource_id is not None and node.get("resource-id") != resource_id:
            continue
        if cls is not None and node.get("class") != cls:
            continue
        if content_desc is not None and node.get("content-desc") != content_desc:
            continue
        matches.append(node)
    if index >= len(matches):
        return None
    bounds_str = matches[index].get("bounds")  # e.g. "[126,884][954,1052]"
    nums = [int(n) for n in re.findall(r"-?\d+", bounds_str)]
    return tuple(nums)  # (x1, y1, x2, y2)


def center(bounds: tuple[int, int, int, int]) -> tuple[int, int]:
    x1, y1, x2, y2 = bounds
    return (x1 + x2) // 2, (y1 + y2) // 2


def tap(x: int, y: int):
    adb("shell", "input", "tap", str(x), str(y))
    time.sleep(0.5)


def tap_bounds(bounds: tuple[int, int, int, int]):
    tap(*center(bounds))


def type_text(text: str):
    """Type text into whatever field currently has focus. Spaces must be escaped for adb."""
    adb("shell", "input", "text", text.replace(" ", "%s"))
    time.sleep(0.3)


def swipe(x1: int, y1: int, x2: int, y2: int, duration_ms: int = 300):
    adb("shell", "input", "swipe", str(x1), str(y1), str(x2), str(y2), str(duration_ms))
    time.sleep(0.3)


def key_event(name: str):
    """name: one of 'back', 'home', 'enter', 'tab', or a raw KEYCODE_* name minus the prefix."""
    codes = {"back": "KEYCODE_BACK", "home": "KEYCODE_HOME", "enter": "KEYCODE_ENTER", "tab": "KEYCODE_TAB"}
    adb("shell", "input", "keyevent", codes.get(name, f"KEYCODE_{name.upper()}"))
    time.sleep(0.3)


def logcat_since_now(package_filter: str | None = None):
    """Clear the log buffer now; call logcat_tail() later to see everything since this call."""
    adb("logcat", "-c")


def logcat_tail(lines: int = 200, package_filter: str | None = None) -> str:
    out, _, _ = adb("logcat", "-d", "-t", str(lines))
    if package_filter:
        out = "\n".join(line for line in out.splitlines() if package_filter in line)
    return out
