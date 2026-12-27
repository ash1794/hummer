using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    // A crossfade is valid in body space, but a paw in stance belongs to
    // the ground. Remember its last contact through the first moving frame.
    internal sealed class HummerFooting
    {
        struct Plant
        {
            public int paw;
            public bool pinned,transfer;
            public Vector3 contact,offset;
            public float release;
            public Vector3 point;
            public float lift;
        }

        readonly Plant[] feet=new Plant[4];
        int spine,lumbar,ribs,nape,neck,ruff,head,bandana,leftBlade,rightBlade;

        static int Anchor(string[] names,string name)
        {
            int i=System.Array.IndexOf(names,name);
            if(i<0)throw new InvalidDataException("Missing support joint "+name);
            return i+1;
        }

        Vector3 previous;
        bool ready, walking;
        float settling;

        internal float Clearance(HummerJoint[] pose)
        {
            float gap=float.PositiveInfinity;
            foreach(var foot in feet)
            {
                var joint=pose[foot.paw];
                gap=Mathf.Min(gap,(joint.P+joint.Q*(Vector3.forward*.086f)).y);
            }
            return Mathf.Max(0f,gap);
        }

        internal float Difference(HummerJoint[] lead,HummerJoint[] loop)
        {
            float error=0;
            foreach(var foot in feet)
            {
                var d=lead[foot.paw].P-loop[foot.paw].P;
                error+=d.sqrMagnitude+10f*d.y*d.y;
            }
            return error;
        }

        internal void Bind(string[] names)
        {
            spine=Anchor(names,"Spine");
            lumbar=Anchor(names,"Lumbar");
            ribs=Anchor(names,"Ribcage");
            nape=Anchor(names,"Nape");
            neck=Anchor(names,"Lower neck");
            ruff=Anchor(names,"Ruff");
            head=Anchor(names,"Head");
            bandana=Anchor(names,"Bandana");
            leftBlade=Anchor(names,"Scapula L");
            rightBlade=Anchor(names,"Scapula R");
            int n=0;
            for(int i=0;i<names.Length;i++)
            {
                if(names[i]!="Paw") continue;
                if(i<13 || names[i-1]!="Heel" || (names[i-13]!="Thigh" && names[i-13]!="Shoulder") || n>=4)
                    throw new InvalidDataException("Unexpected leg hierarchy");
                feet[n++].paw=i+1;
            }
            if(n!=4) throw new InvalidDataException("Expected four leg chains");
        }

        // The take captures the order of the weight transfer. Bring the
        // pelvis over the folded hocks as the chest rises. The same support
        // curve runs backwards on the stand and all directional first steps.
        // Keep the toe pads, the head aim and the length of the tail intact.
        internal void BalanceSeat(HummerJoint[] pose,int root)
        {
            float t=Mathf.SmoothStep(0f,1f,Mathf.InverseLerp(.675f,.286f,pose[spine].P.y));
            if(t<.0001f)return;
            var pelvis=new Vector3(0,-.009f,.146f)*t;
            var shoulder=new Vector3(0,.043f,-.053f)*t;
            var gaze=new Vector3(0,.073f,-.057f)*t;
            var sternum=(shoulder+gaze)*.5f;
            var delta=pose[feet[2].paw-13].P+pose[feet[3].paw-13].P-
                pose[feet[0].paw-13].P-pose[feet[1].paw-13].P;
            var lift=Quaternion.FromToRotation(delta,delta+2f*(shoulder-pelvis));
            pose[spine].P+=pelvis;
            pose[spine].Q=lift*pose[spine].Q;
            pose[lumbar].P+=new Vector3(0,.054f,.056f)*t;
            pose[lumbar].Q=lift*pose[lumbar].Q;
            pose[ribs].P+=new Vector3(0,.052f,-.017f)*t;
            pose[ribs].Q=Quaternion.SlerpUnclamped(Quaternion.identity,lift,.73f)*pose[ribs].Q;
            pose[nape].P+=gaze;
            pose[neck].P+=sternum;
            pose[ruff].P+=sternum;
            pose[bandana].P+=sternum;
            pose[head].P+=gaze;
            pose[leftBlade].P+=shoulder;
            pose[rightBlade].P+=shoulder;
            for(int k=0;k<4;k++)
            {
                // Start the offset at the shoulder or hip. Return to the
                // original leg before the wrist so all four pads stay planted.
                int start=feet[k].paw-13;
                Vector3 move=k<2?pelvis:shoulder;
                Vector3 last=pose[start].P;
                for(int i=0;i<9;i++)
                {
                    int j=start+i;
                    Vector3 axis=pose[j+1].P-last;
                    last=pose[j].P;
                    float slope=SeatWeight(i+1)-SeatWeight(i-1);
                    if(axis.sqrMagnitude>1e-8f)
                        pose[j].Q=Quaternion.FromToRotation(axis,axis+slope*move)*pose[j].Q;
                    pose[j].P+=SeatWeight(i)*move;
                }
            }
            for(int j=root;j<=root+28;j++)pose[j].P.z+=pelvis.z;
        }

        static float SeatWeight(int i)=>Mathf.SmoothStep(1,0,Mathf.InverseLerp(1f,9f,i));

        // Follow the blend through the hip, knee and hock (or shoulder,
        // elbow and wrist). The source is a smoothed chain of 13 sections.
        static float Influence(int i)
        {
            float x=Mathf.Clamp01(i/12f);
            return x*x*(3f-2f*x);
        }

        static void Offset(HummerJoint[] pose,int paw,Vector3 offset)
        {
            if(offset.sqrMagnitude<1e-10f)return;
            int start=paw-13;
            Vector3 last=pose[start].P;
            for(int i=0;i<=12;i++)
            {
                int j=start+i;
                Vector3 axis=pose[Mathf.Min(j+1,paw-1)].P-last;
                last=pose[j].P;
                Vector3 corrected=axis+(Influence(i+1)-Influence(i-1))*offset;
                if(axis.sqrMagnitude>1e-8f&&corrected.sqrMagnitude>1e-8f)
                    pose[j].Q=Quaternion.FromToRotation(axis,corrected)*pose[j].Q;
                pose[j].P+=Influence(i)*offset;
            }
            pose[paw].P+=offset;
        }

        // Shift only the animated pivot, turning along a narrow rail.
        // Clamp the remaining reach at the toe pad and share its correction
        // over the entire leg chain. Preserve the vertical kneading motion.
        internal void Settle(Transform rig,HummerJoint[] pose,Rect chair,bool stretch,float age)
        {
            var f=rig.forward;
            float turn=chair.height<.16f?Mathf.Atan2(f.z*(f.x>0?1:-1),Mathf.Abs(f.x)):
                chair.width<.16f?Mathf.Atan2(-f.x*Mathf.Sign(f.z),Mathf.Abs(f.z)):0f;
            float mid=stretch?.107f:0f,span=stretch?.326f:.249f;
            f=Quaternion.AngleAxis(turn*Mathf.Rad2Deg,Vector3.up)*f;
            float rx=Mathf.Max(0f,chair.width*.5f-Mathf.Abs(f.x)*span-Mathf.Abs(f.z)*.075f);
            float rz=Mathf.Max(0f,chair.height*.5f-Mathf.Abs(f.z)*span-Mathf.Abs(f.x)*.075f);
            float x=chair.center.x-rig.position.x-f.x*mid,z=chair.center.y-rig.position.z-f.z*mid;
            var shift=new Vector3(x-Mathf.Clamp(x,-rx,rx),0,z-Mathf.Clamp(z,-rz,rz));
            float blend=1f-Mathf.Exp(-26f*age);
            ref var pivot=ref pose[0];
            pivot.P+=rig.InverseTransformVector(shift*blend);
            pivot.Q=Quaternion.AngleAxis(turn*Mathf.Rad2Deg*blend,Vector3.up)*pivot.Q;
            var world=rig.localToWorldMatrix*Matrix4x4.TRS(pivot.P,pivot.Q,pivot.S);
            var local=world.inverse;
            float weight=Mathf.SmoothStep(0f,1f,age/.21f);
            foreach(var foot in feet)
            {
                var paw=pose[foot.paw];
                var p=world.MultiplyPoint3x4(paw.P+paw.Q*(Vector3.forward*.086f));
                var delta=new Vector3(Mathf.Clamp(p.x,chair.xMin,chair.xMax)-p.x,0,
                    Mathf.Clamp(p.z,chair.yMin,chair.yMax)-p.z);
                Offset(pose,foot.paw,local.MultiplyVector(delta*weight));
            }
        }

        // Every node in the chain is in the animated body pivot's frame.
        // The measured contact is the centre of the toe pad, not the ankle.
        internal void Apply(Transform rig,HummerJoint[] pose,float dt,bool locomotion,bool moving,float pace,float flight)
        {
            if(!locomotion || moving) settling=0f;
            else if(walking) settling=.32f;
            walking=locomotion&&moving;
            var pivot=pose[0];
            var world=rig.localToWorldMatrix*Matrix4x4.TRS(pivot.P,pivot.Q,pivot.S);
            var local=world.inverse;
            bool active=ready && (walking||settling>0f) && dt>0f && (rig.position-previous).sqrMagnitude<.64f;
            previous=rig.position;
            ready=true;
            float lowest=.092f;
            for(int j=0;j<4;j++)
            {
                ref var foot=ref feet[j];
                var joint=pose[foot.paw];
                var p=joint.P+joint.Q*(Vector3.forward*.086f);
                foot.point=p;
                foot.transfer=false;
                if(!active)
                {
                    foot.contact=world.MultiplyPoint3x4(p);
                    foot.pinned=p.y<.006f;
                    foot.release=foot.lift=0f;
                    foot.offset=Vector3.zero;
                    continue;
                }
                if(foot.pinned)
                {
                    foot.release=foot.lift=0f;
                    var change=local.MultiplyPoint3x4(foot.contact)-p;
                    change.y=0;
                    // As he stops, set down one diagonal pair before the other.
                    bool returnStep=settling>0f && settling<=(j==0||j==3?.32f:.17f) && change.sqrMagnitude>.00001f;
                    foot.transfer=returnStep||change.sqrMagnitude>.156f*.156f;
                    if(p.y>.006f||foot.transfer)
                    {
                        foot.lift=foot.transfer?Mathf.Clamp(change.magnitude*.43f,.031f,.062f):0f;
                        foot.release=1f;
                    }
                }
                foot.release=Mathf.Max(0f,foot.release-dt*10f);
                if(foot.release<.0001f)foot.release=0f;
                foot.point.y=Mathf.Max(p.y,foot.lift*Mathf.Sin(Mathf.PI*foot.release));
                if(!foot.transfer)lowest=Mathf.Min(lowest,foot.point.y);
            }
            if(!active)return;
            settling=Mathf.Max(0f,settling-dt);
            // Interpolating across unlike footfall phases can leave all four
            // paws in the air. Transfer support to the lowest paw at a walk.
            // As speed increases, restore the gallop's actual flight phase.
            float weight=Mathf.Clamp01((pace-3.4f/9.25f)/.14f);
            lowest=Mathf.Max(0f,lowest-Mathf.Min(lowest,flight)*weight);
            for(int j=0;j<4;j++)
            {
                ref var foot=ref feet[j];
                var joint=pose[foot.paw];
                var toe=joint.P+joint.Q*(Vector3.forward*.086f);
                var p=foot.point;
                if(!foot.transfer)p.y-=lowest*Mathf.Clamp01(1f-(p.y-lowest)*14f);
                Vector3 correction;
                if(p.y<.006f)
                {
                    if(!foot.pinned)
                    {
                        foot.contact=world.MultiplyPoint3x4(p);
                        foot.pinned=true;
                        foot.release=0f;
                    }
                    correction=local.MultiplyPoint3x4(foot.contact)-toe;
                    correction.y=0;
                    foot.offset=correction;
                }
                else
                {
                    foot.pinned=false;
                    float u=foot.release;
                    correction=foot.offset*(u*u*(3f-2f*u));
                }
                correction.y=p.y-toe.y;
                Offset(pose,foot.paw,correction);
            }
        }
    }
}
