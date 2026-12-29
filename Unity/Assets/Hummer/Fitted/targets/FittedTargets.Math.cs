using System;
using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    internal sealed partial class FittedTargets
    {
        // Work in the registered sculpt space until the solver boundary.
        // In particular, keep doubles through tail transport and near-180°
        // rotation blends. Rounding either input can change the turn axis.
        struct V
        {
            internal double x, y, z;
            internal V(double x, double y, double z)
            {
                this.x = x;
                this.y = y;
                this.z = z;
            }

            internal V(BinaryReader r) : this(r.ReadDouble(), r.ReadDouble(), r.ReadDouble()) {}
            internal double Square => x*x + y*y + z*z;
            internal double Length => Math.Sqrt(Square);
            internal V Unit => this * (1 / Math.Max(1e-15, Length));
            internal double Dot(V b) => x*b.x + y*b.y + z*b.z;
            internal V Cross(V b) => new V(y*b.z - z*b.y, z*b.x - x*b.z, x*b.y - y*b.x);
            public static V operator +(V a, V b) => new V(a.x+b.x, a.y+b.y, a.z+b.z);
            public static V operator -(V a, V b) => new V(a.x-b.x, a.y-b.y, a.z-b.z);
            public static V operator *(V a, double t) => new V(a.x*t, a.y*t, a.z*t);
        }

        static readonly V Right = new V(1, 0, 0);

        readonly struct M
        {
            // Columns of a proper rotation.
            internal readonly V x, y, z;
            internal M(V x, V y, V z)
            {
                this.x = x;
                this.y = y;
                this.z = z;
            }

            internal M(BinaryReader r) : this(new V(r), new V(r), new V(r)) {}
            internal M Transpose => new M(new V(x.x,y.x,z.x), new V(x.y,y.y,z.y), new V(x.z,y.z,z.z));
            internal V TransformBack(V v) => new V(x.Dot(v), y.Dot(v), z.Dot(v));
            public static V operator *(M a, V v) => a.x*v.x + a.y*v.y + a.z*v.z;
            public static M operator *(M a, M b) => new M(a*b.x, a*b.y, a*b.z);

            internal Matrix4x4 At(V p) => new Matrix4x4 {
                m00=(float)x.x, m01=(float)y.x, m02=(float)z.x, m03=(float)p.x,
                m10=(float)x.y, m11=(float)y.y, m12=(float)z.y, m13=(float)p.y,
                m20=(float)x.z, m21=(float)y.z, m22=(float)z.z, m23=(float)p.z,
                m33=1
            };

            internal static M FromActor(in Matrix4x4 m)
            {
                // Conjugate by the actor-to-sculpt basis (-x,-z,y). The live
                // skeleton has positive, nonuniform scale and some shear.
                V x = new V(m.m00, m.m20, -m.m10);
                V y = new V(m.m02, m.m22, -m.m12);
                V z = new V(-m.m01, -m.m21, m.m11);

                // Scaled Newton polar decomposition. Balance the matrix
                // and its inverse transpose at every iteration so even
                // a strongly compressed axis recovers its orientation.
                for (int i = 0; i < 8; ++i)
                {
                    V a = y.Cross(z), b = z.Cross(x), c = x.Cross(y);
                    double determinant = x.Dot(a);
                    if (determinant <= 0)
                        throw new ArgumentException("Expected positive-scale actor joints");
                    double ratio = (a.Square+b.Square+c.Square) / (x.Square+y.Square+z.Square);
                    double scale = Math.Sqrt(Math.Sqrt(ratio) / determinant);
                    double inverse = .5 / (scale * determinant);
                    V dx = x*(.5*scale-1) + a*inverse;
                    V dy = y*(.5*scale-1) + b*inverse;
                    V dz = z*(.5*scale-1) + c*inverse;
                    x += dx;
                    y += dy;
                    z += dz;
                    if (dx.Square + dy.Square + dz.Square < 1e-28) break;
                }
                return new M(x, y, z);
            }

            internal static M Frame(V tangent, V lateral)
            {
                V z = tangent.Unit;
                V y = z.Cross(lateral).Unit;
                return new M(y.Cross(z), y, z);
            }

            internal static M Pitch(double radians)
            {
                double c = Math.Cos(radians), s = Math.Sin(radians);
                return new M(Right, new V(0,c,s), new V(0,-s,c));
            }

            internal static M Blend(M from, M to, double amount)
            {
                if (amount == 0) return from;
                if (amount == 1) return to;
                // Log of the relative rotation followed by a fractional
                // turn about its axis, matching SciPy's shortest arc.
                M d = to * from.Transpose;
                V v = new V(d.y.z-d.z.y, d.z.x-d.x.z, d.x.y-d.y.x);
                double sine = v.Length, cosine = d.x.x + d.y.y + d.z.z - 1;
                if (sine < 1e-14 && cosine > 0) return from;
                V axis;
                if (sine < 1e-7 && cosine < 0)
                {
                    // Near pi use the largest column of the symmetric
                    // component after removing the cosine on the diagonal.
                    V e = d.x.x >= d.y.y && d.x.x >= d.z.z ? Right :
                        d.y.y >= d.z.z ? new V(0,1,0) : new V(0,0,1);
                    axis = (d*e + d.TransformBack(e) - e*cosine).Unit;
                    if (axis.Dot(v) < 0) axis = axis * -1;
                }
                else axis = v * (1 / sine);
                double angle = amount * Math.Atan2(sine, cosine);
                double s = Math.Sin(angle), c = Math.Cos(angle);
                V Turn(V p) => p*c + axis.Cross(p)*s + axis*((1-c)*axis.Dot(p));
                return new M(Turn(from.x), Turn(from.y), Turn(from.z));
            }
        }

        static double Smooth(double t) => t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t);
        static V Mix(V a, V b, double weight) => a + (b-a)*weight;

        // Each smoothing pass reads the original left, centre and right,
        // including at the boundaries of the in-place scratch array.
        static void SmoothLine(V[] line, int start, int end, double weight)
        {
            V previous = line[start];
            for (int i = start+1; i < end; ++i)
            {
                V center = line[i];
                line[i] = center*(1-2*weight) + (previous + line[i+1])*weight;
                previous = center;
            }
        }
    }
}
