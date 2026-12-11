using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using GLTFast;
using GLTFast.Logging;
using GLTFast.Materials;
using UnityEngine;
using UnityEngine.Networking;

namespace PhilView.UnityFurnitureEditor
{
    public sealed partial class UnityFurnitureEditorController
    {
        private readonly List<GltfImport> loadedModelImports = new();

        private async Task<bool> LoadModelIntoRootAsync(GameObject modelRoot, string rawModelUri, string logLabel)
        {
            var modelUri = NormalizeModelUri(rawModelUri);
            if (string.IsNullOrWhiteSpace(modelUri))
            {
                Debug.LogWarning($"UnityFurnitureEditor: {logLabel} has no model URI.");
                return false;
            }

            var logger = new PrefixedLogger(logLabel);
            var materialGenerator = new PhilViewBuiltInMaterialGenerator(logLabel);
            var import = new GltfImport(
                deferAgent: new UninterruptedDeferAgent(),
                materialGenerator: materialGenerator,
                logger: logger
            );

            try
            {
                var uri = new Uri(modelUri, UriKind.Absolute);
                var settings = new ImportSettings
                {
                    GenerateMipMaps = true,
                    AnisotropicFilterLevel = 3,
                    NodeNameMethod = NameImportMethod.OriginalUnique
                };

                var loaded = await LoadModelDataAsync(import, uri, settings);
                if (!loaded)
                {
                    logger.FlushSummary();
                    import.Dispose();
                    return false;
                }

                var instantiationSettings = new InstantiationSettings
                {
                    Mask = ComponentType.Mesh,
                    SceneObjectCreation = SceneObjectCreation.Never
                };
                var instantiator = new GameObjectInstantiator(import, modelRoot.transform, logger, instantiationSettings);
                var instantiated = await import.InstantiateMainSceneAsync(instantiator);
                if (!instantiated)
                {
                    logger.FlushSummary();
                    import.Dispose();
                    return false;
                }

                var renderers = modelRoot.GetComponentsInChildren<Renderer>(true)
                    .Where(renderer => renderer != null && !IsHelperVisual(renderer))
                    .ToArray();
                if (renderers.Length == 0)
                {
                    logger.Error("Imported scene produced no visible renderers.");
                    logger.FlushSummary();
                    import.Dispose();
                    return false;
                }

                foreach (var renderer in renderers)
                {
                    renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
                    renderer.receiveShadows = true;
                }

                loadedModelImports.Add(import);
                Debug.Log(
                    $"UnityFurnitureEditor: loaded {logLabel} renderers={renderers.Length} materials={import.MaterialCount} scenes={import.SceneCount}"
                );
                logger.FlushSummary();
                return true;
            }
            catch (Exception exception)
            {
                logger.Error("Model load crashed: " + exception);
                logger.FlushSummary();
                import.Dispose();
                return false;
            }
        }

        private async Task<bool> LoadModelDataAsync(GltfImport import, Uri modelUri, ImportSettings settings)
        {
            if (modelUri.IsFile)
            {
                var localPath = modelUri.LocalPath;
                if (!File.Exists(localPath))
                {
                    Debug.LogError($"UnityFurnitureEditor: missing local model file {localPath}");
                    return false;
                }

                var bytes = await Task.Run(() => File.ReadAllBytes(localPath));
                return await import.Load(bytes, modelUri, settings);
            }

            if (string.Equals(modelUri.Scheme, Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(modelUri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase))
            {
                using var request = UnityWebRequest.Get(modelUri.AbsoluteUri);
                var operation = request.SendWebRequest();
                while (!operation.isDone)
                {
                    await Task.Yield();
                }

                if (request.result != UnityWebRequest.Result.Success)
                {
                    Debug.LogError(
                        $"UnityFurnitureEditor: failed to download {modelUri.AbsoluteUri} error={request.error}"
                    );
                    return false;
                }

                return await import.Load(request.downloadHandler.data, modelUri, settings);
            }

            return await import.Load(modelUri.AbsoluteUri, settings);
        }

        private static string NormalizeModelUri(string rawModelUri)
        {
            if (string.IsNullOrWhiteSpace(rawModelUri))
            {
                return string.Empty;
            }

            if (Uri.TryCreate(rawModelUri, UriKind.Absolute, out var absoluteUri))
            {
                return absoluteUri.AbsoluteUri;
            }

            return new Uri(Path.GetFullPath(rawModelUri)).AbsoluteUri;
        }

        private void DisposeLoadedModelImports()
        {
            foreach (var import in loadedModelImports)
            {
                try
                {
                    import?.Dispose();
                }
                catch (Exception exception)
                {
                    Debug.LogWarning("UnityFurnitureEditor: failed disposing loaded model import.\n" + exception);
                }
            }

            loadedModelImports.Clear();
        }

        private sealed class PrefixedLogger : ICodeLogger
        {
            private readonly string prefix;
            private readonly List<string> entries = new();

            internal PrefixedLogger(string label)
            {
                prefix = $"UnityFurnitureEditor[{label}]";
            }

            internal void FlushSummary()
            {
                if (entries.Count == 0)
                {
                    return;
                }

                Debug.Log($"{prefix}: {entries.Count} glTF loader message(s) captured.");
            }

            public void Error(LogCode code, params string[] messages) => Error(LogMessages.GetFullMessage(code, messages));
            public void Warning(LogCode code, params string[] messages) => Warning(LogMessages.GetFullMessage(code, messages));
            public void Info(LogCode code, params string[] messages) => Info(LogMessages.GetFullMessage(code, messages));

            public void Log(LogType logType, LogCode code, params string[] messages)
            {
                var message = LogMessages.GetFullMessage(code, messages);
                switch (logType)
                {
                    case LogType.Warning:
                        Warning(message);
                        break;
                    case LogType.Error:
                    case LogType.Assert:
                    case LogType.Exception:
                        Error(message);
                        break;
                    default:
                        Info(message);
                        break;
                }
            }

            public void Error(string message)
            {
                entries.Add(message);
                Debug.LogError($"{prefix}: {message}");
            }

            public void Warning(string message)
            {
                entries.Add(message);
                Debug.LogWarning($"{prefix}: {message}");
            }

            public void Info(string message)
            {
                entries.Add(message);
                Debug.Log($"{prefix}: {message}");
            }
        }

        private sealed class PhilViewBuiltInMaterialGenerator : BuiltInMaterialGenerator
        {
            private readonly string label;

            internal PhilViewBuiltInMaterialGenerator(string label)
            {
                this.label = label;
            }

            protected override Shader FindShaderMetallicRoughness()
            {
                return FindBestShader(
                    "glTF/PbrMetallicRoughness",
                    "Standard",
                    "Legacy Shaders/Diffuse"
                );
            }

            protected override Shader FindShaderSpecularGlossiness()
            {
                return FindBestShader(
                    "glTF/PbrSpecularGlossiness",
                    "Standard",
                    "Legacy Shaders/Specular"
                );
            }

            protected override Shader FindShaderUnlit()
            {
                return FindBestShader(
                    "glTF/Unlit",
                    "Unlit/Texture",
                    "Sprites/Default",
                    "UI/Default"
                );
            }

            private Shader FindBestShader(params string[] shaderNames)
            {
                foreach (var shaderName in shaderNames)
                {
                    var shader = Shader.Find(shaderName);
                    if (shader != null)
                    {
                        Debug.Log($"UnityFurnitureEditor[{label}]: using shader '{shaderName}'.");
                        return shader;
                    }
                }

                Debug.LogWarning($"UnityFurnitureEditor[{label}]: no compatible runtime shader found.");
                return null;
            }
        }
    }
}
