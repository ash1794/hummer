// Test only. Share the blink regression's triangle predicates and the
// pose auditor's acceleration structure. Compile this translation unit
// alone with model/posing on the include path.
#include "blink_sweep.cpp"

namespace {
// A segment's endpoints enclose the full linear trajectory of every
// vertex. Refit once without running a separate body self-contact pass.
void envelope(Tree &tree, const Vec *start, const Vec *end) {
    for (size_t i = 0; i < tree.faces.size(); ++i) {
        auto &f = tree.faces[i].id;
        Box &b = tree.boxes[i];
        b = {start[f[0]], start[f[0]]};
        for (int j : f) {
            b.extend(start[j]);
            b.extend(end[j]);
        }
    }
    for (auto i = tree.nodes.rbegin(); i != tree.nodes.rend(); ++i) {
        if (i->left >= 0) {
            i->box = tree.nodes[i->left].box;
            i->box.extend(tree.nodes[i->right].box.lo);
            i->box.extend(tree.nodes[i->right].box.hi);
        } else {
            i->box = tree.boxes[tree.order[i->first]];
            for (int j = i->first+1; j < i->last; ++j) {
                const auto &b = tree.boxes[tree.order[j]];
                i->box.extend(b.lo);
                i->box.extend(b.hi);
            }
        }
    }
}

Tri triangle(const Vec *v, const Face &f) {
    return {v[f.id[0]], v[f.id[1]], v[f.id[2]]};
}
} // namespace

// Two trees use independent vertex numbering. Only a self test may exempt
// adjacency. Return the first unresolved pair, including exhausted bounds.
extern "C" int whisker_sweep(Tree *a, const Vec *a0, const Vec *a1,
                              Tree *b, const Vec *b0, const Vec *b1, int *pair) {
    envelope(*a, a0, a1);
    if (a != b) envelope(*b, b0, b1);
    auto visit = [&](auto &&self, int u, int v) -> bool {
        const Node &x = a->nodes[u], &y = b->nodes[v];
        if (!overlap(x.box, y.box)) return false;
        if (a == b && u == v && x.left >= 0)
            return self(self, x.left, x.left) || self(self, x.left, x.right) ||
                   self(self, x.right, x.right);
        if (x.left >= 0 && (y.left < 0 || x.last-x.first >= y.last-y.first))
            return self(self, x.left, v) || self(self, x.right, v);
        if (y.left >= 0)
            return self(self, u, y.left) || self(self, u, y.right);
        for (int s=x.first; s<x.last; ++s) {
            int i = a->order[s];
            for (int t=(a == b && u == v ? s+1 : y.first); t<y.last; ++t) {
                int j = b->order[t];
                if (!overlap(a->boxes[i], b->boxes[j])) continue;
                const auto &f = a->faces[i], &g = b->faces[j];
                bool ok = a == b ? certified(f,g,a0,a1) :
                    separated(triangle(a0,f), triangle(b0,g),
                              triangle(a1,f), triangle(b1,g), max_depth);
                if (!ok) {
                    pair[0] = i;
                    pair[1] = j;
                    return true;
                }
            }
        }
        return false;
    };
    return visit(visit, 0, 0);
}

// A triangle's cross product has three quadratic Bernstein controls.
// A common positive projection excludes a collapse anywhere on the chord.
extern "C" int whisker_turn(Tree *tree, const Vec *start, const Vec *end) {
    for (size_t i = 0; i < tree->faces.size(); ++i) {
        const auto &f = tree->faces[i];
        Tri a = triangle(start, f), b = triangle(end, f);
        Vec axis = unit(halfway(unit(a.n), unit(b.n)));
        Vec mid = halfway(a.e[0].cross(b.e[1]), b.e[0].cross(a.e[1]));
        if (std::min({axis.dot(a.n), axis.dot(mid), axis.dot(b.n)}) <= eps)
            return static_cast<int>(i);
    }
    return -1;
}
