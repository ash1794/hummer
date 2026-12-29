using System;

namespace Hummer.Game
{
    internal sealed partial class FittedTargets
    {
        static readonly double[] HindFloor = { 3.3,3,2.8,2.55,2.27,2,1.62,1.35,1,.73,.45 };
        static readonly double[] SquatDrop = { .55,.66,.65,.66,.61,.65,.9,.78,.45,.28,0 };
        static readonly double[] SquatOut = { .45,.73,.8,.88,.89,.80,.72,.54,.40,.25,0 };
        static readonly double[] SquatBack = { 0,-.35,-.45,-.38,-.07,.12,.23,.36,.17,.1,0 };
        static readonly double[] FoldLift = { .59,.92,1.1,1.06,.95,.76,.32,.12,.02,0,0 };
        static readonly double[] FoldOut = { .23,.48,.59,.64,.59,.46,.34,.22,.12,.06,0 };
        static readonly double[] ForeFloor = { 2.62,2.26,2.11,1.8,1.55,1.27,1.06,.88,.78,.58,.43 };
        static readonly double[] BendOut = { .12,.25,.35,.4,.4,.4,.36,.34,.25,.17,0 };
        static readonly double[] ForeRoll = { .05,.11,.19,.23,.31,.42,.55,.66,.69,.67,.54 };
        static readonly double[] HindRoll = { .24,.57,.76,.81,.76,.63,.55,.42,.27,.16,0 };

        readonly V[] line = new V[11];

        M LimbFrame(int start, int i, V[] points, int offset)
        {
            V a = points[offset + (i > 0 ? i-1 : 0)];
            V b = points[offset + (i < 10 ? i+1 : 10)];
            return M.Frame(b-a, Right) * inverseBind[start+i];
        }

        void Limb(int k, in Posture m)
        {
            bool front = k >= 2;
            int start = LimbStart(k), end = start+10, paw = Paw(k), side = k%2 == 0 ? -1 : 1;
            double slide = Smooth(((p[paw]-sourceRest[paw]).Length-.10)/2.15);
            double squat = m.seated*Smooth(1-m.bank/.80);
            double folded = Smooth((p[paw].z-.002)/.30)*Smooth((3-p[paw-13].z)/1.15)*(1-m.sideways);
            folded = Math.Max(folded,m.stepping);
            double bend = Smooth((3.5-p[paw-13].z)/1.5);
            V claw = rest[end]-sourceRest[paw];
            double displacement = 0;

            // Sample the source stations, retaining the standing offsets
            // at rest and blending toward pad offsets as the limb swings.
            for (int i = 0; i <= 10; ++i)
            {
                int j = start+i;
                double u = stations[k][i];
                int index = Math.Min((int)u, 12), joint = paw-13+index;
                V src = Mix(p[joint], p[joint+1], u-index);
                V reference = Mix(sourceRest[joint], sourceRest[joint+1], u-index);
                displacement += (src-reference).Length;
                V offset = rest[j]-reference;
                line[i] = src+offset;
                V dst = src + Mix(offset, new V(offset.x,claw.y,.04*i), slide);
                if (front)
                {
                    dst.z = Math.Max(dst.z,ForeFloor[i]);
                    dst.x += side*bend*BendOut[i];
                }
                else
                {
                    dst.z = Math.Max(dst.z,HindFloor[i]) - squat*SquatDrop[i] + folded*FoldLift[i];
                    dst.x += side*(squat*SquatOut[i] + folded*FoldOut[i]);
                    dst.y += squat*SquatBack[i];
                }
                q[j] = dst;
            }
            for (int pass = 0; pass < 3; ++pass) SmoothLine(q,start,end,.25);
            double activity = Smooth(displacement / 11 / .90);
            for (int i = 0; i <= 10; ++i) q[start+i] = Mix(line[i], q[start+i], activity);
            for (int i = 0; i < 10; ++i) basis[start+i] = LimbFrame(start,i,q,start);

            // Rigid planted sole. A raised forepaw rotates with the wrist
            // so its dorsal surface can meet the cheek during grooming.
            double relaxed = front ? Smooth((p[paw].z-1.65)/2.55) : 0;
            claw.y *= 1-relaxed;
            q[end] = p[paw] + rotation[paw]*claw + new V(side,0,-1)*(.13*relaxed);
            basis[end] = M.Blend(rotation[paw],basis[end-2],.80*relaxed);
            double support = PadHeight(k);
            q[end].z = support + Smooth((p[paw].z-.0001)/.14)*Math.Max(0,q[end].z-support);

            V torso = rotation[front ? 100 : 0].x * side;
            V delta = (torso + new V(0,0,1.35)).Unit * Smooth((torso.z-.18)/.68);
            double[] roll = front ? ForeRoll : HindRoll;
            for (int i = 0; i <= 10; ++i)
            {
                q[start+i] += delta * (roll[i]*(i == 10 ? Smooth(p[paw].z/.25) : 1));
                if (i < 10) q[start+i].z -= m.prone*m.sideways*(.62-.39*i/9);
            }
        }

        static double Minimum(V[] points, V direction, double stop = double.NegativeInfinity)
        {
            double best = double.PositiveInfinity;
            for (int i = 0; i < points.Length; ++i)
            {
                double x = points[i].Dot(direction);
                if (x <= stop) return x;
                if (x < best) best = x;
            }
            return best;
        }

        double PadHeight(int k)
        {
            M r = basis[LimbStart(k)+10];
            return floor - Minimum(soles[k],new V(r.x.z,r.y.z,r.z.z));
        }

        void MoveLimb(int k, V delta)
        {
            int start = LimbStart(k);
            for (int i = 1; i <= 10; ++i) q[start+i] += delta*Smooth(i*.1);
        }

        void SeparateFeet()
        {
            for (int i = 0; i < 4; ++i)
            for (int j = i+1; j < 4; ++j)
            {
                int a = LimbStart(i)+10, b = LimbStart(j)+10;
                V d = q[a]-q[b];
                if (d.Square > 2.5*2.5) continue;
                double ma = Smooth((p[Paw(i)].z-.0001)/.36), mb = Smooth((p[Paw(j)].z-.0001)/.36);
                if (ma+mb <= 0) continue;

                V direction = d.Unit;
                if (i/2 == j/2)
                    direction = (direction*.65 - rotation[i > 1 ? 100 : 0].x*.35).Unit;
                double gap = d.Dot(direction)
                    + Minimum(toes[i], basis[a].TransformBack(direction))
                    + Minimum(toes[j], basis[b].TransformBack(direction * -1));
                if (gap >= .10) continue;

                V move = direction*(.10-gap);
                MoveLimb(i, move*(ma/(ma+mb)));
                MoveLimb(j, move*(-mb/(ma+mb)));
                q[a].z = Math.Max(q[a].z,PadHeight(i));
                q[b].z = Math.Max(q[b].z,PadHeight(j));
            }

            // A swinging hind paw can still meet the carpus after
            // separating the toes, especially during a fast turn.
            for (int k = 0; k < 2; ++k)
            {
                V d = q[LimbStart(k)+10]-q[LimbStart(k+2)+10];
                double reach = Smooth((1.10-Math.Abs(d.x))/.48)*Smooth((2.10-Math.Abs(d.z))/.56);
                double move = reach*Math.Max(0,1.59-d.y)*Smooth((d.y+.4)/.63);
                double a = Smooth((p[Paw(k)].z-.0001)/.33), b = Smooth((p[Paw(k+2)].z-.0001)/.33);
                if (move <= 0 || a+b <= 0) continue;
                MoveLimb(k, new V(0,move*a/(a+b),0));
                MoveLimb(k+2, new V(0,-move*b/(a+b),0));
            }
        }

        void ClearChin()
        {
            for (int k = 2; k < 4; ++k)
            {
                int paw = LimbStart(k)+10;
                V offset = q[paw]-q[Head];
                if (offset.Square > 16) continue;
                double best = double.NegativeInfinity;
                V push = default;
                for (int j = 0; j < directions.Length; ++j)
                {
                    V d = basis[Head]*directions[j];
                    double bound = d.Dot(offset)-cranium[j];
                    // A direction can be abandoned as soon as one toe
                    // falls inside the best separating plane so far.
                    double gap = bound + Minimum(toes[k],basis[paw].TransformBack(d),best-bound);
                    if (gap <= best) continue;
                    best = gap;
                    push = d;
                    if (best >= .11) break;
                }
                if (best >= .11) continue;
                push = push*(.11-best);
                double mix = Smooth((q[paw].z-.78)/1.45);
                MoveLimb(k,push*mix);
                for (int i = Neck; i <= Head; ++i) q[i] -= push*((1-mix)*NeckWeight(i-Neck));
            }
        }
    }
}
