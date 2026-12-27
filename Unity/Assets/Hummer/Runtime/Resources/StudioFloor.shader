Shader "Hummer/StudioFloor"
{
    SubShader
    {
        Tags {"RenderType"="Opaque" "RenderPipeline"="UniversalPipeline"}
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareExposureTexture.hlsl"
            #include "../Seamless.hlsl"
            struct V { float4 screen:SV_POSITION; float3 p:TEXCOORD0; };
            V vert(float3 p:POSITION)
            {
                V v;v.p=TransformObjectToWorld(p);v.screen=TransformWorldToHClip(v.p);return v;
            }
            half4 frag(V i):SV_Target
            {
                Light sun=GetMainLight(TransformWorldToShadowCoord(i.p,false),true,false);
                float d=length(i.p.xz);
                float3 paper=StudioPaper(i.screen.xy);
                float3 color=paper*lerp(1.-.145*(1.-sun.shadowAttenuation),1.,smoothstep(.6,2.6,d));
                return half4(GetPreExposureMultiplier()*color,1.);
            }
            ENDHLSL
        }
    }
}
