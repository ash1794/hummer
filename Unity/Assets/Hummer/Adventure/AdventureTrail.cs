using System;
using System.Collections.Generic;
using UnityEngine;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    // The baked walk grid is in original map order (east increases X).
    // Flood once per destination. Gold prints and the camera's next turn
    // share this route, including the final jumps onto garden walls.
    internal sealed class AdventureTrail
    {
        readonly AdventureData map;
        readonly Func<Vector3,Vector3,float> sight;
        readonly CampusMotor motor;
        readonly byte[] walk;
        readonly int[] cost,queue,dirs;
        readonly int width,height;
        readonly float size;
        readonly List<Vector3> route=new List<Vector3>(384);
        Vector3 last,next;
        bool valid,hasBearing,withinReach;
        int goal=-1;

        public AdventureTrail(AdventureData map,Func<Vector3,Vector3,float> sight,CampusMotor motor)
        {
            this.map=map; this.sight=sight; this.motor=motor;
            var grid=map.grid;
            width=grid.w;
            height=grid.h;
            size=grid.size;
            walk=Convert.FromBase64String(grid.cells);
            cost=new int[width*height];
            queue=new int[cost.Length];
            dirs=new[]{1,-1,width,-width};
        }
        public void Invalidate() { valid=hasBearing=false; }

        int Cell(Vector3 p) => Mathf.Clamp(Mathf.FloorToInt((-p.x-map.limit.west)/size+.5f),1,width-2)
            +width*Mathf.Clamp(Mathf.FloorToInt((p.z-map.limit.north)/size+.5f),1,height-2);
        Vector3 Point(int cell)
        {
            float x=-map.limit.west-(cell%width)*size,z=map.limit.north+(cell/width)*size;
            return new Vector3(x,motor?.BaseHeight(x,z)??0,z);
        }
        bool Open(int cell) => (walk[cell>>3] & 1<<(cell&7))!=0;
        void Flood(int end)
        {
            if (goal==end) return;
            goal=end;
            for (int i=0;i<cost.Length;i++) cost[i]=int.MaxValue;
            cost[goal]=0;
            queue[0]=goal;
            int tail=1;
            for (int head=0;head<tail;head++)
            {
                int at=queue[head];
                foreach (int step in dirs)
                {
                    int n=at+step;
                    if (cost[n]!=int.MaxValue || !Open(n)) continue;
                    cost[n]=cost[at]+1;
                    queue[tail++]=n;
                }
            }
        }
        int Start(Vector3 p)
        {
            int origin=Cell(p);
            if (cost[origin]!=int.MaxValue) return origin;
            int best=origin,x=origin%width;
            // Match navigatorFor. Allow shoulder width plus half a sight
            // sample. A drop from a perch can cross its support.
            const float margin=.1584f+.09f;
            bool raised=motor!=null && p.y>motor.BaseHeight(p.x,p.z)+.26f;
            float nearest=float.PositiveInfinity;
            for (int i=-6;i<=6;i++) for (int j=-6;j<=6;j++)
            {
                int n=origin+i+j*width;
                if (i+x<0 || i+x>=width || n<0 || n>=cost.Length || cost[n]==int.MaxValue) continue;
                float d=i*i+j*j+.9f*cost[n];
                if (d>=nearest) continue;
                var point=Point(n);
                if (raised?AisleClear(p,point):Visible(p,point,margin)) { nearest=d; best=n; }
            }
            return best;
        }
        // Match aisleClear in physics.js. An eye ray can skim over a riser
        // or miss its outside corner. Sweep the shoulders at foot height.
        bool AisleClear(Vector3 p,Vector3 q)
        {
            float dx=q.x-p.x,dz=q.z-p.z;
            if (motor==null || Mathf.Abs(p.x-map.stage.x)>Mathf.Abs(dx)+14*map.plan ||
                Mathf.Abs(p.z-map.stage.z)>Mathf.Abs(dz)+13*map.plan) return true;
            float len=Distance(p,q),n=Mathf.Ceil(len/.16f);
            float footing=motor.BaseHeight(p.x,p.z);
            for (float i=1f/16;i<=n;i+=Mathf.Min(i,1))
            {
                float t=i/n,u=p.x+t*dx,v=p.z+t*dz,r=Mathf.Min(.34f/len,t*.32f);
                float y=motor.BaseHeight(u,v);
                if (y>footing+.26f || motor.BaseHeight(u-dz*r,v+dx*r)>footing+.26f ||
                    motor.BaseHeight(u+dz*r,v-dx*r)>footing+.26f) return false;
                footing=y;
            }
            return true;
        }
        internal bool Visible(Vector3 p,Vector3 q,float margin=.325f)
        {
            var lift=new Vector3(0,.48f,0);
            float visible=motor!=null?motor.Sight(p+lift,q+lift,margin,.06f):sight?.Invoke(p+lift,q+lift)??1;
            if (visible<1)
            {
                // The paw margin can be tighter than the walking grid at a wall.
                // Allow up to one stride to leave it before testing full clearance.
                if (motor==null || motor.Height(p.x,p.z,float.PositiveInfinity,.325f)<=p.y+.42f) return false;
                var edge=Vector3.Lerp(p,q,Mathf.Min(1,2.8f/Mathf.Max(.001f,Distance(p,q))))+lift;
                if (motor.Sight(p+lift,edge,.1584f,.06f)<1 || motor.Sight(edge,q+lift,.325f,.06f)<1) return false;
            }
            if (!AisleClear(p,q)) return false;
            var pool=map.pool;
            if (pool.Contains(p) || pool.Contains(q)) return true;
            if (Mathf.Abs(pool.at.x-p.x)>Mathf.Abs(q.x-p.x)+pool.w*.5f ||
                Mathf.Abs(pool.at.z-p.z)>Mathf.Abs(q.z-p.z)+pool.d*.5f) return true;
            int samples=Mathf.CeilToInt(Distance(p,q)/.56f);
            for (int i=1;i<samples;i++)
                if (pool.Contains(Vector3.Lerp(p,q,(float)i/samples),-.8f)) return false;
            return true;
        }

        // A ray to a cat two units below the lawn intersects the ground
        // on the way down. Sweep at paw height over the actual slope. Only
        // the guide may use this shortcut. Greetings still require sight.
        bool DownToField(Vector3 p,Vector3 q)
        {
            if(motor==null || !map.field.Contains(q) || q.y>-.1f || p.y-q.y<.35f ||
               Mathf.Abs(p.y-motor.BaseHeight(p.x,p.z))>.05f)return false;
            int n=Mathf.CeilToInt(Distance(p,q)/.175f);
            float lastFloor=p.y;
            for(int i=1;i<=n;i++)
            {
                var at=Vector3.Lerp(p,q,(float)i/n);
                float floor=motor.BaseHeight(at.x,at.z);
                if(Mathf.Abs(floor-lastFloor)>.16f || map.pool.Contains(at) ||
                   motor.Height(at.x,at.z,float.PositiveInfinity,.325f)>floor+.035f)return false;
                lastFloor=floor;
            }
            return Mathf.Abs(lastFloor-q.y)<.05f;
        }

        // A lamp can leave a gap wider than a cat but narrower than the
        // grid. First leave that gap at paw width, then resume the flooded
        // route. Otherwise Walk would append the destination through a wall.
        int LeaveGap(Vector3 p, int origin)
        {
            int best=origin;
            var via=p;
            float bestCost=float.PositiveInfinity;
            var lift=Vector3.up*.48f;
            for(int i=0;i<8;i++)
            {
                float angle=i*Mathf.PI*.25f;
                var q=p+new Vector3(Mathf.Sin(angle),0,Mathf.Cos(angle))*size;
                q.y=motor.BaseHeight(q.x,q.z);
                if(motor.Sight(p+lift,q+lift,.1583f,.06f)<1 || !AisleClear(p,q) ||
                   map.pool.Contains(q) || Mathf.Abs(q.y-p.y)>.26f)continue;
                int cell=Start(q);
                if(cost[cell]==int.MaxValue)continue;
                var grid=Point(cell);
                float remaining=Distance(q,grid)+size*cost[cell];
                if(remaining>=bestCost || !Visible(q,grid))continue;
                bestCost=remaining;
                via=q;
                best=cell;
            }
            if(best!=origin)route.Add(via);
            return best;
        }

        void Walk(Vector3 p,Vector3 approach)
        {
            Flood(Cell(approach));
            int at=Start(p);
            if(motor!=null && cost[at]==int.MaxValue)at=LeaveGap(p,at);
            for (int j=0;j<cost.Length && cost[at]!=int.MaxValue && cost[at]>0;j++)
            {
                route.Add(Point(at));
                int best=at;
                float shortest=float.PositiveInfinity;
                foreach (int step in dirs)
                {
                    int n=at+step;
                    if (cost[n]>=cost[at]) continue;
                    // Both neighbours use the same grid. Compare horizontal
                    // distance without sampling the ground for rejected cells.
                    float dx=-map.limit.west-(n%width)*size-approach.x;
                    float dz=map.limit.north+(n/width)*size-approach.z;
                    float d=dx*dx+dz*dz;
                    if (d<shortest) { shortest=d; best=n; }
                }
                if (best==at) break;
                at=best;
            }
            route.Add(approach);
        }

        // The approach node is behind a cat already at the bricks. Cross
        // the grab boundary immediately even for a sub-stride movement.
        bool AtEdge(Vector3 p,AdventureSave.Mark mark) =>
            mark.type=="cat" && map.friends[mark.index].ledge && map.shelf.Gap(p)<=map.reach+.00001f;
        bool Stale(Vector3 p,AdventureSave.Mark mark,float stepSquared) =>
            !valid || (p-last).sqrMagnitude>stepSquared || withinReach!=AtEdge(p,mark);

        void Build(Vector3 p,Vector3 target,AdventureSave.Mark mark)
        {
            valid=true;
            withinReach=AtEdge(p,mark);
            hasBearing=false;
            last=p;
            route.Clear();
            route.Add(p);
            if (mark.type=="cat" && map.friends[mark.index].ledge)
            {
                if (!withinReach && (Mathf.Abs(p.y-target.y)>=.08f || Distance(p,target)>=3.6f))
                    Walk(p,map.friends[mark.index].foot);
                route.Add(target);
            }
            else if (mark.type=="perch")
            {
                int first=mark.index,on=map.PerchAt(p);
                while (first>0 && Distance(map.perches[first].at,map.perches[first-1].at)<5) first--;
                if (on>=first && on<mark.index) first=on;
                else if (on>mark.index && Distance(p,target)<5) { route.Add(target); return; }
                else Walk(p,map.perches[first].at);
                for (int i=first+1;i<=mark.index;i++) route.Add(map.perches[i].at);
            }
            // Keep the prints, the look key and Chai on the same line
            // across open ground. Shelves and stepped climbs keep their approach.
            else if (motor!=null && mark.type=="cat" && (Visible(p,target) || DownToField(p,target))) route.Add(target);
            else Walk(p,target);
        }

        public IReadOnlyList<Vector3> Path(Vector3 p,Vector3 target,AdventureSave.Mark mark)
        {
            if (Stale(p,mark,.52f)) Build(p,target,mark);
            return route;
        }
        public Vector3 Next(Vector3 p,Vector3 target,AdventureSave.Mark mark)
        {
            if (Stale(p,mark,.03f)) Build(p,target,mark);
            if (hasBearing) return next;
            hasBearing=true;
            if ((mark.type=="cat" && route.Count==2 && motor!=null && !map.friends[mark.index].ledge) ||
                Visible(p,target)) return next=target;
            // Preserve a short first stride when the next cell is hidden.
            next=route.Count>1?route[1]:target;
            for (int i=2;i<route.Count;i++)
            {
                var point=route[i];
                float distance=Distance(p,point);
                if (distance>22) break;
                if (distance>=.68f && Visible(p,point)) next=point;
            }
            return next;
        }
    }
}
