using System;
using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    // HCS1 is authored by Unity/Export/students.mjs. A cast owns transforms
    // only. The immutable meshes and materials live until the last cast exits.
    internal sealed class StudentModels
    {
        internal sealed class Outfit
        {
            internal readonly float Hip, Stride, Scale;
            internal readonly string[] Names = new string[17];
            internal readonly int[] Parents = new int[17];
            internal readonly Vector3[] Bind = new Vector3[17];
            internal readonly Mesh Near, Far;

            internal Outfit(BinaryReader data, int id)
            {
                Hip = data.ReadSingle();
                Stride = data.ReadSingle();
                Scale = data.ReadSingle();
                var offsets = new Vector3[17];
                var poses = new Matrix4x4[17];
                for (int i = 0; i < 17; i++)
                {
                    Names[i] = data.ReadString();
                    int parent = Parents[i] = data.ReadSByte();
                    Vector3 p = ReadPoint(data);
                    Bind[i] = ClassRound.Mirror(p);
                    offsets[i] = parent < 0 ? p : p + offsets[parent];
                    poses[i] = Matrix4x4.Translate(-offsets[i]);
                }
                Near = ReadMesh(data, poses, "Student " + id + " near");
                try { Far = ReadMesh(data, poses, "Student " + id + " far"); }
                catch { RuntimeAssets.Remove(Near); throw; }
            }

            static Vector3 ReadPoint(BinaryReader data) =>
                new Vector3(data.ReadSingle(), data.ReadSingle(), data.ReadSingle());

            static Mesh ReadMesh(BinaryReader data, Matrix4x4[] poses, string name)
            {
                int n = data.ReadInt32(), count = data.ReadInt32();
                if (n < 1 || n >= 65536 || count < 3 || count > 196608 || count % 3 != 0)
                    throw new InvalidDataException(name);
                var vertices = new Vector3[n];
                var normals = new Vector3[n];
                var colors = new Color[n];
                var weights = new BoneWeight[n];
                var indices = new int[count];
                for (int i = 0; i < n; i++)
                {
                    vertices[i] = ReadPoint(data);
                    normals[i] = ReadPoint(data);
                    colors[i] = new Color(data.ReadSingle(), data.ReadSingle(), data.ReadSingle());
                    weights[i] = new BoneWeight { boneIndex0 = data.ReadByte(), weight0 = 1 };
                }
                for (int i = 0; i < count; i++) indices[i] = data.ReadUInt16();
                var mesh = new Mesh();
                try
                {
                    mesh.name = name;
                    mesh.vertices = vertices;
                    mesh.normals = normals;
                    mesh.colors = colors;
                    mesh.triangles = indices;
                    mesh.bindposes = poses;
                    mesh.boneWeights = weights;
                    return mesh;
                }
                catch { RuntimeAssets.Remove(mesh); throw; }
            }
        }

        static StudentModels shared;
        #if UNITY_EDITOR || HUMMER_REVIEW
        internal static StudentModels Current => shared;
        #endif
        int users;
        internal const int OutfitCount = 10;
        internal readonly Outfit[] Outfits = new Outfit[OutfitCount];
        internal readonly Material Fabric, Ground;

        StudentModels()
        {
            var file = Resources.Load<TextAsset>("HummerStudents");
            if (!file) throw new InvalidOperationException("Run Unity/Export/students.mjs before loading students.");
            try
            {
                using var data = new BinaryReader(new MemoryStream(file.bytes, false));
                if (data.ReadUInt32() != 0x31534348) throw new InvalidDataException("Expected HCS1 students");
                for (int i = 0; i < Outfits.Length; i++) Outfits[i] = new Outfit(data, i);
                if (data.BaseStream.Position != data.BaseStream.Length) throw new InvalidDataException("Trailing HCS1 data");
                Fabric = new Material(Resources.Load<Shader>("ClassFabric"));
                Ground = new Material(Resources.Load<Shader>("ClassGround"));
            }
            catch { Clear(); throw; }
            finally { Resources.UnloadAsset(file); }
        }

        internal static StudentModels Acquire()
        {
            if (shared == null) shared = new StudentModels();
            shared.users++;
            return shared;
        }

        internal void Release()
        {
            if (--users > 0) return;
            shared = null;
            Clear();
        }

        void Clear()
        {
            foreach (Outfit outfit in Outfits)
            {
                if (outfit == null) continue;
                RuntimeAssets.Remove(outfit.Near);
                RuntimeAssets.Remove(outfit.Far);
            }
            RuntimeAssets.Remove(Fabric);
            RuntimeAssets.Remove(Ground);
        }
    }
}
