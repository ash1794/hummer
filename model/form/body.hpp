#pragma once
#include "head.hpp"
// Longitudinal sections follow the under-coat study. Heights are taken
// above the pad plane. The slight weight shift is deliberate.
const Loft trunk{
    {-8.875, 0, 6.694, .321, .442},   {-8.643, 0, 6.691, .701, .944},   {-8.132, 0, 6.694, 1.005, 1.365},
    {-7.476, 0, 6.724, 1.122, 1.574}, {-6.818, 0, 6.787, 1.184, 1.606}, {-6.05, 0, 6.838, 1.148, 1.558},
    {-5.238, 0, 6.790, 1.119, 1.556}, {-4.2, 0, 6.651, 1.217, 1.644},   {-3.03, 0, 6.474, 1.307, 1.725},
    {-2.048, 0, 6.411, 1.345, 1.767}, {-1.288, 0, 6.430, 1.222, 1.733}, {-.601, 0, 6.520, 1.102, 1.641},
    {.026, 0, 6.609, .963, 1.493},    {.554, 0, 6.706, .819, 1.291},    {.934, 0, 6.506, .684, 1.168},
    {1.193, 0, 6.446, .514, .776},    {1.330, 0, 6.502, .321, .484}};
const Loft scruff{
    {5.141, 0, .113, .544, .831},   {5.718, 0, .220, .822, 1.197},  {6.412, 0, .253, .952, 1.204},
    {7.004, 0, .361, .985, 1.216},  {7.692, 0, .587, .921, 1.182},  {8.251, 0, .861, .881, 1.145},
    {8.669, 0, 1.056, .873, 1.129}, {9.033, 0, 1.309, .907, 1.128}, {9.390, 0, 1.584, .904, 1.063},
    {9.728, 0, 1.844, .784, .813},  {10.034, 0, 2.022, .540, .604}, {10.231, 0, 2.077, .363, .468}};
// From the wrist to the scapular blade, not a barrel around the humerus.
const Loft front{
    {.324, .581, .044, .287, .279},   {.512, .589, .014, .265, .249},   {.726, .594, -.077, .236, .248},
    {.911, .598, -.128, .226, .270},  {1.154, .602, -.167, .229, .308}, {1.365, .609, -.202, .223, .301},
    {1.856, .615, -.260, .198, .282}, {2.375, .618, -.333, .204, .316}, {2.942, .632, -.436, .256, .408},
    {3.488, .652, -.589, .312, .507}, {3.933, .681, -.733, .341, .551}, {4.205, .697, -.836, .354, .615},
    {4.389, .703, -.884, .368, .660}, {4.592, .716, -.835, .386, .737}, {4.846, .737, -.629, .401, .802},
    {5.141, .745, -.343, .448, .840}, {5.543, .739, .026, .457, .844},  {5.855, .759, .162, .471, .835},
    {6.171, .781, .086, .481, .841},  {6.493, .819, -.159, .445, .899}, {7.022, .850, -.589, .383, .814},
    {7.496, .798, -.981, .334, .728}, {7.901, .683, -1.212, .281, .535}};
const Loft trail{
    {.329, .869, -9.516, .295, .319},   {.709, .872, -9.609, .275, .319},   {1.357, .896, -9.601, .237, .304},
    {1.847, .911, -9.556, .248, .343},  {2.190, .923, -9.419, .284, .448},  {2.409, .929, -9.343, .318, .547},
    {2.639, .927, -9.051, .298, .625},  {3.077, .939, -8.495, .352, .842},  {3.655, .937, -7.833, .450, 1.042},
    {4.211, .927, -7.377, .546, 1.160}, {4.774, .897, -7.162, .623, 1.279}, {5.252, .872, -7.125, .681, 1.407},
    {5.896, .852, -7.21, .737, 1.573},  {6.545, .797, -7.316, .716, 1.542}, {6.975, .742, -7.327, .657, 1.421},
    {7.434, .610, -7.247, .519, 1.106}, {7.803, .454, -7.042, .343, .740}};
const Loft leading{
    {.331, .769, -6.113, .302, .330},   {.631, .774, -6.382, .285, .408},   {1.157, .803, -6.739, .242, .374},
    {1.728, .806, -7.058, .238, .392},  {2.055, .822, -7.183, .277, .459},  {2.317, .842, -7.225, .315, .514},
    {2.541, .849, -7.143, .313, .494},  {2.903, .874, -6.903, .373, .558},  {3.403, .922, -6.614, .433, .647},
    {4.115, .949, -6.259, .488, .754},  {4.591, .938, -6.094, .565, .919},  {4.952, .933, -6.026, .629, 1.094},
    {5.396, .879, -6.123, .673, 1.266}, {5.970, .848, -6.510, .709, 1.449}, {6.590, .769, -6.852, .691, 1.418},
    {7.162, .657, -7.040, .638, 1.335}, {7.719, .449, -7.146, .389, .796}};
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
        // Flex the distal joint down. The extensor inserts just behind it.
        double distal =
            oval(dx, dy, r + .048 * ss(.007, .253, dy), w * (1. - .093 * ss(.051, .243, dy)), len, h);
        double proximal = oval(dx + .054 * cx, dy + .185, r - .103 + .215 * (dy + .185), w * .909, .188,
                               centre ? .159 : .121);
        double tip = join(distal, proximal, .077);
        double web = oval(dx + .085 * cx, dy + .216, r + .040, w * 1.011, .254, h * .726);
        tip = join(tip, web, .106);
        // Sheath fold terminates on the side of each digit.
        double arc = dy - .141 + .047 * sq(dx / w) + .023 * side * dx / w;
        tip += .021 * g(arc / .022) * ss(-.025, .109, r) * ss(1.09, .629, fabs(dx / w));
        tip += .014 * g((dy + .038 + .013 * dx / w) / .025) * ss(.056, .171, r) * ss(1.09, .46, fabs(dx / w));
        tip -= .015 * G((dy - .069) / .059, (dx - .012) / .082) * ss(.045, .128, r);
        tip -= .015 * G((dy + .129) / .109, (dx + .008) / .074) * ss(.127, .195, r);
        tip += .017 * G((dx - .061) / .022, (r - .011 - .43 * dy) / .041) * ss(.071, .20, dy);
        // Digital pads compress and spread on the floor.
        double pad = oval(dx, dy - .052, z - .077, w * .870, len * .608, .095);
        tip = join(tip, pad, .064);
        v = join(v, tip, .033 + .065 * ss(.558, .201, y));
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
        double medial = ss(.546, .338, x);
        v -= .031 * G((z - .852 + .28 * (y - .029)) / .094, (y - .049) / .084) * medial;
        v -= .021 * G((z - .794 - .363 * (y - .081)) / .039, (y - .075) / .059) * medial;
        v += .013 * G((z - .865 - .26 * (y - .081)) / .021, (y - .103) / .056) * medial;
        v -= .008 * G((z - .813) / .061, (y - .096) / .045) * medial;
        v += .007 * G((z - .758 - .26 * (y - .02)) / .027, (y - .066) / .096) * medial;
        v = join(v, oval(x - .612, y + .418, z - 1.163, .115, .097, .108), .055);
    }
    if (z > .34 && z < 2.88) {
        // Radial styloid and extensor tendon on the front of the carpus.
        double top = ss(-.08, .174, y);
        v -= .020 * G((x - .607 + .049 * (z - .893)) / .089, (z - .899) / .496) * top;
        v += .010 * G((x - .477) / .049, (z - .931) / .412) * top;
        v -= .016 * G((z - 1.214) / .204, (y + .107) / .143) * ss(.627, .794, x);
        v -= .010 * G((z - 1.130) / .183, (y + .248) / .132) * ss(.49, .333, x);
        v += .009 * G((z - 1.562) / .412, (y + .18) / .129) * ss(.611, .805, x);
    }
    if (z > 1.48) {
        double out = ss(.704, .976, x);
        v -= .025 * G((y + .401 - .041 * (z - 1.861)) / .106, (z - 2.25) / 1.06) * out;
        v += .014 * G((y + .268 + .037 * (z - 2.18)) / .097, (z - 2.537) / 1.17) * out;
        v -= .026 * G((y + .836 + .264 * (z - 3.58)) / .196, (z - 3.591) / .724) * out;
        v += .021 * G((y + .903 + .27 * (z - 4.138)) / .282, (z - 4.237) / .48) * out;
        v += .012 * G((y + .516 + .112 * (z - 3.731)) / .188, (z - 3.29) / 1.21) * out;
        v -= .053 * G((y - .073 - .402 * (z - 5.52)) / .423, (z - 5.496) / .593) * out;
        v -= .043 * G((y + 1.137) / .233, (z - 4.435) / .183) * out;
        v -= .037 * G((y + .954) / .179, (z - 4.361) / .128) * out;
        v += .018 * G((y + 1.183) / .289, (z - 4.716) / .146) * out;
        v -= .043 * G((y + 1.474) / .157, (z - 4.413) / .178);
        v -= .071 * G((y + .832 - .563 * (z - 5.06)) / .449, (z - 5.275) / .583) * out;
        v += .032 * G((y + .297 - .721 * (z - 5.247)) / .278, (z - 5.322) / .541) * out;
        v -= .048 * G((y + .608 + .802 * (z - 6.923)) / .347, (z - 6.870) / .721) * out;
        v -= .039 * G((y - .296 + .751 * (z - 6.315)) / .404, (z - 6.27) / .384) * out;
        v += .012 * G((y + .891 + .674 * (z - 6.604)) / .309, (z - 6.57) / .726) * out;
        v += .013 * G((y + .46 + .504 * (z - 6.335)) / .354, (z - 6.373) / .948) * out;
        v -= .019 * G((y + .031 + .586 * (z - 6.494)) / .413, (z - 6.498) / .846) * out;
    }
    return v;
}
double hind(double X, double y, double z, double side) {
    double x = X * side;
    bool near = side > 0;
    z -= .139 * g((z - 2.440) / 1.160) * ss(.54, 1.797, z);
    double v = (near ? trail : leading).dist(z, x, y, .245, .423);
    if (z < 1.03)
        v = join(v, paw(X - side * (near ? .869 : .769), y + (near ? 9.558 : 6.122), z, side, true), .118);
    if (z > .453 && z < 2.6) {
        double u = y + (near ? 9.589 : 5.989 + .682 * z);
        v -= .019 * G((x - (near ? .905 : .788)) / .073, (z - 1.131) / .628) * ss(.011, .252, u);
        v -= .011 * G((u + .138) / .098, (z - 1.661) / .595) * ss(.859, 1.047, x);
        v += .012 * G((u - .047) / .096, (z - 1.518) / .612) * ss(.854, 1.041, x);
    }
    if (z > 1.63) {
        double out = ss(.822, 1.364, x);
        double yy = y + (near ? 7.112 : 6.392);
        v -= .037 * G((yy - .298 + .312 * (z - 5.274)) / .68, (z - 5.501) / .957) * out;
        v += .022 * G((yy - .749 + .429 * (z - 5.26)) / .291, (z - 5.492) / .951) * out;
        v -= .043 * G((yy + .641 + .142 * (z - 5.810)) / .443, (z - 5.921) / .811) * out;
        double fib = near ? y + 9.538 - 1.01 * (z - 2.67) : y + 7.550 - .429 * (z - 2.67);
        v -= .051 * G(fib / .122, (z - 3.11) / .58) * ss(.869, 1.095, x);
        v += .034 * G((fib - .217) / .157, (z - 3.323) / .78) * ss(.846, 1.154, x);
        v -= .039 * G((y + (near ? 9.61 : 7.50)) / .225, (z - 2.38) / .211) * ss(.831, 1.104, x);
        v -= .082 * G((yy - .983 + .479 * (z - 4.318)) / .31, (z - 4.592) / .316) * out;
        v -= .057 * G((yy - (near ? 1.232 : 1.321) + .355 * (z - 4.551)) / .295, (z - 4.617) / .272) *
             ss(.764, 1.023, x);
        v += .032 * G((yy - .602 + .749 * (z - 4.017)) / .219, (z - 4.304) / .526) * out;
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
const Curve<2> sternum{{4.385, -.594, .551}, {4.725, -.021, .586}, {4.951, .431, .549},  {5.207, .755, .493},
                       {5.538, .985, .466},  {5.969, 1.114, .411}, {6.357, 1.182, .413}, {6.890, 1.284, .448},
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
        double compressed = x * (1. + .119 * ss(-6.38, -3.91, y));
        skin = trunk.dist(y, compressed, z, .184, .263);
        // Shallow planes at the vertebral groove and the caudal ribs.
        skin += .003 * G(x / .237, (z - 8.258) / .49) * ss(-8.7, -7.2, y) * ss(-.10, -1.12, y);
        skin -= .036 * G((y + 2.938 + .376 * (z - 6.13)) / 1.08, (z - 6.305) / .77) * ss(.843, 1.093, ax);
        skin += .044 * G((y + 4.126 - .461 * (z - 6.323)) / .457, (z - 6.098) / .847) * ss(.785, 1.015, ax);
        skin -= .039 * G((y + 3.771 - .417 * (z - 6.235)) / .458, (z - 6.076) / .692) * ss(.795, 1.069, ax);
        skin -= .022 * G((y + 1.753 - .725 * (z - 6.189)) / .468, (z - 6.460) / .728) * ss(.903, 1.143, ax);
        skin -= .037 * G((y + 3.146) / 1.655, x / .442) * ss(5.75, 4.8, z);
        skin += .030 * G((y + 4.893 - .285 * (z - 5.533)) / .518, (z - 5.712) / .624) * ss(.536, .878, ax);
        skin -= .046 * G((y + 3.966 - .455 * (z - 6.125)) / .541, (z - 5.573) / .486) * ss(.414, .816, ax);
        skin += .029 * G((y + 3.132 - .655 * (z - 5.826)) / .242, (z - 5.634) / .494) * ss(.642, .962, ax);
        skin -= .018 * G((y + 1.796 - .813 * (z - 7.02)) / .466, (z - 7.022) / .569) * ss(.823, 1.016, ax);
    }
    if (y > -2.594 && z > 4.233) {
        double throat = scruff.dist(z, x, y, .47, .205);
        double lateral = ss(.538, .936, ax);
        throat += .067 * G((y - .997 - .373 * (z - 8.25)) / .786, (z - 8.414) / .782) * lateral;
        throat -= .044 * G((y - .503 - .746 * (z - 8.16)) / .394, (z - 8.123) / .946) * lateral;
        throat -= .022 * G((y - 1.281 - .490 * (z - 8.23)) / .247, (z - 8.109) / 1.054) * lateral;
        throat -= .011 * G((y - .576 - .651 * (z - 7.713)) / .30, (z - 7.806) / 1.28) * lateral;
        throat += .012 * G((y - .976 - .42 * (z - 7.557)) / .232, (z - 7.492) / 1.065) * lateral;
        skin = join(skin, throat, .675);
        if (y > .29 && z > 7.871) {
            double head = face(x, y - neckY, z - eyesZ);
            skin = join(skin, head, .071 + (.572 + .116 * ss(2.425, 1.495, y)) * ss(10.55, 9.407, z));
        }
    }
    if (z < 8.55) {
        if (y < 2.5 && y > -2.75) {
            double right = fore(x, y, z, 1), left = fore(x, y, z, -1);
            skin = join(skin, join(right, left, .144 * ss(3.808, 5.542, z) + .011),
                        .289 + .393 * ss(4.223, 6.657, z));
        }
        if (y < -4.125) {
            double right = hind(x, y, z, 1), left = hind(x, y, z, -1);
            skin = join(skin, join(right, left, .073 + .130 * ss(3.939, 5.4, z)),
                        .124 + .495 * ss(4.111, 6.578, z));
        }
    }
    skin = nape(skin, x, y, z);
    if (z > 4.6 && z < 8.289 && ax < 1.023 && y > -.893) {
        auto [depth, bow] = sternum(z);
        double s = (y - depth + bow * sq(x)) / sqrt(1. + sq(1.107 * x) + sq(1.151 * ss(5.821, 4.861, z)));
        // Paired pectoral heads are very shallow at this scale.
        s -= .023 * G((ax - .281) / .199, (z - 5.612) / .484);
        s += .009 * g(x / .128) * ss(6.45, 5.393, z) * ss(4.88, 5.071, z);
        double weight = ss(4.610, 5.052, z) * ss(8.288, 7.811, z) * ss(1.014, .264, ax);
        weight *= ss(depth - 1.449, depth - .589, y);
        skin = mix(skin, s, weight);
        // The lower pectoral border sweeps out to the back of the arm.
        double pc = ss(-.38, .25, y) * ss(.98, .656, ax);
        skin += .038 * G((z - 4.850 - .662 * ax) / .411, (ax - .432) / .316) * pc;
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
        double d = 1.124 - sqrt(max(.031, sq(1.124) - sq(x)));
        double w = ss(-2.69, -1.715, y) * ss(.27, -.46, y) * ss(7.32, 7.965, z) * ss(1.25, .421, ax);
        skin = mix(skin, z - ridge + d, w);
    }
    // Fade muscle volumes below the rounded dorsal envelope.
    if (y < -4.3 && z > 7.21 && y > -9.03) {
        double seat = trunk.dist(y, x, z, .184, .263);
        double w = ss(7.21, 8.33, z) * ss(1.381, .660, ax) * ss(-9.03, -8.16, y) * ss(-4.31, -5.82, y);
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
