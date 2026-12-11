# Furniture catalog preparation

Turns a folder of raw GLB furniture models into the Firestore `furnitures` catalog.

Built to close Gap Register **D2b**: the live catalog held exactly **one** document, and that
document had no `name` field — the "Desk" label the Unity editor showed was its *category*
standing in, which is also where the old `Desk dZJ0` doc-id leak came from.

## The thing to know before touching this

**Nothing in the app normalises furniture scale.** `UnityFurnitureEditorController.Scene.cs`
loads each GLB at its **native size** and only nudges it vertically so the bottom rests on the
floor; the collider is then taken from the *rendered* bounds. `footprintWidthMeters` from
`toFurnitureCatalogItem()` is used only for the placeholder collider shown before the model
loads.

So an asset-pack model goes into the room at whatever scale it shipped with. In the first
source drop that meant:

| Model | As shipped | After preparation |
|---|---|---|
| `Office Chair.glb` | 24 × **45** × 24 m | 0.65 × 1.21 × 0.65 |
| `Desk.glb` | **54 m** wide | 1.30 × 0.70 × 0.81 |
| `Bed King.glb` | 3.1 × 1.2 × 4.0 m | 1.55 × 0.61 × 2.00 |
| `Lounge Sofa.glb` | 0.98 m (doll-sized) | 2.10 × 0.76 × 1.47 |

The fix is baked into the **files**, not the app: one wrapper node carrying a uniform scale.
That corrects every consumer at once — Unity editor, AR replay, Filament fallback — with no
Kotlin change and no Unity re-export.

**Measure with node transforms applied.** Reading accessor `min`/`max` alone gives mesh-local
bounds and is wrong for most packs — that is where the scale hides. `bbox.py` walks the scene
graph. The first pass of this tooling did not, and reported a 45 m office chair as 24 cm.

## Pipeline

```powershell
# 1. classify + measure  -> catalog_plan.json   (edit SRC at the top of classify.py first)
python scripts/furniture-catalog/classify.py

# 2. rescale + price + verify -> staged/ + manifest.json
python scripts/furniture-catalog/stage.py

# 3. dry run, then upload to Storage + Firestore
$env:GOOGLE_APPLICATION_CREDENTIALS = "<path to firebase-adminsdk json>"
node scripts/seed_furniture_catalog.js --manifest <...>\manifest.json --models <...>\staged --dry-run
node scripts/seed_furniture_catalog.js --manifest <...>\manifest.json --models <...>\staged
```

`stage.py` re-measures every file **after** baking and fails the row if it does not match the
target — a silent mis-scale is the whole failure mode here, so it is checked rather than assumed.

## Rules that are load-bearing

- **Category rule order matters.** "Table Lamp" and "Lamp Round Table" are lamps, so every lamp
  rule is tested before any table rule. Getting this wrong sized a table lamp as a 1.5 m table.
- **Size modifiers must not double-count.** "Couch Large" already matches the 2.6 m corner-sofa
  rule, so applying the `large` ×1.3 multiplier again produced a 3.38 m sofa. The guard checks
  whether the matched category pattern already contains the modifier word.
- **A footprint cap catches odd proportions.** Sizing on one axis lets an unusually shaped model
  blow out on another — a wide "Closet with Clothes" normalised to 1.8 m tall came out 5.5 m wide.
  Results are capped to 3.0 m horizontal / 2.4 m height and rescaled down to fit.
- **Names are cleaned, and that is the point of the exercise.** The source pack truncates and
  url-mangles filenames (`Bathroom Cabinet Drawe`, `Couch _7C Wide`). Shipping those as `name`
  would miss what D2b was filed for. Duplicates are numbered so no two catalog rows look identical.
- **`seed_furniture_catalog.js` is idempotent** — document ids derive from the source filename,
  so re-running updates rows rather than duplicating them.
- **Signed URLs fall back to public URLs by design.** v4 signing caps expiry at 7 days; a catalog
  seeded with links that rot a week later would be worse than public objects in a bucket whose
  models are already served to every client.

## Scope filtering

The source drop was a general asset pack, so most of it is not residential furniture. Rejections
are rule-based and each carries its reason (see `REJECT` in `classify.py`): food and tableware,
street furniture, structural building parts (doors, windows, stairs), toys, desk clutter too
small to place, and whole buildings. The first run kept 216 of 370.
