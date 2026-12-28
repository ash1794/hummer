#pragma once
#include "stone.hpp"
// The muzzle end, crown, lip, and concha all reference the same orbital plane.
// These are authored sections, not fitted ellipsoids assembled as objects.
constexpr double neckY = 2.115, eyesZ = 9.499;
constexpr double globeX = .402, globeY = .687, globeZ = .004, globeR = .391;
const Loft vault{
    {-1.166, 0, .968, .209, .225},   {-1.105, 0, .825, .368, .442},   {-1.010, 0, .580, .505, .732},
    {-.894, 0, .274, .736, 1.050},   {-.760, 0, .105, .946, 1.188},   {-.61, 0, -.002, 1.075, 1.169},
    {-.436, 0, -.041, 1.184, 1.115}, {-.237, 0, -.047, 1.246, 1.083}, {-.115, 0, -.044, 1.256, 1.075},
    {.075, 0, -.045, 1.245, 1.067},  {.206, 0, -.047, 1.216, 1.060},  {.323, 0, -.059, 1.191, 1.038},
    {.485, 0, -.095, 1.129, 1.000},  {.679, 0, -.145, .996, .880},    {.839, 0, -.16, .753, .723},
    {.958, 0, -.166, .536, .515},    {1.036, 0, -.169, .284, .276},   {1.054, 0, -.170, .192, .185}};
// Front of the pinned ear looks forward and out. Concave from its base
// through to the folded, gently forward-leaning apex.
const Loft pinna{
    {-.074, .850, -.224, .270, .288}, {.168, .833, -.178, .408, .388}, {.333, .846, -.155, .493, .433},
    {.526, .858, -.124, .555, .453},  {.673, .892, -.089, .582, .410}, {.814, .949, -.074, .548, .367},
    {.978, 1.036, -.036, .484, .292}, {1.18, 1.108, .012, .424, .235}, {1.368, 1.189, .056, .349, .169},
    {1.53, 1.318, .097, .232, .112},  {1.643, 1.409, .144, .090, .057}};
double auricle(double x, double y, double z, double side) {
    if (x < .068 || y < -.99 || y > 1.05 || z < -.36)
        return 2.;
    z += .101 * ss(.26, 1.57, z) - .012 * side;
    auto [a, b, w, d] = pinna(z);
    // Blend toward an elliptical apex with a continuous first derivative.
    double tip = ss(.991, 1.495, z);
    a = mix(a, 1.343 + .316 * (z - 1.653), tip) - side * .036 * ss(.49, 1.68, z);
    b = mix(b, .106 + .186 * (z - 1.653), tip);
    double lipend = 1.653 - z;
    w = mix(w, sqrt(max(.00002, lipend * (.235 + .437 * lipend))), tip);
    d = mix(d, sqrt(max(.00001, lipend * (.106 + .125 * lipend))), tip);
    b += side * .106 * ss(.20, 1.6, z);
    double r = .424 + side * .068 + .086 * ss(.4, 1.4, z), c = sqrt(1. - r * r);
    double u = (x - a) * c - (y - b) * r, v = (x - a) * r + (y - b) * c;
    if (z > 1.640) {
        // Move the tangent, rather than capping the last ring with a bead.
        double h = 1.653 - z;
        double d2 = sq(u) / .235 + sq(v) / .106;
        double rim = (d2 - h) / sqrt(1 + sq(2 * u / .235) + sq(2 * v / .106));
        if (z >= 1.651)
            return rim;
        double t = ss(1.640, 1.651, z);
        return mix(oval(u, v, w, d), rim, t);
    }
    double fold = .013 * g((z - .516) / .157) * ss(.255, .45, u);
    v -= fold + .020 * g((z - .42) / .14) * ss(.208, .412, u);
    double q = u / w;
    double roll = .016 * g((q + .75) / .108) * g((z - 1.04) / .58) * ss(1.53, 1.36, z);
    double out = z < -.074 ? oval(u, v, z + .074, w, d, .207) : oval(u, v, w, d);
    double uz = ss(.039, .928, z), taper = ss(.67, 1.64, z);
    double wh = mix(.693, .956, uz) - .062 * taper * taper;
    double bowl = oval(u + w * (.075 - .077 * uz), v - d * (.826 - .055 * uz), w * wh,
                       d * (.896 + .583 * uz - .021 * taper * taper));
    bowl = cut(bowl, .280 - .111 * q - z, .091);
    bowl = cut(bowl, z - 1.667, .112);
    double ear = cut(out, -bowl, .013 + .032 * (1. - taper));
    // Tragus, antihelix, marginal fold. Keep cartilage supple and thin.
    if (z > .21 && z < 1.56) {
        double rim = ss(.37, .60, z) * ss(1.55, 1.2, z) * ss(-.85, -.37, v / d);
        ear -= .021 * rim * g((q + .796) / .13) * ss(-.5, .34, v / d) + roll;
        double lip = ss(-.106, .14, v) * g((z - .52) / .107);
        ear -= .016 * lip * g((q - .74) / .16);
        ear += .007 * lip * g((q - .83) / .075);
        ear -= .007 * G((u - .303) / .137, (z - .499) / .178) * g((v + .013) / .17);
        ear += .005 * G((u - .231) / .056, (z - .497 - .32 * (u - .207)) / .091) * g((v + .099) / .141);
        ear = join(ear, stroke({u, v, z}, {.335, .129, .386}, {.358, .049, .522}, .057, .046), .114);
        ear = join(ear, stroke({u, v, z}, {.358, .049, .522}, {.285, -.078, .652}, .046, .013), .126);

        ear -= .025 * G((q + .477 + .248 * ss(.648, 1.053, z)) / .139, (z - .892) / .277) * ss(-.285, -.115, v);
        // Curled cartilage at the lateral pocket and inner supporting ridge.
        double rimIn = ss(-.878, -.248, v / d) * ss(.655, .178, v / d);
        ear -= .034 * G((q - .638 + .207 * ss(.43, .811, z)) / .113, (z - .630) / .225) * rimIn;
        ear += .010 * G((q - .782 + .084 * ss(.429, .637, z)) / .084, (z - .646) / .172) * ss(-.21, -.035, v);
        ear -= .034 * G((q - .129 - .309 * ss(.526, .88, z)) / .133, (z - .695) / .156) * ss(-.32, -.167, v);
        ear -= .028 * G((q + .025 + .278 * ss(.562, .833, z)) / .163, (z - .712) / .152) * ss(-.32, -.167, v);
        ear -= .058 * G((q - .272 - .34 * (z - .545)) / .123, (z - .446) / .098) * ss(-.257, -.089, v);
        ear += .034 * G((q - .099) / .223, (z - .569 + .123 * q) / .1) * ss(-.219, -.114, v);
        ear -= .019 * G((q + .42 + .319 * ss(.489, .675, z)) / .123, (z - .57) / .201) * ss(-.227, -.05, v);
        ear -= .034 * G((q + .233 + .457 * ss(.56, 1.065, z)) / .129, (z - .731) / .192) * rimIn;
        ear += .017 * G((q - .76) / .098, (z - .766) / .245) * ss(-.135, .038, v);
        ear -= .024 * G((q - .452 + .232 * ss(.598, .905, z)) / .154, (z - .662) / .133) * ss(-.13, .048, v);
    }
    return mix(ear, out, ss(1.538, 1.637, z));
}
// Width and reach of the nose bridge, height of the whisker pad, and
// breadth of the masseter are independent of the braincase sections.
const Curve<3> planes{{-1.20, 0., 0., 0.},       {-1.062, 0., .012, .006},  {-.988, -.005, .007, .009},
                      {-.925, .004, .017, .020}, {-.845, .009, .076, .028}, {-.762, .019, .148, .046},
                      {-.667, .062, .212, .051}, {-.566, .135, .205, .072}, {-.462, .226, .149, .089},
                      {-.333, .221, .113, .097}, {-.245, .190, .053, .076}, {-.11, .138, .013, .022},
                      {.012, .073, 0., 0.},      {.148, .085, 0., 0.},      {.26, .063, 0., 0.},
                      {.414, .016, 0., 0.},      {.704, 0., 0., 0.}};
double face(double X, double y, double z) {
    double x = fabs(X), side = X > 0 ? 1 : -1;
    double shift = 0.;
    if (y > -.124 && z < .730 && z > -1.204) {
        auto [bridge, pad, cheek] = planes(z);
        double area = ss(-.12, .41, y);
        double stop = .301 + .091 * ss(.11, .29, z);
        shift = bridge * g(x / stop) + pad * g(sq(x / .489)) + cheek * g((x - .663) / .304);
        shift -= .029 * G((z - .01) / .214, (x - .534) / .297);
        shift += .047 * G((z - .246 - .081 * (x - .495)) / .191, (x - .494) / .284);
        shift += .031 * G((z + .010 - .200 * (x - .79)) / .298, (x - .86) / .186);
        shift += .014 * G((z + .311 - .284 * (x - .61)) / .219, (x - .673) / .270);
        // Philtrum and lip step converge under the septum, taper away
        // under the pads. Curves keep a slight lift at the centre.
        if (z < -.19 && x < 1.23) {
            double lip = -.831 - .043 * ss(.0, .193, x) + .026 * ss(.197, .49, x);
            shift -= .052 * g((z - lip) / .015) * ss(.265, .045, x);
            shift += .015 * g((z - lip - .038) / .035) * ss(.56, .239, x);
            shift += .004 * g((z - lip + .032) / .028) * ss(.362, .186, x);
            shift += .013 * G(x / .178, (z + .816) / .076);
            shift -= .032 * g((z + .838) / .091) * g(x / .017);
            shift -= .004 * g((z - lip + .051) / .034) * g(x / .299);
            shift += .052 * G((z + .661) / .172, (x - .244) / .201);
            shift += .066 * G((z + .635) / .171, (x - .432) / .148);
            shift += .026 * G((z + .689 - .07 * (x - .4)) / .181, (x - .395) / .201);
            shift -= .047 * G((z + .581 - .243 * (x - .503)) / .151, (x - .593) / .155);
            shift -= .029 * G((z + .756 - .719 * (x - .59)) / .155, (x - .638) / .083);
            shift -= .027 * G((z + .875 - .196 * (x - .38)) / .105, (x - .439) / .097);
            shift -= .031 * G((z + .778 - .59 * (x - .451)) / .086, (x - .537) / .141);
            shift -= .023 * G((z + .499 - .31 * (x - .426)) / .130, (x - .575) / .198);
            shift += .046 * G((z + 1.030) / .129, x / .314);
        }
        shift += .012 * G((x - .254 - .3 * (-z - .13)) / .059, (z + .254) / .147);
        shift += .024 * G((x - .701) / .212, (z + .188 - .307 * (x - .71)) / .091);
        shift += .017 * G((x - .813) / .215, (z + .425 - .204 * (x - .78)) / .188);
        shift += .009 * G((x - .455) / .456, (z - .281 - .041 * (x - .56)) / .181);
        shift += .021 * G((x - .268) / .129, (z - .166) / .141);
        shift += .015 * G((x - .672) / .297, (z + .376) / .188);
        shift += .055 * G((x - .239) / .232, (z + .938) / .135);
        shift += .030 * G(x / .246, (z + .950) / .124);
        shift += .022 * G(x / .097, (z + .769) / .068);
        shift += .013 * G((x - .591) / .287, (z - .243 - .13 * (x - .51)) / .174);
        shift += .019 * G(x / .225, (z - .143) / .189);
        shift += .028 * G((x - .652) / .312, (z + .215 - .292 * (x - .69)) / .112);
        shift += .022 * G((x - .929) / .214, (z + .118 - .393 * (x - .96)) / .099);
        shift += .015 * G((x - .391) / .274, (z + .853) / .143);
        shift -= .013 * G((x - .486) / .171, (z + .558 - .463 * (x - .485)) / .085);
        shift -= .011 * G((x - .216) / .073, (z + .553) / .095);
        shift += .034 * G((x - .631) / .293, (z + .519 - .110 * (x - .45)) / .237);
        shift += .029 * G((x - .388) / .313, (z + .557 - .34 * (x - .43)) / .124);
        shift -= .027 * G((x - .535) / .103, (z + .675 - .335 * (x - .483)) / .179);
        shift += .068 * G((x - .859) / .274, (z + .316 - .363 * (x - .844)) / .230);
        shift += .032 * G((x - .213) / .210, (z - .034 - .29 * (x - .15)) / .234);
        shift += .040 * G(x / .150, (z + .477) / .141);
        shift += .014 * G(x / .265, (z - .082) / .265);
        shift += .001 * G(x / .23, (z - .198) / .172);
        shift += .023 * G(x / .425, (z - .403) / .262);
        shift += .058 * G((x - .764) / .317, (z - .025) / .182);
        shift += .008 * G((x - .208) / .215, (z + .949) / .121);
        shift -= .019 * G(x / .20, (z + .883) / .049);
        // Recess the nose seat. Both walls meet the leather under the wings.
        shift -= .054 * G(x / .125, (z + .558) / .079);
        shift *= area;
    }
    double s = vault.dist(z, x, y - shift, .041, .014);
    if (y > .52 && z < .355 && z > -.665) {
        // Connect the nasal bridge to the brow with a single soft stop.
        double u = .214 + .156 * ss(-.61, .08, z);
        double bridge = 1.135 - .570 * z + .231 * z * z;
        double supra = 1.140 - .177 * z - .565 * z * z;
        bridge = mix(bridge, supra, ss(-.049, .118, z));
        double t = ss(.52, .93, y) * ss(-.654, -.467, z) * ss(.351, .086, z) * g(sq(x / u));
        s = mix(s, .86 * (y - bridge + .694 * x * x), t);
        s -= .023 * G(x / .145, (z + .442) / .070) * ss(1.234, 1.412, y);
    }
    if (z < -.214 && z > -1.116 && x < .854 && y > .575) {
        // Two whisker pads, narrowing behind the canine teeth.
        double dx = x - .258 + .318 * (y - 1.297);
        double t = z + .641 + .206 * (y - 1.29) - .111 * (x - .266);
        double cushion = oval(dx, y - 1.273, t, .332, .312, .209);
        double lateral = oval(x - .417, y - 1.108, z + .553 + .167 * (y - 1.108), .221, .249, .223);
        double volume = join(cushion, lateral, .196);
        double inside = ss(-.431, -.681, z) * ss(.374, .148, x);
        s = join(s, volume, .206 - .182 * inside);
        s += .019 * G(x / .032, (z + .794) / .079) * ss(1.382, 1.51, y);
        // The philtrum connects to the oral fissure, not to a horizontal shelf.
        double arc = z + .819 + .067 * ss(.012, .210, x) - .086 * ss(.193, .513, x);
        s += .022 * g(arc / .020) * ss(.386, .179, x) * ss(1.204, 1.467, y);
        s -= .024 * G((x - .266) / .178, (z + .989) / .152) * ss(1.092, 1.401, y);
        s += .019 * G((x - .549 - .461 * (z + .791)) / .068, (z + .682) / .119) * ss(.902, 1.081, y);
        // Soft follicle recesses follow the forward turn of the face.
        for (int row = 0; row < 3; row++)
            for (int k = 0; k < 5; k++) {
                double xp = .201 + .071 * k + .018 * row;
                double zp = -.661 + .028 * k - .062 * row + .002 * k * k;
                double d = G((x - xp) / .014, (z - zp) / .014);
                s += (.0095 * d - .0041 * G((x - xp) / .028, (z - zp) / .027)) * ss(1.085, 1.303, y);
            }
    }
    if (x < .311 && y > 1.12 && z > -.896 && z < -.327) {
        // The nostrils must remain open to view. Recess the fur bed under
        // each turned alar lip and taper to the midline under the septum.
        s += .044 * G((x - .124) / .078, (z + .588 - .135 * (x - .131)) / .040) * ss(1.219, 1.445, y);
        s += .013 * G((x - .096) / .060, (z + .649) / .043) * ss(1.212, 1.398, y);
        s += .020 * G(x / .056, (z + .695) / .064) * ss(1.182, 1.414, y);
        s += .008 * G((x - .184) / .043, (z + .567) / .050) * ss(1.204, 1.401, y);
    }
    // One uninterrupted plane over the inner brow and nasal stop.
    if (z > -.130 && z < .690 && x < .701 && y > .39) {
        double arch = 1.140 - .177 * z - .565 * z * z;
        double w = ss(-.084, .032, z) * ss(.669, .427, z) * ss(.404, .833, y);
        double dx = .346 + .325 * ss(.064, .380, z);
        s = mix(s, .907 * (y - arch + (.314 + .196 * z) * x * x), w * ss(dx, .098, x));
    }
    if (z > .707) {
        double cap = oval(x, y + .135, z - .177, 1.278, 1.155, .860);
        s = mix(s, cap, ss(.707, .908, z));
    }
    if (z > -.543 && z < .661 && y > .27 && x < 1.101) {
        double dx = x - .497, dz = z - .003 * side;
        double u = dx / .231;
        // The upper eye margin stays quiet while the lower lid cups the globe.
        double mid = .036 * u - .012 - .038 * u * u + .017 * u * u * u + .003 * side - .002 * u * side;
        double above = ss(-.038, .058, dz - mid);
        double v = (dz - mid) / (.143 - .011 * above + .002 * side + .003 * u);
        double r =
            (sqrt(u * u + v * v * (.999 + (.457 - .382 * above) * u * u + .180 * u * u * u * u + .101 * u)) -
             1.) *
            .171;
        double R = .399;
        double d2 = sq(x - globeX) + sq(z - globeZ);
        double root = sqrt(max(.034, R * R - d2));
        double rise = root + min(0., R * R - d2 - .034) / (2. * root);
        double up = ss(-.05, .046, dz - .168 * dx);
        double skin = globeY + rise;
        double edge = .020 + .012 * up + .020 * g((r - .011) / .017);
        double reach = ss(.160, .017, r) * ss(.385, .656, y) * (1. - ss(.956, 1.483, fabs(u)));
        double w = (y - skin - edge) * .89;
        w -= .007 * up * G((r - .035) / .013, (u - .066) / .805);
        s = mix(s, w, reach);
        double globe = sqrt(d2 + sq(y - globeY)) - globeR;
        s = join(s, globe - .005, .019);
        s += .022 * g((r - .058) / .025) * ss(.645, .802, y) * (.53 + .66 * up);
        s -= .009 * g((r - .107) / .052) * ss(.642, .780, y) * (.31 + .76 * up);
        s -= .008 * g((r - .088) / .030) * ss(.890, 1.045, y) * (1. - up);
        s += .015 * G((x - .272) / .041, (z + .103) / .043) * ss(.821, .938, y);
        s += .010 * g((z - .069 + .205 * (x - .753)) / .026) * G((x - .791) / .141, (y - .761) / .168);
        s += .007 * g((z + .241 - .39 * (x - .476)) / .044) * G((x - .55) / .183, (y - .92) / .241);
        s -= .010 * G((x - .561) / .294, (z - .235 - .124 * (x - .481)) / .152) * ss(.628, .854, y);
        s += .005 * G((x - .286) / .089, (z + .136 - .51 * (x - .261)) / .052) * ss(.751, .929, y);
        double aperture = cut(r - .141 * ss(.006, .281, skin - y), .627 - y, .031);
        s = cut(s, -aperture, .015);
    }
    s -= .017 * G((z + .279 - .195 * (y - .36)) / .198, (y - .433) / .473) * ss(.659, 1.151, x);
    s += .014 * G((z + .511 - .158 * (y - .41)) / .218, (y - .613) / .334) * ss(.643, .935, x);
    s = join(s, auricle(x, y, z, side), .173);
    if (z > .173 && z < 1.189 && y < .782 && y > -.824 && x > .513) {
        double q = z + .10 * ss(.26, 1.57, z) - .012 * side;
        auto [a, b, w, d] = pinna(q);
        b += side * .106 * ss(.20, 1.6, q);
        double r = .424 + side * .068 + .086 * ss(.4, 1.4, q), c = sqrt(1. - r * r);
        double u = (x - a) * c - (y - b) * r, v = (x - a) * r + (y - b) * c;
        double fade = ss(.176, .364, z) * ss(1.183, .912, z) * ss(.522, .881, x);
        // The entrance of the concha is bordered by two short cartilage
        // folds. Their far ends disappear beneath the outer helix.
        double inside = ss(-.358, -.120, v) * ss(.498, .247, v) * fade;
        s += .054 * G((u - .124 - .18 * (q - .462)) / .123, (q - .506) / .125) * inside;
        s -= .045 * G((u - .176 - .38 * (q - .413)) / .086, (q - .404) / .060) * inside;
        s -= .038 * G((u - .329 + .426 * (q - .522)) / .074, (q - .492) / .202) * inside;
        s += .024 * G((u - .381 + .408 * (q - .497)) / .042, (q - .509) / .123) * inside;
        s -= .040 * G((u - .025 - .592 * (q - .533)) / .066, (q - .603) / .163) * inside;
        s -= .036 * G((u + .052 + .412 * (q - .578)) / .079, (q - .611) / .136) * inside;
        // Marginal fold and the small cutaneous pocket behind it.
        double lip = q - .539 - .504 * (u - .448);
        s -= .023 * G((u - .459) / .103, (lip + .083) / .077) * ss(-.199, .067, v) * fade;
        s += .018 * G((u - .498) / .093, (lip + .007) / .047) * ss(-.143, .012, v) * fade;
    }
    return s;
}
// Nose leather. This is its own sculpt with true recessed alar openings,
// a descending septum and a low ridge separating the two nostrils.
const Loft noseProfile{{-.783, 0, 1.442, .029, .088}, {-.745, 0, 1.470, .051, .084},
                       {-.700, 0, 1.483, .068, .081}, {-.66, 0, 1.490, .089, .093},
                       {-.629, 0, 1.491, .145, .107}, {-.604, 0, 1.495, .178, .118},
                       {-.578, 0, 1.491, .191, .122}, {-.544, 0, 1.485, .175, .111},
                       {-.523, 0, 1.473, .141, .093}, {-.505, 0, 1.453, .082, .064}};
double nose(double X, double Y, double Z) {
    double x = fabs(X), y = Y - neckY, z = Z - eyesZ;
    double n = noseProfile.dist(
        z - .038 + .014 * sq(x / .19), x,
        y + .046 * sq(x / .19) + .046 * ss(-.568, -.464, z) + .055 * ss(-.623, -.763, z), .027, .015);
    double wing = oval(x - .146, y - 1.462 + .40 * (x - .147), z + .578 - .20 * (x - .139), .060, .091, .053);
    n = join(n, wing, .029);
    // Sweep from deep in the recess to the outer turnover, under the apex.
    double arch = -.588 + .232 * (x - .106) - 1.94 * sq(x - .130);
    double bore =
        oval(x - .116, y - 1.561 + (x - .116) * .375, z - arch + .125 * (1.571 - y), .052, .056, .021);
    double slit = oval(x - .164, y - 1.544 + (x - .169) * .742, z + .576 - .253 * (x - .160), .059, .061, .010);
    n = cut(n, -join(bore, slit, .011), .004);
    n -= .007 * G((x - .072) / .049, (z + .580) / .031) * ss(1.4, 1.569, y);
    n += .005 * g(x / .010) * ss(-.558, -.679, z) * ss(1.471, 1.523, y);
    return n;
}
