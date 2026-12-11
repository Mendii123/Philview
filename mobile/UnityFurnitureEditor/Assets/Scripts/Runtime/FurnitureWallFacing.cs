using System.Collections.Generic;

namespace PhilView.UnityFurnitureEditor
{
    /// <summary>
    /// Which way each wall-type model's BACK points, for wall snapping's back-to-the-wall turn.
    ///
    /// Measured, not assumed: the catalog mixes asset packs with different forward axes (the
    /// "Sofa" pack's backs point -Z, the "Lounge" pack's +Z). Produced by
    /// <c>scripts/furniture-catalog/measure_back_axis.py</c> from the production catalog GLBs
    /// (2026-10-24), keeping only models whose taller end -- back rest, headboard, cistern -- was
    /// clear. Values are Unity yaw headings of the back direction in the model's own frame
    /// (0 = +Z, 180 = -Z). An id that is absent snaps flush and does NOT turn: a missing turn is
    /// harmless, a wrong one faces a sofa into the wall. Plain C#: also compiled by the .NET
    /// self-check in <c>UnityFurnitureEditor/Tests~</c>.
    ///
    /// Re-run the script and update this table when wall-type furniture is added to the catalog.
    /// </summary>
    internal static class FurnitureWallFacing
    {
        private static readonly Dictionary<string, float> BackHeadingByFurnitureId = new()
        {
            { "pv-toilet", 180f }, // Bathroom: Toilet
            { "pv-toilet-square", 0f }, // Bathroom: Toilet Square
            { "pv-bed-double", 180f }, // Bed: Bed Double
            { "pv-bed-king", 180f }, // Bed: Bed King
            { "pv-bed-single", 180f }, // Bed: Bed Single
            { "pv-bench", 0f }, // Bench: Bench
            { "pv-bench-cushion", 0f }, // Bench: Bench Cushion
            { "pv-couch-large", 180f }, // Sofa: Couch Large
            { "pv-couch-medium-mwgq94zhdz", 180f }, // Sofa: Couch Medium
            { "pv-couch-medium", 180f }, // Sofa: Couch Medium 2
            { "pv-couch-small-1", 180f }, // Sofa: Couch Small
            { "pv-couch-small-x9msj0gtb5", 180f }, // Sofa: Couch Small 2
            { "pv-couch-small-zopp3kznik", 180f }, // Sofa: Couch Small 3
            { "pv-couch-small", 180f }, // Sofa: Couch Small 4
            { "pv-lounge-design-sofa", 0f }, // Sofa: Lounge Design Sofa
            { "pv-lounge-sofa", 0f }, // Sofa: Lounge Sofa
            { "pv-lounge-sofa-long", 0f }, // Sofa: Lounge Sofa Long
            { "pv-sofa-x5kqpkzawp", 180f }, // Sofa: Sofa
            { "pv-sofa-vuo7kbehok", 180f }, // Sofa: Sofa 2
            { "pv-sofa", 180f }, // Sofa: Sofa 3
            { "pv-couch-7c-wide", 0f }, // Sofa: Wide Couch
        };

        public static bool TryGetBackHeading(string furnitureId, out float backHeadingDegrees)
        {
            backHeadingDegrees = 0f;
            return !string.IsNullOrEmpty(furnitureId) &&
                BackHeadingByFurnitureId.TryGetValue(furnitureId, out backHeadingDegrees);
        }
    }
}
