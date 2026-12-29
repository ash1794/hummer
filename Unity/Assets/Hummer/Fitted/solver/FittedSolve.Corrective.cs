using System;
using System.IO;

namespace Hummer.Game
{
    internal sealed partial class FittedSolve
    {
        // A smooth regression of the offline pressure and anatomical guide
        // residual. The Matérn kernel attenuates away from observed motion,
        // leaving the live elastic solve as the underlying deformation.
        sealed class Corrective
        {
            readonly int start, end, pivot, count;
            readonly byte[] influence;
            readonly double length;
            readonly double[] bias, features, descriptor, score;
            readonly float[] projection, centers, weights, basis;

            static float[] Read(BinaryReader r, int n)
            {
                var a = new float[n];
                for (int i=0; i<n; i++) a[i] = r.ReadSingle();
                return a;
            }

            static float[] Compact(BinaryReader r, int rows, int cols)
            {
                float[] scale=Read(r,rows), a=new float[rows*cols];
                for (int i=0; i<rows; i++)
                    for (int j=0; j<cols; j++)
                        a[i*cols+j] = scale[i] * r.ReadInt16();
                return a;
            }

            public Corrective(BinaryReader r)
            {
                start=4*r.ReadInt32();
                end=4*r.ReadInt32();
                pivot=4*r.ReadInt32()+3;
                int n=r.ReadInt32();
                count=r.ReadInt32();
                int inputs=r.ReadInt32(), outputs=r.ReadInt32();
                influence=r.ReadBytes(n);
                length=r.ReadSingle();
                bias=new double[9+24*n];
                for (int i=0; i<bias.Length; i++) bias[i]=r.ReadSingle();
                features=new double[bias.Length];
                descriptor=new double[inputs];
                score=new double[outputs];
                projection=Compact(r,inputs,bias.Length);
                centers=Compact(r,count,inputs);
                weights=Read(r,count*outputs);
                basis=Compact(r,3*(end-start),outputs);
            }

            static double Dot(float[] a, int row, double[] b)
            {
                double d=0;
                int k=row*b.Length;
                double d1=0,d2=0,d3=0;
                int i=0;
                for (; i+3<b.Length; i+=4)
                {
                    d +=a[k+i]  *b[i];
                    d1+=a[k+i+1]*b[i+1];
                    d2+=a[k+i+2]*b[i+2];
                    d3+=a[k+i+3]*b[i+3];
                }
                for (; i<b.Length; i++) d+=a[k+i]*b[i];
                return (d+d1)+(d2+d3);
            }

            public void Evaluate(V[] goal, V[] x, float[] mode)
            {
                for (int i=0; i<9; i++) features[i]=mode[i]-bias[i];
                V center=x[pivot];
                center.Z *= .5;
                int k=9, h=9+12*influence.Length;
                for (int i=0; i<influence.Length; i++)
                    for (int j=0; j<4; j++)
                    {
                        int a=4*influence[i]+j;
                        V v=x[a], d=(v-goal[a])*.5;
                        if (j==3) v=(v-center)*length;
                        features[k]   = v.X-bias[k];
                        features[k+1] = v.Y-bias[k+1];
                        features[k+2] = v.Z-bias[k+2];
                        features[h]   = d.X-bias[h];
                        features[h+1] = d.Y-bias[h+1];
                        features[h+2] = d.Z-bias[h+2];
                        k+=3;
                        h+=3;
                    }
                for (int i=0; i<descriptor.Length; i++)
                    descriptor[i]=Dot(projection,i,features);
                Array.Clear(score,0,score.Length);
                for (int i=0; i<count; i++)
                {
                    double d=0;
                    int row=i*descriptor.Length;
                    for (int j=0; j<descriptor.Length; j++)
                    {
                        double q=descriptor[j]-centers[row+j];
                        d+=q*q;
                    }
                    d=Math.Sqrt(d);
                    double w=(1+d)*Math.Exp(-d);
                    row=i*score.Length;
                    for (int j=0; j<score.Length; j+=4)
                    {
                        score[j]+=w*weights[row+j];
                        score[j+1]+=w*weights[row+j+1];
                        score[j+2]+=w*weights[row+j+2];
                        score[j+3]+=w*weights[row+j+3];
                    }
                }
            }

            public void Apply(V[] x, double[] diagonal)
            {
                for (int i=start; i<end; i++)
                {
                    if (diagonal[i]==0) continue;
                    int k=(i-start)*3;
                    x[i].X+=Dot(basis,k,score);
                    x[i].Y+=Dot(basis,k+1,score);
                    x[i].Z+=Dot(basis,k+2,score);
                }
            }
        }
    }
}
