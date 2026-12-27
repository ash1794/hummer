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
