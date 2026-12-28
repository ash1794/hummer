#if UNITY_EDITOR
using System;
using System.Linq;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;
using UnityEngine.Rendering;
using Object=UnityEngine.Object;

namespace Hummer.Game.Editor
{
    // Keep the fixtures in the runtime assembly so they can exercise the
    // actual tail solver and ball without exposing either to game scripts.
    public static class RenderingChecks
    {
        static void Check(bool ok,string message)
        {
            if(!ok)throw new InvalidOperationException(message);
        }

        static void Tail()
        {
            const int links=28;
            var twist=Quaternion.AngleAxis(27,Vector3.forward);
            foreach(var direction in new[]{Vector3.back,new Vector3(.001f,0,-1),Vector3.forward,Vector3.zero})
            {
                var joints=new HummerJoint[links+2];
                joints[0].Q=Quaternion.identity;
                // Force reconstruction with a compressed crossfade. A fully
                // collapsed link takes the original frame's forward axis.
                for(int i=0;i<=links;i++)
                {
                    joints[i+1].P=Vector3.up+direction*(i*.02f);
                    joints[i+1].Q=twist;
                }
                HummerTail.Restore(joints,1);
                Vector3 expected=direction==Vector3.zero?Vector3.forward:direction.normalized;
                for(int i=1;i<joints.Length;i++)
                {
                    Check(Vector3.Dot(joints[i].Q*Vector3.forward,expected)>.999f,"Tail joint faces away from its tangent.");
                    if(i>1)Check(Mathf.Abs((joints[i].P-joints[i-1].P).magnitude-1.495f/links)<1e-5f,"Tail link changed length.");
                    if(expected==Vector3.forward)Check(Quaternion.Angle(twist,joints[i].Q)<.1f,"A straight tail lost its twist.");
                }
            }
        }

        static void BallShadow()
        {
            var field=new GameObject("Ball check");
            var stamp=new GameObject("Player shadow",typeof(MeshRenderer));
            var shared=new Material(Resources.Load<Shader>("Grounding"));
            stamp.GetComponent<Renderer>().sharedMaterial=shared;
            try
            {
                var ball=new PitchBall(field.transform,stamp);
                var patch=field.transform.Find("Ball shadow").GetComponent<Renderer>();
                var leather=field.GetComponentInChildren<MeshFilter>(true).GetComponent<Renderer>();
                Check(leather.motionVectorGenerationMode==MotionVectorGenerationMode.Object,"Practice ball lacks object motion.");
                var block=new MaterialPropertyBlock();
                void CheckShadow(float height)
                {
                    // Reproduce the next player camera update on the shared material.
                    shared.SetFloat("_Resting",1);
                    shared.SetVector("_CheekContact",Vector4.one);
                    shared.SetFloat("_Airborne",1);
                    shared.SetVectorArray("_PawContact",new Vector4[4]);
                    patch.GetPropertyBlock(block);
                    var paws=block.GetVectorArray("_PawContact");
                    Check(patch.sharedMaterial==shared && block.HasFloat("_Resting") && block.GetFloat("_Resting")==0 &&
                          block.HasFloat("_Airborne") && Mathf.Abs(block.GetFloat("_Airborne")-height)<1e-5f &&
                          block.HasVector("_CheekContact") && block.GetVector("_CheekContact")==Vector4.zero &&
                          paws?.Length==4 && paws.All(p=>p.y-patch.transform.position.y>1),
                          "Practice ball inherited the player's contact shadow.");
                }
                void Step(float dt,Vector3 shot)=>ball.Step(dt,Vector3.zero,Vector3.forward,true,shot);
                Step(0,Vector3.zero);
                float resting=ball.Position.y;
                CheckShadow(0);
                Step(.246f,Vector3.forward);
                Check(ball.Position.y>resting+.2f,"Expected the first bounce.");
                CheckShadow(ball.Position.y-resting);
                Step(1,Vector3.zero);
                CheckShadow(0);
            }
            finally
            {
                var ball=field.GetComponentInChildren<MeshFilter>(true);
                if(ball)
                {
                    Object.DestroyImmediate(ball.sharedMesh);
                    Object.DestroyImmediate(ball.GetComponent<Renderer>().sharedMaterial);
                }
                Object.DestroyImmediate(field);
                Object.DestroyImmediate(stamp);
                Object.DestroyImmediate(shared);
            }
        }

        static void Student()
        {
            var stage=new GameObject("Cutaway check");
            try
            {
                using var cast=new StudentCast(stage.transform,0);
                cast.Begin();
                cast.Pose(0,0,1/60f,Vector3.forward*2,0,0,0,0,Vector3.zero);
                cast.End();
                var skin=stage.GetComponentInChildren<SkinnedMeshRenderer>();
                Check(skin.skinnedMotionVectors && skin.motionVectorGenerationMode==MotionVectorGenerationMode.Object,
                    "Student motion is missing the previous skinned pose.");
                cast.ClearSight(Vector3.zero,Vector3.forward*4);
                var block=new MaterialPropertyBlock();
                skin.GetPropertyBlock(block);
                Check(block.GetFloat("_LaneCutaway")>.99f,"Foreground student obscures the cat.");
                cast.ClearSight(Vector3.zero,Vector3.back*4);
                Check(!skin.HasPropertyBlock(),"An unobstructed student kept its cutaway override.");
            }
            finally { Object.DestroyImmediate(stage); }
        }

        // Ask Unity for the resources used after compilation. This runs
        // during the headless Mac check and needs no graphics context.
        static void Fragment(string key,string mode,ShaderData.Pass pass)
        {
            ShaderData.VariantCompileInfo Compile(params string[] keywords)
            {
                var info=pass.CompileVariant(ShaderType.Fragment,keywords,ShaderCompilerPlatform.Metal,BuildTarget.StandaloneOSX);
                Check(info.Success,key+" "+mode+" "+string.Join(" ",info.Messages.Select(m=>m.message)));
                return info;
            }
            if(key=="ClassFabric")
            {
                var info=mode=="UniversalForwardOnly"?Compile("FOG_EXP2","_SHADOWS_SOFT","_MAIN_LIGHT_SHADOWS_CASCADE"):Compile();
                Check(info.ConstantBuffers.Any(b=>b.Name=="UnityPerMaterial" && b.Fields.Any(f=>f.Name=="_LaneCutaway")),
                    "Missing per-material student cutaway in "+mode);
            }
            if(key=="HummerCampus" && mode=="UniversalForwardOnly")
            {
                var campus=Compile("INSTANCING_ON").TextureBindings.Select(t=>t.Name).ToArray();
                var plants=Compile("INSTANCING_ON","HUMMER_VEGETATION").TextureBindings.Select(t=>t.Name).ToArray();
                Check(plants.Contains("_BaseMap"),"Missing vegetation texture.");
                foreach(string map in new[]{"_StreetIndex","_Bond","_Buildings"})
                    Check(campus.Contains(map) && !plants.Contains(map),"Campus vegetation failed to exclude "+map);
            }
        }

        static void Passes(string key)
        {
            var shader=Resources.Load<Shader>(key);
            var sub=ShaderUtil.GetShaderData(shader).GetSerializedSubshader(0);
            var tag=new ShaderTagId("LightMode");
            var passes=Enumerable.Range(0,sub.PassCount).Select(sub.GetPass).ToArray();
            bool studio=key=="StudioFloor";
            foreach(string mode in new[]{studio?"UniversalForward":"UniversalForwardOnly","DepthOnly","MotionVectors"})
            {
                if(studio && mode=="MotionVectors")continue;
                // The importer canonicalizes built-in LightMode values
                // (MOTIONVECTORS) while retaining the case of URP's tags.
                var pass=passes.SingleOrDefault(p=>string.Equals(p.FindTagValue(tag).name,mode,StringComparison.OrdinalIgnoreCase));
                Check(pass!=null,key+" is missing "+mode+" among "+string.Join(", ",passes.Select(p=>p.FindTagValue(tag).name)));
                if(EditorUserBuildSettings.activeBuildTarget==BuildTarget.StandaloneOSX)Fragment(key,mode,pass);
            }
            bool Has(string name)=>shader.keywordSpace.FindKeyword(name).isValid;
            Check(Has("_MAIN_LIGHT_SHADOWS") && Has("_MAIN_LIGHT_SHADOWS_CASCADE") && Has("_SHADOWS_SOFT") &&
                  (studio || Has("FOG_EXP2")),key+" lacks a sun or fog setting.");
            Check(!Has("_EXPOSURE") && !Has("_CLUSTER_LIGHT_LOOP"),key+" contains unused HDR or clustered variants.");
            if(key=="ClassFabric")Check(shader.FindPropertyIndex("_LaneCutaway")>=0,"Missing cutaway property.");
        }

        public static void Run()
        {
            Tail();
            BallShadow();
            Student();
            foreach(string key in new[]{"HummerFur","ClassFabric","HummerCampus","StudioFloor"})Passes(key);
        }
    }
}
#endif
