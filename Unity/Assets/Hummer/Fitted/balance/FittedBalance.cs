using System;
using UnityEngine;

namespace Hummer.Game
{
    // Weight transfer in the fitted cage's sculpt space, +X towards Hummer's left.
    // Each actor has its own outgoing pose, just like HummerRig's take crossfade.
    internal sealed class FittedBalance
    {
        const float Scale = 8.304f / .38931f, Shift = .306f;
        const float Pass = 7.25f;
        string previous;
        float previousAge, last, outgoing;

        // Project the standing lift's displacement onto the fitted skin.
        // The seated hips and tail share the same floor-parallel motion.
        static readonly float[] Neck = { .72f, .77f, .795f, .83f, .87f, .92f, .95f, .97f, 1f };
        static readonly float[] Fore = { 1f, 1f, .925f, .685f, .415f, .12f, 0, 0, 0, 0, 0 };
        static readonly float[] Rear = { .24f, .24f, .24f, .21f, .15f, .07f, .03f };

        static float Smooth(float x)
        {
            x = Math.Max(0f, Math.Min(1f, x));
            return x*x*(3f-2f*x);
        }

        static float Support(Matrix4x4[] actor, string take, float age)
        {
            // Only the two face passes of the full wash lift one forepaw.
            // The short take contains the first pass. The paw leaves at
            // .225 s and lands by 6.812 s in each 7.25 s pass.
            if (take != "groom" && take != "fullGroom") return 0;
            if (age >= (take == "groom" ? Pass : 2*Pass)) return 0;
            float sign = age < Pass ? -1 : 1;
            float t = age < Pass ? age : age-Pass;
            float load = Smooth(t/.33f) * Smooth((7.05f-t)/.36f);

            // Count the shift already in the post-IK shoulder midpoint.
            // A widening stance alone moves neither side of this midpoint.
            float center = -.5f*Scale*(actor[41].m03 + actor[55].m03);
            return sign*Math.Max(0f, load-Math.Max(0f, sign*center/Shift));
        }

        static void Move(ref Matrix4x4 m, float x, float y, float z, float weight)
        {
            m.m03 += weight*x;
            m.m13 += weight*y;
            m.m23 += weight*z;
        }

        internal void Apply(Matrix4x4[] actor, Matrix4x4[] skin, float[] mode,
                            float dt, string take, float age, float blend)
        {
            if (dt <= 0 || blend >= 1) outgoing = 0;
            else if (take != previous || age < previousAge) outgoing = last;
            previous = take;
            previousAge = age;

            // The incoming gesture has its own anticipation. If interrupted,
            // retire the previous shift with the same blend as the body.
            float load = Support(actor, take, age);
            if (outgoing != 0) load = outgoing + blend*(load-outgoing);
            last = load*(1-mode[2]);
            if (last == 0) return;

            float x = Shift*last, y = .041f*Math.Abs(last), z = -.061f*Math.Abs(last);
            Move(ref skin[0], x, y, z, .76f);
            Move(ref skin[1], x, y, z, .71f);
            Move(ref skin[2], x, y, 0, .45f);
            Move(ref skin[3], x, y, 0, .24f);
            Move(ref skin[4], x, y, 0, .24f);
            for (int i=0; i<Neck.Length; i++) Move(ref skin[5+i], x, y, z, Neck[i]);
            for (int i=58; i<87; i++) Move(ref skin[i], x, y, 0, .24f);
            for (int k=0; k<2; k++)
            {
                for (int i=0; i<Rear.Length; i++) Move(ref skin[14+11*k+i], x, y, 0, Rear[i]);

                // Ease only the free wrist out of its pin. A fully raised
                // forelimb travels with the skull through cheek contact.
                float height = Scale*actor[54+14*k].m13;
                bool free = k == 0 ? last > 0 : last < 0;
                float lift = free ? Smooth((height-.14f)/(3.7f-.14f)) : 0;
                for (int i=0; i<Fore.Length; i++)
                    Move(ref skin[36+11*k+i], x, y, z, Fore[i]+lift*(1-Fore[i]));
            }
        }
    }
}
