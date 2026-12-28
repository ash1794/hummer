using UnityEngine;
using UnityEngine.Rendering;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    // Nimbu's plaything is part of the pounce, never a pickup or a collider.
    // Sample the bounce and the spinning seam from the same takeoff clock.
    internal sealed class PitchBall
    {
        const float Radius=.074f;
        const float Roll=1.07f;
        readonly Transform root;
        readonly Renderer shade;
        readonly MaterialPropertyBlock contact;
        static readonly int Airborne=Shader.PropertyToID("_Airborne");
        readonly Material leather;
        readonly Mesh mesh;
        Vector3 origin,direction;
        float elapsed;
        bool struck;

        internal Vector3 Position { get; private set; }
        internal float Impact { get; private set; }
        bool settled;
        internal bool InPlay => root.gameObject.activeSelf && (!struck || elapsed<Roll);

        internal PitchBall(Transform field,GameObject stamp)
        {
            root=new GameObject("Practice ball").transform;
            root.SetParent(field,false);
            mesh=Stitched();
            root.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
            leather=new Material(Resources.Load<Shader>("HummerCampus")) {name="Red leather"};
            leather.SetVector("_Style",new Vector4(0,0,.4f,0));
            var renderer=root.gameObject.AddComponent<MeshRenderer>();
            renderer.sharedMaterial=leather;
            renderer.motionVectorGenerationMode=MotionVectorGenerationMode.Object;
            root.gameObject.SetActive(false);
            if(!stamp)return;
            shade=Object.Instantiate(stamp,field,false).GetComponent<Renderer>();
            shade.name="Ball shadow";
            shade.transform.localRotation=Quaternion.Euler(90,0,0);
            shade.shadowCastingMode=ShadowCastingMode.Off;
            shade.gameObject.SetActive(false);
            // The shared material follows Hummer. Grounding clamps a paw
            // below the surface to full contact, so lift all four clear.
            contact=new MaterialPropertyBlock();
            var lifted=new Vector4(0,100,0,0);
            contact.SetVectorArray("_PawContact",new[]{lifted,lifted,lifted,lifted});
            contact.SetFloat("_Resting",0);
            contact.SetVector("_CheekContact",Vector4.zero);
            contact.SetFloat(Airborne,0);
            shade.SetPropertyBlock(contact);
        }

        // Two leather halves, raised cord and staggered stitches. The seam
        // is geometric so it filters with the ball at gameplay distances.
        static Mesh Stitched()
        {
            float[] rows={-90,-65,-42,-22,-10,-7,-4,-2,0,2,4,7,10,22,42,65,90};
            const int n=24;
            var v=new Vector3[n*rows.Length];
            var color=new Color[v.Length];
            var tri=new int[(rows.Length-1)*n*6];
            Color red=new Color(.89f,.093f,.042f).linear,thread=new Color(.99f,.79f,.5f).linear;
            int next=0;
            for(int ring=0;ring<rows.Length;ring++)
            {
                float lat=rows[ring]*Mathf.Deg2Rad;
                float band=Mathf.Abs(rows[ring]);
                for(int col=0;col<n;col++)
                {
                    float t=col*2*Mathf.PI/n;
                    int i=ring*n+col,j=ring*n+(col+1)%n;
                    var dir=new Vector3(Mathf.Sin(t)*Mathf.Cos(lat),Mathf.Sin(lat),Mathf.Cos(t)*Mathf.Cos(lat));
                    v[i]=dir*(Radius+(band<4?.002f:0));
                    color[i]=band<2 || (band==7 && (col+ring/2)%2==0)?thread:red;
                    if(ring==rows.Length-1)continue;
                    tri[next++]=i;tri[next++]=j;tri[next++]=i+n;
                    tri[next++]=i+n;tri[next++]=j;tri[next++]=j+n;
                }
            }
            var m=new Mesh {name="Hand-sewn seam",vertices=v,colors=color,triangles=tri};
            m.RecalculateNormals();
            return m;
        }

        internal void Step(float dt,Vector3 pitch,Vector3 player,bool waiting,Vector3 bound,bool commitVisuals=true)
        {
            Impact=0;
            bool active=root.gameObject.activeSelf;
            if(Distance(pitch,player)>30)
            {
                if(active)
                {
                    root.gameObject.SetActive(false);
                    if(shade)shade.gameObject.SetActive(false);
                }
                return;
            }
            if(!active)
            {
                if(!waiting)return;
                root.gameObject.SetActive(true);
                var along=player-pitch;
                along.y=0;
                if(along.sqrMagnitude<.01f)along=Vector3.forward;
                along.Normalize();
                origin=pitch+along*.55f+new Vector3(along.z,0,-along.x)*.12f;
                direction=Vector3.zero;
                elapsed=0;
                struck=settled=false;
                if(shade)shade.gameObject.SetActive(true);
            }
            if(!struck && bound.sqrMagnitude>.01f)
            {
                direction=bound.normalized;
                struck=true;
                elapsed=-.083f;
            }
            if(struck)
            {
                float before=elapsed;
                elapsed+=dt;
                if(before<0 && elapsed>=0)Impact=1;
            }
            if(settled)return;
            float t=Mathf.Clamp01(elapsed/Roll);
            float distance=3.87f*t*(2-t);
            // 60 cm per world unit. Each impact returns 46% of the
            // velocity, then the last few centimetres roll out on the clay.
            float flight=Mathf.Max(0,elapsed),span=.326f;
            while(flight>=span && span>.05f)
            {
                flight-=span;
                // Use the same contact crossing as the vertical motion.
                // Skip taps that are already in the past on this tick.
                if(flight<dt)Impact=.74f*Mathf.Sqrt(span/.326f);
                span*=.46f;
            }
            float up=span>.05f?8.175f*flight*(span-flight):0;
            Vector3 at=origin+direction*distance;
            Position=at+Vector3.up*(Radius+up);
            if(!commitVisuals)return;
            settled=elapsed>=Roll;
            var roll=distance>0?Quaternion.AngleAxis(distance/Radius*Mathf.Rad2Deg,
                Vector3.Cross(Vector3.up,direction)):Quaternion.identity;
            root.SetPositionAndRotation(Position,roll*Quaternion.Euler(15,0,34));
            if(!shade)return;
            contact.SetFloat(Airborne,up);
            shade.SetPropertyBlock(contact);
            shade.transform.position=at+Vector3.up*.009f;
            float width=.31f+up*.5f;
            shade.transform.localScale=new Vector3(width,.83f*width,1);
        }

        internal void Dispose()
        {
            Object.Destroy(mesh);
            Object.Destroy(leather);
        }
    }
}
