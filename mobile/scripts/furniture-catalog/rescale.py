"""Bake a uniform scale into a GLB so it loads at real-world metres everywhere.

Why bake it into the file rather than fix it in the app: nothing in the pipeline
normalises furniture scale. `UnityFurnitureEditorController.Scene.cs` loads the GLB at its
native size and only nudges it vertically so the bottom sits on the floor; the collider is
then taken from the *rendered* bounds. `footprintWidthMeters` is used for the placeholder
collider only. So an unscaled model renders at whatever the asset pack shipped -- which for
`Office Chair.glb` is 45 metres tall.

Baking the factor into the file fixes it for every consumer at once (Unity editor, AR replay,
the Filament fallback) with no code change and no Unity re-export.

Method: append one wrapper node carrying the scale and reparent the scene roots under it.
Appending keeps every existing node index valid, so skins, animations and mesh references
are untouched -- safer than rewriting the transforms already on the root nodes.
"""
import json, os, struct

JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    if data[:4] != b"glTF":
        raise ValueError("not a GLB (bad magic)")
    version, total = struct.unpack_from("<II", data, 4)
    if version != 2:
        raise ValueError(f"unsupported glTF version {version}")
    js, binary, off = None, None, 12
    while off < len(data) - 8:
        ln, ty = struct.unpack_from("<II", data, off)
        off += 8
        chunk = data[off:off + ln]
        if ty == JSON_CHUNK:
            js = json.loads(chunk.decode("utf-8"))
        elif ty == BIN_CHUNK:
            binary = chunk
        off += ln
    if js is None:
        raise ValueError("no JSON chunk")
    return js, binary


def write_glb(path, js, binary):
    txt = json.dumps(js, separators=(",", ":")).encode("utf-8")
    txt += b" " * ((4 - len(txt) % 4) % 4)          # JSON pads with spaces
    parts = [struct.pack("<II", len(txt), JSON_CHUNK), txt]
    if binary is not None:
        b = binary + b"\x00" * ((4 - len(binary) % 4) % 4)   # BIN pads with zeros
        parts.append(struct.pack("<II", len(b), BIN_CHUNK))
        parts.append(b)
    body = b"".join(parts)
    with open(path, "wb") as f:
        f.write(b"glTF" + struct.pack("<II", 2, 12 + len(body)) + body)


def bake_scale(src, dst, factor):
    js, binary = read_glb(src)
    if abs(factor - 1.0) > 1e-6:
        nodes = js.setdefault("nodes", [])
        scenes = js.get("scenes")
        if scenes:
            scene = scenes[js.get("scene", 0)]
            roots = list(scene.get("nodes", []))
        else:
            # No scene array: treat every node that nothing lists as a child as a root.
            child = {c for n in nodes for c in n.get("children", [])}
            roots = [i for i in range(len(nodes)) if i not in child]
            js["scenes"] = [{"nodes": roots}]
            js["scene"] = 0
            scene = js["scenes"][0]
        nodes.append({
            "name": "philview_scale",
            "scale": [factor, factor, factor],
            "children": roots,
        })
        scene["nodes"] = [len(nodes) - 1]
    write_glb(dst, js, binary)
    return os.path.getsize(dst)
