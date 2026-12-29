#if UNITY_EDITOR
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using Object = UnityEngine.Object;

namespace Hummer.Game
{
    internal sealed class FittedImport : AssetPostprocessor
    {
        void OnPreprocessTexture()
        {
            if (!assetPath.StartsWith("Assets/Hummer/Fitted/Resources/Fitted",StringComparison.Ordinal)) return;
            var importer=(TextureImporter)assetImporter;
            importer.sRGBTexture=!assetPath.EndsWith("Normal.png",StringComparison.Ordinal);
            importer.alphaSource=TextureImporterAlphaSource.None;
            importer.maxTextureSize=2048;
            importer.textureCompression=TextureImporterCompression.Uncompressed;
            importer.mipmapEnabled=true;
            importer.filterMode=FilterMode.Trilinear;
            importer.anisoLevel=3;
            importer.wrapMode=TextureWrapMode.Clamp;
        }
    }

    // Reference playback only. This file and fixtures.bin are editor-only.
    public static class FittedTrial
    {
        static string Output => Environment.GetEnvironmentVariable("FITTED_EVIDENCE");
        static void Photo(Camera camera, string name, Vector3 eye, Vector3 target, float height, int w=1120, int h=900)
        {
            camera.transform.SetPositionAndRotation(eye, Quaternion.LookRotation(target-eye));
            camera.fieldOfView=2f*Mathf.Atan2(height*.5f,Vector3.Distance(target,eye))*Mathf.Rad2Deg;
            camera.aspect=(float)w/h;
            var before=RenderTexture.active;
            var frame=RenderTexture.GetTemporary(w,h,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
            var texture=new Texture2D(w,h,TextureFormat.RGB24,false,false);
            try
            {
                camera.targetTexture=frame;
                camera.Render();
                RenderTexture.active=frame;
                texture.ReadPixels(new Rect(0,0,w,h),0,0);
                texture.Apply(false,false);
                var pixels=texture.GetPixels32();
                int count=0, magenta=0;
                Color32 bg=pixels[0];
                foreach (var p in pixels)
                {
                    if(Math.Abs(p.r-bg.r)+Math.Abs(p.g-bg.g)+Math.Abs(p.b-bg.b)>14)count++;
                    if(p.r>245 && p.g<15 && p.b>245)magenta++;
                }
                File.WriteAllBytes(Path.Combine(Output,name+".png"),texture.EncodeToPNG());
                Debug.Log($"FITTED_FRAME {name} visible={count} errorPixels={magenta}");
                if (count < w*h/500 || magenta>0) throw new InvalidDataException("Empty or shader error in "+name);
            }
            finally
            {
                camera.targetTexture=null;
                RenderTexture.active=before;
                RenderTexture.ReleaseTemporary(frame);
                Object.DestroyImmediate(texture);
            }
        }

        static void Views(Camera camera, string label)
        {
            Photo(camera,label+"-face", new Vector3(.108f,.482f,.958f),new Vector3(0,.44f,.306f),.235f,1080,1080);
            Photo(camera,label+"-profile", new Vector3(1.05f,.44f,.30f),new Vector3(0,.44f,.30f),.245f,960,960);
            Photo(camera,label+"-side", new Vector3(1.95f,.348f,-.10f),new Vector3(0,.275f,-.10f),.66f,1440,880);
            Photo(camera,label+"-back", new Vector3(-.17f,.68f,-1.75f),new Vector3(0,.28f,.015f),1.07f,1152,820);
            Photo(camera,label+"-three", new Vector3(.89f,.55f,.91f),new Vector3(0,.28f,-.015f),.69f,1200,960);
        }

        public static void Capture()
        {
            if (!File.Exists(".offline-hummer"))throw new InvalidOperationException("Offline project required");
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
            var pipeline=AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>("Assets/Hummer/Generated/Sunset.asset");
            if(!pipeline)throw new InvalidDataException("Prepare the baseline first");
            QualitySettings.renderPipeline=pipeline;
            var sun=new GameObject("Soft afternoon").AddComponent<Light>();
            sun.type=LightType.Directional;
            sun.transform.rotation=Quaternion.LookRotation(new Vector3(-.68f,-.90f,-.77f));
            sun.color=new Color32(255,241,223,255);
            sun.intensity=.83f;
            sun.shadows=LightShadows.Soft;
            RenderSettings.sun=sun;
            RenderSettings.ambientMode=AmbientMode.Trilight;
            RenderSettings.ambientSkyColor=new Color(.50f,.60f,.75f);
            RenderSettings.ambientEquatorColor=new Color(.40f,.36f,.32f);
            RenderSettings.ambientGroundColor=new Color(.25f,.21f,.17f);
            RenderSettings.fog=false;
            Shader.SetGlobalFloat("_HummerStudio",1);
            var camera=new GameObject("Camera").AddComponent<Camera>();
            camera.backgroundColor=new Color32(81,97,107,255);
            camera.clearFlags=CameraClearFlags.SolidColor;
            camera.enabled=false;
            camera.nearClipPlane=.015f;
            camera.farClipPlane=12;
            camera.allowHDR=true;
            camera.GetUniversalAdditionalCameraData().renderPostProcessing=false;
            var player=new GameObject("Hummer comparison");
            using(var old=HummerRig.Spawn(player.transform))
            {
                old.PortraitTail(true);
                old.FineCoat(true);
                for(int i=0;i<90;i++)old.Pose("",i/60f,0,0,1f/60f);
                Views(camera,"live");
                old.gameObject.SetActive(false);
            }
            using(var cat=HummerRig.Spawn(player.transform))
            {
                cat.PortraitTail(true);
                cat.UseFittedCharacter();
                for(int i=0;i<90;i++)cat.Pose("",i/60f,0,0,1f/60f);
                if(cat.Replacement==null)throw new InvalidOperationException("Missing live fit");
                Views(camera,"runtime");
                using(var recorded=new BinaryWriter(File.Create(Path.Combine(Output,"registration.bin"))))
                    foreach(var m in cat.Replacement.Skin)
                        for(int r=0;r<4;r++)for(int c=0;c<4;c++)recorded.Write(m[r,c]);
                Debug.Log($"FITTED_BLINK {cat.Replacement.Blink} gaze={cat.Replacement.Gaze}");
                cat.Scarf(true,new Color32(195,51,43,255));
                Photo(camera,"runtime-scarf", new Vector3(.89f,.55f,.91f),new Vector3(0,.28f,-.015f),.69f,1200,960);
                cat.Scarf(false,Color.white);
                float maxJaw=0f, maxLick=0f;
                for(int i=1;i<=81;i++)
                {
                    cat.Pose("meow",i/60f,0,0,1f/60f);
                    if(cat.Replacement.Jaw.x > maxJaw+.18f)
                    {
                        maxJaw=cat.Replacement.Jaw.x;
                        Photo(camera,"runtime-jaw-"+i,new Vector3(.185f,.457f,.94f),new Vector3(0,.44f,.306f),.29f,880,880);
                    }
                    if(i==31)Photo(camera,"runtime-meow",new Vector3(.28f,.457f,.94f),new Vector3(0,.44f,.306f),.315f,950,950);
                }
                for(int i=1;i<=196;i++)
                {
                    cat.Pose("groom",i/60f,0,0,1f/60f);
                    if(cat.Replacement.Jaw.y > maxLick+.22f)
                    {
                        maxLick=cat.Replacement.Jaw.y;
                        Photo(camera,"runtime-lick-"+i,new Vector3(.36f,.31f,.98f),new Vector3(0,.296f,.192f),.545f,960,960);
                    }
                    if(i==87||i==154)Photo(camera,"runtime-wash-"+i,new Vector3(.72f,.535f,1.03f),new Vector3(0,.247f,.034f),.665f,1030,950);
                }
                Debug.Log($"FITTED_FACE meow={maxJaw} lick={maxLick}");
                cat.gameObject.SetActive(false);
            }
            using var input=new BinaryReader(File.OpenRead("fixtures.bin"));
            int count=input.ReadInt32();
            using var fitted=new FittedSurface(player.transform);
            var locks=Resources.Load<TextAsset>("FittedLocks");
            using var data=new BinaryReader(new MemoryStream(locks.bytes,false));
            using var coat=new FittedCoat(data,player.transform);
            using var fanData=new BinaryReader(new MemoryStream(Resources.Load<TextAsset>("FittedFans").bytes,false));
            using var fans=new FittedWhiskers(fanData,player.transform);
            var palette=new Matrix4x4[87];
            var gaze=new Vector4(.0008f,.0051f,.0045f,.0132f);
            for (int j=0;j<count;j++)
            {
                int index=input.ReadInt32();
                for(int k=0;k<87;k++)palette[k]=FittedSurface.ReadMatrix(input);
                fitted.Apply(palette,0,gaze);
                coat.Apply(fitted.Rows);
                fans.Apply(palette,fitted.Rows);
                if(j==0)
                {
                    if(index!=89)throw new InvalidDataException("Mismatched registration");
                    Views(camera,"fitted");
                    fitted.Apply(palette,1,gaze);
                    Photo(camera,"fitted-blink",new Vector3(.108f,.482f,.958f),new Vector3(0,.44f,.306f),.235f,900,900);
                    fitted.Apply(palette,0,gaze);
                    coat.Coat(0);
                    Views(camera,"pressed");
                    coat.Coat(1);
                }
                else Photo(camera,"pose-"+index,new Vector3(1.43f,.5f,.51f), new Vector3(0,.30f,0),.92f,1280,850);
            }
            Debug.Log("FITTED_DONE proof");
        }
    }
}
#endif
