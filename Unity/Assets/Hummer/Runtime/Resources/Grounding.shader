Shader "Hummer/Grounding"
{
    SubShader
    {
        Tags { "Queue"="Transparent-10" "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            ZWrite Off
            Cull Off
            Blend SrcAlpha OneMinusSrcAlpha
            Offset -1,-1
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            CBUFFER_START(UnityPerMaterial)
            float4 _PawContact[4], _CheekContact;
            float _Airborne, _Resting;
            CBUFFER_END
            struct V { float4 p:SV_POSITION; float2 uv:TEXCOORD0; float3 pos:TEXCOORD1; };
            V vert(float3 p:POSITION,float2 uv:TEXCOORD0)
            {
                V v;v.pos=TransformObjectToWorld(p);v.p=TransformWorldToHClip(v.pos);v.uv=uv*2.-1.;return v;
            }
            half4 frag(V v):SV_Target
            {
                float r=dot(v.uv,v.uv);
                // Keep the darker centre under the chest, clear of the toes.
                float air=saturate(_Airborne*.79);
                // A wider falloff keeps the shadow legible against high-frequency
                // pavers and grass when it is foreshortened by the low camera.
                float seated=.41*(1.-smoothstep(0.,.78,r))*(1.-saturate(r)*.99);
                float nest=exp(-2.9*r)*(1.-smoothstep(.62,1.,r));
                seated=lerp(seated,.73*nest,_Resting);
                float inFlight=.655*exp(-2.10*r)*(1.-smoothstep(.52,1.,r));
                float contact=lerp(seated,inFlight,air);
                if(_CheekContact.w>0.){
                    float2 cheek=v.pos.xz-_CheekContact.xz;
                    float d=dot(cheek,cheek);
                    float press=.56*exp(-d*108.)+.18*exp(-d*30.);
                    contact+=(1.-contact)*_CheekContact.w*(1.-air)*press;
                }
                // Core contact softens and disappears when the paw lifts.
                [unroll] for(int i=0;i<4;i++){
                    float3 pad=_PawContact[i].xyz;
                    float dz=max(0.,pad.y-v.pos.y+.008);
                    float2 delta=v.pos.xz-pad.xz;
                    float d2=dot(delta,delta);
                    float s=.023+.58*dz;
                    float penumbra=.049+.62*dz;
                    contact+=.765*exp(-d2/(s*s)-54.*dz)
                            +.29*exp(-d2/(penumbra*penumbra)-25.*dz);
                }
                contact*=1.-smoothstep(.84,1.,max(abs(v.uv.x),abs(v.uv.y)));
                return half4(.019,.014,.012,min(.9,contact));
            }
            ENDHLSL
        }
    }
}
