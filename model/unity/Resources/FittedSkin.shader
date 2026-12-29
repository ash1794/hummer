Shader "Hummer/FittedSkin"
{
    Properties
    {
        _Base ("Coat pigment",2D) = "white" {}
        _Detail ("Tangent normals",2D) = "gray" {}
    }
    SubShader
    {
        Tags {"RenderPipeline"="UniversalPipeline" "Queue"="Geometry" "RenderType"="Opaque"}
        Cull Back
        ZWrite On
        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        TEXTURE2D(_Base); SAMPLER(sampler_Base);
        TEXTURE2D(_Detail); SAMPLER(sampler_Detail);
        CBUFFER_START(UnityPerMaterial)
        float4 _FittedRig[261], _FittedBlink, _FittedGaze;
        float4 _FittedEarL, _FittedEarR, _FittedJaw;
        float4 _Kerchief;
        CBUFFER_END
        #include "../FittedCloth.hlsl"
        #include "../articulation/FittedArticulation.hlsl"
        struct FittedInput
        {
            float3 p : POSITION;
            float3 n : NORMAL;
            float4 tangent : TANGENT;
            float4 pigment : COLOR;
            float2 uv : TEXCOORD0;
            float4 joints : TEXCOORD1;
            float4 weights : TEXCOORD2;
            float4 feature : TEXCOORD3;
            float3 blink1 : TEXCOORD4;
            float3 blink2 : TEXCOORD5;
            float3 blink3 : TEXCOORD6;
            float3 shutN : TEXCOORD7;
        };
        float4 Row(int4 i, float4 w)
        {
            return _FittedRig[i.x]*w.x + _FittedRig[i.y]*w.y
                 + _FittedRig[i.z]*w.z + _FittedRig[i.w]*w.w;
        }
        void Resolve(FittedInput v, out float3 p, out float3 n, out float3 tangent)
        {
            int4 ids = int4(v.joints)*3;
            float4 x=Row(ids,v.weights), y=Row(ids+1,v.weights), z=Row(ids+2,v.weights);
            float4 blink = v.feature.w > 2.5 ? float4(0.,0.,0.,0.) : _FittedBlink;
            float3 rest = v.p + v.blink1*blink.x + v.blink2*blink.y + v.blink3*blink.z;
            float3 normal = lerp(v.n,v.shutN,blink.w);
            float3 tanDir = v.tangent.xyz;
            FittedArticulate(rest,normal,tanDir);
            FittedLip(rest,normal,v.feature,v.blink1,v.blink2,v.blink3,v.shutN);
            float4 q = float4(rest,1.);
            p=float3(dot(x,q),dot(y,q),dot(z,q));
            // Negative determinant in post-conversion space. Use cofactor rows
            // to keep shear from tipping the normals through the surface.
            n=SafeNormalize(-float3(dot(cross(y.xyz,z.xyz),normal),
                                    dot(cross(z.xyz,x.xyz),normal),
                                    dot(cross(x.xyz,y.xyz),normal)));
            tangent=SafeNormalize(float3(dot(x.xyz,tanDir),dot(y.xyz,tanDir),dot(z.xyz,tanDir)));
        }
        ENDHLSL

        Pass
        {
            Name "Fitted"
            Tags { "LightMode"="UniversalForwardOnly" }
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #include_with_pragmas "../../Runtime/Sunlight.hlsl"
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "../FittedLight.hlsl"
            struct Sample
            {
                float4 positionCS:SV_POSITION;
                float3 world:TEXCOORD0;
                float3 n:TEXCOORD1;
                float4 tangent:TEXCOORD2;
                float4 feature:TEXCOORD3;
                float2 uv:TEXCOORD4;
                float3 color:TEXCOORD5;
                float height:TEXCOORD6;
                float3 bindPoint:TEXCOORD7;
            };
            Sample Vert(FittedInput v)
            {
                Sample o;
                float3 p,n,t;
                Resolve(v,p,n,t);
                o.world=TransformObjectToWorld(p);
                o.positionCS=TransformWorldToHClip(o.world);
                o.height=p.y;
                o.bindPoint=v.p;
                o.n=TransformObjectToWorldNormal(n);
                o.tangent=float4(TransformObjectToWorldDir(t),-v.tangent.w);
                o.color=v.pigment.rgb;
                o.feature=v.feature;
                o.uv=v.uv;
                return o;
            }

            float3 Eye(float3 albedo, float4 rest, float3 p, float3 n)
            {
                float side=rest.w < -3.5 ? -1. : 1.;
                // Undo the small socket roll. Pupil stays vertical as the
                // corner of the aperture settles below the upper lid.
                float x=.9962*rest.x+.087*side*rest.y+side*_FittedGaze.z-_FittedGaze.x;
                float y=(.9962*rest.y-.087*side*rest.x)*.91+.0032-_FittedGaze.y;
                float r=length(float2(21.1*x,22.75*y));
                float a=atan2(y,x);
                float aperture=saturate((_FittedGaze.w-.005)*42.);
                float2 q=float2(abs(x)/lerp(.018,.033,aperture), (y+.001)/lerp(.029,.034,aperture));
                float pupil=lerp(length(q),q.x+q.y*q.y,.29*(1.-aperture));
                float phase=a+.007*sin(17.*a)+.016*sin(6.*a+2.*r);
                float grain=sin(57.*phase+.33*sin(15.*a)+r*2.)+.51*sin(107.*phase-r*3.);
                float3 iris=albedo*(.72+.10*grain+.12*r)*float3(.85,.89,1.06);
                iris+=float3(.049,.024,.004)*exp(-28.*abs(pupil-1.15-.05*grain));
                iris=lerp(iris,float3(.008,.005,.005),smoothstep(.67,.94,r));
                iris=lerp(float3(.0015,.002,.004),iris,smoothstep(.945,1.055,pupil));
                float shade=1.-.53*smoothstep(-.006,.018,rest.y+.15*abs(rest.x));
                float3 view=GetWorldSpaceNormalizeViewDir(p);
                Light sun=GetMainLight(TransformWorldToShadowCoord(p,false),true,false);
                float3 reflected=reflect(-view,n);
                float glint=pow(saturate(dot(reflected,sun.direction)),190.);
                float3 sky=lerp(float3(.002,.003,.005),float3(.018,.026,.041),smoothstep(.01,.70,reflected.y));
                // A broad skylight reflected in the upper arc, occluded at
                // the rim. Reflection moves over the convex cap with the eye.
                float3 rv=TransformWorldToViewDir(reflected);
                // The corneal dome is smoother than the pigmented iris underneath.
                // Keep the highlight centred on the pupil even in a side glance.
                float2 cornea=lerp(float2(x,y)*17.,rv.xy,.31);
                float2 glass=(cornea-float2(-.125,.145))*float2(13.,17.);
                float borders=1.-smoothstep(.52,1.22,length(glass));
                float bounce=1.-smoothstep(.11,.81,length(glass-float2(1.45,-.65)));
                float moist=1.-smoothstep(.49,.81,r);
                float3 window=float3(.88,.94,1.)*(borders+.39*bounce)*moist;
                return (FittedLight(p,n,iris,0.)+.22*iris)*shade+sky+window+glint*sun.color*sun.shadowAttenuation;
            }

            float4 Frag(Sample i) : SV_Target
            {
                float3 n=SafeNormalize(i.n);
                float3 color;
                if(i.feature.w>1.)
                {
                    float3 t=SafeNormalize(i.tangent.xyz-dot(i.tangent.xyz,n)*n);
                    float3 b=cross(n,t)*i.tangent.w;
                    float3 detail=SAMPLE_TEXTURE2D(_Detail,sampler_Detail,i.uv).rgb*2.-1.;
                    n=SafeNormalize(n*max(.48,detail.z)+.86*(t*detail.x+b*detail.y));
                    float3 pigment=SAMPLE_TEXTURE2D(_Base,sampler_Base,i.uv).rgb;
                    pigment=FittedMouth(pigment,i.feature.xyz);
                    if(_Kerchief.a>.5)
                    {
                        float2 seam=Kerchief(i.bindPoint);
                        float hem=min(seam.x,seam.y);
                        float fw=clamp(fwidth(hem),.003,.055);
                        float fold=seam.x + .040*sin(i.bindPoint.x*3.+i.bindPoint.y*2.);
                        float pleat=.92+.12*sin(17.*fold)+.075*cos(fold*24.+.2);
                        float stitch=1.-smoothstep(.010,.010+fw,abs(hem-.056));
                        float3 cotton=_Kerchief.rgb*pleat*(.70+.30*smoothstep(0.,.038,hem));
                        cotton=lerp(cotton,sqrt(_Kerchief.rgb)*.83,stitch*.47);
                        pigment=lerp(pigment,cotton,smoothstep(-fw,fw,hem));
                    }
                    color=FittedLight(i.world,n,pigment,1.);
                }
                else if(i.feature.w < -2.)
                    color=Eye(i.color,i.feature,i.world,n);
                else
                {
                    float3 base=i.color;
                    if(i.feature.w>.04)
                    {
                        float2 pores=frac(i.feature.xy*float2(540.,715.))-.5;
                        float relief=1.-smoothstep(.02,.23,dot(pores,pores));
                        base=lerp(base,float3(.60,.19,.219),.12*smoothstep(.08,.4,base.r));
                        base*=1.-relief*.06;
                    }
                    color=FittedLight(i.world,n,base,0.);
                    Light sun=GetMainLight(TransformWorldToShadowCoord(i.world,false),true,false);
                    float3 h=SafeNormalize(GetWorldSpaceNormalizeViewDir(i.world)+sun.direction);
                    color+=.036*sun.color*sun.shadowAttenuation*pow(saturate(dot(h,n)),42.);
                }
                color*=.58+.42*smoothstep(0.,.065,i.height);
                return float4(ClampExposed(GetPreExposureMultiplier()*BlendDistanceFog(color,i.positionCS)),1.);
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
            float4 Cast(FittedInput v):SV_POSITION
            {
                float3 p,n,t;
                Resolve(v,p,n,t);
                float3 world=TransformObjectToWorld(p);
                #if _CASTING_PUNCTUAL_LIGHT_SHADOW
                    float3 toward=normalize(_LightPosition-world);
                #else
                    float3 toward=_LightDirection;
                #endif
                return ApplyShadowClamping(TransformWorldToHClip(ApplyShadowBias(world,TransformObjectToWorldNormal(n),toward)));
            }
            half4 Shadow():SV_Target {return 0;}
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
            float4 DepthVert(FittedInput v):SV_POSITION
            {
                float3 p,n,t;
                Resolve(v,p,n,t);
                return TransformObjectToHClip(p);
            }
            float DepthFrag(float4 p:SV_POSITION):SV_Target {return p.z;}
            ENDHLSL
        }
    }
}
