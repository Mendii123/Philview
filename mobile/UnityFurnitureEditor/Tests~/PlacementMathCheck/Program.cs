using System;
using System.Collections.Generic;

namespace PhilView.UnityFurnitureEditor
{
    // Self-check for EditorPlacementMath. Run: dotnet run --project "UnityFurnitureEditor/Tests~/PlacementMathCheck"
    // Exit code = number of failed checks.
    internal static class Program
    {
        private static int failures;

        private static int Main()
        {
            Check(Near(EditorPlacementMath.NormalizeYaw(-90f), 270f), "normalize negative");
            Check(Near(EditorPlacementMath.NormalizeYaw(720f), 0f), "normalize full turns");
            Check(Near(EditorPlacementMath.SnapYaw(52f, 15f), 45f), "snap 52 -> 45");
            Check(Near(EditorPlacementMath.SnapYaw(353f, 15f), 0f), "snap wraps to 0");
            Check(Near(EditorPlacementMath.TapRotateYaw(30f, 1, 45f), 45f), "tap from 30 cw -> 45");
            Check(Near(EditorPlacementMath.TapRotateYaw(45f, 1, 45f), 90f), "tap from 45 cw -> 90");
            Check(Near(EditorPlacementMath.TapRotateYaw(30f, -1, 45f), 0f), "tap from 30 ccw -> 0");
            Check(Near(EditorPlacementMath.TapRotateYaw(0f, -1, 45f), 315f), "tap from 0 ccw wraps -> 315");
            Check(Near(EditorPlacementMath.TapRotateYaw(44.99f, 1, 45f), 90f), "tap just under a step does not stall");
            Check(EditorPlacementMath.EaseFactor(18f, 0f) == 0f, "ease zero dt");
            Check(EditorPlacementMath.EaseFactor(18f, 10f) <= 1f, "ease clamps");
            Check(EditorPlacementMath.EaseFactor(18f, 1f / 60f) > 0.2f, "ease moves noticeably in one frame");
            Check(Near(EditorPlacementMath.GridSnap(0.37f, 0.25f), 0.25f), "grid snap");
            Check(Near(EditorPlacementMath.GridSnap(-0.37f, 0.25f), -0.25f), "grid snap negative");

            Check(FurnitureMount.HomeOf("pv-light-chandelier") == FurnitureMountKind.Ceiling, "a chandelier hangs from the ceiling");
            Check(FurnitureMount.HomeOf("pv-lamp-wall") == FurnitureMountKind.Wall, "a wall lamp goes on a wall");
            Check(FurnitureMount.HomeOf("pv-sofa") == FurnitureMountKind.Floor, "a sofa stays on the floor");
            Check(FurnitureMount.HomeOf("a-new-item") == FurnitureMountKind.Floor, "an unknown id stays on the floor");
            Check(FurnitureMount.HomeOf(null) == FurnitureMountKind.Floor, "no id stays on the floor");
            Check(FurnitureMount.HomeOf("pv-tv") == FurnitureMountKind.Floor && FurnitureMount.CanMoveToWall("pv-tv"), "a TV starts on the floor and can move");
            Check(!FurnitureMount.CanMoveToWall("pv-lamp-wall"), "a wall lamp needs no button");
            Check(Near(FurnitureMount.BackHeading(0.8f, 0.04f), 180f), "wall art backs onto -Z");
            Check(Near(FurnitureMount.BackHeading(0.28f, 0.8f), 270f), "the wall shelf backs onto -X");
            Check(Near(FurnitureMount.ClampedBase(1.5f, 1f, 0f, 2.7f), 1f), "base from the middle");
            Check(Near(FurnitureMount.ClampedBase(0.1f, 1f, 0f, 2.7f), 0f), "never below the floor");
            Check(Near(FurnitureMount.ClampedBase(2.6f, 1f, 0f, 2.7f), 1.7f), "never through the ceiling");
            Check(Near(FurnitureMount.ClampedBase(1f, 3f, 0f, 2.7f), 0f), "taller than the room rests on the floor");

            var offsets = EditorPlacementMath.NearestFitOffsets(0.1f, 3);
            Check(offsets.Count == 25, "1 + 8 per ring");
            Check(offsets[0] == (0f, 0f), "first offset is the target");
            Check(IsSortedByDistance(offsets), "offsets nearest first");

            Check(Near(EditorPlacementMath.UiScaleFactor(395f, 0.68f), 395f / 160f * 0.68f), "ui scale");
            Check(Near(EditorPlacementMath.UiScaleFactor(0f, 0.68f), 0.68f), "ui scale dpi fallback");
            Check(!EditorPlacementMath.IsHoldGesture(0.2f, 0.3f) && EditorPlacementMath.IsHoldGesture(0.35f, 0.3f), "hold threshold");

            // Wall normal points INTO the room; the item's back must point into the wall.
            Check(Near(EditorPlacementMath.YawForBackAgainstWall(0f, 1f, 180f), 0f), "wall behind -z, back -z: no turn");
            Check(Near(EditorPlacementMath.YawForBackAgainstWall(0f, 1f, 0f), 180f), "wall behind -z, back +z: half turn");
            Check(Near(EditorPlacementMath.YawForBackAgainstWall(1f, 0f, 180f), 90f), "wall at -x, back -z: quarter turn");
            Check(Near(EditorPlacementMath.YawForBackAgainstWall(-1f, 0f, 180f), 270f), "wall at +x, back -z: three quarters");

            // Half-depth of a rotated footprint along a wall normal: what places a turned item flush.
            Check(Near(EditorPlacementMath.BoxHalfExtentAlong(1f, 0.4f, 0f, 0f, 1f), 0.4f), "unturned box along z: half depth");
            Check(Near(EditorPlacementMath.BoxHalfExtentAlong(1f, 0.4f, 90f, 0f, 1f), 1f), "quarter turn swaps width and depth");
            Check(Near(EditorPlacementMath.BoxHalfExtentAlong(1f, 0.4f, 180f, 0f, -1f), 0.4f), "half turn, opposite normal: same depth");
            Check(Near(EditorPlacementMath.BoxHalfExtentAlong(1f, 1f, 45f, 1f, 0f), 1.41421f), "square at 45 degrees: half diagonal");

            Check(FurnitureWallFacing.TryGetBackHeading("pv-sofa", out var sofaBack) && Near(sofaBack, 180f), "measured sofa back is -z");
            Check(!FurnitureWallFacing.TryGetBackHeading("pv-kitchen-fridge", out _), "unmeasured item does not turn");

            Console.WriteLine(failures == 0 ? "ALL OK" : $"{failures} FAILED");
            return failures;
        }

        private static void Check(bool ok, string name)
        {
            Console.WriteLine($"{(ok ? "ok  " : "FAIL")} {name}");
            if (!ok) failures++;
        }

        private static bool Near(float a, float b) => Math.Abs(a - b) < 0.001f;

        private static bool IsSortedByDistance(List<(float x, float z)> points)
        {
            for (var i = 1; i < points.Count; i++)
            {
                var prev = points[i - 1].x * points[i - 1].x + points[i - 1].z * points[i - 1].z;
                var cur = points[i].x * points[i].x + points[i].z * points[i].z;
                if (cur + 1e-6f < prev) return false;
            }
            return true;
        }
    }
}
