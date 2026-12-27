Shader "Hummer/Daylight"
{
    Properties { _Sunset("Setting sun",Range(0,1))=0 }
    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "RenderPipeline"="UniversalPipeline" "PreviewType"="Skybox" }
        Cull Off ZWrite Off
        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareExposureTexture.hlsl"
            #include "../Seamless.hlsl"
            CBUFFER_START(UnityPerMaterial)
            float _Sunset;
            CBUFFER_END
            float _HummerStudio;
            struct V { float4 p:SV_POSITION; float3 d:TEXCOORD0; };
            V vert(float4 p:POSITION)
            {
                V v; v.p=TransformObjectToHClip(p.xyz); v.d=p.xyz; return v;
            }
            float noise(float2 p)
            {
                float2 a=floor(p),f=frac(p);
                f=f*f*(3.-2.*f);
                float4 v=frac(float4(a.x,a.y,a.x+1,a.y+1)*float4(.1031,.0973,.1031,.0973));
                float4 x=frac(float4(v.x,v.z,v.x,v.z)*float4(26.3,26.3,26.3,26.3)+float4(v.y,v.y,v.w,v.w)*8.9);
                x=frac(x*37.8);
                return lerp(lerp(x.x,x.y,f.x),lerp(x.z,x.w,f.x),f.y);
            }
            half4 frag(V v):SV_Target
            {
                if (_HummerStudio>.5)
                    return half4(GetPreExposureMultiplier()*StudioPaper(v.p.xy),1.);
                float3 d=normalize(v.d);
                float altitude=saturate(d.y);
                float sunDot=saturate(dot(d,normalize(float3(.6,.47-.34*_Sunset,.78))));
                float3 horizon=lerp(float3(.835,.706,.562),float3(1,.413,.198),_Sunset);
                float3 blue=lerp(float3(.109,.357,.651),float3(.093,.126,.277),_Sunset);
                float3 c=lerp(horizon,blue,pow(altitude,.64));
                float2 p=(d.xz/(altitude+.07)+float2(_Time.y*.002,0))*1.32;
                float thin=noise(p)*.54+noise(p*2.38)*.28+noise(p*5.07)*.13+noise(p*10.11)*.05;
                c=lerp(c,lerp(float3(1,.949,.884),float3(.98,.556,.344),_Sunset),
                       .57*smoothstep(.56,.73,thin)*smoothstep(.035,.35,altitude));
                c+=float3(1,.72,.43)*(.3*pow(sunDot,12)+.29*pow(sunDot,103)+smoothstep(.99965,.99992,sunDot));
                return half4(c*GetPreExposureMultiplier(),1);
            }
            ENDHLSL
        }
    }
}
