using System;
using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    // Matches the game tier of portrait/runtime_whiskers.py. The two
    // attachment rings, brows and ear tips never leave their head bind.
    internal sealed class WhiskerMotion
    {
        internal readonly int Head;
        internal readonly Vector3[] Points, Normals;
        internal readonly Color[] Colors;
        internal readonly int[] Triangles;
        readonly Vector3[] rest, normal;
        readonly Strand[] strands;
        readonly WhiskerContact contact;
        readonly Vector3[] centers, path;
        bool deformed;
        const float Span = .22f;

        readonly struct Strand
        {
            internal readonly int Start, Count, Side;
            internal readonly Vector3[] Rest;
            internal readonly float Response, Reach;
            internal readonly float[] Free;

            internal Strand(BinaryReader r, Vector3[] rest)
            {
                Start = r.ReadInt32();
                Count = r.ReadInt32();
                Side = r.ReadInt32();
                Rest = new Vector3[Count];
                Free = new float[Count];
                float length = 0f;
                for (int i = 0; i < Count; ++i)
                {
                    int j = Start + i*4;
                    Rest[i] = ((rest[j] + rest[j+2]) + (rest[j+1] + rest[j+3])) * .25f;
                    if (i == 0) continue;
                    length += (Rest[i] - Rest[i-1]).magnitude;
                    float t = Mathf.Clamp01((i-1) / ((Count-2) * .45f));
                    Free[i] = t*t*(3f-2f*t);
                }
                Reach = length;
                Response = Mathf.Clamp(((Rest[Count-1] - Rest[0]).magnitude - .30f) / .28f, .35f, 1f);
            }
        }

        internal WhiskerMotion(BinaryReader r)
        {
            if (r.ReadInt32() != 0x31524B57) throw new InvalidDataException("Expected WKR1");
            Head = r.ReadInt32();
            float lift = r.ReadSingle();
            int n = r.ReadInt32();
            Triangles = new int[r.ReadInt32()];
            strands = new Strand[r.ReadInt32()];
            rest = new Vector3[n];
            normal = new Vector3[n];
            Colors = new Color[n];
            for (int i = 0; i < n; ++i)
            {
                rest[i] = new Vector3(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
                normal[i] = new Vector3(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
                Colors[i] = new Color(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
            }
            for (int i = 0; i < Triangles.Length; ++i) Triangles[i] = r.ReadInt32();
            int max = 0;
            for (int i = 0; i < strands.Length; ++i)
            {
                strands[i] = new Strand(r, rest);
                max = Math.Max(strands[i].Count, max);
            }
            contact = new WhiskerContact(r, lift);
            centers = new Vector3[max];
            path = new Vector3[max];
            Points = (Vector3[])rest.Clone();
            Normals = (Vector3[])normal.Clone();
        }

        // A rigid pose only needs three new shader rows. Upload new vertices
        // on contact, and once on release to restore the original tubes.
        internal bool Pose(Matrix4x4[] skin)
        {
            Matrix4x4 head = skin[Head];
            contact.Measure(skin, head, out Vector2 left, out Vector2 right);
            var up = new Vector3(head.m20, head.m21, head.m22).normalized;
            bool reset = deformed;
            if (reset)
            {
                Array.Copy(rest, Points, rest.Length);
                Array.Copy(normal, Normals, normal.Length);
            }
            deformed = false;
            foreach (var strand in strands)
            {
                Vector2 response = strand.Side == 1 ? left : right;
                bool wash = response.x > 0f || response.y > 0f;
                bool low = Vector3.Dot(up, strand.Rest[0]) + head.m23 < Span + strand.Reach;
                if (!wash && !low) continue;
                if (wash)
                {
                    Wash(strand, response.x * strand.Response, response.y);
                    deformed = true;
                }
                if (low && Floor(strand, wash ? centers : strand.Rest, up, head.m23)) deformed = true;
            }
            return reset || deformed;
        }

        // Rotate each segment in XYZ order before summing the path. A
        // per-vertex blend towards the final pose would shorten the fan.
        void Wash(Strand s, float pressure, float lift)
        {
            centers[0] = s.Rest[0];
            centers[1] = s.Rest[1];
            for (int i = 2; i < s.Count; ++i)
            {
                float f = s.Free[i];
                float x = -.04f*pressure*f;
                float y = -s.Side*(.55f*pressure + lift)*f;
                float z = -s.Side*(.58f*pressure + .65f*lift)*f;
                float cx = Mathf.Cos(x), cy = Mathf.Cos(y), cz = Mathf.Cos(z);
                float sx = Mathf.Sin(x), sy = Mathf.Sin(y), sz = Mathf.Sin(z);
                var m = new Matrix4x4();
                m.m00 = cz*cy; m.m01 = cz*sy*sx - sz*cx; m.m02 = cz*sy*cx + sz*sx;
                m.m10 = sz*cy; m.m11 = sz*sy*sx + cz*cx; m.m12 = sz*sy*cx - cz*sx;
                m.m20 = -sy;   m.m21 = cy*sx;            m.m22 = cy*cx;
                centers[i] = centers[i-1] + m.MultiplyVector(s.Rest[i] - s.Rest[i-1]);
                int start = s.Start + i*4;
                for (int j = start; j < start+4; ++j)
                {
                    Points[j] = centers[i] + m.MultiplyVector(rest[j] - s.Rest[i]);
                    Normals[j] = m.MultiplyVector(normal[j]);
                }
            }
        }

        bool Floor(Strand s, Vector3[] source, Vector3 up, float offset)
        {
            int end = s.Count-1;
            int first = 2;
            while (first <= end && Vector3.Dot(up, source[first]) + offset >= Span) ++first;
            if (first > end) return false;

            // Ease into the floor with continuous slope. Recover the run
            // in its tangent plane from each segment's original length.
            Array.Copy(source, path, first);
            float previous = Vector3.Dot(up, source[first-1]) + offset;
            for (int i = first; i <= end; ++i)
            {
                float z = Vector3.Dot(up, source[i]) + offset;
                if (z < Span) z = Span*Span / (2*Span - z);
                float dz = z - previous;
                previous = z;
                Vector3 step = source[i] - source[i-1];
                Vector3 flat = step - up * Vector3.Dot(step, up);
                if (flat.sqrMagnitude < 1e-12f)
                {
                    float x = Mathf.Abs(up.x), y = Mathf.Abs(up.y), h = Mathf.Abs(up.z);
                    Vector3 axis = x <= y && x <= h ? Vector3.right : y <= h ? Vector3.up : Vector3.forward;
                    flat = Vector3.Cross(up, axis);
                }
                float run = Mathf.Sqrt(Mathf.Max(0f, step.sqrMagnitude - dz*dz));
                path[i] = path[i-1] + flat*(run / flat.magnitude) + up*dz;
            }

            // The bend changes the previous tangent too. Transport each
            // section by the shortest rotation between the two tangents.
            for (int i = Math.Max(2, first-1); i <= end; ++i)
            {
                int next = Math.Min(end, i+1);
                Vector3 a = (source[next] - source[i-1]).normalized;
                Vector3 b = (path[next] - path[i-1]).normalized;
                Vector3 axis = Vector3.Cross(a, b);
                float k = 1f / (1f + Vector3.Dot(a, b));
                int start = s.Start + i*4;
                for (int j = start; j < start+4; ++j)
                {
                    Points[j] = path[i] + Turn(Points[j] - source[i], axis, k);
                    Normals[j] = Turn(Normals[j], axis, k);
                }
            }
            return true;
        }

        static Vector3 Turn(Vector3 v, Vector3 axis, float k)
        {
            Vector3 cross = Vector3.Cross(axis, v);
            return v + cross + Vector3.Cross(axis, cross)*k;
        }
    }
}
