using System;

namespace Hummer.Game
{
    internal sealed partial class FittedTargets
    {
        // The elbow or stifle sits at station 2, the wrist or hock at
        // station 8 or 6. Stretch the two links together beyond full reach.
        static V Bend(V a, V b, double upper, double lower, V pole)
        {
            V delta = b-a;
            double length = delta.Length;
            if (length < 1e-9) return a;
            V axis = delta*(1/length);
            double stretch = Math.Max(1,length/(.985*(upper+lower)));
            double ra = upper*stretch, rb = lower*stretch;
            double forward = (length*length+ra*ra-rb*rb)/(2*length);
            double height = Math.Sqrt(Math.Max(0,ra*ra-forward*forward));
            V across = pole-axis*pole.Dot(axis);
            return a + axis*forward + across*(height/Math.Max(across.Length,1e-12));
        }

        void Chain(double[] lengths, int wrist, V root, V joint, V carpus, V pad, double weight)
        {
            void Segment(int first, int last, V a, V b)
            {
                for (int i = first; i <= last; ++i)
                    line[i] = Mix(a,b,(lengths[i]-lengths[first])/(lengths[last]-lengths[first]));
            }
            Segment(0,2,root,joint);
            Segment(2,wrist,joint,carpus);
            Segment(wrist,10,carpus,pad);
            SmoothLine(line,0,10,weight);
        }

        static readonly double[] HindX = { .17,.67,1.10,1.17,1.08,.89,.60,.34,.14,.07 };
        static readonly double[] HindY = { 1.48,1.01,.39,.46,.91,1.51,2.00,1.79,1.16,.57 };
        static readonly double[] HindZ = { 2.38,2.07,1.69,1.39,1.14,.91,.67,.42,.24,.23 };
        static readonly double[] LowX = { .16,.34,.46,.43,.33,.28,.15,.04,0,0 };
        static readonly double[] LowY = { -.46,-.64,-.73,-.72,-.57,-.46,-.31,-.16,-.08,-.04 };
        static readonly double[] LowZ = { .27,.58,.84,.70,.42,.18,.03,.06,.07,.05 };
        static readonly double[] ForeX = { .38,.66,.89,1.01,1.06,1.02,.86,.62,.31,.08 };
        static readonly double[] ForeY = { 3.24,3.51,3.48,3.21,2.69,2.25,1.78,1.29,.82,.46 };
        static readonly double[] ForeZ = { 1.94,1.35,.82,.57,.48,.43,.41,.38,.39,.43 };

        void Fold(int k, int side, double low, V pad)
        {
            for (int i = 0; i < 10; ++i)
            {
                if (k < 2)
                    line[i] = new V(pad.x + side*(HindX[i]+low*LowX[i]),
                        pad.y + (k == 0 ? .91 : 1)*HindY[i] + low*LowY[i], HindZ[i]+low*LowZ[i]);
                else
                    line[i] = new V(pad.x + side*ForeX[i], pad.y + ForeY[i], ForeZ[i]);
            }
            line[10] = pad;
        }

        static readonly double[] LandX = { .07,.24,.49,.49,.42,.30,.20,.13,.08,.03,0 };
        static readonly double[] LandY = { .11,-.12,-.48,-.54,-.29,.10,.45,.35,.22,.08,0 };
        static readonly double[] LandZ = { .18,.24,.35,.32,.29,.19,.04,.04,.04,.03,0 };

        void Land(int k, int side, int start)
        {
            V pad = q[start+10];
            if (k < 2)
            {
                double lead = .39 + .61*Smooth((q[4].y+1.38-pad.y)/1.03);
                for (int i = 0; i <= 10; ++i)
                    line[i] = q[start+i] + new V(side*LandX[i],LandY[i],LandZ[i])*lead;
                return;
            }
            V root = q[start] + new V(.05*side,.09,.16);
            V wrist = pad + new V(.01*side,.58,.44);
            V shoulder = root + new V(0,-.30,.81);
            double[] d = distances[k];
            V elbow = Bend(shoulder,wrist,d[2]+.84,.92*(d[8]-d[2]),new V(.44*side,1,-.46));
            Chain(d,8,root,elbow,wrist,pad,.16);
        }

        M Reach(int k, int side, int start)
        {
            bool front = k >= 2;
            int station = front ? 8 : 6;
            V root = q[start] + (front ? new V(.13*side,.13,.03) : new V(.08*side,-.1,0));
            V pad = p[Paw(k)] + (front ? new V(.09*side,-.27,1.42-.17*side) : new V(.02*side,1.10,.47+.11*side));
            V wrist = pad + (front ? new V(0,.76,.41) : new V(0,-1.37,1.30));
            V pole = front ? new V(.13*side,.28,-1) : new V(.08*side,-.54,-1);
            double[] d = distances[k];
            V joint = Bend(root,wrist,d[2],d[station]-d[2],pole);
            Chain(d,station,root,joint,wrist,pad,.2);
            return M.Pitch(front ? (k == 2 ? .23 : .07) : 1.87);
        }

        void GuideLimb(int k, in Posture m)
        {
            int start = LimbStart(k), end = start+10, side = k%2 == 0 ? -1 : 1;
            M planted = basis[end];
            double amount;
            if (m.airborne > 0)
            {
                amount = m.airborne;
                planted = Reach(k,side,start);
            }
            else if (m.landing > 0)
            {
                amount = m.landing;
                if (k < 2) amount *= Smooth((.54-p[Paw(k)].z)/.40);
                if (amount == 0) return;
                Land(k,side,start);
            }
            else
            {
                amount = k < 2 ? m.seatGuide : m.proneGuide;
                if (amount == 0) return;
                Fold(k,side,m.low,q[end]);
            }

            for (int i = 0; i <= 10; ++i)
            {
                int j = start+i;
                M pivot = i == 10 ? planted : LimbFrame(start,i,line,0);
                q[j] = Mix(q[j],line[i],amount);
                basis[j] = M.Blend(basis[j],pivot,amount);
            }
            if (m.airborne > 0) q[end].z = Math.Max(q[end].z,PadHeight(k));
        }

        static readonly double[] Arc = { .04,.28,.68,1,1,.72 };
        static readonly double[] Thigh = { .46,.90,1,.81,.39,.09 };
        static readonly double[] Calf = { .07,.29,.72,1,.81,.10 };

        void ForearmClearance(double lowestPaw)
        {
            double free = Smooth((lowestPaw-.12)/.78);
            if (free == 0) return;
            for (int k = 2; k < 4; ++k)
            {
                int paw = Paw(k), start = LimbStart(k), side = k == 2 ? -1 : 1;
                V shoulder = p[paw-13], elbow = p[paw-9], wrist = p[paw-5];
                V axis = wrist-shoulder;
                double weight = free*Smooth((2.40-axis.Length)/1.10)
                    * Smooth((wrist.z-elbow.z+.40)/.90)*Smooth((shoulder.z-4.60)/1.50);
                V offset = axis + new V(.59*side,0,-.22);
                offset = offset*(.16*weight/Math.Sqrt(offset.Square+.25));
                for (int i = 0; i < 6; ++i) q[start+2+i] += offset*Arc[i];
            }
        }

        void HindClearance(double bank)
        {
            double lean = Smooth((Math.Abs(bank)-.36)/.26);
            if (lean == 0) return;
            double free = Smooth((Math.Min(p[26].z,p[40].z)-.10)/.43);
            for (int k = 0; k < 2; ++k)
            {
                int start = LimbStart(k), side = k == 0 ? -1 : 1;
                V paw = p[Paw(k)];
                double step = lean*(1-free)*Smooth((paw.z-.07)/.39);
                double lower = Smooth((-side*bank-.36)/.26);
                double above = Smooth((side*bank-.67)/.26);
                double fold = Smooth((2.85-(p[Paw(k)-9]-paw).Length)/1.08);
                V thigh = new V(.17*side,-.06,.12)*(step*lower) + new V(.04*side,-.04,.095)*(free*above);
                V calf = new V(-.075*side,0,.145)*(free*lower*fold);
                for (int i = 0; i < 6; ++i)
                {
                    q[start+i] += thigh*Thigh[i];
                    q[start+i+1] += calf*Calf[i];
                }
            }
        }

        static readonly double[] WashNeck = { .12,.35,.70,.98,1.07,1.02,.61,.23,0 };
        static readonly double[] Seat = { 0,.08,.19,.46,.84 };
        static readonly double[] LandUp = { .08,.1,.03,0,0 };
        static readonly double[] LandForward = { .13,.075,.03,0,0 };
        static readonly double[] Low = { 0,.04,.17,.09,.74 };
        static readonly double[] Shift = { 0,.1,.42,.76,1 };
        static readonly double[] WashX = { .03,.12,.28,.31,.29,.24,.19,.12,.03,0,0 };
        static readonly double[] WashY = { .18,.41,.56,.54,.45,.37,.25,.14,.03,0,0 };
        static readonly double[] WashZ = { 0,.05,.15,.18,.16,.11,.08,.05,.03,0,0 };
        static readonly double[] NapNeck = { .63,.84,1.03,1.17,.99,.74,.41,.17,0 };
        static readonly double[] NapForward = { .37,.26,.13,0,0 };
        static readonly double[] NapUp = { .79,.19,-.11,0,0 };

        void Guides(in Posture m)
        {
            for (int k = 0; k < 4; ++k) GuideLimb(k,m);
            ForearmClearance(m.lowestPaw);
            HindClearance(basis[4].x.z);

            double seat = m.seatGuide, nap = m.proneGuide, wash = m.wash;
            double shift = .66*(seat-m.low)*((q[24].y+q[35].y)*.5+1.55-q[4].y);
            for (int j = 0; j < 5; ++j)
            {
                q[j].z += -seat*Seat[j] + m.landing*LandUp[j] + m.low*Low[j] + nap*NapUp[j];
                q[j].y += -m.landing*LandForward[j] + shift*Shift[j] - nap*NapForward[j];
            }
            q[0].y -= .38*wash;
            for (int i = 0; i <= 8; ++i)
            {
                double t = i/8.0;
                q[Neck+i].y += (.64*wash+.73*nap)*t;
                q[Neck+i].z += nap*(NapNeck[i]-.30*t) - wash*(WashNeck[i]+.03+.09*t);
            }
            for (int k = 2; k < 4; ++k)
            {
                double hand = wash*Smooth((p[Paw(k)].z-3.7)/1.85);
                if (hand == 0) continue;
                int side = k == 2 ? -1 : 1, start = LimbStart(k);
                for (int i = 0; i <= 10; ++i)
                {
                    q[start+i].x += hand*side*WashX[i];
                    q[start+i].y += hand*(.07+.057*i+WashY[i]);
                    q[start+i].z -= hand*(.012*i+WashZ[i]);
                }
            }

            // Keep the chin pivot still while weight shifts onto the arms.
            if (nap == 0) return;
            V pivot = new V(0,-3.41,8.20)-rest[Head];
            V before = basis[Head]*pivot;
            for (int i = 0; i <= 8; ++i)
                basis[Neck+i] = M.Pitch(.17*nap*(.1+.9*i/8))*basis[Neck+i];
            V correction = before-basis[Head]*pivot;
            for (int i = 0; i <= 8; ++i) q[Neck+i] += correction*NeckWeight(i);
        }
    }
}
