using System;
using System.Collections.Generic;
using UnityEngine;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    // One position feeds both the student's feet and the hearing test.
    // Paired students share a route clock so stopping to listen never splits them.
    internal sealed class CampusListeners : IDisposable
    {
        sealed class Listener
        {
            public Person person;
            public int style;
            public string id;
            public Action<string> replyToCat;
            public Vector3 at;
            public float yaw,attention,avoid,watch,age,since,speed,walk;
            public bool lawn,tea,photo;
        }
        sealed class Walk
        {
            public Route route;
            public int first;
            public Vector3 forward,right;
            public float length,progress,pause,stop,travel,speed=1,direction=1;
        }

        readonly Transform parent;
        readonly AdventureData map;
        readonly Func<Vector3,Vector3,float> sight;
        readonly List<Walk> walks=new List<Walk>();
        readonly List<Listener> people=new List<Listener>();
        StudentCast cast;
        float time,lastAge;
        string lastAction;
        Room inside;
        string whisper;
        float replyAt, quietUntil;

        // A reader waits for the meow to finish. Avoid interrupting a
        // discovery notice or stacking lines if the player taps repeatedly.
        internal string TakeReply()
        {
            if(whisper==null||time<replyAt)return "";
            var text=time-replyAt<3.7f?whisper:"";
            whisper=null;
            return text;
        }

        public CampusListeners(Transform parent,AdventureData map,Func<Vector3,Vector3,float> sight)
        {
            this.parent=parent; this.map=map; this.sight=sight;
            SetRoom(null);
        }
        public void Dispose() { cast?.Dispose(); cast=null; }

#if HUMMER_REVIEW
        internal bool Showing(string slug)=>inside?.slug==slug && cast!=null;
#endif
        public void SetRoom(Room room)
        {
            people.Clear();
            walks.Clear();
            time=lastAge=0;
            lastAction=whisper=null;
            replyAt=quietUntil=0;
            inside=room;
            if (room==null)
            {
                foreach (var route in map.routes)
                {
                    var f=(route.b-route.a).normalized;
                    walks.Add(new Walk {route=route,first=people.Count,progress=route.start,
                        length=Distance(route.a,route.b),forward=f,right=new Vector3(-f.z,0,f.x)});
                    foreach (int id in route.ids)
                        people.Add(new Listener {id=id.ToString(),style=id,at=route.a+f*route.start});
                }
            }
            foreach (var person in room?.people??map.guests)
            {
                bool lawn=person.seat=="lawn";
                people.Add(new Listener {person=person,style=person.style,id=(room?.slug??"campus")+"-"+people.Count,
                    at=person.at,yaw=person.yaw,lawn=lawn,photo=lawn && person.style==4,tea=room==null && !lawn});
            }
            var styles=new int[people.Count];
            for (int i=0;i<styles.Length;i++) styles[i]=people[i].style;
            // Keep one owner of the shared student meshes across a doorway.
            var previous=cast;
            cast=new StudentCast(parent,styles);
            previous?.Dispose();
            // Bind once per room, in the same order as the exported anchors.
            for (int i=0;i<people.Count;i++) people[i].replyToCat=cast.RoomListener(i);
        }

        void Stroll(Walk walk,float dt,Vector3 p,bool meow,bool purr)
        {
            var r=walk.route;
            bool paired=r.ids.Length>1;
            float d=float.PositiveInfinity;
            if (meow || purr) for (int i=0;i<r.ids.Length;i++) d=Mathf.Min(d,Distance(people[walk.first+i].at,p));
            walk.stop=meow && d<9 || purr && d<5.75f?2.7f:Mathf.Max(0,walk.stop-dt);
            float watch=Ease(walk.stop/.79f);
            float chat=r.chatFor>0?Ease(time/.9f)*(1-Ease((time-r.chatFor)/.84f)):0;
            float edge=Mathf.Min(walk.progress,walk.length-walk.progress);
            float pace=(1-watch)*(1-chat)*(walk.pause>0?0:.12f+.88f*Ease(edge/.92f));
            walk.speed=Damp(walk.speed,pace,8,dt);
            float step=walk.speed*r.pace*dt;
            walk.travel+=step;
            if (walk.pause>0)
            {
                walk.pause=Mathf.Max(0,walk.pause-dt*(1-watch));
                if (walk.pause<=0) walk.direction*=-1;
            }
            else
            {
                walk.progress=Mathf.Clamp(walk.progress+step*walk.direction,0,walk.length);
                if (walk.progress<=0 || walk.progress>=walk.length) walk.pause=1.8f;
            }
            var center=r.a+walk.forward*walk.progress;
            float yaw=Bearing(r.a,r.b)-(walk.direction<0?Mathf.PI:0)-(walk.pause>0?Mathf.PI*Ease((1.48f-walk.pause)/1.14f):0);
            float across=Vector3.Dot(p-center,walk.right),ahead=Vector3.Dot(p-center,walk.forward);
            for (int i=0;i<r.ids.Length;i++)
            {
                var actor=people[walk.first+i];
                float side=i==0 && paired?-1:1;
                float lane=side*(paired?.957f:.52f);
                float yield=Ease((4.9f-Mathf.Abs(ahead))*.41f)*Ease((1.62f-Mathf.Abs(across-lane))*1.1f);
                actor.avoid=Damp(actor.avoid,side*yield*(paired?.33f:.72f),4.1f,dt);
                float offset=lane+actor.avoid+.084f*Mathf.Sin(time*.78f+actor.style);
                float stagger=paired?side*(.185f+.128f*Mathf.Sin(time*.39f+actor.style)):0;
                actor.at=center+walk.right*offset+walk.forward*stagger;
                actor.walk=walk.travel;
                actor.speed=walk.speed;
                // A passing glance can precede a call. Stay in stride until
                // Hummer actually calls, and let each walker look in turn.
                float distance=Distance(actor.at,p);
                float glance=Ease((4.5f-distance)/2.8f)*Ease((2.03f-Mathf.Abs(Wrap(Bearing(actor.at,p)-yaw)))/.78f);
                float interest=Mathf.Max(.67f*glance,watch*Ease((10-distance)/3));
                actor.attention=Damp(actor.attention,interest,i==0?5.6f:4.1f,dt);
                actor.yaw=yaw;
            }
        }

        static bool Attend(Listener actor,float dt,Vector3 p,bool meow,bool purr)
        {
            float d=Distance(actor.at,p),turn=Mathf.Abs(Wrap(Bearing(actor.at,p)-actor.yaw));
            float notice,rate;
            if (actor.lawn)
            {
                actor.watch=(meow || purr) && d<8.5f?3.4f:Mathf.Max(0,actor.watch-dt);
                float watch=Ease((2.4f-turn)/.92f)*Mathf.Max(Ease((6.2f-d)/2.6f),Ease(actor.watch/.8f));
                actor.age=watch>.05f?actor.age+dt:0;
                notice=watch*Ease((actor.age-(actor.photo?.093f:.01f))/.24f);
                rate=10.8f;
            }
            else if (actor.tea)
            {
                if (meow && d<9 || purr && d<5.75f)
                {
                    if (actor.watch<=0) actor.since=actor.style==1?-.32f:0;
                    actor.watch=2.7f;
                }
                else actor.watch=Mathf.Max(0,actor.watch-dt);
                actor.since+=dt;
                notice=Ease((2.72f-turn)/.94f)*Mathf.Max(Ease((5.6f-d)/3.4f),Ease(actor.watch/.85f)*Ease(actor.since/.34f));
                rate=actor.style==1?4:6.2f;
            }
            else
            {
                notice=Ease((4.9f-d)/2.75f)*Ease((1.98f-turn)/.63f);
                rate=3.76f;
            }
            actor.attention=Damp(actor.attention,notice,rate,dt);
            return actor.photo && actor.attention>.32f && d<6.12f && turn<1.65f;
        }

        float Visible(Vector3 from,Vector3 to) => sight?.Target is CampusMotor motor
            ?motor.Sight(from,to,.015f,.01f):sight?.Invoke(from,to)??1;

        // Send a call down the nearest pair in earshot, with a short delay
        // between them. This ray is to the head, above desk height. The
        // reward ray and distance test below remain independent.
        void Alert(Vector3 p,bool calling)
        {
            float best=6.9f, next=best;
            Listener first=null, second=null;
            var from=p+Vector3.up*.48f;
            foreach (var a in people)
            {
                var delta=p-a.at;
                float d=Distance(p,a.at);
                if (d>=next||Mathf.Abs(delta.y)>2.7f)continue;
                if(a.person!=null&&a.person.seat!="chair"&&delta.x*Mathf.Sin(a.yaw)+delta.z*Mathf.Cos(a.yaw)<-.68f*d)continue;
                delta.y=0;
                var head=a.at+Vector3.up*(a.lawn?1.34f:a.person?.seat=="chair"?1.86f:2.28f);
                var ear=head+delta*(.32f/Mathf.Max(.32f,d));
                // A table can hide his paws without muffling a meow. Try
                // a second ray above the tabletop, still below door height.
                if(Visible(from,ear)<.98f &&
                    (inside==null||Visible(p+Vector3.up*1.95f,ear)<.98f))continue;
                if(d<best)
                {
                    second=first;next=best;
                    first=a;best=d;
                }
                else {second=a;next=d;}
            }
            first?.replyToCat?.Invoke("glance");
            if(next<best+2.6f)second?.replyToCat?.Invoke("follow");
            if(calling&&first!=null&&inside?.slug=="library"&&time>=quietUntil)
            {
                whisper=first.style==0?"“Shh, Hummer. Library voice.”":
                    first.style==4?"“You can stay. Just leave my page open.”":"“You did the reading, right?”";
                replyAt=time+.53f;
                quietUntil=time+6.5f;
            }
        }

        float sinceDraw;
        public void Step(float dt,Vector3 p,string action,float age,ref AdventureCombo.Context context,bool commitVisuals=true)
        {
            sinceDraw+=dt;
            time+=dt;
            if ((action=="meow" || action=="pounce") && (action!=lastAction || age<lastAge)) Alert(p,action=="meow");
            lastAge=age; lastAction=action;
            bool meow=action=="meow" && age<.72f,purr=action=="purr";
            foreach (var walk in walks) Stroll(walk,dt,p,meow,purr);
            bool photo=false;
            foreach (var actor in people)
                if (actor.person!=null && Attend(actor,dt,p,meow,purr)) photo=true;

            float nearest=5.75f;
            if(commitVisuals)cast.Begin();
            for (int i=0;i<people.Count;i++)
            {
                var a=people[i];
                float d=Distance(a.at,p);
                string seat=a.tea?"tea":a.person?.seat??"";
                if(commitVisuals)cast.Pose(i,time,sinceDraw,a.at,a.yaw,a.walk,a.speed,a.attention,p,false,0,seat);
                if (a.tea) d=Mathf.Max(0,d-.43f);
                if (d>=nearest || Mathf.Abs(p.y-a.at.y)>2.7f) continue;
                var eye=a.at+Vector3.up*(a.lawn?1.34f:2.11f);
                if (a.tea)
                {
                    var edge=p-a.at;
                    edge.y=0;
                    eye+=edge.normalized*.43f;
                }
                var from=p+Vector3.up*.48f;
                if (Visible(from,eye)<.98f) continue;
                context.near=true;
                if (a.attention<=.32f) continue;
                nearest=d;
                context.tea=a.tea;
                context.gathering=a.lawn && photo;
                context.heard=context.gathering?"lawn-photo":a.id;
                context.replyToCat=a.replyToCat;
            }
            if(commitVisuals){cast.End();sinceDraw=0;}
        }
    }
}
