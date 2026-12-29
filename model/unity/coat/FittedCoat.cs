using System;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;

namespace Hummer.Game
{
    // One static ribbon mesh. Only the shared body palette changes in motion.
    internal sealed class FittedCoat : IDisposable
    {
        static readonly int Skin = Shader.PropertyToID("_CoatRows");
        static readonly int[] Strip = { 0,1,2, 2,1,3, 2,3,4, 4,3,5 };
        const int Batch = 2048;
        readonly GameObject layer;
        readonly Mesh mesh;
        readonly Material material;
        internal void Articulate(FittedArticulation pose) => pose.Bind(material);
        readonly Texture2D fibres;
        internal bool Full { get; }
        internal void Scarf(bool visible) => material.SetFloat("_Outfit",visible?1f:0f);

        [StructLayout(LayoutKind.Sequential)]
        struct Vertex
        {
            internal Vector3 position;
            internal Color32 dye, joints, normalWidth, axisKnot;
            internal Vector4 weight;
            internal Vector3 moment1, moment2, moment3;
            internal Vector3 freeEnd;
        }

        internal FittedCoat(BinaryReader r, Transform parent)
        {
            if (r.ReadInt32() != 0x54414f43 || r.ReadInt32() != 1)
                throw new InvalidDataException("Expected the fitted COAT section");
            int count = r.ReadInt32();
            if (count <= 0 || count > 80000)
                throw new InvalidDataException("Fitted coat count");
            try
            {
                fibres = new Texture2D(64,128,TextureFormat.R8,true,true) {
                    name = "Guard fibres", wrapMode = TextureWrapMode.Clamp,
                    filterMode = FilterMode.Trilinear, anisoLevel = 2
                };
                var opacity = r.ReadBytes(64*128);
                if (opacity.Length != 64*128) throw new EndOfStreamException();
                fibres.SetPixelData(opacity,0);
                fibres.Apply(true,true);
                mesh = new Mesh { name = "Fitted guard hairs" };
                Full = !CampusGame.CompactRenderer;
                Load(r,count,Full?1:4);
                var shader = Resources.Load<Shader>("FittedCoat");
                if (!shader) throw new InvalidOperationException("Missing fitted coat shader");
                material = new Material(shader);
                material.SetTexture("_Fibres",fibres);
                material.SetFloat("_Coverage",Full?1f:1.42f);
                layer = new GameObject("Fitted coat",typeof(MeshFilter),typeof(MeshRenderer));
                layer.transform.SetParent(parent,false);
                layer.GetComponent<MeshFilter>().sharedMesh = mesh;
                var renderer = layer.GetComponent<MeshRenderer>();
                renderer.sharedMaterial = material;
                // The opaque undercoat casts the shadow. Repeating every
                // translucent fibre there would black out the surface.
                renderer.shadowCastingMode = ShadowCastingMode.Off;
                renderer.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
            }
            catch { Dispose(); throw; }
        }

        static Color32 Bytes(BinaryReader r) =>
            new Color32(r.ReadByte(),r.ReadByte(),r.ReadByte(),r.ReadByte());

        static Vector3 Offset(BinaryReader r) =>
            new Vector3(r.ReadInt16(),r.ReadInt16(),r.ReadInt16());

        static byte Encode(float v) => (byte)Mathf.Clamp(Mathf.RoundToInt(127.5f*(v+1)),0,255);

        static void Lock(BinaryReader r, Vertex[] dst, int start)
        {
            var v = new Vertex();
            var root = new Vector3(r.ReadSingle(),r.ReadSingle(),r.ReadSingle());
            var first = Offset(r) / 16384f;
            var last = Offset(r) / 16384f;
            var tip = Offset(r) / 16384f;
            v.normalWidth = Bytes(r);
            v.dye = Bytes(r);
            v.joints = Bytes(r);
            if (v.joints.r >= 87 || v.joints.g >= 87 || v.joints.b >= 87 || v.joints.a >= 87)
                throw new InvalidDataException("Coat joint outside the skin palette");
            float b = r.ReadSingle(), c = r.ReadSingle(), d = r.ReadSingle();
            if (!(b >= 0 && c >= 0 && d >= 0 && b+c+d <= 1))
                throw new InvalidDataException("Invalid coat weights");
            v.weight = new Vector4(1-(b+c+d),b,c,d);
            v.moment1 = Offset(r) / 262144f;
            v.moment2 = Offset(r) / 262144f;
            v.moment3 = Offset(r) / 262144f;

            // One common axis avoids twisting across the bend when seen
            // almost end-on. The centreline retains its two interior knots.
            var n = v.normalWidth;
            var normal = new Vector3(n.r-127.5f,n.g-127.5f,n.b-127.5f).normalized;
            var axis = tip.normalized;
            v.axisKnot = new Color32(Encode(axis.x),Encode(axis.y),Encode(axis.z),0);
            v.position = root-.0018f*normal;
            dst[start] = v;
            v.position = root+first;
            v.freeEnd = first;
            v.axisKnot.a = 1; dst[start+1] = v;
            v.axisKnot.a = 2; dst[start+2] = v;
            v.position = root+last;
            v.freeEnd = last;
            v.axisKnot.a = 3; dst[start+3] = v;
            v.axisKnot.a = 4; dst[start+4] = v;
            v.position = root+tip;
            v.freeEnd = tip;
            v.axisKnot.a = 5; dst[start+5] = v;
        }

        void Load(BinaryReader r, int original, int step)
        {
            // Locks are ordered by length. Retain every fourth strand across
            // the whole distribution on compact devices, including the plume.
            const int recordSize=72;
            int count=(original+step-1)/step;
            const VertexAttributeFormat bytes = VertexAttributeFormat.UNorm8;
            mesh.SetVertexBufferParams(6*count,
                new VertexAttributeDescriptor(VertexAttribute.Position),
                new VertexAttributeDescriptor(VertexAttribute.Color,bytes,4),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord0,bytes,4),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord1,bytes,4),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord2,bytes,4),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord3,VertexAttributeFormat.Float32,4),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord4),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord5),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord6),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord7));
            if (mesh.GetVertexBufferStride(0) != 92) throw new InvalidDataException("Coat vertex layout");
            mesh.SetIndexBufferParams(12*count,IndexFormat.UInt32);
            // Bound temporary WebGL heap use during expansion.
            var verts = new Vertex[6*Batch];
            var indices = new int[12*Batch];
            for (int start=0; start<count; start+=Batch)
            {
                int n = Math.Min(Batch,count-start);
                for (int i=0; i<n; i++)
                {
                    Lock(r,verts,6*i);
                    if(step>1)
                        r.BaseStream.Seek(recordSize*Math.Min(step-1,original-1-(start+i)*step),SeekOrigin.Current);
                    for (int k=0; k<12; k++) indices[12*i+k] = 6*(start+i)+Strip[k];
                }
                mesh.SetVertexBufferData(verts,0,6*start,6*n);
                mesh.SetIndexBufferData(indices,0,12*start,12*n);
            }
            mesh.subMeshCount = 1;
            var bounds = new Bounds(new Vector3(0,.3f,0),new Vector3(3,2,3));
            mesh.SetSubMesh(0,new SubMeshDescriptor(0,12*count) {
                bounds=bounds, vertexCount=6*count
            },MeshUpdateFlags.DontRecalculateBounds);
            mesh.bounds = bounds;
            mesh.UploadMeshData(true);
        }

        internal void Apply(Vector4[] rows)
        {
            if (rows.Length != 261) throw new ArgumentException("Expected 87 affine transforms");
            material.SetVectorArray(Skin,rows);
        }

        internal void Coat(float amount) => material.SetFloat("_Pressed",1f-Mathf.Clamp01(amount));

        public void Dispose()
        {
            RuntimeAssets.Remove(layer);
            RuntimeAssets.Remove(material);
            RuntimeAssets.Remove(mesh);
            RuntimeAssets.Remove(fibres);
        }
    }
}
