// Unity supplies already skinned positions. Evaluate the browser's loose
// lock offset in joint space and blend the displacement between its two
// original anchors. Root vertices have zero arm and keep the full skin.
struct FurVertex
{
    float3 positionOS : POSITION;
    float3 normalOS : NORMAL;
    float4 color : COLOR;
    float4 growth : TEXCOORD0;
    float4 mark : TEXCOORD1;
    float4 hair : TEXCOORD2;
    float4 lift : TEXCOORD3;
    float3 oldPosition : TEXCOORD4;
};

float3 RotateLock(float4 q,float3 offset)
{
    return offset + 2.*cross(q.xyz,cross(q.xyz,offset)+q.w*offset);
}

float3 SkinDetail(FurVertex v, float3 p, bool previous)
{
    float4 floorData = previous ? _OldWhiskers : _Whiskers;
    if (_Part < .5)
    {
        // Same short contact curve as the browser groom, including the
        // previous pose for the motion vectors. Reflect X into rig space.
        float3 up=float3(-floorData.x,floorData.y,0.);
        float height=dot(up,p)+floorData.z;
        if (v.growth.w>1.001 && height<.014)
        {
            float d=.014-height;
            float push=height<-.010 ? .002-height : d*d/.048;
            float3 lay=float3(.43*clamp(p.x*8.,-1.,1.),0.,-.29);
            p+=push*(up+lay-up*dot(up,lay));
        }
        return p;
    }
    if (_Part > 1.5) return p;
    if (abs(v.growth.w-1.16)<.001 || abs(v.growth.w-.94)<.001)
    {
        float d=.004-dot(floorData.xyz,float3(-p.x,p.y,1.));
        float bend=.5*(d+sqrt(d*d+.00025));
        p+=float3(-floorData.x,floorData.y,-.78)*bend;
    }
    if (v.lift.w < 0.) return p;
    float3 delta=v.lift.xyz*(floorData.w/1024.);
    if (v.hair.x != 0.)
    {
        int field=clamp((int)abs(v.hair.x)-1,0,86);
        float3 force=previous ? _OldPlumeFlow[field].xyz : _PlumeFlow[field].xyz;
        float3 growth=v.hair.yzw/512.;
        float span=max(.001,length(growth));
        float3 axis=growth/span;
        force*=clamp(9.6*span,.43,1.18);
        float freeEnd=smoothstep(.25,.77,v.mark.z);
        force.xy*=1.+.5*freeEnd;
        float3 swing=force-axis*dot(axis,force);
        float3 shift=(growth+span*swing)*rsqrt(1.+dot(swing,swing))-growth;
        shift-=v.mark.xyz*(.97*min(dot(shift,v.mark.xyz),0.));
        shift*=rsqrt(1.+(470.-206.*freeEnd)*dot(shift,shift));
        delta+=(v.hair.x<0. ? .32 : 1.)*shift;
    }
    int a=clamp((int)v.lift.w,0,28), b=min(28,a+1);
    float4 rotationA=previous ? _OldPlumeRotation[a] : _PlumeRotation[a];
    float4 rotationB=previous ? _OldPlumeRotation[b] : _PlumeRotation[b];
    delta*=previous ? _Lift.y : _Lift.x;
    delta.x*=-1.;
    return p+lerp(RotateLock(rotationA,delta),RotateLock(rotationB,delta),frac(v.lift.w));
}
