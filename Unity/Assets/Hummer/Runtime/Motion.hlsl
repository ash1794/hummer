#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/MotionVectorsCommon.hlsl"

struct MotionSample
{
    float4 positionCS : SV_POSITION;
    float4 nowCS : TEXCOORD0;
    float4 oldCS : TEXCOORD1;
};

// Rasterize at the current jittered position. Measure velocity between
// unjittered frames, including any skin or coat displacement in oldP.
MotionSample ObjectMotion(float3 p, float3 oldP)
{
    MotionSample o;
    o.positionCS=TransformObjectToHClip(p);
    o.nowCS=mul(_NonJitteredViewProjMatrix,mul(UNITY_MATRIX_M,float4(p,1.)));
    o.oldCS=mul(_PrevViewProjMatrix,mul(UNITY_PREV_MATRIX_M,float4(oldP,1.)));
    return o;
}

float4 VelocityFrag(MotionSample i) : SV_Target
{
    return float4(CalcNdcMotionVectorFromCsPositions(i.nowCS,i.oldCS),0.,0.);
}
