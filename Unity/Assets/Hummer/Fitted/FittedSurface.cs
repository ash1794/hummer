using System;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;
using F = UnityEngine.Rendering.VertexAttributeFormat;
using V = UnityEngine.Rendering.VertexAttribute;

namespace Hummer.Game
{
    // The same 87 matrix rows drive the base, the fine coat and the shadow.
    // Affine weights retain the non-rigid part of each sculpt-space transform.
    internal sealed class FittedSurface : IDisposable
    {
        const int Handles = 87;
        readonly GameObject root;
        readonly Mesh mesh;
        readonly Material surface;
        internal readonly FittedArticulation Articulation;
        readonly Matrix4x4 conversion;
        readonly float a, b;
        internal readonly Vector4[] Rows = new Vector4[3 * Handles];
        static readonly int Rig = Shader.PropertyToID("_FittedRig");
        static readonly int Blink = Shader.PropertyToID("_FittedBlink");
        static readonly int Gaze = Shader.PropertyToID("_FittedGaze");
        internal static Matrix4x4 ReadMatrix(BinaryReader r)
        {
            var matrix = new Matrix4x4();
            for (int i = 0; i < 4; ++i)
                matrix.SetRow(i,new Vector4(r.ReadSingle(),r.ReadSingle(),r.ReadSingle(),r.ReadSingle()));
            return matrix;
        }

        static T Load<T>(string name) where T : UnityEngine.Object =>
            Resources.Load<T>(name) ?? throw new FileNotFoundException(name);

        internal FittedSurface(Transform actor)
        {
            var asset = Load<TextAsset>("FittedSurface");
            try
            {
                var bytes = asset.bytes;
                using var input = new MemoryStream(bytes,false);
                using var r = new BinaryReader(input);
                if (r.ReadUInt32()!=0x31534648) throw new InvalidDataException("Fitted surface signature");
                int count=r.ReadInt32(), indices=r.ReadInt32(), stride=r.ReadInt32();
                conversion=ReadMatrix(r);
                float first=r.ReadSingle();
                a=r.ReadSingle(); b=r.ReadSingle();
                float last=r.ReadSingle();
                if (stride!=148 || count<=0 || count>65535 || indices<=0 || indices%3!=0 ||
                    input.Position + (long)stride*count + (long)indices*2 != input.Length ||
                    !(first==0 && a>0 && b>a && last==1f && b<last && conversion.determinant<0))
                    throw new InvalidDataException("Fitted mesh layout or control times");
                mesh=new Mesh {name="Hummer fitted skin"};
                mesh.SetVertexBufferParams(count,
                    new VertexAttributeDescriptor(V.Position,F.Float32,3),
                    new VertexAttributeDescriptor(V.Normal,F.Float32,3),
                    new VertexAttributeDescriptor(V.Tangent,F.Float32,4),
                    new VertexAttributeDescriptor(V.Color,F.UNorm8,4),
                    new VertexAttributeDescriptor(V.TexCoord0,F.Float32,2),
                    new VertexAttributeDescriptor(V.TexCoord1,F.Float32,4),
                    new VertexAttributeDescriptor(V.TexCoord2,F.Float32,4),
                    new VertexAttributeDescriptor(V.TexCoord3,F.Float32,4),
                    new VertexAttributeDescriptor(V.TexCoord4,F.Float32,3),
                    new VertexAttributeDescriptor(V.TexCoord5,F.Float32,3),
                    new VertexAttributeDescriptor(V.TexCoord6,F.Float32,3),
                    new VertexAttributeDescriptor(V.TexCoord7,F.Float32,3));
                if(mesh.GetVertexBufferStride(0)!=stride)throw new InvalidDataException("Vertex stride");
                mesh.SetVertexBufferData(bytes,(int)input.Position,0,count*stride);
                input.Position+=count*stride;
                var triangles=new ushort[indices];
                Buffer.BlockCopy(bytes,(int)input.Position,triangles,0,2*indices);
                mesh.SetTriangles(triangles,0,false);
                // The vertex buffer is in sculpt units. Culling happens in metres.
                mesh.bounds=new Bounds(new Vector3(0,.35f,0),new Vector3(2.2f,2.2f,2.5f));
                mesh.UploadMeshData(true);
                surface=new Material(Load<Shader>("FittedSkin")) {name="Hummer fitted surface"};
                Articulation = new FittedArticulation(surface);
                surface.SetTexture("_Base",Load<Texture2D>("FittedAlbedo"));
                surface.SetTexture("_Detail",Load<Texture2D>("FittedNormal"));
                root=new GameObject("Hummer • fitted skin");
                root.transform.SetParent(actor,false);
                root.AddComponent<MeshFilter>().sharedMesh=mesh;
                var renderer=root.AddComponent<MeshRenderer>();
                renderer.sharedMaterial=surface;
                renderer.shadowCastingMode=ShadowCastingMode.On;
                renderer.receiveShadows=true;
            }
            catch { Dispose(); throw; }
            finally { Resources.UnloadAsset(asset); }
        }

        internal void Apply(Matrix4x4[] skin, float closure, Vector4 gaze)
        {
            if(skin.Length!=Handles)throw new ArgumentException("Handle count");
            for(int i=0; i<Handles; ++i)
            {
                var m=conversion*skin[i];
                Rows[3*i]=m.GetRow(0);
                Rows[3*i+1]=m.GetRow(1);
                Rows[3*i+2]=m.GetRow(2);
            }
            float t=Mathf.Clamp01(closure);
            float s=Mathf.InverseLerp(a,b,t), h=Mathf.InverseLerp(b,1f,t);
            var blink = new Vector4(Mathf.Min(t/a,1)-s,s-h,h,t);
            surface.SetVectorArray(Rig, Rows);
            surface.SetVector(Blink, blink);
            surface.SetVector(Gaze,gaze);
        }

        internal void Scarf(bool visible, Color swatch)
        {
            var tint=swatch.linear;
            tint.a=visible?1f:0f;
            surface.SetVector("_Kerchief",tint);
        }

        public void Dispose()
        {
            RuntimeAssets.Remove(root);
            RuntimeAssets.Remove(mesh);
            RuntimeAssets.Remove(surface);
        }
    }
}
