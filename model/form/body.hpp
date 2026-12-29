#pragma once
#include "head.hpp"
// Longitudinal sections follow the under-coat study. Heights are taken
// above the pad plane. The slight weight shift is deliberate.
const Loft trunk{
    {-8.918, 0, 6.514, .296, .452},   {-8.668, 0, 6.534, .670, .947},   {-8.138, 0, 6.506, 1.013, 1.447},
    {-7.476, 0, 6.556, 1.158, 1.659}, {-6.818, 0, 6.547, 1.199, 1.780}, {-6.050, 0, 6.437, 1.182, 1.844},
    {-5.238, 0, 6.316, 1.179, 1.890}, {-4.200, 0, 6.284, 1.241, 1.872}, {-3.030, 0, 6.232, 1.308, 1.846},
    {-2.048, 0, 6.168, 1.351, 1.934}, {-1.288, 0, 6.181, 1.278, 2.008}, {-.601, 0, 6.268, 1.134, 1.964},
    {.026, 0, 6.403, .963, 1.751},    {.554, 0, 6.671, .839, 1.413},    {.934, 0, 6.566, .692, 1.122},
    {1.193, 0, 6.463, .545, .761},    {1.330, 0, 6.517, .348, .486}};
const Loft scruff{
    {5.141, 0, .113, .544, .831},   {5.718, 0, .220, .822, 1.197},  {6.412, 0, .253, .952, 1.204},
    {7.004, 0, .361, .985, 1.216},  {7.692, 0, .587, .921, 1.182},  {8.251, 0, .861, .918, 1.145},
    {8.669, 0, 1.056, .915, 1.138}, {9.033, 0, 1.309, .907, 1.128}, {9.390, 0, 1.584, .904, 1.063},
    {9.728, 0, 1.844, .784, .813},  {10.034, 0, 2.022, .540, .604}, {10.231, 0, 2.077, .363, .468}};
// The radius curves into a low elbow behind the point of the shoulder.
const Loft front{
    {.324, .581, .044, .287, .279},   {.512, .589, .014, .261, .254},    {.728, .595, -.044, .265, .298},
    {.923, .599, -.102, .267, .309},  {1.162, .605, -.164, .271, .337},  {1.365, .613, -.198, .286, .366},
    {1.852, .621, -.245, .329, .441}, {2.375, .628, -.333, .367, .518},  {2.942, .645, -.449, .396, .588},
    {3.488, .663, -.588, .411, .675}, {3.937, .673, -.729, .426, .746},  {4.190, .682, -.746, .432, .764},
    {4.424, .686, -.678, .437, .779}, {4.632, .694, -.587, .446, .818},  {4.902, .703, -.435, .452, .883},
    {5.153, .716, -.247, .456, .919}, {5.541, .726, -.031, .463, .931},  {5.888, .733, .045, .460, .920},
    {6.205, .752, .024, .447, .935},  {6.558, .785, -.202, .421, .952},  {7.032, .802, -.596, .369, .862},
    {7.522, .775, -.916, .329, .749}, {7.954, .684, -1.174, .289, .559}, {8.120, .569, -1.244, .209, .405}};
const Loft trail{
    {.329, .869, -9.516, .295, .319},   {.709, .875, -9.567, .291, .354},   {1.357, .898, -9.627, .311, .399},
    {1.847, .911, -9.661, .315, .421},  {2.190, .923, -9.604, .340, .512},  {2.409, .928, -9.429, .366, .618},
    {2.639, .930, -9.147, .384, .752},  {3.077, .936, -8.494, .416, .944},  {3.655, .930, -7.845, .497, 1.173},
    {4.211, .916, -7.428, .595, 1.316}, {4.774, .885, -7.236, .664, 1.442}, {5.252, .863, -7.198, .709, 1.552},
    {5.896, .848, -7.257, .748, 1.660}, {6.545, .796, -7.331, .718, 1.569}, {6.975, .742, -7.331, .657, 1.428},
    {7.434, .610, -7.248, .519, 1.107}, {7.803, .454, -7.042, .343, .740}};
const Loft leading{
    {.331, .769, -6.113, .302, .330},   {.631, .774, -6.318, .291, .416},   {1.157, .803, -6.680, .301, .457},
    {1.728, .809, -7.120, .314, .487},  {2.055, .822, -7.305, .333, .538},  {2.317, .842, -7.373, .360, .583},
    {2.541, .857, -7.249, .374, .601},  {2.903, .872, -6.955, .417, .664},  {3.403, .917, -6.619, .477, .760},
    {4.115, .938, -6.304, .537, .906},  {4.591, .926, -6.163, .609, 1.082}, {4.952, .922, -6.102, .666, 1.254},
    {5.396, .871, -6.192, .697, 1.401}, {5.970, .845, -6.553, .719, 1.529}, {6.590, .768, -6.866, .693, 1.442},
    {7.162, .657, -7.042, .638, 1.339}, {7.719, .449, -7.146, .389, .796}};
// Right/left feet share a medial-to-lateral frame. Distal and proximal
// knuckles have different heights and distinct creases. Digit I is off
// the ground and belongs to the foreleg. Ground contact is on II–V.
double paw(double X, double Y, double z, double side, bool rear) {
    double splay = rear ? .062 : .034;
    double a = X * side - Y * splay, b = Y + X * side * splay;
    double x = a / (rear ? .864 : .973), y = b / (rear ? 1.139 : 1.01);
    // Palm rests behind the arc of the four digits.
    double v = oval(x, y - .100, z - .288 + .093 * y, .326, .413, .238);
    double heel = oval(x, y + .036, z - .138, .288, .263, .143);
    v = join(v, heel, .112);
    // A slight metacarpal saddle leads into the extensor fan.
    v = join(v, oval(x, y - .019, z - .391 + .40 * y, .286, .342, .206), .145);
    if (z < .347) {
        double pad = oval(x, y - .102 + .334 * sq(x), z - .1, .248, .226, .109);
        double lobe = oval(fabs(x) - .127, y + .105, z - .071, .134, .108, .077);
        v = join(v, join(pad, lobe, .036), .031);
    }
    // Offset distal axes determine the ovoid print. The central toes
    // bear more weight, with III reaching fractionally farther than IV.
    static constexpr double digit[4][6] = {
        {-.294, .424, .126, .236, .165, -.056},
        {-.101, .606, .136, .277, .204, -.006},
        {.109, .574, .139, .280, .201, .044},
        {.301, .374, .121, .224, .157, .086},
    };
    for (int k = 0; k < 4; k++) {
        auto [cx, cy, w, len, h, angle] = digit[k];
        bool centre = k == 1 || k == 2;
        double dy = y - cy, dx = x - cx - dy * angle;
        double r = z - h - .002 + .121 * dy;
        // Round the soft tissue over the bearing pad before the toe
        // folds down toward the nail sheath.
        r -= .024 * ss(.015, .262, z) * ss(-.168, .129, dy);
        // Flex the distal joint down. The extensor inserts just behind it.
        double distal =
            oval(dx, dy, r + .048 * ss(.007, .253, dy), w * (1. - .031 * ss(.051, .243, dy)), len, h);
        double proximal = oval(dx + .054 * cx, dy + .185, r - .074 + .212 * (dy + .185), w * .932, .199,
                               centre ? .150 : .124);
        double tip = join(distal, proximal, .101);
        double web = oval(dx + .085 * cx, dy + .216, r + .040, w * 1.011, .254, h * .726);
        tip = join(tip, web, .106);
        // Sheath fold terminates on the side of each digit.
        double arc = dy - .141 + .047 * sq(dx / w) + .023 * side * dx / w;
        tip += .013 * g(arc / .025) * ss(-.010, .118, r) * ss(1.09, .523, fabs(dx / w));
        tip -= .006 * G((dy - .066) / .073, (dx - .012) / .102) * ss(.045, .128, r);
        tip += .010 * G((dx - .067) / .026, (r - .009 - .43 * dy) / .043) * ss(.080, .202, dy);
        // Digital pads compress and spread on the floor.
        double pad = oval(dx, dy - .052, z - .077, w * .870, len * .608, .095);
        tip = join(tip, pad, .064);
        v = join(v, tip, .039 + .068 * ss(.561, .229, y));
    }
    return cut(v - .019 * ss(.155, .002, z), -z + .001, .031);
}
double fore(double X, double Y, double z, double side) {
    double x = side * X, y = Y + (side > 0 ? .010 : .225);
    double v = front.dist(z, x, y, .270, .262);
    if (z < 1.31)
        v = join(v, paw(X - side * .594, y, z, side, false), .117);
    if (z > .568 && z < 1.759) {
        // The first ray is folded in. Keep a continuous plane along
        // the wrist instead of placing a sphere on the outer silhouette.
        double medial = ss(.545, .338, x);
        v -= .049 * G((z - .846 + .358 * (y + .132)) / .128, (y + .136) / .100) * medial;
        v += .013 * G((z - .800 - .244 * (y + .139)) / .041, (y + .163) / .104) * medial;
        v = join(v, oval(x - .610, y + .411, z - 1.062, .146, .074, .203), .124);
    }
    if (z > .34 && z < 2.88) {
        // Radial styloid and extensor tendon on the front of the carpus.
        double top = ss(-.178, .074, y) * ss(.366, .681, z) * ss(2.88, 2.36, z);
        double tendon = x - .616 - .046 * (z - .946);
        v -= .046 * G(tendon / .104, (z - 1.395) / .857) * top;
        v += .013 * G((tendon + .119) / .057, (z - 1.194) / .556) * top;
        v -= .034 * G((z - 1.218) / .216, (y + .149) / .169) * ss(.628, .809, x);
        v -= .019 * G((z - 1.124) / .177, (y + .272) / .149) * ss(.49, .333, x);
        v += .012 * G((z - 1.600) / .419, (y + .212) / .151) * ss(.620, .840, x);
    }
    if (z > 1.48) {
        double out = ss(.704, 1.011, x);
        // A taut extensor plane crosses the radius. The flexor volume
        // builds farther back and turns around the point of the elbow.
        double radial = y + .161 + .118 * (z - 2.327);
        double distal = ss(1.48, 1.91, z);
        v -= .035 * G(radial / .247, (z - 2.822) / .982) * out * distal;
        v += .014 * G((radial + .276) / .144, (z - 2.740) / .980) * out * distal;
        v -= .027 * G((y + .683 + .293 * (z - 3.003)) / .301, (z - 3.005) / .814) * out;
        v -= .026 * G((y + .420 + .112 * (z - 3.265)) / .390, (z - 3.327) / .799) * ss(.538, .286, x);
        // The point of the elbow turns behind the radius. Blend the
        // triceps into a single plane from the olecranon to the deltoid.
        double angle = y + .933 - .636 * (z - 4.673);
        v -= .039 * G((y + 1.452) / .392, (z - 3.991) / .421) * ss(.294, .629, x);
        v -= .041 * G(angle / .584, (z - 4.944) / .847) * out;
        v -= .037 * G((y - .027) / .531, (z - 5.628) / .766) * out;
        v -= .019 * G((y + .367 + .658 * (z - 6.493)) / .608, (z - 6.631) / 1.027) * out;
    }
    return v;
}
double hind(double X, double y, double z, double side) {
    double x = X * side;
    bool near = side > 0;
    z += .033 * g((z - 2.361) / .927) * ss(.62, 1.804, z);
    double v = (near ? trail : leading).dist(z, x, y, .245, .423);
    if (z < 1.08)
        v = join(v, paw(X - side * (near ? .869 : .769), y + (near ? 9.558 : 6.122), z, side, true), .141);
    if (z > .453 && z < 2.6) {
        double u = y + (near ? 9.634 : 5.989 + .682 * z);
        double visible = ss(.453, .731, z) * ss(2.60, 2.24, z);
        double extensor = x - (near ? .889 : .792) - .042 * (z - 1.150);
        v -= .028 * G(extensor / .085, (z - 1.224) / .772) * ss(.011, .252, u) * visible;
        v -= .023 * G((u + .161) / .113, (z - 1.642) / .620) * ss(.828, 1.017, x) * visible;
        v += .014 * G((u - .037) / .107, (z - 1.552) / .623) * ss(.854, 1.041, x) * visible;
    }
    if (z > 1.63) {
        double out = ss(.822, 1.364, x);
        double yy = y + (near ? 7.112 : 6.392);
        v -= .037 * G((yy - .298 + .312 * (z - 5.274)) / .68, (z - 5.501) / .957) * out;
        v += .022 * G((yy - .749 + .429 * (z - 5.26)) / .291, (z - 5.492) / .951) * out;
        v -= .043 * G((yy + .641 + .142 * (z - 5.810)) / .443, (z - 5.921) / .811) * out;
        double fib = near ? y + 9.538 - 1.01 * (z - 2.67) : y + 7.550 - .429 * (z - 2.67);
        v -= .038 * G(fib / .122, (z - 3.11) / .58) * ss(.869, 1.095, x);
        v += .022 * G((fib - .217) / .157, (z - 3.323) / .78) * ss(.846, 1.154, x);
        // Carry the heel up into the Achilles. A broad lateral malleolus
        // turns toward the outer edge of the metatarsus.
        double heel = near ? y + 10.028 - .650 * (z - 2.257) : y + 7.793 - .194 * (z - 2.257);
        double ankle = (near ? y + 9.60 : y + 7.522) - .39 * (z - 2.365);
        v -= .058 * G(heel / .246, (z - 2.377) / .354) * ss(1.68, 2.02, z);
        v -= .041 * G(ankle / .288, (z - 2.373) / .301) * ss(.821, 1.116, x);
        v -= .036 * G((yy - .983 + .479 * (z - 4.318)) / .39, (z - 4.592) / .493) * out;
        v -= .026 * G((yy - (near ? 1.232 : 1.321) + .355 * (z - 4.551)) / .317, (z - 4.617) / .383) *
             ss(.764, 1.023, x);
        v += .019 * G((yy - .602 + .749 * (z - 4.017)) / .219, (z - 4.304) / .526) * out;
        v += .028 * G((yy - .321 + .284 * (z - 4.921)) / .276, (z - 4.991) / .575) * out;
        v -= .029 *
             G((y + (near ? 8.923 : 7.113) - (near ? 1.14 : .475) * (z - 2.86)) / .211, (z - 3.193) / .718) *
             ss(.935, 1.193, x);
    }
    return v;
}
// The plume is deliberately absent. Evaluate an actual tapered curve
// in 3D, so the root stays round where it bends away from the pelvis.
const Curve<4> caudal{{-.45, 0, -7.806, 7.105, .645},       {0, 0, -8.211, 7.002, .537},
                      {.80, -.025, -8.789, 6.579, .443},    {1.57, -.075, -9.303, 5.929, .371},
                      {2.735, -.141, -9.904, 4.910, .299},  {3.863, -.172, -10.538, 3.899, .273},
                      {5.11, -.124, -11.359, 2.905, .253},  {6.225, .013, -12.244, 2.211, .232},
                      {7.310, .305, -13.211, 1.774, .201},  {8.224, .636, -14.057, 1.626, .174},
                      {8.974, 1.048, -14.704, 1.641, .142}, {9.260, 1.216, -14.924, 1.688, .125}};
struct TailPart {
    V v;
    double radius;
};
auto makeChain() {
    vector<TailPart> parts;
    for (int i = 0; i <= 116; i++) {
        auto [x, y, z, r] = caudal(-.45 + 9.71 * i / 116.);
        parts.push_back({{x, y, z}, r});
    }
    return parts;
}
const auto chain = makeChain();
double tail(double x, double y, double z) {
    V p = {x, y, z};
    double best = 99;
    int sample = 0;
    for (int k = 0; k <= 116; k += 8) {
        V v = p - chain[k].v;
        double d = v.dot(v);
        if (d < best) {
            sample = k;
            best = d;
        }
    }
    if (best > 6.)
        return 1.92;
    double s = 9;
    for (int k = max(0, sample - 9); k < min(116, sample + 9); k++) {
        const auto &a = chain[k], &b = chain[k + 1];
        s = min(s, stroke(p, a.v, b.v, a.radius, b.radius));
    }
    return s;
}
// The occipital crest and the withers lie on one continuously curving line.
// Use the distance in its normal direction, then add the lateral falloff of
// the paired neck muscles. This avoids a second crest from a union of lofts.
double nape(double s, double x, double y, double z) {
    double a = fabs(x);
    if (z <= 7.67 || a >= 1.119 || y > 1.865 || y < -1.783)
        return s;
    constexpr double steep = 2.14, drop = 2.514, half = .670, high = 10.628;
    double f = 1.0 / (1. + exp(steep * (y - half)));
    double h = high - drop * f + .050 * g((y - 1.393) / .308) - .066 * g((y - .745) / .363);
    double slope = steep * drop * f * (1. - f);
    double lift = sqrt(1. + slope * slope), n = (z - h) / lift;
    double width = 1.017 + .096 * ss(.28, -1.186, y) + .225 * ss(.57, 1.31, y);
    double d = width - sqrt(max(.021, sq(width) - sq(x)));
    double w = ss(7.67, 8.061, z) * ss(-1.783, -.771, y) * ss(1.865, 1.328, y);
    w *= ss(-1.03, -.489, n) * ss(1.067, .337, a);
    return mix(s, n + d, w);
}
// One wall from the keel to the throat. Blending the end of the
// ribcage into a vertical neck with a smooth union alone leaves a dimple.
const Curve<2> sternum{{4.284, -.742, .572}, {4.635, -.097, .572}, {4.881, .375, .511},  {5.189, .713, .499},
                       {5.552, .963, .474},  {5.969, 1.114, .411}, {6.357, 1.182, .413}, {6.890, 1.284, .448},
                       {7.303, 1.383, .584}, {7.671, 1.577, .658}, {7.965, 1.825, .709}, {8.236, 2.046, .768},
                       {8.420, 2.348, .804}};
double body(double x, double y, double z) {
    double ax = fabs(x);
    if (y < -10.6)
        return z > 5.34 || ax > 1.67 ? 1.9 : tail(x, y, z);
    if (y < -4.1 && z > 8.73)
        return 1.8;
    if (y > 2.35 && z < 6.41)
        return 1.8;
    double skin = 10;
    if (z > 3.5 && z < 9.0 && y < 2.21) {
        double compressed = x * (1. + .080 * ss(-6.44, -4.12, y));
        skin = trunk.dist(y, compressed, z, .184, .263);
        // The last ribs turn in above the abdominal sling.
        double barrel = ss(-6.94, -5.69, y) * ss(-.326, -1.974, y);
        skin -= .105 * barrel * ss(.041, .721, ax) * g((z - 4.823) / .809);
        // Shallow planes at the vertebral groove and the caudal ribs.
        skin += .003 * G(x / .237, (z - 8.258) / .49) * ss(-8.7, -7.2, y) * ss(-.10, -1.12, y);
        skin -= .036 * G((y + 2.938 + .376 * (z - 6.13)) / 1.08, (z - 6.305) / .77) * ss(.843, 1.093, ax);
        skin += .021 * G((y + 4.126 - .461 * (z - 6.323)) / .457, (z - 6.098) / .847) * ss(.785, 1.015, ax);
        skin -= .019 * G((y + 3.771 - .417 * (z - 6.235)) / .458, (z - 6.076) / .692) * ss(.795, 1.069, ax);
        skin -= .022 * G((y + 1.753 - .725 * (z - 6.189)) / .468, (z - 6.460) / .728) * ss(.903, 1.143, ax);
        skin -= .037 * G((y + 3.146) / 1.655, x / .442) * ss(5.75, 4.8, z);
        skin += .030 * G((y + 4.893 - .285 * (z - 5.533)) / .518, (z - 5.712) / .624) * ss(.536, .878, ax);
        skin -= .046 * G((y + 3.966 - .455 * (z - 6.125)) / .541, (z - 5.573) / .486) * ss(.414, .816, ax);
        skin += .013 * G((y + 3.132 - .655 * (z - 5.826)) / .242, (z - 5.634) / .494) * ss(.642, .962, ax);
        skin -= .018 * G((y + 1.796 - .813 * (z - 7.02)) / .466, (z - 7.022) / .569) * ss(.823, 1.016, ax);
    }
    if (y > -2.594 && z > 4.233) {
        double throat = scruff.dist(z, x, y, .47, .205);
        double lateral = ss(.538, .936, ax);
        throat += .014 * G((y - .997 - .373 * (z - 8.25)) / .786, (z - 8.414) / .782) * lateral;
        throat -= .025 * G((y - .503 - .746 * (z - 8.16)) / .394, (z - 8.123) / .946) * lateral;
        throat -= .018 * G((y - 1.281 - .490 * (z - 8.23)) / .247, (z - 8.109) / 1.054) * lateral;
        throat -= .011 * G((y - .576 - .651 * (z - 7.713)) / .30, (z - 7.806) / 1.28) * lateral;
        throat += .012 * G((y - .976 - .42 * (z - 7.557)) / .232, (z - 7.492) / 1.065) * lateral;
        skin = join(skin, throat, .675);
        if (y > .29 && z > 7.871) {
            double head = face(x, y - neckY, z - eyesZ);
            skin = join(skin, head, .071 + (.585 + .217 * ss(2.425, 1.385, y)) * ss(10.55, 9.407, z));
        }
    }
    if (z < 8.55) {
        if (y < 2.5 && y > -2.75) {
            double right = fore(x, y, z, 1), left = fore(x, y, z, -1);
            skin = join(skin, join(right, left, .144 * ss(3.808, 5.542, z) + .011),
                        .271 + .333 * ss(4.183, 6.283, z));
        }
        if (y < -4.125) {
            double right = hind(x, y, z, 1), left = hind(x, y, z, -1);
            skin = join(skin, join(right, left, .073 + .130 * ss(3.939, 5.4, z)),
                        .124 + .495 * ss(4.111, 6.578, z));
        }
    }
    // Continue the rib wall into the broad back edge of the scapula.
    // Let the axillary fold flatten as it rises behind the upper arm.
    if (y > -3.19 && y < .58 && z > 3.87 && z < 8.21) {
        double ramp = ss(-3.18, -2.36, y) * ss(.55, -.22, y) * ss(3.88, 4.76, z) * ss(8.19, 7.38, z);
        double axilla = y + 1.305 + .195 * (z - 5.316);
        skin -= ramp * ss(.471, 1.076, ax) * .081 * G(axilla / .794, (z - 5.571) / 1.437);
        double spine = y + .217 + .542 * (z - 6.169);
        double falloff = ss(-2.25, -1.582, y) * ss(.551, .112, y) * ss(.637, 1.095, ax);
        skin -= .061 * G(spine / .661, (z - 6.247) / .973) * falloff * ss(8.18, 7.595, z) * ss(3.92, 4.521, z);
    }
    skin = nape(skin, x, y, z);
    if (z > 4.36 && z < 8.289 && ax < 1.023 && y > -.893) {
        auto [depth, bow] = sternum(z);
        double s = (y - depth + bow * sq(x)) / sqrt(1. + sq(1.107 * x) + sq(1.151 * ss(5.821, 4.861, z)));
        // Paired pectoral heads are very shallow at this scale.
        s -= .023 * G((ax - .281) / .199, (z - 5.612) / .484);
        s += .009 * g(x / .128) * ss(6.45, 5.393, z) * ss(4.88, 5.071, z);
        double weight = ss(4.378, 4.878, z) * ss(8.288, 7.811, z) * ss(1.014, .264, ax);
        weight *= ss(depth - 1.449, depth - .589, y);
        skin = mix(skin, s, weight);
        // The lower pectoral border sweeps out to the back of the arm.
        double pc = ss(-.38, .25, y) * ss(.98, .656, ax);
        skin += .021 * G((z - 4.850 - .662 * ax) / .411, (ax - .432) / .316) * pc;
        skin -= .034 * G((z - 5.557 - .482 * ax) / .529, (ax - .466) / .289) * pc;
        skin += .019 * G((z - 5.742) / .586, x / .124) * pc;
    }
    if (z > 7.55 && z < 8.74 && ax < 1.048 && y > 1.25 && y < 3.02) {
        // The mandibular angle rolls into the top of the throat.
        double t = ss(1.25, 1.778, y) * ss(2.945, 2.254, y) * ss(1.034, .331, ax) * ss(7.55, 8.139, z) *
                   ss(8.74, 8.467, z);
        double a = y - 1.779 + .655 * sq(x) - .648 * (z - 7.818);
        double b = 8.544 - z - .254 * (y - 2.225) + .246 * sq(x);
        skin = mix(skin, join(a, b, .667), t);
    }
    if (z > 7.32 && y < .27 && y > -2.705 && ax < 1.29) {
        double ridge = 8.109 + 2.53 / (1. + exp(-2.166 * (y - .683)));
        double d = 1.093 - sqrt(max(.031, sq(1.093) - sq(x)));
        double w = ss(-2.69, -1.715, y) * ss(.27, -.46, y) * ss(7.32, 7.965, z) * ss(1.25, .421, ax);
        skin = mix(skin, z - ridge + d, w);
    }
    if (y > -3.21 && y < .81 && z > 6.956) {
        double lift = G((y + 1.313 - .114 * (z - 7.88)) / .667, (ax - .471) / .371);
        skin -= .127 * lift * ss(6.998, 7.995, z);
        skin += .024 * G((y + 1.162) / .897, x / .236) * ss(7.697, 8.186, z);
    }
    // Fade muscle volumes below the rounded dorsal envelope.
    if (y < -4.3 && z > 7.21 && y > -9.03) {
        double seat = trunk.dist(y, x, z, .184, .263);
        double w = ss(7.31, 8.54, z) * ss(1.490, .348, ax) * ss(-9.03, -8.16, y) * ss(-4.31, -5.82, y) *
                   ss(8.60, 8.28, z);
        skin = mix(skin, seat, w);
    }
    if (y < -6.5 && z < 8.63)
        skin = join(skin, tail(x, y, z), .163 + .448 * ss(4.633, 6.431, z));
    if (y < -6.39 && y > -9.99 && z > 4.09 && z < 8.61) {
        double fade = ss(-9.952, -9.161, y) * ss(-6.393, -7.289, y) * ss(8.591, 7.883, z) * ss(4.093, 4.608, z);
        skin -=
            .077 * G((y + 8.619 - .226 * (z - 5.958)) / .423, (z - 5.787) / .577) * ss(.094, .487, ax) * fade;
        skin += .038 * G((ax - .362 - .194 * (z - 5.791)) / .189, (z - 5.977) / .667) * ss(-7.861, -8.717, y) *
                fade;
    }
    // The floor is the final constraint after digit/ankle unions.
    if (z < .22)
        skin = cut(skin, -.004 - z, .023);
    return skin;
}
