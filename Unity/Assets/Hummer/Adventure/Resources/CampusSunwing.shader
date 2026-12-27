Shader "Hummer/Sunwing"
{
    Properties
    {
        _Wings ("Painted wing", 2D) = "white" {}
        _Beat ("Wingbeat", Vector) = (0,1,1,0)
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="TransparentCutout" "Queue"="AlphaTest" }
        Pass
        {
            Name "Sunwing"
            Tags { "LightMode"="SRPDefaultUnlit" }
            Cull Off
            AlphaToMask On
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            TEXTURE2D(_Wings);
            SAMPLER(sampler_Wings);
            CBUFFER_START(UnityPerMaterial)
                float4 _Beat;
            CBUFFER_END
            struct Vertex
            {
                float3 position : POSITION;
                float3 uv : TEXCOORD0;
                float2 size : TEXCOORD1;
                half4 tint : COLOR;
            };
            struct Varyings
            {
                float4 position : SV_POSITION;
                float3 uv : TEXCOORD0;
                half4 light : COLOR;
            };
            Varyings Vert(Vertex v)
            {
                Varyings o;
                o.uv = v.uv;
                float3 p = v.position;
                if (v.uv.z > 2.5)
                {
                    float3 view = TransformWorldToView(TransformObjectToWorld(p));
                    view.xy += v.uv.xy * v.size;
                    o.position = mul(UNITY_MATRIX_P, float4(view, 1));
                    o.light = v.tint;
                    return o;
                }
                float span = abs(p.x)*2;
                float phase = _Beat.x-.57*span+.91*p.z;
                if (v.uv.z > .5 && v.uv.z < 1.5)
                {
                    float angle = .48+_Beat.y*(.77*sin(phase)+.054*sin(2*phase));
                    float flex = .16*span*span*cos(phase)*_Beat.y;
                    p.y += abs(p.x)*sin(angle+flex)+.034*span*(1-span);
                    p.x *= cos(angle+flex);
                    p.z += .013*span*sin(phase+.79);
                }
                o.position = TransformObjectToHClip(p);
                o.light = half4(_Beat.z*(1.08+.25*span+.2*sin(phase+.43))*float3(1.06,1.02,.96),1);
                return o;
            }
            half4 Frag(Varyings i) : SV_Target
            {
                if (i.uv.z > 2.5)
                {
                    float2 q = i.uv.xy;
                    float edge = i.uv.z < 3.5
                        ? .77-length(float2(q.x,(q.y+.245-.73*sqrt(abs(q.x)))*.97))
                        : .94-sqrt(abs(q.x))-sqrt(abs(q.y));
                    float alpha=saturate(edge/max(.01,fwidth(edge))+.5);
                    clip(alpha-.12);
                    return half4(i.light.rgb*1.45,alpha);
                }
                if (i.uv.z < .5) return half4(.045,.013,.017,1);
                if (i.uv.z > 1.5) return half4(1,.54,.047,1);
                half4 cell=SAMPLE_TEXTURE2D(_Wings,sampler_Wings,i.uv.xy);
                clip(cell.a-.38);
                return half4(cell.rgb*i.light.rgb,cell.a);
            }
            ENDHLSL
        }
    }
}
