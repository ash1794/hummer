using System;
using System.IO;

namespace Hummer.Game
{
    internal sealed partial class FittedSolve
    {
        // A row evaluates either an edge in units of its bind length or
        // the height of a skin vertex. Its transpose distributes the local
        // correction. Only free translations receive upward floor forces.
        sealed class Surface
        {
            readonly int[] offset, index;
            readonly double[] value, response, mobility;
            readonly int edges, rows;
            readonly int[] patch = new int[7];
            readonly V[] support, axes = new V[180];
            readonly double floor;
            readonly int seamStart;
            readonly double[] inverse, action=new double[Rows];
            readonly double[] area;
            readonly V[] edge = new V[4], gradient = new V[Rows];
            readonly int[] active = new int[48];
            int activeCount;

            public Surface(BinaryReader r, V[] origin, double[] diagonal, double[] inverse)
            {
                this.inverse=inverse;
                int count=r.ReadInt32();
                edges=r.ReadInt32();
                rows=edges+r.ReadInt32();
                patch[0]=rows;
                for (int i=0; i<6; i++) patch[i+1]=patch[i]+r.ReadInt32();
                seamStart=patch[6];
                int seams=r.ReadInt32(), total=seamStart+5*seams;
                area=new double[4*seams];
                support=new V[total-rows];
                for (int i=0; i<axes.Length; i++)
                {
                    double z=2.0*i/(axes.Length-1)-1, q=Math.Sqrt(1-z*z);
                    axes[i]=new V(q*Math.Cos(2.4*i),q*Math.Sin(2.4*i),z);
                }
                floor=r.ReadSingle();
                var bind=new V[count];
                for (int i=0; i<count; i++) bind[i]=new V(r);
                byte[] id=r.ReadBytes(4*count);
                var weight=new double[4*count];
                for (int i=0; i<count; i++)
                {
                    double rest=1;
                    for (int j=0; j<3; j++)
                        rest-=weight[4*i+j]=r.ReadSingle();
                    weight[4*i+3]=Math.Max(0,rest);
                }

                mobility=new double[Rows];
                for (int i=0; i<Rows; i++) mobility[i]=diagonal[i]==0 ? 0 : 1;
                offset=new int[total+1];
                response=new double[total];
                var tmp=new double[Rows];
                var data=new double[32*edges+16*(total-edges)+32*seams];
                var col=new int[data.Length];
                int n=0;

                void Add(int vertex, double scale)
                {
                    for (int j=4*vertex; j<4*vertex+4; j++)
                    {
                        V a=bind[vertex]-origin[id[j]];
                        double h=weight[j]*scale;
                        int k=4*id[j];
                        tmp[k]+=a.X*h;
                        tmp[k+1]+=a.Y*h;
                        tmp[k+2]+=a.Z*h;
                        tmp[k+3]+=h;
                    }
                }

                // Pack four point rows and the transported mean normal
                // for each seam quad. The latter has no translation term.
                int[] face=new int[4];
                for (int i=0; i<total; i++)
                {
                    int corner=(i-seamStart)%5;
                    int a=corner==4 ? 0 : r.ReadUInt16();
                    if (i<edges)
                    {
                        int b=r.ReadUInt16();
                        double scale=1/Math.Sqrt((bind[a]-bind[b]).Norm2);
                        Add(a,scale);
                        Add(b,-scale);
                    }
                    else if (i<seamStart) Add(a,1);
                    else if (corner<4)
                    {
                        face[corner]=a;
                        Add(a,1);
                    }
                    else
                    {
                        V normal=default;
                        for (int t=0; t<4; t++)
                            edge[t]=bind[face[(t+1)&3]]-bind[face[t]];
                        for (int t=0; t<4; t++)
                        {
                            V cross=edge[t].Cross(edge[(t+1)&3]);
                            area[4*((i-seamStart)/5)+t]=Math.Sqrt(cross.Norm2);
                            normal+=cross;
                        }
                        normal=normal.Unit();
                        foreach (int vertex in face)
                            for (int j=4*vertex; j<4*vertex+4; j++)
                            {
                                int k=4*id[j];
                                tmp[k]+=.25*weight[j]*normal.X;
                                tmp[k+1]+=.25*weight[j]*normal.Y;
                                tmp[k+2]+=.25*weight[j]*normal.Z;
                            }
                    }

                    double den=0;
                    for (int j=0; j<Rows; j++)
                    {
                        double w=tmp[j];
                        tmp[j]=0;
                        if (Math.Abs(w)<1e-8) continue;
                        data[n]=w;
                        col[n++]=j;
                        if (i<edges || (j&3)==3) den+=w*w*mobility[j];
                    }
                    response[i]=den>1e-10 ? 1/den : 0;
                    offset[i+1]=n;
                }
                value=new double[n];
                index=new int[n];
                Array.Copy(data,value,n);
                Array.Copy(col,index,n);
            }

            // Test separation of the radius from the throat and upper arm.
            // The axes approximate a sphere. Returning on the first gap
            // avoids the expensive part in ordinary upright motion.
            double Gap(int arm, int body, V axis)
            {
                double low=double.MaxValue, high=double.MinValue;
                for (int j=patch[arm]-rows; j<patch[arm+1]-rows; j++)
                    low=Math.Min(low, support[j].Dot(axis));
                for (int j=patch[body]-rows; j<patch[body+1]-rows; j++)
                    high=Math.Max(high, support[j].Dot(axis));
                return low-high;
            }

            static readonly double[] Sleeve = {0,.10,.36,.64,.85,1,1,.82,.51,.22};
            static readonly double[] Throat = {.56,.71,.82,.85,.85,.75,.60,.40};

            void Separate(V[] x, int arm, bool neck)
            {
                int body=arm+(neck ? 1 : 2), first=arm==0 ? 36 : 47;
                const double margin=.014;
                double best=double.MinValue;
                V normal=default;
                for (int i=0; i<axes.Length; i++)
                {
                    V axis=axes[i];
                    double gap=Gap(arm,body,axis);
                    if (gap>=margin) return;
                    if (gap>best) { best=gap; normal=axis; }
                }
                V delta=normal*Math.Min(.30,margin-best);
                double portion=neck ? .52 : .88;
                for (int i=0; i<Sleeve.Length; i++)
                    x[4*(first+i)+3]+=delta*(portion*Sleeve[i]);
                if (neck)
                {
                    for (int i=0; i<Throat.Length; i++)
                        x[4*(5+i)+3]-=delta*(.68*Throat[i]);
                    x[3]-=delta*.30;
                    x[7]-=delta*.14;
                }
                else x[4*first+3]-=delta*.25;
            }

            void Derivative(int row, V direction)
            {
                for (int k=offset[row]; k<offset[row+1]; k++)
                {
                    int j=index[k];
                    if (mobility[j]==0) continue;
                    // A handle can occur in all three rows. Accumulate
                    // once even if the first two contributions cancel.
                    int t=0;
                    while (t<activeCount && active[t]!=j) t++;
                    if (t==activeCount) active[activeCount++]=j;
                    gradient[j]+=direction*value[k];
                }
            }

            bool Unfold(V[] x)
            {
                bool changed=false;
                for (int i=seamStart, a=0; i<response.Length; i+=5, a+=4)
                {
                    // Project in place. Adjacent quads often share most of
                    // their controls and must see the corrected pose.
                    for (int row=i; row<i+5; row++)
                    {
                        V p=default;
                        for (int k=offset[row]; k<offset[row+1]; k++)
                        {
                            ref V q=ref x[index[k]];
                            double w=value[k];
                            p.X+=q.X*w;
                            p.Y+=q.Y*w;
                            p.Z+=q.Z*w;
                        }
                        support[row-rows]=p;
                    }
                    int j=i-rows;
                    V n=support[j+4];
                    for (int t=0; t<4; t++)
                        edge[t]=support[j+((t+1)&3)]-support[j+t];
                    for (int t=0; t<4; t++)
                    {
                        V u=edge[t], v=edge[(t+1)&3];
                        double signed=u.Cross(v).Dot(n);
                        if (signed>=.085*area[a+t]) continue;
                        activeCount=0;
                        Derivative(i+t,n.Cross(v));
                        Derivative(i+((t+1)&3),(u+v).Cross(n));
                        Derivative(i+((t+2)&3),n.Cross(u));
                        double den=0;
                        for (int h=0; h<activeCount; h++) den+=gradient[active[h]].Norm2;
                        double step=den>1e-15 ? .82*(.14*area[a+t]-signed)/den : 0;
                        if (step*step*den>.0025) step=.05/Math.Sqrt(den);
                        for (int h=0; h<activeCount; h++)
                        {
                            int k=active[h];
                            x[k]+=gradient[k]*step;
                            gradient[k]=default;
                        }
                        changed=true;
                        break;
                    }
                }
                return changed;
            }

            public void Resolve(V[] x)
            {
                for (int i=rows; i<patch[6]; i++)
                {
                    V p=default;
                    for (int k=offset[i]; k<offset[i+1]; k++) p+=x[index[k]]*value[k];
                    support[i-rows]=p;
                }
                for (int arm=0; arm<6; arm+=3)
                {
                    Separate(x,arm,true);
                    Separate(x,arm,false);
                }
                bool folded=true;
                for (int pass=0; pass<6; pass++)
                {
                    bool changed=false;
                    for (int i=0; i<edges; i++)
                    {
                        int first=offset[i], end=offset[i+1];
                        V e=default;
                        for (int k=first; k<end; k++)
                        {
                            ref V p=ref x[index[k]];
                            double w=value[k];
                            e.X+=w*p.X;
                            e.Y+=w*p.Y;
                            e.Z+=w*p.Z;
                        }
                        double l=e.Norm2;
                        if (l>=.29*.29 && l<=1.71*1.71) continue;
                        double target=l<1 ? .30 : 1.70;
                        // Large corrections need the elastic pressure metric.
                        // The local projection suffices for a small overshoot.
                        if (l>1.73*1.73 || l<.26*.26)
                        {
                            Array.Clear(action,0,Rows);
                            for (int k=first; k<end; k++)
                            {
                                int col=index[k]*Rows;
                                for (int j=0; j<Rows; j++) action[j]+=inverse[col+j]*value[k];
                            }
                            double den=0;
                            for (int k=first; k<end; k++) den+=value[k]*action[index[k]];
                            if (den>1e-9)
                            {
                                V change=e*((target/Math.Sqrt(Math.Max(l,1e-12))-1)/den);
                                for (int j=0; j<Rows; j++) x[j]+=change*action[j];
                            }
                            changed=true;
                            continue;
                        }
                        double step=(target/Math.Sqrt(Math.Max(l,1e-12))-1)*response[i];
                        V delta=e*step;
                        for (int k=first; k<end; k++)
                        {
                            int j=index[k];
                            x[j]+=delta*(value[k]*mobility[j]);
                        }
                        changed=true;
                    }
                    for (int i=edges; i<rows; i++)
                    {
                        int first=offset[i], end=offset[i+1];
                        double height=0;
                        for (int k=first; k<end; k++) height+=x[index[k]].Z*value[k];
                        if (height>=floor) continue;
                        double step=(floor+.001-height)*response[i];
                        for (int k=first; k<end; k++)
                        {
                            int j=index[k];
                            if ((j&3)==3) x[j].Z+=step*value[k]*mobility[j];
                        }
                        changed=true;
                    }
                    if (folded || (changed && pass==5)) folded=Unfold(x);
                    if (!changed && !folded) break;
                }
            }
        }
    }
}
