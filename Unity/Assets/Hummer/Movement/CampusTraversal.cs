using static System.Math;

namespace Hummer.Game
{
    public sealed partial class CampusMotor
    {
        private sealed class Vault
        {
            internal double X, Z, Height, FromX, FromZ, Yaw, FromYaw, Up, Duration, Delay;
        }
        private sealed class Approach
        {
            internal CampusGround.Box Box;
            internal double X, Z, Mx, Mz;
        }
        private sealed class Grip
        {
            internal double Px, Pz, Gx, Gz, Mx, Mz, Distance, Depth, Top;
            internal double FromX, FromY, FromZ, Angle, Normal, Recoil, X, Z, HangY;
            internal double? Lose;
            internal bool Success, Reading;
        }
        private Vault vault;
        private Approach reading;
        private Grip grab;
        private const double PushOff = .16, Drift = 1.06, DropTravel = PushOff + .42 * Drift;

        // Aim between the armrests. The score favors the closest reachable
        // portion of a seat that doesn't require crossing another obstacle.
        private Vault SeatAhead(double angle, bool pouncing, double charge = 0)
        {
            double fx = Sin(angle), fz = Cos(angle), reach = pouncing ? 4.45 : 3.05;
            Vault choice = null;
            double best = double.PositiveInfinity;
            foreach (var b in level.Seats)
            {
                if (b.H - y < .35 || b.H - y > 1.3) continue;
                double s = (x - b.X) * b.Nz - (z - b.Z) * b.Nx, t = (x - b.X) * b.Nx + (z - b.Z) * b.Nz;
                double along = fx * b.Nz - fz * b.Nx, across = fx * b.Nx + fz * b.Nz;
                double ds = Clamp(s, -map.SeatHalf, map.SeatHalf) - s, dt = Clamp(t, -map.SeatLip, map.SeatLip) - t;
                double gap = Hypot(ds, dt);
                if (gap > reach || ds * along + dt * across < .24 * gap) continue;
                double travel = Abs(across) > .13 ? Clamp(-t / across, 0, reach) : gap;
                double u = Clamp(s + along * travel, -map.LandingHalf, map.LandingHalf);
                double tx = b.X + b.Nz * u + b.Nx * map.LandingDepth;
                double tz = b.Z - b.Nx * u + b.Nz * map.LandingDepth;
                double distance = Hypot(tx - x, tz - z);
                double offset = Abs((tx - x) * fz - (tz - z) * fx);
                double score = distance + .6 * offset;
                if (distance > reach || offset > map.Arm || score >= best) continue;
                bool blocked = false;
                for (double step = .15; step < distance && !blocked; step += .15)
                {
                    double px = Mix(x, tx, step / distance), pz = Mix(z, tz, step / distance);
                    foreach (var box in level.Near(px, pz))
                    {
                        if (box.Seat == b || box.H <= y + .26) continue;
                        if (box.Contains(px, pz, radius)) { blocked = true; break; }
                    }
                }
                if (blocked) continue;
                double side = Abs(along) > .22 ? Sign(along) : s > 0 ? -1 : 1;
                double clearance = Max(t < map.Back ? 1.69 : Abs(s) > map.Arm - .26 ? 1.38 : 1.07,
                    .91 + .11 * distance);
                double peak = Mix(clearance, y + jumpHeight, charge);
                double up = Sqrt(2 * (peak - y) / gravity), down = Sqrt(2 * (peak - b.H) / gravity);
                choice = new Vault
                {
                    X = tx, Z = tz, Height = b.H, FromX = x, FromZ = z,
                    Yaw = Atan2(side * b.Nz, -side * b.Nx), FromYaw = yaw, Up = up, Duration = up + down,
                    Delay = gap < 1.3 ? (t < map.Back ? .29 : .18) : 0
                };
                best = score;
            }
            return choice;
        }

        private void VaultStep(double dt)
        {
            flight += dt;
            var v = vault;
            double t = Min(flight, v.Duration), u = t / v.Duration;
            double progress = Ease(Unit((u - v.Delay) / (1 - v.Delay)));
            x = Mix(v.FromX, v.X, progress); z = Mix(v.FromZ, v.Z, progress);
            y = launch + gravity * t * (v.Up - .5 * t);
            vy = gravity * (v.Up - t);
            yaw = v.FromYaw + Wrap(v.Yaw - v.FromYaw) * Ease(Unit((u - .17) / .69));
            if (phase == "rise" && vy <= 0) Transition("fall");
            if (t < v.Duration) return;
            y = v.Height; vx = vz = vy = yawRate = 0;
            touch = true; vault = null; cancel = .125;
            Transition("land");
        }

        // Only the library shelf assists takeoff. The actual paw reach,
        // face angle and overhead clearance still determine the catch.
        private Approach ReadingEdge()
        {
            if (InRoom || y > BaseAt(x, z) + .04) return null;
            const double inset = .478;
            foreach (var box in level.ReadingShelves)
            {
                double dx = Clamp(x, box.Left, box.Right) - x, dz = Clamp(z, box.Front, box.Back) - z;
                double gap = Hypot(dx, dz);
                if (gap < .01 || gap > map.Reach + 1e-6) continue;
                double mx = Abs(dx) > Abs(dz) ? Sign(dx) : 0, mz = mx != 0 ? 0 : Sign(dz);
                double px = mx != 0 ? (mx > 0 ? box.Left : box.Right) : Clamp(x, box.Left + inset, box.Right - inset);
                double pz = mz != 0 ? (mz > 0 ? box.Front : box.Back) : Clamp(z, box.Front + inset, box.Back - inset);
                if (SightLine(x, y + .28, z, px - mx * .354, y + .28, pz - mz * .354, radius, 0) < 1) continue;
                return new Approach { Box = box, Mx = mx, Mz = mz, X = px, Z = pz };
            }
            return null;
        }

        private double Charge() => Ease(Unit((age - Gather) / (FullGather - Gather)));

        private double JumpSpeed(double magnitude, double speed, double power)
        {
            if (reading != null || vault != null) return launchSpeed;
            const double metresPerUnit = .60;
            double stride = speed * Min(1, magnitude) / map.Sprint;
            double low = (.30 + .13 * stride + .10 * stride * stride) / metresPerUnit;
            return Sqrt(2 * gravity * Mix(low, jumpHeight, power));
        }

        private void GuideJump(double sub, double dt)
        {
            var edge = reading;
            Steer(sub, dt, edge.Mx, edge.Mz, 1, 0);
            if (phase == "gather") { vx = vz = 0; return; }
            double left = Max(.045, riseTime - flight + sub);
            double gap = (edge.X - x) * edge.Mx + (edge.Z - z) * edge.Mz;
            double normal = flight < .32 && gap < .415 ? (gap - .415) / .047 : Max(.3, (gap - .31) / left);
            vx = edge.Mx != 0 ? edge.Mx * normal : (edge.X - x) / left;
            vz = edge.Mz != 0 ? edge.Mz * normal : (edge.Z - z) / left;
        }

        private Grip Seek()
        {
            double fx = Sin(yaw), fz = Cos(yaw);
            Grip best = null;
            foreach (var box in level.Near(x, z))
            {
                if (box.Occupied || (reading != null && box != reading.Box)) continue;
                double height = box.H - y;
                if (height < .124 || height > scale * 2.10 || box.H < launch + 1.54 || box.H > CeilingHeight) continue;
                double px = Clamp(x, box.Left, box.Right), pz = Clamp(z, box.Front, box.Back);
                double dx = px - x, dz = pz - z, dist = Hypot(dx, dz);
                if (dist < .011 || dist > 1.05 * scale || (best != null && dist >= best.Distance)) continue;
                double mx = Abs(dx) > Abs(dz) ? Sign(dx) : 0, mz = mx != 0 ? 0 : Sign(dz);
                double approach = mx * fx + mz * fz;
                if (approach < .39 || vx * mx + vz * mz < .1) continue;
                double span = mx != 0 ? box.Back - box.Front : box.Right - box.Left;
                double depth = mx != 0 ? box.Right - box.Left : box.Back - box.Front;
                if (span < .58 || depth < .35) continue;
                double room = mx != 0 ? Min(z - box.Front, box.Back - z) : Min(x - box.Left, box.Right - x);
                if (room < -.04) continue;
                double above = FloorAt(px + mx * .24, pz + mz * .24, double.PositiveInfinity, .025);
                if (above > box.H + .2) continue;
                best = new Grip
                {
                    Px = px, Pz = pz, Gx = px + mx * .084 * scale, Gz = pz + mz * .084 * scale,
                    Mx = mx, Mz = mz, Distance = dist, Depth = depth, Top = box.H,
                    Success = approach > .68 && room >= .153 * scale && height <= scale * 1.68 && box.H - launch < jumpHeight + .60,
                    Reading = reading != null && box.Reading
                };
            }
            return best;
        }

        private double Recoil(Grip lip, double standoff)
        {
            double opening = double.PositiveInfinity;
            foreach (var b in level.Near(lip.Px, lip.Pz))
            {
                if (b.H <= BaseAt(lip.Px, lip.Pz) + .26) continue;
                if (lip.Mx != 0 ? lip.Pz < b.Front - radius || lip.Pz > b.Back + radius :
                    lip.Px < b.Left - radius || lip.Px > b.Right + radius) continue;
                double gap = lip.Mx > 0 ? lip.Px - b.Right : lip.Mx < 0 ? b.Left - lip.Px :
                    lip.Mz > 0 ? lip.Pz - b.Back : b.Front - lip.Pz;
                if (gap > 0) opening = Min(opening, gap);
            }
            return Unit((.53 * opening - standoff) / DropTravel);
        }

        private void Latch(Grip lip)
        {
            grab = lip; reading = null; buffer = 0;
            double standoff = scale * (lip.Success ? .824 : 1.04);
            lip.FromX = x; lip.FromZ = z; lip.FromY = y;
            lip.Angle = yaw; lip.Normal = Atan2(lip.Mx, lip.Mz);
            lip.Recoil = Recoil(lip, standoff);
            lip.X = lip.Px - lip.Mx * standoff; lip.Z = lip.Pz - lip.Mz * standoff;
            lip.HangY = lip.Top - scale * 1.51;
            vx = vz = vy = yawRate = 0;
            Transition("reach");
        }

        private void Climb(double ix, double iz)
        {
            var g = grab;
            double u;
            switch (phase)
            {
                case "reach":
                    u = Ease(Unit(age / .106));
                    yaw = g.Angle + Wrap(g.Normal - g.Angle) * u;
                    x = Mix(g.FromX, g.X, u); z = Mix(g.FromZ, g.Z, u);
                    y = Mix(g.FromY, g.Success ? g.HangY + .045 : g.FromY + .027, u);
                    if (age >= .106) Transition(g.Success ? "hang" : "slip");
                    break;
                case "hang":
                    y = g.HangY + .045 * (1 - Ease(Unit(age / .125)));
                    if (g.Mx * ix + g.Mz * iz < -.44) Transition("slip");
                    else if (!held && age >= .248) Transition("pull");
                    break;
                case "pull":
                    u = Unit(age / .328);
                    double rise = Ease(u), reach = scale * Mix(.908, .634, rise);
                    y = Mix(g.HangY, g.Top, rise);
                    x = g.Gx - g.Mx * reach; z = g.Gz - g.Mz * reach;
                    if (u == 1) Transition("crest");
                    break;
                case "crest":
                    u = Ease(Unit(age / .174));
                    double carry = Mix(-.55 * scale, Min(g.Depth * .5, 1.01 * scale), u);
                    x = g.Px + g.Mx * carry; z = g.Pz + g.Mz * carry;
                    y = Min(CeilingHeight, g.Top + Sin(PI * u) * .068);
                    if (age >= .174)
                    {
                        if (g.Reading) cancel = .24;
                        touch = true; grab = null; Transition("land");
                    }
                    break;
                case "slip":
                    u = Unit(age / .19);
                    g.Lose ??= y;
                    x = g.X - g.Mx * PushOff * u * g.Recoil; z = g.Z - g.Mz * PushOff * u * g.Recoil;
                    y = g.Lose.Value - .5 * gravity * age * age;
                    if (u == 1)
                    {
                        vy = -gravity * age; vx = -g.Mx * Drift * g.Recoil; vz = -g.Mz * Drift * g.Recoil;
                        cancel = .34; grab = null; Transition("fall");
                    }
                    break;
            }
        }
    }
}
