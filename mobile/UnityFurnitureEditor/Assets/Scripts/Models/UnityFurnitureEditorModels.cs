using System;
using System.Collections.Generic;

namespace PhilView.UnityFurnitureEditor
{
    [Serializable]
    public class Vec3
    {
        public float x;
        public float y;
        public float z;
    }

    [Serializable]
    public class FloorPoint
    {
        public float x;
        public float z;
    }

    [Serializable]
    public class Polygon2D
    {
        public List<FloorPoint> points = new();
    }

    [Serializable]
    public class Bounds3D
    {
        public Vec3 min = new();
        public Vec3 max = new();
    }

    [Serializable]
    public class Transform3D
    {
        public Vec3 position = new();
        public Vec3 rotationEulerDeg = new();
        public Vec3 scale = new() { x = 1f, y = 1f, z = 1f };
    }

    [Serializable]
    public class ScaleRange
    {
        public float min = 1f;
        public float max = 1f;
        public float @default = 1f;
    }

    [Serializable]
    public class RoomBoundary
    {
        public string roomId = string.Empty;
        public string name = string.Empty;
        public Polygon2D polygon = new();
    }

    [Serializable]
    public class FloorModel
    {
        public string floorId = string.Empty;
        public string floorName = string.Empty;
        public int levelIndex;
        public float elevationMeters;
        public string editorModelUri = string.Empty;
        public string contextModelUri = string.Empty;
        public Bounds3D renderBounds = new();
        public Polygon2D editableArea = new();
        public List<Polygon2D> blockedAreas = new();
        public List<RoomBoundary> rooms = new();
        public bool isInitiallyVisible;
    }

    [Serializable]
    public class PropertyModel
    {
        public string propertyId = string.Empty;
        public string propertyName = string.Empty;
        public Transform3D propertyRoot = new();
        public int assetVersion = 1;
        public string wholePreviewModelUri = string.Empty;
        public List<FloorModel> floors = new();
    }

    [Serializable]
    public class FurnitureCatalogItem
    {
        public string furnitureId = string.Empty;
        public string name = string.Empty;
        public string category = string.Empty;
        public string modelUri = string.Empty;
        public string thumbnailUri = string.Empty;
        public float footprintWidthMeters = 1f;
        public float footprintDepthMeters = 1f;
        public float heightMeters = 1f;
        public float floorContactOffsetY;
        public ScaleRange scaleRange = new();
        public bool allowRotation = true;
        public bool allowScaling;
    }

    [Serializable]
    public class FurniturePlacement
    {
        public string placementId = string.Empty;
        public string furnitureId = string.Empty;
        public string floorId = string.Empty;
        public Transform3D localTransform = new();
        public long createdAtEpochMs;
        public long updatedAtEpochMs;
    }

    [Serializable]
    public class FloorLayoutDocument
    {
        public string floorId = string.Empty;
        public long updatedAtEpochMs;
        public List<FurniturePlacement> placements = new();
    }

    [Serializable]
    public class OrphanedPlacementDocument
    {
        public string originalFloorId = string.Empty;
        public FurniturePlacement placement = new();
        public string reason = string.Empty;
    }

    [Serializable]
    public class PropertyLayoutDocument
    {
        // B82: positions are Root-local, i.e. in the floor file's own frame with X mirrored by
        // GLTFast. Android stamps these on every save anyway; the defaults only make Unity carry
        // the marker instead of dropping it, as JsonUtility drops any field it does not declare.
        public int schemaVersion = 2;
        public string layoutId = string.Empty;
        public string propertyId = string.Empty;
        public int propertyAssetVersion = 1;
        public string lastActiveFloorId = string.Empty;
        public long createdAtEpochMs;
        public long updatedAtEpochMs;
        public List<FloorLayoutDocument> floors = new();
        public List<OrphanedPlacementDocument> orphanedPlacements = new();
        public string placementFrame = "floor-file";
    }

    [Serializable]
    public class UnityFurnitureEditorSessionPayload
    {
        public PropertyModel property = new();
        public List<FurnitureCatalogItem> furnitureCatalog = new();
        public PropertyLayoutDocument layout = new();
        public string entrySource = string.Empty;
    }

    [Serializable]
    public class UnityFurnitureEditorResultPayload
    {
        public string propertyId = string.Empty;
        public string status = string.Empty;
        public PropertyLayoutDocument layout = new();
        public string message = string.Empty;
    }
}
