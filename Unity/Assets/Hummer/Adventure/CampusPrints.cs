using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    // Stamp from the destination back toward Hummer. Discarding a grid cell
    // at the start of the route must not make all the other prints slide.
    internal sealed class CampusPrints : IDisposable
    {
        const int Capacity=14;
        const float Reach=11,Spacing=.81f;
        readonly CampusMotor motor;
        readonly Mesh mesh;
        readonly Material material;
        readonly MeshRenderer renderer;
        readonly List<Vector3> vertices=new List<Vector3>(Capacity*4);
        readonly List<Vector2> uv=new List<Vector2>(Capacity*4);
        readonly List<Color> tones=new List<Color>(Capacity*4);
        readonly List<int> triangles=new List<int>(Capacity*6);
        float fade;

        public CampusPrints(Transform parent,CampusMotor motor)
        {
            this.motor=motor;
            var go=new GameObject("Warm pawprints");
            go.transform.SetParent(parent,false);
            mesh=new Mesh {name=go.name};
            mesh.MarkDynamic();
            material=new Material(Resources.Load<Shader>("CampusPawprints")) { name=go.name };
            go.AddComponent<MeshFilter>().sharedMesh=mesh;
            renderer=go.AddComponent<MeshRenderer>();
            renderer.sharedMaterial=material;
            renderer.shadowCastingMode=ShadowCastingMode.Off;
            renderer.receiveShadows=false;
            renderer.lightProbeUsage=LightProbeUsage.Off;
            renderer.reflectionProbeUsage=ReflectionProbeUsage.Off;
            renderer.enabled=false;
        }

        public void Dispose()
        {
            UnityEngine.Object.Destroy(mesh);
            UnityEngine.Object.Destroy(material);
        }
        static Vector3 Flat(Vector3 direction)
        {
            direction.y=0;
            return direction.normalized;
        }
        void Stamp(Vector3 at,Vector3 forward,float light,float alpha)
        {
            float ground=motor.BaseHeight(at.x,at.z);
            if (motor.Height(at.x,at.z,float.PositiveInfinity,.155f)>ground+.235f) return;
            float dx=(motor.BaseHeight(at.x+.33f,at.z)-motor.BaseHeight(at.x-.33f,at.z))/.66f;
            float dz=(motor.BaseHeight(at.x,at.z+.33f)-motor.BaseHeight(at.x,at.z-.33f))/.66f;
            at.y=ground+.014f+.052f*(Mathf.Abs(dx)+Mathf.Abs(dz));
            var side=new Vector3(-forward.z,0,forward.x);
            float scale=1+.14f*light;
            var tone=new Color(1.35f+.42f*light,.78f+.27f*light,.21f+.21f*light,alpha);
            int n=vertices.Count;
            for (int i=0;i<4;i++)
            {
                var q=new Vector2(i==1 || i==2?1:-1,i>=2?1:-1);
                var offset=(side*(.124f*q.x)+forward*(.155f*q.y))*scale;
                offset.y=offset.x*dx+offset.z*dz;
                vertices.Add(at+offset);
                uv.Add(q);
                tones.Add(tone);
            }
            triangles.Add(n); triangles.Add(n+1); triangles.Add(n+2);
            triangles.Add(n); triangles.Add(n+2); triangles.Add(n+3);
        }
        public void Step(float time,float dt,Vector3 player,IReadOnlyList<Vector3> route)
        {
            if (route==null || route.Count<2)
            {
                float old=fade;
                fade=Mathf.Max(0,fade-5*dt);
                if (fade<=0) { renderer.enabled=false; return; }
                for (int i=0;i<tones.Count;i++)
                {
                    Color color=tones[i];
                    color.a*=fade/old;
                    tones[i]=color;
                }
                mesh.SetColors(tones);
                return;
            }
            fade=Mathf.Min(1,fade+5.5f*dt);
            vertices.Clear(); uv.Clear(); tones.Clear(); triangles.Clear();
            float distance=0;
            for (int i=1;i<route.Count;i++) distance+=Distance(route[i-1],route[i]);
            int k=Mathf.FloorToInt((distance-.64f)/Spacing);
            float next=distance-k*Spacing-.64f,progress=0,limit=Mathf.Min(Reach,distance-.49f);
            for (int j=1;j<route.Count && next<limit;j++)
            {
                var a=route[j-1]; var b=route[j];
                float length=Distance(a,b);
                if (length<.001f) continue;
                for (;next<=progress+length && next<limit;next+=Spacing,k--)
                {
                    if (vertices.Count>=Capacity*4) break;
                    float u=(next-progress)/length;
                    var forward=Flat(b-a);
                    float round=.46f-.41f*Mathf.Sin(Mathf.PI*u);
                    if (u<.5f && j>=2) forward=Flat(forward+Flat(a-route[j-2])*round);
                    if (u>=.5f && j+1<route.Count) forward=Flat(forward+Flat(route[j+1]-b)*round);
                    var at=Vector3.Lerp(a,b,u)+new Vector3(-forward.z,0,forward.x)*((k&1)!=0?.072f:-.072f);
                    float pulse=Mathf.Repeat(time*.44f+(distance-next)*.085f,1);
                    float light=Ease(pulse/.15f)*(1-Ease((pulse-.22f)/.45f));
                    float alpha=fade*Ease((Distance(at,player)-.5f)/.85f)*(1-Ease((next-Reach*.66f)/(Reach*.34f)))*(.094f+light*.51f);
                    if (alpha>.01f) Stamp(at,forward,light,alpha);
                }
                progress+=length;
            }
            renderer.enabled=vertices.Count>0;
            if (!renderer.enabled) return;
            mesh.Clear();
            mesh.SetVertices(vertices);
#if HUMMER_REVIEW
            FrameWrites.prints++;
#endif
            mesh.SetColors(tones);
            mesh.SetUVs(0,uv);
            mesh.SetTriangles(triangles,0);
        }
    }
}
