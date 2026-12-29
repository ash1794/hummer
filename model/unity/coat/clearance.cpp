// Reuse the fitted portrait's double precision triangle intersection kernel.
// A soft lock may end in an occluding fold. Do not let it appear through
// the other side. Only the ordered line segments rendered by Unity matter.
#include "../../portrait/strand_intervals.cpp"
#include <thread>

namespace {
struct Binding {
    int id[4];
    float weight[4];
    float moment[3][3];
};

struct Matrix {
    float m[4][4];
    Vec point(Vec p) const {
        auto row=[&](const float* r) { return p.x*r[0]+p.y*r[1]+p.z*r[2]+r[3]; };
        return {row(m[0]),row(m[1]),row(m[2])};
    }
};

Matrix blend(const Binding& root, const Matrix* pose) {
    Matrix out{};
    for (int i=0; i<4; ++i) {
        if (!root.weight[i]) continue;
        const auto& a=pose[root.id[i]];
        const auto& b=pose[root.id[0]];
        for (int j=0; j<3; ++j) {
            for (int k=0; k<4; ++k) out.m[j][k]+=root.weight[i]*a.m[j][k];
            if (i>0) for (int k=0; k<3; ++k)
                out.m[j][3]+=root.moment[i-1][k]*(a.m[j][k]-b.m[j][k]);
        }
    }
    return out;
}

// The motion study already checks skin against skin. Update the same
// acceleration structure here without computing all pairs of body faces.
void update(Solid& solid, const Vec* p) {
    solid.p=p;
    for (size_t i=0; i<solid.faces.size(); ++i) {
        const auto& f=solid.faces[i].id;
        auto& box=solid.boxes[i];
        box={p[f[0]],p[f[0]]};
        box.extend(p[f[1]]);
        box.extend(p[f[2]]);
    }
    for (auto it=solid.nodes.rbegin(); it!=solid.nodes.rend(); ++it) {
        auto& h=*it;
        if (h.left>=0) {
            h.box=solid.nodes[h.left].box;
            h.box.extend(solid.nodes[h.right].box.lo);
            h.box.extend(solid.nodes[h.right].box.hi);
        } else {
            h.box=solid.boxes[solid.order[h.first]];
            for (int k=h.first+1; k<h.last; ++k) {
                h.box.extend(solid.boxes[solid.order[k]].lo);
                h.box.extend(solid.boxes[solid.order[k]].hi);
            }
        }
    }
}

bool emerges(Solid& skin, const Matrix& m, const Vec* knots, int bodyFaces) {
    skin.hits.clear();
    skin.ambiguous=0;
    Vec a=m.point(knots[0]);
    a.z=std::max(.0014931,a.z);
    for (int i=1; i<4; ++i) {
        Vec b=m.point(knots[i]);
        b.z=std::max(.0014931,b.z);
        skin.segment(a,b,i-1);
        a=b;
    }
    double entry=4., exit=-1.;
    for (auto hit : skin.hits) {
        // The eye or nose is always a hard stop.
        if (hit.face>=bodyFaces) return true;
        if (hit.exits) exit=std::max(exit,hit.t);
        else entry=std::min(entry,hit.t);
    }
    return skin.ambiguous || entry<=exit;
}
}

extern "C" void sweep(const Vec* v, const Binding* vertices, int nv, const Face* f, int nf, int bodyFaces,
                      const Vec* knots, const Binding* locks, int count, const Matrix* poses, int frames,
                      unsigned char* blocked) {
    const int workers=std::min(4,frames);
    std::vector<std::thread> jobs;
    std::vector<std::vector<unsigned char>> hits(workers,std::vector<unsigned char>(count));
    for (int worker=0; worker<workers; ++worker) jobs.emplace_back([&,worker] {
        Solid skin(v,f,nf);
        std::vector<Vec> posed(nv);
        auto& bad=hits[worker];
        for (int frame=worker; frame<frames; frame+=workers) {
            auto pose=poses+87*frame;
            for (int i=0; i<nv; ++i) posed[i]=blend(vertices[i],pose).point(v[i]);
            update(skin,posed.data());
            for (int i=0; i<count; ++i) {
                if (!bad[i]) bad[i]=emerges(skin,blend(locks[i],pose),knots+4*i,bodyFaces);
            }
        }
    });
    for (auto& job : jobs) job.join();
    for (auto& flags : hits)
        for (int i=0; i<count; ++i) blocked[i]|=flags[i];
}
