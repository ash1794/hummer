Shader "Hummer/Fitted Coat"
{
    Properties
    {
        [HideInInspector] _Pressed ("Pressed", Float) = 0
        [HideInInspector] _Fibres ("Fibre opacity", 2D) = "white" {}
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Transparent" "Queue"="Transparent-20" }
        Pass
        {
            Name "FittedCoat"
            Tags { "LightMode"="UniversalForwardOnly" }
            Cull Off
            ZWrite Off
            Blend SrcAlpha OneMinusSrcAlpha, One OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Grow
            #pragma fragment Shade
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include_with_pragmas "../../../Runtime/Sunlight.hlsl"
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "../../FittedLight.hlsl"
            CBUFFER_START(UnityPerMaterial)
                float4 _CoatRows[261];
                float _Pressed;
                float _Outfit, _Coverage;
                float4 _FittedEarL, _FittedEarR, _FittedJaw;
            CBUFFER_END
            #include "../../FittedCloth.hlsl"
            #include "../../articulation/FittedArticulation.hlsl"
            TEXTURE2D(_Fibres); SAMPLER(sampler_Fibres);

            struct Strand
            {
                float3 position : POSITION;
                float4 dye : COLOR;
                float4 joints : TEXCOORD0;
                float4 normalWidth : TEXCOORD1;
                float4 axisKnot : TEXCOORD2;
                float4 weight : TEXCOORD3;
                float3 moment1 : TEXCOORD4;
                float3 moment2 : TEXCOORD5;
                float3 moment3 : TEXCOORD6;
                float3 freeEnd : TEXCOORD7;
            };
            struct LockSample
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS : TEXCOORD1;
                float4 dye : TEXCOORD2;
                float2 uv : TEXCOORD3;
                float height : TEXCOORD4;
            };

            // Retain the first spatial moment of every joint's share of
            // this triangle. It vanishes in a rigid patch and accounts for
            // the skin gradient over the elbows and tail.
            float4 CoatRow(Strand v, int4 k)
            {
                float4 a = _CoatRows[k.x], b = _CoatRows[k.y];
                float4 c = _CoatRows[k.z], d = _CoatRows[k.w];
                float4 row = v.weight.x*a + v.weight.y*b + v.weight.z*c + v.weight.w*d;
                row.w += dot((b-a).xyz,v.moment1) + dot((c-a).xyz,v.moment2) + dot((d-a).xyz,v.moment3);
                return row;
            }

            LockSample Grow(Strand v)
            {
                int4 k = int4(v.joints*255.+.5)*3;
                float3x4 skin = float3x4(CoatRow(v,k),CoatRow(v,k+1),CoatRow(v,k+2));
                float3 rest = v.position - (.77*_Pressed)*v.freeEnd;
                float3 raw = v.normalWidth.xyz*2.-1.;
                float3 direction = v.axisKnot.xyz*2.-1.;
                FittedArticulateRoot(rest,raw,direction,v.position-v.freeEnd);
                float3 p = mul(skin,float4(rest,1.));
                // The sculpt-to-actor reflection changes the sign of
                // the cofactor. Follow the body's sheared normal field.
                float3 n = SafeNormalize(-float3(dot(cross(skin[1].xyz,skin[2].xyz),raw),
                                                  dot(cross(skin[2].xyz,skin[0].xyz),raw),
                                                  dot(cross(skin[0].xyz,skin[1].xyz),raw)));
                float3 axis = mul(skin,float4(direction,0.));
                float3 view = TransformWorldToObjectDir(GetWorldSpaceNormalizeViewDir(TransformObjectToWorld(p)));
                float3 across = cross(axis,view);
                // Let the strip narrow continuously at end-on views.
                float len2 = dot(axis,axis);
                across *= sqrt(len2 / max(1.e-10, dot(across,across)+.023*len2));
                int knot = int(v.axisKnot.w*255.+.5);
                float side = (knot==1 || knot==3) ? -1. : (knot==2 || knot==4) ? 1. : 0.;
                float t = knot==0 ? 0. : knot<3 ? .37 : knot<5 ? .81 : 1.;
                // The long, pale pinna lock spans the entire inner
                // fold. Keep it considerably finer than a chest lock.
                float3 root = v.position-v.freeEnd;
                float cloth=1.;
                if(_Outfit>.5)
                {
                    float2 distance=Kerchief(root);
                    float2 endGap=Kerchief(rest);
                    cloth=smoothstep(.01,.17,-max(min(distance.x,distance.y),min(endGap.x,endGap.y)));
                }
                float head = smoothstep(7.62,8.46,root.z)*(1.-smoothstep(-1.,.2,root.y));
                float ear = head*smoothstep(9.87,10.24,root.z)*smoothstep(.34,.74,abs(root.x));
                float width = lerp(.67,.42,head)*(1.-.49*ear);
                p += across*(side*v.normalWidth.w*.080*width*cloth*_Coverage*(1.-.47*_Pressed)*(knot<3 ? 1. : .39));
                // Compress the tips in actor space, including the outside
                // of each ribbon and both edges at a toe or relaxed plume.
                p.y = max(p.y,.00007);
                LockSample o;
                o.positionWS = TransformObjectToWorld(p);
                o.positionCS = TransformWorldToHClip(o.positionWS);
                o.normalWS = TransformObjectToWorldNormal(n);
                o.uv = float2(.5+.5*side,t);
                o.dye = v.dye;
                o.dye.a *= (1.-.33*_Pressed)*cloth;
                o.height = p.y;
                float facing = dot(n,view);
                o.dye.a *= .36+.64*smoothstep(-.62,.17,facing);
                o.dye.a *= 1.-(.17+.20*head)*smoothstep(.22,.78,facing);
                o.dye.a *= 1.-.13*ear;
                return o;
            }

            float4 Shade(LockSample i) : SV_Target
            {
                float fibres = SAMPLE_TEXTURE2D(_Fibres,sampler_Fibres,i.uv).r;
                float t = i.uv.y;
                // Mips average out the fibre gaps at play distance.
                // Preserve a soft transverse falloff beyond the last mip.
                float edge = abs(i.uv.x*2.-1.);
                float alpha = fibres*i.dye.a*(1.-smoothstep(.38,1.,edge));
                alpha *= 1.-smoothstep(.46,.98,t)*.97;
                float3 dye = i.dye.rgb*(.81 + .19*smoothstep(0.,.51,t));
                dye *= 1. + .19*(fibres-.5);
                float3 result = FittedLight(i.positionWS,SafeNormalize(i.normalWS),dye,1.);
                result *= .58+.42*smoothstep(0.,.065,i.height);
                return float4(ClampExposed(GetPreExposureMultiplier()*BlendDistanceFog(result,i.positionCS)),alpha);
            }
            ENDHLSL
        }
    }
}
