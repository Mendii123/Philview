using System;
using System.Collections.Generic;

namespace PhilView.UnityFurnitureEditor
{
    internal enum FurnitureMountKind
    {
        Floor,
        Wall,
        Ceiling
    }

    /// <summary>
    /// Where a catalog item belongs, by id (Bench, 2026-10-31). The ids are the live catalog's, read
    /// from <c>furnitures/</c> that day; an id that is absent stays on the floor, so a new item can
    /// only ever behave as furniture always has. Add it here when wall or ceiling items join the
    /// catalog, and to Android's <c>util/FurnitureMount.kt</c> in the same pass. Plain C#: also compiled
    /// by the .NET self-check in <c>UnityFurnitureEditor/Tests~</c>.
    /// </summary>
    internal static class FurnitureMount
    {
        private static readonly HashSet<string> CeilingIds = new()
        {
            "pv-ceiling-fan",
            "pv-ceiling-light",
            "pv-lamp-square-ceiling",
            "pv-light-ceiling-nnlnaidjih",
            "pv-light-ceiling-tooljdo5fi",
            "pv-light-ceiling",
            "pv-light-ceiling-single",
            "pv-light-chandelier",
        };

        /// <summary>Always on a wall: placing one puts it there.</summary>
        private static readonly HashSet<string> WallIds = new()
        {
            "pv-lamp-wall",
            "pv-wall-art-02",
            "pv-wall-art-03",
            "pv-wall-art-05",
            "pv-wall-art-06-1u5roixqzam",
            "pv-wall-art-06",
            "pv-wall-shelf",
            "pv-bathroom-mirror",
            "pv-towel-rack",
            "pv-kitchen-cabinet-upper",
            "pv-kitchen-cabinet-upperl",
            "pv-kitchen-cabinet-upperc",
            "pv-kitchen-stove-hood",
            "pv-kitchen-hood-large",
            "pv-curtains-double",
        };

        /// <summary>Either way: they start on the floor and get a Wall button.</summary>
        private static readonly HashSet<string> OptionalWallIds = new()
        {
            "pv-tv",
            "pv-television",
            "pv-shelf",
            "pv-shelf-small",
            "pv-shelf-small-tfdguv2rye",
            "pv-bathroom-cabinet",
            "pv-coat-rack",
            "pv-hat-rack",
        };

        /// <summary>
        /// Wall pieces whose back is known, as a Unity yaw heading. The mirror's glass and the wall
        /// art's picture face -Z, so their backs are +Z, seen on the emulator 2026-10-31; the hoods are
        /// built the same way round.
        /// </summary>
        private static readonly Dictionary<string, float> MeasuredBacks = new()
        {
            { "pv-bathroom-mirror", 0f },
            { "pv-kitchen-stove-hood", 0f },
            { "pv-wall-art-02", 0f },
            { "pv-wall-art-03", 0f },
            { "pv-wall-art-05", 0f },
            { "pv-wall-art-06", 0f },
            { "pv-wall-art-06-1u5roixqzam", 0f },
        };

        public static bool TryGetMeasuredBack(string furnitureId, out float backHeadingDegrees)
        {
            backHeadingDegrees = 0f;
            return !string.IsNullOrEmpty(furnitureId) && MeasuredBacks.TryGetValue(furnitureId, out backHeadingDegrees);
        }

        public static FurnitureMountKind HomeOf(string furnitureId)
        {
            if (string.IsNullOrEmpty(furnitureId)) return FurnitureMountKind.Floor;
            if (CeilingIds.Contains(furnitureId)) return FurnitureMountKind.Ceiling;
            return WallIds.Contains(furnitureId) ? FurnitureMountKind.Wall : FurnitureMountKind.Floor;
        }

        public static bool CanMoveToWall(string furnitureId)
        {
            return !string.IsNullOrEmpty(furnitureId) && OptionalWallIds.Contains(furnitureId);
        }

        /// <summary>
        /// Which way a wall piece's back points in its own frame (Unity yaw heading): its thinnest
        /// horizontal side faces the wall. Measured on the catalog's GLBs 2026-10-31: wall art is 4 cm
        /// deep along Z, the Wall Shelf 28 cm along X. A piece that lands backwards turns with the
        /// rotate buttons.
        /// </summary>
        public static float BackHeading(float sizeX, float sizeZ)
        {
            return sizeZ <= sizeX ? 180f : 270f;
        }

        /// <summary>The height of the item's base when its middle is at <paramref name="centerY"/>, kept between floor and ceiling.</summary>
        public static float ClampedBase(float centerY, float itemHeight, float floorY, float ceilingY)
        {
            var top = Math.Max(floorY, ceilingY - itemHeight);
            return Math.Clamp(centerY - itemHeight * 0.5f, floorY, top);
        }
    }
}
