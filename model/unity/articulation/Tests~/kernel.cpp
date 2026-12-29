// Test the authored shader itself on Clang, with HLSL vector swizzles.
#include <algorithm>
#include <cmath>
using float3 = float __attribute__((ext_vector_type(3)));
using float4 = float __attribute__((ext_vector_type(4)));
using std::sqrt;
using std::abs;
float3 make3(float x,float y,float z) { return float3{x,y,z}; }
float4 make4(float x,float y,float z,float w) { return float4{x,y,z,w}; }
float3 saturate(float3 t) {
    for(int i=0;i<3;i++) t[i]=std::clamp(t[i],0.f,1.f);
    return t;
}
float3 cross(float3 a,float3 b) { return a.yzx*b.zxy-a.zxy*b.yzx; }
float3 lerp(float3 a,float3 b,float t) { return a+(b-a)*t; }
float smoothstep(float a,float b,float v) {
    float t=std::clamp((v-a)/(b-a),0.f,1.f);
    return t*t*(3.f-2.f*t);
}
float4 _FittedEarL, _FittedEarR, _FittedJaw;
#include "parsed.h"
extern "C" void deform(const float4* controls,const float* v,float* xyz,int count) {
    _FittedEarL=controls[0]; _FittedEarR=controls[1]; _FittedJaw=controls[2];
    for(int k=0;k<count;k++,v+=16,xyz+=3) {
        float3 p={v[0],v[1],v[2]}, n={}, t={};
        FittedArticulate(p,n,t);
        FittedLip(p,n,float4{v[3],v[4],v[5],v[6]},
            float3{v[7],v[8],v[9]},float3{v[10],v[11],v[12]},float3{},float3{});
        xyz[0]=p.x;xyz[1]=p.y;xyz[2]=p.z;
    }
}
