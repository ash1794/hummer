using UnityEngine;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    internal sealed partial class CampusFriends
    {
        // Chai runs a little way down Hummer's actual route, stops, looks
        // back and darts ahead again when caught. The existing resident
        // plays every beat, including leaving for the group at sunset.
        readonly Vector3[] run=new Vector3[5];
        int runEnd,runStep,guideTo;
        float runTime,watch;
        AdventureTrail aisle;
        internal bool Tagged { get; private set; }
        internal bool Leading => cats[0].phase==Phase.Guide;
        internal bool Waiting => Leading && watch>.28f;
        internal Vector3 GuidePosition => cats[0].at;

        bool PlanRun(Cat c,AdventureTrail trail,AdventureSave.Mark goal,Vector3 target,Vector3 player)
        {
            runEnd=runStep=0;
            runTime=watch=0;
            guideTo=goal.index;
            aisle=trail;
            run[0]=c.at;
            if(motor==null || Distance(c.at,target)<16) return false;
            for(int i=1;i<run.Length;i++)
            {
                Vector3 from=run[i-1],delta=trail.Next(from,target,goal)-from;
                delta.y=0;
                float length=delta.magnitude;
                if(length<2.2f)break;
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
                var end=from+dir*Mathf.Min(length,i==1?2.2f:7.8f);
                bool found=false;
                for(int j=0;j<3;j++)
                {
                    float offset=i==1 ? 0 : (i%2==1?1:-1)*(j==0?1.22f:j==1?-.66f:0);
                    var p=end+side*offset;
                    p.y=motor.BaseHeight(p.x,p.z);
                    if(!trail.Visible(from,p) || Mathf.Abs(p.y-from.y)>.23f ||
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
            return runEnd>0;
        }

        void Rejoin(Cat c,Vector3 player)
        {
            // Rejoin the normal path on its first open segment. If the route
            // turned a blind corner, retrace just the verified outgoing legs.
            var road=c.profile.road;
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
            runTime+=dt;
            c.age+=dt;
            bool waiting=watch>0;
            if(next!=guideTo || runTime>26 || range>19 || (waiting && runStep==runEnd && watch>1.25f))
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
                if(runStep<runEnd && watch>.32f && (contact || Distance(p,run[runStep+1])<6.7f))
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
            float max=passed?10.1f:Mathf.Lerp(8.4f,4.3f,Mathf.InverseLerp(2,5,range));
            float speed=Mathf.Min(max,Mathf.Sqrt(32*left))*Mathf.Clamp01(1.2f-Mathf.Abs(Wrap(heading-c.yaw)));
            c.speed=Damp(c.speed,speed,10,dt);
            c.at=Vector3.MoveTowards(c.at,point,c.speed*dt);
            if(left<.04f)
            {
                c.at=point;
                runStep++;
                if(runStep==runEnd || (!passed && range>2.2f))
                {
                    watch=dt;
                    c.speed=c.age=0;
                }
            }
            return turn;
        }
    }
}
