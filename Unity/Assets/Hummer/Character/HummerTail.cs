using UnityEngine;

namespace Hummer.Game
{
    // The browser studio aims the cat at a nearby target. It also lowers the
    // tail for side views so the curved tip does not point into the lens.
    internal sealed class HummerTail
    {
        const int Links = 28;
        const float Length = 1.495f/Links;
        readonly Vector3[] link = new Vector3[Links], velocity = new Vector3[Links];
        float age, lowered, attention, stride;
        bool profile, studio, active;

        bool carrying;
        internal bool InStudio => studio;
        internal void Relax() { carrying=false; }

        // Keep the first section tangent to the pelvis. Walking and inquisitive
        // pauses lift the shaft, while running flattens it for balance. A
        // progressively slower response towards the tip leaves it free to lag.
        internal void Carry(HummerJoint[] joints,int first,float dt,float speed,float turn,float t,float look)
        {
            // The pelvis leads a change of pace. The light end of the tail
            // catches up later, with a small curl while he is investigating.
            if(!carrying) { stride=speed; attention=look; }
            stride=Mathf.Lerp(stride,speed,1-Mathf.Exp(-dt*6.5f));
            attention=Mathf.Lerp(attention,look,1-Mathf.Exp(-dt*(look>attention?5:1.9f)));
            float interest=.45f+.33f*Mathf.Sin(1.48f*t+.66f*Mathf.Sin(t*2.2f))+.22f*attention;
            float moving=Mathf.SmoothStep(0,1,Mathf.InverseLerp(.22f,.96f,speed));
            float bend=Mathf.SmoothStep(0,1,Mathf.Abs(turn)*1.58f);
            float lift=Mathf.Clamp01(.67f+.23f*interest+.12f*attention-.15f*bend)*(1-.94f*moving);
            var local=Quaternion.Inverse(joints[0].Q);
            var source=joints[first].P;
            float flick=Mathf.Pow(Mathf.Max(0,Mathf.Sin(2.21f*t+.47f*Mathf.Sin(t))),10);
            for(int i=0;i<Links;i++)
            {
                float s=(i+.5f)/Links;
                var next=joints[first+i+1].P;
                var v=(next-source).normalized;
                source=next;
                var high=Shapes.Tall[i];
                high.x=-.52f*high.x-.108f+.16f*Mathf.Sin(3.8f*t-4.5f*s);
                high.y+=.28f*(1-s)+.20f*interest;
                high.z-=.18f+.14f*bend;
                float hook=Mathf.SmoothStep(0,1,(s-.64f)/.34f);
                high.x+=.55f*flick*hook*Mathf.Sin(13*t-4*s);
                high.z+=hook*(.27f+.22f*attention+.13f*Mathf.Sin(2.41f*t-3*s));
                high.y-=hook*(.13f+.11f*interest);
                high.x+=hook*turn*.33f;
                float root=Mathf.SmoothStep(.32f,1,s*6);
                v=Vector3.Lerp(v,local*high.normalized,lift*root).normalized;
                // Keep a gentle lateral arc at the base of the plume. When
                // carried upright it should leave the tips of both ears visible.
                float bias=(1-bend)*(1-moving)*root*(1-Mathf.SmoothStep(0,1,(s-.65f)/.35f));
                float arc=-.37f+.11f*Mathf.Sin(t*1.78f-2.2f*s)+.06f*Mathf.Sin(3.01f*t-3.6f*s);
                v.x=Mathf.Lerp(v.x,Mathf.Min(v.x,arc),bias);
                v.y+=(speed-stride)*(.14f+.23f*s);
                v.Normalize();
                float delay=(.013f+.155f*s*s)*(1-.38f*moving);
                float gain=1-Mathf.Exp(-dt/delay);
                if(carrying)
                {
                    var lag=Quaternion.AngleAxis(Mathf.Clamp(turn,-1,1)*10.65f*dt*Mathf.Rad2Deg*(.22f+.55f*s),local*Vector3.up);
                    v=Vector3.Lerp(lag*link[i],v,gain).normalized;
                }
                link[i]=v;
                joints[first+i+1].P=joints[first+i].P+Length*v;
            }
            carrying=true;
            Orient(joints,first);
        }

        internal void Enter(bool side)
        {
            if (!studio) { age=0; lowered=side ? 1f : .083f; }
            studio=true;
            profile=side;
        }

        internal bool Exit()
        {
            bool wasActive=active;
            studio=active=false;
            return wasActive;
        }

        internal void Studio(HummerJoint[] joints,int first,float dt,bool idle)
        {
            if (!studio) return;
            age+=dt;
            lowered+=((profile ? 1f : .083f)-lowered)*(1f-Mathf.Exp(-7.8f*dt));
            if (!idle) { active=false; return; }
            if (!active)
            {
                for (int k=-54; k<=0; k++) Step(age+k/60f,1f/60f,k==-54);
                active=true;
            }
            else Step(age,dt,false);
            for (int i=0; i<Links; i++)
                joints[first+i+1].P=joints[first+i].P+Length*link[i];
            Orient(joints,first);
        }

        // Standing branch of src/tail-drive.js, with gaze tracking engaged.
        // Derive the direction at each anchor before applying the progressively
        // softer spring response toward the tip. The rig has reflected X.
        void Step(float t,float dt,bool start)
        {
            float curious=.5f+.5f*Mathf.Sin(t*1.93f+.72f*Mathf.Sin(t*2.58f));
            float flick=Mathf.Pow(Mathf.Max(0,Mathf.Cos(t*2.813f-.69f+.86f*Mathf.Sin(.78f*t))),12);
            int steps=Mathf.Max(1,Mathf.CeilToInt(dt*80f));
            float h=dt/steps;
            for (int i=0; i<Links; i++)
            {
                float s=(i+.5f)/Links, tip=s*s*s*s;
                var v=Vector3.Lerp(Shapes.Up[i],Shapes.Tall[i],.51f+.24f*curious);
                v=Vector3.Lerp(v,Shapes.Low[i],lowered);
                v.x-=.172f*Mathf.Sin(4.47f*t-4.18f*s)+.56f*flick*tip*Mathf.Sin(t*16-6*s)
                    +(.123f+.146f*s)*Mathf.Sin(t*2.32f-3.8f*s)+.058f*Mathf.Sin(t*4.59f-1.43f*s);
                v.y+=.065f*Mathf.Cos(t*2.193f-4*s);
                v.z+=.22f*tip*Mathf.Cos(t*6.1f)+.154f*Mathf.Sin(t*2.216f-2*s);
                v=Vector3.Lerp(v,Shapes.Low[i],lowered*.85f);
                v.z-=.26f*(1f-Mathf.SmoothStep(0,1,s*4.7f));
                v.Normalize();
                if (start) { link[i]=v; velocity[i]=Vector3.zero; }
                float w=34f-22f*s;
                for (int j=0; j<steps; j++)
                {
                    velocity[i]=(velocity[i]+(v-link[i])*(w*w*h))/(1f+1.52f*w*h);
                    link[i]=(link[i]+velocity[i]*h).normalized;
                }
            }
        }

        // Interpolating two curled poses can halve a segment or pull the
        // tip through the floor. Restore inextensibility in those frames
        // without changing the insertion or resampling an authored pose.
        internal static void Restore(HummerJoint[] joints,int first)
        {
            int end=first+Links;
            float min=.997f*Length, max=1.003f*Length;
            int i=first;
            for (; i<end; i++)
            {
                float d=(joints[i+1].P-joints[i].P).sqrMagnitude;
                if (d<min*min || d>max*max) break;
            }
            if (i==end) return;
            Vector3 up=Quaternion.Inverse(joints[0].Q)*Vector3.up;
            Vector3 source=joints[first].P;
            for (i=first; i<end; i++)
            {
                Vector3 next=joints[i+1].P, dir=(next-source).normalized;
                source=next;
                if (dir.sqrMagnitude<.5f) dir=joints[i].Q*Vector3.forward;
                Vector3 from=joints[i].P;
                float height=Mathf.Min(.097f-joints[0].P.y,Vector3.Dot(next,up));
                float vertical=Vector3.Dot(dir,up);
                float rise=(height-Vector3.Dot(from,up))/Length;
                if (vertical<rise && Mathf.Abs(vertical)<.9999f)
                {
                    rise=Mathf.Min(rise,1f);
                    dir=up*rise+(dir-up*vertical)*Mathf.Sqrt((1f-rise*rise)/(1f-vertical*vertical));
                }
                joints[i+1].P=from+Length*dir;
            }
            // Preserve the baked twist, especially when a tail wraps beside
            // a hock. Only swing the original frames onto the new tangent.
            for (i=first; i<=end; i++)
            {
                int j=Mathf.Min(end-1,i);
                var tangent=(joints[j+1].P-joints[Mathf.Max(first,j-1)].P).normalized;
                // A folded pair can cancel exactly. Keep its baked frame
                // until it has a direction again. A reversal still has one.
                if(tangent.sqrMagnitude<.5f)continue;
                var q=joints[i].Q;
                joints[i].Q=Quaternion.FromToRotation(q*Vector3.forward,tangent)*q;
            }
        }

        // Transport a radial axis down the chain, just as on the original
        // 29 independent tail bones. Keep the rings continuous at bends.
        static void Orient(HummerJoint[] joints,int first)
        {
            var up=Vector3.up;
            int end=first+Links;
            for (int i=first; i<end; i++)
            {
                Vector3 axis=(joints[i+1].P-joints[Mathf.Max(first,i-1)].P).normalized;
                if (Mathf.Abs(Vector3.Dot(up,axis))>.998f) up=Vector3.right;
                up=(up-Vector3.Dot(up,axis)*axis).normalized;
                joints[i].Q=Quaternion.LookRotation(axis,up);
            }
            joints[end].Q=joints[end-1].Q;
        }

        // Equal arc-length samples of the three original centripetal
        // Catmull-Rom curves. Build once, only on opening the studio.
        static class Shapes
        {
            internal static readonly Vector3[] Up=Path(
                new Vector3(.12f,.012f,-.229f),new Vector3(.38f,.127f,-.527f),new Vector3(.54f,.424f,-.68f),
                new Vector3(.613f,.711f,-.692f),new Vector3(.787f,.848f,-.66f),new Vector3(1.026f,.796f,-.54f));
            internal static readonly Vector3[] Tall=Path(
                new Vector3(.213f,.121f,-.173f),new Vector3(.47f,.502f,-.197f),new Vector3(.573f,.843f,-.204f),
                new Vector3(.785f,1.16f,-.19f),new Vector3(1.034f,1.223f,-.052f),new Vector3(1.157f,1.074f,.012f));
            internal static readonly Vector3[] Low=Path(
                new Vector3(.036f,-.116f,-.186f),new Vector3(.139f,-.342f,-.372f),new Vector3(.303f,-.518f,-.567f),
                new Vector3(.547f,-.61f,-.775f),new Vector3(.821f,-.606f,-.976f));

            static Vector3[] Path(params Vector3[] controls)
            {
                Vector3 Point(float t)
                {
                    t*=controls.Length;
                    int i=Mathf.Min((int)t,controls.Length-1);
                    float u=t-i;
                    Vector3 b=i>0 ? controls[i-1] : Vector3.zero, c=controls[i];
                    Vector3 a=i>1 ? controls[i-2] : i>0 ? Vector3.zero : -c;
                    Vector3 d=i+1<controls.Length ? controls[i+1] : 2*c-b;
                    float x=Mathf.Sqrt((b-a).magnitude), y=Mathf.Sqrt((c-b).magnitude), z=Mathf.Sqrt((d-c).magnitude);
                    var m=y*((b-a)/x-(c-a)/(x+y)+(c-b)/y);
                    var n=y*((c-b)/y-(d-b)/(y+z)+(d-c)/z);
                    return b+u*(m+u*(3*(c-b)-2*m-n+u*(2*(b-c)+m+n)));
                }
                const int samples=200;
                var arc=new float[samples+1];
                Vector3 p=Vector3.zero;
                for (int i=1; i<=samples; i++)
                {
                    Vector3 q=Point((float)i/samples);
                    arc[i]=arc[i-1]+(q-p).magnitude;
                    p=q;
                }
                var result=new Vector3[Links];
                p=Vector3.zero;
                for (int i=0,j=1; i<Links; i++)
                {
                    float s=arc[samples]*(i+1)/Links;
                    while (j<samples && arc[j]<s) j++;
                    var q=Point((j-1+Mathf.InverseLerp(arc[j-1],arc[j],s))/samples);
                    var tangent=(q-p).normalized;
                    tangent.x=-tangent.x;
                    result[i]=tangent;
                    p=q;
                }
                return result;
            }
        }
    }
}
