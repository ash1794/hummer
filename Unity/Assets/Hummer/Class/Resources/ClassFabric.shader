Shader "Hummer/Class Fabric"
{
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }
        Cull Off

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
        // The same screen-door coverage in depth and colour leaves no
        // invisible body covering the cat. Physical shadows stay in place.
        float _LaneCutaway;
        void ProtectCat(float2 pixel)
        {
            if (_LaneCutaway <= 0) return;
            float noise = frac(52.982 * frac(dot(floor(pixel),float2(.06711,.00584))));
            clip(noise - _LaneCutaway);
        }
        struct StudentVertex
        {
            float3 positionOS : POSITION;
            float3 normalOS : NORMAL;
            half4 colour : COLOR;
        };
        struct StudentFragment
        {
            float4 positionCS : SV_POSITION;
            float3 positionWS : TEXCOORD0;
            half3 normalWS : TEXCOORD1;
            half3 colour : COLOR;
        };
        StudentFragment StudentVert(StudentVertex v)
        {
            StudentFragment o;
            o.positionWS = TransformObjectToWorld(v.positionOS);
            o.positionCS = TransformWorldToHClip(o.positionWS);
            o.normalWS = TransformObjectToWorldNormal(v.normalOS);
            o.colour = v.colour.rgb;
            return o;
        }
        ENDHLSL

        Pass
        {
            Name "Forward"
            Tags { "LightMode" = "UniversalForwardOnly" }
            HLSLPROGRAM
            #pragma vertex StudentVert
            #pragma fragment StudentFrag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            half4 StudentFrag(StudentFragment f, FRONT_FACE_TYPE front : FRONT_FACE_SEMANTIC) : SV_Target
            {
                ProtectCat(f.positionCS.xy);
                half3 n = SafeNormalize(f.normalWS) * IS_FRONT_VFACE(front, 1, -1);
                #if defined(_MAIN_LIGHT_SHADOWS_SCREEN)
                    float4 sc = ComputeScreenPos(TransformWorldToHClip(f.positionWS));
                #else
                    float4 sc = TransformWorldToShadowCoord(f.positionWS);
                #endif
                Light main = GetMainLight(sc);
                half3 shade = SampleSH(n);
                half light = saturate(dot(n, main.direction)) * main.shadowAttenuation * main.distanceAttenuation;
                // Open shade on the walk. Mirror the browser's (3,4,-4) sky
                // light across X, with a little paving bounce under the chin.
                // Keep the sunlit side intact and let the return warm at dusk.
                half sky = saturate(dot(n, half3(-.469h, .625h, -.625h)));
                half bounce = (.40h + .60h * sky) * (1.0h - smoothstep(0.0h, .65h, light));
                shade += half3(.10h, .21h, .45h) * main.color * bounce;
                return half4(f.colour * (shade + light * main.color), 1);
            }
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On
            ColorMask 0
            HLSLPROGRAM
            #pragma vertex CastShadow
            #pragma fragment ShadowOnly
            #pragma multi_compile_vertex _ _CASTING_PUNCTUAL_LIGHT_SHADOW
            float3 _LightDirection;
            float3 _LightPosition;
            float4 CastShadow(StudentVertex v) : SV_POSITION
            {
                float3 p = TransformObjectToWorld(v.positionOS);
                half3 n = TransformObjectToWorldNormal(v.normalOS);
                #if defined(_CASTING_PUNCTUAL_LIGHT_SHADOW)
                    float3 dir = normalize(_LightPosition - p);
                #else
                    float3 dir = _LightDirection;
                #endif
                return ApplyShadowClamping(TransformWorldToHClip(ApplyShadowBias(p, n, dir)));
            }
            half4 ShadowOnly() : SV_Target { return 0; }
            ENDHLSL
        }
        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On
            ColorMask 0
            HLSLPROGRAM
            #pragma vertex StudentVert
            #pragma fragment DepthOnly
            half4 DepthOnly(StudentFragment f) : SV_Target
            {
                ProtectCat(f.positionCS.xy);
                return 0;
            }
            ENDHLSL
        }
    }
}
