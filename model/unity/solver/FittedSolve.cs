// Live elastic fit in sculpt space. Each control contributes three basis
// columns followed by an absolute pivot. The rigid skull and four paws
// remain exact through the solve, pose correctives and contact projection.
using System;
using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    internal sealed partial class FittedSolve
    {
        const int Handles = 87, Rows = 4 * Handles;
        readonly V[] origin = new V[Handles], goal = new V[Rows], x = new V[Rows],
            rhs = new V[Rows], rotations = new V[3 * Handles];
        readonly double[] inverseDiagonal = new double[Rows];
        readonly Sparse upper, lower, fixedTerms, influence, field;
        readonly Corrective body, tail;
        readonly Surface surface;

        struct V
        {
            public double X, Y, Z;
            public V(double x, double y, double z) { X = x; Y = y; Z = z; }
            public V(BinaryReader r) : this(r.ReadSingle(), r.ReadSingle(), r.ReadSingle()) {}
            public double Norm2 => X * X + Y * Y + Z * Z;
            public double Dot(V b) => X * b.X + Y * b.Y + Z * b.Z;
            public V Unit() => this * (1 / Math.Sqrt(Math.Max(Norm2, 1e-24)));
            public V Cross(V b) => new V(Y*b.Z - Z*b.Y, Z*b.X - X*b.Z, X*b.Y - Y*b.X);
            public static V operator +(V a, V b) => new V(a.X+b.X, a.Y+b.Y, a.Z+b.Z);
            public static V operator -(V a, V b) => new V(a.X-b.X, a.Y-b.Y, a.Z-b.Z);
            public static V operator *(V a, double b) => new V(a.X*b, a.Y*b, a.Z*b);
        }

        // Entries of the upper and lower factors reference completed rows
        // during substitution. Rigid rows have no off-diagonal entries.
        sealed class Sparse
        {
            readonly int[] row, index;
            readonly double[] value;
            public Sparse(BinaryReader r)
            {
                int rows = r.ReadInt32(), cols = r.ReadInt32(), n = r.ReadInt32();
                if (rows > Rows || cols > Rows || n > rows * cols)
                    throw new InvalidDataException("Unexpected elastic matrix dimensions");
                row = new int[rows + 1];
                index = new int[n];
                value = new double[n];
                for (int i=0; i<=rows; i++) row[i] = r.ReadInt32();
                for (int i=0; i<n; i++) index[i] = r.ReadUInt16();
                for (int i=0; i<n; i++) value[i] = r.ReadDouble();
            }

            public V Row(int i, V[] src)
            {
                V sum = default;
                int end = row[i+1];
                for (int k=row[i]; k<end; k++)
                {
                    ref V v = ref src[index[k]];
                    double scale = value[k];
                    sum.X += v.X * scale;
                    sum.Y += v.Y * scale;
                    sum.Z += v.Z * scale;
                }
                return sum;
            }
        }

        internal FittedSolve(BinaryReader r)
        {
            if (r.ReadInt32() != 0x534f4c31)
                throw new InvalidDataException("Expected a fitted solve");
            for (int i=0; i<Handles; i++) origin[i] = new V(r);
            upper = new Sparse(r);
            lower = new Sparse(r);
            for (int i=0; i<Rows; i++) inverseDiagonal[i] = r.ReadDouble();
            fixedTerms = new Sparse(r);
            influence = new Sparse(r);
            field = new Sparse(r);
            body = new Corrective(r);
            tail = new Corrective(r);
            surface = new Surface(r, origin, inverseDiagonal, ElasticInverse());
        }

        // Batch three unit forces per triangular solve to recover the
        // pressure metric on load without shipping another dense table.
        double[] ElasticInverse()
        {
            double[] result=new double[Rows*Rows];
            for (int col=0; col<Rows; col+=3)
            {
                for (int i=Rows-1; i>=0; i--)
                {
                    V force=new V(i==col ? 1 : 0, i==col+1 ? 1 : 0, i==col+2 ? 1 : 0);
                    x[i]=(force-upper.Row(i,x))*inverseDiagonal[i];
                }
                for (int i=0; i<Rows; i++)
                {
                    x[i]=(x[i]-lower.Row(i,x))*inverseDiagonal[i];
                    result[col*Rows+i]=x[i].X;
                    result[(col+1)*Rows+i]=x[i].Y;
                    result[(col+2)*Rows+i]=x[i].Z;
                }
            }
            return result;
        }

        internal void Solve(Matrix4x4[] target, float[] mode, Matrix4x4[] skin)
        {
            for (int i=0; i<Handles; i++)
            {
                ref Matrix4x4 a = ref target[i];
                goal[4*i]   = rotations[3*i]   = new V(a.m00, a.m10, a.m20);
                goal[4*i+1] = rotations[3*i+1] = new V(a.m01, a.m11, a.m21);
                goal[4*i+2] = rotations[3*i+2] = new V(a.m02, a.m12, a.m22);
                goal[4*i+3] = new V(a.m03, a.m13, a.m23);
            }
            for (int i=0; i<Rows; i++) rhs[i] = fixedTerms.Row(i, goal);
            for (int n=0; n<4; n++) Relax(n != 0);

            // Both descriptors must see the same elastic pose.
            body.Evaluate(goal, x, mode);
            tail.Evaluate(goal, x, mode);
            body.Apply(x, inverseDiagonal);
            tail.Apply(x, inverseDiagonal);
            surface.Resolve(x);

            for (int i=0; i<Handles; i++)
            {
                V a=x[4*i], b=x[4*i+1], c=x[4*i+2], p=origin[i];
                V d=x[4*i+3] - a*p.X - b*p.Y - c*p.Z;
                skin[i] = new Matrix4x4 {
                    m00=(float)a.X, m01=(float)b.X, m02=(float)c.X, m03=(float)d.X,
                    m10=(float)a.Y, m11=(float)b.Y, m12=(float)c.Y, m13=(float)d.Y,
                    m20=(float)a.Z, m21=(float)b.Z, m22=(float)c.Z, m23=(float)d.Z, m33=1
                };
            }
        }

        void Relax(bool rotate)
        {
            if (rotate)
                for (int k=0; k<rotations.Length; k+=3)
                    Polar(field.Row(k,x), field.Row(k+1,x), field.Row(k+2,x), k);

            for (int i=Rows-1; i>=0; i--)
                x[i] = (rhs[i] + influence.Row(i, rotations) - upper.Row(i,x)) * inverseDiagonal[i];
            for (int i=0; i<Rows; i++)
                x[i] = inverseDiagonal[i] == 0 ? goal[i] :
                    (x[i] - lower.Row(i,x)) * inverseDiagonal[i];
        }

        // Scaled Newton polar iteration. A reflected or singular frame
        // needs a proper rotation even at the inside of a tight wrist bend.
        void Polar(V a, V b, V c, int k)
        {
            for (int pass=0; pass<5; pass++)
            {
                V u=b.Cross(c), v=c.Cross(a), w=a.Cross(b);
                double det=a.Dot(u);
                if (det < 1e-9)
                {
                    Proper(ref a,ref b,ref c);
                    break;
                }
                double scale=Math.Sqrt(Math.Sqrt((u.Norm2+v.Norm2+w.Norm2) /
                                                  (a.Norm2+b.Norm2+c.Norm2)) / det);
                double inv=.5/(det*scale);
                a=a*(.5*scale)+u*inv;
                b=b*(.5*scale)+v*inv;
                c=c*(.5*scale)+w*inv;
            }
            rotations[k]=a;
            rotations[k+1]=b;
            rotations[k+2]=c;
        }

        static void Orthogonalize(ref V a, ref V b, ref V u, ref V v)
        {
            double ab=a.Dot(b);
            if (Math.Abs(ab) < 1e-15) return;
            double t=(b.Norm2-a.Norm2)/(2*ab);
            t=(t>=0 ? 1 : -1)/(Math.Abs(t)+Math.Sqrt(1+t*t));
            double cos=1/Math.Sqrt(1+t*t), sin=cos*t;
            V old=a;
            a=old*cos-b*sin;
            b=old*sin+b*cos;
            old=u;
            u=old*cos-v*sin;
            v=old*sin+v*cos;
        }

        // One-sided Jacobi SVD. Complete the smallest axis by a cross
        // product, equivalent to the determinant fix on the last SVD row.
        static void Proper(ref V a, ref V b, ref V c)
        {
            V u=new V(1,0,0), v=new V(0,1,0), w=new V(0,0,1);
            for (int j=0; j<6; j++)
            {
                Orthogonalize(ref a,ref b,ref u,ref v);
                Orthogonalize(ref a,ref c,ref u,ref w);
                Orthogonalize(ref b,ref c,ref v,ref w);
            }
            double aa=a.Norm2, bb=b.Norm2, cc=c.Norm2;
            a=a.Unit(); b=b.Unit(); c=c.Unit();
            if (aa<=bb && aa<=cc) a=b.Cross(c);
            else if (bb<=cc) b=c.Cross(a);
            else c=a.Cross(b);
            V p=a, q=b, r=c;
            a=p*u.X+q*v.X+r*w.X;
            b=p*u.Y+q*v.Y+r*w.Y;
            c=p*u.Z+q*v.Z+r*w.Z;
        }
    }
}
