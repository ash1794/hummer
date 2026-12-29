using System;

namespace Hummer.Game
{
    internal sealed partial class FittedTargets
    {
        const int FirstTailJoint = 69, Last = Handles-1, Links = Last-Tail;

        static double Ground(int i) => i <= 6 ? .8-.54*i/6 :
            i <= 20 ? .26-.045*(i-6)/14 : .215-.095*(i-20)/8;

        static double ArcLift(int i) => i <= 6 ? .74*i/6 :
            i <= 12 ? .74+.31*(i-6)/6 : i <= 20 ? 1.05-.45*(i-12)/8 : .60-.60*(i-20)/8;

        static double Curl(int i) => i <= 3 ? .18*i/3 :
            i <= 8 ? .18+.53*(i-3)/5 : i <= 17 ? .71+.16*(i-8)/9 : .87+.05*(i-17)/11;

        void FollowTail(in Posture m)
        {
            // Recover the source directions at the sculpt link lengths.
            V root = q[4] + basis[4]*(rest[Tail]-rest[4]);
            V path = root;
            double displacement = 0;
            for (int i = 0; i <= Links; ++i)
            {
                int j = FirstTailJoint+i;
                displacement += (p[j]-sourceRest[j]).Length;
                if (i > 0) path += (p[j]-p[j-1]).Unit * tailLength[i-1];
                q[Tail+i] = path;
                q[Tail+i].z = Math.Max(path.z-m.seated*1.15, Ground(i));
            }
            double activity = Smooth(displacement / (Links+1) / 1.9);
            for (int j = Tail; j <= Last; ++j) q[j] = Mix(root+rest[j]-rest[Tail],q[j],activity);

            // Lift over the extended hocks without folding an upright tip.
            double reach = Math.Max(q[24].y,q[35].y)-q[4].y;
            double lift = Smooth((reach-3.15)/1.25)*Smooth((q[4].z+1.60-q[Last].z)/1.20);
            for (int i = 0; i <= Links; ++i) q[Tail+i].z += lift*ArcLift(i);
            for (int pass = 0; pass < 8; ++pass)
            {
                SmoothLine(q,Tail,Last,.25);
                AvoidHock(LimbStart(0));
                AvoidHock(LimbStart(1));
            }

            double curl = Smooth((3.6-m.hip)/1.55)*Smooth((5.8-m.shoulder)/2.7)
                * Smooth((q[Last].x-.2)/1.25);
            for (int i = 0; i <= Links; ++i)
            {
                V point = q[Tail+i];
                point.x += curl*Curl(i);
                for (int j = 3; j <= 4; ++j)
                {
                    V d = point-q[j];
                    double width = Smooth((2.44-Math.Sqrt(d.y*d.y+d.z*d.z))/.92)*Smooth((i-11)/7.0);
                    point.x += width*Math.Max(0,2.25-Math.Abs(d.x))*Math.Tanh(d.x*3);
                }
                q[Tail+i] = Mix(rest[Tail+i],point,activity);
            }

            // Guide the returning arc outside the calf until the tip
            // clears the hip, including the transition out of a seated tuck.
            double tuckTip = Smooth((1.2-(q[Last].y-q[4].y))/2.8);
            double calf = 2.94+.26*Smooth((p[FirstTailJoint+Links].z-p[FirstTailJoint].z)/1.50);
            for (int i = 0; i <= Links; ++i)
            {
                V d = q[Tail+i]-q[4];
                double heel = Smooth((d.y+4.4)/2.6)*Smooth((2-d.y)/1.35);
                double tuck = heel*Smooth(((double)i/Links-.24)/.43)*tuckTip;
                q[Tail+i].x += .92*tuck*Math.Max(0,calf-Math.Abs(d.x))*Math.Tanh(d.x*3);
            }
            Uncoil();
            Transport();
        }

        void AvoidHock(int start)
        {
            for (int i = 1; i <= Links; ++i)
            {
                V point = q[Tail+i];
                double radius = 1.36-.36*(i-1)/(Links-1);
                double nearest = radius*radius;
                int index = -1;
                for (int j = start+3; j <= start+10; ++j)
                {
                    double square = (point-q[j]).Square;
                    if (square >= nearest) continue;
                    index = j;
                    nearest = square;
                }
                if (index < 0) continue;
                double length = Math.Sqrt(nearest);
                q[Tail+i] += (point-q[index])*(.33*(radius-length)/Math.Max(length,1e-15));
            }
        }

        void Uncoil()
        {
            // A compressed outer link can reverse the tangent at the tip.
            // Pass the bend down the chain inside a forward cone.
            const int first = 2*Links/3;
            double ratio = 1;
            for (int i = first; i < Links; ++i)
                ratio = Math.Min(ratio,(q[Tail+i+1]-q[Tail+i]).Length/tailLength[i]);
            if (ratio >= .77) return;
            double weight = Smooth((.77-ratio)/.38);
            V original = q[Tail+first];
            V previous = original-q[Tail+first-1];
            for (int i = first; i < Links; ++i)
            {
                V d = q[Tail+i+1]-original;
                original = q[Tail+i+1];
                V tangent = previous.Unit, v = d*(1/tailLength[i]);
                double along = tangent.Dot(v);
                V guided = tangent*Math.Max(.78,along) + (v-tangent*along)*.31;
                double length = guided.Length;
                V arc = guided*(Math.Min(1.02,Math.Max(.78,length))/length);
                previous = d + (arc-v)*(weight*tailLength[i]);
                q[Tail+i+1] = q[Tail+i]+previous;
            }
        }

        void Transport()
        {
            V lateral = basis[4].x;
            for (int i = Tail; i <= Last; ++i)
            {
                V a = q[i == Tail ? i : i-1], b = q[i == Last ? i : i+1];
                V tangent = (b-a).Unit;
                if (i > Tail) lateral = (lateral-tangent*lateral.Dot(tangent)).Unit;
                basis[i] = M.Frame(tangent,lateral)*inverseBind[i];
            }
        }
    }
}
