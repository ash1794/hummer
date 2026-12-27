using UnityEngine;
using static UnityEngine.Mathf;

namespace Hummer.Game
{
    // The adventure reuses the same hands and outfits on the lawn and in
    // rooms. The seat is anchored to its floor, with no sidestep.
    internal sealed partial class StudentMotion
    {
        float tiltToCat, phoneTrack, lowered, helloWave, shoulder;
        float glanceAt=-10,blinkAt=-2,trustAt=-2,glanceLift,carry;

        internal void ReplyToCat(string reply)
        {
            if (reply == "glance" || reply == "follow")
            {
                glanceAt = last + (reply == "follow" ? .31f : .04f);
                carry = glanceLift;
                shoulder = 0;
            }
            else if (reply == "blink") blinkAt = last;
            else if (reply == "trust") trustAt = last;
        }

        // Eyes lead the shoulders. Let the hand settle before returning to the page.
        internal void RoomReply(float time, Vector3 cat, bool seated)
        {
            float a = time - glanceAt, b = time - blinkAt, c = time - trustAt;
            if (a >= 2.73f && b >= 1.24f && c >= 1.64f) { glanceLift = 0; return; }
            float lift = glanceLift = Lerp(carry, 1, Ease(a / .24f)) * Ease((2.73f - a) / .88f);
            float nod = Beat(b, 0, .48f, .63f, 1.24f);
            float tilt = Beat(c, 0, .4f, .92f, 1.64f);
            float shut = Beat(b, .13f, .45f, .69f, 1.15f);
            float angle = ClassRound.Angle(Atan2(cat.x - Root.x, cat.z - Root.z) - Heading);
            if (seated && a >= 0 && lift > 0)
            {
                float lean = Beat(a,.14f,.64f,1.46f,2.59f);
                // An approach from behind chooses one shoulder for the
                // whole glance instead of flipping at the yaw seam.
                if(shoulder==0)shoulder=angle<0?-1:1;
                float turn=Abs(angle)>2.21f?shoulder*1.9f:Clamp(angle,-1.9f,1.9f);
                float side = turn < 0 ? -1 : 1;
                float pitch = Atan2((1.94f*scale+Root.y)-(cat.y+.37f), Max(.6f,Range-.32f));
                float nodToCat = Beat(a,.45f,.72f,.81f,1.07f);
                Q[Body] *= Yaw(.36f*turn*lean) * Pitch(.115f*lean) * Roll(-.088f*side*lean);
                Quaternion look = YXZ(Clamp(pitch+.18f*nodToCat,-.25f,1.06f),turn,.17f*side);
                Q[Head] = Quaternion.Slerp(Q[Head], Quaternion.Inverse(Q[Body])*look, lift);
                // Lift the free forearm, keeping a cup or phone in the other hand.
                float greet = Beat(a,.34f,.79f,1.17f,1.79f);
                Q[5] *= Roll(-.31f*greet)*Pitch(.21f*greet);
                Q[6] *= Pitch(-.82f*greet);
                Q[7] *= Roll(.33f*Sin(14*a)*greet);
                Expression(S[Eyes].y, .86f * lean);
            }
            else if (!seated)
                Q[Head] *= Yaw((1-attention)*Clamp(angle,-.8f,.8f)*lift) *
                    Pitch((.06f+.24f*(1-attention))*lift) * Roll(.14f*lift);
            Q[Head] *= Pitch(.16f*nod + .102f*tilt) * Roll(.205f*tilt);
            S[Eyes].y *= (1 - .94f * shut) * (1 - .42f * tilt);
        }

        void Sit(float t, float dt, float angle, float catY, bool lawn, bool reset)
        {
            if (reset) tiltToCat = phoneTrack = lowered = helloWave = 0;
            looking += (attention * Clamp(angle, -1.39f, 1.39f) - looking) * (1 - Exp(-dt * 6.2f));
            if (lawn)
            {
                Lawn(t, dt, catY);
                return;
            }
            float breath = .009f * Sin(t * 2.37f);
            float sway = .025f * Cos(t * .51f);
            float height = .746f / scale;
            float tilt = .124f + breath + .091f * attention;
            P[Body] = new Vector3(sway, height + breath, -.069f);
            Q[Body] = YXZ(tilt, .13f * angle * attention + .024f * Sin(.9f * t), -.64f * sway);
            Q[Hem] = XYZ(-tilt - .82f, 0, .32f * sway);
            P[Hem] = new Vector3(0, .122f, -.157f);
            S[Hem].z = 1.47f;
            Q[Head] = YXZ(-tilt + .238f + .062f * Sin(t * .96f) + attention * .31f,
                .11f * Sin(.763f * t) + attention * Clamp(angle * .69f, -.842f, .842f),
                .024f * Sin(t * 1.45f) - .12f * attention);
            Expression(1 - .932f * Pow(Max(0, Sin(t * 1.624f)), 238), .6f * attention);
            if (HasHairMotion) Q[Hair] = Pitch(.162f - .1f * attention);
            for (int i = 0; i < 2; i++)
            {
                int s = 2 * i - 1, k = 8 + i * 6;
                float x = hip * s;
                P[k] = new Vector3(x + sway, height, -.064f);
                Q[k] = Roll(s * .096f) * Pitch(-1.56f);
                P[k + 1] = new Vector3(x + s * .096f, .735f, .584f);
                Q[k + 1] = Roll(.034f * s) * Pitch(-.068f * s);
                P[k + 2] = new Vector3(x + s * .096f, .087f, .584f + s * .046f);
                FootLift[i] = 0;
                FootTurn[i] = s * .104f;
                Q[k + 2] = Yaw(FootTurn[i]);
                Q[k - 3] = XYZ(-.875f, .072f * s, s * (.132f + .022f * Sin(.65f * t)));
                Q[k - 2] = XYZ(-1.252f + breath + .031f * Cos(t * 1.1f), 0, -s * .137f);
                Q[k - 1] = XYZ(-.061f, .12f * s, .04f * Sin(t * .46f));
            }
            if (priorSeat == "tea") Chai(t, catY);
            else if (id == 1)
            {
                // The cup belongs to the hand even away from the tea table.
                wrist = new Vector3(.349f, height + .353f, .408f);
                grip = Pitch(-PI / 2);
                GuideHand(11);
            }
        }

        void Chai(float t, float catY)
        {
            bool tea = id == 1;
            float side = tea ? -1 : 1, time = t % 10.8f, table = 1.1325f / scale;
            float sip = tea ? Beat(time, 1.1f, 2.33f, 3.41f, 4.65f) * (1 - attention) : 0;
            float tell = (tea ? Beat(time, 5.2f, 6.05f, 6.87f, 7.67f) :
                Beat(time, .12f, 1.02f, 1.84f, 2.81f) + .65f * Beat(time, 3.06f, 3.52f, 3.92f, 4.45f)) * (1 - attention);
            float reply = tea ? Beat(time, 4.61f, 4.97f, 5.14f, 5.62f) : Beat(time, 7.32f, 7.58f, 7.75f, 8.1f);
            float hi = Beat(heard, .14f, .61f, 1.01f, 1.68f) * attention;
            float lean = .132f + .066f * tell + .104f * attention + .015f * Cos(1.52f * t + side);
            float pitch = Atan2(.746f + 1.163f * scale - catY - .54f, Max(.76f, Range));
            Q[Body] = YXZ(lean, .32f * looking, side * (.024f * Sin(.96f * t) - .047f * attention));
            Q[Head] = YXZ(-lean + .093f + .04f * Sin(1.52f * t + side) + .125f * reply - .151f * sip +
                attention * Clamp(pitch - .06f, -.42f, .79f) + .115f * hi,
                .68f * looking + (1 - attention) * (.105f * Sin(t * .83f + side) + .044f * Cos(t * 1.56f)),
                side * (.05f * Cos(1.8f * t) + .15f * attention));
            for (int i = 0; i < 2; i++)
            {
                int s = i * 2 - 1;
                if (tea && s > 0)
                {
                    grip = Pitch(-PI / 2 - .43f * Ease((sip - .78f) / .22f));
                    wrist = new Vector3(.218f / scale, table + .023f / scale + .107f, .87f / scale);
                    Vector3 lip = Q[Body] * (Q[Head] * new Vector3(0, -.13f, .169f) + P[Head]) + P[Body];
                    lip.z += .112f * Sin(PI * sip);
                    wrist += (lip - wrist) * sip - grip * new Vector3(-.073f, -.143f + .067f * sip, .067f * sip);
                }
                else
                {
                    float speaking = s < 0 ? tell : 0, wave = !tea && s < 0 ? hi : 0;
                    float lift = .21f * speaking + .22f * wave;
                    wrist = new Vector3(s * (.258f + .068f * speaking + .157f * wave),
                        table + .069f + lift, .754f - .085f * lift - .181f * wave);
                    grip = Yaw(.6f * wave * looking) * Pitch(-PI / 2 - .44f * speaking - .67f * wave);
                }
                GuideHand(5 + i * 6);
            }
        }

        void Lawn(float t, float dt, float catY)
        {
            bool phone = id == 4;
            phoneTrack += (attention * Beat(heard, .38f, 1.1f, 4.98f, 6.16f) - phoneTrack) * (1 - Exp(-dt * 7));
            lowered += (Ease((heard - 4.77f) / 1.1f) * attention - lowered) * (1 - Exp(-dt * 5));
            helloWave += (attention * Beat(heard, .18f, .62f, 1.11f, 1.78f) - helloWave) * (1 - Exp(-dt * 9));
            tiltToCat += (attention * Atan2(1.04f - catY, Max(.82f, Range - .55f)) - tiltToCat) * (1 - Exp(-dt * 5.6f));
            float t0 = t % 16.5f;
            float show = Beat(t0, 5.2f, 6.4f, 8, 9.3f), snap = 1 - Beat(t0, 4.8f, 6, 12, 14.1f);
            float talk = Beat(t0, 7.9f, 8.6f, 9.52f, 10.55f);
            float aim = phone ? (-1.18f - .13f * Sin(t * .36f)) * (1 - show) - .49f * show : -.56f + 1.33f * show;
            float face = (1 - attention) * aim + looking;
            float lean = (phone ? .086f : -.045f) + .115f * attention + .123f * show * (1 - attention) + .011f * Cos(t * 2.2f + id);
            float nod = phone ? .045f * Sin(4.89f * t) * talk : .075f * Sin(5.8f * t) * show;
            P[Body] = new Vector3(0, .179f, 0);
            Q[Body] = YXZ(lean, .36f * face, .018f * Sin(t + id));
            Q[Hem] = Pitch(-lean);
            Q[Head] = YXZ(-lean + (1 - attention) * (.31f - .41f * snap + nod) + tiltToCat,
                .64f * face + .017f * Sin(t * 2.3f + id), .038f * Sin(t * 1.8f + id) - .116f * attention);
            Expression(1 - .94f * Pow(Max(0, Cos(t * 1.436f + id)), 226), attention * (.67f + .33f * phoneTrack));
            for (int i = 0; i < 2; i++)
            {
                int s = 2 * i - 1, k = 8 + 6 * i;
                bool bent = !phone && s < 0;
                P[k] = new Vector3(hip * s, .179f, 0);
                P[k + 1] = bent ? new Vector3(-.237f, .662f, .442f)
                    : new Vector3(.565f * s, s > 0 ? .282f : .213f, s > 0 ? .48f : .49f);
                P[k + 2] = phone ? (s > 0 ? new Vector3(-.005f, .211f, .837f) : new Vector3(.064f, .114f, .654f))
                    : (bent ? new Vector3(-.292f, .087f, .782f) : new Vector3(.185f, .107f, .972f));
                S[k + 1].y = (P[k + 2] - P[k + 1]).magnitude / .664f;
                Q[k] = FromDown(P[k + 1] - P[k]);
                Q[k + 1] = FromDown(P[k + 2] - P[k + 1]);
                Q[k + 2] = YXZ(0, bent ? -.17f : phone ? (s > 0 ? -1.29f : 1.4f) : -.78f,
                    phone ? .79f * s : bent ? .018f : .59f);
                if (phone && s > 0)
                {
                    float sunset = (1 - phoneTrack) * (1 - lowered) * snap, share = (1 - attention) * show;
                    float pan = -1.23f * sunset - .56f * share + phoneTrack * looking;
                    float pitch = .71f - .97f * sunset + phoneTrack * (tiltToCat - .71f);
                    wrist = new Vector3(.208f + .452f * Sin(pan), .62f + .414f * (sunset + phoneTrack)
                        - .205f * tiltToCat * phoneTrack, .334f + .239f * Cos(pan) - .115f * Sin(pan));
                    grip = YXZ(-PI + pitch, pan + 2.54f * share, -.042f);
                }
                else
                {
                    float wave = !phone && s > 0 ? Max(talk * (1 - attention), helloWave) : 0;
                    wrist = phone ? new Vector3(-.421f, .395f, .42f) : s < 0
                        ? new Vector3(-.238f, .827f, .417f) : new Vector3(.472f, .442f + .382f * wave, .42f + .085f * wave);
                    grip = YXZ(-1.11f - .98f * wave, -.64f * s, .2f * s);
                }
                GuideHand(5 + 6 * i);
            }
        }
    }
}
