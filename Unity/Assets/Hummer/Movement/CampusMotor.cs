using System;
using UnityEngine;
using static System.Math;

namespace Hummer.Game
{
    // Positions are in the original simulation units. Keep contact tests in
    // double precision and reflect X and yaw exactly once at the Unity boundary.
    // The caller owns time, input and rig scale. No Rigidbody or Unity gravity.
    public sealed partial class CampusMotor
    {
        private const double Gather = .083, FullGather = .333;
        private static CampusGround shared;
        private readonly Transform player;
        private readonly CampusGround map;
        private CampusGround.Level level;
        private readonly double gravity, jumpHeight, launchSpeed, riseTime, scale, radius;
        private double x, y, z, yaw, vx, vy, vz, launch, flight, arcTime, age, cancel, coyote, buffer;
        private double yawRate, pivotX, pivotZ, turn, pace, motionAge;
        private bool held, launched, touch;
        private string phase = "", motion = "";

        public float Speed => (float)pace;
        // The signed body turn drives the original rig, independent of the
        // reflected Unity transform. 1 is a 10.65 radian/s turn in +web X.
        public float Turn => (float)turn;
        public bool Grounded => touch;
        public bool Jumping => !touch && swim == null;
        public bool Moving => pace > .01;
        public bool Hanging => phase == "hang";
        public bool Swimming => swim != null;
        public bool Landed { get; private set; }
        public bool Caught { get; private set; }
        public bool Missed { get; private set; }
        public bool Splash { get; private set; }
        public string Motion => motion;
        // The last 40% of the sampled preparation is the upward drive.
        // Hold the loaded hocks, with the forepaws still on the ground.
        // The first sample of rise carries the release into the push.
        public float MotionAge => phase switch
        {
            "gather" => (float)(Gather * .59 * Unit(age / .20)),
            "rise" => (float)Gather + (float)riseTime * PhaseProgress,
            "fall" => (float)riseTime * PhaseProgress,
            _ => (float)motionAge
        };
        public string Phase => phase;
        public float PhaseAge => (float)age;
        public float PhaseProgress
        {
            get
            {
                if (vault != null)
                    return (float)Unit(phase == "rise" ? flight / vault.Up :
                        (flight - vault.Up) / (vault.Duration - vault.Up));
                if (phase == "gather") return (float)(.68 * Unit(age / Gather) + .32 * Charge());
                double duration = phase switch
                {
                    "rise" => arcTime, "reach" => .106,
                    "hang" => .248, "pull" => .328, "crest" => .174, "slip" => .19,
                    "fall" => arcTime, "land" => .215, "pounce" => .56, _ => 0
                };
                return duration > 0 ? (float)Unit((phase == "rise" ? flight : age) / duration) : 0;
            }
        }
        public bool InRoom => level.Indoor;
        public Vector3 RoomExit => new Vector3(0, 0, 13.42f);

        private static double Clamp(double n, double a, double b) => Min(b, Max(a, n));
        private static double Unit(double n) => Clamp(n, 0, 1);
        private static double Ease(double u) => u * u * (3 - 2 * u);
        private static double Mix(double a, double b, double t) => a + (b - a) * t;
        private static double Toward(double a, double b, double speed, double dt) => Mix(a, b, 1 - Exp(-speed * dt));
        private static double Hypot(double a, double b) => Sqrt(a * a + b * b);
        private static double Wrap(double a) => Atan2(Sin(a), Cos(a));
        private double CeilingHeight => level.Indoor ? 5.35 : double.PositiveInfinity;
        private double StepHeight => touch ? .26 : .035;

        private static CampusGround Load()
        {
            if (shared != null) return shared;
            var asset = Resources.Load<TextAsset>("CampusGround");
            if (asset == null) throw new InvalidOperationException("Missing CampusGround.bytes. Run Unity/Export/ground.mjs.");
            return shared = new CampusGround(asset.bytes);
        }

        public CampusMotor(Transform player) : this(Load())
        {
            if (player == null) throw new ArgumentNullException(nameof(player));
            this.player = player;
            Reset(player.position, player.eulerAngles.y * Mathf.Deg2Rad);
        }

        private CampusMotor(CampusGround ground)
        {
            map = ground; level = ground.Levels[0];
            gravity = map.Gravity; jumpHeight = map.JumpHeight; scale = map.Scale; radius = map.Radius;
            launchSpeed = Sqrt(2 * gravity * jumpHeight); riseTime = launchSpeed / gravity;
        }

        private Vector3 Position => new Vector3((float)-x, (float)y, (float)z);
        private float Heading => (float)-yaw;
        private void Publish()
        {
            if (!ReferenceEquals(player, null))
                player.SetPositionAndRotation(Position, new Quaternion(0, (float)Sin(-.5 * yaw), 0, (float)Cos(.5 * yaw)));
        }

        public void EnterRoom(string slug)
        {
            foreach (var room in map.Levels)
            {
                if (!room.Indoor || room.Slug != slug) continue;
                level = room;
                Place(0, 9.53, PI);
                return;
            }
            throw new ArgumentException("Unknown campus room.", nameof(slug));
        }

        public void ExitRoom()
        {
            if (!InRoom) return;
            var room = level;
            level = map.Levels[0];
            Place(room.OutsideX, room.OutsideZ, room.OutsideYaw);
        }

        // Saved positions are snapped to their actual supporting surface.
        public void Reset(Vector3 worldPosition, float yawRadians) => Place(-worldPosition.x, worldPosition.z, -yawRadians);

        private void Place(double px, double pz, double angle)
        {
            x = px; z = pz; yaw = angle; y = FloorAt(x, z, CeilingHeight);
            // A save can predate an occupied chair. Preserve adjacent spare
            // stools, moving only a start already inside an occupied footprint.
            double pad = radius + .012;
            foreach (var box in level.Near(px, pz))
            {
                if (!box.Occupied || !box.Contains(px, pz, pad)) continue;
                bool found = false;
                for (int i = 1; i <= 30 && !found; i++)
                for (int j = 0; j < 24; j++)
                {
                    double a = angle + j * PI / 12, u = px + i * .09 * Sin(a), v = pz + i * .09 * Cos(a);
                    double floor = BaseAt(u, v);
                    if (FloorAt(u, v, CeilingHeight, Max(pad, 1.11 * scale + .014)) > floor + .03) continue;
                    x = u; y = floor; z = v; found = true; break;
                }
                break;
            }
            vx = vz = vy = buffer = age = flight = cancel = yawRate = pivotX = pivotZ = 0;
            grab = null; vault = null; swim = null; reading = null;
            held = launched = false; phase = motion = ""; touch = true; coyote = .105; launch = y; arcTime = riseTime;
            motionAge = pace = turn = 0;
            if (Water(x, z) && y <= map.Deck + .01) EnterWater();
            ClearEvents();
            Publish();
        }

        private void ClearEvents() => Landed = Caught = Missed = Splash = false;
        private void Transition(string next)
        {
            phase = next; age = 0;
            if (next == "hang") Caught = true;
            if (next == "slip") Missed = true;
            if (next == "land") Landed = true;
            string clip = next switch
            {
                "gather" or "rise" => "jump", "reach" or "hang" => "catch",
                "pull" or "crest" => "climb", "slip" or "fall" => "fall", "land" => "land", _ => ""
            };
            if (motion != clip) { motion = clip; motionAge = 0; }
        }

        public void Jump(bool held = false)
        {
            if (Swimming) return;
            this.held = held;
            if (grab == null) buffer = .16;
        }
        public void ReleaseJump() => held = false;
        public void CancelJump()
        {
            held = false;
            buffer = 0;
            if (phase != "gather") return;
            reading = null;
            Transition(touch ? "" : "fall");
        }
        public bool Pounce() => Pounce(Vector2.zero);
        internal const float PounceTurn=.24f, PouncePaw=.24f, PounceLimit=8.95f;
        internal bool Pounce(Vector2 aim)
        {
            if (Swimming || !touch || phase == "gather") return false;
            launched = true; yawRate = 0;
            vault = SeatAhead(yaw, true);
            double speed=8.1;
            if (vault==null && aim.sqrMagnitude>.01f)
            {
                // Steer at most fourteen degrees, once at push-off. No
                // correction in flight or snapping the root at contact.
                double angle=Wrap(Atan2(-aim.x,aim.y)-yaw);
                yaw+=Clamp(angle,-PounceTurn,PounceTurn);
                speed=Clamp((aim.magnitude-PouncePaw)/(2*Sqrt(.96/gravity)),3.2,PounceLimit);
            }
            vx = Sin(yaw) * speed; vz = Cos(yaw) * speed; vy = Sqrt(gravity * .96);
            touch = false; launch = y; coyote = buffer = flight = 0;
            Transition(vault != null ? "rise" : "pounce");
            return true;
        }

        // Walk the arc traced by the paws. At low speed the planted hind
        // foot carries the pivot. Sprinting widens the turn and sheds speed.
        private void Steer(double sub, double dt, double ix, double iz, double magnitude, double speed)
        {
            double angle = yaw, velocity = Hypot(vx, vz);
            bool active = magnitude > .05, turning = touch && phase != "gather";
            double error = active ? Wrap(Atan2(ix, iz) - angle) : 0;
            if (Abs(error) > PI - .003 && Abs(yawRate) > .1) error = Sign(yawRate) * Abs(error);
            double stride = Unit(velocity / map.Sprint), previous = yawRate;
            double boost = (speed - map.Trot) / (map.Sprint - map.Trot);
            double limitYaw = turning ? 10.65 - 4.38 * stride : 11.9;
            double runningRate = Toward(previous, Clamp(error * 15.3, -limitYaw, limitYaw), active ? 29 : 42, sub);
            if (turning && active && boost < 1)
            {
                double remaining = Max(0, Abs(error) - .5 * sub * previous * Sign(error));
                double brakingPower = 64 * (1 + .3 * (1 - Tanh(2 * Abs(error))));
                double braking = Min(Sqrt(2 * brakingPower * remaining), 70 * remaining);
                double target = Sign(error) * 7.63 * Tanh(.88 * braking / 7.63);
                double walkingRate = Clamp(target, previous - brakingPower * sub, previous + brakingPower * sub);
                yawRate = Mix(walkingRate, runningRate, boost);
            }
            else yawRate = runningRate;
            double bend = (previous + yawRate) * .5 * sub;
            if (active && bend * error >= 0 && (Abs(bend) >= Abs(error) || Abs(error) < .0016))
            {
                bend = error; yawRate = 0;
            }
            turn += bend / Max(dt, .0001) / 10.65;
            yaw = angle + bend;
            if (!active && velocity < .018) { vx = vz = 0; return; }
            if (!turning)
            {
                double response = touch ? 18 : active ? 5.6 : 2.2;
                double amount = phase == "gather" ? (age < Gather ? .34 : 0) : 1;
                vx = Toward(vx, speed * ix * amount, response, sub);
                vz = Toward(vz, speed * iz * amount, response, sub);
                return;
            }
            if (!active) { vx = Toward(vx, 0, 18, sub); vz = Toward(vz, 0, 18, sub); return; }
            double alignment = .5 + .5 * Cos(error);
            double bendSpeed = Mix(.066 + .934 * Pow(alignment, 2.7), .176 + .824 * alignment, boost);
            double wanted = speed * Min(magnitude, 1) * bendSpeed;
            double acceleration = 18 + 14 * (1 - alignment) * (1 - boost);
            double forward = Toward(velocity, wanted, acceleration, sub);
            double mid = angle + .5 * bend;
            vx = Sin(mid) * forward; vz = Cos(mid) * forward;
            double pivot = scale * .31 * (1 - stride) * (1 - stride);
            pivotX = pivot * (Sin(yaw) - Sin(angle)); pivotZ = pivot * (Cos(yaw) - Cos(angle));
        }

        public void Step(float dt, Vector2 input, bool sprint, float sprintAmount = -1)
        {
            ClearEvents();
            if (!(dt > 0)) return;
            // A single-precision 1/60 is just above 2/120. Recover the fixed
            // fraction before ceil or each tick would take three substeps.
            double ticks = (double)dt * 120;
            if (Abs(ticks - Round(ticks)) < .000001 && ticks >= .5) ticks = Round(ticks);
            int steps = Max(1, (int)Ceiling(ticks));
            double delta = ticks / 120, sub = delta / steps;
            double ix = -input.x, iz = input.y, mag = Hypot(ix, iz);
            if (mag > 1) { ix /= mag; iz /= mag; }
            if (touch && buffer <= 0 && phase != "gather" && mag > .05 && y > 0)
            {
                foreach (var b in level.Near(x, z))
                {
                    if (!b.Board || y != b.H || x < b.Left || x > b.Right || z < b.Front || z > b.Back) continue;
                    double inward = Min(0, b.Seat.Nx * ix + b.Seat.Nz * iz);
                    ix -= b.Seat.Nx * inward; iz -= b.Seat.Nz * inward; mag = Hypot(ix, iz);
                    break;
                }
            }
            double speed = sprintAmount >= 0 ? Mix(map.Trot, map.Sprint, Unit(sprintAmount)) :
                           sprint ? map.Sprint : map.Trot, travelled = 0;
            turn = 0;
            for (int i = 0; i < steps; i++)
            {
                age += sub; motionAge += sub;
                double ox = x, oz = z;
                if (swim != null) { SwimStep(sub); travelled += Hypot(x - ox, z - oz); continue; }
                if (grab != null) { Climb(ix, iz); continue; }
                if (vault != null) { VaultStep(sub); continue; }
                if (phase == "land" && age > .215) Transition("");
                cancel = Max(0, cancel - sub);
                coyote = touch ? .108 : coyote - sub;
                if (buffer > 0 && coyote > 0 && phase != "gather")
                {
                    buffer = coyote = 0;
                    reading = touch ? ReadingEdge() : null;
                    Transition("gather");
                }
                buffer = Max(0, buffer - sub);
                // Charge caps at FullGather. The player owns the takeoff edge.
                // A lost ledge still enters flight instead of hanging in mid-air.
                if (phase == "gather" && age >= Gather && (!held || !touch))
                {
                    double power = Charge();
                    launched = true;
                    if (reading == null && touch && !sprint && (!held || mag < .05))
                        vault = SeatAhead(mag > .05 ? Atan2(ix, iz) : yaw, false, power);
                    vy = JumpSpeed(mag, speed, power); arcTime = vy / gravity;
                    touch = false; launch = y; coyote = flight = 0;
                    Transition("rise");
                    if (vault != null) { VaultStep(sub); continue; }
                    if (mag > .05 && Hypot(vx, vz) < speed * Min(mag, 1) * .68)
                    {
                        vx = ix * speed * .68; vz = iz * speed * .68;
                    }
                }
                if (!touch) flight += sub;
                pivotX = pivotZ = 0;
                if (reading != null) GuideJump(sub, delta);
                else if (phase != "pounce" && cancel <= 0) Steer(sub, delta, ix, iz, mag, speed);
                Glide(sub * vx + pivotX, sub * vz + pivotZ, sub);
                travelled += Hypot(x - ox, z - oz);
                double floor = FloorAt(x, z, Min(CeilingHeight, y + StepHeight), radius + .001);
                if (touch && floor >= y - .38) y = floor;
                else if (touch)
                {
                    touch = false; launch = y; flight = 0; arcTime = riseTime;
                    if (phase != "gather") Transition("fall");
                }
                if (touch) continue;
                y += sub * (vy - .5 * gravity * sub); vy -= gravity * sub;
                if (y > CeilingHeight) { y = CeilingHeight; vy = 0; }
                if (phase == "rise" && vy <= .07) Transition("fall");
                if (phase == "fall" && cancel <= 0 && flight > .34 && vy >= -5.8 && y > launch + 1.24)
                {
                    var lip = Seek();
                    if (lip != null) { Latch(lip); continue; }
                }
                if (y > floor) continue;
                reading = null;
                // Keep the deck under the paws until they clear the rim.
                if (floor <= map.Pool.H + .01 && Water(x, z))
                {
                    EnterWater();
                    if (swim != null) continue;
                }
                launched = false; y = floor; vy = 0; touch = true;
                if (phase != "gather") Transition("land");
            }
            turn = Clamp(turn, -1, 1);
            pace = Toward(pace, grab != null ? 0 : Unit(travelled / Max(delta, .001) / map.Sprint), 18, delta);
            Publish();
        }
    }
}
