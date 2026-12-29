// Segment/solid intervals for a closed outward-oriented fitted mesh.
// Reuse the pose auditor's double precision triangles and BVH.
#include "../posing/contact.cpp"
#include <limits>

namespace {
struct Hit {
    double t;
    int face;
    bool exits;
};

struct Span {
    double strand, start, end, entry_face, exit_face;
};

// Uniform Catmull-Rom evaluated as a Hermite span. The Bezier handles
// give a conservative broad phase, even when both endpoints miss a box.
Vec offset(Vec p, Vec d, double t) {
    return {p.x+d.x*t, p.y+d.y*t, p.z+d.z*t};
}

struct Curve {
    Vec a, b, m, q;
    Box hull() const {
        Box box{a,a};
        box.extend(b);
        box.extend(offset(a,m,1./3));
        box.extend(offset(b,q,-1./3));
        return box;
    }

    Vec at(double t) const {
        Vec x = offset(a,b-a,t*t*(3-2*t));
        return offset(offset(x,m,t*(1-t)*(1-t)), q, -t*t*(1-t));
    }

    // Distances to an oriented plane are cubic in the parameter. Split
    // the domain at both stationary points to isolate even a narrow bite.
    template<class Root>
    void crossings(Vec o, Vec n, int &ambiguous, Root root) const {
        const double d=(a-o).dot(n), e=(b-o).dot(n);
        const double u=m.dot(n), v=q.dot(n);
        const double lo=std::min({d,e,d+u/3,e-v/3});
        const double hi=std::max({d,e,d+u/3,e-v/3});
        // Include cancellation in the normal projections when deciding
        // whether an entire Bezier hull is strictly on one side.
        auto bound=[&](Vec p) {
            return std::abs(n.x*p.x)+std::abs(n.y*p.y)+std::abs(n.z*p.z);
        };
        const double tol=64*std::numeric_limits<double>::epsilon()*
            (bound(a-o)+bound(b-o)+bound(m)+bound(q));
        if (lo>tol || hi< -tol) return;
        if (lo>=-tol && hi<=tol) {
            // A coplanar span with overlapping boxes needs manual review.
            ++ambiguous;
            return;
        }
        const double c=3*(e-d)-2*u-v, h=2*(d-e)+u+v;
        auto value = [&](double t) { return d+t*(u+t*(c+t*h)); };

        // Stable quadratic roots of 3*h*t^2 + 2*c*t + u.
        double cut[4]={0};
        int k=1;
        auto split = [&](double t) {
            if (t>0 && t<1) cut[k++]=t;
        };
        if (h==0) {
            if (c!=0) split(-.5*u/c);
        } else {
            const double disc=c*c-3*h*u;
            if (disc>0) {
                const double w=-c-std::copysign(std::sqrt(disc),c);
                split(w/(3*h));
                split(u/w);
                if (k==3 && cut[2]<cut[1]) std::swap(cut[1],cut[2]);
            }
        }
        cut[k]=1;
        // Resolve a shared knot from each adjoining span independently.
        // Tangencies contribute both orientations and are reported as
        // ambiguous by the same duplicate handling used for line hits.
        for (int j=0;j<k;++j) {
            double l=cut[j], r=cut[j+1];
            const double x=j ? value(l) : d;
            const double y=j+1==k ? e : value(r);
            bool left=std::abs(x)<=tol, right=std::abs(y)<=tol;
            if (left || right) {
                if (left) root(l,y>x);
                if (right) root(r,y>x);
                if (left && right) root(l,y<=x);
                continue;
            }
            if ((x<0)==(y<0)) continue;
            // After 47 steps the bracket is at most 2^-47 of one edge.
            for (int it=0;it<47;++it) {
                double t=(l+r)/2;
                if ((value(t)<0)==(x<0)) l=t; else r=t;
            }
            root((l+r)/2,y>x);
        }
    }
};

struct Solid : Tree {
    std::vector<Hit> hits;
    std::vector<Span> spans;
    int ambiguous = 0;

    Solid(const Vec *v, const Face *f, int n) : Tree(v, f, n) { refit(v); }

    void cast(int node, const Box &path, Vec a, Vec b, int section) {
        const Node &h = nodes[node];
        if (!h.box.overlaps(path)) return;
        if (h.left >= 0) {
            cast(h.left, path, a, b, section);
            cast(h.right, path, a, b, section);
            return;
        }
        for (int k = h.first; k < h.last; ++k) {
            int i = order[k];
            if (!boxes[i].overlaps(path)) continue;
            const int *f = faces[i].id;
            const Vec o = p[f[0]], x = p[f[1]]-o, y = p[f[2]]-o;
            const Vec n = x.cross(y);
            const double da = (a-o).dot(n), db = (b-o).dot(n);
            if ((da > 0 && db > 0) || (da < 0 && db < 0)) continue;
            if (da == db) {
                if (intersects(Tri(a,b,b), Tri(o,p[f[1]],p[f[2]]))) ++ambiguous;
                continue;
            }
            const Vec d = b-a, q = (a-o).cross(d);
            const double u = q.dot(y)/(da-db), v = -q.dot(x)/(da-db);
            if (u >= -eps && v >= -eps && u+v <= 1+eps)
                hits.push_back({section + da/(da-db), i, db > da});
        }
    }

    void cast_curve(int node, const Box &path, const Curve &curve, int section) {
        const Node &h=nodes[node];
        if (!h.box.overlaps(path)) return;
        if (h.left>=0) {
            cast_curve(h.left,path,curve,section);
            cast_curve(h.right,path,curve,section);
            return;
        }
        for (int k=h.first; k<h.last; ++k) {
            const int i=order[k];
            if (!boxes[i].overlaps(path)) continue;
            const int *f=faces[i].id;
            const Vec o=p[f[0]], x=p[f[1]]-o, y=p[f[2]]-o;
            const Vec n=x.cross(y);
            curve.crossings(o,n,ambiguous,[&](double t,bool exits) {
                const Vec q=curve.at(t)-o;
                const double u=q.cross(y).dot(n), v=x.cross(q).dot(n);
                const double area=n.dot(n);
                if (u>=-eps*area && v>=-eps*area && u+v<=(1+eps)*area)
                    hits.push_back({section+t,i,exits});
            });
        }
    }

    void smooth(const Vec *v, int i, int count) {
        Vec a=v[i], b=v[i+1];
        Vec m=offset({},b-v[std::max(0,i-1)],.5);
        Vec q=offset({},v[std::min(i+2,count-1)]-a,.5);
        Curve c{a,b,m,q};
        cast_curve(0,c.hull(),c,i);
    }

    void segment(Vec a, Vec b, int section) {
        Box path{a,a};
        path.extend(b);
        if ((a-b).dot(a-b) != 0) cast(0, path, a, b, section);
    }

    // When a curve never intersects the skin, a ray determines whether
    // it stayed embedded throughout. Only points inside the bounds need it.
    bool inside(Vec a) {
        const Box &box = nodes.front().box;
        if (!box.overlaps({a,a})) return false;
        hits.clear();
        const double d = box.hi.x - box.lo.x + 1.;
        segment(a, {a.x+d, a.y+.073189*d, a.z-.119813*d}, 0);
        if (hits.empty()) return false;
        return std::min_element(hits.begin(), hits.end(),
                                [](Hit h, Hit j) { return h.t < j.t; })->exits;
    }

    void scan(int id, const Vec *v, int count, bool cubic) {
        hits.clear();
        for (int i=0; i<count-1; ++i) {
            if (cubic) smooth(v,i,count); else segment(v[i], v[i+1], i);
        }
        auto compare = [](Hit a, Hit b) { return a.t < b.t; };
        std::sort(hits.begin(), hits.end(), compare);
        // Collapse both shared triangle edges and shared curve endpoints.
        // An entrance and exit at the very same point just touch.
        size_t n = 0;
        for (size_t i=0, j; i<hits.size(); i=j) {
            bool touch = false;
            for (j=i+1; j<hits.size() && hits[j].t-hits[i].t <= eps; ++j)
                touch |= hits[j].exits != hits[i].exits;
            if (touch) ++ambiguous;
            else hits[n++] = hits[i];
        }
        const double last = count-1;
        if (!n) {
            if (inside(v[0])) spans.push_back({double(id),0,last,-1,-1});
            return;
        }
        bool in = hits[0].exits;
        double start = 0, enter = -1;
        for (size_t i=0; i<n; ++i) {
            Hit h = hits[i];
            if (h.exits != in) {
                ++ambiguous;
                continue;
            }
            if (in) spans.push_back({double(id),start,h.t,enter,double(h.face)});
            else {
                start = h.t;
                enter = h.face;
            }
            in = !in;
        }
        if (in) spans.push_back({double(id),start,last,enter,-1});
    }
};
} // namespace

extern "C" {
Solid *strand_solid(const Vec *v, const Face *f, int n) { return new Solid(v,f,n); }
void strand_free(Solid *s) { delete s; }
static const Span *scan(Solid *s, const Vec *points, int n, int count,
                        int *size, int *ambiguous, bool cubic) {
    s->spans.clear();
    s->ambiguous = 0;
    for (int i=0; i<n; ++i) s->scan(i, points+i*count, count, cubic);
    *size = int(s->spans.size());
    *ambiguous = s->ambiguous;
    return s->spans.data();
}
const Span *strand_scan(Solid *s, const Vec *points, int n, int count, int *size, int *ambiguous) {
    return scan(s, points, n, count, size, ambiguous, false);
}
const Span *strand_cubic(Solid *s, const Vec *points, int n, int count, int *size, int *ambiguous) {
    return scan(s, points, n, count, size, ambiguous, true);
}
}
