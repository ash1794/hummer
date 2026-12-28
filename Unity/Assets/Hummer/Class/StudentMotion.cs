using UnityEngine;
using static UnityEngine.Mathf;
using static Hummer.Game.ClassRound;

namespace Hummer.Game
{
    // The 17 bones follow the same local axes as the student pattern. Keep
    // gait, poses and two-bone IK in that space until applying the rig.
    internal sealed partial class StudentMotion
    {
        const int Body = 0, Hem = 1, Head = 2, Eyes = 3, Hair = 4;
        static readonly float[] Depth = { 1, .04f, .24f, .11f, .91f, .06f, .67f, .76f };
        readonly int id;
        readonly float hip, scale, stride;
        readonly Vector3[] bind;
        public readonly Vector3[] P = new Vector3[17], S = new Vector3[17];
        public readonly Quaternion[] Q = new Quaternion[17];
        public Vector3 Root;
        public float Heading, Range, Crouch;
        public readonly float[] FootLift = new float[2], FootTurn = new float[2];

        float last = -1, looking, attention, heard, jumpWatch, gesture, pace, pivot, framing;
        bool previousWin, returning;
        float priorX, priorZ, ground, over, stepX, stepZ, duration;
        int lead = 1;
        string priorSeat = "";

        public StudentMotion(int style, float hip, float scale, float stride, Vector3[] bind)
        {
            id = style;
            this.hip = hip;
            this.scale = scale;
            this.stride = stride;
            this.bind = bind;
            ResetBones();
        }

        // The braid and ponytail already use joint 4. The other hairstyles
        // leave this joint for the brow and smile, independently of blinks.
        bool HasHairMotion => id == 0 || id == 7;
        void Expression(float blink, float joy)
        {
            S[Eyes].y = blink * (1 - .235f * joy);
            if (HasHairMotion) return;
            P[Hair].y = bind[Hair].y + (id == 1 || id == 6 ? .004f : .008f) * joy;
            S[Hair] = new Vector3(1 + .026f * joy, 1 - .024f * joy, 1);
        }

        void ResetBones()
        {
            for (int i = 0; i < P.Length; i++)
            {
                P[i] = bind[i];
                Q[i] = Quaternion.identity;
                S[i] = Vector3.one;
            }
        }

        static float Ease(float x) { x = Clamp01(x); return x * x * (3 - 2 * x); }
        static float Beat(float t, float a, float b, float c, float d) =>
            Ease((t - a) / (b - a)) * Ease((d - t) / (d - c));
        static float Square(float x) => x * x;
        static Quaternion Pitch(float x) => new Quaternion(Sin(x * .5f), 0, 0, Cos(x * .5f));
        internal static Quaternion Yaw(float y) => new Quaternion(0, Sin(y * .5f), 0, Cos(y * .5f));
        static Quaternion Roll(float z) => new Quaternion(0, 0, Sin(z * .5f), Cos(z * .5f));
        static Quaternion YXZ(float x, float y, float z) => Yaw(y) * Pitch(x) * Roll(z);
        static Quaternion XYZ(float x, float y, float z) => Pitch(x) * Yaw(y) * Roll(z);
        static Quaternion Inverse(Quaternion q) => new Quaternion(-q.x, -q.y, -q.z, q.w);
        static Quaternion FromDown(Vector3 axis)
        {
            axis.Normalize();
            float w = 1 - axis.y;
            if (w < 1e-7f) return new Quaternion(0, 0, 1, 0);
            return new Quaternion(-axis.z, 0, axis.x, w).normalized;
        }

        // Predict a near crossing. Movement is visual only. Keep the chosen
        // side until both feet return, even when Hummer changes direction.
        void Sidestep(float dt, Vector3 relative, bool reset)
        {
            float x = relative.x, z = relative.z, range = Length(x, z);
            ground = !reset && relative.y < .06f ? ground + dt : 0;
            if (reset) over = stepX = stepZ = duration = 0;
            else if (duration > 0)
            {
                if ((over == 1 && range > 1.55f) || (ground == 0 && over < .31f)) returning = true;
                over = Clamp01(over + (returning ? -dt / .43f : dt / duration));
                if (over == 0) stepX = stepZ = duration = 0;
            }
            else if (ground > .21f && dt > 0 && range < 4.2f)
            {
                float vx = (x - priorX) / dt, vz = (z - priorZ) / dt, speed = Length(vx, vz);
                if (speed > .42f)
                {
                    float until = -(vx * x + vz * z) / Square(speed);
                    float offset = (x * vz - z * vx) / speed;
                    bool close = until < .47f || (range < 1.55f && until < 1.65f);
                    if (until > 0 && close && Abs(offset) < .75f)
                    {
                        float side = Abs(offset) > .025f ? Sign(offset) : id % 2 == 1 ? 1 : -1;
                        float span = side * Min(.73f, .84f - Abs(offset));
                        stepX = -span * vz / speed;
                        stepZ = span * vx / speed;
                        duration = Clamp(until * .9f, .29f, .41f);
                        lead = stepX * Cos(Heading) - stepZ * Sin(Heading) > 0 ? 1 : -1;
                        returning = false;
                    }
                }
            }
            priorX = x;
            priorZ = z;
        }

        internal void Animate(float t, float dt, Vector3 position, float yaw, float gait, float speed,
            float watch, Vector3 cat, bool won, float since, string seat, bool portraitPair = false)
        {
            bool reset = last < 0 || t < last || t - last > .5f || (previousWin && !won) || priorSeat != seat;
            if (priorSeat != seat) ResetBones();
            priorSeat = seat;
            bool seated = seat == "chair" || seat == "lawn" || seat == "tea";
            Sidestep(t - last, cat - position, reset || seated);
            float shift = Ease(over);
            Root = position + new Vector3(stepX * shift, 0, stepZ * shift);
            float dx = cat.x - Root.x, dz = cat.z - Root.z;
            Range = Length(dx, dz);
            if (Range >= 75) { last = -1; return; }
            // Only the live cast steps aside. The end photo uses its own
            // held pose, evaluated at a fixed negative scene time.
            float leave = won && t>=0 ? Ease((since-.36f)/.60f) : 0;
            speed = Clamp01(speed) * (won ? leave : 1);
            watch = won ? 1-leave : Clamp01(watch);
            float focus = Range > .12f ? Atan2(dx, dz) : yaw;
            if (reset)
            {
                attention = watch;
                pace = speed;
                Heading = won && since > .45f ? focus : yaw;
                looking = gesture = pivot = jumpWatch = framing = 0;
                heard = since;
            }
            last = t;
            previousWin = won;
            attention += (watch - attention) * (1 - Exp(-dt * (watch > attention ? 19 : 6)));
            heard = watch > .08f || (heard > 0 && attention > .01f) ? heard + dt : 0;
            if (seated)
            {
                Heading = yaw;
                Crouch = 0;
                Sit(t, dt, Angle(focus - yaw), cat.y - position.y, seat == "lawn", reset);
                return;
            }
            pace += (speed - pace) * (1 - Exp(-dt * 14));
            float travel = Ease(pace / .86f);
            float rotate = attention * (1 - travel) * Ease(heard / .21f);
            float arc = Angle(yaw - Heading) * (1 - rotate) + Angle(focus - Heading) * rotate;
            float turn = Clamp(arc * (1 - Exp(-dt * 9)), -dt * 6.8f, dt * 6.8f);
            Heading += turn;
            pivot += Abs(turn);
            float glance = Angle(focus - Heading);
            if (Abs(glance) > 2.48f && glance * looking < 0) glance = -glance;
            float look = Clamp(glance, -1.49f, 1.49f) * attention;
            looking += Clamp((look - looking) * (1 - Exp(-dt * 28)), -dt * 8, dt * 8);

            float listen = attention * (1 - Ease(since / .34f));
            // A meow makes them glance over. Keep the handset up from the
            // jump through the exposure, including time spent reading the cue.
            jumpWatch = portraitPair && !won && watch == 1 ? jumpWatch + dt : 0;
            float handTime = portraitPair ? jumpWatch : heard;
            float raise = portraitPair && (id == 0 || id == 2) ? Ease((jumpWatch - .035f) / .29f) :
                listen * Beat(handTime - .029f * (id % 4), .016f, .354f, .53f, .96f);
            gesture += Clamp((raise - gesture) * (1 - Exp(-dt * 18)), -dt * 3.6f, dt * 3.6f);
            // Lead with the hands and nod while the hips finish both steps.
            float settle = won ? Ease((since - .045f) / .5f) : 0;
            float response = won ? Ease(since / .12f) : 0;
            float hello = won ? .36f * response + .64f * Ease(since / .35f) : 0;
            float burst = won ? Beat(since, 0, .14f, .81f, 1.44f) : 0;
            float again = won ? Beat(since % (3.8f + id * .21f), .28f, .65f, 1.07f, 1.62f) : 0;
            float relax = won ? Ease((since - 1.21f) / .78f) * (1 - again) : 0;
            float arrive = won ? Beat(since, 0, .12f, .16f, .32f) : 0;
            float lean = won ? (id % 2 == 1 ? .164f : -.164f) * Beat(since, 0, .11f, .28f, .52f) : 0;
            settle*=1-leave;
            burst*=1-leave;
            again*=1-leave;
            hello*=1-leave;
            Crouch = Depth[id] * settle + .135f * arrive + .074f * listen;
            // Get down to the paws after raising the phone. Blend back
            // into the walk if he changes his mind or the shutter fires.
            if (portraitPair && id == 2 && t >= 0)
            {
                float low = Ease((jumpWatch - .1f) / .39f);
                framing += (low - framing) * (1 - Exp(-dt * (low > framing ? 9 : 4)));
                Crouch = Lerp(Crouch, .61f, framing);
            }
            float cycle = gait / (scale * stride) + id * .413f, phase = cycle * PI * 2, time = t + id * 1.76f;
            float breath = .011f * Sin(time * 2.45f);
            float sway = .032f * travel * Sin(phase + .07f) + breath + .042f * settle * Sin(time * 1.84f);
            float twist = .1f * travel * Cos(phase - .15f) + .32f * looking + .085f * settle * Sin(2.32f * time);
            float tilt = .045f + .019f * travel * Sin(phase * 2) + .095f * listen + .61f * Crouch + .037f * settle + breath
                + lean * Sin(Heading + twist);
            float back = -.29f * Crouch;
            float height = 1.407f - .04f * travel * (1 + Cos(2 * phase - .49f)) - .78f * Crouch;
            float turning = Ease(Abs(turn) / Max(.001f, dt) * .41f) * (1 - travel);
            Feet(cycle, phase, travel, turning, since, won?(1-leave):0, sway, back, shift, ref height);

            bool kurta = id == 0 || id == 7;
            P[Body] = new Vector3(sway, height, back);
            Q[Body] = YXZ(tilt, twist, -.78f * sway + .029f * listen - lean * Cos(Heading + twist));
            Q[Hem] = XYZ(-tilt - (kurta ? .575f : 0) * Crouch, -twist, .6f * sway);
            P[Hem] = new Vector3(0, (kurta ? .105f : .127f) * Crouch, (kurta ? .043f : .01f) * travel - (kurta ? .145f : 0) * Crouch);
            S[Hem] = new Vector3(1 + .12f * Crouch, 1, 1 + (kurta ? .165f : .046f) * travel + .43f * Crouch);
            float catY = (cat.y - position.y + .37f * 1.07f) / scale;
            float pitch = Atan2(height + 1.163f * Cos(tilt) - catY, Max(.34f, Range / scale - back - 1.163f * Sin(tilt)));
            float nod = (id % 2 == 1 ? -.096f : .106f) * arrive + .036f * Sin(time * 2.3f) + .078f * again * Sin(since * 7.8f);
            P[Head].y = 1.163f + .7f * breath;
            float friend = id == 3 && won ? Beat(since, .72f, .99f, 1.26f, 1.74f) : 0;
            float headYaw = looking - twist + .081f * (1 - attention) * Sin(time * .82f) - .66f * friend;
            Q[Head] = YXZ(-tilt + .024f + Clamp(pitch, -.34f, tilt + .89f) * attention + nod, headYaw,
                .027f * Sin(time * 1.47f) + (id % 2 == 1 ? -1 : 1) * (.19f * listen + .094f * hello));
            float joy = won ? .55f + .45f * response - .21f * relax : .55f * attention;
            Expression(1 - .96f * Pow(Max(0, Sin(time * 1.78f)), 263), joy);
            if (kurta) Q[Hair] = XYZ(.13f + .1f * travel * Sin(phase * 2) + .19f * Crouch, -.61f * headYaw,
                .19f * travel * Sin(phase - .45f) + .08f * Sin(time));
            Arms(phase, time, travel, tilt, twist, catY, since, hello, burst, again, relax, portraitPair);
        }

        void Feet(float cycle, float phase, float travel, float turning, float since, float stance,
            float sway, float back, float shift, ref float height)
        {
            for (int i = 0; i < 2; i++)
            {
                int s = 2 * i - 1, thigh = 8 + i * 6;
                float step = (cycle + (i == 0 ? .5f : 0)) % 1, swing = Clamp01((step - .58f) / .42f);
                float toe = Ease((step - .425f) / .21f) * (1 - Ease((step - .65f) / .283f));
                float roll = travel * (.49f * toe - .195f * (1 - Ease(step / .135f) + Ease((step - .89f) / .11f)));
                float brace = stance * Ease((since - i * .165f) / .21f);
                float slide = Ease((over - (s == lead ? 0 : .36f)) / .64f), delta = (slide - shift) / scale;
                float lift = .088f * Sin(PI * slide) + .13f * travel * Square(Sin(PI * swing))
                    + .079f * turning * Max(0, s * Sin(pivot * 3.7f)) + .073f * Sin(PI * brace);
                float ay = .087f * Cos(roll) + Max(.304f * Sin(roll), -.143f * Sin(roll)) + lift;
                float az = delta * (Sin(Heading) * stepX + Cos(Heading) * stepZ) +
                    travel * stride * (.265f - step + Ease(swing)) + (1 - travel) * s * (.04f + .126f * brace);
                float ax = delta * (Cos(Heading) * stepX - Sin(Heading) * stepZ) + s * (hip + .022f * (1 - travel) + .066f * brace);
                float hx = s * hip + sway, hz = back + .032f * s * travel * Cos(phase);
                height = Min(height, ay + Sqrt(Max(0, Square(1.327f) - Square(ax - hx) - Square(az - hz))));
                P[thigh] = new Vector3(hx, 0, hz);
                P[thigh + 2] = new Vector3(ax, ay, az);
                FootLift[i] = lift;
                FootTurn[i] = s * (.075f + .23f * brace);
                Q[thigh + 2] = YXZ(roll, FootTurn[i], 0);
            }

            // A pivot, a sidestep and a brake can overlap. The two lift
            // curves must never put both soles in the air during a stop.
            float floor = Max(0, Min(FootLift[0], FootLift[1]));
            if (floor > 0)
            {
                P[10].y -= floor;
                P[16].y -= floor;
                FootLift[0] -= floor;
                FootLift[1] -= floor;
                height -= floor;
            }

            // Both legs share the lower hip ceiling. Bend each knee in a
            // plane perpendicular to its hip-to-ankle axis.
            for (int i = 0; i < 2; i++)
            {
                int thigh = 8 + i * 6;
                P[thigh].y = height;
                Vector3 a = P[thigh], b = P[thigh + 2], axis = (b - a).normalized;
                float bend = Sqrt(Max(0, Square(.664f) - (b - a).sqrMagnitude * .25f));
                var pole = new Vector3((2 * i - 1) * (.06f + .32f * Crouch), 0, 1);
                Vector3 k = (a + b) * .5f + (pole - axis * Vector3.Dot(axis, pole)).normalized * bend;
                P[thigh + 1] = k;
                Q[thigh] = FromDown(k - a);
                Q[thigh + 1] = FromDown(b - k);
            }
        }
    }
}
