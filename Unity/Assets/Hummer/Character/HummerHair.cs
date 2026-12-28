using System;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;

namespace Hummer.Game
{
    // The browser grows these from the Blender locks. Unity expands the
    // same sparse offsets on demand, sharing skin weights with each root.
    // A second shadow map of every fine strand would darken the undercoat.
    internal static class HummerHair
    {
        static readonly int[] Triangles={0,2,1, 1,2,3, 2,4,3};

        static Vector3 Offset(BinaryReader r) =>
            new Vector3(r.ReadInt16(),r.ReadInt16(),r.ReadInt16())/80000f;

        internal static Mesh Read(Mesh coat)
        {
            var file=Resources.Load<TextAsset>("HummerHairs");
            if(!file)throw new InvalidOperationException("Re-export HummerHairs.bytes with the matching coat");
            Mesh mesh=null;
            try
            {
                using(var r=new BinaryReader(new MemoryStream(file.bytes,false)))
                {
                    if(r.ReadInt32()!=0x52494148 || r.ReadInt32()!=1 || r.ReadInt32()!=coat.vertexCount)
                        throw new InvalidDataException("Guard hairs don't match this coat");
                    int count=r.ReadInt32();
                    if(count<=0 || count>100000 || r.BaseStream.Length!=16L+94L*count)
                        throw new InvalidDataException("Guard hair count");
                    var root=coat.vertices;
                    var skin=coat.boneWeights;
                    int size=count*5;
                    var p=new Vector3[size]; var n=new Vector3[size]; var d=new Vector3[size];
                    var c=new Color32[size]; var weights=new BoneWeight[size];
                    var growth=new Vector4[size]; var mark=new Vector4[size];
                    var triangles=new int[count*9];
                    for(int strand=0;strand<count;strand++)
                    {
                        int j=r.ReadInt32();
                        if(j<0 || j>=root.Length)throw new InvalidDataException("Unbound hair");
                        for(int edge=0;edge<5;edge++)
                        {
                            int v=5*strand+edge;
                            var point=p[v]=root[j]+Offset(r);
                            d[v]=Offset(r);
                            n[v]=new Vector3(r.ReadSByte(),r.ReadSByte(),r.ReadSByte()).normalized;
                            c[v]=new Color32(r.ReadByte(),r.ReadByte(),r.ReadByte(),255);
                            weights[v]=skin[j];
                            float u=edge==4?1f:edge<2?0f:.47f;
                            float width=edge==4?0f:edge<2?1f:.595f;
                            float side=(edge%2==1?1f:-1f);
                            growth[v]=new Vector4(-point.x,point.y,point.z,1f+.32f*u);
                            mark[v]=new Vector4(.5f+.5f*width*side,u,0f,0f);
                        }
                        for(int k=0;k<9;k++)triangles[strand*9+k]=5*strand+Triangles[k];
                    }
                    mesh=new Mesh();
                    mesh.name="Hummer guard hairs";
                    mesh.indexFormat=IndexFormat.UInt32;
                    mesh.vertices=p;
                    mesh.normals=n;
                    mesh.colors32=c;
                    mesh.bindposes=coat.bindposes;
                    mesh.boneWeights=weights;
                    mesh.SetUVs(0,growth);
                    mesh.SetUVs(1,mark);
                    mesh.SetIndices(triangles,MeshTopology.Triangles,0,false);
                    mesh.AddBlendShapeFrame("Pressed",100f,d,null,null);
                    mesh.bounds=coat.bounds;
                    return mesh;
                }
            }
            catch { RuntimeAssets.Remove(mesh); throw; }
            finally{Resources.UnloadAsset(file);}
        }
    }
}
