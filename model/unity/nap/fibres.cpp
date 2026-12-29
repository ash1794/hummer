// Offline short-coat bake in the fitted tangent frame. All colour is linear.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

namespace {
struct Comb {
    float x, y, reach, coverage, inside, rim, shoulder, brow, down, cap, portrait, furnishing, lock, island;
};
struct RGB {
    float r, g, b;
    RGB operator+(RGB p) const {return {r+p.r,g+p.g,b+p.b};}
    RGB operator*(float a) const {return {r*a,g*a,b*a};}
    RGB root() const {return {std::sqrt(r),std::sqrt(g),std::sqrt(b)};}
    RGB square() const {return {r*r,g*g,b*b};}
};
RGB mix(RGB a, RGB b, float t) {return a*(1-t)+b*t;}
float sat(float a) {return std::clamp(a,0.f,1.f);}

struct Random {
    uint32_t s = 0x948e3872u;
    float uniform() {
        s ^= s<<13; s ^= s>>17; s ^= s<<5;
        return float(s>>8)/16777216;
    }
    float normal() {return 2*(uniform()+uniform()+uniform()-1.5f);}
};
} // namespace

extern "C" void bake(int size, const Comb* field, RGB* colour) {
    const int count = size*size;
    const float scale = size/2048.f;
    std::vector<RGB> roots(count), filtered(count);
    for (int i=0;i<count;++i) {
        const Comb& f=field[i];
        if (!f.island) continue;
        RGB p=mix(colour[i],{.80f,.766f,.706f},.74f*f.down);
        p=mix(p,{.861f,.727f,.531f},.62f*f.rim);
        // The short, close-lying hair at the temples has a veil of
        // pale roots over the buff markings. Avoid a saturated orange.
        float warm=sat((p.r-p.b-.078f)*2.65f)*sat((p.g-.16f)*3.9f);
        float buff=warm*std::max(f.brow,.90f*f.portrait)*(1-f.inside);
        p=mix(p,{.446f,.406f,.358f},.49f*buff);
        float ivory=sat((p.b-.37f)*3.1f)*f.portrait;
        p.b+=.034f*ivory;
        p.g+=.009f*ivory;
        // A trace of ivory down over the red ear, heaviest at the roll.
        p=mix(p,{.811f,.677f,.59f},.023f*f.inside+.069f*f.furnishing);
        roots[i]=p.root();
    }

    // Fan of neighbouring roots hiding the isolated tips in the bare skin.
    // Keep the dark breaks in the cap and preserve bare skin at every cut.
    for (int i=0;i<count;++i) {
        const Comb& f=field[i];
        if (!f.island) continue;
        int x=i%size,y=i/size;
        float radius=std::clamp(.061f*f.reach,.5f*scale,1.65f*scale)
                     +scale*(.82f*f.brow+1.22f*f.shoulder);
        RGB p={}; float w=0;
        for (int u=-4;u<=4;++u) for (int v=-3;v<=3;++v) {
            float dx=radius*(.95f*u-.39f),dy=.69f*radius*v;
            int a=std::lround(x+f.x*dx-f.y*dy),b=std::lround(y+f.y*dx+f.x*dy);
            if (a<0||b<0||a>=size||b>=size) continue;
            int j=a+b*size;
            if (field[j].island!=f.island) continue;
            float k=(5-std::abs(u))*(4-std::abs(v))*field[j].coverage;
            p=p+roots[j]*k; w+=k;
        }
        float t=sat(.84f+.13f*f.shoulder+.08f*f.brow)*f.coverage;
        filtered[i]=w>0 ? mix(roots[i],p*(1/w),t) : roots[i];
    }
    std::vector<RGB>().swap(roots);
    std::vector<float> weight(count);
    Random rng;
    for (int i=0;i<count;++i) {
        colour[i]=filtered[i]*1.2f;
        weight[i]=1.2f;
    }
    for (int i=0;i<count;++i) {
        const Comb& f=field[i];
        if (!f.island || f.coverage<=0) continue;
        float span=std::clamp(f.reach*.54f,4.f*scale,24.f*scale);
        float density=8.5f/span;
        for (float d=density;d>rng.uniform();d-=1) {
            float x=i%size+rng.uniform()-.5f, y=i/size+rng.uniform()-.5f;
            float length=span*std::clamp(1+.24f*rng.normal(),.45f,1.54f);
            float curl=.061f*rng.normal(), sweep=.132f*rng.normal();
            float dark=sat((.86f-filtered[i].g)*1.6f);
            float tone=std::clamp(1+(.102f+.19f*dark+.038f*f.portrait)*rng.normal(),
                                  .44f,1.48f);
            tone *= 1+(.025f+.029f*f.portrait)*f.lock;
            RGB dye=filtered[i]*tone;
            // Occasional silver hairs over the split on the crown and
            // the soft tawny tip of the dark hair on the shoulder.
            float silver=rng.uniform();
            if (silver < (.024f+.126f*f.cap+.036f*f.brow)*dark) {
                dye=mix(dye,{.882f,.841f,.787f},.69f);
                length*=1.25f;
            }
            if (silver < f.furnishing*.38f+f.inside*.028f) {
                dye=mix(dye,{.924f,.889f,.857f},.76f);
                length*=1.99f;
            }
            float thick=std::clamp(.91f+.21f*rng.normal(),.32f,1.5f);
            // A minority of pale and dark ends sit on top of the down.
            // Concentrate the contrast near their tips to break up the
            // broad white bridge and the sweep of both cheek cushions.
            float guard=(rng.uniform()<.16f) ? f.portrait : 0.f;
            float tip=rng.uniform()<.6f ? 1.14f : .73f;
            for (int step=0;step<length;++step) {
                float t=(step+.5f)/length;
                float arc=sweep+curl*(1-2*t);
                float turn=arc*step;
                float px=x+f.x*step-f.y*turn, py=y+f.y*step+f.x*turn;
                if (px<0||py<0||px>=size-1||py>=size-1) break;
                int x0=int(px),y0=int(py);
                float du=px-x0,dv=py-y0;
                // Root-to-tip pigment and a tapered end, with subpixel coverage.
                RGB fibre=dye*(.917f+t*(.302f-.218f*t));
                float end=guard*sat((t-.33f)*3.f);
                fibre=mix(fibre,filtered[i]*tip,.75f*end);
                float alpha=f.coverage*thick*sat((1-t)*2.6f)*(1+3.3f*end);
                for(int a=0;a<=1;++a) for(int b=0;b<=1;++b) {
                    int j=(y0+b)*size+x0+a;
                    if(field[j].island!=f.island) continue;
                    float k=alpha*(a?du:1-du)*(b?dv:1-dv)*field[j].coverage;
                    colour[j]=colour[j]+fibre*k;
                    weight[j]+=k;
                }
            }
        }
    }
    for (int i=0;i<count;++i)
        colour[i]=(colour[i]*(1/weight[i])).square();
}
