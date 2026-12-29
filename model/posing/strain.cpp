// Project edge distortion and signed volume in the reduced skinning basis.
// The checks on the resulting mesh are independent of these soft targets.
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

namespace {
using std::array;
using std::vector;
using std::sqrt;
using std::fabs;

struct V {
    double x, y, z;
    V operator+(V a) const { return {x+a.x,y+a.y,z+a.z}; }
    V operator-(V a) const { return {x-a.x,y-a.y,z-a.z}; }
    V operator*(double r) const { return {x*r,y*r,z*r}; }
    double dot(V a) const { return x*a.x+y*a.y+z*a.z; }
    double squared() const { return dot(*this); }
    V unit() const { return *this*(1./sqrt(std::max(squared(),1.e-24))); }
    V cross(V b) const { return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x}; }
};

struct Quad { int i[4]; };
struct Corner {
    int i, j, k;
    V u, w;
    double alpha, beta, gamma;
};
struct Stencil {
    int i, j, k;
    double a, b, c;
};

struct Projector {
    int n, m;
    const int *row, *id;
    const double *coef, *gram, *inverse;
    const Quad *faces;
    vector<Corner> corners;
    vector<V> pos, gradient;
    vector<double> projection;
    vector<array<V,3>> rotation;
    V *x=nullptr;

    Projector(int n_, int nq, int m_, const V *v, const Quad *f,
              const int *ptr, const int *index, const double *data, const double *g,
              const double *metricInverse, const int *rigid)
        : n(n_), m(m_), row(ptr), id(index), coef(data), gram(g), inverse(metricInverse),
          faces(f), pos(n), gradient(n), projection(m), rotation(n) {
        for (int t=0;t<nq;++t) for (int b=0;b<4;++b) {
            int i=f[t].i[b], j=f[t].i[(b+1)%4], k=f[t].i[(b+3)%4];
            // Pure rigid motion needs no corrective. The separate triangle
            // and quad tests still inspect every corner of the rigid parts.
            if (rigid[i]>=0 && rigid[i]==rigid[j] && rigid[i]==rigid[k]) continue;
            V a=v[j]-v[i], l=v[k]-v[i];
            V u=a.unit();
            V h=l-u*u.dot(l);
            double alpha=1./sqrt(a.squared()), gamma=1./sqrt(h.squared());
            corners.push_back({i,j,k,u,h.unit(),alpha,-alpha*gamma*u.dot(l),gamma});
        }
    }

    V point(int i) const {
        V q{};
        for (int j=row[i];j<row[i+1];++j) q=q+x[id[j]]*coef[j];
        return q;
    }

    V transform(int i, V a) const {
        return rotation[i][0]*a.x+rotation[i][1]*a.y+rotation[i][2]*a.z;
    }

    double response(int i) const {
        double a=0;
        for (int j=row[i];j<row[i+1];++j) a+=coef[j]*projection[id[j]];
        return a;
    }

    // Half-space update for the linear combination of three skinned points.
    // gram = A @ inverse with zero response at each locked control.
    bool impose(Stencil constraint, V axis, double rhs, double rate) {
        auto [i,j,k,a,b,c]=constraint;
        V before=point(i)*a+point(j)*b+point(k)*c;
        double diff=rhs-before.dot(axis);
        if (diff<1.e-6) return false;
        const double *p=gram+i*m, *q=gram+j*m, *r=gram+k*m;
        for (int h=0;h<m;++h) projection[h]=a*p[h]+b*q[h]+c*r[h];
        double den=a*response(i)+b*response(j)+c*response(k);
        if (den<1.e-8) return false;
        double s=rate*std::min(diff,.45)/den;
        // A constraint beside a rigid paw can have very little leverage.
        // Dividing by that response without a trust region can invert
        // the whole leg in one update. Bound the palette step, then
        // re-evaluate against the updated skin on the next iteration.
        constexpr double radius=.045;
        double norm2=0;
        for (double p : projection) norm2+=p*p;
        if (s*s*norm2>radius*radius) s=radius/sqrt(norm2);
        for (int h=0;h<m;++h) x[h]=x[h]+axis*(s*projection[h]);
        return true;
    }

    // One Newton correction for the closed body, excluding the inserts.
    // Omit the tail handles from this bulk pressure update.
    void volume(double target, int end, int bodyQuads) {
        vector<V> grad(m), correction(m);
        for (int i=0;i<n;++i) {
            pos[i]=point(i);
            gradient[i]={};
        }
        double sum=0;
        for (int t=0;t<bodyQuads;++t) {
            const auto &u=faces[t].i;
            const V &a=pos[u[0]], &b=pos[u[1]], &c=pos[u[2]], &d=pos[u[3]];
            V n1=(b-a).cross(c-a), n2=(c-a).cross(d-a);
            V combined=n1+n2;
            sum+=a.dot(combined);
            gradient[u[0]]=gradient[u[0]]+combined;
            gradient[u[2]]=gradient[u[2]]+combined;
            gradient[u[1]]=gradient[u[1]]+n1;
            gradient[u[3]]=gradient[u[3]]+n2;
        }
        const double diff=6*target-sum;
        if (fabs(diff)<1.e-6) return;
        for (int i=0;i<n;++i) {
            if (gradient[i].squared()<1.e-20) continue;
            for (int k=row[i];k<row[i+1];++k)
                grad[id[k]]=grad[id[k]]+gradient[i]*coef[k];
        }
        for (int j=0;j<end;++j)
            for (int k=0;k<m;++k) correction[j]=correction[j]+grad[k]*inverse[k*m+j];
        double den=0.;
        for (int j=0;j<end;++j) den+=correction[j].dot(grad[j]);
        if (den>1.e-6)
            for (int j=0;j<end;++j) x[j]=x[j]+correction[j]*(diff/den);
    }

    int step(double minStr, double maxStr, double relax, double floor) {
        int count=0;
        for (int i=0;i<n;++i) {
            pos[i]=point(i);
            auto &local=rotation[i];
            local={};
            // Each fourth coefficient is the actual bone weight.
            for (int j=row[i];j<row[i+1];++j) if (id[j]%4==3) {
                int o=id[j]-3;
                for (int h=0;h<3;++h) local[h]=local[h]+x[o+h]*coef[j];
            }
        }
        for (const auto &a:corners) {
            int i=a.i, j=a.j, k=a.k;
            V e=pos[j]-pos[i], h=pos[k]-pos[i];
            V p=e*a.alpha, q=e*a.beta+h*a.gamma;
            V u=transform(i,a.u);
            V n=transform(i,a.u.cross(a.w)).unit();
            u=(u-n*u.dot(n)).unit();
            V w=n.cross(u);
            // Smallest eigenvalue of the symmetric part in the transported
            // tangent frame. Its sign distinguishes compression from a flip.
            double b=p.dot(u), c=q.dot(w), d=.5*(p.dot(w)+q.dot(u));
            double low=.5*(b+c-sqrt((b-c)*(b-c)+4*d*d));
            if (low<minStr) {
                double l=d, r=low-b;
                if (fabs(l)+fabs(r)<1.e-12) { l=1.; r=0.; }
                double scale=1./sqrt(l*l+r*r);
                l*=scale;
                r*=scale;
                double s=a.alpha*l+a.beta*r, t=a.gamma*r;
                count+=impose({i,j,k,-s-t,s,t},u*l+w*r,minStr+.015,relax);
            }
            // The largest eigenvalue of F.T @ F bounds stretch in any direction.
            b=p.squared();
            c=q.squared();
            d=p.dot(q);
            double high=.5*(b+c+sqrt((b-c)*(b-c)+4*d*d));
            if (high>maxStr*maxStr) {
                double l=d, r=high-b;
                if (fabs(l)+fabs(r)<1.e-12) { l=1.; r=0.; }
                double scale=1./sqrt(l*l+r*r);
                l*=scale;
                r*=scale;
                double s=a.alpha*l+a.beta*r, t=a.gamma*r;
                count+=impose({i,j,k,-s-t,s,t},(p*l+q*r).unit()*(-1),-maxStr+.015,relax);
            }
        }
        for (int i=0;i<n;++i) if (pos[i].z<floor)
            count+=impose({i,i,i,1,0,0},{0,0,1},.005,relax);
        return count;
    }
};
} // namespace

extern "C" {
Projector *strain_new(int n, int nf, int m, const V *v, const Quad *f, const int *row,
                      const int *idx, const double *val, const double *g, const double *inv,
                      const int *rigid) {
    return new Projector(n,nf,m,v,f,row,idx,val,g,inv,rigid);
}
int strain_step(Projector *s, V *x, int iterations, double low, double high, double relax, double floor) {
    s->x=x;
    int count=0;
    for (int i=0;i<iterations;++i) {
        count=s->step(low,high,relax,floor);
        if (count==0) break;
    }
    return count;
}
void strain_volume(Projector *s, V *x, double target, int end, int bodyQuads) {
    s->x=x;
    s->volume(target,end,bodyQuads);
}
void strain_release(Projector *s) { delete s; }
}
