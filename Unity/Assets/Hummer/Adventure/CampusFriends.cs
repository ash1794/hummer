using System;
using System.Collections.Generic;
using UnityEngine;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    // Each invitation changes its own resident's state immediately. Their
    // individual reply, departure and trip to the stage keep playing while
    // Hummer wanders off. Only the costly rig update is distance culled.
    internal sealed partial class CampusFriends
    {
        enum Phase { Home,Reply,Guide,Descend,Trot,Stage }
        sealed class Cat
        {
            public Friend profile;
            public Transform root;
            public HummerRig rig;
            public Renderer shadow;
            public Phase phase;
            public Vector3 at,bound,plant;
            public bool spring;
            public Vector3[] path;
            public int step,idle,side;
            public string action="";
            public float age,limit,yaw,speed,wait,attention,cooldown,elapsed,drop;
            public bool seen,voiced;
            public float quiet;
            public readonly Queue<Clip> queue=new Queue<Clip>();
            public Clip[] call;
        }
        readonly AdventureData map;
        readonly CampusMotor motor;
        readonly Func<Vector3,Vector3,float> sight;
        readonly Cat[] cats;
        PitchBall ball;
        internal event Action<Vector3,int> Replied;
        internal event Action<Vector3,float> BallHit;
        internal Vector3? PlayTarget => ball?.InPlay==true?ball.Position:(Vector3?)null;
        internal void Dispose() => ball?.Dispose();

        public CampusFriends(Transform parent,AdventureData map,AdventureSave state,CampusMotor motor,Func<Vector3,Vector3,float> sight)
        {
            this.map=map; this.motor=motor; this.sight=sight;
            cats=new Cat[map.friends.Length];
            for (int i=0;i<cats.Length;i++)
            {
                var f=map.friends[i];
                var root=new GameObject(f.name).transform;
                root.SetParent(parent,false);
                root.localScale=Vector3.one*f.scale;
                var cat=new Cat {profile=f,root=root,at=f.at,yaw=f.yaw};
                cat.call=new[]{new Clip{action="",time=.87f+.07f*i},new Clip{action="meow",time=1.05f}};
                cats[i]=cat;
                if (state.friends.Contains(i)) Seat(cat);
            }
        }

        public void GroundWith(GameObject stamp)
        {
            // Clone just the quad. The mesh and material stay shared with
            // the player. Each rig writes its own four paw positions.
            foreach(var c in cats)
            {
                var quad=UnityEngine.Object.Instantiate(stamp,c.root,false);
                quad.transform.localRotation=Quaternion.Euler(90,0,0);
                quad.transform.localScale=new Vector3(.54f,1.13f,1);
                c.shadow=quad.GetComponent<Renderer>();
                c.shadow.shadowCastingMode=UnityEngine.Rendering.ShadowCastingMode.Off;
                quad.SetActive(true);
            }
        }

        static void Seat(Cat c)
        {
            c.spring=false;
            c.at=c.profile.seat;
            c.yaw=c.profile.angle;
            c.phase=Phase.Stage;
            c.path=null;
            c.action="sit";
            c.age=c.limit=c.speed=c.idle=0;
            c.queue.Clear();
        }
        public void Gather()
        {
            // Preserve each arrival and its heading. The fallback is for
            // shortcuts or an invitation order that left a resident in transit.
            foreach(var c in cats)if(c.phase!=Phase.Stage)Seat(c);
            homebound=null;
        }
        internal Vector3 PositionOf(int index) => cats[index].at;
        #if HUMMER_REVIEW
        internal bool AtMat(int index) => cats[index].phase==Phase.Stage;
        #endif

        // Nimbu reacts to the *line* of Hummer's launch. Pick the open
        // shoulder, coil, spring across the wicket and land alongside him.
        internal void Spring(int index,Vector3 player,float yaw)
        {
            var c=cats[index];
            if(c.phase!=Phase.Home)return;
            var along=new Vector3(Mathf.Sin(yaw),0,Mathf.Cos(yaw));
            var right=new Vector3(along.z,0,-along.x);
            var offset=c.at-player;
            float sign=Vector3.Dot(right,offset)<0?-1:1;
            var step=right*sign*1.63f+along*Mathf.Clamp(3.2f-Vector3.Dot(along,offset),-.81f,1.23f);
            var end=c.at+step;
            if(!Clear(c.at,end) || motor!=null && Mathf.Abs(motor.Height(end.x,end.z)-c.at.y)>.28f)return;
            c.spring=true;
            c.plant=c.at;
            c.bound=step;
            c.seen=true;
            c.wait=4;
            c.age=c.speed=0;
            c.action="pounce";c.limit=.56f;
            c.queue.Clear();
        }

        static float SpringStep(Cat c,float dt)
        {
            // Keep the feet still during anticipation and follow-through.
            // The paw-off interval matches the 0.56s take, including .09s
            // to turn into the perpendicular leap.
            float t=Mathf.Clamp01((c.age-.09f)/.39f);
            c.at=c.plant+c.bound*t;
            c.at.y=Mathf.Lerp(c.plant.y,c.profile.at.y,t)+1.23f*t*(1-t);
            return Turn(c,Mathf.Atan2(c.bound.x,c.bound.z),c.age<.14f?11.8f:4.5f,dt);
        }
        public bool Invite(int index,AdventureTrail trail,AdventureSave.Mark goal,Vector3 target,Vector3 player,bool final)
        {
            var c=cats[index];
            if (c.phase!=Phase.Home) return false;
            c.phase=Phase.Reply;
            if(final)
            {
                homebound=c;
                previousHome=player;
                homeSpeed=0;
            }
            if (index==0 && goal?.type=="cat" && PlanRun(c,trail,goal,target,player))
            {
                c.queue.Clear();
                c.action="meow";
                c.age=c.speed=0;
                c.limit=.56f;
                return true;
            }
            React(c,c.profile.answer);
            return false;
        }
        static void React(Cat c,Clip[] clips)
        {
            c.queue.Clear();
            foreach (var clip in clips) c.queue.Enqueue(clip);
            if (c.action!="roll" && c.action!="pounce") c.limit=0;
            else if (c.queue.Peek().action==c.action) c.queue.Dequeue();
        }
        static float Turn(Cat c,float target,float rate,float dt)
        {
            float d=Mathf.Clamp(Wrap(target-c.yaw),-rate*dt,rate*dt);
            c.yaw+=d;
            return -d/Mathf.Max(.001f,rate*dt);
        }
        void Approach(Cat c,Vector3 player,float range,float dt)
        {
            float gap=range-2.43f*c.profile.scale*.37f;
            var ahead=new Vector3(Mathf.Sin(c.yaw),0,Mathf.Cos(c.yaw));
            float alignment=Vector3.Dot(player-c.at,ahead)/Mathf.Max(range,.01f);
            float window=Mathf.Clamp01((c.age-.27f)/.28f)*Mathf.Clamp01((1.83f-c.age)/.43f);
            bool willing=range<4.2f && Mathf.Abs(player.y-c.at.y)<.35f && gap>.01f;
            float pace=willing?Mathf.Min(1.78f,4.8f*gap)*Mathf.Clamp01((alignment-.81f)/.17f)*window:0;
            c.speed=Damp(c.speed,pace,7.8f,dt);
            var step=c.at+ahead*Mathf.Min(Mathf.Max(0,gap),c.speed*dt);
            if (motor!=null && Mathf.Abs(motor.Height(step.x,step.z)-c.at.y)>.06f) c.speed=0;
            else c.at=step;
        }
        bool Clear(Vector3 a,Vector3 b)
        {
            var lift=Vector3.up*.26f;
            return sight==null || sight(a+lift,b+lift)>=1;
        }

        void Leave(Cat c,Vector3 player)
        {
            c.phase=Phase.Trot;
            c.speed=0;
            c.action="";
            c.age=0;
            c.step=0;
            c.path=c.side<0?c.profile.other:c.profile.road;
            // Keep the first few strides clear of Hummer's shoulder. All later
            // corners already use the original rounded path through the aisle.
            var step=c.path[0]-c.at;
            step.y=0;
            float length=step.magnitude;
            if (length<.1f) return;
            var direction=step/length;
            var right=new Vector3(direction.z,0,-direction.x);
            float ahead=Vector3.Dot(player-c.at,direction),side=Vector3.Dot(player-c.at,right);
            if (ahead<=.12f || ahead>=Mathf.Min(6,length) || Mathf.Abs(side)>=1.25f) return;
            for (int sign=1;sign>=-1;sign-=2)
            {
                var offset=right*(side+(side<0?1:-1)*sign*1.6f);
                var a=c.at+direction*Mathf.Max(.18f,ahead-.58f)+offset;
                var b=c.at+direction*Mathf.Min(length,ahead+.57f)+offset;
                if (!Clear(c.at,a) || !Clear(a,b) || !Clear(b,c.path[0])) continue;
                var road=new Vector3[c.path.Length+2];
                road[0]=a;
                road[1]=b;
                c.path.CopyTo(road,2);
                c.path=road;
                return;
            }
        }

        float Trot(Cat c,float dt,Vector3 player)
        {
            float heading=Bearing(c.at,c.path[c.step]);
            // Let the reply settle, then turn before accelerating.
            c.age+=dt;
            if (c.age<.16f) return 0;
            bool takingOff=c.age<.95f;
            float turning=Turn(c,heading,takingOff?4.7f:8.8f,dt);
            float angle=Mathf.Abs(Wrap(heading-c.yaw)),d=Distance(c.at,c.profile.seat);
            float cruise=homebound==null?c.profile.pace:HomePace(c,player,d);
            float pace=Mathf.Min(cruise,Mathf.Sqrt((homebound==null?13:30)*d))*Mathf.Clamp01((takingOff?1.1f:1.58f)-angle);
            c.speed=Damp(c.speed,pace,takingOff?6.4f:13,dt);
            float travel=c.speed*dt;
            while (travel>0)
            {
                var next=c.path[c.step];
                float gap=Distance(c.at,next);
                if (gap>travel) { c.at=Vector3.Lerp(c.at,next,travel/gap); break; }
                travel-=gap;
                c.at=next;
                if (++c.step==c.path.Length)
                {
                    c.phase=Phase.Stage;
                    c.path=null;
                    c.speed=c.idle=0;
                    c.action="";
                    c.age=0;
                    c.limit=.6f;
                    c.wait=1;
                    break;
                }
            }
            return turning;
        }
        float Descend(Cat c,float dt,Vector3 player)
        {
            float t=c.drop+=dt;
            var shelf=map.shelf;
            float heading=map.shelfYaw-Mathf.Atan2(1.19f*c.side,shelf.d/2);
            float turn=Turn(c,heading,5.7f,dt);
            float a=Mathf.Clamp01((t-.24f)/.634f),u=a*a*(2-a),fall=Mathf.Clamp01((t-.874f)/.599f);
            var local=new Vector3(-c.side*1.19f*(u+.47f*fall),0,shelf.d*.5f*u+1.69f*fall);
            c.at=shelf.at+Quaternion.Euler(0,map.shelfYaw*Mathf.Rad2Deg,0)*local;
            c.at.y=shelf.at.y*(1-fall*fall)+.56f*fall*(1-fall);
            c.speed=a>0?3.1f:0;
            if (fall>=1) Leave(c,player);
            return turn;
        }
        void Act(Cat c,Vector3 player)
        {
            c.spring=false;
            if (c.phase==Phase.Reply && c.queue.Count==0)
            {
                if (c==cats[0] && runEnd>0)
                {
                    c.phase=Phase.Guide;
                    c.age=c.speed=0;
                    c.action="";
                }
                else if (c.profile.ledge)
                {
                    c.phase=Phase.Descend;
                    c.action="";
                    c.age=c.drop=0;
                    c.side=player.x<c.at.x?-1:1;
                }
                else Leave(c,player);
                return;
            }
            var idle=c.phase==Phase.Stage?c.profile.rest:c.profile.idle;
            var clip=c.queue.Count>0?c.queue.Dequeue():idle[c.idle++%idle.Length];
            c.action=clip.action;
            c.age=0;
            c.limit=clip.time;
        }

        void Render(Cat c,float turn,float range)
        {
            bool visible=range<78;
            if (visible!=c.root.gameObject.activeSelf) c.root.gameObject.SetActive(visible);
            if (!visible) return;
            c.root.SetPositionAndRotation(c.at,Quaternion.Euler(0,c.yaw*Mathf.Rad2Deg,0));
            if (c.rig==null)
            {
                c.rig=HummerRig.Spawn(c.root);
                c.rig.Scarf(false,Color.white);
                var f=c.profile;
                c.rig.Colourway(f.variant,RGB(f.coat).linear,RGB(f.flank).linear,
                    RGB(f.ink).linear,RGB(f.bib).linear,RGB(f.iris).linear);
            }
            float scale=c.profile.scale*Ease((78-range)/10);
            if (c.root.localScale.x!=scale) c.root.localScale=Vector3.one*scale;
            if (range>=35 && c.elapsed<.084f) return;
            string pose=c.phase==Phase.Descend && c.drop>.874f?"fall":c.action;
            if(c.phase==Phase.Home && !c.spring && c.profile.action=="pounce" && range<5.6f &&
               c.action!="meow" && c.speed<.13f)pose="gather";
            // Above Hummer's top gear increase cadence with distance too.
            float gait=c.speed/9.25f;
            c.rig.Pose(pose,c.age,Mathf.Min(gait,1),turn,Mathf.Min(c.elapsed,.1f)*Mathf.Max(1,gait));
            if(c.shadow)
            {
                bool close=range<32;
                if(c.shadow.enabled!=close)c.shadow.enabled=close;
                if(close)
                {
                    float ground=motor!=null?motor.Height(c.at.x,c.at.z,c.at.y+.025f,.025f):c.at.y;
                    float lift=Mathf.Max(0,c.at.y-ground);
                    c.shadow.transform.localPosition=Vector3.up*((.008f-lift)/scale);
                    c.rig.Ground(c.shadow,lift);
                }
            }
            c.elapsed=0;
        }
        public void Step(float dt,Vector3 p,bool call,float endingTime,int next,bool commitVisuals=true,bool still=false)
        {
            if(homebound!=null && dt>0)
            {
                homeSpeed=Damp(homeSpeed,Mathf.Min(9.25f,Distance(p,previousHome)/dt),8,dt);
                previousHome=p;
                // Share the stretch for as long as the player stays. Once
                // Hummer gets up, let Miso join him on the way to the steps.
                if(homebound.phase==Phase.Reply && homebound.action=="roll" &&
                    homebound.age>1.25f && homeSpeed>1)
                {
                    homebound.queue.Clear();
                    Leave(homebound,p);
                }
            }
            foreach (var c in cats)
            {
                var f=c.profile;
                float range=Distance(p,c.at);
                bool stage=c.phase==Phase.Stage,ending=stage && endingTime>=0;
                c.attention=Mathf.Max(0,c.attention-dt);
                c.wait=Mathf.Max(0,c.wait-dt);
                c.cooldown=Mathf.Max(0,c.cooldown-dt);
                if (c.phase==Phase.Home)
                {
                    if (range>10) c.seen=false;
                    // Chai has time to greet a quiet visitor. Running past
                    // the lawn or calling first leaves that beat to Hummer.
                    c.quiet=still && range<5.6f && !call ? c.quiet+dt : 0;
                    if (call && range<10 && c.cooldown<=0)
                    {
                        React(c,c.call);
                        c.attention=4.4f; c.wait=14; c.cooldown=3.5f; c.seen=true;
                    }
                    else if (range<5.6f && !c.seen && c.wait<=0 && (c!=cats[0] || c.quiet>=.8f))
                    {
                        React(c,f.hello);
                        c.seen=true; c.attention=3; c.wait=17;
                    }
                }
                if (ending)
                {
                    c.action=endingTime>=f.sleep?(f.sprawl?"loaf":"nap"):"sit";
                    c.age=Mathf.Max(0,endingTime-f.sleep);
                    c.limit=3.2f;
                }
                else if (c.phase!=Phase.Guide && c.phase!=Phase.Trot && c.phase!=Phase.Descend && (c.age+=dt)>=c.limit) Act(c,p);
                bool watches=!ending && (c.phase==Phase.Reply || range<(stage?4:6.7f) || c.attention>0);
                float goal=stage?f.angle:watches && range>.68f?Bearing(c.at,p):f.yaw;
                float turning=c.spring?SpringStep(c,dt):c.phase==Phase.Guide?Guide(c,p,range,dt,call,next):c.phase==Phase.Trot?Trot(c,dt,p):c.phase==Phase.Descend?Descend(c,dt,p):
                    c.action=="roll" || c.action=="nap"?0:Turn(c,goal,watches?2.9f:1.3f,dt);
                if (f.approach && c.phase==Phase.Reply)
                {
                    if (c.action=="") Approach(c,p,range,dt);
                    else c.speed=0;
                }
                // After a missed play, trot back instead of snapping to
                // the pitch mark. The successful reply flows into the exit.
                if(c.phase==Phase.Home && !c.spring && f.action=="pounce" && Distance(c.at,f.at)>.01f)
                {
                    turning=Turn(c,Bearing(c.at,f.at),5.2f,dt);
                    c.speed=Mathf.Min(2.75f,Distance(c.at,f.at)*6);
                    c.at=Vector3.MoveTowards(c.at,f.at,c.speed*dt);
                }
                else if(c.phase==Phase.Home && f.action=="pounce")c.speed=0;
                if (c.phase!=Phase.Descend && !c.spring)
                {
                    float jump=c.action=="pounce" && (f.action!="pounce" || range>=5.6f)?Mathf.Clamp01((c.age-.12f)/.4f):0;
                    float floor=motor!=null?motor.Height(c.at.x,c.at.z):c.phase==Phase.Home?f.at.y:c.at.y;
                    c.at.y=floor+.83f*jump*(1-jump);
                }
                // Fire once as the resident opens its mouth, including
                // the short glance back before Chai leads the way. The
                // invitation receipt and the answer can be seconds apart.
                if(c.action!="meow" || c.age<.1f)c.voiced=false;
                else if(!c.voiced && c.age>=(c==cats[0] && c.phase!=Phase.Home?.28f:.14f))
                {
                    c.voiced=true;
                    if(!ending && range<10 && Clear(c.at,p))Replied?.Invoke(c.at,f.variant);
                }
                if(f.action=="pounce")
                {
                    if(ball==null && range<26 && c.phase==Phase.Home)
                        ball=new PitchBall(c.root.parent,c.shadow?c.shadow.gameObject:null);
                    if(ball!=null)
                    {
                        ball.Step(dt,f.at,p,c.phase==Phase.Home,c.spring?c.bound:Vector3.zero,commitVisuals);
                        if(ball.Impact>0 && !ending && Distance(ball.Position,p)<12 && Clear(ball.Position,p))
                            BallHit?.Invoke(ball.Position,ball.Impact);
                    }
                }
                c.elapsed+=dt;
                if(commitVisuals)Render(c,turning,range);
            }
        }
    }
}
