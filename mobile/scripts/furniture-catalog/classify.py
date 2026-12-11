"""Classify + measure the GLB furniture drop for Philview's `furnitures` catalog.

Three jobs:
  1. Decide what is in scope. The folder is a general asset pack: it carries food,
     street furniture, structural building parts and toys alongside real furniture.
  2. Give each survivor a clean customer-facing NAME. Several filenames are truncated
     or mangled by the source pack ("Bathroom Cabinet Drawe", "Couch _7C Wide"), and
     `name` is exactly what D2b exists to fix -- shipping the raw stem would miss the point.
  3. Measure each model's TRUE world-space size so the upload step can normalise it.
     Mesh-local accessor min/max is not the answer -- node transforms in the scene graph
     are where these packs hide their scale (an office chair measures 45m tall without them).

Rule ORDER matters and is load-bearing: "Table Lamp" and "Lamp Round Table" are lamps, so
every lamp rule must be tested before any table rule. That exact bug shipped in the first
pass of this file and sized a table lamp as a 1.5m table.
"""
import json, os, re, sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bbox import world_bbox

SRC = r"C:\Users\user\Downloads\glb furnitures"

REJECT = [
    (r"^(base_basic_shaded|apartment|house interiors)", "whole building/scene, not furniture"),
    (r"(burger|donut|pizza|pancake|salad|pot stew|ketchup|soda|coffee cup|cup of tea|"
     r"^cup$|^mug|^glass$|glass of wine|bottle of wine|wine bottle|plate|fork|knife|spoon|"
     r"^carton$|crushed soda|stack of plates|square plate)", "food & tableware"),
    (r"(street|traffic light|railroad|manhole|billboard|vending machine|fire exit|"
     r"fire extinguisher|cctv|lamp post)", "street/outdoor infrastructure"),
    (r"(^door|^doorway|wall doorway|^window|wall window|^stairs|^steps|column round|"
     r"^paneling$|air vent|electrical outlet|light switch)", "structural building part"),
    (r"(^bear$|rubik|gundam|skateboard|ice skate|^darts?$|dartboard|table tennis|"
     r"^trophy$|^torch$|^lantern)", "toy/recreation, not residential furniture"),
    (r"(binder|clipboard|^pens$|stapler|sticky notes|notebook|open book|^books$|book stack|"
     r"magazine|polaroids|stack of paper|debris papers|briefcase|laptop bag|^glasses$|"
     r"mousepad|mouse|keyboard|webcam|desk toy|mug with office|message board|tissue box|"
     r"toilet paper|light bulb|jar shelf|^box$|cardboard box|^bins$|blank picture frame|"
     r"^calendar|analog clock|^phone|office phone|^laptop$|^computer|^monitor|dual monitors|"
     r"^printer$|^radio$|^speaker|^whiteboard$|^cushions$|dead houseplant)",
     "desk clutter / small object, too small to place as furniture"),
    (r"(flower bushes|^cactus$)", "outdoor planting"),
]

# (regex, category, target metres, sizing axis). First match wins -- see the ordering note above.
CATEGORIES = [
    # --- Lighting FIRST: "Table Lamp" / "Lamp Round Table" / "Desk lamp" are lamps. ---
    (r"(chandelier|light ceiling|ceiling light|lamp square ceiling)", "Lamp", 0.60, "x"),
    (r"(lamp round floor|lamp square floor|light floor|standing lamp|light stand|floor lamp)",
                                                          "Lamp",       1.55, "y"),
    (r"(desk lamp|light desk|table lamp|lamp round table|lamp square table|lava lamp)",
                                                          "Lamp",       0.45, "y"),
    (r"(lamp wall|wall lamp)",                            "Lamp",       0.30, "y"),
    (r"(lamp with shade|light cube|light icosahedron|^lamp$|^lamp)", "Lamp", 0.45, "y"),

    (r"(bed bunk|bunk bed)",                              "Bed",        2.10, "x"),
    (r"cabinet bed",                                      "Cabinet",    1.20, "x"),
    (r"bed (king|double)",                                "Bed",        2.00, "x"),
    (r"bed (single|twin)",                                "Bed",        1.90, "x"),
    (r"^bed",                                             "Bed",        2.00, "x"),

    (r"(ottoman|footstool)",                              "Ottoman",    0.80, "x"),
    (r"(l couch|couch large|sofa corner|sofa corn|lounge sofa long)", "Sofa", 2.60, "x"),
    (r"couch small",                                      "Sofa",       1.60, "x"),
    (r"(couch|sofa)",                                     "Sofa",       2.10, "x"),

    (r"(office chair|desk chair|chair desk)",             "Chair",      0.65, "x"),
    (r"(lounge chair|lounge design chair|cabin chair)",   "Chair",      0.80, "x"),
    (r"(bar stool|stool bar)",                            "Stool",      0.45, "y"),
    (r"^stool",                                           "Stool",      0.45, "y"),
    (r"bench",                                            "Bench",      1.20, "x"),
    (r"chair",                                            "Chair",      0.55, "x"),

    (r"(coffee table|table coffee)",                      "Table",      1.10, "x"),
    (r"(table round large|table large circular)",         "Table",      1.40, "x"),
    (r"(table round small)",                              "Table",      0.80, "x"),
    (r"(round table)",                                    "Table",      1.10, "x"),
    (r"(side table|night stand|nightstand)",              "Side Table", 0.50, "x"),
    (r"^table",                                           "Table",      1.50, "x"),

    (r"(standing desk|adjustable desk|desk corner)",      "Desk",       1.40, "x"),
    (r"desk",                                             "Desk",       1.30, "x"),

    (r"(fridge|refrigerator)",                            "Appliance",  1.80, "y"),
    (r"(washer|washing machine|dryer)",                   "Appliance",  0.85, "y"),
    (r"kitchen hood",                                     "Appliance",  0.90, "x"),
    # Countertop appliances size on HEIGHT, not width. Sharing the stove's 0.6m width
    # rule made a blender 1.01m tall, because the model is narrow and upright.
    (r"(kitchen blender|toaster|kitchen coffee machine)", "Appliance",  0.38, "y"),
    (r"water cooler",                                     "Appliance",  1.10, "y"),
    (r"kitchen microwave",                                "Appliance",  0.50, "x"),
    (r"(kitchen stove|^oven)",                            "Appliance",  0.60, "x"),
    (r"ceiling fan",                                      "Appliance",  1.20, "x"),
    (r"exercise bike",                                    "Appliance",  1.20, "x"),
    # TV *cabinets* are furniture; a bare TV is an appliance. Cabinet rule must come first.
    (r"(cabinet television|television cabinet)",          "Cabinet",    1.40, "x"),
    (r"(television|^tv$)",                                "Appliance",  1.10, "x"),

    (r"(kitchen sink)",                                   "Kitchen",    0.80, "x"),
    (r"(kitchen bar)",                                    "Kitchen",    1.60, "x"),
    (r"(kitchen cabinet)",                                "Kitchen",    0.90, "x"),

    (r"bathtub",                                          "Bathroom",   1.70, "x"),
    (r"shower",                                           "Bathroom",   0.90, "x"),
    (r"toilet",                                           "Bathroom",   0.70, "x"),
    (r"bathroom sink",                                    "Bathroom",   0.60, "x"),
    (r"bathroom mirror",                                  "Bathroom",   0.70, "x"),
    (r"(bathroom cabinet|towel rack)",                    "Bathroom",   0.70, "x"),

    (r"(bookcase|bookshelf|book shelf)",                  "Bookcase",   1.80, "y"),
    (r"(wall shelf)",                                     "Shelf",      0.80, "x"),
    (r"shelf",                                            "Shelf",      0.90, "x"),
    (r"(closet|wardrobe)",                                "Cabinet",    1.80, "y"),
    (r"file cabinet",                                     "Cabinet",    1.30, "y"),
    (r"cabinet",                                          "Cabinet",    1.20, "x"),
    (r"(dresser|drawer)",                                 "Cabinet",    1.10, "x"),

    (r"(coat rack|hat rack)",                             "Decor",      1.70, "y"),
    (r"(rug|doormat)",                                    "Rug",        2.00, "x"),
    (r"(houseplant|potted plant|monstera|zz plant|plant - white pot|plant)",
                                                          "Plant",      1.10, "y"),
    (r"flower pot",                                       "Plant",      0.40, "y"),
    (r"(wall art|picture frame)",                         "Decor",      0.80, "x"),
    (r"(curtains|window blinds)",                         "Decor",      1.60, "y"),
    (r"fireplace",                                        "Decor",      1.40, "x"),
    (r"(trash|bin)",                                      "Decor",      0.50, "y"),
    (r"ladder",                                           "Decor",      1.80, "y"),
]

# Size modifiers in the filename that should bend the category default.
MODIFIERS = [
    (r"\b(small|low|mini)\b",  0.62),
    (r"\b(large|wide|long|big|king)\b", 1.30),
]

# Filenames the source pack truncated or url-mangled. `name` is customer-facing, and
# fixing it is the entire point of D2b -- a catalog reading "Bathroom Cabinet Drawe"
# is barely better than the "Desk dZJ0" leak that started this.
NAME_FIXES = {
    "Bathroom Cabinet Drawe": "Bathroom Cabinet with Drawer",
    "Cabinet Bed Drawer Tabl": "Cabinet Bed with Drawer Table",
    "Cabinet Television Doo": "Television Cabinet with Doors",
    "Chair Modern Frame Cush": "Modern Cushioned Frame Chair",
    "Couch _7C Wide": "Wide Couch",
    "Kitchen Cabinet Upperc": "Upper Kitchen Corner Cabinet",
    "Kitchen Cabinet Upperl": "Upper Kitchen Cabinet (Left)",
    "Lounge Design Sofa Corn": "Corner Lounge Sofa",
    "Chair Modern Cushion": "Modern Cushioned Chair",
    "Closet and clothes": "Closet with Clothes",
    "Bookcase with Books": "Bookcase with Books",
    "Plant - White Pot": "Potted Plant (White Pot)",
    "Zz Plant": "ZZ Plant",
    "Rug Doormat": "Doormat",
    "Lounge Sofa Ottoman": "Lounge Ottoman",
}

# A doormat is a rug by category but nothing like 2m.
SPECIAL_TARGET = {"Doormat": 0.75}


def clean_name(stem):
    n = re.sub(r"-[A-Za-z0-9_\-]{8,}$", "", stem).strip()   # drop pack ids: Chair-0xIH2GVYBR3
    n = re.sub(r"\s*\(\d+\)$", "", n).strip()               # drop "(1)" duplicates
    n = NAME_FIXES.get(n, n)
    n = re.sub(r"_[0-9A-F]{2}", "", n).strip()              # strip url-encoded leftovers
    n = re.sub(r"\s{2,}", " ", n)
    return n or stem


def classify(stem):
    low = stem.lower()
    for pat, why in REJECT:
        if re.search(pat, low):
            return None, None, None, why
    for pat, cat, target, axis in CATEGORIES:
        if re.search(pat, low):
            for mpat, mul in MODIFIERS:
                m = re.search(mpat, low)
                # Only apply the modifier if the CATEGORY rule did not already account for
                # that same size word. "Couch Large" matches the 2.60m corner-sofa rule via
                # the literal "couch large", so multiplying by 1.3 again produced a 3.38m
                # sofa. Double-counting is the bug; the guard is checking the pattern text.
                if m and m.group(0) not in pat:
                    target = round(target * mul, 3)
                    break
            return cat, target, axis, None
    return None, None, None, "no category rule matched"


def main():
    rows, rejected = [], []
    for fn in sorted(os.listdir(SRC)):
        if not fn.lower().endswith(".glb"):
            continue
        stem = fn[:-4]
        cat, target, axis, why = classify(stem)
        if cat is None:
            rejected.append((stem, why))
            continue
        name = clean_name(stem)
        if name in SPECIAL_TARGET:
            target = SPECIAL_TARGET[name]
        path = os.path.join(SRC, fn)
        try:
            b = world_bbox(path)
        except Exception as e:
            rejected.append((stem, f"unreadable GLB: {e}"))
            continue
        if not b or min(b) <= 0:
            rejected.append((stem, "no geometry / degenerate bounds"))
            continue
        cur = max(b[0], b[2]) if axis == "x" else b[1]
        if cur <= 0:
            rejected.append((stem, "degenerate on the sizing axis"))
            continue
        factor = target / cur

        # Sizing on one axis lets an unusually-proportioned model blow out on another --
        # a wide "Closet with Clothes" normalised to 1.8m TALL came out 5.49m WIDE. Cap the
        # result against limits a residential room can actually hold, and rescale down to fit.
        MAX_HORIZONTAL, MAX_HEIGHT = 3.0, 2.4
        fw, fh, fd = (b[0] * factor, b[1] * factor, b[2] * factor)
        overflow = max(fw / MAX_HORIZONTAL, fd / MAX_HORIZONTAL, fh / MAX_HEIGHT)
        if overflow > 1.0:
            factor /= overflow
        rows.append({
            "file": fn, "name": name, "category": cat,
            "bbox": [round(v, 3) for v in b], "axis": axis,
            "target": target, "current": round(cur, 3), "factor": round(factor, 6),
            "final": [round(v * factor, 2) for v in b],
        })

    # De-duplicate by display name: the pack ships many near-identical variants
    # (six "Chair", three "Trashcan"). Keep the first and number the rest, so the
    # catalog never shows two rows a customer cannot tell apart.
    seen = Counter()
    for r in sorted(rows, key=lambda r: r["file"]):
        seen[r["name"]] += 1
        if seen[r["name"]] > 1:
            r["name"] = f"{r['name']} {seen[r['name']]}"

    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "catalog_plan.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"accepted": rows, "rejected": rejected}, f, indent=1)
    print(f"accepted {len(rows)}   rejected {len(rejected)}")

    print("\n-- by category --")
    for c, n in Counter(r["category"] for r in rows).most_common():
        print(f"  {c:<12} {n}")
    print("\n-- rejection reasons --")
    for w, n in Counter(w for _, w in rejected).most_common():
        print(f"  {n:>4}  {w}")

    print("\n-- sanity: final real-world size of a sample --")
    for want in ["Bed King", "Office Chair", "Sofa", "Table Lamp", "Kitchen Fridge",
                 "Bathtub", "Doormat", "Toilet", "Lounge Ottoman", "Desk"]:
        m = [r for r in rows if r["name"] == want]
        if m:
            r = m[0]
            print(f"  {r['name'][:26]:<28} {r['category']:<11} "
                  f"{r['current']:>8} -> {r['final']}  (x{r['factor']:.3f})")


if __name__ == "__main__":
    main()
