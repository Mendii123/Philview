using System;
using System.Collections.Generic;

namespace PhilView.UnityFurnitureEditor
{
    /// <summary>
    /// The editor's placement maths, kept free of UnityEngine on purpose: this one file is also
    /// compiled by <c>UnityFurnitureEditor/Tests~/PlacementMathCheck</c>, a plain .NET self-check,
    /// because the Unity project has no test framework. Keep it to floats and System.Math.
    /// </summary>
    internal static class EditorPlacementMath
    {
        private const float Epsilon = 0.01f;

        public static float NormalizeYaw(float degrees)
        {
            var yaw = degrees % 360f;
            if (yaw < 0f) yaw += 360f;
            return yaw >= 360f - 0.0001f ? 0f : yaw;
        }

        public static float SnapYaw(float degrees, float stepDegrees)
        {
            return NormalizeYaw((float)Math.Round(degrees / stepDegrees) * stepDegrees);
        }

        /// <summary>The next multiple of <paramref name="stepDegrees"/> strictly in <paramref name="direction"/>.
        /// A yaw a hair below a step goes past it, so a tap never appears to do nothing.</summary>
        public static float TapRotateYaw(float degrees, int direction, float stepDegrees)
        {
            var steps = degrees / stepDegrees;
            var next = direction >= 0
                ? Math.Floor(steps + Epsilon) + 1
                : Math.Ceiling(steps - Epsilon) - 1;
            return NormalizeYaw((float)next * stepDegrees);
        }

        /// <summary>Frame-rate independent exponential approach: the fraction of the gap to close this frame.</summary>
        public static float EaseFactor(float sharpness, float deltaSeconds)
        {
            if (deltaSeconds <= 0f) return 0f;
            var factor = 1f - (float)Math.Exp(-sharpness * deltaSeconds);
            return Math.Clamp(factor, 0f, 1f);
        }

        public static float GridSnap(float value, float step)
        {
            return (float)Math.Round(value / step) * step;
        }

        /// <summary>Candidate offsets around a target, (0,0) first, then ring by ring, nearest first.</summary>
        public static List<(float x, float z)> NearestFitOffsets(float step, int rings)
        {
            var offsets = new List<(float x, float z)> { (0f, 0f) };
            for (var ring = 1; ring <= rings; ring++)
            {
                var radius = step * ring;
                for (var i = 0; i < 8; i++)
                {
                    var angle = i * Math.PI / 4.0;
                    offsets.Add(((float)(Math.Cos(angle) * radius), (float)(Math.Sin(angle) * radius)));
                }
            }

            // A stable sort keeps the compass order within a ring.
            return StableSortByDistance(offsets);
        }

        /// <summary>Canvas scale factor (screen pixels per layout unit) so one layout unit is
        /// <paramref name="dpPerUnit"/> dp on any screen.</summary>
        public static float UiScaleFactor(float dpi, float dpPerUnit)
        {
            // Screen.dpi is 0 on devices that do not report a density; 160 (mdpi) is Android's baseline.
            var safeDpi = dpi > 0f ? dpi : 160f;
            return safeDpi / 160f * dpPerUnit;
        }

        /// <summary>Unity yaw heading of a horizontal direction: 0 = +Z, 90 = +X.</summary>
        public static float HeadingDegrees(float x, float z)
        {
            return NormalizeYaw((float)(Math.Atan2(x, z) * 180.0 / Math.PI));
        }

        /// <summary>
        /// The yaw that turns a model whose back points at <paramref name="backHeadingDegrees"/> (in its
        /// own frame) so the back faces a wall whose normal (pointing into the room) is (nx, nz).
        /// Yaw adds to a heading, so the answer is heading(-normal) - backHeading.
        /// </summary>
        public static float YawForBackAgainstWall(float wallNormalX, float wallNormalZ, float backHeadingDegrees)
        {
            return NormalizeYaw(HeadingDegrees(-wallNormalX, -wallNormalZ) - backHeadingDegrees);
        }

        /// <summary>
        /// How far a footprint of half-sizes (hx, hz), turned by <paramref name="yawDegrees"/>, reaches
        /// along the horizontal unit direction (nx, nz). Unity's yaw takes local +X to (cos, -sin) and
        /// local +Z to (sin, cos) in (x, z).
        /// </summary>
        public static float BoxHalfExtentAlong(float hx, float hz, float yawDegrees, float nx, float nz)
        {
            var radians = yawDegrees * Math.PI / 180.0;
            var cos = Math.Cos(radians);
            var sin = Math.Sin(radians);
            var alongX = Math.Abs(cos * nx - sin * nz);
            var alongZ = Math.Abs(sin * nx + cos * nz);
            return (float)(hx * alongX + hz * alongZ);
        }

        public static bool IsHoldGesture(float pressSeconds, float holdThresholdSeconds)
        {
            return pressSeconds >= holdThresholdSeconds;
        }

        private static List<(float x, float z)> StableSortByDistance(List<(float x, float z)> points)
        {
            var indexed = new List<(int index, (float x, float z) point)>();
            for (var i = 0; i < points.Count; i++) indexed.Add((i, points[i]));
            indexed.Sort((a, b) =>
            {
                var da = a.point.x * a.point.x + a.point.z * a.point.z;
                var db = b.point.x * b.point.x + b.point.z * b.point.z;
                var byDistance = da.CompareTo(db);
                return Math.Abs(da - db) < 1e-6f ? a.index.CompareTo(b.index) : byDistance;
            });
            var result = new List<(float x, float z)>(points.Count);
            foreach (var entry in indexed) result.Add(entry.point);
            return result;
        }
    }
}
