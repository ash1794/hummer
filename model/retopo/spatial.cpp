// Local distance queries for sculpt projection. Median-split BVH over triangles.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <limits>
#include <thread>
#include <vector>
using namespace std;
struct V {
    float x, y, z;
    float operator[](int i) const { return i == 0 ? x : i == 1 ? y : z; }
    V operator+(V a) const { return {x + a.x, y + a.y, z + a.z}; }
    V operator-(V a) const { return {x - a.x, y - a.y, z - a.z}; }
    V operator*(float a) const { return {x * a, y * a, z * a}; }
    float dot(V a) const { return x * a.x + y * a.y + z * a.z; }
    V cross(V a) const { return {y * a.z - z * a.y, z * a.x - x * a.z, x * a.y - y * a.x}; }
    float r2() const { return dot(*this); }
    V unit() const { return *this * (1.f / sqrtf(max(1.e-30f, r2()))); }
};
static const float inf = 1.e30f;
struct Tri {
    int i, j, k;
};
struct Node {
    V lo = {inf, inf, inf}, hi = {-inf, -inf, -inf};
    int left = -1, right = -1, l = 0, r = 0;
    void extend(V v) {
        lo = {min(lo.x, v.x), min(lo.y, v.y), min(lo.z, v.z)};
        hi = {max(hi.x, v.x), max(hi.y, v.y), max(hi.z, v.z)};
    }
    float d2(V a) const {
        V b = a - hi, c = lo - a;
        float x = max(0.f, max(b.x, c.x)), y = max(0.f, max(b.y, c.y)), z = max(0.f, max(b.z, c.z));
        return x * x + y * y + z * z;
    }
    bool hit(V p, V inv, float bound) const {
        V a = lo - p, b = hi - p;
        float x = a.x * inv.x, y = a.y * inv.y, z = a.z * inv.z;
        float X = b.x * inv.x, Y = b.y * inv.y, Z = b.z * inv.z;
        return max(max(0.f, min(x, X)), max(min(y, Y), min(z, Z))) <=
               min(min(bound, max(x, X)), min(max(y, Y), max(z, Z)));
    }
};
struct Query {
    V p, normal, chosen, answer, d, inv;
    float penalty = 0, cost = inf;
    int tri = -1;
    V bary = {0, 0, 0};
};
struct Tree {
    vector<V> v, n, c;
    vector<Tri> triangles;
    vector<int> ids;
    vector<Node> nodes;
    Tree(int nv, const V *vs, const V *ns, int nf, const Tri *q)
        : v(vs, vs + nv), n(ns, ns + nv), triangles(q, q + nf) {
        ids.reserve(nf);
        c.reserve(nf);
        for (int k = 0; k < nf; k++) {
            auto [a, b, d] = q[k];
            ids.push_back(k);
            c.push_back((v[a] + v[b] + v[d]) * (1.f / 3.f));
        }
        nodes.reserve(nf / 3 + 4);
        build(0, nf);
        vector<V>().swap(c);
    }
    int build(int l, int r) {
        Node a;
        a.l = l;
        a.r = r;
        for (int i = l; i < r; i++) {
            auto [A, B, C] = triangles[ids[i]];
            a.extend(v[A]);
            a.extend(v[B]);
            a.extend(v[C]);
        }
        int idx = int(nodes.size());
        nodes.push_back(a);
        if (r - l > 8) {
            V ext = a.hi - a.lo;
            int ax = ext.x > ext.y ? 0 : 1;
            if (ext.z > ext[ax])
                ax = 2;
            int m = (l + r) / 2;
            nth_element(ids.begin() + l, ids.begin() + m, ids.begin() + r,
                        [&](int i, int j) { return c[i][ax] < c[j][ax]; });
            int A = build(l, m), B = build(m, r);
            nodes[idx].left = A;
            nodes[idx].right = B;
        }
        return idx;
    }
    void nearest(int idx, Query &q) const {
        auto &box = nodes[idx];
        if (box.left >= 0) {
            int l = box.left, r = box.right;
            float a = nodes[l].d2(q.p), b = nodes[r].d2(q.p);
            if (a > b) {
                swap(a, b);
                swap(l, r);
            }
            if (a < q.cost)
                nearest(l, q);
            if (b < q.cost)
                nearest(r, q);
            return;
        }
        for (int h = box.l; h < box.r; h++) {
            auto [i, j, k] = triangles[ids[h]];
            V A = v[i], B = v[j], C = v[k], e = B - A, f = C - A, g = C - B, d = q.p - A;
            V fn = e.cross(f);
            float den = fn.r2();
            if (den < 1.e-29f)
                continue;
            float u = d.cross(f).dot(fn) / den, w = e.cross(d).dot(fn) / den;
            if (u < 0 || w < 0 || u + w > 1) {
                float t = clamp(d.dot(e) / e.r2(), 0.f, 1.f), m = clamp(d.dot(f) / f.r2(), 0.f, 1.f),
                      s = clamp((q.p - B).dot(g) / g.r2(), 0.f, 1.f);
                float r1 = (d - e * t).r2(), r2 = (d - f * m).r2(), r3 = (q.p - B - g * s).r2();
                if (r3 < min(r1, r2)) {
                    u = 1 - s;
                    w = s;
                } else if (r1 < r2) {
                    u = t;
                    w = 0;
                } else {
                    u = 0;
                    w = m;
                }
            }
            V p = A + e * u + f * w;
            float r = (p - q.p).r2();
            if (r >= q.cost)
                continue;
            V nr = (n[i] * (1 - u - w) + n[j] * u + n[k] * w).unit();
            if (q.penalty > 0)
                r += max(0.f, 1 - nr.dot(q.normal)) * q.penalty;
            if (r < q.cost) {
                q.cost = r;
                q.chosen = p;
                q.answer = nr;
                q.tri = ids[h];
                q.bary = {1 - u - w, u, w};
            }
        }
    }
    void trace(int idx, Query &q) const {
        auto &box = nodes[idx];
        if (!box.hit(q.p, q.inv, q.cost))
            return;
        if (box.left >= 0) {
            trace(box.left, q);
            trace(box.right, q);
            return;
        }
        for (int h = box.l; h < box.r; h++) {
            auto [i, j, k] = triangles[ids[h]];
            V a = v[i], e = v[j] - a, f = v[k] - a;
            V h1 = q.d.cross(f);
            float t = e.dot(h1);
            if (fabs(t) < 1.e-15)
                continue;
            V w = q.p - a;
            float u = w.dot(h1) / t;
            if (u < 0 || u > 1)
                continue;
            V l = w.cross(e);
            float s = q.d.dot(l) / t;
            if (s < 0 || s + u > 1)
                continue;
            float r = f.dot(l) / t;
            if (r > 0 && r < q.cost) {
                q.cost = r;
                q.tri = ids[h];
                q.bary = {1 - u - s, u, s};
                q.chosen = q.p + q.d * r;
                q.answer = (n[i] * (1 - u - s) + n[j] * u + n[k] * s).unit();
            }
        }
    }
};
extern "C" {
Tree *construct(int n, V *v, V *normal, int m, Tri *q) { return new Tree(n, v, normal, m, q); }
void batch(Tree *t, int n, V *p, V *norm, float *w, V *answer, V *an, float *cost, int trace, int *ids,
           V *bary) {
    atomic<int> k = 0;
    auto go = [&]() {
        while (true) {
            int h = k.fetch_add(32);
            if (h >= n)
                break;
            for (int i = h; i < min(n, h + 32); i++) {
                Query q;
                q.p = p[i];
                q.normal = norm[i];
                q.penalty = w[i];
                q.answer = q.normal;
                q.chosen = q.p;
                if (trace) {
                    auto inv = [](float q) { return q == 0 ? 1.e26f : 1.f / q; };
                    q.d = norm[i];
                    q.inv = {inv(q.d.x), inv(q.d.y), inv(q.d.z)};
                    t->trace(0, q);
                } else
                    t->nearest(0, q);
                answer[i] = q.chosen;
                an[i] = q.answer;
                cost[i] = q.cost;
                if (ids) {
                    ids[i] = q.tri;
                    bary[i] = q.bary;
                }
            }
        }
    };
    vector<thread> jobs;
    for (int i = 1; i < min(12, n / 200); i++)
        jobs.emplace_back(go);
    go();
    for (auto &j : jobs)
        j.join();
}
void release(Tree *t) { delete t; }
}
