using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    // Only the pressure measurements need the moving skin. The visible
    // whiskers stay in the head's rest frame until the vertex shader.
    internal sealed class WhiskerContact
    {
        readonly struct Paw
        {
            readonly int[] joints;
            readonly Vector4[] points;

            internal Paw(BinaryReader r)
            {
                joints = new int[r.ReadInt32()];
                points = new Vector4[joints.Length];
                for (int i = 0; i < points.Length; ++i)
                {
                    joints[i] = r.ReadInt32();
                    points[i] = new Vector4(r.ReadSingle(), r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
                }
            }

            internal Vector3 Center(Matrix4x4[] skin)
            {
                Vector3 center = Vector3.zero;
                for (int i = 0; i < joints.Length; ++i)
                    center += (Vector3)(skin[joints[i]] * points[i]);
                return center;
            }
        }

        // Each patch uses one to four bones shared by all of its points.
        // The union of the transformed rest boxes encloses their convex
        // blends, even when a bone stretches. Skin only the nearby patches.
        readonly struct Patch
        {
            readonly int[] bones;
            readonly Vector3[] points;
            readonly float[] weights;
            readonly Vector3 center, extent;

            internal Patch(BinaryReader r)
            {
                bones = new int[r.ReadInt32()];
                points = new Vector3[r.ReadInt32()];
                weights = new float[points.Length * bones.Length];
                for (int i = 0; i < bones.Length; ++i) bones[i] = r.ReadInt32();
                Vector3 low = Vector3.positiveInfinity, high = Vector3.negativeInfinity;
                int k = 0;
                for (int i = 0; i < points.Length; ++i)
                {
                    var p = new Vector3(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
                    points[i] = p;
                    low = Vector3.Min(low, p);
                    high = Vector3.Max(high, p);
                    for (int j = 0; j < bones.Length; ++j) weights[k++] = r.ReadSingle();
                }
                center = (low + high) * .5f;
                extent = (high - low) * .5f;
            }

            internal void Measure(Matrix4x4[] skin, Probe[] probes)
            {
                Vector3 low = Vector3.positiveInfinity, high = Vector3.negativeInfinity;
                foreach (int bone in bones)
                {
                    Matrix4x4 m = skin[bone];
                    Vector3 c = m.MultiplyPoint3x4(center);
                    Vector3 e = new Vector3(
                        Mathf.Abs(m.m00)*extent.x + Mathf.Abs(m.m01)*extent.y + Mathf.Abs(m.m02)*extent.z,
                        Mathf.Abs(m.m10)*extent.x + Mathf.Abs(m.m11)*extent.y + Mathf.Abs(m.m12)*extent.z,
                        Mathf.Abs(m.m20)*extent.x + Mathf.Abs(m.m21)*extent.y + Mathf.Abs(m.m22)*extent.z);
                    low = Vector3.Min(low, c - e);
                    high = Vector3.Max(high, c + e);
                }

                bool nearby = false;
                for (int j = 0; j < probes.Length; ++j)
                {
                    Vector3 p = probes[j].Target;
                    Vector3 nearest = Vector3.Min(Vector3.Max(low, p), high);
                    // Guard roundoff in the float skin and weight sums.
                    if ((p - nearest).sqrMagnitude <= probes[j].Squared + .001f)
                    {
                        nearby = true;
                        break;
                    }
                }
                if (!nearby) return;

                int k = 0;
                foreach (var point in points)
                {
                    Vector3 p = Vector3.zero;
                    foreach (int bone in bones)
                        p += skin[bone].MultiplyPoint3x4(point) * weights[k++];
                    for (int j = 0; j < probes.Length; ++j)
                        probes[j].Squared = Mathf.Min(probes[j].Squared, (p - probes[j].Target).sqrMagnitude);
                }
            }
        }

        struct Probe
        {
            internal readonly Vector3 Target;
            internal float Squared;
            internal Probe(Vector3 target, float far)
            {
                Target = target;
                Squared = far*far;
            }
        }

        readonly Paw left, right;
        readonly Patch[] spine, leftLeg, rightLeg;
        readonly Probe[] chest = new Probe[4], wrist = new Probe[1];
        readonly float wristLift;

        internal WhiskerContact(BinaryReader r, float lift)
        {
            wristLift = lift;
            left = new Paw(r);
            right = new Paw(r);
            spine = ReadPatches(r);
            leftLeg = ReadPatches(r);
            rightLeg = ReadPatches(r);
        }

        static Patch[] ReadPatches(BinaryReader r)
        {
            var result = new Patch[r.ReadInt32()];
            for (int i = 0; i < result.Length; ++i) result[i] = new Patch(r);
            return result;
        }

        static float Approach(float squared, float near, float far)
        {
            if (squared >= far*far) return 0f;
            float u = Mathf.Clamp01((far - Mathf.Sqrt(squared)) / (far - near));
            return u*u*(3f - 2f*u);
        }

        internal void Measure(Matrix4x4[] skin, Matrix4x4 head, out Vector2 l, out Vector2 r)
        {
            // Head is rigid. Move six targets to the posed sculpt instead of
            // transforming every skin sample back into the head's rest frame.
            chest[0] = new Probe(head.MultiplyPoint3x4(new Vector3(1.2f, -3.65f, 8.56f)), 1.12f);
            chest[1] = new Probe(head.MultiplyPoint3x4(new Vector3(-1.2f, -3.65f, 8.56f)), 1.12f);
            chest[2] = new Probe(head.MultiplyPoint3x4(new Vector3(2.31f, -2.98f, 8.16f)), .39f);
            chest[3] = new Probe(head.MultiplyPoint3x4(new Vector3(-2.31f, -2.98f, 8.16f)), .39f);
            foreach (var patch in spine) patch.Measure(skin, chest);
            l = Response(skin, head, left, leftLeg, 1, 0);
            r = Response(skin, head, right, rightLeg, -1, 1);
        }

        Vector2 Response(Matrix4x4[] skin, Matrix4x4 head, Paw paw, Patch[] leg, int side, int i)
        {
            wrist[0] = new Probe(head.MultiplyPoint3x4(new Vector3(side*.62f, -4.09f, 8.2f)), .32f);
            foreach (var patch in leg) patch.Measure(skin, wrist);
            float pressure = Approach((paw.Center(skin) - chest[i].Target).sqrMagnitude, .75f, 2.1f);
            float lift = Mathf.Max(.86f * Approach(chest[i].Squared, .45f, 1.12f),
                                   .11f * Approach(chest[i+2].Squared, .11f, .39f));
            return new Vector2(pressure, Mathf.Max(lift, wristLift * Approach(wrist[0].Squared, .105f, .32f)));
        }
    }
}
