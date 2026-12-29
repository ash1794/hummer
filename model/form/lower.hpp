#pragma once
#include "stone.hpp"

// Final post-scale coordinates. Positive forward is the nose direction.
void lowerBodyRefine(Grid &mesh) {
    for (auto &p : mesh.p) {
        const double x = fabs(p[0]), f = -p[1], z = p[2];
        if (z >= 8.20 || f < -10.6)
            continue;
        if (z < 1.13) {
            // Round the instep over the bases of II-V, preserving the pad plane.
            const bool hind = f < -4., trail = p[0] > 0.;
            const double toe = f + (hind ? (trail ? 9.779 : 6.34) : (trail ? .010 : .225));
            const double dx = x - (hind ? (trail ? .869 : .769) : .594);
            double crown = ss(.048, .339, z) * ss(1.11, .482, z);
            crown *= ss(-.336, .051, toe) * ss(1.158, .729, toe);
            p[2] += crown * (.074 + .071 * G((toe - .438) / .357, dx / .294));
            p[0] -= (p[0] > 0. ? 1. : -1.) * .072 * dx * crown * ss(.108, .498, toe);
            p[1] += crown * .055 * ss(.375, .885, toe);
        }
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
