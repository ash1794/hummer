using UnityEngine;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    internal sealed partial class CampusFriends
    {
        Cat homebound;
        Vector3 previousHome;
        float homeSpeed;

        // Come home on the resident's own obstacle-tested route. Use the
        // runner's actual pace and signed lead rather than elapsed time.
        // The last turn releases the companion to settle on the mat.
        float HomePace(Cat c,Vector3 player,float remaining)
        {
            if(c!=homebound)return Mathf.Max(c.profile.pace,6.4f);
            float lead=Distance(player,c.profile.seat)-remaining;
            if(remaining<19)return 10.8f;
            float stride=homeSpeed+1.28f*(6.7f-lead);
            return Mathf.Clamp(stride,c.profile.pace,11.65f);
        }

        // Chai lays out a safe line to the next friend. The first stop
        // invites a tag. After that, match the player's pace and wait if
        // Hummer wanders off to chase a butterfly or climb the garden wall.
        readonly Vector3[] run=new Vector3[32];
        int runEnd,runStep,guideTo;
        float watch,pace;
        Vector3 lastPlayer;
        AdventureTrail aisle;
        internal bool Tagged { get; private set; }
        internal bool Leading => cats[0].phase==Phase.Guide ||
            (cats[0].phase==Phase.Reply && runEnd>0);
        internal bool Waiting => Leading && watch>.28f;
        internal Vector3 GuidePosition => cats[0].at;

        bool PlanRun(Cat c,AdventureTrail trail,AdventureSave.Mark goal,Vector3 target,Vector3 player)
        {
            runEnd=runStep=0;
            lastPlayer=player;
            pace=watch=0;
            guideTo=goal.index;
            aisle=trail;
            run[0]=c.at;
            if(motor==null || Distance(c.at,target)<16) return false;
            for(int i=1;i<run.Length;i++)
            {
                Vector3 from=run[i-1];
                if(Distance(from,target)<8)break;
                Vector3 delta=trail.Next(from,target,goal)-from;
                delta.y=0;
                float length=delta.magnitude;
                if(length<.28f)break;
                var dir=delta/length;
                // Invite from the far side of Hummer's sightline first, even
                // on portrait screens where the next path leads off to one side.
                if(i==1)
                {
                    Vector3 forward=c.at-player;
                    forward.y=0;
                    if(forward.sqrMagnitude>.04f)
                        dir=Vector3.RotateTowards(forward.normalized,dir,.48f,0f);
                }
                var side=new Vector3(dir.z,0,-dir.x);
                float step=i==1?2.2f:Mathf.Min(7.8f,Mathf.Max(2.2f,Distance(from,target)-5.2f));
                var end=from+dir*Mathf.Min(length,step);
                // The call can come from either side of the paving. After
                // the invitation, cut across the player's line, ahead of him.
                // Starting every leg from Chai's home misses a distant caller.
                if (i==2)
                {
                    Vector3 lane=target-player;
                    lane.y=0;
                    var intercept=player+lane.normalized*6.65f;
                    if(Distance(intercept,from)>3 && trail.Visible(from,intercept))
                        end=intercept;
                }
                bool found=false;
                for(int j=0;j<3;j++)
                {
                    float offset=i<=2 || length<5 ? 0 : (i%2==1?1:-1)*(j==0?1.22f:j==1?-.66f:0);
                    var p=end+side*offset;
                    p.y=motor.BaseHeight(p.x,p.z);
                    if((i>1 && Distance(p,run[i-2])<.5f) || !trail.Visible(from,p) || Mathf.Abs(p.y-from.y)>.23f ||
                        motor.Height(p.x,p.z,float.PositiveInfinity,.34f)>p.y+.12f) continue;
                    run[i]=p;
                    found=true;
                    break;
                }
                if(!found)break;
                runEnd=i;
            }
            // Do not leave the player's route cache at the scout's last point.
            trail.Invalidate();
            // A dead end must never advertise a full chase.
            if(runEnd<2 || Distance(run[runEnd],target)>10)
            {
                runEnd=0;
                aisle=null;
                return false;
            }
            return true;
        }

        void Rejoin(Cat c,Vector3 player)
        {
            var road=c.profile.road;
            // Join a clear segment back to the amphitheatre directly.
            // At a blind corner fall back to the outgoing path in reverse.
            int back=runStep;
            Vector3 from=c.at,join=run[0];
            for(int i=3;i>=0;i--)
            {
                var p=Vector3.Lerp(run[0],road[0],i*.045f);
                p.y=motor.BaseHeight(p.x,p.z);
                if(aisle.Visible(from,p)) { join=p; back=-1; break; }
            }
            var path=new Vector3[road.Length+Mathf.Max(1,back+1)];
            if(back<0)path[0]=join;
            else for(int j=0;j<=back;j++)path[j]=run[back-j];
            road.CopyTo(path,path.Length-road.Length);
            Leave(c,player);
            c.path=path;
            runEnd=0;
            aisle=null;
        }

        float Guide(Cat c,Vector3 p,float range,float dt,bool call,int next)
        {
            c.age+=dt;
            Vector3 travel=p-lastPlayer;
            travel.y=0;
            pace=Damp(pace,Mathf.Min(9.25f,travel.magnitude/Mathf.Max(.001f,dt)),7,dt);
            lastPlayer=p;
            bool waiting=watch>0;
            if(next!=guideTo || range>23 || (waiting && runStep==runEnd &&
                (watch>12 || (watch>1.5f && range<5))))
            {
                Rejoin(c,p);
                return 0;
            }
            if(waiting)
            {
                watch+=dt;
                float yaw=Turn(c,Bearing(c.at,p),4.3f,dt);
                bool contact=range<2.55f && Mathf.Abs(c.at.y-p.y)<.7f && Clear(c.at,p);
                if(contact && !Tagged)Tagged=true;
                bool aimingForChai=Vector3.Dot(travel.normalized,(c.at-p).normalized)>.76f;
                bool movingOn=runStep<runEnd && pace>.65f && (Tagged || !aimingForChai) &&
                    (Distance(p,run[runStep+1])<6.3f || Vector3.Dot(p-c.at,(run[runStep+1]-c.at).normalized)>1.1f);
                if(runStep<runEnd && watch>.28f && (contact || movingOn ||
                   (Tagged && range<5.4f && pace>1.1f)))
                {
                    watch=0;
                    c.action="";
                    c.age=0;
                }
                else if(call && range<10 && c.action!="meow") { c.action="meow"; c.age=0; }
                else if(c.action=="meow" && c.age>1) { c.action=""; c.age=0; }
                else if(watch>1.7f && c.action=="" && range>3.6f) { c.action="sit"; c.age=0; }
                return yaw;
            }
            if(!Tagged && runStep>0 && range<2.55f && Mathf.Abs(c.at.y-p.y)<.7f && Clear(c.at,p))Tagged=true;
            var point=run[runStep+1];
            float left=Distance(c.at,point);
            float heading=Bearing(c.at,point);
            float turn=Turn(c,heading,5.8f,dt);
            bool passed=Vector3.Dot(p-c.at,point-c.at)>0;
            // Paws settle before a reversal. At a sprint he can race past a
            // marker, while a walking player always has time to catch up.
            // Move with the runner instead of braking at every routing node.
            // Lateral bounds keep both silhouettes in view during a sprint.
            bool stop=runStep+1==runEnd || (runStep==0 && pace<.65f) || (!passed && range>8);
            float lead=Mathf.Lerp(4.2f,7f,pace/9.25f);
            float max=passed?11.4f:Mathf.Clamp(pace+(lead-range)*1.7f,3.65f,10.8f);
            if(runStep==0)max=Mathf.Max(max,5.4f);
            float speed=(stop?Mathf.Min(max,Mathf.Sqrt(36*left)):max)
                *Mathf.Clamp01(1.5f-Mathf.Abs(Wrap(heading-c.yaw)));
            c.speed=Damp(c.speed,speed,10,dt);
            c.at=Vector3.MoveTowards(c.at,point,c.speed*dt);
            if(left<.04f)
            {
                c.at=point;
                runStep++;
                if(stop)
                {
                    watch=dt;
                    c.speed=c.age=0;
                }
            }
            return turn;
        }
    }
}
