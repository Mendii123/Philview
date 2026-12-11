using System;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;
using GLTFast;
using GLTFast.Logging;
using UnityEditor;
using UnityEngine;

namespace PhilView.UnityFurnitureEditor.Editor
{
    public static class GltfRuntimeDiagnostics
    {
        [MenuItem("PhilView/Diagnostics/Load Floor GLB")]
        public static void LoadFloorGlbMenu()
        {
            _ = LoadAndReportAsync(
                "https://firebasestorage.googleapis.com/v0/b/philview-f38b8.firebasestorage.app/o/properties%2FQUWFHuXj6jwNAdbSKHKE%2Far%2Ffloor_1.glb?alt=media&token=cec740d8-a334-424a-bfbc-e1a2cae8ed31"
            );
        }

        public static void RunFloorGlbBatchDiagnostic()
        {
            var task = LoadAndReportAsync(
                "https://firebasestorage.googleapis.com/v0/b/philview-f38b8.firebasestorage.app/o/properties%2FQUWFHuXj6jwNAdbSKHKE%2Far%2Ffloor_1.glb?alt=media&token=cec740d8-a334-424a-bfbc-e1a2cae8ed31"
            );
            while (!task.IsCompleted)
            {
                System.Threading.Thread.Sleep(100);
            }

            if (task.IsFaulted)
            {
                throw task.Exception ?? new Exception("Diagnostic task failed.");
            }
        }

        private static async Task LoadAndReportAsync(string modelUrl)
        {
            Debug.Log($"PhilView diagnostic: loading {modelUrl}");

            var import = new GltfImport(
                deferAgent: new UninterruptedDeferAgent(),
                logger: new ConsoleLogger()
            );
            using var client = new HttpClient();
            var bytes = await client.GetByteArrayAsync(modelUrl);
            var loaded = await import.Load(bytes, new Uri(modelUrl));
            Debug.Log($"PhilView diagnostic: loaded={loaded} sceneCount={import.SceneCount} materialCount={import.MaterialCount} meshCount={import.Meshes?.Count ?? 0}");

            var root = import.GetSourceRoot();
            Debug.Log($"PhilView diagnostic: root scenes={root?.Scenes?.Count ?? 0} nodes={root?.Nodes?.Count ?? 0} meshes={root?.Meshes?.Count ?? 0}");

            if (import.Meshes != null)
            {
                var nullMeshes = import.Meshes.Count(mesh => mesh == null);
                Debug.Log($"PhilView diagnostic: null imported meshes={nullMeshes}");
            }

            var host = new GameObject("DiagnosticHost");
            try
            {
                var instantiator = new SafeDiagnosticInstantiator(import, host.transform, new ConsoleLogger());
                var success = await import.InstantiateMainSceneAsync(instantiator);
                Debug.Log($"PhilView diagnostic: instantiate success={success}");
            }
            catch (Exception exception)
            {
                Debug.LogError("PhilView diagnostic instantiate failed\n" + exception);
                throw;
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(host);
                import.Dispose();
            }
        }

        private sealed class SafeDiagnosticInstantiator : GameObjectInstantiator
        {
            public SafeDiagnosticInstantiator(
                IGltfReadable gltf,
                Transform parent,
                ICodeLogger logger = null,
                InstantiationSettings settings = null
            ) : base(gltf, parent, logger, settings ?? new InstantiationSettings
            {
                Mask = ComponentType.Mesh,
                SceneObjectCreation = SceneObjectCreation.Never
            })
            {
            }

            public override void AddPrimitive(
                uint nodeIndex,
                string meshName,
                MeshResult meshResult,
                uint[] joints = null,
                uint? rootJoint = null,
                float[] morphTargetWeights = null,
                int meshNumeration = 0
            )
            {
                Debug.Log(
                    $"PhilView diagnostic AddPrimitive node={nodeIndex} meshName={meshName ?? "<null>"} " +
                    $"meshNull={meshResult.mesh == null} subMeshes={meshResult.materialIndices?.Length ?? -1}"
                );

                if (meshResult.mesh == null)
                {
                    Debug.LogWarning($"PhilView diagnostic: skipping null mesh primitive on node {nodeIndex}");
                    return;
                }

                if (meshResult.materialIndices == null)
                {
                    Debug.LogWarning($"PhilView diagnostic: materialIndices null on node {nodeIndex}");
                }

                base.AddPrimitive(nodeIndex, meshName, meshResult, joints, rootJoint, morphTargetWeights, meshNumeration);
            }
        }
    }
}
