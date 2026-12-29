using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using static UnityEngine.Mathf;

namespace Hummer.Game
{
    // One draw for the curled blade, its contact shadow and wind cues. No
    // collider, motion prediction or scoring in this view.
    internal sealed class LeafView : IDisposable
    {
        readonly Mesh mesh;
        readonly Material material;
        readonly MeshRenderer view;
        readonly List<Vector3> vertices=new List<Vector3>(64);
        readonly List<Vector3> uv=new List<Vector3>(64);
        readonly List<Color> colors=new List<Color>(64);
        readonly List<int> triangles=new List<int>(196);

        internal LeafView(Transform parent)
        {
            var go=new GameObject("Peepal leaf");
            go.transform.SetParent(parent,false);
            mesh=new Mesh { name=go.name };
            mesh.MarkDynamic();
            material=new Material(Resources.Load<Shader>("CampusLeaf")) { name=go.name };
            go.AddComponent<MeshFilter>().sharedMesh=mesh;
            view=go.AddComponent<MeshRenderer>();
            view.sharedMaterial=material;
            view.shadowCastingMode=ShadowCastingMode.Off;
            view.receiveShadows=false;
            view.lightProbeUsage=LightProbeUsage.Off;
            view.reflectionProbeUsage=ReflectionProbeUsage.Off;
            Hide();
        }

        public void Dispose()
        {
            UnityEngine.Object.Destroy(mesh);
            UnityEngine.Object.Destroy(material);
            if(view!=null)UnityEngine.Object.Destroy(view.gameObject);
        }
        internal void Hide() => view.enabled=false;

        void Point(Vector3 p,Color tint,float x,float y,float mode=2)
        {
            vertices.Add(p);
            colors.Add(tint);
            uv.Add(new Vector3(x,y,mode));
        }
        void Quad(int a,int b,int c,int d)
        {
            triangles.Add(a);triangles.Add(b);triangles.Add(c);
            triangles.Add(c);triangles.Add(b);triangles.Add(d);
        }
        void Circle(Vector2 at,float y,float size,Color tint,bool ring=true)
        {
            int n=vertices.Count;
            for(int i=0;i<4;i++)
            {
                float x=(i&1)==0?-1:1,z=i<2?-1:1;
                Point(new Vector3(at.x+x*size,y,at.y+z*size),tint,x,z,ring?1:0);
            }
            Quad(n,n+1,n+2,n+3);
        }

        internal void Draw(LeafChase leaf,float ground,float clock,bool windVisible,bool linedUp)
        {
            colors.Clear();vertices.Clear();uv.Clear();triangles.Clear();
            var at=leaf.At;
            float wave=Sin(clock*5);
            Circle(at,ground+.039f,.43f+leaf.Height*.2f,
                new Color(.037f,.012f,.004f,.71f-.36f*leaf.Height),false);
            if(windVisible)
                Circle(leaf.Next,ground+.1f,.76f-.19f*leaf.Progress,new Color(1.35f,.68f,.09f,.8f));
            if(linedUp||leaf.Pinned)
                Circle(at,ground+.087f,leaf.Pinned?.75f:.52f+.03f*wave,
                    leaf.Pinned?new Color(1.4f,1.18f,.66f,.91f):new Color(1.1f,.79f,.2f,.82f));

            float flutter=leaf.Drifting?Sin(PI*leaf.Progress):0;
            float twitch=leaf.Warning?Sin(26*clock)*.13f:0;
            float angle=Atan2(leaf.Direction.x,leaf.Direction.y)+.74f+.14f*wave+flutter*1.8f+twitch;
            float tilt=.31f+flutter*Sin(clock*8)*.96f;
            var length=new Vector3(Sin(angle),.2f+twitch+.09f*wave,Cos(angle));
            var width=new Vector3(Cos(angle)*Cos(tilt),Sin(tilt),-Sin(angle)*Cos(tilt));
            var b=new Vector3(at.x,ground+(leaf.Pinned?.057f:.13f)+leaf.Height,at.y);
            var vein=new Color(1.5f,1.02f,.23f,1);
            for(int i=0;i<=10;i++)
            {
                float t=i*.1f;
                float size=.25f*Pow(Max(0,Sin(PI*t)),.64f)*(1.19f-.72f*t);
                var mid=b+length*((t-.46f)*.72f)+Vector3.up*(.11f*t*t);
                var raised=Vector3.up*(size*.37f);
                Point(mid-width*size+raised,new Color(1.06f,.17f+.29f*t,.014f,1),-1,t);
                Point(mid-width*.011f,vein,-.03f,t);
                Point(mid+width*.011f,vein,.03f,t);
                Point(mid+width*size+raised,new Color(1.18f,.32f+.41f*t,.023f,1),1,t);
                if(i==0)continue;
                for(int j=vertices.Count-8;j<vertices.Count-5;j++)Quad(j,j+1,j+4,j+5);
            }
            int k=vertices.Count;
            Point(b-length*.46f-width*.015f,vein,0,0);
            Point(b-length*.46f+width*.015f,vein,0,0);
            Quad(k,k+1,k-43,k-42);
            mesh.Clear();
            mesh.SetVertices(vertices);mesh.SetUVs(0,uv);mesh.SetColors(colors);
            mesh.SetTriangles(triangles,0);
            view.enabled=true;
        }
    }
}
