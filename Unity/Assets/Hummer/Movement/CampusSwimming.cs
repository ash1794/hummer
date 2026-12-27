using static System.Math;

namespace Hummer.Game
{
    public sealed partial class CampusMotor
    {
        private sealed class Swim
        {
            internal double X, Z, ToX, ToZ, Yaw, Speed, ViaX, ViaZ, Age;
            internal bool Detour;
            internal string Phase = "splash";
        }
        private Swim swim;

        // Check both the swim and the entire pull-out. Start at the nearest
        // point on each edge, then search either side of rails and blocks.
        private Swim NearestDeck(double px, double pz, bool detour = true)
        {
            var pool = map.Pool;
            double best = double.PositiveInfinity;
            Swim route = null;
            for (int side = 0; side < 4; side++)
            {
                double nx = side < 2 ? (side == 0 ? -1 : 1) : 0;
                double nz = side >= 2 ? (side == 2 ? -1 : 1) : 0;
                double span = (nx != 0 ? map.WaterZ : map.WaterX) - .79;
                double along = nx != 0 ? pz - pool.Z : px - pool.X;
                double edgeX = pool.X + nx * map.WaterX, edgeZ = pool.Z + nz * map.WaterZ;
                if (Abs(nx * (edgeX - px) + nz * (edgeZ - pz)) >= best) continue;
                for (int i = 0; i <= 48; i++)
                {
                    double shift = ((i + 1) / 2) * (i % 2 == 1 ? .145 : -.145);
                    if (Abs(shift) > best + .79) break;
                    double cross = Clamp(along + shift, -span, span);
                    double ex = edgeX + Abs(nz) * cross, ez = edgeZ + Abs(nx) * cross;
                    double distance = Hypot(ex - px, ez - pz);
                    if (distance >= best) continue;
                    double toX = ex + .767 * nx, toZ = ez + .767 * nz;
                    if (FloorAt(toX, toZ, double.PositiveInfinity, .421) > map.Deck + .025 ||
                        FloorAt(ex, ez, double.PositiveInfinity, .421) > map.Deck + .025) continue;
                    double endX = ex - .321 * nx, endZ = ez - .321 * nz, h = map.Deck + .105;
                    if (SightLine(px, h, pz, endX, h, endZ, .243, 0) < 1) continue;
                    best = distance;
                    route = new Swim { X = endX, Z = endZ, ToX = toX, ToZ = toZ, Yaw = Atan2(nx, nz) };
                }
            }
            if (detour && best > Min(map.WaterX - Abs(px - pool.X), map.WaterZ - Abs(pz - pool.Z)) + 2.39)
            {
                double viaX = Clamp(px, pool.X - map.WaterX + 1.68, pool.X + map.WaterX - 1.68);
                double viaZ = Clamp(pz, pool.Z - map.WaterZ + 1.68, pool.Z + map.WaterZ - 1.68);
                var next = NearestDeck(viaX, viaZ, false);
                if (next != null)
                {
                    next.Detour = true; next.ViaX = viaX; next.ViaZ = viaZ;
                    return next;
                }
            }
            return route;
        }

        private void EnterWater()
        {
            swim = NearestDeck(x, z);
            if (swim == null) return;
            y = map.Pool.H;
            grab = null; vault = null; reading = null;
            held = launched = touch = false;
            vx = vz = vy = buffer = coyote = flight = yawRate = cancel = 0;
            Transition("");
            Splash = Landed = true;
        }

        private void SwimStep(double dt)
        {
            var s = swim;
            double dx = (s.Detour ? s.ViaX : s.X) - x, dz = (s.Detour ? s.ViaZ : s.Z) - z;
            double distance = Hypot(dx, dz);
            double heading = s.Phase != "climb" && (distance > .15 || s.Detour) ? Atan2(dx, dz) : s.Yaw;
            double error = Wrap(heading - yaw);
            yaw += Clamp(error * (1 - Exp(-10 * dt)), -6.45 * dt, 6.45 * dt);
            s.Age += dt;
            if (s.Phase == "splash")
            {
                if (s.Age >= .22) { s.Phase = "paddle"; s.Age = 0; }
            }
            else if (s.Phase == "paddle")
            {
                s.Speed = Toward(s.Speed, 1.96, 6.4, dt);
                double step = Min(distance, s.Speed * dt * (.58 + .42 * Cos(error)));
                if (distance > .001) { x += dx * step / distance; z += dz * step / distance; }
                if (s.Detour && distance <= step + .002) s.Detour = false;
                else if (distance <= step + .002 && s.Age > .21) { s.Phase = "climb"; s.Age = 0; }
            }
            else
            {
                double u = Unit(s.Age / .538), rise = Ease(Unit(u * 1.55));
                x = Mix(s.X, s.ToX, Ease(u)); z = Mix(s.Z, s.ToZ, Ease(u));
                y = Mix(map.Pool.H, map.Deck, rise) + .067 * Sin(PI * rise);
                if (u == 1) { touch = true; coyote = .108; swim = null; y = map.Deck; }
            }
        }
    }
}
