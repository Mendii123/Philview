"""Local self-check for the Space's /embed/v2 (photo search v2), run before Bench pushes the Space.

  python check_space_v2.py --space "vision model/hf_space" --pkl-dir <dir holding philview_facade_embedder.pkl>
      --data "vision model/data/processed/eval" --manifest <eval/manifest.json from branch vision/eval-harness>

Runs the real FastAPI app in-process (TestClient) and checks:
  1. /health names both models; /embed/v2 refuses a missing key (401).
  2. /embed/v2 answers {model, dim 384, views: 3 x 384, unit length}.
  3. Its views reproduce the eval harness's cached DINOv2-small vectors (fixed / crop70 / crop50) for a
     sample of queries, an EXIF-portrait one included: cosine >= 0.999.
  4. The old /embed is unchanged: each listing's primary image reproduces production's imageEmbedding.
  5. Scored like /api/image-search v2 (max over reference images of max over views), sample positives
     land on their own listing.
Needs Python 3.10 (the old .pkl), the pinned requirements.txt, and httpx.
"""
import argparse, json, os, pathlib, random, sys

import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("--space", required=True)
ap.add_argument("--pkl-dir", required=True)
ap.add_argument("--data", required=True)
ap.add_argument("--manifest", required=True)
ap.add_argument("--n", type=int, default=12)
a = ap.parse_args()

sys.path.insert(0, str(pathlib.Path(a.space).resolve()))
data = pathlib.Path(a.data).resolve()
manifest = json.loads(pathlib.Path(a.manifest).read_text(encoding="utf-8"))
os.environ["PHILVIEW_VISION_WEB_KEY"] = "local-check"
os.chdir(a.pkl_dir)  # app.py loads the .pkl relative to the working directory

from fastapi.testclient import TestClient  # noqa: E402
import app as space  # noqa: E402

client = TestClient(space.app)
KEY = {"X-Philview-Vision-Key": "local-check"}
failures = []


def check(ok, label):
    print(("PASS " if ok else "FAIL ") + label)
    if not ok:
        failures.append(label)


def post(path, file_path, headers=KEY):
    with open(file_path, "rb") as f:
        return client.post(path, files={"file": ("query.jpg", f, "image/jpeg")}, headers=headers)


health = client.get("/health").json()
check(health.get("model") == "philview_facade_embedder@v2" and health.get("models", {}).get("/embed/v2") == "dinov2-small-cls@v1", f"/health {health}")

queries = [q for q in manifest["queries"]]
random.Random(20261110).shuffle(queries)
sample = [q for q in queries if q.get("exifPortrait")][:2] + [q for q in queries if not q.get("exifPortrait")][: a.n - 2]

check(post("/embed/v2", data / sample[0]["path"], headers={}).status_code == 401, "/embed/v2 without key -> 401")

r = post("/embed/v2", data / sample[0]["path"])
body = r.json()
views = np.array(body.get("views", []), float)
check(r.status_code == 200 and body.get("model") == "dinov2-small-cls@v1" and body.get("dim") == 384 and views.shape == (3, 384), f"/embed/v2 shape {r.status_code} {views.shape}")
check(np.allclose(np.linalg.norm(views, axis=1), 1.0, atol=1e-5), "views are L2-normalised")


def key(p):  # "images/<listing>/0.png" or "queries/<id>.jpg": file names alone collide across listings
    return "/".join(pathlib.PureWindowsPath(str(p)).parts[-2:])


def cached(name):
    z = np.load(data / "cache" / f"dinov2-small_{name}.npz", allow_pickle=False)
    return {key(p): v for p, v in zip(z["paths"], z["dinov2-small_cls"])}


cache = {n: cached(n) for n in ("fixed", "crop70", "crop50")}
unit = lambda v: v / np.linalg.norm(v)  # noqa: E731

# Reference vectors as the seed would store them (full view, unit length), from the harness cache.
refs = [(L["id"], unit(cache["fixed"][key(im["path"])])) for L in manifest["listings"] for im in L["images"]]
worst, hits, scored = 1.0, 0, 0
for q in sample:
    v = np.array(post("/embed/v2", data / q["path"]).json()["views"], float)
    name = key(q["path"])
    for i, view in enumerate(("fixed", "crop70", "crop50")):
        worst = min(worst, float(v[i] @ unit(cache[view][name])))
    if q.get("label"):
        best = {}
        for lid, rv in refs:
            best[lid] = max(best.get(lid, -1.0), float(np.max(v @ rv)))
        top = max(best, key=best.get)
        scored += 1
        hits += top == q["label"]
        print(f"     {q['id']:32} {q['capture']:6} top {top[:6]} {best[top]:.3f} {'ok' if top == q['label'] else 'MISS'}")
check(worst >= 0.999, f"views match the eval harness cache over {len(sample)} queries (worst cosine {worst:.5f})")
check(scored > 0 and hits / scored >= 0.8, f"sample positives top-1 {hits}/{scored} (synthetic held-out top-1 was 0.99; 'same' protocol here)")

listings = json.loads((data / "listings.json").read_text(encoding="utf-8"))
worst_old = 1.0
for L in manifest["listings"]:
    prod = next((x.get("productionEmbedding") for x in listings if x["id"] == L["id"]), None)
    primary = next(im for im in L["images"] if im["index"] == 0)
    if not prod:
        continue
    old = np.array(post("/embed", data / primary["path"]).json()["embedding"], float)
    p = np.array(prod, float)
    worst_old = min(worst_old, float(old @ p / np.linalg.norm(old) / np.linalg.norm(p)))
check(worst_old >= 0.9999, f"old /embed reproduces production imageEmbedding (worst cosine {worst_old:.5f})")

print(f"\n{'ALL PASS' if not failures else f'{len(failures)} FAILED'}")
sys.exit(1 if failures else 0)
