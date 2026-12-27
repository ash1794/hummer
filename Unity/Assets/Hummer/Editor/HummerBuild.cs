using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using Object = UnityEngine.Object;

namespace Hummer.Game.Editor
{
    // The project is recreated from source. No generated scenes or imported cache
    // directories have to be shared with the web build or another contributor.
    public static class HummerBuild
    {
        const string Folder = "Assets/Hummer/Generated/";
        const string Scene = Folder + "Hummer.unity";
        const string Pipeline = Folder + "Sunset.asset";
        const string Renderer = Folder + "Forward.asset";

        [MenuItem("Hummer/Prepare and verify")]
        public static void Check() => Prepare("check");
        public static void Mac() => Build("mac", BuildTarget.StandaloneOSX, "Mac/Hummer.app");
        public static void Win() => Build("win", BuildTarget.StandaloneWindows64, "Win/Hummer.exe");
        public static void Web() => Build("web", BuildTarget.WebGL, "Web");

        static void Prepare(string command)
        {
            if (!Directory.Exists(Folder + "Resources"))
                throw new InvalidOperationException("Run node Unity/sync.mjs to prepare the project.");
            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
            PlayerSettings.companyName = "ash1794";
            PlayerSettings.productName = Review ? "Hummer Review" : "Hummer on Campus";
            PlayerSettings.bundleVersion = "1.0.0";
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.defaultScreenWidth = 1440;
            PlayerSettings.defaultScreenHeight = 900;
            PlayerSettings.resizableWindow = true;
            PlayerSettings.runInBackground = false;
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Standalone, Review?"me.ash1794.hummer.review":"me.ash1794.hummer");
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.WebGL, "me.ash1794.hummer.web");
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Standalone, ScriptingImplementation.Mono2x);
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.StandaloneWindows64, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.StandaloneWindows64, new[]{GraphicsDeviceType.Direct3D12, GraphicsDeviceType.Direct3D11});
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.StandaloneOSX, true);
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
            PlayerSettings.WebGL.dataCaching = false;
            PlayerSettings.WebGL.decompressionFallback = false;
            var renderer = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(Renderer);
            if (!renderer)
            {
                renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
                AssetDatabase.CreateAsset(renderer, Renderer);
            }
            renderer.postProcessData = AssetDatabase.LoadAssetAtPath<PostProcessData>(
                "Packages/com.unity.render-pipelines.universal/Runtime/Data/PostProcessData.asset");
            if (!renderer.postProcessData) throw new InvalidOperationException("Missing URP post-process package data.");
            EditorUtility.SetDirty(renderer);
            var pipeline = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(Pipeline);
            if (!pipeline)
            {
                pipeline = UniversalRenderPipelineAsset.Create(renderer);
                AssetDatabase.CreateAsset(pipeline, Pipeline);
            }
            pipeline.supportsHDR = false;
            pipeline.mainLightShadowmapResolution = 2048;
            pipeline.shadowDistance = 54;
            pipeline.shadowCascadeCount = 2;
            pipeline.shadowDepthBias = .35f;
            pipeline.shadowNormalBias = .18f;
            using (var settings = new SerializedObject(pipeline))
            {
                settings.FindProperty("m_MainLightShadowsSupported").boolValue = true;
                settings.FindProperty("m_SoftShadowsSupported").boolValue = true;
                settings.FindProperty("m_AdditionalLightsRenderingMode").intValue = 0;
                settings.FindProperty("m_Cascade2Split").floatValue = .2f;
                settings.ApplyModifiedPropertiesWithoutUndo();
            }
            UpscaleSetup.Configure(pipeline);
            GraphicsSettings.defaultRenderPipeline = pipeline;
            // Runtime materials are reconstructed from compact exports. The
            // editor scene cannot tell the build pipeline which batches need instancing.
            var graphics = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset")[0];
            using (var config = new SerializedObject(graphics))
            {
                config.FindProperty("m_InstancingStripping").intValue = 2;
                config.ApplyModifiedPropertiesWithoutUndo();
            }
            int level = QualitySettings.GetQualityLevel();
            for (int i=0;i<QualitySettings.names.Length;i++)
            {
                QualitySettings.SetQualityLevel(i, false);
                QualitySettings.renderPipeline = pipeline;
            }
            QualitySettings.SetQualityLevel(level, false);
            EditorUtility.SetDirty(pipeline);
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var root = new GameObject("Hummer on Campus");
            root.AddComponent<CampusGame>();
            if(!EditorSceneManager.SaveScene(scene, Scene)) throw new IOException("Failed to save the game scene.");
            EditorBuildSettings.scenes = new[]{new EditorBuildSettingsScene(Scene, true)};
            AssetDatabase.SaveAssets();
            UpscaleSetup.Verify(AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(Pipeline));
            foreach (string guid in AssetDatabase.FindAssets("t:Shader",new[]{"Assets/Hummer"}))
            {
                var shader=AssetDatabase.LoadAssetAtPath<Shader>(AssetDatabase.GUIDToAssetPath(guid));
                if (!shader || ShaderUtil.ShaderHasError(shader)) throw new InvalidOperationException("Shader import failed: " + guid);
            }
            foreach(string key in new[]{"Campus","CampusAdventure","CampusGround","HummerStudents","HummerHero","HummerCoat","HummerHairs","CatActions","ThirdPartyNotices"})
                if(!Resources.Load<TextAsset>(key)) throw new InvalidOperationException("Missing data " + key);
            foreach(string key in new[]{"Cover","Portrait","Postcard","HummerWing"})
                if(!Resources.Load<Texture2D>(key)) throw new InvalidOperationException("Missing image " + key);
            foreach(string key in new[]{"Reading","Heading","Display","Slant"})
                if(!Resources.Load<Font>(key)) throw new InvalidOperationException("Missing type " + key);
            foreach(string key in new[]{"garden","golden-hour","purr","mew0","mew9"})
                if(!Resources.Load<AudioClip>(key)) throw new InvalidOperationException("Missing sound " + key);
            foreach(string key in new[]{"Daylight","StudioFloor","Print","Grounding","HummerFur","HummerCampus"})
                if(!Resources.Load<Shader>(key))throw new InvalidOperationException("Missing runtime shader "+key);
            ClassChecks.Run();
            AdventureParity.Run();
            var actor = new GameObject("Rig validation");
            try
            {
                var hero=HummerRig.Spawn(actor.transform);
                foreach(var move in new[]{"","sit","groom","stretch","nap","roll","loaf","jump","climb"})
                    hero.Pose(move,.5f,0,0,1/60f);
                hero.FineCoat(true);
                hero.Coat(.3f);
                hero.Coat(1f);
                hero.FineCoat(false);
                var motor=new CampusMotor(actor.transform);
                motor.Reset(ClassRound.Spawn,0);
                for(int i=0;i<20;i++)motor.Step(1/60f,Vector2.up,false);
                if(!motor.Moving||actor.transform.position.z<=ClassRound.Spawn.z)
                    throw new InvalidOperationException("Motor did not advance from spawn.");
            }
            finally{Object.DestroyImmediate(actor);}
            if(command=="check") Debug.Log("HUMMER_OK check");
        }

        static bool Review => Environment.GetEnvironmentVariable("HUMMER_REVIEW") == "1";

        static void Build(string command, BuildTarget target, string output)
        {
            if(EditorUserBuildSettings.activeBuildTarget!=target)throw new InvalidOperationException("Start with -buildTarget for "+target);
            Prepare(command);
            var path=Path.GetFullPath("../checks/engine/"+(Review?"review/":"")+output);
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
                scenes=new[]{Scene},locationPathName=path,target=target,options=BuildOptions.StrictMode,
                extraScriptingDefines=Review?new[]{"HUMMER_REVIEW"}:Array.Empty<string>()});
            if(result.summary.result!=BuildResult.Succeeded||result.summary.totalErrors!=0)
                throw new InvalidOperationException("Failed "+target+" player build.");
            Debug.Log($"HUMMER_OK {command}");
        }
    }

    sealed class HummerImports : AssetPostprocessor
    {
        const string Source="Assets/Hummer/Generated/Resources/";
        void OnPreprocessAudio()
        {
            if(!assetPath.StartsWith(Source,StringComparison.Ordinal))return;
            var importer=(AudioImporter)assetImporter;
            var sample=importer.defaultSampleSettings;
            sample.loadType=AudioClipLoadType.DecompressOnLoad;
            sample.preloadAudioData=true;
            importer.defaultSampleSettings=sample;
        }
        void OnPreprocessTexture()
        {
            if(!assetPath.StartsWith(Source,StringComparison.Ordinal))return;
            var tex=(TextureImporter)assetImporter;
            tex.wrapMode=TextureWrapMode.Clamp;
            tex.npotScale=TextureImporterNPOTScale.None;
            tex.mipmapEnabled=assetPath.EndsWith("Wing.png",StringComparison.Ordinal);
            tex.textureCompression=TextureImporterCompression.Uncompressed;
        }
    }
}
