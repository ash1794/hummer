#if UNITY_EDITOR
using System;
using System.IO;
using System.Collections.Generic;
using System.Globalization;
using UnityEngine;
namespace Hummer.Game {
 public static class StandingClay {
    static void Vector(BinaryWriter w,Vector3 p){w.Write(p.x);w.Write(p.y);w.Write(p.z);}
    public static void Capture() {
        CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        string dst = Environment.GetEnvironmentVariable("HUMMER_REFERENCE");
        if(String.IsNullOrEmpty(dst)) throw new Exception("HUMMER_REFERENCE not set");
        Directory.CreateDirectory(dst);
        GameObject actor=new GameObject("Hummer, standing study");
        using var rig=HummerRig.Spawn(actor.transform);
        rig.PortraitTail(true);
        for(int i=0;i<90;i++) rig.Pose("",i/60f,0,0,1f/60f);
        using var txt = File.CreateText(Path.Combine(dst,"landmarks.txt"));
        foreach(var b in rig.GetComponentsInChildren<Transform>(true))
            txt.WriteLine($"{b.name}|{b.position.x:R}|{b.position.y:R}|{b.position.z:R}|{b.rotation.x:R}|{b.rotation.y:R}|{b.rotation.z:R}|{b.rotation.w:R}");
        foreach(var r in rig.GetComponentsInChildren<SkinnedMeshRenderer>()) {
            string label=r.name=="Hummer coat"?"body":r.name=="Hummer features and plume"?"detail":null;
            if(label==null) continue;
            Mesh m=new Mesh();
            r.BakeMesh(m,false);
            var mpb = new MaterialPropertyBlock();
            r.GetPropertyBlock(mpb);
            foreach(var par in new [] {"_Gaze","_Lift","_Whiskers"}) txt.WriteLine($"{label}.{par}|{mpb.GetVector(par).ToString("F7")}");
            txt.WriteLine($"scale|{r.transform.lossyScale.x:R}");

            var orig=r.sharedMesh;var tris=m.triangles;var verts=m.vertices;var nrm=m.normals;
            var uv=new List<Vector4>();var cols=orig.colors;
            using(var w = new BinaryWriter(File.Open(Path.Combine(dst,label+".bin"),FileMode.Create))) {
                w.Write(verts.Length); w.Write(tris.Length);
                foreach(var v in verts)Vector(w,r.transform.TransformPoint(v / r.transform.lossyScale.x));
                foreach(var v in nrm)Vector(w,r.transform.TransformDirection(v));
                for(int i=0;i<4;i++){
                    orig.GetUVs(i,uv);
                    for(int j=0;j<verts.Length;j++){
                        Vector4 v=j<uv.Count?uv[j]:Vector4.zero;
                        w.Write(v.x);w.Write(v.y);w.Write(v.z);w.Write(v.w);
                    }
                }
                foreach(var v in cols){w.Write(v.r);w.Write(v.g);w.Write(v.b);}
                foreach(int i in tris)w.Write(i);
            }
            Debug.Log($"STUDY {r.name}: {verts.Length} pts {tris.Length/3} tris");
            UnityEngine.Object.DestroyImmediate(m);
        }
    }
 }
}
#endif
