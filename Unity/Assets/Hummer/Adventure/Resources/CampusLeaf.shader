Shader "Hummer/Leaf"
{
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Transparent" "Queue"="Transparent+5" }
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
            struct Vertex { float3 position:POSITION; float3 uv:TEXCOORD0; half4 tint:COLOR; };
            struct Varyings { float4 position:SV_POSITION; float3 uv:TEXCOORD0; half4 tint:COLOR; };
            Varyings Vert(Vertex v)
            {
                Varyings o;
                o.position=TransformObjectToHClip(v.position);
                o.uv=v.uv;
                o.tint=v.tint;
                return o;
            }
            half4 Frag(Varyings i):SV_Target
            {
                float2 p=i.uv.xy;
                half4 c=i.tint;
                if(i.uv.z<.5)
                {
                    float r=dot(p,p);
                    c.a*=saturate(1-r)*saturate(1.5-r*1.5);
                }
                else if(i.uv.z<1.5)
                {
                    float r=length(p);
                    float aa=max(.005,fwidth(r));
                    c.a*=1-smoothstep(.041,.041+aa,abs(r-.81));
                }
                else
                {
                    float vein=abs(frac((p.y-.28*abs(p.x))*4.0+.5)-.5);
                    float ridge=1-smoothstep(.01,.04+fwidth(vein),vein);
                    c.rgb=lerp(c.rgb,float3(.68,.19,.013),.62*sin(abs(p.x)*3.14159));
                    c.rgb+=ridge*(1-abs(p.x))*.32*float3(1,.66,.04);
                }
                return c;
            }
            ENDHLSL
        }
    }
}
