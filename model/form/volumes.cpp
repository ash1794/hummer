#include "head.hpp"
#include "body.hpp"
// A single falloff across the nose leather, underlying maxilla and pads.
// The paired eyes remain fixed. A small shared displacement preserves
// the seat at the nostrils and keeps the lips from dragging into a snout.
constexpr double skullScale = 1.075;
void refine(Grid &mesh) {
    for (auto &p : mesh.p) {
        double x = fabs(p[0]), y = -p[1], z = p[2] - eyesZ;
        // A narrow thorax behind the shoulder.
        p[0] *= 1. - .046 * ss(-4.0, -1.574, y) * ss(1.839, .639, y) * ss(3.637, 5.697, p[2]) *
                         ss(8.612, 7.21, p[2]);
        p[1] += .221 * ss(-1.46, -6.85, y);
        if (y < .5 || z > 1.9 || z < -1.71)
            continue;
        p[0] *= 1. - .060 * ss(.076, -.690, z) * ss(-1.47, -.854, z) * ss(.326, .926, x) * ss(.994, 2.096, y);
        p[0] *= 1. + .020 * G((z + .154) / .187, (y - 2.602) / .276) * ss(.583, 1.067, x);
        p[0] *= 1. - .018 * g((z + .817) / .220) * ss(.43, .749, x) * ss(1.761, 2.486, y);
        if (y < 2.52 || x > 1.04 || z > .21 || z < -1.26)
            continue;
        double a = ss(2.56, 3.501, y) * ss(.996, .128, x);
        double w = a * ss(.120, -.547, z) * ss(-1.243, -.660, z);
        p[1] -= .055 * w + .008 * a * g((z + .987) / .233);
        p[1] += .043 * ss(3.092, 3.638, y) * ss(.732, .309, x) * ss(-.560, -.770, z) * ss(-1.38, -.99, z);
        p[1] -= .019 * ss(3.18, 3.65, y) * ss(.475, .094, x) * g((z + .521) / .126);
        p[2] += .017 * ss(3.12, 3.59, y) * ss(.589, .192, x) * g((z + .514) / .187);
        p[2] -= .021 * g((z + .992) / .24) * ss(2.46, 3.44, y) * ss(.751, .252, x);
        p[2] -= .020 * w * ss(.716, .201, x) * ss(-.926, -.643, z);
    }
    for (auto &p : mesh.p) {
        // The orbital unit remains rigid. Carry the change into the throat
        // and occipital belly without a ring at the base of the skull.
        double z = p[2] - eyesZ, y = -p[1];
        double w = ss(-2.01, -.71, z + .336 * (y - 1.18)) * ss(.03, 1.56, y + .633 * z);
        double factor = 1. + (skullScale - 1.) * w;
        p[0] *= factor;
        p[1] = (p[1] + neckY) * factor - neckY;
        p[2] = eyesZ + z * factor;
        // Continuous rise into the ramus when the chin comes forward.
        p[1] += .042 * g((p[2] - 7.889) / .209) * ss(-1.168, -1.619, p[1]) * ss(.926, .136, fabs(p[0]));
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
        m.write(out + "/Hummer");
    } else if (scene == "whole") {
        Grid m(step, {{-2.33, 0}, {-1.55, .03}, {1.55, .0185}, {2.33, .03}},
               {{-16.8, 0}, {-10.71, .043}, {-1.1, .028}, {.70, .021}, {4.18, .012}},
               {{-.31, 0}, {.806, .0178}, {8.119, .034}, {11.61, .012}});
        m.sample(body);
        m.extract();
        refine(m);
        m.write(out + "/Hummer");
    } else
        return 1;
    Grid n(max(.67, step), {{-.262, 0}, {.262, .003}}, {{3.318, 0}, {3.8, .003}}, {{8.61, 0}, {9.115, .003}});
    n.sample(nose);
    n.extract();
    refine(n);
    n.write(out + "/Nose");
}
