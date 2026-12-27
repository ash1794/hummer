Shader "Hummer/Warm pawprints"
{
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Transparent" "Queue"="Transparent" }
        Pass
        {
            Tags { "LightMode"="SRPDefaultUnlit" }
            Blend SrcAlpha OneMinusSrcAlpha
            Cull Off
            ZWrite Off
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            struct Vertex { float3 pos : POSITION; float2 uv : TEXCOORD0; half4 color : COLOR; };
            struct Varyings { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; half4 tint : COLOR; };
            Varyings Vert(Vertex v)
            {
                Varyings o;
                o.pos=TransformObjectToHClip(v.pos);
                o.uv=v.uv;
                o.tint=v.color;
                return o;
            }
            float Toe(float2 p,float2 center,float2 extent,float turn)
            {
                float2 d=p-center;
                return length(float2(d.x-turn*d.y,d.y+turn*d.x)/extent);
            }
            half4 Frag(Varyings i) : SV_Target
            {
                float2 p=float2(abs(i.uv.x),i.uv.y);
                float toes=min(Toe(p,float2(.222,.585),float2(.169,.225),.12),
                               Toe(p,float2(.612,.287),float2(.147,.204),.37));
                float pad=min(Toe(p,float2(.273,-.406),float2(.30,.291),-.1),
                              Toe(p,float2(0,-.206),float2(.401,.415),0));
                float d=min(toes,pad);
                float aa=clamp(fwidth(d)*.52,.03,.42);
                float fill=1-smoothstep(.84-aa,.84+aa,d);
                float edge=1-smoothstep(1.22-aa,1.22+aa,d);
                return half4(lerp(half3(.39,.111,.024),i.tint.rgb,fill),i.tint.a*edge*(.76+.24*fill));
            }
            ENDHLSL
        }
    }
}
