// Intersections on the fixed game triangulation, including coplanar contact.
// One worker. The BVH keeps its connectivity and refits bounds for each pose.
#include <algorithm>
#include <cmath>
#include <vector>

namespace {
constexpr double eps = 1e-10;
struct Vec {
    double x, y, z;
    Vec operator-(Vec b) const { return {x-b.x, y-b.y, z-b.z}; }
    double operator[](int d) const { return d == 0 ? x : d == 1 ? y : z; }
    double dot(Vec v) const { return x*v.x + y*v.y + z*v.z; }
    Vec cross(Vec v) const { return {y*v.z-z*v.y, z*v.x-x*v.z, x*v.y-y*v.x}; }
};

struct Box {
    Vec lo, hi;
    void extend(Vec p) {
        lo = {std::min(lo.x,p.x), std::min(lo.y,p.y), std::min(lo.z,p.z)};
        hi = {std::max(hi.x,p.x), std::max(hi.y,p.y), std::max(hi.z,p.z)};
    }
    bool overlaps(const Box &b) const {
        for (int i=0; i<3; ++i)
            if (hi[i]+eps < b.lo[i] || b.hi[i]+eps < lo[i]) return false;
        return true;
    }
};

struct Tri {
    Vec p[3], e[3], n;
    Tri(Vec a, Vec b, Vec c) : p{a,b,c}, e{b-a,c-b,a-c}, n(e[0].cross(e[1])) {}
};

// The two face normals and nine edge cross products handle skew triangles.
// In-plane edge normals separate disjoint coplanar surfaces. A repeated
// endpoint lets the same test handle a segment against a triangle.
bool intersects(const Tri &a, const Tri &b) {
    auto separate = [&](Vec axis) {
        const double m = eps * std::sqrt(axis.dot(axis));
        const double x = axis.dot(a.p[0]), y = axis.dot(a.p[1]), z = axis.dot(a.p[2]);
        const double u = axis.dot(b.p[0]), v = axis.dot(b.p[1]), w = axis.dot(b.p[2]);
        return std::max({x,y,z}) + m < std::min({u,v,w}) ||
               std::max({u,v,w}) + m < std::min({x,y,z});
    };
    if (separate(a.n) || separate(b.n)) return false;
    for (Vec e : a.e) for (Vec f : b.e) if (separate(e.cross(f))) return false;
    for (Vec e : a.e) if (separate(b.n.cross(e)) || separate(a.n.cross(e))) return false;
    for (Vec e : b.e) if (separate(a.n.cross(e)) || separate(b.n.cross(e))) return false;
    return true;
}

struct Face { int id[3]; };
struct Node { int first, last, left=-1, right=-1; Box box; };

struct Tree {
    std::vector<Face> faces;
    std::vector<int> order, pairs;
    std::vector<Node> nodes;
    std::vector<Box> boxes;
    const Vec *p;
    Tree(const Vec *xyz, const Face *f, int count)
        : faces(f,f+count), order(count), boxes(count), p(xyz) {
        for (int i=0; i<count; ++i) order[i]=i;
        build(0,count);
    }

    int build(int l, int r) {
        const int id = int(nodes.size());
        nodes.push_back({l,r});
        if (r-l <= 6) return id;
        const Vec start = p[faces[order[l]].id[0]];
        Box box{start,start};
        for (int i=l; i<r; ++i) for (int j : faces[order[i]].id) box.extend(p[j]);
        const Vec delta = box.hi-box.lo;
        const int axis = delta.x>delta.y && delta.x>delta.z ? 0 : delta.y>delta.z ? 1 : 2;
        auto centre = [&](int i) {
            auto &a = faces[i].id;
            return p[a[0]][axis]+p[a[1]][axis]+p[a[2]][axis];
        };
        const int m=(l+r)/2;
        std::nth_element(order.begin()+l,order.begin()+m,order.begin()+r,
                         [&](int a, int b){return centre(a)<centre(b);});
        const int x=build(l,m), y=build(m,r);
        nodes[id].left=x;
        nodes[id].right=y;
        return id;
    }

    bool cut(int i, int j) const {
        auto &u=faces[i].id, &v=faces[j].id;
        int shared=0, a=-1, b=-1;
        for (int k=0;k<3;++k) for (int h=0;h<3;++h)
            if (u[k]==v[h]) { ++shared; a=k; b=h; }
        const Tri x(p[u[0]],p[u[1]],p[u[2]]), y(p[v[0]],p[v[1]],p[v[2]]);
        if (!shared) return intersects(x,y);
        if (shared==1) {
            // Beyond a common vertex, overlap must reach an opposite edge.
            auto opposite = [](const Tri &t,int k) {
                Vec from=t.p[(k+1)%3],to=t.p[(k+2)%3];
                return Tri(from,to,to);
            };
            return intersects(opposite(x,a),y) || intersects(x,opposite(y,b));
        }
        // Two coherently wound neighbors can overlap beyond their common
        // edge only when folded right back onto each other.
        const Vec cross=x.n.cross(y.n);
        return shared==3 || (x.n.dot(y.n)<0 &&
            cross.dot(cross)<=eps*eps*x.n.dot(x.n)*y.n.dot(y.n));
    }

    void visit(int a, int b) {
        const Node &x=nodes[a], &y=nodes[b];
        if (!x.box.overlaps(y.box)) return;
        if (a==b && x.left>=0) {
            visit(x.left,x.left);
            visit(x.left,x.right);
            visit(x.right,x.right);
        } else if (x.left>=0 && (y.left<0 || x.last-x.first>=y.last-y.first)) {
            visit(x.left,b);
            visit(x.right,b);
        } else if (y.left>=0) {
            visit(a,y.left);
            visit(a,y.right);
        } else {
            for (int s=x.first;s<x.last;++s) for (int t=(a==b ? s+1 : y.first);t<y.last;++t) {
                const int i=order[s],j=order[t];
                if (boxes[i].overlaps(boxes[j]) && cut(i,j)) {
                    pairs.push_back(std::min(i,j));
                    pairs.push_back(std::max(i,j));
                }
            }
        }
    }

    void refit(const Vec *xyz) {
        p=xyz;
        pairs.clear();
        for (size_t k=0;k<faces.size();++k) {
            auto &f=faces[k].id;
            boxes[k]={p[f[0]],p[f[0]]};
            boxes[k].extend(p[f[1]]);
            boxes[k].extend(p[f[2]]);
        }
        for (auto it=nodes.rbegin();it!=nodes.rend();++it) {
            auto &x=*it;
            if (x.left>=0) {
                x.box=nodes[x.left].box;
                x.box.extend(nodes[x.right].box.lo);
                x.box.extend(nodes[x.right].box.hi);
            } else {
                x.box=boxes[order[x.first]];
                for (int i=x.first+1;i<x.last;++i) {
                    x.box.extend(boxes[order[i]].lo);
                    x.box.extend(boxes[order[i]].hi);
                }
            }
        }
        visit(0,0);
    }
};
} // namespace

extern "C" {
Tree *contact_tree(const Vec *p, const Face *f, int n) { return new Tree(p,f,n); }
const int *contact_pairs(Tree *tree, const Vec *p, int *n) {
    tree->refit(p);
    *n=int(tree->pairs.size()/2);
    return tree->pairs.data();
}
void contact_release(Tree *tree) { delete tree; }
}
