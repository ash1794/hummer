#include "head.hpp"
#include "body.hpp"
#include "lower.hpp"
// A single falloff across the nose leather, underlying maxilla and pads.
// The paired eyes remain fixed. A small shared displacement preserves
// the seat at the nostrils and keeps the lips from dragging into a snout.
constexpr double skullScale = 1.169;
void refine(Grid &mesh) {
    for (auto &p : mesh.p) {
        double x = fabs(p[0]), y = -p[1], z = p[2] - eyesZ;
        // A narrow thorax behind the shoulder.
        p[0] *= 1. - .046 * ss(-4.0, -1.574, y) * ss(1.839, .639, y) * ss(3.637, 5.697, p[2]) *
                         ss(8.612, 7.21, p[2]);
        p[1] += .221 * ss(-1.46, -6.85, y);
        if (y < .5 || z > 1.9 || z < -1.71)
            continue;
        p[0] *= 1. + .025 * ss(.076, -.560, z) * ss(-1.47, -.854, z) * ss(.326, .926, x) * ss(.994, 2.096, y);
        p[0] *= 1. + .020 * G((z + .154) / .187, (y - 2.602) / .276) * ss(.583, 1.067, x);
        p[0] *= 1. + .042 * g((z + .808) / .256) * ss(.43, .749, x) * ss(1.761, 2.486, y);
        // Widen the jaw behind the pads without moving either eye.
        double arch = ss(.87, 1.95, y) * ss(3.35, 2.86, y) * ss(-1.25, -.81, z);
        p[0] *= 1. + .039 * ss(.66, .98, x) * g((z + .31) / .50) * arch;
        double face = ss(2.34, 3.44, y) * ss(.99, .39, x);
        p[1] += .050 * ss(-.78, -1.07, z) * ss(-1.49, -1.06, z) * face;
        p[1] -= .028 * ss(-.011, -.57, z) * ss(-.906, -.744, z) * face;
        p[2] += .021 * ss(-.832, -1.156, z) * ss(-1.53, -1.19, z) * face;
        p[2] -= .006 * G(x / .58, (z + .586) / .211) * ss(2.71, 3.51, y);
        p[0] *= 1. + .095 * g((z + .574) / .258) * ss(2.96, 3.48, y) * ss(.58, .22, x);
        // Smooth slope from brow to bridge. The orbital rim stays in place.
        p[1] -=
            (.086 * g((z + .121) / .371) + .015 * g((z - .266) / .219)) * g(sq(x / .226)) * ss(2.49, 3.10, y);
        // Small independent turns under the nose, lip and mandibular arch.
        double lower = ss(2.46, 3.41, y) * ss(.700, .132, x);
        double chin = ss(-.79, -1.14, z) * ss(-1.46, -1.155, z);
        p[1] += .038 * lower * chin;
        p[2] += .061 * ss(2.013, 3.071, y) * ss(.916, .185, x) * chin;
        // Carry the lips into a short lower jaw, leaving a readable pad above.
        double tip = ss(3.16, 3.52, y) * ss(.469, .204, x);
        p[1] -= .045 * g((z + .989) / .112) * tip;
        p[1] += .037 * g((z + .738) / .119) * tip;
        p[2] -= .010 * G((z + .935) / .089, x / .213) * tip;
        double bridge = ss(3.292, 3.621, y) * ss(.289, .114, x);
        p[1] += .012 * g((z + .617) / .10) * bridge;
        p[2] -= .027 * g((z + .578) / .126) * bridge;
        if (y < 2.52 || x > 1.04 || z > .21 || z < -1.26)
            continue;
        double a = ss(2.56, 3.501, y) * ss(.996, .128, x);
        double w = a * ss(.120, -.547, z) * ss(-1.243, -.660, z);
        p[1] -= .047 * w + .008 * a * g((z + .987) / .233);
        p[1] += .004 * ss(3.092, 3.638, y) * ss(.732, .309, x) * ss(-.560, -.770, z) * ss(-1.38, -.99, z);

        p[1] += .005 * ss(3.18, 3.65, y) * ss(.475, .094, x) * g((z + .521) / .126);
        p[2] += .011 * ss(3.12, 3.59, y) * ss(.589, .192, x) * g((z + .514) / .187);
        p[2] -= .010 * g((z + .992) / .24) * ss(2.46, 3.44, y) * ss(.751, .252, x);
        p[2] -= .020 * w * ss(.716, .201, x) * ss(-.926, -.643, z);
    }
    for (auto &p : mesh.p) {
        // The orbital unit remains rigid. Carry the change into the throat
        // and occipital belly without a ring at the base of the skull.
        double z = p[2] - eyesZ, y = -p[1];
        double w = ss(-2.43, -.783, z + .379 * (y - 1.18)) * ss(-.304, 1.488, y + .428 * z);
        // Round the forehead into the bridge while keeping the orbital frame fixed.
        double x = fabs(p[0]);
        double toward = ss(2.40, 3.11, y);
        double forehead = ss(-.162, .323, z) * ss(.90, .427, z);
        p[1] -= .061 * forehead * ss(.68, .06, x) * toward;
        double nose = ss(2.69, 3.57, y) * ss(.612, .251, x) * ss(-.084, -.54, z) * ss(-1.11, -.719, z);
        p[1] += .033 * nose;
        double leather = ss(3.38, 3.738, y) * ss(.331, .156, x) * ss(-.284, -.529, z) * ss(-.842, -.676, z);
        p[1] -= .054 * leather;
        // Carry the lower jaw forward to meet the line through the
        // upper lip. Ease into both cheeks at the back of the pads.
        double jawTip = ss(2.55, 3.591, y) * ss(.635, .304, x) * ss(-.61, -.984, z) * ss(-1.48, -1.19, z);
        p[1] -= .079 * jawTip;
        p[0] *= 1. + .051 * jawTip;
        p[1] += .055 * ss(3.231, 3.65, y) * g((z + .72) / .145) * ss(.554, .205, x);
        p[1] -= .060 * G((x - .535) / .385, (z + .412) / .256) * ss(2.64, 3.16, y);
        p[0] *= 1. - .012 * G((x - .608) / .447, (z + .533) / .244) * ss(2.52, 3.197, y);
        p[1] -= .028 * G((x - .008) / .31, (z + .27) / .231) * toward;
        p[1] -= .018 * G(x / .207, (z + .051) / .211) * toward;
        // Let the bridge meet the top of the leather without a ledge.
        // Move the cartilage and its support in the same coordinate field.
        double dorsum = ss(2.86, 3.41, y) * ss(.299, .074, x);
        p[1] -= .024 * g((z + .321) / .185) * dorsum;
        double apex = ss(3.47, 3.827, y) * ss(.292, .139, x);
        p[1] += .042 * g((z + .559) / .132) * apex;
        // Lift the bridge end of the nasal leather with its seat, not the lower septum.
        double alae = ss(3.28, 3.627, y) * ss(.415, .213, x);
        z += .024 * g((z + .44) / .132) * alae;
        // Give the jaw a round ventral roll and preserve the lower lip break.
        double chin = ss(2.75, 3.405, y) * ss(.509, .119, x) * ss(-.83, -1.04, z) * ss(-1.38, -1.173, z);
        p[1] -= .075 * chin;
        // Gradually fill the lower lip to meet the muzzle pads, then
        // round the point of the chin into the horizontal mandibular body.
        double mentum = ss(2.716, 3.424, y) * ss(.567, .242, x);
        p[1] -= .031 * g((z + .927) / .126) * mentum;
        z -= .024 * g((z + 1.1) / .132) * mentum;
        z -= .043 * chin;
        // A little breadth in the mandibular hinge. The pinna rolls
        // independently above its base while the orbital anchors stay put.
        p[0] *= 1. + .026 * G((z + .44) / .378, (y - 2.36) / .467) * ss(.36, .894, x);
        double tip = ss(.615, 1.86, z) * ss(.529, .956, x) * ss(.15, 1.29, y);
        z -= .082 * tip;
        p[1] += .018 * tip;
        double pad = ss(3.20, 3.565, y) * g((z + .684) / .173);
        p[1] -= .032 * g((x - .272) / .191) * pad;
        // Let the whisker cushions catch the light ahead of the lower
        // cheek while preserving the rigid nasal seat and lip opening.
        double cushion = G((x - .377) / .179, (z + .66) / .125);
        double outer = ss(3.015, 3.444, y) * ss(.186, .32, x);
        p[1] -= .048 * cushion * outer;
        p[0] *= 1. + .052 * cushion * outer;
        p[0] *= 1. + .023 * ss(.583, .307, x) * ss(.034, .198, x) * pad;
        double brow = ss(.016, .19, z) * ss(.62, .361, z) * ss(2.54, 3.043, y);
        p[1] -= .022 * brow * g((x - .565) / .316);
        double factor = 1. + (skullScale - 1.) * w;
        p[0] *= factor;
        p[1] = (p[1] + neckY) * factor - neckY;
        p[2] = eyesZ + z * factor;
        // Continuous rise into the ramus when the chin comes forward.
        p[1] += .042 * g((p[2] - 7.889) / .209) * ss(-1.168, -1.619, p[1]) * ss(.926, .136, fabs(p[0]));
    }
    lowerBodyRefine(mesh);
    // Use one field on the complete face including the nose leather.
    // The bridge starts between the eyes. The pad and lower jaw turn
    // back separately, so the nose leads the muzzle in a true profile.
    for (auto &p : mesh.p) {
        const double x = fabs(p[0]), y = p[1], z = p[2];
        const double bridge = ss(-3.24, -3.81, y) * ss(.525, .244, x);
        const double ala = ss(9.476, 8.988, z) * ss(8.402, 8.725, z);
        const double reach = bridge * ala;
        p[1] -= .091 * reach;
        p[0] *= 1. - .061 * reach;
        p[2] -= .024 * reach;
        p[1] += .043 * ss(-3.12, -3.71, y) * ss(.78, .25, x)
                     * ss(8.74, 8.48, z) * ss(8.01, 8.253, z);
        // Retain the orbital margin. Give the upper brow a convex roll
        // and soften the plane between the lower cheek and whisker pad.
        p[1] -= .064 * ss(-2.371, -3.267, y) * ss(1.0, .18, x)
                     * ss(9.637, 9.954, z) * ss(10.55, 10.014, z);
        const double cheek = ss(.42, .902, x) * ss(1.66, 1.389, x) *
                             ss(8.244, 8.76, z) * ss(9.423, 9.119, z);
        p[0] *= 1. + .052 * cheek * ss(-1.73, -2.632, y);
        // Lift the lumbar line as a section. Increasing rib depth here
        // closes the inguinal fold when the back leg tucks in.
        double spine = ss(.27, 2.69, y) * ss(6.54, 3.32, y);
        p[2] += .123 * spine * ss(2.97, 4.27, z);
        p[0] *= 1. + .029 * spine * ss(4.16, 5.16, z) * ss(8.15, 6.63, z);
        // Fill the attachment of the neck at the scapula. Preserve the
        // crest and the measured base of the skull.
        double mantle = ss(-2.419, -.816, y) * ss(1.88, .615, y) *
                        ss(5.14, 6.75, z) * ss(9.25, 8.05, z);
        p[0] *= 1. + .051 * mantle;
        p[1] -= .092 * mantle * ss(-.497, -1.46, y);
    }
    // Widen the outer lip pads and change the supraorbital plane. Keep the
    // calibrated nose leather and the contact band around it stable.
    for (auto &p : mesh.p) {
        const double x = fabs(p[0]), y = p[1], z = p[2];
        double brow = ss(9.625,9.970,z)*ss(10.4,9.941,z)*ss(-2.63,-3.07,y)*ss(1.16,.72,x)*ss(.23,.52,x);
        p[1] -= .042*brow;
        const double stop = ss(-3.011,-3.537,y)*ss(.443,.064,x)*g((z-9.457)/.417);
        p[1] -= .109*stop*ss(8.967,9.441,z);
        const double jaw = ss(-2.401,-3.413,y)*ss(9.183,8.605,z)*ss(7.85,8.22,z);
        p[0] *= 1.+.064*jaw*ss(.269,.473,x)*ss(.936,.538,x);
        p[1] -= .036*jaw*ss(8.534,8.293,z)*ss(.764,.244,x);
        p[0] *= 1.-.052*ss(.828,1.224,x)*ss(9.6,9.048,z)*ss(7.998,8.629,z)*ss(-1.345,-2.35,y);
        double auricle = ss(10.233,11.32,z)*ss(.454,1.042,x);
        p[0] *= 1.+.061*auricle;
        p[2] += .053*auricle;
        // Move bulk from the fringe to the lower rib arc, preserve the
        // standing chest, shoulder joints and negative space at the stifle.
        double arch = ss(1.12,2.794,y)*ss(4.854,3.969,y)*ss(6.31,4.58,z)*ss(3.762,4.32,z);
        p[2] -= .062*arch;
        double breast = ss(-2.713,-1.34,y)*ss(1.257,-.604,y)*ss(5.565,6.71,z)*ss(9.663,8.19,z);
        p[1] -= .121*breast*ss(1.191,.72,x);
        p[0] *= 1.+.068*breast;
        // Take out the abrupt crest just above the shoulder.
        double crest=ss(-1.397,.163,y)*ss(2.6,1.,y)*ss(6.03,8.29,z);
        p[2]-=.099*crest;
        p[2]+=.063*ss(3.84,6.774,y)*ss(9.281,8.1,y)*ss(6.41,8.35,z);
    }
}
// Fair the surface before subdividing. Use the same continuous falloff
// on both sides and preserve the eyelid, pinna edge, mouth and pad plane.
double fairing(const Grid::Tri &v) {
    double x = fabs(v[0]), y = -v[1], z = v[2];
    double face = ss(.593, 1.83, y) * ss(7.982, 8.92, z);
    double scalp = ss(9.703, 9.985, z) * ss(11.012, 10.559, z);
    double brow = ss(9.614, 9.821, z) * ss(10.271, 10.069, z) * ss(2.56, 3.2, y);
    double tip = ss(.26, 1.087, x) * ss(.702, 1.532, y) * ss(10.594, 10.012, z) * ss(9.183, 9.791, z);
    double shell = ss(9.423, 10.155, z) * ss(.251, .813, x) * ss(1.059, 1.867, y) * ss(3.008, 2.709, y);
    // Smooth cheek and zygomatic arch. Do not wash over the lids.
    double jaw = ss(8.109, 8.495, z) * ss(9.391, 9.04, z) * ss(1.115, 2.088, y);
    double muzzle = ss(3.179, 3.681, y) * ss(.801, .326, x);
    double ear = ss(9.965, 10.561, z) * ss(.438, .938, x);
    double throat = ss(6.801, 7.436, z) * ss(9.771, 8.741, z) * ss(-1.487, -.562, y);
    double back = ss(4.33, 5.783, z) * ss(9.14, 7.960, z) * ss(-9.9, -8.619, y) * ss(1.88, .962, y);
    double legs = ss(.802, 2.236, z) * ss(6.747, 4.821, z) * ss(-10.523, -9.405, y) * ss(2.428, .729, y);
    double arms = ss(3.379, 4.755, z) * ss(7.730, 6.004, z) * ss(-2.747, -1.179, y) * ss(1.816, .627, y);
    double weight = .042 * legs + .173 * arms + .105 * back + .483 * throat;
    weight = mix(weight, .316 * scalp + .124 * brow + .198 * tip + .245 * jaw, face);
    weight = mix(weight, .026 + .041 * tip, shell);
    weight = mix(weight, .012, ear);
    weight *= 1. - .975 * ss(9.123, 9.294, z) * ss(9.832, 9.723, z) * ss(2.64, 2.989, y) * ss(.971, .754, x);
    weight = mix(weight, .025 * ss(.139, .294, x), muzzle);
    return min(1., weight);
}
void fair(Grid &m, double step) {
    using XYZ = Grid::Tri;
    // A consistently oriented closed quad mesh yields one outgoing edge
    // per adjacent face. This makes the filter linear in vertex count.
    struct Row {
        std::array<unsigned, 12> nei;
        unsigned count = 0;
    };
    vector<Row> graph(m.p.size());
    for (auto f : m.f)
        for (int j = 0; j < 4; j++) {
            Row &r = graph[f[j]];
            if (r.count >= r.nei.size())
                std::abort();
            r.nei[r.count++] = f[(j + 1) & 3];
        }
    struct Zone {
        unsigned k;
        float w;
    };
    vector<Zone> active;
    for (unsigned i = 0; i < m.p.size(); i++) {
        double w = fairing(m.p[i]);
        if (w > .0001)
            active.push_back({i, float(w)});
    }
    auto temp = m.p;
    int n = int(std::round(504 * sq(.56 / step)));
    for (int it = 0; it < n; it++) {
        for (auto z : active) {
            auto &r = graph[z.k];
            XYZ a = {0, 0, 0};
            const auto &p = m.p[z.k];
            for (unsigned k = 0; k < r.count; k++) {
                auto &q = m.p[r.nei[k]];
                for (int j = 0; j < 3; j++)
                    a[j] += q[j] - p[j];
            }
            float coeff = z.w / r.count;
            for (int j = 0; j < 3; j++)
                temp[z.k][j] = p[j] + a[j] * coeff;
        }
        m.p.swap(temp);
    }
}

int main(int argc, char **argv) {
    if (argc < 4)
        return 2;
    std::string scene = argv[1], out = argv[2];
    double step = atof(argv[3]);
    std::ofstream(out + "/headscale") << skullScale << "\n";
    if (!std::isfinite(step) || step < .5 || step > 1.5)
        return 2;
    if (scene == "bust") {
        Grid m(step, {{-1.75, 0}, {1.75, .011}}, {{.545, 0}, {3.93, .011}}, {{8.045, 0}, {11.37, .011}});
        m.sample([](double x, double y, double z) { return face(x, y - neckY, z - eyesZ); });
        m.extract();
        refine(m);
        fair(m, step);
        m.write(out + "/Hummer");
    } else if (scene == "whole") {
        Grid m(step, {{-2.33, 0}, {-1.55, .03}, {1.55, .0185}, {2.33, .03}},
               {{-16.8, 0}, {-10.71, .043}, {-1.1, .028}, {.70, .021}, {4.18, .012}},
               {{-.31, 0}, {.806, .0178}, {8.119, .034}, {11.61, .012}});
        m.sample(body);
        m.extract();
        refine(m);
        fair(m, step);
        m.write(out + "/Hummer");
    } else
        return 1;
    Grid n(max(.67, step), {{-.262, 0}, {.262, .003}}, {{3.318, 0}, {3.8, .003}}, {{8.61, 0}, {9.115, .003}});
    n.sample(nose);
    n.extract();
    refine(n);
    n.write(out + "/Nose");
}
