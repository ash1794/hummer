Shader "Hummer/Class Fabric"
{
    Properties
    {
        [HideInInspector] _LaneCutaway ("Cutaway", Float) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }
        Cull Off

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        CBUFFER_START(UnityPerMaterial)
            float _LaneCutaway;
        CBUFFER_END
        // Colour, depth and motion must agree on the holes through
        // which the cat is visible. Physical shadows stay in place.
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
            #pragma target 3.5
            #pragma vertex StudentVert
            #pragma fragment StudentFrag
            #include_with_pragmas "../../Runtime/Sunlight.hlsl"
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            half4 StudentFrag(StudentFragment f, FRONT_FACE_TYPE front : FRONT_FACE_SEMANTIC) : SV_Target
            {
                ProtectCat(f.positionCS.xy);
                half3 n = SafeNormalize(f.normalWS) * IS_FRONT_VFACE(front, 1, -1);
                Light main = GetMainLight(TransformWorldToShadowCoord(f.positionWS,false),true,false);
                half3 shade = SampleSH(n);
                half light = saturate(dot(n, main.direction)) * main.shadowAttenuation * main.distanceAttenuation;
                // Open shade on the walk. Mirror the browser's (3,4,-4) sky
                // light across X, with a little paving bounce under the chin.
                // Keep the sunlit side intact and let the return warm at dusk.
                half sky = saturate(dot(n, half3(-.469h, .625h, -.625h)));
                half bounce = (.40h + .60h * sky) * (1.0h - smoothstep(0.0h, .65h, light));
                shade += half3(.10h, .21h, .45h) * main.color * bounce;
                half3 lit = f.colour * (shade + light * main.color);
                return half4(BlendDistanceFog(lit, f.positionCS) * GetPreExposureMultiplier(), 1);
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
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"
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
            ColorMask R
            HLSLPROGRAM
            #pragma vertex StudentVert
            #pragma fragment DepthOnly
            float DepthOnly(StudentFragment f) : SV_Target
            {
                ProtectCat(f.positionCS.xy);
                return f.positionCS.z;
            }
            ENDHLSL
        }
        Pass
        {
            Name "MotionVectors"
            Tags { "LightMode"="MotionVectors" }
            ColorMask RG
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex StudentMotionVert
            #pragma fragment StudentMotionFrag
            #include "../../Runtime/Motion.hlsl"
            MotionSample StudentMotionVert(float3 p : POSITION, float3 prior : TEXCOORD4)
            {
                return ObjectMotion(p, unity_MotionVectorsParams.x == 1 ? prior : p);
            }
            float4 StudentMotionFrag(MotionSample i) : SV_Target
            {
                ProtectCat(i.positionCS.xy);
                return VelocityFrag(i);
            }
            ENDHLSL
        }
    }
}
