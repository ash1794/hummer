using UnityEngine;
using static System.Math;

namespace Hummer.Game
{
    public sealed partial class CampusMotor
    {
        public float Height(float x, float z) => (float)FloorAt(-x, z);
        public float Height(float x, float z, float ceiling, float margin) => (float)FloorAt(-x, z, ceiling, margin);
        public float BaseHeight(float x, float z) => (float)BaseAt(-x, z);
        public float Sight(Vector3 a, Vector3 b) => (float)SightLine(-a.x, a.y, a.z, -b.x, b.y, b.z, .15, .15);

        public float Sight(Vector3 a, Vector3 b, float margin, float extra) =>
            (float)SightLine(-a.x, a.y, a.z, -b.x, b.y, b.z, margin, extra);

        // A centre ray can switch from clear to blocked in one tick when it
        // passes a corner. Give nearby wall faces a continuous angular footprint
        // so the arm can climb before it reaches the edge and unwind after it.
        public float FacadePitch(Vector3 point,Vector3 forward,Vector3 velocity,float narrow)
        {
            float desired=0;
            float far=1.82f+.31f*narrow;
            float search=far+Mathf.Min(3.3f,.49f*new Vector2(velocity.x,velocity.z).magnitude);
            float x=-point.x,z=point.z;
            float dx=forward.x,dz=-forward.z;
            void Sample(float a,float b)
            {
                float d2=a*a+b*b,dot=dx*a+dz*b;
                if(d2>search*search||d2<1e-5f)return;
                float angle=Mathf.Atan2(Mathf.Abs(a*dz-b*dx),dot)*Mathf.Rad2Deg;
                float range=Mathf.Sqrt(d2);
                float arm=Mathf.Max(Mathf.Min(36,35*(far-range)),36+185*(.63f-range));
                float closing=(b*velocity.z-a*velocity.x)/range;
                if(closing>0)
                {
                    float advance=Mathf.Clamp01(1-(range-.37f)/(.56f*closing));
                    arm=Mathf.Max(arm,78*advance);
                }
                float bound=Mathf.Min(78+2*narrow,arm)-angle*(.55f-.12f*narrow);
                desired=Mathf.Max(desired,bound);
            }
            // Closest point, two ends and two intermediate pairs. The maximum
            // of these continuous bounds stays continuous as each corner turns.
            void Edge(float normal,float lo,float hi,bool vertical)
            {
                if(Mathf.Abs(normal)>search)return;
                float near=Mathf.Clamp(0,lo,hi);
                void At(float t)
                {
                    if(vertical)Sample(normal,t);else Sample(t,normal);
                }
                At(near);
                if(near>lo){At(Mathf.Max(lo,near-.22f));At(Mathf.Max(lo,near-.57f));At(Mathf.Max(lo,near-1.23f));}
                if(near<hi){At(Mathf.Min(hi,near+.22f));At(Mathf.Min(hi,near+.57f));At(Mathf.Min(hi,near+1.23f));}
            }
            // The movement grid pads boxes by one unit. A running camera sees
            // farther than that, including the far side of a grid boundary.
            void Scan(CampusGround.Box[] boxes)
            {
                foreach(var box in boxes)
                {
                    if(box.H<point.y+.38f||box.Seat!=null)continue;
                    float l=(float)box.Left-x,r=(float)box.Right-x,f=(float)box.Front-z,b=(float)box.Back-z;
                    if(l>search||r< -search||f>search||b< -search)continue;
                    if(l>0||r<0)Edge(l>0?l:r,f,b,true);
                    if(f>0||b<0)Edge(f>0?f:b,l,r,false);
                }
            }
            var here=level.Near(x,z);
            var ahead=level.Near(x+dx*(search-1),z+dz*(search-1));
            Scan(here);
            if(!ReferenceEquals(here,ahead))Scan(ahead);
            return desired;
        }

        // Slide a wide lens away from a facade even when its centre ray is clear.
        // Unity's +X mirrors the exported plan. Use the same boxes as movement.
        public Vector3 WallOffset(Vector3 origin, Vector3 forward, Vector3 right, float aspect, float lens, float depth)
        {
            Vector3 move=Vector3.zero;
            float room=1;
            foreach(var b in level.Near(-origin.x,origin.z))
            {
                if(b.H<=origin.y-.24f)continue;
                float x=origin.x+Mathf.Clamp(-origin.x,(float)b.Left,(float)b.Right);
                float z=origin.z-Mathf.Clamp(origin.z,(float)b.Front,(float)b.Back);
                float d=Mathf.Sqrt(x*x+z*z);
                if(d>=1||d<.001f)continue;
                float height=Mathf.SmoothStep(0,1,Mathf.InverseLerp(-.24f,.36f,(float)b.H-origin.y));
                if(Max(b.Right-b.Left,b.Back-b.Front)<3.9)
                {
                    room=Mathf.Min(room,1-height*(1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(.22f,.92f,d))));
                    continue;
                }
                Vector3 normal=new Vector3(x,0,z)/d;
                float lateral=aspect*Vector3.Dot(right,normal),along=Vector3.Dot(forward,normal);
                float up=Vector3.Dot(Vector3.Cross(forward,right),normal);
                float gap=.35f+Mathf.Min(.65f,.87f*lens*Mathf.Sqrt(lateral*lateral+up*up));
                move+=normal*(height*Mathf.Max(0,gap-d)*(1-along*along));
            }
            return Vector3.ClampMagnitude(move*room,lens*depth*Mathf.Min(.83f,.52f*aspect));
        }

        // Return only the usable top. Backrests and higher furniture cut
        // into a cushion, and the landing radius can overhang its edges.
        public Rect ChairSupport()
        {
            if(!InRoom||!Grounded||y<=0)return default;
            var local=level.Near(x,z);
            foreach(var b in local)
            {
                if(b.Occupied||Abs(b.H-y)>.012||!b.Contains(x,z,.16))continue;
                double l=b.Left,r=b.Right,f=b.Front,k=b.Back,w=r-l,d=k-f;
                if(Max(w,d)>1.75||Max(w,d)<.54||Min(w,d)<.11)continue;
                foreach(var a in local)
                {
                    if(a.H<=y+.035||a.Left>=r||a.Right<=l||a.Front>=k||a.Back<=f)continue;
                    if(a.Front>=z)k=a.Front;
                    else if(a.Back<=z)f=a.Back;
                    else if(a.Left>=x)r=a.Left;
                    else if(a.Right<=x)l=a.Right;
                }
                if(Min(r-l,k-f)<.11)continue;
                // The lecture chair's sloping red crown only touches the
                // top of its box at the middle of the arc.
                if(Abs(w-.91)<.001&&Abs(d-.145)<.001)
                    return new Rect((float)(-b.X-.163),(float)(b.Z+.003),.326f,.056f);
                double dx=Min(.081,(r-l)*.23),dz=Min(.081,(k-f)*.23);
                return Rect.MinMaxRect((float)(dx-r),(float)(f+dz),(float)(-l-dx),(float)(k-dz));
            }
            return default;
        }

        private double BaseAt(double px, double pz) => InRoom ? 0 : map.Base(px, pz);
        private bool Water(double px, double pz, double pad = 0) => !InRoom && map.Water(px, pz, pad);
        private double FloorAt(double px, double pz, double ceiling = double.PositiveInfinity, double pad = .11)
        {
            double floor = BaseAt(px, pz);
            foreach (var b in level.Near(px, pz))
                if (b.H <= ceiling && b.H > floor && b.Contains(px, pz, pad)) floor = b.H;
            return floor;
        }

        private double SightLine(double ax, double ay, double az, double bx, double by, double bz, double pad, double extra)
        {
            int steps = (int)Ceiling(Hypot(bx - ax, bz - az) / .18);
            for (int i = 1; i <= steps; i++)
            {
                double k = (double)i / steps;
                if (FloorAt(Mix(ax, bx, k), Mix(az, bz, k), double.PositiveInfinity, pad) > Mix(ay, by, k) - extra)
                    return Max(.03, (i - 1.0) / steps);
            }
            return 1;
        }

        private bool Clear(CampusGround.Box[] local, double px, double pz, double ceiling)
        {
            foreach (var b in local)
                if ((b.H > ceiling || b.Occupied) && b.Contains(px, pz, radius - 1e-8)) return false;
            return true;
        }

        private void Glide(double dx, double dz, double dt)
        {
            double h = y + StepHeight, ox = x, oz = z, recovery = map.Trot * dt;
            bool tiers = !InRoom && map.NearStage(x, z);
            if (!tiers || BaseAt(x + dx, z) <= h) x = Clamp(x + dx, map.West + radius, map.East - radius);
            foreach (var b in level.Near(x, z))
                if (b.Seat == null && b.H > h && b.Contains(x, z, radius))
                    x = x < b.X ? b.Left - radius : b.Right + radius;
            if (!tiers || BaseAt(x, z + dz) <= h) z = Clamp(z + dz, map.North + radius, map.South - radius);
            var local = level.Near(x, z);
            foreach (var b in local)
                if (b.Seat == null && b.H > h && b.Contains(x, z, radius))
                    z = z < b.Z ? b.Front - radius : b.Back + radius;

            // Project the length of the shoulders and muzzle onto each face.
            // Contact can change during a turn even without translation.
            double ax = x, az = z, fx = Sin(yaw), fz = Cos(yaw);
            double front = Max(0, scale * (touch ? 1.11 : .97) - radius), rear = Max(0, scale * .94 - radius);
            foreach (var b in local)
            {
                if (b.H <= h && !b.Occupied) continue;
                double rail = b.Seat == null ? 0 : scale * (y >= b.Seat.H - .04 && b.Backrest ? .72 : .8);
                double ahead = rail > 0 ? rail : front, behind = rail > 0 ? rail : rear;
                double gap = b.Occupied ? radius + .012 : radius;
                double left = x - b.Left + gap + Max(fx * ahead, -fx * behind);
                double right = b.Right - x + gap + Max(-fx * ahead, fx * behind);
                double near = z - b.Front + gap + Max(fz * ahead, -fz * behind);
                double far = b.Back - z + gap + Max(-fz * ahead, fz * behind);
                double overlap = Min(Min(left, right), Min(near, far));
                if (overlap <= 0) continue;
                // Resolve waist contact immediately, then recover extra
                // clearance at a trot when descending beside a rail.
                if (overlap == left) x = Max(x - left, Min(b.Left - gap, ox - recovery));
                else if (overlap == right) x = Min(x + right, Max(b.Right + gap, ox + recovery));
                else if (overlap == near) z = Max(z - near, Min(b.Front - gap, oz - recovery));
                else z = Min(z + far, Max(b.Back + gap, oz + recovery));
            }

            // Keep a walk on the rim. A deliberate launch may cross the water.
            double pad = Max(radius, scale * .95);
            if ((touch || !launched) && Water(x, z, pad) &&
                (y <= map.Deck + .01 || FloorAt(x, z, h, radius + .001) <= map.Deck + .01))
            {
                double u = x - map.Pool.X, v = z - map.Pool.Z;
                if (map.WaterX - Abs(u) < map.WaterZ - Abs(v))
                {
                    double s = Sign(u);
                    x = map.Pool.X + s * Min(map.WaterX + pad, (ox - map.Pool.X) * s + recovery);
                }
                else
                {
                    double s = Sign(v);
                    z = map.Pool.Z + s * Min(map.WaterZ + pad, (oz - map.Pool.Z) * s + recovery);
                }
            }
            // A second solid may be closer than the nose correction allows.
            // Preserve both coordinates if possible, then the free axis.
            if ((x != ax || z != az) && !Clear(local, x, z, h))
            {
                if (Clear(local, ax, z, h)) x = ax;
                else if (Clear(local, x, az, h)) z = az;
                else if (Clear(local, ax, az, h)) { x = ax; z = az; }
                else if (Clear(local, ox, oz, h)) { x = ox; z = oz; }
            }
        }
    }
}
