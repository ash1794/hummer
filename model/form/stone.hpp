// Fields in units of Hummer's projected eye spacing. +y points to the nose.
// Station curves carry a varying centre and two semi-axes, in one volume.
#pragma once
#include <algorithm>
#include <vector>
#include <cmath>
#include <array>
#include <string>
#include <cstdio>
#include <cstdlib>
#include <thread>
#include <stdexcept>
#include <atomic>
#include <fstream>
using std::max;
using std::min;
using std::vector;
constexpr double PI = 3.14159265358979323846;
double clamp(double x) {
    return max(0., min(x, 1.));
}
double ss(double a, double b, double x) {
    double f = clamp((x - a) / (b - a));
    return f * f * (3 - 2 * f);
}
double sq(double x) {
    return x * x;
}
double g(double x) {
    return fabs(x) > 3.65 ? 0. : exp(-x * x);
}
double G(double x, double y) {
    return fabs(x) > 3.65 || fabs(y) > 3.65 ? 0. : exp(-x * x - y * y);
}
double mix(double x, double y, double k) {
    return x + (y - x) * k;
}
double join(double a, double b, double r) {
    double w = max(0., r - fabs(a - b));
    return min(a, b) - w * w * (.25 / r);
}
double cut(double a, double b, double r) {
    return -join(-a, -b, r);
}
double oval(double x, double y, double z, double rx, double ry, double rz) {
    double u = x / rx, v = y / ry, w = z / rz;
    double d = sqrt(u * u + v * v + w * w);
    if (d < 1.e-8)
        return -min(rx, min(ry, rz));
    return (d - 1) * d / sqrt(sq(u / rx) + sq(v / ry) + sq(w / rz));
}
double oval(double x, double y, double a, double b) {
    double u = x / a, v = y / b;
    double d = sqrt(u * u + v * v);
    if (d < 1.e-8)
        return -min(a, b);
    return (d - 1) * d / sqrt(sq(u / a) + sq(v / b));
}
struct V {
    double x, y, z;
    V operator+(V b) const { return {x + b.x, y + b.y, z + b.z}; }
    V operator-(V b) const { return {x - b.x, y - b.y, z - b.z}; }
    V operator*(double s) const { return {x * s, y * s, z * s}; }
    double dot(V o) const { return x * o.x + y * o.y + z * o.z; }
    double length() const { return sqrt(dot(*this)); }
};
double stroke(V p, V a, V b, double ra, double rb) {
    V dir = b - a;
    double t = clamp((p - a).dot(dir) / dir.dot(dir));
    return (p - (a + dir * t)).length() - mix(ra, rb, t);
}
// A smooth interpolant through chosen sections. Except where the sculpt
// intentionally flattens a crest, no corners at the knots.
template <int N> struct Curve {
    using Row = std::array<double, N + 1>;
    vector<Row> q, t;
    Curve(std::initializer_list<Row> rows) : q(rows), t(q.size()) {
        for (int i = 0; i < (int)q.size(); i++) {
            int a = max(0, i - 1), b = min((int)q.size() - 1, i + 1);
            for (int j = 1; j <= N; j++) {
                double m = (q[b][j] - q[a][j]) / (q[b][0] - q[a][0]);
                if (a != i && b != i) {
                    double A = (q[i][j] - q[a][j]) / (q[i][0] - q[a][0]),
                           B = (q[b][j] - q[i][j]) / (q[b][0] - q[i][0]);
                    m = A * B <= 0 ? 0 : (A + B) * .5;
                    if (fabs(m) > 3 * min(fabs(A), fabs(B)))
                        m = copysign(3 * min(fabs(A), fabs(B)), m);
                }
                t[i][j] = m;
            }
        }
    }
    std::array<double, N> operator()(double z) const {
        int a = 0;
        while (a + 2 < (int)q.size() && z > q[a + 1][0])
            a++;
        int b = a + 1;
        double dz = q[b][0] - q[a][0], u = clamp((z - q[a][0]) / dz), s = u * u * (3. - 2. * u);
        std::array<double, N> v;
        for (int k = 1; k <= N; k++)
            v[k - 1] = mix(q[a][k], q[b][k], s) + dz * u * (1 - u) * ((1 - u) * t[a][k] - u * t[b][k]);
        return v;
    }
    // elliptical stations; use rounded terminations beyond the last section
    double dist(double z, double x, double y, double lower = .15, double upper = .15) const {
        static_assert(N == 4);
        auto [cx, cy, w, d] = operator()(z);
        double out = max(q.front()[0] - z, z - q.back()[0]);
        if (out > 0)
            return oval(x - cx, y - cy, out, w, d, z < q.front()[0] ? lower : upper);
        return oval(x - cx, y - cy, w, d);
    }
};
using Loft = Curve<4>;
struct Grid {
    vector<double> X, Y, Z;
    int I, J, K, S;
    vector<float> field;
    using Tri = std::array<float, 3>;
    using Quad = std::array<unsigned, 4>;
    vector<Tri> p;
    vector<Quad> f;
    using Stops = std::initializer_list<std::array<double, 2>>;
    vector<double> axis(double zoom, Stops stations) {
        vector<double> v;
        double x = (*stations.begin())[0];
        for (auto [end, step] : stations) {
            if (x == end)
                continue;
            int n = int(ceil((end - x) / (step * zoom)));
            for (int k = 0; k < n; k++)
                v.push_back(mix(x, end, k / (double)n));
            x = end;
        }
        v.push_back(x);
        return v;
    }
    Grid(double zoom, Stops xx, Stops yy, Stops zz) {
        X = axis(zoom, xx);
        Y = axis(zoom, yy);
        Z = axis(zoom, zz);
        I = X.size();
        J = Y.size();
        K = Z.size();
        S = I * J;
        fprintf(stderr, "Grid %d x %d x %d  %.1fM samples\n", I, J, K, I * double(J) * K / 1e6);
        if ((size_t)S * K > 2100000000UL)
            throw std::length_error("Sculpt grid exceeds supported dimensions");
        field.resize((size_t)S * K);
    }
    template <class Fn> void sample(Fn fn) {
        // Sample z slices concurrently, extract in a fixed order.
        std::atomic<int> next = 0;
        vector<std::thread> workers;
        for (int w = 0; w < std::clamp(std::thread::hardware_concurrency(), 1u, 13u); w++)
            workers.emplace_back([&]() {
                for (int k = next++; k < K; k = next++)
                    for (int j = 0; j < J; j++)
                        for (int i = 0; i < I; i++) {
                            double v = fn(X[i], Y[j], Z[k]);
                            if (!std::isfinite(v) ||
                                (v <= 0 && (!i || !j || !k || i == I - 1 || j == J - 1 || k == K - 1))) {
                                fprintf(stderr, "Invalid extent %.6f at %f %f %f\n", v, X[i], Y[j], Z[k]);
                                std::abort();
                            }
                            field[k * S + j * I + i] = float(fabs(v) < 1.e-9 ? 1.e-9 : v);
                        }
            });
        for (auto &t : workers)
            t.join();
    }

    // Resolve cuts close to the sample spacing before displacement. A
    // shared grid edge on a saddle must never be used by four faces.
    void fair() {
        auto all = field.size();
        vector<int> near;
        for (size_t b = S; b < all - S; b++) {
            if (fabs(field[b]) < .12 && b % I != 0 && b % I != I - 1 && b % S >= I && b % S < S - I)
                near.push_back(int(b));
        }
        vector<float> copy(near.size());
        for (int n = 0; n < 4; n++) {
            for (size_t t = 0; t < near.size(); t++) {
                int b = near[t];
                double c = field[b], h = .0;
                // Compact kernel around the surface. Truncate far samples
                // so no component can pull its neighbour through a crease.
                for (int step : {1, I, S}) {
                    double a = field[b - step] - c, d = field[b + step] - c;
                    h += std::clamp(a, -.032, .032) + std::clamp(d, -.032, .032);
                }
                copy[t] = float(c + .125 * h);
            }
            for (size_t t = 0; t < near.size(); t++)
                field[near[t]] = copy[t];
        }
        vector<int> lock;
        for (int n = 0; n < 18; n++) {
            int changed = 0;
            for (int b : near) {
                int pairs[][2] = {{1, I}, {1, S}, {I, S}};
                for (auto &q : pairs) {
                    int a = b + q[0], c = b + q[1], d = a + q[1];
                    if ((field[b] < 0) != (field[d] < 0) || (field[b] < 0) == (field[a] < 0) ||
                        (field[b] < 0) == (field[c] < 0))
                        continue;
                    int sel = -1;
                    double best = 999;
                    for (int k : {b, a, c, d}) {
                        double weight = fabs(field[k]);
                        if (std::find(lock.begin(), lock.end(), k) != lock.end())
                            continue;
                        if (weight < best) {
                            best = weight;
                            sel = k;
                        }
                    }
                    if (sel >= 0) {
                        field[sel] = field[sel] < 0 ? .0003f : -.0003f;
                        changed++;
                        lock.push_back(sel);
                    }
                }
            }
            if (!changed)
                break;
        }
        fprintf(stderr, "Regularized %lu saddle edges\n", lock.size());
    }
    void extract() {
        fair();
        // One averaged vertex per sign-changing cell, one quad around
        // each crossing edge. Keep only a rolling pair of index slices.
        vector<int> ids(2 * S, -1);
        int off[] = {0, 1, I, I + 1, S, S + 1, S + I, S + I + 1};
        const int e[12][2] = {{0, 1}, {2, 3}, {4, 5}, {6, 7}, {0, 2}, {1, 3},
                              {4, 6}, {5, 7}, {0, 4}, {1, 5}, {2, 6}, {3, 7}};
        for (int k = 0; k < K - 1; k++)
            for (int j = 0; j < J - 1; j++)
                for (int i = 0; i < I - 1; i++) {
                    int b = i + I * j + S * k, h = (b % (2 * S));
                    int u0 = field[b] < 0;
                    if ((field[b + 1] < 0) == u0 && (field[b + I] < 0) == u0 && (field[b + S] < 0) == u0 &&
                        (field[b + I + 1] < 0) == u0 && (field[b + S + 1] < 0) == u0 &&
                        (field[b + S + I] < 0) == u0 && (field[b + S + I + 1] < 0) == u0)
                        continue;
                    double x = 0, y = 0, z = 0;
                    int n = 0;
                    for (auto &side : e) {
                        int a = side[0], c = side[1];
                        double l = field[b + off[a]], r = field[b + off[c]];
                        if ((l < 0) == (r < 0))
                            continue;
                        double u = l / (l - r);
                        n++;
                        x += mix(a & 1, c & 1, u);
                        y += mix((a >> 1) & 1, (c >> 1) & 1, u);
                        z += mix(a >> 2, c >> 2, u);
                    }
                    ids[h] = p.size();
                    p.push_back({float(mix(X[i], X[i + 1], x / n)), float(-mix(Y[j], Y[j + 1], y / n)),
                                 float(mix(Z[k], Z[k + 1], z / n))});
                    auto face = [&](int a, int d, int q) {
                        if ((field[b + a] < 0) == u0)
                            return;
                        auto at = [&](int m) {
                            int v = ids[(h - m + 2 * S) % (2 * S)];
                            if (v < 0)
                                std::abort();
                            return unsigned(v);
                        };
                        Quad fv = {at(0), at(d), at(d + q), at(q)};
                        if (u0)
                            std::swap(fv[1], fv[3]); // reflect y into Blender
                        f.push_back(fv);
                    };
                    face(1, I, S);
                    face(I, S, 1);
                    face(S, 1, I);
                }
        fprintf(stderr, "Surface %lu vertices  %lu quads\n", p.size(), f.size());
    }
    void write(std::string name) {
        std::ofstream fo(name + ".clay", std::ios::binary);
        unsigned header[2] = {unsigned(p.size()), unsigned(f.size())};
        fo.write((char *)header, sizeof(header));
        fo.write((char *)p.data(), p.size() * sizeof(Tri));
        fo.write((char *)f.data(), f.size() * sizeof(Quad));
        if (!fo)
            std::abort();
    }
};
