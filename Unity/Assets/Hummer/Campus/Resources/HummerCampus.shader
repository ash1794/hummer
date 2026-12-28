Shader "Hummer/Campus"
{
    Properties
    {
        [MainTexture] _BaseMap("Paint", 2D) = "white" {}
        _BaseTint("Linear tint", Vector) = (1,1,1,1)
        _Glow("Light", Vector) = (0,0,0,0)
        _Style("Surface, unlit, roughness, range", Vector) = (0,0,1,0)
        _SiteTint("Placement tint and tree species", Vector) = (1,1,1,0)
        _Clip("Alpha threshold", Float) = 0
        _Multiply("Contact shadow", Float) = 0
        _Cull("Cull", Float) = 2
        _Src("Source blend", Float) = 1
        _Dst("Target blend", Float) = 0
        _ZWrite("Depth write", Float) = 1
        _Bond("Brick", 2D) = "white" {}
        _Fretwork("Jaali", 2D) = "white" {}
        _Rooms("Rooms", 2D) = "white" {}
        _Scenery("Reflections", 2D) = "white" {}
        _GrainMap("Stone and turf", 2D) = "gray" {}
        _StreetIndex("Street frames", 2D) = "black" {}
        _Buildings("Library view", 2D) = "white" {}
        _Trees("Library canopy", 2D) = "white" {}
        _Grit("Terrazzo", 2D) = "gray" {}
        _PoolEast("East wall", Vector) = (0,0,0,0)
        _PoolWest("West wall", Vector) = (0,0,0,0)
    }

    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" "Queue"="Geometry" }
        Cull [_Cull]

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
        #include "Packages/com.unity.render-pipelines.core/ShaderLibrary/GlobalSamplers.hlsl"

        TEXTURE2D(_BaseMap);
        SAMPLER(sampler_BaseMap);
        TEXTURE2D(_Bond);
        TEXTURE2D(_Fretwork);
        TEXTURE2D(_Scenery);
        TEXTURE2D(_Rooms);
        TEXTURE2D(_StreetIndex);
        TEXTURE2D(_GrainMap);
        TEXTURE2D(_Buildings);
        TEXTURE2D(_Trees);
        TEXTURE2D(_Grit);
        CBUFFER_START(UnityPerMaterial)
            float4 _BaseTint, _Glow, _Style, _PoolEast, _PoolWest;
            float _Clip, _Multiply, _ZWrite, _Cull;
            float4 _StreetAxes[64], _StreetSize[64];
        CBUFFER_END
        UNITY_INSTANCING_BUFFER_START(Site)
            UNITY_DEFINE_INSTANCED_PROP(float4, _SiteTint)
        UNITY_INSTANCING_BUFFER_END(Site)

        struct Vertex
        {
            float3 pos : POSITION;
            float3 normal : NORMAL;
            float4 color : COLOR;
            float2 uv : TEXCOORD0;
            float4 detail : TEXCOORD1;
            UNITY_VERTEX_INPUT_INSTANCE_ID
        };

        struct Surface
        {
            float4 clipPos : SV_POSITION;
            float3 world : TEXCOORD0;
            float3 normal : TEXCOORD1;
            float2 uv : TEXCOORD2;
            float4 detail : TEXCOORD3;
            float4 tint : TEXCOORD4;
            float3 aux : TEXCOORD5;
            UNITY_VERTEX_INPUT_INSTANCE_ID
        };

        // The colour, depth and sun passes all deform the very same leaves.
        Surface CampusVertex(Vertex input)
        {
            UNITY_SETUP_INSTANCE_ID(input);
            Surface o = (Surface)0;
            UNITY_TRANSFER_INSTANCE_ID(input,o);
            float4x4 siteTransform=GetObjectToWorldMatrix();
            float4 site = UNITY_ACCESS_INSTANCED_PROP(Site, _SiteTint);
            float3 p = input.pos;
            float3 origin = TransformObjectToWorld(float3(0,0,0));
            float3 world = TransformObjectToWorld(p) * float3(-1,1,1);
            float2 axis = normalize(float2(siteTransform[0][0], -siteTransform[0][2])+float2(.000001,0));
            float time = _Time.y;
            o.uv = input.uv;
            o.detail = input.detail;
            o.tint = input.color * _BaseTint;
            o.tint.rgb *= lerp(1.0, site.rgb, _Style.x==4 ? input.detail.x : 1.0);
            if (_Style.x==3)
            {
                float flex = input.detail.x, species=site.w;
                if(o.uv.y>.8)
                {
                    float row = flex>0 ? species : 0;
                    if(species==3)row = flex<0 || o.uv.x<.25 ? 3 : 0;
                    if(species==4)row = flex>0 && o.uv.x<.5 ? 2 : 0;
                    o.uv.y -= .2*row;
                }
                o.detail.y = species==2 || species==4 ? 1.01-p.y*siteTransform[1][1] : -1;
                o.aux = float3(input.uv.x*12,p.y*1.36,floor(input.uv.x*4));
                float crown=smoothstep(1.9,6.2,p.y);
                float habit=dot(origin.xz,float2(-.0539,.0785));
                p.xz+=float2(-sin(habit),cos(habit*3))*crown*.31;
                p.y+=dot(input.pos.xz,float2(-cos(habit),sin(habit)))*crown*.17;
                if(species==1){p.xz*=1+.15*crown; p.y-=.14*max(0,input.pos.y-3.8);}
                if(species==2 || species==4)p.xz*=1-.084*crown;
                float phase=dot(world,float3(.25,.11,.14));
                float gust=sin(1.12*time+phase)+.47*sin(2.18*time+1.35*phase);
                float flutter=sin(3.13*time+phase*7+2.1*input.pos.y)+.39*sin(6.05*time-14.1*phase+input.uv.x*39);
                p.xz+=float2(-axis.x,axis.y)*(.058*gust*smoothstep(1.9,7.4,input.pos.y)+.051*abs(flex)*flutter);
                p.y+=abs(flex)*(.025*gust+.038*flutter);
            }
            if (_Style.x==4)
            {
                float wave=sin(time*1.12+dot(world.xz,float2(.25,.14)))+.51*sin(time*2.18+dot(world.xz,float2(1.53,-.81)))+
                    .28*sin(time*4.19+dot(world.xz,float2(6.42,2.21)));
                float h=max(0,p.y), reach=_Style.w;
                if(reach>0)
                    p.y=lerp(p.y,-.018,smoothstep(.68*reach,reach,distance(GetCameraPositionWS(),origin)));
                p.xz+=float2(-axis.x,axis.y)*wave*h*(reach>0 ? .169 : .036*h);
            }
            if (_Style.x==5) o.aux.xy=float2(-p.x,p.z)*.6;
            if (_Style.x==7)p.y+=.009*(1+sin(dot(origin.xz,float2(-.93,.51))+2.2*time))*(p.z+.59);
            if (_Style.x==8)o.tint.a*=1-smoothstep(.68*_Style.w,_Style.w,distance(GetCameraPositionWS(),origin));
            o.world=TransformObjectToWorld(p);
            o.normal=TransformObjectToWorldNormal(input.normal);
            o.clipPos=TransformWorldToHClip(o.world);
            return o;
        }

        float3 _LightDirection;
        Surface CampusShadow(Vertex input)
        {
            Surface o=CampusVertex(input);
            o.clipPos=ApplyShadowClamping(TransformWorldToHClip(ApplyShadowBias(o.world,o.normal,_LightDirection)));
            return o;
        }

        float Coverage(Surface s) : SV_Target
        {
            if(_Clip>0.)clip(SAMPLE_TEXTURE2D(_BaseMap,sampler_BaseMap,s.uv).a*s.tint.a-_Clip);
            return s.clipPos.z;
        }
        ENDHLSL

        Pass
        {
            Name "Campus"
            Tags { "LightMode"="UniversalForwardOnly" }
            Blend [_Src] [_Dst]
            ZWrite [_ZWrite]
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex CampusVertex
            #pragma fragment CampusFragment
            #pragma multi_compile_instancing
            // Both materials are built at runtime, so retain both paths.
            #pragma multi_compile_local_fragment _ HUMMER_VEGETATION
            #include_with_pragmas "../../Runtime/Sunlight.hlsl"
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "CampusLight.hlsl"
            ENDHLSL
        }
        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ColorMask 0
            ZWrite On
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex CampusShadow
            #pragma fragment Coverage
            #pragma multi_compile_instancing
            ENDHLSL
        }
        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On
            ColorMask R
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex CampusVertex
            #pragma fragment Coverage
            #pragma multi_compile_instancing
            ENDHLSL
        }
        Pass
        {
            Name "MotionVectors"
            Tags { "LightMode"="MotionVectors" }
            ColorMask RG
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex BallMotion
            #pragma fragment VelocityFrag
            #include "../../Runtime/Motion.hlsl"
            // CampusWorld and its batches use camera motion. Only the
            // rigid, opaque practice ball requests per-object motion.
            MotionSample BallMotion(float3 p : POSITION) { return ObjectMotion(p,p); }
            ENDHLSL
        }
    }
}
