using System;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;

namespace Hummer.Game
{
    internal sealed class FittedWhiskers : IDisposable
    {
        static readonly int Row0 = Shader.PropertyToID("_Head0");
        static readonly int Row1 = Shader.PropertyToID("_Head1");
        static readonly int Row2 = Shader.PropertyToID("_Head2");
        readonly WhiskerMotion motion;
        readonly GameObject root;
        readonly Mesh mesh;
        readonly Material material;
        internal void Articulate(FittedArticulation pose) => pose.Bind(material);

        internal FittedWhiskers(BinaryReader r, Transform parent)
        {
            motion = new WhiskerMotion(r);
            var shader = Resources.Load<Shader>("FittedWhiskers");
            if (!shader) throw new FileNotFoundException("FittedWhiskers shader");
            try
            {
                material = new Material(shader) { name = "Hummer ivory whiskers" };
                mesh = new Mesh { name = "Hummer whiskers, brows and ear tips" };
                mesh.MarkDynamic();
                mesh.vertices = motion.Points;
                mesh.normals = motion.Normals;
                mesh.colors = motion.Colors;
                // The actor reflection is in the vertex shader. Reverse the
                // render copy only, preserving the source clearance topology.
                var indices = (int[])motion.Triangles.Clone();
                for(int i=0;i<indices.Length;i+=3)
                    (indices[i+1],indices[i+2])=(indices[i+2],indices[i+1]);
                mesh.SetTriangles(indices, 0, false);
                // Same actor-space culling volume as the fitted body. The
                // shader receives rest-space geometry at a different scale.
                mesh.bounds = new Bounds(new Vector3(0, .35f, 0), new Vector3(2.2f, 2.2f, 2.5f));
                root = new GameObject("Hummer • fitted whiskers");
                root.transform.SetParent(parent, false);
                root.AddComponent<MeshFilter>().sharedMesh = mesh;
                var renderer = root.AddComponent<MeshRenderer>();
                renderer.sharedMaterial = material;
                renderer.shadowCastingMode = ShadowCastingMode.Off;
                renderer.receiveShadows = true;
            }
            catch { Dispose(); throw; }
        }

        internal void Apply(Matrix4x4[] skin, Vector4[] rows)
        {
            int k = 3*motion.Head;
            material.SetVector(Row0, rows[k]);
            material.SetVector(Row1, rows[k+1]);
            material.SetVector(Row2, rows[k+2]);
            if (!motion.Pose(skin)) return;
            mesh.SetVertices(motion.Points, 0, motion.Points.Length, MeshUpdateFlags.DontRecalculateBounds);
            mesh.SetNormals(motion.Normals, 0, motion.Normals.Length, MeshUpdateFlags.DontRecalculateBounds);
        }

        public void Dispose()
        {
            RuntimeAssets.Remove(root);
            RuntimeAssets.Remove(mesh);
            RuntimeAssets.Remove(material);
        }
    }
}
