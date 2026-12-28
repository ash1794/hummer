using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    internal sealed class CampusWings : IDisposable
    {
        sealed class BurstEvent
        {
            public Vector3 at;
            public float age,duration;
            public bool love;
        }
        readonly AdventureData map;
        readonly AdventureSave state;
        readonly Transform parent;
        readonly Material material;
        readonly Mesh insect,sparks;
        readonly MeshRenderer dust;
        readonly List<MeshRenderer> swarm=new List<MeshRenderer>();
        readonly MaterialPropertyBlock properties=new MaterialPropertyBlock();
        readonly List<BurstEvent> bursts=new List<BurstEvent>(6);
        readonly List<Vector3> centers=new List<Vector3>(512),uv=new List<Vector3>(512);
        readonly List<Vector2> sizes=new List<Vector2>(512);
        readonly List<Color> tones=new List<Color>(512);
        readonly List<int> indices=new List<int>(768);
        const float WingDuration=1.39f;
        readonly float[] riseAt;
        static readonly int Beat=Shader.PropertyToID("_Beat");
        static readonly Color Honey=new Color(1,.74f,.12f),Rose=new Color(1,.09f,.15f);
        int used,previous;
        float finalePhase;
        readonly System.Random random=new System.Random(7112);

        public CampusWings(Transform parent,AdventureData map,AdventureSave state)
        {
            this.map=map; this.state=state; this.parent=parent;
            var shader=Resources.Load<Shader>("CampusSunwing");
            if (shader==null) throw new InvalidOperationException("Missing CampusSunwing shader.");
            material=new Material(shader) { name="Sunwings" };
            material.SetTexture("_Wings",Resources.Load<Texture2D>("HummerWing"));
            insect=new Mesh {name="Sunwing",vertices=map.insect.vertices,triangles=map.insect.indices};
            insect.SetUVs(0,new List<Vector3>(map.insect.uv));
            insect.bounds=new UnityEngine.Bounds(Vector3.zero,Vector3.one*1.3f);
            sparks=new Mesh {name="Gold and drifting pollen"};
            sparks.MarkDynamic();
            dust=Make(sparks);
            dust.enabled=false;
            riseAt=new float[map.wings.Length];
            for (int i=0;i<riseAt.Length;i++) riseAt[i]=-10;
        }
        MeshRenderer Make(Mesh mesh)
        {
            var go=new GameObject(mesh.name);
            go.transform.SetParent(parent,false);
            go.AddComponent<MeshFilter>().sharedMesh=mesh;
            var renderer=go.AddComponent<MeshRenderer>();
            renderer.sharedMaterial=material;
            renderer.shadowCastingMode=ShadowCastingMode.Off;
            renderer.receiveShadows=false;
            renderer.lightProbeUsage=LightProbeUsage.Off;
            renderer.reflectionProbeUsage=ReflectionProbeUsage.Off;
            return renderer;
        }
        public void Dispose()
        {
            UnityEngine.Object.Destroy(insect);
            UnityEngine.Object.Destroy(sparks);
            UnityEngine.Object.Destroy(material);
        }
        public void Collect(int index,float time)
        {
            riseAt[index]=time;
            var w=map.wings[index];
            // Start the glints on the moving insect, including its obstacle clearance.
            Burst(Flight(w,time*w.speed+w.offset,0,out _),false,WingDuration);
        }
        public void Burst(Vector3 at,bool love,float duration=0)
        {
            if (bursts.Count==6) bursts.RemoveAt(0);
            float height=love?.6f:duration==WingDuration?0:.1f;
            bursts.Add(new BurstEvent {at=at+Vector3.up*height,love=love,duration=duration>0?duration:love?1.79f:1.14f});
        }
        public void Finale()
        {
            finalePhase=(float)random.NextDouble()*Mathf.PI*2;
            Burst(map.stage+Vector3.up*.71f,false,3.72f);
        }
        void Butterfly(Vector3 p,float scale,float yaw,float pitch,float roll,float phase,float stroke,float intensity)
        {
            if (scale<.009f) return;
            if (used==swarm.Count) swarm.Add(Make(insect));
            var renderer=swarm[used++];
            renderer.enabled=true;
            renderer.transform.SetPositionAndRotation(p,Quaternion.Euler(pitch*Mathf.Rad2Deg,-yaw*Mathf.Rad2Deg,-roll*Mathf.Rad2Deg));
            renderer.transform.localScale=Vector3.one*scale;
            properties.SetVector(Beat,new Vector4(phase,stroke,intensity,0));
            renderer.SetPropertyBlock(properties);
        }
        void Mote(Vector3 p,float radius,Color tone,bool heart=false)
        {
            if (radius<.002f) return;
            int n=centers.Count;
            for (int i=0;i<4;i++)
            {
                centers.Add(p);
                uv.Add(new Vector3(i==1 || i==2?1:-1,i>=2?1:-1,heart?3:4));
                sizes.Add(new Vector2(radius,radius));
                tones.Add(tone);
            }
            indices.Add(n); indices.Add(n+1); indices.Add(n+2);
            indices.Add(n); indices.Add(n+2); indices.Add(n+3);
        }

        static Vector3 Flight(Wing w,float t,float rise,out float yaw)
        {
            float a=2.23f*t+w.offset,b=1.83f*t-.46f*w.offset,spin=3.9f*rise+w.offset;
            yaw=Mathf.Atan2(.361f*Mathf.Cos(t)+.252f*Mathf.Cos(a),-.317f*Mathf.Sin(t)-.163f*Mathf.Sin(b));
            return w.at+new Vector3(
                -.361f*Mathf.Sin(t)-.113f*Mathf.Sin(a)-.75f*rise*Mathf.Sin(spin),
                w.height+.22f*Mathf.Sin(t*1.73f)+.115f*Mathf.Cos(2.88f*t+w.offset)+.029f*Mathf.Sin(9.41f*t)+1.85f*rise,
                .317f*Mathf.Cos(t)+.089f*Mathf.Cos(b)+.75f*rise*Mathf.Cos(spin));
        }
        internal Vector3? Nearby { get; private set; }
        float nearest;
        void Flutter(Wing w,float time,float distance,bool guide,float age)
        {
            float u=age/WingDuration,rise=.28f*Ease(u/.31f)+.72f*Ease((u-.12f)/.77f);
            float size=age<0?(.229f+.041f*Ease((distance-5)/19))*(1-Ease((distance-30.81f)/8.19f)):
                (.23f+.047f*Mathf.Sin(Mathf.PI*u))*(1-Ease((u-.47f)/.41f));
            float t=time*w.speed+w.offset;
            var pos=Flight(w,t,rise,out float yaw);
            if(distance<nearest && age<.29f) { nearest=distance; Nearby=pos; }
            float beat=time*(27.1f+4*w.hue)+w.offset+1.13f*Mathf.Sin(3.17f*t);
            float glide=Ease((Mathf.Sin(t*2.64f)-.68f)/.28f)*(1-rise);
            Butterfly(pos,size,yaw+3.2f*rise,-.43f+.19f*Mathf.Sin(t*2.11f)-.36f*rise,
                .31f*Mathf.Cos(t*1.47f)+.19f*rise*Mathf.Sin(3.9f*rise+w.offset),beat+4*rise,1-.79f*glide,1.08f+.15f*w.hue+.77f*rise);
            if (guide) Mote(pos+new Vector3(-.36f*size,.29f*size,-.12f),.092f*size*Ease((Mathf.Sin(t*3.41f)-.24f)/.67f),Honey);
        }

        void Celebrate(BurstEvent e)
        {
            float u=e.age/e.duration;
            bool finale=e.duration>3,wing=e.duration==WingDuration;
            if (e.love) for (int i=0;i<3;i++)
            {
                float r=(u-i*.088f)/(1-i*.088f);
                float size=(i==0?.082f:.047f)*Ease(r/.092f)*(1-Ease((r-.51f)/.49f));
                float shift=(i==0?0:i==1?-1:1)*(.09f+.09f*Ease(r/.37f))+.046f*Mathf.Sin(7*r+i);
                Mote(e.at+new Vector3(shift,.11f+.55f*r+(i==0?.13f:0),.45f*shift),size,Rose,true);
            }
            int count=finale?36:e.love?7:12;
            for (int i=0;i<count;i++)
            {
                float delay=(wing?.06f:.14f)*Mathf.Repeat(.681f*i,1);
                float v=(u-delay)/(1-delay);
                if (v<=0) continue;
                float radius=(1-Mathf.Pow(1-v,3))*(.32f+.82f*Mathf.Repeat(.7548f*i,1))*(finale?2.6f:e.love?.63f:1);
                float theta=i*2.39996f+v*(finale?4.68f:1.24f);
                float rise=finale?v*(2.55f+2.63f*Mathf.Repeat(.427f*i,1)):e.love?v*1.43f:
                    e.duration<1.2f?Mathf.Sin(v*Mathf.PI)*.42f:v*.77f+Mathf.Sin(v*Mathf.PI)*.57f;
                float size=(wing&&i%3==0?.061f:.036f)*Ease(v/(wing?.042f:.084f))*(1-Ease((v-.53f)/.47f));
                Mote(e.at+new Vector3(-radius*Mathf.Sin(theta),rise,radius*Mathf.Cos(theta)),size,e.love?Rose:Honey);
            }
        }
        public void Step(float time,float dt,Vector3 player,int target,float ending,bool commitVisuals=true)
        {
            for(int i=bursts.Count-1;i>=0;i--)
            {
                var e=bursts[i];
                e.age+=dt;
                if(e.age>=e.duration)bursts.RemoveAt(i);
            }
            if(!commitVisuals)return;
            used=0;
            nearest=5.6f;
            Nearby=null;
            centers.Clear(); uv.Clear(); sizes.Clear(); tones.Clear(); indices.Clear();
            for (int i=0;i<map.wings.Length;i++)
            {
                var w=map.wings[i];
                float distance=Distance(w.at,player);
                if (distance>39) continue;
                float age=state.found.Contains(i)?time-riseAt[i]:-1;
                if (age<WingDuration) Flutter(w,time,distance,i==target,age);
            }
            if (ending>=0 && ending<3.72f) for (int i=0;i<7;i++)
            {
                float u=ending/3.72f,seed=i*1.37f;
                float delay=.14f*Mathf.Repeat(seed,1);
                float k=Mathf.Max(0,(u-delay)/(1-delay));
                float angle=2*Mathf.PI*i/7+.13f*finalePhase+5.56f*u+.12f*Mathf.Cos(3.52f*k+seed);
                float h=(.98f+1.22f*Mathf.Repeat(i*.673f,1))*Mathf.Sin(k*2.3f);
                var pos=map.stage+new Vector3(-h*Mathf.Sin(angle),.71f+3.25f*k+.51f*Mathf.Sin(7*k+seed*2.86f),h*Mathf.Cos(angle));
                Butterfly(pos,.234f*Ease(k/.14f)*(1-Ease((k-.67f)/.33f)),angle+Mathf.PI/2,-.54f,
                    .33f*Mathf.Sin(seed+11*k),29*time+seed,.92f,1.24f);
            }
            for (int i=used;i<previous;i++) swarm[i].enabled=false;
            previous=used;
            for (int i=bursts.Count-1;i>=0;i--)Celebrate(bursts[i]);
            dust.enabled=centers.Count>0;
            if (!dust.enabled) return;
            sparks.Clear();
            sparks.SetVertices(centers);
#if HUMMER_REVIEW
            FrameWrites.wings++;
#endif
            sparks.SetUVs(0,uv);
            sparks.SetUVs(1,sizes);
            sparks.SetColors(tones);
            sparks.SetTriangles(indices,0);
            var bounds=sparks.bounds;
            bounds.Expand(.4f);
            sparks.bounds=bounds;
        }
    }
}
