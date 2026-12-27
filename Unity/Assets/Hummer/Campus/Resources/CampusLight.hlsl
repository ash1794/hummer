#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareExposureTexture.hlsl"

float2 LibraryUV(float3 site, float3 ray, float radius)
{
    float2 d=normalize(ray.xz);
    float along=site.z*d.y;
    float travel=sqrt(max(.001,radius*radius-site.z*site.z+along*along))-along;
    float2 hit=float2(0,site.z)+travel*d;
    float altitude=site.y-2.92+travel*ray.y/max(.01,length(ray.xz));
    return float2(.5+atan2(hit.y,hit.x)/PI,clamp(.5+altitude/radius,.002,.998));
}

float3 ReadingBays(float3 site, float3 ray)
{
    float3 wall=SAMPLE_TEXTURE2D(_Buildings,sampler_TrilinearClamp,LibraryUV(site,ray,45)).rgb;
    float4 leaves=SAMPLE_TEXTURE2D(_Trees,sampler_TrilinearClamp,LibraryUV(site,ray,19));
    float fresnel=pow(saturate(1-abs(ray.x)),3);
    float glow=pow(saturate(dot(ray,normalize(float3(1,.17,-.67)))),17);
    return lerp(wall,leaves.rgb,leaves.a*.96)+float3(.075,.093,.096)+
        float3(.117,.086,.052)*glow+float3(.12,.15,.17)*fresnel;
}

// The pool reflects the two actual neighbouring elevations at their
// measured distances. The lanes track the same moving wave normal.
float3 Pool(float2 p,float3 ray,float3 light)
{
    float t=_Time.y;
    float3 waves=sin(float3(dot(p,float2(2.69,4.11))+t*.93,
        dot(p,float2(-7.21,4.29))-t*1.31,dot(p,float2(12.61,8.2))+t*1.89));
    float2 slope=float2(.014*waves.x+.009*waves.y,.011*waves.x-.013*waves.z);
    float2 q=p+slope*1.1;
    float axis=abs(frac(q.x*.4)-.5)*2.5;
    float lane=min(max(axis-.088,abs(q.y)-10.5),max(axis-.49,abs(abs(q.y)-10.5)-.088));
    float aa=clamp(fwidth(lane)*.7,.004,.19);
    float3 water=lerp(float3(.016,.13,.24),float3(.09,.56,.79),smoothstep(-aa,aa,lane));
    water*=light*(.98+.09*sin(q.y*5+waves.x)*waves.y+.055*waves.z);
    float3 surface=normalize(float3(slope.x,1,slope.y));
    float3 mirror=reflect(ray,surface);
    float3 sky=lerp(float3(.96,.82,.69),float3(.26,.52,.80),saturate(mirror.y*1.45));
    float4 wall=mirror.x>0 ? _PoolEast : _PoolWest;
    float2 hit=float2(p.y,0)+mirror.zy*abs(wall.x-p.x)/max(.01,abs(mirror.x));
    float edge=min(min(hit.x-wall.y,wall.z-hit.x),wall.w-hit.y);
    float bays=mirror.x>0 ? 3.1 : 8.8;
    float2 grid=abs(frac(float2((hit.x-wall.y)/bays,hit.y/3.45))-.5);
    float opening=mirror.x>0 ? 1-smoothstep(.18,.25,max(grid.x,grid.y*.76)) : 1-smoothstep(.096,.123,grid.x);
    float3 brick=lerp(float3(.41,.217,.15),float3(.099,.16,.215),opening);
    brick+=float3(.07,.04,.01)*smoothstep(.44,.5,grid.y);
    float3 reflection=lerp(sky,brick,smoothstep(-.18,.16,edge)*.79);
    float glancing=pow(saturate(1-dot(-ray,surface)),3);
    float glint=pow(saturate(dot(mirror,normalize(float3(-.60,.47,.78)))),256);
    return lerp(water,reflection,.12+.62*glancing)+float3(1,.82,.57)*glint*.56;
}

float4 CampusFragment(Surface s, FRONT_FACE_TYPE front : FRONT_FACE_SEMANTIC) : SV_Target
{
    UNITY_SETUP_INSTANCE_ID(s);
    float4 paint=SAMPLE_TEXTURE2D(_BaseMap,sampler_BaseMap,s.uv)*s.tint;
    clip(paint.a-_Clip);
    if (_Multiply>0)return float4(lerp(1.0,paint.rgb,paint.a),1);

    int kind=(int)_Style.x;
    float3 reflectX=float3(-1,1,1);
    float3 site=s.world*reflectX;
    float3 eye=GetCameraPositionWS()-s.world;
    float3 ray=SafeNormalize(-eye)*reflectX;
    float3 n=SafeNormalize(s.normal);
    float3 glow=_Glow.rgb;
    float roughness=_Style.z;
    bool foliage=kind==3 && abs(s.detail.x)>.01;
    if (!foliage && kind!=4) n*=IS_FRONT_VFACE(front,1.0,-1.0);
    if (kind==1)
    {
        float3 lateral=float3(-n.z,0,n.x);
        float3 sight=float3(dot(eye,lateral),eye.y,dot(eye,n));
        Elevation(site,float3(s.uv,s.detail.x),s.detail.zy,sight,paint.rgb,glow);
    }
    else if (kind==2) Pavement(s.world,s.uv,paint.rgb,n,roughness);
    else if (kind==3)
    {
        paint.rgb/=max(.59,paint.a);
        if(!foliage)
        {
            float2 grain=s.aux.xy;
            grain.x+=.029*sin(grain.y*5.3)+.012*sin(grain.y*12);
            float2 uv=(float2(s.aux.z,0)+.034+.932*frac(grain))*float2(.25,.2);
            float3 fiber=SAMPLE_TEXTURE2D_GRAD(_BaseMap,sampler_BaseMap,uv,ddx(grain)*float2(.25,.2),ddy(grain)*float2(.25,.2)).rgb;
            float ridge=(1-smoothstep(6,16,length(eye)))*(dot(fiber,float3(.5,.35,.15))-.14);
            paint.rgb*=clamp(1+2.59*ridge,.48,1.77);
        }
        if(s.detail.y>-.088)
        {
            float fibre=paint.r;
            float soil=smoothstep(.58,1.04,s.detail.y);
            float3 lime=float3(.73,.66,.53)*(.58+1.33*fibre)*(1-.56*soil);
            paint.rgb=lerp(paint.rgb,lime,smoothstep(.012,.088,s.detail.y+.33*fibre)*smoothstep(.02,.113,fibre));
        }
    }
    else if (kind==4) glow+=paint.rgb*(float3(.047,.089,.145)+float3(.21,.12,.01)*s.detail.y);
    else if (kind==9)
    {
        float2 tile=float2(s.uv.x,1-s.uv.y)*float2(26,28);
        float2 fleck=float2(SAMPLE_TEXTURE2D(_Grit,sampler_TrilinearRepeat,tile*.76).r,
            SAMPLE_TEXTURE2D(_Grit,sampler_TrilinearRepeat,tile*.213).r)-.5;
        float width=max(fwidth(tile.x),fwidth(tile.y));
        tile.x+=2*frac(floor(tile.y)*.5);
        float2 rim=abs(frac(tile*float2(.5,1)+.5)-.5)*float2(2,1);
        float edge=min(rim.x,rim.y),close=1-smoothstep(.017,.057,width);
        float seam=(1-smoothstep(.003,.006+width*.76,edge))*close;
        float lip=(1-smoothstep(.005,.015+width,edge))*close;
        paint.rgb*=1+.18*fleck.x+.097*fleck.y+.11*lip-.58*seam;
        n=normalize(n+float3(-fleck.x*.078,0,fleck.y*.057));
    }

    float3 rgb=paint.rgb;
    if (kind==6) rgb=ReadingBays(site,ray);
    else if (_Style.y<.5)
    {
        float4 coord=TransformWorldToShadowCoord(s.world,false);
        Light sun=GetMainLight(coord,true,false);
        float3 direct=sun.color*sun.shadowAttenuation*sun.distanceAttenuation;
        float3 light=EvaluateAmbientProbeSRGB(n)+direct*saturate(dot(n,sun.direction));
        light+=float3(.033,.048,.073)*saturate(dot(n,normalize(float3(-3,4,-4))));
        if(foliage)light+=float3(.17,.195,.215)+float3(.44,.33,.12)*sun.color*smoothstep(.61,.99,dot(SafeNormalize(eye),sun.direction));
        float highlight=pow(saturate(dot(n,SafeNormalize(SafeNormalize(eye)+sun.direction))),lerp(114,10,roughness));
        rgb=kind==5 ? Pool(s.aux.xy,ray,light) : paint.rgb*light+glow+direct*highlight*.065*(1-roughness);
    }
    float3 lit=BlendDistanceFog(rgb,s.clipPos)*GetPreExposureMultiplier();
    return float4(max(lit,0),paint.a);
}
