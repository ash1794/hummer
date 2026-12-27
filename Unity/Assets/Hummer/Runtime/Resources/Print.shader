Shader "Hummer/Photo print"
{
    Properties { _MainTex ("Print", 2D) = "white" {} }
    SubShader
    {
        Pass
        {
            Cull Off ZTest Always ZWrite Off
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            struct Varyings {float4 vertex:SV_POSITION;float2 uv:TEXCOORD0;};
            sampler2D _MainTex;
            Varyings vert(float4 vertex:POSITION,float2 uv:TEXCOORD0)
            {
                Varyings o;
                o.vertex=UnityObjectToClipPos(vertex);
                o.uv=uv;
                return o;
            }
            // The sRGB sampler and framebuffer each do one conversion.
            half4 frag(Varyings i):SV_Target {return tex2D(_MainTex,i.uv);}
            ENDCG
        }
    }
}
