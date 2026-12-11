"""On-device map regression/performance loop for the documented 1080x2400 Philview AVD.

Open Properties > Map at its normal (not full-screen) size, with all status filters enabled.
The selection probe defaults to the centroid of the public Block 19, Lot 4 record; override
--lot-x/--lot-y/--lot-label if that record changes. PNG artwork alone is not tappable data.

Example (PowerShell, from the repository root):
  python scripts/android-automation/map_interaction_benchmark.py --serial emulator-5554 --label candidate

Use identical device/build type, viewport, warm-up and records for before/after comparisons.
Frame statistics describe the app window, not a promise of Google renderer/phone FPS.
Filter hit testing uses MapInteractionTest (actual SDK projection), not fixed screen coordinates.
"""
import argparse
import csv
import io
import json
import math
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument('--serial', required=True)
parser.add_argument('--output', type=Path, default=Path('tmp/map-benchmark'))
parser.add_argument('--lot-x', type=int, default=502)
parser.add_argument('--lot-y', type=int, default=1413)
parser.add_argument('--lot-label', default='Block 19, Lot 4')
parser.add_argument('--label', required=True)
parser.add_argument('--max-p95-ms', type=float, default=50)
parser.add_argument('--stage', choices=['pan', 'horizontal', 'zoom', 'filters', 'selection', 'all'], default='all')
args = parser.parse_args()
adb = str(Path.home() / 'AppData/Local/Android/Sdk/platform-tools/adb.exe')
package = 'com.example.philview_mobile'

def call(*parts):
    result = subprocess.run([adb, '-s', args.serial, *parts], capture_output=True, timeout=35)
    if result.returncode:
        raise RuntimeError(result.stderr.decode(errors='replace'))
    return result.stdout

def tap(x, y):
    # A short held touch survives the AVD's occasionally dropped zero-duration input taps.
    call('shell', 'input', 'swipe', str(x), str(y), str(x), str(y), '80')

def ui_tree():
    remote = f'/sdcard/map-bench-{time.time_ns()}.xml'
    result = call('shell', 'uiautomator', 'dump', remote)
    assert b'dumped to:' in result, 'UI dump failed; refusing to read a stale hierarchy'
    try:
        return ET.fromstring(call('exec-out', 'cat', remote))
    finally:
        call('shell', 'rm', remote)

def close_selection():
    root = ui_tree()
    assert any(n.get('text') == args.lot_label for n in root.iter('node')), 'Wrong or missing lot card; discard this measurement'
    nodes = [n for n in root.iter('node') if n.get('text') == 'Close']
    assert nodes, 'Lot tap did not open its detail card; discard this measurement'
    b = list(map(int, re.findall(r'\d+', nodes[0].get('bounds'))))
    tap((b[0] + b[2]) // 2, (b[1] + b[3]) // 2)
    time.sleep(.3)
    tap(900, 1157)
    time.sleep(.3)

def frames(raw):
    durations = []
    for block in raw.split('---PROFILEDATA---')[1::2]:
        for row in csv.DictReader(io.StringIO(block.strip())):
            if row.get('Flags') != '0':
                continue
            start = int(row['IntendedVsync'])
            end = int(row['FrameCompleted'])
            if end >= start:
                durations.append((end - start) / 1e6)
    durations.sort()
    if len(durations) < 5:
        raise RuntimeError('Too few frames; the map may not be on screen.')
    return {
        'frames': len(durations),
        'p50_ms': round(durations[math.ceil(len(durations) * .5) - 1], 2),
        'p95_ms': round(durations[math.ceil(len(durations) * .95) - 1], 2),
        'over_50ms': sum(x > 50 for x in durations),
        'over_50ms_pct': round(sum(x > 50 for x in durations) * 100 / len(durations), 1),
    }

out = args.output
out.mkdir(parents=True, exist_ok=True)
focus = call('shell', 'dumpsys', 'window').decode(errors='replace')
assert any(package in line for line in focus.splitlines() if 'mCurrentFocus=' in line), 'App not foreground'
xml = ET.tostring(ui_tree(), encoding='unicode')
assert 'Google Map' in xml and 'Centre' in xml, 'Open the live map, not its fallback or 2D plan'

results = {}
for stage in ['pan', 'horizontal', 'zoom', 'filters', 'selection']:
    if args.stage not in ('all', stage):
        continue
    tap(900, 1157)  # Centre: identical camera at each stage's start.
    time.sleep(1)
    call('shell', 'dumpsys', 'gfxinfo', package, 'reset')
    if stage == 'pan':
        for _ in range(4):
            for start, end in [(1720, 1420), (1420, 1720)]:
                call('shell', 'input', 'swipe', '760', str(start), '760', str(end), '350')
    elif stage == 'horizontal':
        for _ in range(4):
            for start, end in [(690, 390), (390, 690)]:
                call('shell', 'input', 'swipe', str(start), '1590', str(end), '1590', '350')
    elif stage == 'zoom':
        for _ in range(4):
            tap(900, 1298)
            time.sleep(.2)
            tap(900, 1435)
            time.sleep(.2)
    elif stage == 'filters':
        for _ in range(2):
            for x in [200, 478, 710, 200, 478, 710]:
                tap(x, 620)
                time.sleep(.2)
    else:
        for _ in range(4):
            tap(args.lot_x, args.lot_y)
            time.sleep(.2)
            close_selection()
    time.sleep(1)
    end_xml = ET.tostring(ui_tree(), encoding='unicode')
    assert 'Google Map' in end_xml and 'Centre' in end_xml, 'Gesture left the map; discard this measurement'
    raw = call('shell', 'dumpsys', 'gfxinfo', package, 'framestats').decode()
    (out / f'map-{args.label}-{stage}-frames.txt').write_text(raw, encoding='utf-8')
    result = frames(raw)
    results[stage] = result
    (out / f'map-{args.label}-results.json').write_text(json.dumps(results, indent=2), encoding='utf-8')
    print(stage, json.dumps(result), flush=True)

(out / f'map-{args.label}-results.json').write_text(json.dumps(results, indent=2), encoding='utf-8')
(out / f'map-{args.label}.png').write_bytes(call('exec-out', 'screencap', '-p'))
bad = [name for name, result in results.items() if result['p95_ms'] > args.max_p95_ms]
if bad:
    raise SystemExit(f'FAIL: p95 exceeds {args.max_p95_ms} ms: {", ".join(bad)}')
print('PASS: all measured p95 frame times within budget')
