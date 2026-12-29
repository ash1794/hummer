#pragma once
#include "stone.hpp"

// Local sole coordinates. U runs from the inside toe to the outside
// toe and V runs from the heel towards the claws. The longitudinal
// difference between the hind feet includes the pelvic shift.
void refinePaw(Grid::Tri &p) {
    const double x = fabs(p[0]), f = -p[1], z = p[2], side = p[0] > 0. ? 1. : -1.;
    const bool hind = f < -4., trail = side > 0.;
    const double toe = f + (hind ? (trail ? 9.779 : 6.338) : (trail ? .010 : .225));
    const double dx = x - (hind ? (trail ? .869 : .769) : .594);
    const double splay = hind ? .062 : .034;
    const double u = (dx - splay * toe) / (hind ? .864 : .973);
    const double v = (toe + splay * dx) / (hind ? 1.139 : 1.01);
    // Pad centre and radii, direction, height and reach of digits II-V.
    static constexpr double rays[4][7] = {
        {-.294, .476, .110, .145, -.172, .051, -.002},
        {-.101, .658, .120, .166, -.045, .083, .028},
        {.109, .626, .121, .170, .101, .065, .004},
        {.301, .426, .103, .135, .189, .039, -.017},
    };

    // The central paw pad has two lobes forward and three at
    // the heel. Leave the bearing centres fixed and lift the fur between.
    double palm = sq((v - .056 + .36 * sq(u)) / .206) + sq(u / .236);
    double back = sq((v + .104) / .105) + sq((fabs(u) - .137) / .110);
    double heel = sq((v + .136) / .086) + sq(u / .095);
    double pad = join(palm, join(back, heel, .497), .441);
    pad += .208 * G(u / .053, (v - .253) / .077);
    double knuckle = 0., reach = 0., tip = 0.;
    for (auto [cx, cy, w, d, angle, height, offset] : rays) {
        double b = v - cy, a = u - cx - angle * b;
        double bean = sq(a / (.896 * w)) + sq((b + .13 * a) / (.884 * d));
        pad = join(pad, bean, .263);
        // Stagger and tip the knuckles. Taper each into the fan of
        // extensor tendons and let the grooves fade before the instep.
        double ridge = a + angle * b * .504;
        knuckle += height * G(ridge / .109, (b + .029 + angle * a) / .174);
        knuckle -= .028 * G(ridge / .144, (b + .211) / .131);
        reach += offset * G(ridge / .126, (b - .079) / .236);
        tip += G(ridge / .144, (b - .154) / .151);
    }
    double recess = ss(.268, 1.428, pad);
    p[2] += (.051 * recess + .017 * ss(1.408, 2.511, pad)) * ss(.325, .005, z);
    double crown = ss(.096, .363, z) * ss(1.119, .542, z);
    crown *= ss(-.336, .051, toe) * ss(1.090, .756, v);
    p[2] += crown * (.040 + .046 * G((v - .308) / .395, u / .317) + knuckle);
    p[0] -= side * .053 * dx * crown * ss(.118, .487, v);
    // Carry each soft tip over its bean and let the fur tuck in below.
    double roll = .048 * g((z - .254) / .177) - .021 * g((z - .054) / .103);
    p[1] += crown * .019 * ss(.348, .859, v);
    p[1] -= (reach + tip * roll) * ss(.011, .103, z) * ss(.556, .338, z);
}

// Final post-scale coordinates. Positive forward is the nose direction.
void lowerBodyRefine(Grid &mesh) {
    for (auto &p : mesh.p) {
        const double x = fabs(p[0]), f = -p[1], z = p[2];
        if (z >= 8.20 || f < -10.6)
            continue;
        if (z < 1.13)
            refinePaw(p);
        if (z < 3.08)
            continue;

        // Carry the lower ribs into a yielding belly. Keep the waist narrow
        // across X and do not move either hind limb or the tail.
        double trunk = ss(-6.72, -5.22, f) * ss(-1.080, -3.095, f);
        trunk *= ss(3.23, 4.12, z) * ss(6.31, 4.58, z) * ss(1.159, .296, x);
        p[2] -= trunk * (.046 + .321 * g((f + 5.339) / 1.182));
        if (f < -2.4)
            continue;

        // Bring the sternum back between the elbows. Tilt the front of
        // the neck forward below the jaw, continuing the shoulder slope.
        double edge = ss(8.122, 7.044, z);
        double chest = .365 * g((z - 5.727) / 1.071) * ss(-1.429, .361, f);
        double throat = .195 * g((z - 7.412) / .747) * ss(-.573, 1.143, f);
        p[1] += (chest - throat) * edge * ss(3.17, 3.912, z);

        // Lift the paired blade tops and carry their width into the ruff.
        double blade = G((f + .939 - .437 * (z - 7.102)) / 1.177, (z - 7.110) / .871);
        double neck = G((f - .640) / 1.062, (z - 7.529) / .924);
        double limit = edge * ss(-2.38, -1.856, f);
        p[0] *= 1. + (.049 * blade + .161 * neck) * limit;
        p[2] += .209 * blade * ss(.165, .893, x) * limit;
    }
}
