// Segment/solid intervals for a closed outward-oriented fitted mesh.
// Reuse the pose auditor's double precision triangles and BVH.
#include "../posing/contact.cpp"

namespace {
struct Hit {
    double t;
    int face;
    bool exits;
};

struct Span {
    double strand, start, end, entry_face, exit_face;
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

    void scan(int id, const Vec *v, int count) {
        hits.clear();
        for (int i=1; i<count; ++i) segment(v[i-1], v[i], i-1);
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
const Span *strand_scan(Solid *s, const Vec *points, int n, int count, int *size, int *ambiguous) {
    s->spans.clear();
    s->ambiguous = 0;
    for (int i=0; i<n; ++i) s->scan(i, points+i*count, count);
    *size = int(s->spans.size());
    *ambiguous = s->ambiguous;
    return s->spans.data();
}
}
