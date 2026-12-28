using System;
using System.IO;
using System.IO.Compression;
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
        const string CompactPipeline = Folder + "SunsetCompact.asset";
        const string Renderer = Folder + "Forward.asset";

        [MenuItem("Hummer/Prepare and verify")]
        public static void Check() => Prepare("check");
        public static void Mac() => Build("mac", BuildTarget.StandaloneOSX, "Mac/Hummer.app");
        public static void Win() => Build("win", BuildTarget.StandaloneWindows64, "Win/Hummer.exe");
        public static void Web() => Build("web", BuildTarget.WebGL, "Web");

        static void PrepareNotices()
        {
            var target=EditorUserBuildSettings.activeBuildTarget;
            string key=target switch
            {
                BuildTarget.WebGL => "web",
                BuildTarget.StandaloneOSX => "mac",
                BuildTarget.StandaloneWindows64 => "win",
                _ => throw new InvalidOperationException("Review player notices for "+target)
            };
            var player=File.ReadAllText("Notices/"+key+".txt").Replace("\r\n","\n");
            var common=File.ReadAllText(Folder+"Resources/ThirdPartyNotices.txt");
            if(!player.StartsWith("Unity "+Application.unityVersion+" ",StringComparison.Ordinal))
                throw new InvalidOperationException("Player notice version differs from the editor.");
            // The pinned built-in modules ship as part of Unity. Refuse to
            // silently drop a separately supplied vendor notice on upgrade.
            foreach(var id in new[]{"com.unity.modules.amd","com.unity.modules.nvidia"})
            {
                var module=UnityEditor.PackageManager.PackageInfo.FindForAssetPath("Packages/"+id+"/package.json");
                if(module==null||!common.Contains(id+" "+module.version))
                    throw new InvalidOperationException("Missing player module credit for "+id);
                foreach(var item in Directory.EnumerateFiles(module.resolvedPath,"*",SearchOption.AllDirectories))
                {
                    string name=Path.GetFileName(item).ToLowerInvariant();
                    if(name.EndsWith(".meta")||!(name.Contains("notice")||name.Contains("tpn")||name.StartsWith("license")))continue;
                    if(!common.Contains(File.ReadAllText(item).Trim()))
                        throw new InvalidOperationException("Include new vendor notice for "+id+" in shared credits.");
                }
            }
            // The app needs one offline report on demand. The Web package
            // also carries the original readable text in licenses.txt.
            const string dest=Folder+"Resources/PlayerNotices.bytes";
            using var packed=new MemoryStream();
            using(var stream=new GZipStream(packed,CompressionMode.Compress,true))
            using(var writer=new StreamWriter(stream))writer.Write(player);
            var bytes=packed.ToArray();
            if(!File.Exists(dest)||!System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(dest),bytes))
                File.WriteAllBytes(dest,bytes);
        }

        static UniversalRenderPipelineAsset ConfigurePipeline(UniversalRendererData renderer,string path,bool compact)
        {
            var pipeline = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(path);
            if (!pipeline)
            {
                pipeline = UniversalRenderPipelineAsset.Create(renderer);
                AssetDatabase.CreateAsset(pipeline, path);
            }
            pipeline.supportsHDR = false;
            pipeline.mainLightShadowmapResolution = compact?1024:2048;
            pipeline.shadowDistance = compact?23:54;
            pipeline.shadowCascadeCount = compact?1:2;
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
            EditorUtility.SetDirty(pipeline);
            return pipeline;
        }

        static void RegisterQuality(UniversalRenderPipelineAsset desktop,UniversalRenderPipelineAsset compact)
        {
            // Add a dedicated tier at the end. Keep platform defaults and skin
            // weights intact rather than reusing a low tier with one-bone skinning.
            var quality=AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/QualitySettings.asset")[0];
            using var settings=new SerializedObject(quality);
            var levels=settings.FindProperty("m_QualitySettings");
            int slot=Array.IndexOf(QualitySettings.names,CampusGame.CompactLevel);
            if(slot<0)
            {
                slot=levels.arraySize;
                levels.arraySize=slot+1;
            }
            var mobile=levels.GetArrayElementAtIndex(slot);
            mobile.FindPropertyRelative("name").stringValue=CampusGame.CompactLevel;
            mobile.FindPropertyRelative("excludedTargetPlatforms").arraySize=0;
            mobile.FindPropertyRelative("skinWeights").intValue=4;
            mobile.FindPropertyRelative("globalTextureMipmapLimit").intValue=0;
            for(int i=0;i<levels.arraySize;i++)
                levels.GetArrayElementAtIndex(i).FindPropertyRelative("customRenderPipeline").objectReferenceValue=i==slot?compact:desktop;
            settings.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(quality);
            if(Array.IndexOf(QualitySettings.names,CampusGame.CompactLevel)!=slot||
                QualitySettings.GetRenderPipelineAssetAt(slot)!=compact||desktop==compact||
                desktop.shadowCascadeCount!=2||compact.shadowCascadeCount!=1||
                compact.mainLightShadowmapResolution!=1024||compact.shadowDistance!=23)
                throw new InvalidOperationException("Incomplete Hummer shadow tiers.");
        }

        static void Prepare(string command)
        {
            if (!Directory.Exists(Folder + "Resources"))
                throw new InvalidOperationException("Run node Unity/sync.mjs to prepare the project.");
            PrepareNotices();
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
            // The web shell already shows Hummer and real loading progress.
            // Avoid a second multi-second splash after reporting "ready".
            PlayerSettings.SplashScreen.show = false;
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Standalone, Review?"me.ash1794.hummer.review":"me.ash1794.hummer");
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.WebGL, "me.ash1794.hummer.web");
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Standalone, ScriptingImplementation.Mono2x);
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.StandaloneWindows64, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.StandaloneWindows64, new[]{GraphicsDeviceType.Direct3D12, GraphicsDeviceType.Direct3D11});
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.StandaloneOSX, true);
            // Target WebGL 2. Unity 6000.7 wraps native touch callbacks in a
            // synchronous event handler, which cannot enter a suspending import.
            // This renderer uses no asynchronous WebGPU readback operations.
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.WebGL, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.WebGL, new[]{GraphicsDeviceType.OpenGLES3});
            // This Emscripten release also sets ASYNCIFY=2 whenever JSPI is
            // mentioned, even for a zero value. Reset it last for Safari.
            PlayerSettings.WebGL.emscriptenArgs = "-sJSPI=0 -sASYNCIFY=0";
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
            var pipeline=ConfigurePipeline(renderer,Pipeline,false);
            var compact=ConfigurePipeline(renderer,CompactPipeline,true);
            RegisterQuality(pipeline,compact);
            GraphicsSettings.defaultRenderPipeline = pipeline;
            // Runtime materials are reconstructed from compact exports. The
            // editor scene cannot tell the build pipeline which batches need instancing.
            var graphics = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset")[0];
            using (var config = new SerializedObject(graphics))
            {
                config.FindProperty("m_InstancingStripping").intValue = 2;
                config.FindProperty("m_FogStripping").intValue = 1;
                config.FindProperty("m_FogKeepLinear").boolValue = false;
                config.FindProperty("m_FogKeepExp").boolValue = false;
                config.FindProperty("m_FogKeepExp2").boolValue = true;
                config.ApplyModifiedPropertiesWithoutUndo();
            }
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            RenderSettings.fog=true;
            RenderSettings.fogMode=FogMode.ExponentialSquared;
            var root = new GameObject("Hummer on Campus");
            root.AddComponent<CampusGame>();
            if(!EditorSceneManager.SaveScene(scene, Scene)) throw new IOException("Failed to save the game scene.");
            EditorBuildSettings.scenes = new[]{new EditorBuildSettingsScene(Scene, true)};
            AssetDatabase.SaveAssets();
            UpscaleSetup.Verify(AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(Pipeline));
            UpscaleSetup.Verify(AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(CompactPipeline));
            foreach (string guid in AssetDatabase.FindAssets("t:Shader",new[]{"Assets/Hummer"}))
            {
                var shader=AssetDatabase.LoadAssetAtPath<Shader>(AssetDatabase.GUIDToAssetPath(guid));
                if (!shader || ShaderUtil.ShaderHasError(shader)) throw new InvalidOperationException("Shader import failed: " + guid);
            }
            foreach(string key in new[]{"Campus","CampusAdventure","CampusGround","HummerStudents","HummerHero","HummerCoat","HummerHairs",
                "Room-library","Room-lecture","Room-student","Room-auditorium","Room-dining","Room-commons",
                "CatActions","ThirdPartyNotices","PlayerNotices","Cover","Portrait","Journal"})
                if(!Resources.Load<TextAsset>(key)) throw new InvalidOperationException("Missing data " + key);
            foreach(string key in new[]{"HummerWing"})
                if(!Resources.Load<Texture2D>(key)) throw new InvalidOperationException("Missing image " + key);
            foreach(string key in new[]{"Reading","Heading","Display","Slant"})
                if(!Resources.Load<Font>(key)) throw new InvalidOperationException("Missing type " + key);
            foreach(string key in new[]{"garden","golden-hour","purr",
                "mew0","mew1","mew2","mew3","mew4","mew5","mew6","mew7","mew8","mew9"})
                if(!Resources.Load<AudioClip>(key)) throw new InvalidOperationException("Missing sound " + key);
            foreach(string key in new[]{"Daylight","StudioFloor","Print","Grounding","HummerFur","HummerCampus",
                "CampusPawprints","CampusSunwing","ClassFabric","ClassGround"})
                if(!Resources.Load<Shader>(key))throw new InvalidOperationException("Missing runtime shader "+key);
            foreach(var invalid in new[]{"#late=9","#late=8-0","#late=8-451","#late=7-31","#late=8-012","#beat=0","#beat=99999","#beat=5a","#beat=+1","#beat=1#2"})
                if(Challenge.Read(invalid).Invitation!="")throw new InvalidOperationException("Invalid challenge "+invalid);
            var race=Challenge.Read("https://hummer.ash1794.me/?start#late=8-133");
            if(!race.IsClass||race.Tenths!=133||race.Compare(8,132)!="Challenge won"||race.Compare(8,134)!="Try again"||
               !Challenge.Read("#late=0").IsClass||Challenge.Read("#beat=57").Compare(57)!="It’s a tie")
                throw new InvalidOperationException("Challenge link or ordering failed");
            ClassChecks.Run();
            AdventureParity.Run();
            RenderingChecks.Run();
            root.GetComponent<CampusGame>().CheckResourceLifetime();
            var actor = new GameObject("Rig validation");
            Action checkReleased;
            try
            {
                // An edit-mode actor may never receive OnDestroy.
                using var hero=HummerRig.Spawn(actor.transform);
                foreach(var move in new[]{"","sit","groom","stretch","nap","roll","loaf","jump","climb"})
                    hero.Pose(move,.5f,0,0,1/60f);
                hero.FineCoat(true);
                hero.Coat(.3f);
                checkReleased=CampusGame.CheckPortraitAssets(hero);
                hero.Coat(1f);
                hero.FineCoat(false);
                var motor=new CampusMotor(actor.transform);
                CheckFooting(hero,motor);
                motor.Reset(ClassRound.Spawn,0);
                for(int i=0;i<20;i++)motor.Step(1/60f,Vector2.up,false);
                if(!motor.Moving||actor.transform.position.z<=ClassRound.Spawn.z)
                    throw new InvalidOperationException("Motor did not advance from spawn.");
            }
            finally{Object.DestroyImmediate(actor);}
            checkReleased();
            if(command=="check") Debug.Log("HUMMER_OK check");
        }

        // Run the actual player mixer. A comparison of isolated takes cannot
        // catch a planted paw being dragged between two correct poses.
        static void StandFromSit(HummerRig hero,Transform[] pads)
        {
            const float dt=1f/60f;
            var previous=new Vector3[4];
            var drag=new float[4];
            float clearance=0;
            int supports=4;
            for(int i=-180;i<=60;i++)
            {
                hero.Pose(i<0?"sit":"",(i<0?i+180:i)*dt,0,0,dt);
                if(i < -1)continue;
                if(i==-1)
                {
                    // A low squat and a true sit can have identical toe contacts.
                    // Measure the settled inclination between paired joint roots.
                    Vector3 Joint(Transform paw) => hero.transform.InverseTransformPoint(
                        paw.parent.GetChild(paw.GetSiblingIndex()-13).position);
                    Vector3 back=Vector3.zero,front=Vector3.zero;
                    foreach(var paw in pads)
                    {
                        var root=paw.parent.GetChild(paw.GetSiblingIndex()-13);
                        if(root.name=="Thigh")back+=Joint(paw)*.5f;
                        else if(root.name=="Shoulder")front+=Joint(paw)*.5f;
                        else throw new InvalidOperationException("Unexpected support chain");
                    }
                    float incline=Mathf.Atan2(front.y-back.y,front.z-back.z)*Mathf.Rad2Deg;
                    Debug.Log($"HUMMER_SEAT shoulder angle={incline:F1}");
                    if(!(incline>46f && incline<60f))
                        throw new InvalidOperationException("The seated chest lost its raised profile.");
                }
                int grounded=0;
                for(int j=0;j<4;j++)
                {
                    var p=Toe(hero,pads[j]);
                    if(p.y<1.2f)
                    {
                        grounded++;
                        if(i>=0&&previous[j].y<1.2f)
                            drag[j]+=new Vector2(p.x-previous[j].x,p.z-previous[j].z).magnitude;
                    }
                    clearance=Mathf.Max(clearance,p.y);
                    previous[j]=p;
                }
                supports=Mathf.Min(supports,grounded);
            }
            Debug.Log($"HUMMER_STAND drag={Mathf.Max(drag):F3} mm, lift={clearance:F3} mm, supports={supports}");
            if(Mathf.Max(drag)>3f||clearance<12f||supports<2)
                throw new InvalidOperationException("Standing from sit must lift the rear paw without skating");
        }

        // Game coordinates use 600 mm per scene unit. Measure the contact
        // point along the toes relative to the supporting surface.
        static Vector3 Toe(HummerRig hero,Transform paw)
        {
            var toe=paw.position+paw.forward*(.086f*hero.transform.lossyScale.y);
            return (toe-Vector3.up*hero.transform.position.y)*600f;
        }

        static void CheckDeparture(HummerRig hero,CampusMotor motor,Transform[] paws,float angle,float push,
                                   bool sprint=false,int interrupt=-1,int change=0)
        {
            const float dt=1f/60f;
            motor.Reset(ClassRound.Spawn,0);
            var last=new Vector3[4];
            var drag=new float[4];
            float radians=angle*Mathf.Deg2Rad;
            var input=new Vector2(Mathf.Sin(radians),Mathf.Cos(radians))*push;
            float step=0,leg=0,ground=0;
            int air=0,flight=0;
            for(int i=-180;i<90;i++)
            {
                if(i>=0)
                {
                    if(i==interrupt)
                        input=change==0?Vector2.zero:change==1?new Vector2(-input.y,input.x):-input;
                    motor.Step(dt,input,sprint);
                }
                hero.Pose(i<0?"sit":"",(i<0?i+180:i)*dt,motor.Speed,motor.Turn,dt,i<0?Vector2.zero:input,sprint);
                if(i < -1)continue;
                int support=0;
                for(int j=0;j<4;j++)
                {
                    var paw=paws[j];
                    var p=Toe(hero,paw);
                    if(p.y<1.2f)support++;
                    if(i>=0)
                    {
                        var delta=p-last[j];
                        if(p.y<1.2f&&last[j].y<1.2f)drag[j]+=new Vector2(delta.x,delta.z).magnitude;
                        ground=Mathf.Min(ground,p.y);
                        step=Mathf.Max(step,delta.magnitude);
                        // A fixed toe can still hide an overstretched limb.
                        var root=paw.parent.GetChild(paw.GetSiblingIndex()-13);
                        float reach=hero.transform.InverseTransformVector(paw.position-root.position).magnitude;
                        leg=Mathf.Max(leg,reach);
                    }
                    last[j]=p;
                }
                air=support==0?air+1:0;
                flight=Mathf.Max(flight,air);
            }
            bool running=sprint&&push>3.4f/9.25f;
            if(!(ground>=-1f && leg<1.08f && step<(running?167:94) &&
                 Mathf.Max(drag)<3f && flight<=(running?6:0)))
                throw new InvalidOperationException(
                    $"Paw contact at {angle}°, input {push}, sprint {sprint}, break {interrupt}/{change} " +
                    $"floor {ground:F1} mm, reach {leg:F3}, step {step:F1} mm, drag {Mathf.Max(drag):F1} mm, flight {flight} ticks");
        }

        static void CheckFooting(HummerRig hero,CampusMotor motor)
        {
            var pads=Array.FindAll(hero.GetComponentsInChildren<Transform>(),t=>t.name=="Paw");
            if(pads.Length!=4)throw new InvalidOperationException("Missing paw transforms");
            StandFromSit(hero,pads);
            foreach(int angle in new[]{0,10,-20,35,45,75,-90,115,146,180})
            {
                foreach(float push in new[]{.07f,.21f,.42f,.58f,.81f,1f})
                    CheckDeparture(hero,motor,pads,angle,push);
                CheckDeparture(hero,motor,pads,angle,1f,true);
            }
            foreach(int tick in new[]{2,5,11,17,26,34,46})
                for(int change=0;change<3;change++)
                {
                    CheckDeparture(hero,motor,pads,0,1f,false,tick,change);
                    CheckDeparture(hero,motor,pads,116,1f,true,tick,change);
                }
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

    // Check the actual variants after Unity and URP have filtered the build.
    // Coverage bits track clear and fogged passes for each sun shadow mode.
    sealed class HummerVariants : IPreprocessShaders
    {
        public int callbackOrder=>int.MaxValue;
        public void OnProcessShader(Shader shader,UnityEditor.Rendering.ShaderSnippetData pass,
            System.Collections.Generic.IList<UnityEditor.Rendering.ShaderCompilerData> data)
        {
            bool campus=shader.name=="Hummer/Campus"&&pass.passName=="Campus";
            if(!campus && !(shader.name=="Hummer/Character"&&pass.passName=="Coat") &&
                !(shader.name=="Hummer/Class Fabric"&&pass.passName=="Forward"))return;
            var fog=new LocalKeyword(shader,"FOG_EXP2");
            var single=new LocalKeyword(shader,"_MAIN_LIGHT_SHADOWS");
            var cascades=new LocalKeyword(shader,"_MAIN_LIGHT_SHADOWS_CASCADE");
            var soft=new LocalKeyword(shader,"_SHADOWS_SOFT");
            var plants=campus?new LocalKeyword(shader,"HUMMER_VEGETATION"):default;
            int coverage=0,vegetation=0;
            // GLES compiles both stages together. Metal and D3D keep
            // fragment-only keywords out of their vertex permutations.
            bool fragment=pass.shaderType==UnityEditor.Rendering.ShaderType.Fragment ||
                EditorUserBuildSettings.activeBuildTarget==BuildTarget.WebGL;
            foreach(var variant in data)
            {
                var set=variant.shaderKeywordSet;
                if(fragment&&!set.IsEnabled(soft))continue;
                bool haze=set.IsEnabled(fog);
                int mask=0;
                if(set.IsEnabled(single))mask|=haze?2:1;
                if(set.IsEnabled(cascades))mask|=haze?8:4;
                if(campus&&fragment&&set.IsEnabled(plants))vegetation|=mask;
                else coverage|=mask;
            }
            Debug.Log($"HUMMER_VARIANTS {shader.name} {pass.shaderType} count={data.Count} fogShadowMask={coverage} vegetationMask={vegetation}");
            if(coverage!=15 || (campus&&fragment&&vegetation!=15))
                throw new BuildFailedException("Missing clear or FOG_EXP2 soft sun shadow variant in "+shader.name);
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
