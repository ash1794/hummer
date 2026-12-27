Shader "Hummer/Class Ground"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" "Queue"="Transparent" }
        Pass
        {
            Blend SrcAlpha OneMinusSrcAlpha
            Cull Off
            ZWrite Off
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            struct Point { float4 position : SV_POSITION; half4 colour : COLOR; };
            Point Vert(float3 vertex : POSITION, half4 colour : COLOR)
            {
                Point o;
                o.position = TransformObjectToHClip(vertex);
                o.colour = colour;
                return o;
            }
            half4 Frag(Point p) : SV_Target { return p.colour; }
            ENDHLSL
        }
    }
}
