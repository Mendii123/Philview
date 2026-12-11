using UnityEngine;

namespace PhilView.UnityFurnitureEditor
{
    public sealed class UnityFurnitureEditorBootstrap : MonoBehaviour
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void CreateRuntime()
        {
            if (FindObjectOfType<UnityFurnitureEditorBootstrap>() != null)
            {
                return;
            }

            var bootstrapObject = new GameObject(nameof(UnityFurnitureEditorBootstrap));
            DontDestroyOnLoad(bootstrapObject);
            bootstrapObject.AddComponent<UnityFurnitureEditorBootstrap>();
        }

        private void Awake()
        {
            if (FindObjectsOfType<UnityFurnitureEditorBootstrap>().Length > 1)
            {
                Destroy(gameObject);
                return;
            }

            if (GetComponent<UnityFurnitureEditorController>() == null)
            {
                gameObject.AddComponent<UnityFurnitureEditorController>();
            }
        }
    }
}
