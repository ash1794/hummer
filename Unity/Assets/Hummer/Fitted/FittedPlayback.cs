using System;
using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    // A single instance belongs to the local cat. Companion cats keep their own
    // colours, original skin, transforms and motion state.
    internal sealed class FittedPlayback : IDisposable
    {
        const int BoneCount=116, Handles=87;
        readonly Matrix4x4[] actor=new Matrix4x4[BoneCount];
        readonly Matrix4x4[] target=new Matrix4x4[Handles];
        readonly float[] posture=new float[9];
        readonly FittedTargets map;
        readonly FittedSolve fit;
        readonly FittedBalance balance = new FittedBalance();
        readonly GameObject anchor;
        readonly FittedSurface surface;
        readonly FittedCoat locks;
        readonly FittedWhiskers whiskers;
        readonly Transform[] nodes, lids;
        readonly int[] parent;
        internal readonly Matrix4x4[] Skin=new Matrix4x4[Handles];
        internal float Blink { get; private set; }
        internal Vector4 Gaze { get; private set; }
        internal Vector4 Jaw => surface.Articulation.Jaw;

        static T Read<T>(string name, Func<BinaryReader,T> parse)
        {
            var file=Resources.Load<TextAsset>(name);
            if(!file)throw new FileNotFoundException(name);
            try
            {
                using var input=new MemoryStream(file.bytes,false);
                using var r=new BinaryReader(input);
                T result=parse(r);
                if(input.Position!=input.Length)
                {
                    (result as IDisposable)?.Dispose();
                    throw new InvalidDataException("Unexpected section size for "+name);
                }
                return result;
            }
            finally { Resources.UnloadAsset(file); }
        }

        internal FittedPlayback(Transform rig, Transform[] bones, Transform[] planes, int[] parents)
        {
            if(bones.Length!=BoneCount+1||planes.Length!=bones.Length||parents.Length!=BoneCount)
                throw new ArgumentException("Source hierarchy changed");
            nodes=bones;
            lids=planes;
            parent=parents;
            for(int i=0;i<BoneCount;i++)
                if(parent[i]>=i||parent[i]< -1)throw new InvalidDataException("Expected parent-first actor");
            float k=rig.localScale.x;
            if(!(k>0)||rig.localScale!=Vector3.one*k)throw new InvalidDataException("Non-uniform actor scale");
            try
            {
                // Carry motor interpolation on the rig, while keeping actor metres.
                anchor=new GameObject("Hummer • local fit");
                var t=anchor.transform;
                t.SetParent(rig,false);
                t.localScale=Vector3.one/k;
                map=Read("FittedTargets", r=>new FittedTargets(r));
                fit=Read("FittedElastic", r=>new FittedSolve(r));
                surface=new FittedSurface(t);
                locks=Read("FittedLocks", r=>new FittedCoat(r,t));
                whiskers=Read("FittedFans", r=>new FittedWhiskers(r,t));
            }
            catch { Dispose(); throw; }
        }

        static Matrix4x4 Local(Transform part) =>
            Matrix4x4.TRS(part.localPosition,part.localRotation,part.localScale);

        internal void Update(float dt, string take, float age, float blend, Vector4 gaze)
        {
            // Reconstruct exactly as RuntimePoseCapture.Relative. Large campus
            // offsets must not enter the fit through world-space subtraction.
            var pivot=Matrix4x4.Scale(nodes[0].parent.localScale)*Local(nodes[0]);
            for(int j=0;j<BoneCount;++j)
            {
                var m=parent[j]<0 ? pivot : actor[parent[j]];
                if(!ReferenceEquals(lids[j+1],null))m*=Local(lids[j+1]);
                actor[j]=m*Local(nodes[j+1]);
            }
            surface.Articulation.Apply(actor);
            locks.Articulate(surface.Articulation);
            whiskers.Articulate(surface.Articulation);
            map.Build(actor,target,posture);
            fit.Solve(target,posture,Skin);
            balance.Apply(actor,Skin,posture,dt,take,age,blend);
            FittedRest.Apply(Skin,posture);
            // The old oblique lids compress the eye along the local Y column.
            // Decode that closure for the fitted four-key morph. The lid basis
            // carries scale even when the eye is open, so normalize by the head.
            float span=actor[2].GetColumn(1).magnitude;
            float amount=(actor[6].GetColumn(1).magnitude+actor[9].GetColumn(1).magnitude)*.5f;
            Blink=Mathf.InverseLerp(.065f,.99f,amount/Mathf.Max(.0001f,span));
            Gaze=gaze;
            surface.Apply(Skin,Blink,gaze);
            locks.Apply(surface.Rows);
            whiskers.Apply(Skin,surface.Rows);
        }

        internal void Coat(float value) => locks.Coat(value);
        internal bool WearingScarf { get; private set; }
        internal bool FullCoat => locks.Full;
        internal void Scarf(bool visible, Color swatch)
        {
            WearingScarf=visible;
            surface.Scarf(visible,swatch);
            locks.Scarf(visible);
        }

        public void Dispose()
        {
            whiskers?.Dispose();
            locks?.Dispose();
            surface?.Dispose();
            RuntimeAssets.Remove(anchor);
        }
    }
}
