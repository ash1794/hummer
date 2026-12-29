Shader "Hummer/FittedWhiskers"
{
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" "Queue"="Geometry" }
        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        CBUFFER_START(UnityPerMaterial)
            float4 _Head0, _Head1, _Head2;
            float4 _FittedEarL, _FittedEarR, _FittedJaw;
        CBUFFER_END
        #include "../../articulation/FittedArticulation.hlsl"

        float3 FittedWhiskerPoint(float4 p)
        {
            return float3(dot(_Head0,p), dot(_Head1,p), dot(_Head2,p));
        }
        ENDHLSL

        Pass
        {
            Name "Ivory"
            Tags { "LightMode"="UniversalForwardOnly" }
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex WhiskerVertex
            #pragma fragment WhiskerFragment
            #include_with_pragmas "../../../Runtime/Sunlight.hlsl"
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "../../FittedLight.hlsl"

            struct WhiskerSample
            {
                float4 positionCS : SV_POSITION;
                float3 world : TEXCOORD0;
                centroid float3 normal : TEXCOORD1;
                centroid float3 ivory : TEXCOORD2;
            };

            WhiskerSample WhiskerVertex(float3 p : POSITION, float3 n : NORMAL, float4 color : COLOR)
            {
                WhiskerSample o;
                float3 t = 0.;
                FittedArticulate(p,n,t);
                o.world = TransformObjectToWorld(FittedWhiskerPoint(float4(p,1)));
                o.positionCS = TransformWorldToHClip(o.world);
                o.normal = TransformObjectToWorldNormal(FittedWhiskerPoint(float4(n,0)));
                o.ivory = color.rgb;
                return o;
            }

            float4 WhiskerFragment(WhiskerSample i) : SV_Target
            {
                float3 rgb = FittedLight(i.world, i.normal, .68*i.ivory, 1.);
                return float4(ClampExposed(GetPreExposureMultiplier()*BlendDistanceFog(rgb,i.positionCS)),1.);
            }
            ENDHLSL
        }

        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ColorMask R
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex DepthVertex
            #pragma fragment DepthFragment
            float4 DepthVertex(float3 p : POSITION) : SV_POSITION
            {
                float3 n = 0., t = 0.;
                FittedArticulate(p,n,t);
                return TransformObjectToHClip(FittedWhiskerPoint(float4(p,1)));
            }
            half4 DepthFragment() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
