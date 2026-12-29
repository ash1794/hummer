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

// Height, centreline reach and transverse curvature after the skull is
// placed. The chest rolls under both upper arms, the neck narrows as
// it rises and the cranial end turns forward into the floor of the jaw.
const Curve<2> throatWall{{4.277, -.592, .037}, {4.520, -.144, .064}, {4.889, .272, .101},
                          {5.226, .581, .122},  {5.678, .893, .138},  {6.124, 1.149, .169},
                          {6.593, 1.409, .229}, {7.061, 1.668, .304}, {7.446, 1.904, .402},
                          {7.761, 2.151, .574}, {8.003, 2.422, .861}, {8.242, 2.723, 1.021}};

// Final post-scale coordinates. Positive forward is the nose direction.
void lowerBodyRefine(Grid &mesh) {
    for (auto &p : mesh.p) {
        const double x = fabs(p[0]), f = -p[1], z = p[2];
        // Raise the back of the blade into the base of the neck. End
        // behind the cervical root, leaving the skull and face fixed.
        if (f < -.073 && f > -2.416 && z > 7.014 && z < 8.833) {
            double arc = ss(-2.41, -1.525, f) * ss(-.081, -.702, f) * ss(7.056, 7.881, z) * ss(8.812, 8.464, z);
            p[2] += .081 * G((f + .832) / .749, x / .867) * arc;
        }
        // The paired bellies of the digastric meet the throat below
        // the jaw. Carry this soft floor under the ramus, ending before
        // the lower lip and well inside the contour of the cheek.
        if (f > .140 && f < 2.963 && z > 5.476 && z < 8.592 && x < 1.267) {
            double medial = ss(1.256, .198, x) * ss(.157, 1.292, f) * ss(2.954, 2.299, f);
            double hyoid = medial * ss(5.491, 7.394, z) * ss(8.581, 8.229, z);
            p[2] -= .209 * hyoid * g((f - 2.329) / .791);
            p[1] -= .166 * hyoid * g((z - 7.731) / 1.392) * ss(2.761, 1.786, f);
        }
        // Follow the jugular groove into the anterior shoulder. Keep
        // the fullness below the jaw and out of the cheek silhouette.
        double strapRise = G((f - .28 - .47 * (z - 7.0)) / 1.24, (z - 7.376) / .901);
        p[0] *= 1. + .059 * strapRise * ss(.37, .959, x) * ss(8.47, 7.975, z);
        // The inside of each arm rounds away from the sternum.
        double inside = ss(1.189, .443, f) * ss(-2.053, -1.173, f);
        p[2] += .141 * inside * g(x / .205) * G((z - 4.211) / .427, (f + .637) / 1.08);
        // Retain the footprint. Give the pastern a forward slope away
        // from a slightly broader carpus and a slimmer metacarpal shaft.
        if (f > -1.65 && z > .271 && z < 3.148) {
            double front = ss(-1.639, -.821, f) * ss(.289, .726, z) * ss(3.092, 2.64, z);
            double carpus = g((z - 1.488) / .327);
            double shaft = g((z - .821) / .372);
            p[1] += (.139 * g((z - 1.513) / .706) - .052 * shaft) * front;
            p[0] += (x - .607) * (.071 * carpus - .107 * shaft) * front * (p[0] < 0. ? -1. : 1.);
        }
        if (z >= 8.20 || f < -10.6)
            continue;
        if (z < 1.13)
            refinePaw(p);
        if (z < 3.08)
            continue;

        if (f < -4.15) {
            // Carry the rump into the caudal root without a rim behind
            // the hamstrings. Only the first section of the tail moves.
            double root = ss(6.161, 7.128, z) * ss(8.42, 7.75, z) * ss(1.132, .323, x);
            p[2] += root * (.107 * g((f + 9.049) / .312) - .033 * g((f + 9.409) / .339));
            continue;
        }
        if (f < -2.52)
            continue;

        // One smooth rise from the paired pectorals into the throat.
        // The neck becomes broad above the shoulder and tucks in again
        // before the jaw. Leave the orbit and the chin at their own scale.
        double crest = ss(8.144, 7.303, z);
        double breast = .189 * g((z - 5.421) / .967) * ss(-1.482, .680, f);
        double neck = .281 * g((z - 7.317) / 1.118) * ss(-.306, .987, f);
        double seat = ss(2.186, 1.595, f);
        p[1] += (breast - neck) * crest * seat * ss(3.17, 3.912, z);

        // Place the cervical mass ahead of the shoulder. Ease the side
        // into the scapula without a separate lateral cap.
        double ruff = ss(-.281, .901, f) * seat * ss(8.199, 7.457, z);
        p[0] *= 1. + .250 * ruff * g((z - 7.213) / 1.016);
        // Support the lateral throat where it slips in front of the
        // upper blade. The soft tissues taper along the neck axis.
        double strap = G((f - .779 - .591 * (z - 7.797)) / .644, (z - 7.891) / .439);
        p[0] *= 1. + .062 * strap * ss(.242, .881, x) * ss(8.195, 7.973, z);
        // Merge the two ventral masses with the arm roots. The final
        // envelope starts behind the chin and preserves the jaw tip.
        if (z > 4.276 && f > -1.504 && x < 1.173) {
            double a = fabs(p[0]), b = -p[1], c = p[2];
            auto [depth, arc] = throatWall(c);
            // Broad fibres climb from the sternum into the two arm roots.
            // The medial hollow fades before the floor of the jaw.
            double wall = depth - arc * sq(a) - .073 * sq(sq(a));
            double chest = .485 + .191 * (c - 5.842);
            double neckSide = .492 - .168 * (c - 6.754);
            for (double side : {-1., 1.}) {
                wall += .057 * G((a + side * chest) / .388, (c - 5.736) / .903);
                wall += .042 * G((a + side * neckSide) / .308, (c - 6.810) / .844);
            }
            wall -= .015 * G(a / .208, (c - 5.323) / .764);
            double release = ss(.274, .855, a);
            double mask = ss(4.292 + .189 * release, 4.674 + .464 * release, c);
            mask *= ss(8.196, 8.022, z) * ss(8.188, 7.939, c);
            mask *= ss(1.164, .476, a) * ss(wall - .767, wall - .285, b) * ss(2.934, 2.453, b);
            p[1] = -mix(b, wall, mask);
        }
        // Keep the leading edge of the upper arm rounded beneath
        // the deltoid and taper it into the lowered elbow.
        double triceps = G((f + .667 - .620 * (z - 4.827)) / .537, (z - 4.839) / .794);
        p[0] *= 1. + .027 * triceps * ss(.718, 1.108, x) * ss(3.086, 3.579, z);
        double blade = G((f + .853) / 1.137, (z - 7.421) / .961);
        p[2] +=
            .121 * blade * ss(.146, .831, x) * ss(-2.502, -1.741, f) * ss(.946, .031, f) * ss(8.2, 7.624, z);
    }
}
