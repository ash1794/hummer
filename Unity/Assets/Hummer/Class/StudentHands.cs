using UnityEngine;
using static UnityEngine.Mathf;

namespace Hummer.Game
{
    internal sealed partial class StudentMotion
    {
        Vector3 wrist;
        Quaternion grip;

        // Interpolate the wrist along the shortest arc before solving the
        // arm. The props are part of the hand and need no secondary rig.
        void Reach(float weight, float x, float y, float z, float pitch, float turn = 0, float roll = 0)
        {
            wrist += (new Vector3(x, P[Body].y + y, z) - wrist) * weight;
            Quaternion q = YXZ(pitch, turn, roll);
            if (weight == 1) { grip = q; return; }
            float dot = Quaternion.Dot(grip, q);
            if (dot < 0) { q = new Quaternion(-q.x, -q.y, -q.z, -q.w); dot = -dot; }
            float a = 1 - weight, b = weight;
            if (dot < .99999f)
            {
                float angle = Acos(dot);
                a = Sin(a * angle) / Sin(angle);
                b = Sin(b * angle) / Sin(angle);
            }
            grip = new Quaternion(a * grip.x + b * q.x, a * grip.y + b * q.y,
                a * grip.z + b * q.z, a * grip.w + b * q.w).normalized;
        }

        void GuideHand(int arm)
        {
            float a = -P[arm + 1].y, b = -P[arm + 2].y;
            Vector3 delta = wrist - (Q[Body] * P[arm] + P[Body]);
            float d = Clamp(delta.magnitude, .0001f, a + b - .0001f);
            float length = (a * a - b * b + d * d) / (2 * d);
            delta.Normalize();
            Vector3 pole = new Vector3(.43f * Sign(P[arm].x), -1, -.23f);
            Vector3 upper = (pole - delta * Vector3.Dot(pole, delta)).normalized *
                Sqrt(Max(0, a * a - length * length)) + delta * length;
            Quaternion qa = FromDown(upper), qb = FromDown(delta * d - upper);
            Q[arm] = Inverse(Q[Body]) * qa;
            Q[arm + 1] = Inverse(qa) * qb;
            Q[arm + 2] = Inverse(qb) * grip;
        }

        void Arms(float phase, float time, float travel, float tilt, float twist, float catY,
            float since, float hello, float burst, float again, float relax, bool portraitPair)
        {
            for (int i = 0; i < 2; i++)
            {
                int s = 2 * i - 1, arm = 5 + i * 6;
                if ((id == 2 || id == 6) && s < 0)
                {
                    Q[arm] = XYZ(-.523f, 0, -.095f);
                    Q[arm + 1] = XYZ(-.092f, 0, 1.029f);
                    Q[arm + 2] = XYZ(.33f, .43f, .065f);
                    continue;
                }
                float swing = s * travel * Cos(phase - .216f);
                float shoulder = P[Body].z + .774f * Sin(tilt) - .269f * s * Sin(twist);
                wrist = new Vector3(.383f * s + P[Body].x, P[Body].y + .016f + .076f * Abs(swing),
                    shoulder + .143f - .301f * swing);
                grip = YXZ(-.24f - .18f * swing, s * .142f, -s * .071f);
                if (id == 1 && s > 0)
                {
                    Reach(1, .349f + .134f * hello, .353f + .027f * swing + hello * (.395f + .14f * burst - .257f * relax),
                        .408f + .089f * hello, -PI / 2);
                }
                else if (id == 4 && s > 0)
                {
                    Reach(1, .341f, .171f + .035f * swing, .312f, -2.37f, -.056f);
                    float depth = Max(.26f, Range / scale - .769f);
                    float pitch = Atan2(P[Body].y + .865f - catY, depth);
                    Reach(hello, .224f, .64f + .05f * burst + .022f * again * Sin(14 * since), .697f,
                        -PI + pitch, .85f * looking - Atan2(.134f, depth), -.044f);
                }
                else
                {
                    if (portraitPair && (id == 0 || id == 2) && s > 0)
                    {
                        // Bring the handset from waist height to just below the
                        // chin. The rear lens sits left of and above the wrist.
                        Reach(1, .34f, .16f + .035f * swing, .32f, -2.24f, -.06f);
                        float depth = Max(.32f, Range / scale - .71f);
                        float pitch = Atan2(P[Body].y + .89f - catY, depth);
                        Reach(gesture, .205f, .64f, .635f, -PI + pitch,
                            .85f * looking - Atan2(.08f, depth), -.025f);
                    }
                    else if (s == (id == 1 || id == 4 ? -1 : 1))
                    {
                        float arc = Sin(gesture * PI);
                        if (id % 2 == 1) Reach(gesture, .431f * s, 1.014f, .095f, -2.77f, s * .39f, -s * .27f);
                        else Reach(gesture, .323f * s, .522f, .395f, -2.236f, s * .29f, -s * .161f);
                        wrist.x += s * .115f * arc;
                        wrist.z += .265f * arc;
                    }
                    if (hello > 0)
                    {
                        float wave = again * Sin(10 * since);
                        if (id == 0 || id == 6)
                        {
                            if (s > 0) Reach(hello, (id == 6 ? .383f : .168f) + .057f * wave,
                                -.07f + .063f * Sin(6 * since), .608f + .069f * burst, -1.15f, -.12f, .19f);
                            else Reach(hello, -.312f, -.037f, .262f, -.976f, .11f, -.222f);
                        }
                        else if (id == 2 && portraitPair)
                            Reach(hello, .28f, .38f, .51f, -2.41f, -.14f, .03f);
                        else if (id == 1 || id == 2)
                            Reach(hello, s * (.571f + .12f * wave), .929f + .205f * burst - .449f * relax,
                                .316f, -2.962f + .93f * relax, s * 1.325f, s * (.21f + .31f * wave));
                        else if (id == 3)
                        {
                            if (s < 0) Reach(hello, -.683f, 1.101f + .124f * burst - .478f * relax,
                                .156f, -2.772f + .495f * wave + relax, -1.28f, -.464f);
                            else Reach(hello, .369f, .226f, .662f, -.87f, .26f, .077f);
                        }
                        else if (id == 4) Reach(hello, -.024f, .624f, .658f, -2.309f, -.14f, .473f);
                        else if (id == 5)
                            Reach(hello, s * (.603f + .048f * Sin(time * 2)),
                                1.043f + burst * .241f + .099f * wave - .391f * relax, .228f, -2.902f, s * .625f, s * .374f);
                        else Reach(hello, s * (.453f + .115f * burst - .096f * again),
                            .247f + .045f * Sin(time * 3.4f), .647f, -1.532f, -s * .44f, s * .205f);
                    }
                }
                GuideHand(arm);
            }
        }
    }
}
