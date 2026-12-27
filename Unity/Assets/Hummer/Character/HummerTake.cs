using System;
using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    internal struct HummerJoint
    {
        internal Vector3 P, S;
        internal Quaternion Q;

        internal static HummerJoint Between(HummerJoint a,HummerJoint b,float t)
        {
            // Choose the closest hemisphere at clip boundaries as well as
            // between samples. Keep interpolation in the managed pose loop.
            float x = 1f-t, y = Quaternion.Dot(a.Q,b.Q) < 0f ? -t : t;
            return new HummerJoint {
                P = Vector3.LerpUnclamped(a.P,b.P,t),
                S = Vector3.LerpUnclamped(a.S,b.S,t),
                Q = new Quaternion(x*a.Q.x+y*b.Q.x,x*a.Q.y+y*b.Q.y,
                    x*a.Q.z+y*b.Q.z,x*a.Q.w+y*b.Q.w).normalized
            };
        }
    }

    // Reusable scratch buffers. Pose playback never allocates a frame.
    internal sealed class HummerPose
    {
        internal readonly HummerJoint[] Joints;
        internal Vector4 Gaze, Whiskers;

        internal HummerPose(int count) { Joints = new HummerJoint[count]; }

        internal void Copy(HummerPose source)
        {
            Array.Copy(source.Joints,Joints,Joints.Length);
            Gaze = source.Gaze;
            Whiskers = source.Whiskers;
        }

        internal void Mix(HummerPose other,float t)
        {
            if (t <= 0f) return;
            if (t >= 1f) { Copy(other); return; }
            for (int i = 0; i < Joints.Length; i++)
                Joints[i] = HummerJoint.Between(Joints[i],other.Joints[i],t);
            Gaze = Vector4.LerpUnclamped(Gaze,other.Gaze,t);
            Whiskers = Vector4.LerpUnclamped(Whiskers,other.Whiskers,t);
        }
    }

    internal sealed class HummerTake
    {
        internal readonly float Duration;
        readonly float loop;
        readonly int count;
        readonly HummerJoint[] joints;
        readonly Vector4[] gaze, whiskers;

        internal HummerTake(BinaryReader reader,int nodes)
        {
            Duration = reader.ReadSingle();
            loop = reader.ReadSingle();
            count = reader.ReadInt32();
            if (count < 2 || count > 10000 || !(Duration > 0f && loop < Duration))
                throw new InvalidDataException("Invalid Hummer take");
            joints = new HummerJoint[nodes*count];
            gaze = new Vector4[count];
            whiskers = new Vector4[count];
            var min = new float[nodes*10+8];
            var step = new float[min.Length];
            var row = new float[min.Length];
            int length = 0;
            for (int j = 0; j < min.Length; j++)
            {
                min[j] = reader.ReadSingle();
                step[j] = reader.ReadSingle();
                if (step[j] != 0) length += 2*count;
            }
            // Each animated channel stores two byte planes of signed
            // second differences. Integrate modulo 2^16 before scaling,
            // so even a long take cannot accumulate floating-point drift.
            var packed = reader.ReadBytes(length);
            if (packed.Length != length) throw new EndOfStreamException();
            var value = new int[min.Length];
            var velocity = new int[min.Length];
            for (int f = 0; f < count; f++)
            {
                int at = f;
                for (int j = 0; j < min.Length; j++)
                {
                    if (step[j] == 0) { row[j] = min[j]; continue; }
                    int code = packed[at] | (packed[at+count] << 8);
                    int delta = (code >> 1) ^ -(code & 1);
                    velocity[j] = (velocity[j]+delta) & 65535;
                    value[j] = (value[j]+velocity[j]) & 65535;
                    row[j] = min[j]+value[j]*step[j];
                    at += 2*count;
                }
                int k = 0;
                for (int j = 0; j < nodes; j++,k+=10)
                {
                    joints[f*nodes+j] = new HummerJoint {
                        P = new Vector3(row[k],row[k+1],row[k+2]),
                        Q = new Quaternion(row[k+3],row[k+4],row[k+5],row[k+6]).normalized,
                        S = new Vector3(row[k+7],row[k+8],row[k+9])
                    };
                }
                gaze[f] = new Vector4(row[k],row[k+1],row[k+2],row[k+3]);
                whiskers[f] = new Vector4(row[k+4],row[k+5],row[k+6],row[k+7]);
            }
        }

        internal void Sample(HummerPose pose,float age)
        {
            if (age > Duration && loop >= 0f) age = loop + (age-loop)%(Duration-loop);
            float f = Mathf.Clamp01(age/Duration)*(count-1);
            int a = Math.Min((int)f,count-2), n = pose.Joints.Length;
            float t = f-a;
            for (int i = 0; i < n; i++)
                pose.Joints[i] = HummerJoint.Between(joints[a*n+i],joints[(a+1)*n+i],t);
            pose.Gaze = Vector4.LerpUnclamped(gaze[a],gaze[a+1],t);
            pose.Whiskers = Vector4.LerpUnclamped(whiskers[a],whiskers[a+1],t);
        }
    }
}
