using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Hummer.Game
{
    /// <summary>Reports URP's device selection. A frame capture is needed to confirm individual GPU passes.</summary>
    public static class UpscaleStatus
    {
        const string Fsr1Name = "FidelityFX Super Resolution 1.0";
        const float SpatialScale = 1f / 1.2f;
        static UniversalRenderPipelineAsset scaled;
        static Camera owner;
        // The model is the subject of a portrait. Resolve its finest fibres.
        internal static Camera Studio { get; set; }
        static string reportedActive;
        static bool reportedPortrait, hasReport;
#if HUMMER_REVIEW
        internal static int Samples;
        internal static long MaxBytes;
#endif

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void Install()
        {
            // Re-entering Play Mode can reuse the same domain.
            RenderPipelineManager.beginCameraRendering -= Begin;
            RenderPipelineManager.endCameraRendering -= End;
            RenderPipelineManager.beginCameraRendering += Begin;
            RenderPipelineManager.endCameraRendering += End;
            reportedActive = null;
            hasReport = false;
            Studio = null;
        }

        static void Begin(ScriptableRenderContext context, Camera camera)
        {
            #if HUMMER_REVIEW
            long before=System.GC.GetAllocatedBytesForCurrentThread();
            #endif
            if (!Application.isPlaying || camera.cameraType != CameraType.Game ||
                !(RenderPipelineManager.currentPipeline is UniversalRenderPipeline urp)) return;
            var pipeline = UniversalRenderPipeline.asset;
            if (!pipeline) return;
            var active = urp.activeUpscalerName;
            bool post = camera.TryGetComponent<UniversalAdditionalCameraData>(out var data) && data.renderPostProcessing;

            // URP reads renderScale after beginCameraRendering. Temporal Quality modes
            // choose their own resolution. A missing upscaler must stay at native size.
            bool portrait=camera==Studio;
            bool spatial=active==Fsr1Name && FSRUtils.IsSupported();
            if (!(portrait && CampusGame.CompactRenderer) && !owner && post && !camera.allowDynamicResolution && pipeline.renderScale==1f &&
                (spatial || (portrait && string.IsNullOrEmpty(active))))
            {
                // Resolve thin fibres at or above native size in a close-up.
                // Only desktop portraits can exceed the canvas resolution.
                float area=(float)camera.pixelWidth*camera.pixelHeight;
                const float limit=3700000f;
                owner=camera;
                scaled=pipeline;
                pipeline.renderScale=portrait ?
                    Mathf.Clamp(Mathf.Sqrt(limit/Mathf.Max(area,1)),1,1.5f) : SpatialScale;
            }

            #if HUMMER_REVIEW
            if (CampusGame.CompactRenderer && portrait && pipeline.renderScale!=1f)
                Debug.LogError("Compact camera exceeded the presentation budget.");
            #endif
            if (hasReport && reportedActive==active && reportedPortrait==portrait)
            {
                #if HUMMER_REVIEW
                // Compare stable callbacks separately from a mode change,
                // where the one-off renderer diagnostic is expected.
                long bytes=System.GC.GetAllocatedBytesForCurrentThread()-before;
                if(++Samples>10)MaxBytes=System.Math.Max(MaxBytes,bytes);
                #endif
                return;
            }
            hasReport = true;
            reportedActive = active;
            reportedPortrait = portrait;
            string selection = string.IsNullOrEmpty(active) ? "none" : active;
            Debug.Log($"Hummer URP selected {selection} | {SystemInfo.graphicsDeviceType} " +
                $"shader level {SystemInfo.graphicsShaderLevel} | asset scale {pipeline.renderScale:F3} | " +
                $"post {post} | dynamic resolution {camera.allowDynamicResolution}");
        }

        static void End(ScriptableRenderContext context, Camera camera)
        {
            if (owner != camera) return;
            if (scaled) scaled.renderScale = 1f;
            scaled = null;
            owner = null;
        }
    }
}
