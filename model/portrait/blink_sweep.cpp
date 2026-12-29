// Test-only extension of the pose auditor. Compile this translation unit
// alone, with model/posing on the include path. Reuse its geometry, BVH,
// and public static-contact API for the broken midpoint control.
#include "contact.cpp"

namespace {
constexpr double guard = 4.e-6; // sculpt units, including the broad phase
constexpr int max_depth = 20;

Vec halfway(Vec a, Vec b) {
    return {(a.x+b.x)*.5, (a.y+b.y)*.5, (a.z+b.z)*.5};
}

Tri halfway(const Tri &a, const Tri &b) {
    return Tri(halfway(a.p[0], b.p[0]), halfway(a.p[1], b.p[1]), halfway(a.p[2], b.p[2]));
}

Vec unit(Vec a) {
    double len = std::sqrt(a.dot(a));
    return len > 1.e-18 ? Vec{a.x/len, a.y/len, a.z/len} : Vec{};
}

// On a fixed axis each signed vertex-to-vertex distance is affine in
// time. The same strict ordering at both endpoints separates the entire
// segment. Subdivide if no midpoint axis works for the whole interval.
bool separated(const Tri &a0, const Tri &b0, const Tri &a1, const Tri &b1, int depth) {
    auto clear = [&](Vec axis) {
        const double margin = guard * std::sqrt(axis.dot(axis));
        auto order = [&](const Tri &a, const Tri &b) {
            const double x = axis.dot(a.p[0]), y = axis.dot(a.p[1]), z = axis.dot(a.p[2]);
            const double u = axis.dot(b.p[0]), v = axis.dot(b.p[1]), w = axis.dot(b.p[2]);
            if (std::max({x,y,z}) + margin < std::min({u,v,w})) return 1;
            if (std::max({u,v,w}) + margin < std::min({x,y,z})) return -1;
            return 0;
        };
        int first = order(a0, b0);
        return first && first == order(a1, b1);
    };
    if (clear({1,0,0}) || clear({0,1,0}) || clear({0,0,1})) return true;
    const Tri a = halfway(a0, a1), b = halfway(b0, b1);
    if (clear(a.n) || clear(b.n)) return true;
    for (Vec e : a.e) for (Vec f : b.e) if (clear(e.cross(f))) return true;
    for (Vec e : a.e) if (clear(a.n.cross(e)) || clear(b.n.cross(e))) return true;
    for (Vec e : b.e) if (clear(a.n.cross(e)) || clear(b.n.cross(e))) return true;
    return depth && separated(a0, b0, a, b, depth-1) && separated(a, b, a1, b1, depth-1);
}

// Coherently wound edge neighbors overlap beyond that edge only if their
// normals become opposites. Bound both quadratic normal curves in a common
// hemisphere using their three Bernstein controls.
bool neighbors(const Tri &a0, const Tri &b0, const Tri &a1, const Tri &b1, int depth) {
    const Tri a = halfway(a0, a1), b = halfway(b0, b1);
    const Vec axis = unit(halfway(unit(a.n), unit(b.n)));
    auto front = [&](const Tri &u, const Tri &v) {
        Vec mid = halfway(u.e[0].cross(v.e[1]), v.e[0].cross(u.e[1]));
        return axis.dot(u.n) > eps && axis.dot(v.n) > eps && axis.dot(mid) > eps;
    };
    if (front(a0, a1) && front(b0, b1)) return true;
    return depth && neighbors(a0, b0, a, b, depth-1) && neighbors(a, b, a1, b1, depth-1);
}

bool certified(const Face &a, const Face &b, const Vec *start, const Vec *end) {
    auto pose = [](const Face &f, const Vec *v) {
        return Tri(v[f.id[0]], v[f.id[1]], v[f.id[2]]);
    };
    int shared = 0, i = -1, j = -1;
    for (int k=0; k<3; ++k) for (int h=0; h<3; ++h) {
        if (a.id[k] == b.id[h]) { ++shared; i=k; j=h; }
    }
    const Tri a0 = pose(a, start), a1 = pose(a, end);
    const Tri b0 = pose(b, start), b1 = pose(b, end);
    if (!shared) return separated(a0, b0, a1, b1, max_depth);
    if (shared == 2) return neighbors(a0, b0, a1, b1, max_depth);
    if (shared == 3) return false;
    // A cut beyond a single shared vertex must reach an opposite edge.
    auto opposite = [](const Tri &t, int k) {
        Vec from = t.p[(k+1)%3], to = t.p[(k+2)%3];
        return Tri(from, to, to);
    };
    return separated(opposite(a0, i), b0, opposite(a1, i), b1, max_depth) &&
           separated(a0, opposite(b0, j), a1, opposite(b1, j), max_depth);
}

bool overlap(const Box &a, const Box &b) {
    for (int d=0; d<3; ++d) {
        if (a.hi[d]+guard < b.lo[d] || b.hi[d]+guard < a.lo[d]) return false;
    }
    return true;
}
} // namespace

// Return unresolved pairs, including any that exhausted the depth limit.
// A nonzero count fails the guard. It need not imply an actual intersection.
extern "C" int blink_sweep(Tree *tree, const Vec *start, const Vec *end, int *first) {
    // The union of the endpoint bounds encloses every linear interpolation.
    tree->refit(start);
    auto nodes = tree->nodes;
    auto boxes = tree->boxes;
    tree->refit(end);
    for (size_t i=0; i<nodes.size(); ++i) {
        nodes[i].box.extend(tree->nodes[i].box.lo);
        nodes[i].box.extend(tree->nodes[i].box.hi);
    }
    for (size_t i=0; i<boxes.size(); ++i) {
        boxes[i].extend(tree->boxes[i].lo);
        boxes[i].extend(tree->boxes[i].hi);
    }
    int count = 0;
    auto visit = [&](auto &&self, int i, int k) -> void {
        const Node &node = nodes[k];
        if (!overlap(boxes[i], node.box)) return;
        if (node.left >= 0) {
            self(self, i, node.left);
            self(self, i, node.right);
            return;
        }
        for (int t=node.first; t<node.last; ++t) {
            int j = tree->order[t];
            if (i >= j || !overlap(boxes[i], boxes[j])) continue;
            if (!certified(tree->faces[i], tree->faces[j], start, end)) {
                if (!count) { first[0]=i; first[1]=j; }
                ++count;
            }
        }
    };
    for (size_t i=0; i<boxes.size(); ++i) visit(visit, int(i), 0);
    return count;
}
