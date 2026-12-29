#ifndef HUMMER_FITTED_LIGHT_INCLUDED
#define HUMMER_FITTED_LIGHT_INCLUDED
float _HummerStudio;

// The same key and ambient probe light the undercoat, free ends and whiskers.
// Specular response of the eye and nose is layered independently.
float3 FittedLight(float3 pWS, float3 normalWS, float3 albedo, float fluff)
{
    float3 n = SafeNormalize(normalWS);
    Light key = GetMainLight(TransformWorldToShadowCoord(pWS, false), true, false);
    float3 view = GetWorldSpaceNormalizeViewDir(pWS);
    float nl = dot(n, key.direction);
    float wrap = .18*fluff;
    float direct = saturate((nl + wrap)/(1.+wrap));
    float up = saturate(.5 + .5*n.y);
    float3 dome = max(SampleSH(n), lerp(float3(.134,.110,.092),float3(.180,.202,.24),up));
    if (_HummerStudio > .5)
        dome = lerp(float3(.160,.130,.115),float3(.365,.406,.49),up);
    float3 sunlight = key.color * key.distanceAttenuation * key.shadowAttenuation;
    float sheen = 1. - saturate(abs(dot(n,view)));
    float through = saturate(dot(-view,key.direction));
    float3 rim = fluff * sheen*sheen * (.044 + .218 * through*through) * (.42*dome+sunlight);
    float3 color = (dome + direct*sunlight)*albedo + rim*(.19+sqrt(saturate(albedo)));
    // Luminance shoulder retains the tabby markings on sun-facing surfaces.
    float peak = max(max(color.r,color.g),color.b);
    float d = max(0.,peak-.64);
    return color * (1. - (d-.35*(1.-exp(-d/.35)))/max(peak,.001));
}
#endif
