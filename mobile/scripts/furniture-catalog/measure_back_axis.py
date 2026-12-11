"""Measure which side of each furniture GLB is its BACK, for the Unity editor's wall snapping.

The editor turns a wall-type item (sofa, bed, ...) so its back faces the wall it snaps to, and it
needs to know which horizontal axis of each model is "back". The asset packs do not agree on a
forward axis, so this measures it instead of assuming: a sofa's back rest and a bed's headboard are
the TALLER end, so compare the top height of the outer third at each end of both horizontal axes.
Symmetric models (wardrobes, fridges) come out low-confidence and are left out of the table, so the
editor snaps them flush without turning them -- the safe failure.

Usage:
  python -I scripts/furniture-catalog/measure_back_axis.py <dir with catalog.json + <id>.glb>

`catalog.json` is a list of {id, name, category, modelUri} (the public `furnitures` collection).
Prints one line per model and a C# table body for FurnitureWallFacing.cs. Read-only.

Axes are reported in UNITY terms: glTFast converts glTF to Unity by negating X, so glTF +X is
Unity -X while Z is unchanged. The heading is Unity yaw degrees of the back direction
(0 = +Z, 90 = +X, 180 = -Z, 270 = -X).
"""
import json, os, struct, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bbox import load_json_chunk, mat_mul, trs_to_mat, xform  # noqa: E402

# Only shapes whose BACK is the taller end: back rests, headboards, cistern tanks. Cabinets,
# bookcases, fridges and desks are box-symmetric front-to-back, so height cannot tell their front,
# and wall-mounted items (TVs, hoods, mirrors) are not floor furniture: none of them turn.
WALL_CATEGORIES = {"Bed", "Sofa", "Bench"}
WALL_NAME_WORDS = ("toilet",)
# Two "backs" (corner and L sofas) or none (bunk beds, ladder on a side): no single side faces a wall.
EXCLUDE_NAME_WORDS = ("corner", "l couch", "bunk")
MIN_CONFIDENCE = 0.10  # top-height difference between the two ends, as a fraction of model height


def load_bin_chunk(path):
    with open(path, "rb") as f:
        d = f.read()
    off = 12
    while off < len(d) - 8:
        ln, ty = struct.unpack_from("<II", d, off)
        off += 8
        if ty == 0x004E4942:
            return d[off:off + ln]
        off += ln
    return b""


def positions(gltf, binary, accessor_index):
    acc = gltf["accessors"][accessor_index]
    if acc.get("componentType") != 5126 or acc.get("type") != "VEC3" or "bufferView" not in acc:
        return []  # quantized or sparse: not measured
    view = gltf["bufferViews"][acc["bufferView"]]
    if view.get("buffer", 0) != 0:
        return []
    stride = view.get("byteStride", 12)
    base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return [struct.unpack_from("<fff", binary, base + i * stride) for i in range(acc["count"])]


INDEX_FORMATS = {5121: ("<B", 1), 5123: ("<H", 2), 5125: ("<I", 4)}


def indices(gltf, binary, accessor_index, count):
    if accessor_index is None:
        return list(range(count))
    acc = gltf["accessors"][accessor_index]
    fmt = INDEX_FORMATS.get(acc.get("componentType"))
    if fmt is None or "bufferView" not in acc:
        return []
    view = gltf["bufferViews"][acc["bufferView"]]
    stride = view.get("byteStride", fmt[1])
    base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return [struct.unpack_from(fmt[0], binary, base + i * stride)[0] for i in range(acc["count"])]


def world_vertices(path, sample_spacing=0.05):
    """World-space points: every vertex plus points sampled across each triangle about
    `sample_spacing` apart, so a flat seat or mattress shows up in a height map, not just its edges."""
    gltf = load_json_chunk(path)
    binary = load_bin_chunk(path)
    if not gltf or not binary:
        return []
    out = []
    identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

    def sample(a, b, c):
        span = max(sum((a[i] - b[i]) ** 2 for i in range(3)), sum((b[i] - c[i]) ** 2 for i in range(3)),
                   sum((c[i] - a[i]) ** 2 for i in range(3))) ** 0.5
        n = min(int(span / sample_spacing) + 1, 40)
        for u in range(n + 1):
            for w in range(n + 1 - u):
                s, t = u / n, w / n
                out.append(tuple(a[i] + (b[i] - a[i]) * s + (c[i] - a[i]) * t for i in range(3)))

    def walk(node_index, parent):
        node = gltf["nodes"][node_index]
        m = mat_mul(parent, trs_to_mat(node))
        if "mesh" in node:
            for prim in gltf["meshes"][node["mesh"]]["primitives"]:
                if "POSITION" not in prim.get("attributes", {}) or prim.get("mode", 4) != 4:
                    continue
                pts = [xform(m, p) for p in positions(gltf, binary, prim["attributes"]["POSITION"])]
                out.extend(pts)
                idx = indices(gltf, binary, prim.get("indices"), len(pts))
                for t in range(0, len(idx) - 2, 3):
                    if max(idx[t], idx[t + 1], idx[t + 2]) < len(pts):
                        sample(pts[idx[t]], pts[idx[t + 1]], pts[idx[t + 2]])
        for child in node.get("children", []):
            walk(child, m)

    scene = gltf.get("scenes", [{}])[gltf.get("scene", 0)]
    for root in scene.get("nodes", []):
        walk(root, identity)
    return out


GRID = 10


def measure(verts):
    """Returns (unity_heading_degrees, confidence) of the back direction, or None.

    Builds a GRID x GRID height map over the footprint (top of the model in each cell) and compares
    the MEAN height of the outer third at each end of both horizontal axes. A plain max fails on
    couches: the armrests reach nearly the back rest's height at the front corners, while a back rest
    spans the whole back edge, so only the mean separates them.
    """
    if len(verts) < 8:
        return None
    ys = [v[1] for v in verts]
    floor, height = min(ys), max(ys) - min(ys)
    if height <= 0:
        return None
    xs, zs = [v[0] for v in verts], [v[2] for v in verts]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    if x1 - x0 <= 0 or z1 - z0 <= 0:
        return None
    hmap = [[floor] * GRID for _ in range(GRID)]
    for x, y, z in verts:
        i = min(int((x - x0) / (x1 - x0) * GRID), GRID - 1)
        k = min(int((z - z0) / (z1 - z0) * GRID), GRID - 1)
        if y > hmap[i][k]:
            hmap[i][k] = y
    third = GRID // 3
    # Only the middle of the other axis counts: armrests and bed posts sit at the sides and are
    # often as tall as the back rest, so they would make both ends look alike.
    middle = range(GRID // 5, GRID - GRID // 5)
    best = None
    for axis in (0, 2):
        def row(n):
            return [hmap[n][k] for k in middle] if axis == 0 else [hmap[i][n] for i in middle]
        low_end = [h for n in range(third) for h in row(n)]
        high_end = [h for n in range(GRID - third, GRID) for h in row(n)]
        mean_low, mean_high = sum(low_end) / len(low_end), sum(high_end) / len(high_end)
        confidence = abs(mean_high - mean_low) / height
        back_positive = mean_high > mean_low  # the taller end is the back, in glTF coordinates
        if best is None or confidence > best[2]:
            best = (axis, back_positive, confidence)
    if best is None:
        return None
    axis, back_positive, confidence = best
    if axis == 2:
        heading = 0 if back_positive else 180
    else:
        # glTF +X is Unity -X.
        heading = 270 if back_positive else 90
    return heading, confidence


def main():
    directory = sys.argv[1]
    rows = json.load(open(os.path.join(directory, "catalog.json"), encoding="utf-8"))
    table = []
    for r in sorted(rows, key=lambda r: (r["category"], r["name"])):
        lowered = r["name"].lower()
        if r["category"] not in WALL_CATEGORIES and not any(w in lowered for w in WALL_NAME_WORDS):
            continue
        if any(w in lowered for w in EXCLUDE_NAME_WORDS):
            print(f"{r['category']:10} {r['name'][:34]:34} excluded (no single back)")
            continue
        path = os.path.join(directory, r["id"] + ".glb")
        result = measure(world_vertices(path)) if os.path.exists(path) else None
        if result is None:
            print(f"{r['category']:10} {r['name'][:34]:34} unmeasured")
            continue
        heading, confidence = result
        keep = confidence >= MIN_CONFIDENCE
        print(f"{r['category']:10} {r['name'][:34]:34} back={heading:3}  conf={confidence:.2f} {'KEEP' if keep else 'skip'}")
        if keep:
            table.append(f'            {{ "{r["id"]}", {heading}f }}, // {r["category"]}: {r["name"]}')
    print("\n// --- FurnitureWallFacing table body ---")
    print("\n".join(table))


if __name__ == "__main__":
    main()
