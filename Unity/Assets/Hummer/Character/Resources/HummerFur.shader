Shader "Hummer/Character"
{
    Properties
    {
        [HideInInspector] _Pigments ("Atlas",2D) = "white" {}
        [HideInInspector] _FibreMap ("Short fibres",2D) = "gray" {}
        [HideInInspector] _CoatGrain ("Fine grain",2D) = "gray" {}
        [HideInInspector] _Part ("Part",Float) = 0
        [HideInInspector] _Tint ("Coat",Vector) = (1,1,1,0)
        [HideInInspector] _Flank ("Side",Vector) = (1,1,1,1)
        [HideInInspector] _Ink ("Bars",Vector) = (1,1,1,1)
        [HideInInspector] _Bib ("Chest",Vector) = (1,1,1,1)
        [HideInInspector] _Iris ("Eyes",Vector) = (1,1,1,1)
        [HideInInspector] _Dye ("Scarf",Vector) = (1,1,1,0)
        [HideInInspector] _EyeFrame ("World to head",Vector) = (0,0,0,1)
        [HideInInspector] _Gaze ("Iris",Vector) = (0,0,0,.014)
        [HideInInspector] _Lift ("Fibre response",Vector) = (1,1,0,0)
        [HideInInspector] _Whiskers ("Contact",Vector) = (0,1,0,0)
        [HideInInspector] _OldWhiskers ("Previous contact",Vector) = (0,1,0,0)
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" "Queue"="Geometry" }
        Cull Off
        ZWrite On
        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        TEXTURE2D(_Pigments); SAMPLER(sampler_Pigments);
        TEXTURE2D(_FibreMap); SAMPLER(sampler_FibreMap);
        TEXTURE2D(_CoatGrain); SAMPLER(sampler_CoatGrain);
        CBUFFER_START(UnityPerMaterial)
            float4 _Tint, _Flank, _Ink, _Bib, _Iris, _Dye, _Gaze, _EyeFrame, _Whiskers, _OldWhiskers, _Lift;
            float4 _PlumeFlow[87], _PlumeRotation[29];
            float4 _OldPlumeFlow[87], _OldPlumeRotation[29];
            float _Part;
        CBUFFER_END
        #include "../HummerDeform.hlsl"
        ENDHLSL

        Pass
        {
            Name "Coat"
            Tags { "LightMode"="UniversalForwardOnly" }
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex CoatVertex
            #pragma fragment ShadeCoat
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
            #pragma multi_compile_fragment _ _CLUSTER_LIGHT_LOOP
            #pragma multi_compile _ _EXPOSURE
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "../HummerPigment.hlsl"
            float _HummerStudio;
            struct CoatSample
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS : TEXCOORD1;
                centroid float4 color : TEXCOORD2;
                centroid float4 growth : TEXCOORD3;
                centroid float4 mark : TEXCOORD4;
                float height : TEXCOORD5;
            };
            CoatSample CoatVertex(FurVertex v)
            {
                CoatSample o;
                float3 p=SkinDetail(v,v.positionOS,false);
                o.positionWS=TransformObjectToWorld(p);
                o.positionCS=TransformWorldToHClip(o.positionWS);
                o.normalWS=TransformObjectToWorldNormal(v.normalOS);
                o.color=v.color;
                o.growth=v.growth;
                // lift.w measures tail travel in joint intervals before skinning.
                if (_Part>.5 && _Part<1.5 && v.lift.w>=0.)
                    o.growth.z+=v.lift.w*(1.495/28.);
                o.mark=v.mark;
                o.height=dot(_Whiskers.xyz,float3(-p.x,p.y,1));
                return o;
            }
            float4 ShadeCoat(CoatSample i) : SV_Target
            {
                float3 n=SafeNormalize(i.normalWS);
                float3 view=GetWorldSpaceNormalizeViewDir(i.positionWS);
                float3 v=TransformWorldToViewDir(view);
                float3 nView=TransformWorldToViewDir(n);
                Light sun=GetMainLight(TransformWorldToShadowCoord(i.positionWS,false),true,false);
                float exposure=sun.shadowAttenuation;
                float surface=clamp(i.growth.w,-4.,1.4);
                float3 albedo;
                if (_Part<.5)
                    albedo=CoatColor(i.color.rgb,i.growth.xyz,surface,i.mark.xyz);
                else
                    albedo=DetailColor(i.color.rgb,i.growth.xyz,surface,i.mark.w);
                float3 sky=max(SampleSH(n),float3(.135,.143,.157));
                float3 key=sun.color*sun.distanceAttenuation*exposure*saturate(dot(n,sun.direction));
                if (_HummerStudio>.5)
                {
                    // A broad, cool return on white fur. Keep the key, iris
                    // response and contact masks distinct from the backdrop.
                    float fill=saturate(dot(nView,normalize(float3(.66,.48,.57))));
                    float edge=saturate(dot(nView,normalize(float3(.42,.55,-.74))));
                    float dome=saturate(.5+.5*n.y);
                    sky=lerp(float3(.186,.157,.13),float3(.36,.402,.495),dome)
                       +fill*float3(.107,.123,.158)+edge*float3(.298,.218,.146);
                    // A portrait source wraps around the ear edge. The aperture
                    // and nostril occlusion remain in their own materials.
                    float wrap=saturate((dot(n,sun.direction)+.19)/1.19);
                    float warm=lerp(.62,1.,exposure);
                    key=sun.color*sun.distanceAttenuation*(wrap*warm)*.916;
                    exposure=warm;
                }
                else if(_Part<.5 && _Tint.w<.5)
                {
                    float3 p=i.growth.xyz;
                    float body=smoothstep(-.85,-.58,p.z)*(1.-smoothstep(.50,.72,p.z))*smoothstep(.24,.54,p.y);
                    float white=body*smoothstep(.34,.72,albedo.r);
                    float indirect=1.-saturate(dot(n,sun.direction))*exposure;
                    sky+=float3(.079,.075,.069)*white*indirect;
                }
                float3 result=albedo*(sky+key);
                if (_Part<.5)
                    result=CoatLight(result,albedo,v,nView,TransformWorldToViewDir(sun.direction),exposure,surface,i.height);
                else
                    result=DetailLight(result,albedo,v,nView,exposure,surface,i.growth.xyz,view);
                // Give the white coat exposure headroom, with a shoulder
                // that conserves channel ratios in the highlights.
                if (_HummerStudio>.5)
                {
                    float peak=max(max(result.r,result.g),result.b);
                    float excess=max(0.,peak-.57);
                    float roll=excess-.415*(1.-exp(-excess/.415));
                    result*=1.-roll/max(.001,peak);
                }
                return float4(ClampExposed(GetPreExposureMultiplier()*BlendDistanceFog(result,i.positionCS)),1.);
            }
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ColorMask 0
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Cast
            #pragma fragment Shadow
            #pragma multi_compile_vertex _ _CASTING_PUNCTUAL_LIGHT_SHADOW
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"
            float3 _LightDirection;
            float3 _LightPosition;
            float4 Cast(FurVertex v) : SV_POSITION
            {
                float3 p=TransformObjectToWorld(SkinDetail(v,v.positionOS,false));
                float3 n=TransformObjectToWorldNormal(v.normalOS);
                #if _CASTING_PUNCTUAL_LIGHT_SHADOW
                    float3 toward=normalize(_LightPosition-p);
                #else
                    float3 toward=_LightDirection;
                #endif
                return ApplyShadowClamping(TransformWorldToHClip(ApplyShadowBias(p,n,toward)));
            }
            half4 Shadow() : SV_Target { return 0; }
            ENDHLSL
        }

        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ColorMask R
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex DepthVert
            #pragma fragment DepthFrag
            float4 DepthVert(FurVertex v) : SV_POSITION
            {
                return TransformObjectToHClip(SkinDetail(v,v.positionOS,false));
            }
            float DepthFrag(float4 positionCS : SV_POSITION) : SV_Target { return positionCS.z; }
            ENDHLSL
        }

        Pass
        {
            Name "MotionVectors"
            Tags { "LightMode"="MotionVectors" }
            ColorMask RG
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex VelocityVert
            #pragma fragment VelocityFrag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/MotionVectorsCommon.hlsl"
            struct MotionSample
            {
                float4 positionCS : SV_POSITION;
                float4 nowCS : TEXCOORD0;
                float4 oldCS : TEXCOORD1;
            };
            MotionSample VelocityVert(FurVertex v)
            {
                MotionSample o;
                float3 p=SkinDetail(v,v.positionOS,false);
                float3 prior=unity_MotionVectorsParams.x==1 ? v.oldPosition : v.positionOS;
                float3 oldP=SkinDetail(v,prior,true);
                o.positionCS=TransformObjectToHClip(p);
                o.nowCS=mul(_NonJitteredViewProjMatrix,mul(UNITY_MATRIX_M,float4(p,1.)));
                o.oldCS=mul(_PrevViewProjMatrix,mul(UNITY_PREV_MATRIX_M,float4(oldP,1.)));
                return o;
            }
            float4 VelocityFrag(MotionSample i) : SV_Target
            {
                return float4(CalcNdcMotionVectorFromCsPositions(i.nowCS,i.oldCS),0.,0.);
            }
            ENDHLSL
        }
    }
}
