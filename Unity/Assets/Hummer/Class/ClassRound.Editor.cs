#if UNITY_EDITOR
using System;
using UnityEngine;

namespace Hummer.Game
{
    // Only compiled for Editor validation. Keep score setup local to this
    // partial class so no test state or score setter enters a player build.
    public sealed partial class ClassRound
    {
        public static void CheckTricks(Transform root,Transform player,Camera view)
        {
            const float dt=1f/60f;
            void Require(bool ok,string why)
            {
                if(!ok)throw new InvalidOperationException("Class: "+why);
            }

            // Isolate the phone reaction from the baked sit. A plausible
            // shutter still should not pass if all the joints moved together.
            var joints=new HummerJoint[101];
            var attention=new HummerCarriage();
            for(int k=0;k<joints.Length;k++)joints[k].Q=Quaternion.identity;
            attention.Bind(joints);
            int ear=-1,eyes=-1,head=-1;
            var last=Quaternion.identity;
            for(int i=0;i<=170;i++)
            {
                for(int k=0;k<joints.Length;k++)joints[k].Q=Quaternion.identity;
                var iris=Vector4.zero;
                attention.AcknowledgePhone(joints,ref iris,i*dt,HummerRig.PhoneAxis);
                float angle=Quaternion.Angle(Quaternion.identity,joints[3].Q);
                if(ear<0&&Quaternion.Angle(Quaternion.identity,joints[5].Q)>5)ear=i;
                if(eyes<0&&Mathf.Abs(iris.x)>.002f)eyes=i;
                if(head<0&&angle>2)head=i;
                if(i==48)
                    Require(Vector3.Angle(joints[5].Q*Vector3.up,Vector3.up)>15,
                        "ear swivels but its silhouette never moves");
                Require(Quaternion.Angle(last,joints[3].Q)<2,"head snapped during the phone look");
                Require(joints[8].Q==Quaternion.identity,"the far ear mirrored the flick");
                if(Mathf.Abs(i*dt-FirstSitTime)<dt*.5f)
                    Require(Vector3.Angle(joints[3].Q*Vector3.forward,HummerRig.PhoneAxis)<1&&
                        iris.sqrMagnitude<.000001f,"missed the phone at the shutter");
                last=joints[3].Q;
            }
            Require(ear>0 && eyes>ear+5 && head>eyes+4,"ear, eyes and head must lead in that order");
            Require(Quaternion.Angle(last,Quaternion.identity)<.1f,"locked in the phone stare");
            Debug.Log($"HUMMER_PHONE ticks at 60Hz ear={ear} eyes={eyes} head={head}");

            // Let the real clock choose the request on either side of 40.8s.
            foreach(int tick in new[]{2447,2449})
            {
                using var r=new ClassRound(root,(_,__)=>1);
                var here=Spawn;
                for(int i=0;i<tick-2;i++)r.Step(dt,here,0,true,false,false,"",0,false);
                here=r.students[0].Position;
                r.Step(dt,here+Vector3.up*.55f,0,false,true,false,"",0,false);
                r.Step(dt,here,0,false,false,true,"",0,false);
                string pose=tick==2447?"sit":"meow";
                Require(r.Request==pose,"expected "+pose+" at "+r.Elapsed+", got "+r.Request);
                for(int i=1;i<=50;i++)r.Step(dt,here,0,false,false,false,pose,i*dt,false);
                Require(r.Count>0,"the final request must still be achievable");
            }

            // A clear, moving leap through the second pair can score once.
            // A blocked view, short range, low trajectory or pending request cannot.
            foreach(string mode in new[]{"clean","wall","lost-on-landing","short","low","pending","slow"})
            {
                bool clear=true;
                using var r=new ClassRound(root,(_,__)=>clear?1:0);
                void Hop(Vector3 p)
                {
                    r.Step(dt,p+Vector3.up*.6f,0,false,true,false,"",0,false);
                    r.Step(dt,p,0,false,false,true,"",0,false);
                }
                Hop(Spawn);
                for(int i=1;i<=54;i++)r.Step(dt,Spawn,0,false,false,false,"sit",i*dt,false);
                Require(r.Count==2,"missing starting portrait "+mode);
                var centre=(r.students[2].Position+r.students[3].Position)*.5f;
                if(mode=="pending")Hop(centre);
                int flashes=0;
                for(int t=0;t<=44;t++)
                {
                    float u=t/44f;
                    Vector3 at=centre+Vector3.forward*((u-.5f)*(mode=="short"?3f:6f))
                        +Vector3.up*((mode=="low"?2f:6f)*u*(1-u));
                    clear=mode!="wall"&&(mode!="lost-on-landing"||t<40);
                    r.Step(dt,at,mode=="slow"?.3f:1,true,t<44,t==44,"",0,false);
                    if(r.ExposeApex)
                    {
                        Require(t==23,"shutter missed the apex "+mode+" tick "+t);
                        flashes++;
                    }
                    if(t<44)Require(r.Count==2,"scored before touchdown "+mode);
                }
                int expectedExposure=mode=="clean"||mode=="short"||mode=="lost-on-landing"?1:0;
                Require(flashes==expectedExposure,"wrong flying exposures "+mode+" "+flashes);
                int score=mode=="clean"?4:2;
                Require(r.Count==score,"wrong flying score "+mode+" "+r.Count);
                if(mode=="pending")Require(r.Request=="roll","lost outstanding pose");
                r.Step(dt,centre,0,false,false,true,"",0,false);
                Require(r.Count==score,"repeat touchdown credited twice");
            }

            // Eight students make only 256 possible portraits. Cover all of
            // them, including non-adjacent classmates and stale seats from
            // the previous picture. Full rounds above verify earning the seats.
            using var photo=new ClassRound(root,(_,__)=>1);
            var people=root.GetComponentsInChildren<SkinnedMeshRenderer>();
            Require(people.Length==8,"wrong available cast "+people.Length);
            var heads=new Vector2[8];
            photo.Done=true;
            for(int mask=255;mask>=0;mask--)
            {
                photo.Count=0;
                foreach(var a in photo.students)
                {
                    a.Won=(mask&(1<<a.Id))!=0;
                    if(a.Won)photo.Count++;
                }
                photo.StagePhoto(player,view);
                int visible=0;
                foreach(var person in people)
                {
                    int index=Array.FindIndex(photo.students,a=>person.name=="Student "+a.Id);
                    Require(index>=0&&person.enabled==((mask&(1<<index))!=0),"wrong guest in photo mask "+mask);
                    if(!person.enabled)continue;
                    var h=view.WorldToViewportPoint(person.bones[2].position);
                    Require(h.z>0&&h.x>.07f&&h.x<.93f&&h.y>.07f&&h.y<.93f,"cropped portrait mask "+mask);
                    var point=new Vector2(h.x*view.aspect,h.y);
                    for(int n=0;n<visible;n++)Require((point-heads[n]).magnitude>.125f,"overlapping portrait mask "+mask);
                    heads[visible++]=point;
                }
                Require(visible==photo.Count,"photo count disagrees with score");
            }
            Debug.Log("HUMMER_CLASS_PROOFS poses=2 flights=7 photos=256");
        }
    }
}
#endif
