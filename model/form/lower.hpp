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

// Secondary anatomy in standing coordinates. The keel and back settle
// together between the two girdles, leaving the waist narrow.
void refineGirdles(Grid::Tri &p) {
    const double x = fabs(p[0]), y = p[1], z = p[2];
    if (z < 2.51 || y > 10.53 || y < -2.19 || z > 8.67)
        return;

    // Descending costal margin and a slight abdominal sling behind it.
    double rib = ss(.29, 2.34, y) * ss(7.14, 4.85, y);
    double back = ss(6.16, 7.95, z) * ss(8.67, 8.44, z);
    double belly = ss(3.51, 4.22, z) * ss(6.11, 4.94, z) * ss(1.33, .32, x);
    p[2] -= rib * (.111 * back + (.069 + .129 * g((y - 5.521) / .838)) * belly);

    if (y > 4.15) {
        // Taper both thigh masses below the greater trochanter. Carry
        // the gluteal plane back over the lightly rounded hamstrings.
        double thigh = ss(4.17, 6.36, y) * ss(9.65, 8.23, y) * ss(.64, 1.409, x);
        double hip = ss(2.85, 4.49, z) * ss(8.26, 6.761, z);
        double fold = G((y - 6.742 - .311 * (z - 5.17)) / .439, (z - 5.34) / .804);
        p[0] *= 1. - thigh * hip * (.071 + .029 * fold);
        p[1] += .165 * G((y - 7.908) / 1.674, (z - 5.58) / 1.326) * ss(4.19, 5.93, y) * ss(9.82, 8.701, y) *
                ss(2.91, 4.31, z) * ss(8.26, 7.21, z);
        // Continuous sacral arc into the first caudal vertebra.
        double sacrum = ss(6.314, 7.315, z) * ss(8.36, 7.95, z) * ss(1.043, .277, x);
        p[2] += sacrum * (.113 * g((y - 9.064) / .171) - .028 * g((y - 9.293) / .137));
        // Let the back of the pelvis precede the turn into the tail.
        p[1] += .216 * G((y - 9.063) / 1.268, (z - 7.119) / 1.242) * ss(6.529, 8.112, y) *
                ss(10.424, 9.213, y) * ss(4.66, 6.434, z) * ss(8.641, 8.105, z);
        return;
    }

    // Continue the humerus back from the point of the shoulder to the
    // olecranon. The posterior arm has a broad triceps belly tapering
    // to a short bony turn just below the axillary fold.
    double side = ss(.581, 1.098, x);
    double arm = ss(2.56, 3.76, z) * ss(6.97, 5.307, z);
    double peri = y - (p[0] < 0. ? .223 : .008);
    double humerus = peri - .326 + .735 * (z - 5.06);
    double extensor = G((humerus - .439) / .426, (z - 4.981) / .859);
    double deltoid = G((humerus + .134) / .428, (z - 5.574) / .623);
    double furrow = G((humerus - .112) / .163, (z - 5.221) / .599);
    double turn = G((peri - 1.203) / .308, (z - 4.001) / .293);
    p[0] *= 1. + arm * side * (.092 * extensor + .079 * deltoid - .039 * furrow + .087 * turn);
    p[1] += arm * ss(.184, .607, x) * .100 * G((peri - 1.321) / .326, (z - 4.004) / .289);
    p[2] -= arm * ss(.168, .624, x) * .171 * G((peri - .863) / .739, (z - 4.221) / .658);

    // Scapular spine runs back and up from the humeral head. Let it
    // sit proud of the lateral chest with a hollow behind the blade.
    double blade = peri + .071 - .646 * (z - 5.794);
    double taper = side * ss(4.973, 5.746, z) * ss(8.245, 7.649, z);
    p[0] *= 1. + taper * (.061 * G(blade / .39, (z - 6.584) / 1.137) -
                          .029 * G((blade - .641) / .366, (z - 6.758) / .867));

    // Feed the throat into the forward edge of the shoulder. Keep the
    // mandibular seat and crest of the head rigid.
    double ruff = ss(-2.183, -1.504, y) * ss(1.83, .573, y) * ss(8.188, 7.611, z);
    double rise = g((z - 6.974) / 1.147);
    p[1] -= ruff * ss(.478, -.972, y) * (.331 * g((z - 6.601) / 1.641) + .029 * g((z - 5.143) / .500));
    p[0] *= 1. + ruff * .092 * rise;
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
    for (auto &p : mesh.p)
        refineGirdles(p);
}
