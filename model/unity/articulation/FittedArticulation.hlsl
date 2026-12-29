#ifndef HUMMER_FITTED_ARTICULATION
#define HUMMER_FITTED_ARTICULATION

// In the consuming UnityPerMaterial buffer declare
// float4 _FittedEarL, _FittedEarR, _FittedJaw;

// One smooth weight and its rest-space derivative per axis.
float3 FittedRamp(float3 v, float3 a, float3 b, out float3 slope)
{
    float3 t = saturate((v-a)/(b-a));
    slope = 6.*t*(1.-t)/(b-a);
    return t*t*(3.-2.*t);
}

float3 FittedSwing(float4 q, float3 v)
{
    return 2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);
}

// Differentiate p + weight * (R-I) * (p-pivot). Carry the tangent
// through this derivative and the normal through its cofactor.
void FittedArticulateRoot(inout float3 p, inout float3 n, inout float3 tangent, float3 root)
{
    float side = root.x < 0. ? -1. : 1.;
    float3 coord = float3(abs(root.x),root.y,root.z);
    float3 slope, mask, pivot;
    float4 q;
    if (root.z > 9.91 && coord.x > .38 && root.y > -3.04)
    {
        mask = FittedRamp(coord,float3(.38,-3.04,9.91),float3(1.13,-2.53,10.99),slope);
        pivot = float3(1.16*side,-2.10,10.41);
        q = side < 0. ? _FittedEarR : _FittedEarL;
    }
    else if (root.z < 8.59 && coord.x < .86 && root.y < -2.57 && _FittedJaw.x > 0.)
    {
        mask = FittedRamp(coord,float3(.86,-2.57,8.59),float3(.21,-3.55,8.32),slope);
        pivot = float3(0.,-2.57,8.64);
        // Half-angle, up to a 5 degree hinge rotation.
        float s = .043*_FittedJaw.x;
        q = float4(s,0.,0.,sqrt(1.-s*s));
    }
    else return;
    float w = mask.x*mask.y*mask.z;
    float3 grad = slope*mask.yzx*mask.zxy;
    grad.x *= side;
    float3 d = FittedSwing(q,p-pivot);
    p += w*d;
    float3 dx = float3(1.,0.,0.);
    float3 dy = float3(0.,1.,0.);
    float3 dz = float3(0.,0.,1.);
    dx += w*FittedSwing(q,dx)+grad.x*d;
    dy += w*FittedSwing(q,dy)+grad.y*d;
    dz += w*FittedSwing(q,dz)+grad.z*d;
    tangent = tangent.x*dx+tangent.y*dy+tangent.z*dz;
    n = n.x*cross(dy,dz)+n.y*cross(dz,dx)+n.z*cross(dx,dy);
}

void FittedArticulate(inout float3 p, inout float3 n, inout float3 tangent)
{
    float3 root = p;
    FittedArticulateRoot(p,n,tangent,root);
}

// On this isolated patch, the three eyelid deltas carry the cavity,
// protraction and protracted normal. The lip border remains ordinary skin.
void FittedLip(inout float3 p, inout float3 normal, float4 feature,
               float3 cavity, float3 blade, float3 lickN, float3 openN)
{
    if (feature.w > 2.5)
    {
        float3 steer = float3(_FittedJaw.z,0.,_FittedJaw.w)*feature.z;
        p += _FittedJaw.x*cavity + _FittedJaw.y*(blade+steer);
        normal = lerp(lerp(normal,openN,_FittedJaw.x),lickN,_FittedJaw.y);
    }
}

float3 FittedMouth(float3 pigment, float3 lip)
{
    float aperture = smoothstep(.005,.31,_FittedJaw.x);
    float3 throat = float3(.025,.004,.008);
    float3 tongue = lerp(float3(.19,.032,.052),float3(.70,.172,.215),lip.z);
    float3 inner = lerp(throat,tongue,lip.y*(.61+.39*_FittedJaw.y));
    return lerp(pigment,inner,aperture*lip.x);
}

#endif
