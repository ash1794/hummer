// Generated geometry stays in TextAssets. Unity materials and objects are
// owned by their room, so leaving a building can release all its resources.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

namespace Hummer.Game
{
    public static class CampusWorld
    {
        public static GameObject Load(Transform parent) => Open(parent, "Campus");

        public static GameObject LoadRoom(Transform parent, string slug)
        {
            if (string.IsNullOrEmpty(slug) || slug.IndexOfAny(new[] { '/', '\\', '.' }) >= 0)
                throw new ArgumentException("Invalid room id", nameof(slug));
            return Open(parent, "Room-" + slug);
        }

        static GameObject Open(Transform parent, string key)
        {
            var source = Resources.Load<TextAsset>(key);
            if (!source) throw new FileNotFoundException("Run Unity/Export/campus.mjs to generate " + key + ".bytes");
            var shader = Resources.Load<Shader>("HummerCampus");
            if (!shader) throw new InvalidOperationException("Missing HummerCampus URP shader");
            var root = new GameObject(key);
            root.transform.SetParent(parent, false);
            try
            {
                var render = root.AddComponent<CampusBatches>();
                using var input = new Input(source.GetData<byte>());
                if (input.Int() != 0x33435548) throw new InvalidDataException("Unexpected Hummer campus version");
                var textures = new Texture2D[input.Count(512)];
                for (int i = 0; i < textures.Length; i++) textures[i] = ReadMap(input, render);
                var materials = new Material[input.Count(512)];
                for (int i = 0; i < materials.Length; i++) materials[i] = ReadSurface(input, render, shader, textures);
                int pieces = input.Count(4096);
                for (int i = 0; i < pieces; i++) ReadMesh(input, render, materials);
                int patches = input.Count(65536);
                for (int i = 0; i < patches; i++)
                {
                    int x = input.Int(), z = input.Int(), heights = input.Count(196);
                    var mask = input.Array<byte>(196);
                    float[] y = heights > 0 ? new float[196] : null;
                    for (int n = 0; n < heights; n++) y[(int)input.Float()] = input.Float();
                    render.lawn.Add(x, z, mask, y);
                }
                if (input.Int() != 0x21444e45 || !input.Finished) throw new InvalidDataException("Incomplete " + key);
                return root;
            }
            catch
            {
                Object.Destroy(root);
                throw;
            }
            finally { Resources.UnloadAsset(source); }
        }

        // TextAsset.GetData borrows Unity's packed storage. The asset stays
        // alive until the inflater is disposed, including on a corrupt record.
        sealed class Packed : Stream
        {
            readonly NativeArray<byte> bytes;
            int at;
            public Packed(NativeArray<byte> src) => bytes=src;
            public override int Read(byte[] buffer,int offset,int count)
            {
                int n=Math.Min(count,bytes.Length-at);
                if(n>0)NativeArray<byte>.Copy(bytes,at,buffer,offset,n);
                at+=n;
                return n;
            }
            public override bool CanRead => true;
            public override bool CanSeek => false;
            public override bool CanWrite => false;
            public override long Length => bytes.Length;
            public override long Position { get=>at; set=>throw new NotSupportedException(); }
            public override void Flush() {}
            public override long Seek(long offset,SeekOrigin origin)=>throw new NotSupportedException();
            public override void SetLength(long value)=>throw new NotSupportedException();
            public override void Write(byte[] buffer,int offset,int count)=>throw new NotSupportedException();
        }

        // Bounded staging for large mesh channels and skipped texture encodings.
        sealed class Input : IDisposable
        {
            readonly byte[] scratch=new byte[65536];
            readonly BinaryReader reader;
            int remaining;
            public bool Finished => remaining==0 && reader.BaseStream.ReadByte()==-1;
            public Input(NativeArray<byte> source)
            {
                int i=source.Length-4;
                if(!BitConverter.IsLittleEndian||i<14)throw new InvalidDataException("Unsupported campus archive");
                remaining=source[i]|(source[i+1]<<8)|(source[i+2]<<16)|(source[i+3]<<24);
                if(remaining<=0||remaining>256*1024*1024)throw new InvalidDataException("Invalid campus archive size");
                var gz=new GZipStream(new Packed(source),CompressionMode.Decompress);
                reader=new BinaryReader(new BufferedStream(gz,65536));
            }
            public void Dispose()=>reader.Dispose();
            void Reserve(int bytes)
            {
                if(bytes<0||bytes>remaining)throw new EndOfStreamException("Truncated campus record");
                remaining-=bytes;
            }
            public int Int() { Reserve(4); return reader.ReadInt32(); }
            public float Float() { Reserve(4); return reader.ReadSingle(); }
            public int Count(int limit)
            {
                int n=Int();
                if(n<0||n>limit)throw new InvalidDataException("Invalid record length");
                return n;
            }
            public Vector4 Vector()=>new Vector4(Float(),Float(),Float(),Float());
            void Fill(byte[] block,int count)
            {
                for(int done=0;done<count;)
                {
                    int n=reader.Read(block,done,count-done);
                    if(n<=0)throw new EndOfStreamException();
                    done+=n;
                }
            }
            public void Skip(int count)
            {
                Reserve(count);
                while(count>0)
                {
                    int n=Math.Min(count,scratch.Length);
                    Fill(scratch,n);
                    count-=n;
                }
            }
            public T[] Array<T>(int count) where T : unmanaged
            {
                int length=checked(count*Marshal.SizeOf<T>());
                Reserve(length);
                var values=new T[count];
                if(values is byte[] bytes)Fill(bytes,length);
                else
                {
                    var dst=MemoryMarshal.AsBytes(values.AsSpan());
                    for(int pos=0;pos<length;)
                    {
                        int n=Math.Min(length-pos,scratch.Length);
                        Fill(scratch,n);
                        scratch.AsSpan(0,n).CopyTo(dst.Slice(pos,n));
                        pos+=n;
                    }
                }
                return values;
            }
            public string Text()=>Encoding.UTF8.GetString(Array<byte>(Count(4096)));
        }

        static Texture2D ReadMap(Input r,CampusBatches owner)
        {
            int flags=r.Int(),width=r.Count(8192),height=r.Count(8192);
            int max=SystemInfo.maxTextureSize;
            int length=r.Count(128*1024*1024);
            bool dual=(flags&64)!=0,small=dual&&(CampusGame.CompactRenderer||Math.Max(width,height)>max);
            byte[] raw=null;
            if(small)r.Skip(length);
            else raw=r.Array<byte>(length);
            if(dual)
            {
                int w=r.Count(2048),h=r.Count(2048),bytes=r.Count(128*1024*1024);
                if(small)
                {
                    width=w;height=h;
                    raw=r.Array<byte>(bytes);
                }
                else r.Skip(bytes);
            }
            if(width==0||height==0||width>max||height>max)
                throw new InvalidDataException("Campus texture exceeds the selected device limit.");
            bool rgba=(flags&32)!=0,mip=(flags&16)!=0;
            #if HUMMER_REVIEW
            if(dual)Debug.Log($"HUMMER_MAP small={small} size={width}x{height} cap={max}");
            #endif
            var map = owner.Keep(new Texture2D(rgba ? width : 2, rgba ? height : 2,
                TextureFormat.RGBA32, mip, (flags & 4) == 0));
            if (rgba)
            {
                // The archive carries mip zero only. Apply generates the remaining
                // levels. LoadRawTextureData would require the entire chain.
                if (raw.Length != checked(width*height*4)) throw new System.IO.InvalidDataException("Campus base texture length");
                map.SetPixelData(raw,0);
                map.Apply(mip, true);
            }
            else if (!ImageConversion.LoadImage(map, raw, true) || map.width != width || map.height != height)
                throw new InvalidDataException("Unable to decode a campus canvas");
            map.wrapModeU = (flags & 1) != 0 ? TextureWrapMode.Repeat : TextureWrapMode.Clamp;
            map.wrapModeV = (flags & 2) != 0 ? TextureWrapMode.Repeat : TextureWrapMode.Clamp;
            map.filterMode = (flags & 8) != 0 ? FilterMode.Point : mip ? FilterMode.Trilinear : FilterMode.Bilinear;
            map.anisoLevel = (flags & 8) != 0 ? 0 : Mathf.Clamp(flags >> 8, 1, 8);
            return map;
        }

        static Material ReadSurface(Input r, CampusBatches owner, Shader shader, Texture2D[] maps)
        {
            int kind = r.Int(), flags = r.Int();
            var m = owner.Keep(new Material(shader) { name = "Campus surface " + kind, enableInstancing = true });
            m.SetVector("_BaseTint", r.Vector());
            m.SetVector("_Glow", new Vector4(r.Float(), r.Float(), r.Float(), 0));
            float clip = r.Float(), roughness = r.Float(), range = r.Float();
            bool transparent = (flags & 2) != 0, multiply = (flags & 16) != 0, additive = (flags & 32) != 0;
            m.SetVector("_Style", new Vector4(kind, flags & 1, roughness, range));
            if (kind == 3 || kind == 4) m.EnableKeyword("HUMMER_VEGETATION");
            m.SetFloat("_Clip", clip);
            m.SetFloat("_Multiply", multiply ? 1 : 0);
            m.SetFloat("_Cull", (flags & 8) != 0 ? 0 : (flags & 4) != 0 ? 1 : 2);
            m.SetFloat("_ZWrite", (flags & 64) != 0 ? 1 : 0);
            m.SetFloat("_Src", (int)(multiply ? BlendMode.DstColor : transparent ? BlendMode.SrcAlpha : BlendMode.One));
            m.SetFloat("_Dst", (int)(additive ? BlendMode.One : transparent && !multiply ? BlendMode.OneMinusSrcAlpha : BlendMode.Zero));
            if (transparent)
            {
                m.renderQueue = (int)RenderQueue.Transparent;
                m.SetOverrideTag("RenderType", "Transparent");
                m.SetShaderPassEnabled("DepthOnly", false);
            }
            else if (clip > 0)
            {
                m.renderQueue = (int)RenderQueue.AlphaTest;
                m.SetOverrideTag("RenderType", "TransparentCutout");
            }
            int slots = r.Count(16);
            for (int i = 0; i < slots; i++) m.SetTexture(r.Text(), maps[r.Int()]);
            if (kind == 2)
            {
                int count = r.Count(64);
                var axes = new Vector4[64];
                var sizes = new Vector4[64];
                for (int i = 0; i < count; i++) { axes[i] = r.Vector(); sizes[i] = r.Vector(); }
                m.SetVectorArray("_StreetAxes", axes);
                m.SetVectorArray("_StreetSize", sizes);
            }
            if (kind == 5) { m.SetVector("_PoolEast", r.Vector()); m.SetVector("_PoolWest", r.Vector()); }
            return m;
        }

        // The file retains Three's triplets. Its positions and authored
        // normals already have X reflected. That reflection reverses the
        // winding, so flip each triangle once for both colour and shadow.
        static T[] UnityFaces<T>(T[] indices)
        {
            for (int i = 0; i < indices.Length; i += 3)
            {
                T b = indices[i + 1];
                indices[i + 1] = indices[i + 2];
                indices[i + 2] = b;
            }
            return indices;
        }

        static void ReadMesh(Input r, CampusBatches owner, Material[] materials)
        {
            var mesh = owner.Keep(new Mesh { name = r.Text() });
            var mat = materials[r.Int()];
            int flags = r.Int(), grass = r.Int(), n = r.Count(2_000_000), indices = r.Count(12_000_000);
            bool wide = (flags & 32) != 0;
            mesh.indexFormat = wide ? IndexFormat.UInt32 : IndexFormat.UInt16;
            mesh.SetVertices(r.Array<Vector3>(n));
            mesh.SetNormals(r.Array<Vector3>(n));
            if ((flags & 4) != 0) mesh.SetColors(r.Array<Color>(n));
            else
            {
                var colors = new Color[n];
                Array.Fill(colors, Color.white);
                mesh.SetColors(colors);
            }
            if ((flags & 8) != 0) mesh.SetUVs(0, r.Array<Vector2>(n));
            if ((flags & 16) != 0) mesh.SetUVs(1, r.Array<Vector4>(n));
            if (wide) mesh.SetIndices(UnityFaces(r.Array<int>(indices)), MeshTopology.Triangles, 0);
            else mesh.SetIndices(UnityFaces(r.Array<ushort>(indices)), MeshTopology.Triangles, 0);
            mesh.UploadMeshData(true);
            int count = r.Count(500_000);
            var sites = new CampusBatches.Site[count];
            for (int i = 0; i < count; i++)
            {
                Matrix4x4 frame = Matrix4x4.identity;
                frame.SetRow(0, r.Vector()); frame.SetRow(1, r.Vector()); frame.SetRow(2, r.Vector());
                sites[i] = new CampusBatches.Site(frame, r.Vector(), r.Float(), r.Float());
            }
            var cast = (flags & 1) != 0 ? ShadowCastingMode.On : ShadowCastingMode.Off;
            bool receive = (flags & 2) != 0;
            // Give each building, sign and landmark native renderers and bounds.
            // Repeated furniture, street fixtures and vegetation use GPU batches.
            if (count == 1 && sites[0].farSq == 0 && sites[0].tint == new Vector4(1, 1, 1, 0))
            {
                var go = new GameObject(mesh.name);
                go.transform.SetParent(owner.transform, false);
                var frame = sites[0].frame;
                go.transform.localPosition = frame.GetColumn(3);
                go.transform.localRotation = frame.rotation;
                go.transform.localScale = frame.lossyScale;
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                var renderer = go.AddComponent<MeshRenderer>();
                renderer.sharedMaterial = mat;
                renderer.shadowCastingMode = cast;
                renderer.receiveShadows = receive;
                renderer.motionVectorGenerationMode = MotionVectorGenerationMode.Camera;
            }
            else owner.Register(mesh, mat, sites, cast, receive, grass);
        }
    }
}
