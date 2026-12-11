import json, os, re, sys, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rescale import bake_scale
from bbox import world_bbox

SRC = r"C:\Users\user\Downloads\glb furnitures"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "staged")
os.makedirs(OUT, exist_ok=True)

# Placeholder PHP pricing per category, varied deterministically by name hash (+/-15%)
# so the catalog doesn't read as copy-pasted. NOT real supplier pricing.
BASE_PRICE = {
    "Bed": 25000, "Sofa": 18000, "Appliance": 15000, "Cabinet": 12000, "Kitchen": 11000,
    "Table": 9500, "Bathroom": 9000, "Bookcase": 8500, "Desk": 7500, "Bench": 4500,
    "Ottoman": 4000, "Shelf": 3800, "Chair": 3500, "Side Table": 3200, "Rug": 2500,
    "Stool": 1800, "Decor": 1500, "Lamp": 1200, "Plant": 900,
}

def slug(s):
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return re.sub(r"-{2,}", "-", s)

def price_for(cat, name):
    base = BASE_PRICE.get(cat, 5000)
    h = int(hashlib.sha256(name.encode("utf-8")).hexdigest()[:8], 16)
    return int(round(base * (0.85 + (h % 31) / 100.0) / 50.0) * 50)

plan = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                   "catalog_plan.json"), encoding="utf-8"))["accepted"]
manifest, failures = [], []
for r in plan:
    src = os.path.join(SRC, r["file"])
    docid = "pv-" + slug(os.path.splitext(r["file"])[0])[:60]
    dstname = docid + ".glb"
    dst = os.path.join(OUT, dstname)
    try:
        bake_scale(src, dst, r["factor"])
        got = world_bbox(dst)
        if not got:
            raise ValueError("no bounds after bake")
        # Verify the bake landed. A silent mis-scale is the whole failure mode here.
        if any(abs(g - e) > 0.05 for g, e in zip([round(v, 2) for v in got], r["final"])):
            raise ValueError(f"verify failed: got {[round(v,2) for v in got]} want {r['final']}")
    except Exception as e:
        failures.append((r["file"], str(e)))
        continue
    manifest.append({
        "docId": docid, "localFile": dstname, "storagePath": f"furniture-models/{dstname}",
        "name": r["name"], "category": r["category"],
        "price": price_for(r["category"], r["name"]),
        "widthMeters": r["final"][0], "heightMeters": r["final"][1], "depthMeters": r["final"][2],
        "sourceFile": r["file"], "scaleFactor": r["factor"],
        "bytes": os.path.getsize(dst),
    })

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "manifest.json"), "w",
          encoding="utf-8") as f:
    json.dump(manifest, f, indent=1)

total = sum(m["bytes"] for m in manifest)
print(f"staged {len(manifest)}   failed {len(failures)}   total {total/1048576:.1f} MB")
for f_, e in failures[:10]:
    print("  FAIL", f_, e)
ids = [m["docId"] for m in manifest]
print("unique docIds:", len(set(ids)) == len(ids))
names = [m["name"] for m in manifest]
print("unique names :", len(set(names)) == len(names))
print("price range  :", min(m["price"] for m in manifest), "-", max(m["price"] for m in manifest))
