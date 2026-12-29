using System;
using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    // Live counterpart of posing/retarget.py and posing/pose_guides.py.
    // Each instance owns reusable scratch space. No motion history, clip
    // names or playback time participate in the retarget.
    internal sealed partial class FittedTargets
    {
        const int Joints = 116, Handles = 87, Neck = 5, Head = 13, Tail = 58;
        static readonly int[] Rotating = { 0, 2, 26, 40, 54, 68, 100, 101 };
        static readonly int[] Trunk = { 100, 100, 101, 101, 0 };
        static int Paw(int k) => 26 + 14*k;
        static int LimbStart(int k) => 14 + 11*k;
        static double NeckWeight(int i) => .08 + .92*i/8;

        readonly double scale, floor;
        readonly V origin, headRest;
        readonly V[] rest, sourceRest, directions;
        readonly M[] inverseBase = new M[Joints], inverseBind = new M[Handles];
        readonly V[][] soles = new V[4][], toes = new V[4][];
        readonly double[][] stations = new double[4][], distances = new double[4][];
        readonly double[] cranium, tailLength;

        readonly V[] p = new V[Joints], q = new V[Handles];
        readonly M[] rotation = new M[Joints], basis = new M[Handles];

        internal FittedTargets(BinaryReader r)
        {
            if (r.ReadUInt32() != 0x31544754) throw new InvalidDataException("Expected TGT1");
            scale = r.ReadDouble();
            floor = r.ReadDouble();
            origin = new V(r);
            headRest = new V(r);
            rest = Points(r, Handles);
            sourceRest = Points(r, Joints);
            foreach (int j in Rotating) inverseBase[j] = new M(r);
            for (int k = 0; k < 4; ++k)
            {
                stations[k] = Numbers(r, 11);
                distances[k] = Numbers(r, 11);
                int start = LimbStart(k);
                for (int j = 0; j <= 10; ++j) inverseBind[start+j] = new M(r);
                soles[k] = Points(r, r.ReadInt32());
                toes[k] = Points(r, r.ReadInt32());
            }
            directions = Points(r, 512);
            cranium = Numbers(r, directions.Length);
            tailLength = Numbers(r, Handles-Tail-1);
            for (int j = Tail; j < Handles; ++j) inverseBind[j] = new M(r);
        }

        static V[] Points(BinaryReader r, int count)
        {
            if (count <= 0 || count > 65535) throw new InvalidDataException("Bad support size");
            var points = new V[count];
            for (int i = 0; i < count; ++i) points[i] = new V(r);
            return points;
        }

        static double[] Numbers(BinaryReader r, int count)
        {
            var numbers = new double[count];
            for (int i = 0; i < count; ++i) numbers[i] = r.ReadDouble();
            return numbers;
        }

        // The output is an absolute handle frame. Translation is its
        // position, before the inverse bind offset used for skinning.
        internal void Build(Matrix4x4[] actor, Matrix4x4[] target, float[] mode)
        {
            if (actor.Length < Joints || target.Length < Handles || mode.Length < 9)
                throw new ArgumentException("Expected 116 joints, 87 handles and nine posture signals");
            for (int i = 0; i < Joints; ++i)
            {
                ref readonly Matrix4x4 a = ref actor[i];
                p[i] = new V(-a.m03, -a.m23, a.m13)*scale - origin;
            }
            foreach (int j in Rotating)
                rotation[j] = M.FromActor(actor[j]) * inverseBase[j];

            var posture = new Posture(p, rotation, mode);
            TrunkAndNeck(posture);
            for (int k = 0; k < 4; ++k) Limb(k, posture);
            Guides(posture);
            SeparateFeet();
            ClearChin();
            FollowTail(posture);
            for (int j = 0; j < Handles; ++j) target[j] = basis[j].At(q[j]);
        }

        readonly struct Posture
        {
            internal readonly double hip, shoulder, bank, lowestPaw;
            internal readonly double seated, prone, sideways, stepping;
            internal readonly double seatGuide, proneGuide, airborne, wash, landing, low;

            internal Posture(V[] p, M[] rotation, float[] mode)
            {
                hip = (p[13].z + p[27].z)*.5;
                shoulder = (p[41].z + p[55].z)*.5;
                bank = Math.Abs(rotation[0].x.z);
                double rear = Math.Max(p[26].z, p[40].z);
                double front = Math.Max(p[54].z, p[68].z);
                lowestPaw = Math.Min(Math.Min(p[26].z,p[40].z), Math.Min(p[54].z,p[68].z));

                // Body compression and support transfer remain active
                // through a roll. The anatomical guides below have tighter
                // gates for a planted, upright seat or a settled chest.
                seated = Smooth((3.45-hip)/1.4);
                prone = Smooth((4.05-shoulder)/2.1);
                sideways = Smooth((bank-.62)/.30);
                double transfer = Smooth((bank-.05)/.20)*Smooth((.66-bank)/.12);
                double lift = Smooth((rear-.001)/.21);
                stepping = (1-(1-lift)*(1-transfer))*Smooth((2.48-hip)/.76)*(1-sideways);

                double upright = Smooth((.5-bank)/.35);
                seatGuide = Smooth((2.80-hip)/.66)*upright*Smooth((.35-rear)/.31);
                low = Smooth((4.64-shoulder)/2.11)*seatGuide;
                proneGuide = Smooth((3.02-shoulder)/1.11)*upright*Smooth((.34-front)/.28);
                double span = (p[26].y+p[40].y-p[54].y-p[68].y)*.5;
                double tilt = Math.Abs(p[26].z+p[40].z-p[54].z-p[68].z)*.5;
                airborne = Smooth((span-12.2)/3)*Smooth((lowestPaw-.1)/1.28)*Smooth((2.6-tilt)/1.7);
                wash = Smooth((rotation[2].y.z-.35)/.37)*seatGuide*Smooth((front-2.45)/1.75);
                landing = Smooth((4.40-shoulder)/1.21)*Smooth((hip-2.70)/.72)
                    * Smooth((.35-front)/.31)*Smooth((.42-bank)/.31);

                mode[0] = (float)seatGuide;
                mode[1] = (float)proneGuide;
                mode[2] = (float)airborne;
                mode[3] = (float)wash;
                mode[4] = (float)landing;
                mode[5] = (float)low;
                mode[6] = (float)Smooth((.05-rotation[2].y.y)/.65);
                mode[7] = (float)(Smooth((p[54].z-2.9)/2.1)*wash);
                mode[8] = (float)(Smooth((p[68].z-2.9)/2.1)*wash);
            }
        }

        static readonly double[] SeatDrop = { 0, .02, .13, .39, .70 };
        static readonly double[] ChestDrop = { .48, .58, .57, .2 };
        static readonly double[] StepLift = { 0, .07, .23, .64, .85 };

        void TrunkAndNeck(in Posture m)
        {
            double chest = m.prone*(.13+.87*m.sideways);
            for (int j = 0; j < Trunk.Length; ++j)
            {
                int a = Trunk[j];
                basis[j] = rotation[a];
                q[j] = p[a] + basis[j]*(rest[j]-sourceRest[a]);
                q[j].z -= SeatDrop[j]*m.seated;
                q[j].z -= j < 4 ? chest*ChestDrop[j] : m.prone*m.sideways*.48;
                q[j].z += StepLift[j]*m.stepping;
            }

            M head = rotation[2];
            V skull = p[2] + head*(headRest-sourceRest[2]);
            skull.z += Smooth((4.7-p[2].z)/2.45)*.61 - chest*.39;
            skull += new V(0,-.75,.19)*Smooth((head.y.z-.54)/.33);
            double clearance = .32 + .22*Smooth((head.y.z-.35)/.20);
            skull.x += Smooth((-.45-head.y.y)/.35)*clearance*Math.Tanh(p[2].x);

            for (int j = Neck; j <= Head; ++j)
            {
                double w = NeckWeight(j-Neck);
                basis[j] = M.Blend(basis[0], head, w);
                V a = q[0] + basis[0]*(rest[j]-rest[0]);
                V b = skull + head*(rest[j]-headRest);
                q[j] = Mix(a, b, w);
            }
        }
    }
}
