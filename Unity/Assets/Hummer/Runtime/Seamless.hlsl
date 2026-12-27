// The floor and sweep use one screen-space falloff. They meet at the
// horizon even with a telephoto lens or near-horizontal profile angle.
float3 StudioPaper(float2 pixel)
{
    float2 uv=GetNormalizedScreenSpaceUV(pixel);
    float2 q=(uv-float2(.51,.545))*float2(1.28,.97);
    float mid=exp(-4.8*dot(q,q));
    float key=saturate(uv.x*1.23-.24*uv.y);
    float3 stone=lerp(float3(.229,.197,.155),float3(.483,.38,.275),key);
    float3 glow=lerp(float3(.58,.471,.373),float3(.754,.654,.503),key);
    return lerp(stone,glow,mid);
}
