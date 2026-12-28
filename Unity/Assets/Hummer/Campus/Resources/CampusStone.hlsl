float2 DappleUV(float2 st)
{
    return float2(st.y,st.x*.63+st.y*.25)*.61;
}

// Same finish IDs and texture coordinates as src/architecture.js.
// Read local depth through the recessed jaali, windows and reading bays.
void Elevation(float3 vSite, float3 vDetail, float2 vRoom, float3 vSight,
               inout float3 diffuseColor, inout float3 totalEmissiveRadiance)
{
    float2 st=vDetail.xy;

    float2 ray=vSight.xy/max(.4,vSight.z);
    float layer=vDetail.z;
    // One draw contains several finishes. Take screen derivatives together,
    // before branching on the finish or wrapping any atlas coordinates.
    float2 surface=st, offset=clamp(ray,-3.,3.)*.039;
    float3 look=float3(0,0,0);
    if(layer>=2.5 && layer<3.5){
      look=SafeNormalize(vSight);
      surface=float2(.45-.19*Bearing(look.xz)+dot(vSite.xz,float2(.006,.004)),
                     clamp(.473-look.y*.61+vSite.y*.003,.025,.975));
      offset=float2(vRoom.x,vSite.y)-ray*2.32;
    }
    float2 dx=ddx(surface), dy=ddy(surface);
    float2 ox=ddx(offset), oy=ddy(offset);
    if(layer<.5){
      if(vRoom.y>.5) {
        float2 uv=float2(st.x*.105,.755+.24*frac(st.y*.47));
        float2 scale=float2(.105,.24*.47);
        diffuseColor.rgb*=SAMPLE_TEXTURE2D_GRAD(_Rooms,sampler_TrilinearRepeat,uv,dx*scale,dy*scale).rgb;
      } else {
        // Smooth pale cast stone has fine pitting and mineral runs,
        // especially at ground level and on the sheltered returns.
        float grit=SAMPLE_TEXTURE2D_GRAD(_Bond,sampler_TrilinearRepeat,st*.37,dx*.37,dy*.37).a;
        float run=SAMPLE_TEXTURE2D_GRAD(_Bond,sampler_TrilinearRepeat,st/10.91,dx/10.91,dy/10.91).a;
        diffuseColor.rgb*=.898+.107*grit+.119*run;
      }
    } else if(layer<1.5){
      float4 fired=SAMPLE_TEXTURE2D_GRAD(_Bond,sampler_TrilinearRepeat,st/9.37,dx/9.37,dy/9.37);
      float2 scale=float2(.054,.069);
      float streak=SAMPLE_TEXTURE2D_GRAD(_Bond,sampler_TrilinearRepeat,st*scale+.42,dx*scale,dy*scale).a;
      float dry=smoothstep(.16,1.14,vSite.y+.57*streak);
      float patina=smoothstep(.47,.96,streak)*(.34+.66*fired.a);
      float3 brick=fired.rgb*(.93+.163*fired.a)*(.79+.21*dry);
      diffuseColor.rgb*=lerp(brick,brick*.82+float3(.117,.098,.071),patina);
    } else if(layer<2.5){
      float scale=vRoom.y>6.5 ? .98 : .592;
      float2 uv=st*scale, ux=dx*scale, uy=dy*scale;
      float mask=SAMPLE_TEXTURE2D_GRAD(_Fretwork,sampler_TrilinearRepeat,uv,ux,uy).r;
      float side=max(SAMPLE_TEXTURE2D_GRAD(_Fretwork,sampler_TrilinearRepeat,uv-offset*.5,ux-ox*.5,uy-oy*.5).r,
                     SAMPLE_TEXTURE2D_GRAD(_Fretwork,sampler_TrilinearRepeat,uv-offset,ux-ox,uy-oy).r);
      float2 back=st-ray*.77;
      float2 cell=frac(back*float2(.57,.175));
      float2 border=smoothstep(float2(.011,.057),float2(.053,.105),.5-abs(cell-.5));
      float frame=border.x*border.y;
      float slab=1.-smoothstep(.23,.31,abs(cell.y-.62));
      float light=.17+.34*smoothstep(.2,.9,cell.y);
      if(vRoom.y>4.5&&vRoom.y<5.5){
        // Offset rooms on the two sides of the Atrium, seen through
        // the stone ribs and the recessed metal window frames.
        float wing=step(0.,back.x);
        float storey=floor(back.y*.175);
        float occupied=step(.5,(2.*frac(.5*(storey+wing))));
        float span=1.-smoothstep(4.22,5.28,abs(abs(back.x)-16.82));
        light+=span*occupied*.87;
        light+=.62*smoothstep(17.4,18.3,back.y)*(1.-smoothstep(6.4,9.73,abs(back.x)));
      }
      float3 inner=lerp(float3(.045,.037,.051),float3(.16,.12,.091),frame);
      float patina=.902+.046*sin(dot(floor(uv),float2(8.71,25.9)))+.17*SAMPLE_TEXTURE2D_GRAD(_Bond,sampler_TrilinearRepeat,st*.049,dx*.049,dy*.049).a;
      diffuseColor.rgb*=lerp(lerp(inner,float3(.39,.31,.24),side),float3(1.09,1.04,.91)*patina,mask);
      totalEmissiveRadiance+=float3(.56,.311,.13)*(1.-mask)*(1.-side)*frame*light*(.12+slab);
    } else if (layer<3.5){
      float3 reflection=SAMPLE_TEXTURE2D_GRAD(_Scenery,sampler_TrilinearRepeat,surface,dx,dy).rgb;
      float edge=pow(1.-clamp(look.z,0.,1.),3.);
      float2 inside=(st-.5)*.77+.5-ray*.18;
      float sh=clamp((1.-st.y)*3.8,.22,1.);
      sh*=.64+.36*smoothstep(.0,.16,min(st.x,1.-st.x));
      float blind=.81+.19*sin(inside.x*31.);
      float shade=1.-.36*smoothstep(.33,.49,abs(frac(inside.x*8.)-.5));
      float curtain=smoothstep(.16,.27,abs(inside.x-.5)+.018*sin(inside.y*9.));
      blind=lerp(.84,blind*shade,curtain);
      float3 glowLine=float3(1.8,.85,.28)*(1.-smoothstep(.005,.024,abs(inside.y-.84)))
        *(1.-smoothstep(.08,.35,abs(inside.x-.5)))*step(.18,diffuseColor.r);
      float lamp=step(.18,diffuseColor.r);
      float3 room=diffuseColor.rgb*blind*sh+glowLine;
      room*=lerp(.48,1.12,smoothstep(.04,.72,inside.y));
      room+=float3(.19,.092,.021)*lamp*(1.-smoothstep(.05,.34,abs(inside.y-.86)));
      if(vRoom.y>7.5){
        room*=float3(.26,.39,.41);
        room+=float3(.008,.035,.049);
        reflection*=.64;
      }else if(vRoom.y>1.5){
        float base=vRoom.y>2.5&&vRoom.y<3.5 ? .98 : 0.;
        float row=vRoom.y>5.5?3.:vRoom.y;
        float t=(offset.y-base)/3.92;
        float run=offset.x/15.64+.45;
        float bay=floor(run);
        float id=frac(sin(bay*8.314+3.54)*537.344);
        float u=lerp(frac(run),1.-frac(run),step(.49,id));
        float2 uv=float2(u,(4.-row+clamp(t,.025,.975))*.25);
        float2 scale=float2((id>=.49 ? -1. : 1.)/15.64,step(.025,t)*step(t,.975)*.25/3.92);
        float3 scene=SAMPLE_TEXTURE2D_GRAD(_Rooms,sampler_TrilinearRepeat,uv,ox*scale,oy*scale).rgb;
        scene*=lerp(float3(.535,.612,.676),float3(1.07,1.,.896),id);
        float3 floorTint=lerp(float3(.29,.14,.071),float3(.088,.05,.04),clamp(-t*2.,0.,1.));
        room=lerp(floorTint,scene,smoothstep(.01,.09,t));
        room*=1.24-.68*smoothstep(1.,1.64,t);
        sh=.94;
        reflection*=.56;
      }
      float stripe=1.-smoothstep(.014,.074,abs(surface.y+surface.x*.82-.96));
      totalEmissiveRadiance+=lerp(room,reflection,.28+.52*edge)*(.48+.36*sh);
      totalEmissiveRadiance+=float3(.052,.046,.032)*stripe;
      diffuseColor.rgb*=.14;
    } else if(layer<4.5){
      totalEmissiveRadiance+=float3(2.2,1.15,.39)*diffuseColor.rgb;
    } else {
      float2 tile=st*float2(1.36,1.04);
      float2 au=abs(frac(tile)-.5);
      float joint=smoothstep(.486,.499,max(au.x,au.y));
      float grain=SAMPLE_TEXTURE2D_GRAD(_Bond,sampler_TrilinearRepeat,st*.157,dx*.157,dy*.157).g;
      float side=1.-smoothstep(7.36,9.94,abs(st.x));
      float band=lerp(1.,.89,step(.41,abs(frac(tile.y*.25)-.5)));
      float stone=.87+.084*sin(dot(floor(tile),float2(23.89,1.78)));
      float marginLine=abs(abs(st.x)-7.31);
      float edge=1.-smoothstep(.018,.028,min(marginLine,abs(marginLine-.073)));
      float ring=length(st)*.473;
      float seam=abs(ring-1.88);
      float2 petal=float2(abs(st.x)+abs(st.y),max(abs(st.x),abs(st.y))*1.414);
      float star=abs(min(petal.x,petal.y)*.473-1.78);
      float rim=min(star,min(seam,abs(seam-.081)));
      float inlay=1.-smoothstep(.011,.022,rim);
      diffuseColor.rgb*=stone*band*(1.-.25*joint)*(.39+side*.61)+grain*.21;
      diffuseColor.rgb*=lerp(float3(1.,1.,1.),float3(.54,.29,.15),max(inlay,edge));
      float2 dist=float2(st.x,abs(st.y)-16.);
      totalEmissiveRadiance+=float3(.23,.128,.055)/(1.+dot(dist,dist)*.128);
      // Warm light filtered through the side panels falls onto
      // the honed floor near each end of the covered walk.
      float rimLight=smoothstep(4.51,9.98,abs(st.x))*smoothstep(12.3,18.16,abs(st.y));
      float dappling=1.-SAMPLE_TEXTURE2D_GRAD(_Fretwork,sampler_TrilinearRepeat,DappleUV(st),DappleUV(dx),DappleUV(dy)).r;
      totalEmissiveRadiance+=float3(.162,.092,.046)*rimLight*(.43+dappling);
    }
    if(layer<4.5) diffuseColor.rgb*=.61+.39*smoothstep(0.,1.15,vSite.y);
}

float3 hashStone(float2 p)
{
    float3 v=frac(p.xyx*float3(.1031,.103,.0973));
    v+=dot(v,v.yzx+33.33);
    return frac((v.xxy+v.yzz)*v.zyx);
}

// Resolve the original street frame at intersections and keep each slab in
// simulation units, independent of the resolution of the campus canvas.
void Pavement(float3 positionWS, float2 vMapUv, inout float3 diffuseColor,
              inout float3 normalWS, inout float roughness)
{
    float2 p=float2(-positionWS.x,positionWS.z);
    float hard=smoothstep(.002,.072,diffuseColor.r-diffuseColor.g);
    int4 candidates=(int4)(SAMPLE_TEXTURE2D(_StreetIndex,sampler_PointClamp,vMapUv)*255.+.5);
    int id=0;
    for(int k=0;k<4;k++){
      int next=candidates[k];
      if(next==0) break;
      float4 frame=_StreetAxes[next];
      float3 dims=_StreetSize[next].xyz;
      float2 delta=p-frame.zw;
      float end=abs(dot(delta,frame.xy)-dims.z*.5)-dims.z*.5;
      float side=abs(dot(delta,float2(-frame.y,frame.x)))-dims.x*.5;
      if(side<=0. && end<.05){id=next;break;}
      if(id==0 && side<=.35 && end<dims.x*.5+.35)id=next;
    }
    float4 axis=_StreetAxes[id];
    float3 size=_StreetSize[id].xyz;
    float2 across=float2(-axis.y,axis.x);
    float2 local=float2(dot(p-axis.zw,across)+size.x*.5,dot(p-axis.zw,axis.xy));
    float border=min(local.x,size.x-local.x);
    float road=step(10.,size.x);
    float stone=hard*(1.-road)*step(.1,size.x);
    float2 footprint=fwidth(p);
    float4 grain=SAMPLE_TEXTURE2D(_GrainMap,sampler_TrilinearRepeat,p*float2(.29,.35))-.5;
    float4 dust=SAMPLE_TEXTURE2D(_GrainMap,sampler_TrilinearRepeat,mul(float2x2(.52,.73,-.73,.52),p))-.5;
    float3 mottling=SAMPLE_TEXTURE2D(_GrainMap,sampler_TrilinearRepeat,mul(float2x2(.037,.108,-.108,.037),p)).rgb-.5;
    float aggregate=grain.a*.72+dust.a;
    float grit=grain.r*.173+dust.r*.17+grain.b*.111+dust.b*.094+aggregate*.67;
    // Narrow courses of fired brick cap the broader sandstone slabs.
    float2 irregular=grain.gr*.006+dust.rg*.007;
    float2 stepSize=float2(size.y,size.y*1.86);
    float2 bricks=(local+irregular)/stepSize;
    bricks.y+=(1.-1./1.86)*(2.*frac(.5*floor(bricks.x)));
    if(border<0.){
      stepSize=float2(.23,.36);
      bricks=float2(border+irregular.x,local.y+irregular.y)/stepSize;
      if(local.x>0.)across=-across;
    }
    // Each street has its own mix of stone, polish and settling.
    // Fade their differences as the courses shrink below a few pixels.
    float3 variation=hashStone(floor(bricks)+float(id)*float2(7.,13.))-.5;
    float slab=variation.x;
    float resolution=max(footprint.x,footprint.y);
    float resolved=1.-smoothstep(.062,.23,resolution);
    float tone=slab*resolved;
    float2 tile=frac(bricks);
    float2 edges=(.5-abs(tile-.5))*stepSize;
    float edge=min(edges.x,edges.y);
    float2 bevelN=edges.x<edges.y?across*sign(tile.x-.5):axis.xy*sign(tile.y-.5);
    float pixel=dot(abs(bevelN),footprint);
    float chip=smoothstep(.12,.49,dust.r-.38*dust.a)*smoothstep(.04,.39,grain.g+.23*grain.r);
    float corner=1.-smoothstep(.007,.042,max(edges.x,edges.y));
    float groove=.0046+.0035*grain.r+.0028*dust.g+.012*chip+.002*variation.z+.003*corner;
    float joint=1.-smoothstep(max(0.,groove-pixel*.42),groove+pixel*.59+.001,edge);
    float bevel=1.-smoothstep(.003,.018+pixel,edge);
    float close=1.-smoothstep(.02,.086,pixel);
    float lightRim=dot(bevelN,float2(-.6,.78));
    float lip=(1.-smoothstep(.0,.037+chip*.024,edge))*close;
    // Sandstone laminations turn with each slab. Ferric stains and pale
    // seams wear away first on the smoother, frequently travelled strip.
    float band=sin(dot(local,float2(17.+slab*14.,6.-slab*9.))+7.*grain.g+1.4*dust.r+slab*7.);
    float worn=1.-smoothstep(.8,2.1,abs(local.x-size.x*.5+.31*mottling.g));
    float striation=band*.036+.126*smoothstep(.82,.995,band)*smoothstep(-.05,.28,grain.g);
    striation*=(1.-.54*worn)*(1.-smoothstep(.006,.045,resolution));
    float oxides=smoothstep(.18,.43,dust.g+.29*grain.r+.21*mottling.r);
    float3 stoneRGB=diffuseColor.rgb*((1.+grit*(1.-.16*worn)-.24*chip+.183*grain.g+striation)+
      float3(.215,.236,.262)*tone+float3(.09,.088,.071)*mottling.g);
    stoneRGB*=1.-float3(.07,.146,.195)*oxides;
    // The long walk by the courts has a warmer fired finish than the
    // pale stone on the approach to the Atrium. Keep the border intact.
    float central=1.-step(.05,abs(axis.z+10.*2.789719626168224)+abs(axis.w-60.*2.789719626168224));
    stoneRGB*=1.+float3(.050,-.14,-.24)*central*smoothstep(.12,.56,border);
    stoneRGB*=1.+float3(.101,-.032,-.146)*variation.y*resolved;
    stoneRGB*=1.-(.18-.17*variation.z)*lip;
    stoneRGB*=1.+bevel*(.225*lightRim-.049)*close;
    stoneRGB=lerp(stoneRGB,stoneRGB*.26+float3(.021,.014,.012),joint*.86*close);
    float3 turf=diffuseColor.rgb*float3(.87,.95,.94)*(1.+.55*grain.r+.34*mottling.g+.24*dust.g+.17*dust.b+.5*aggregate);
    turf=lerp(turf,float3(.26,.151,.075),.26*smoothstep(.15,.5,mottling.r-.43*grain.g));
    // Rolled clay, chalk markings and mown turf on the Sunken Field.
    float2 field=p/2.789719626168224-float2(-46.,0.);
    if(length(field/float2(18.,17.))<1.){
      float stripe=sin(field.x*1.64+.08*mottling.g);
      turf*=.94+.115*smoothstep(-.33,.33,stripe);
      turf*=1.+.09*mottling.g-.09*grain.b;
      float scuff=(1.-smoothstep(.25,1.22,abs(field.x+.27*mottling.g)))*
        (1.-smoothstep(.28,1.8,abs(abs(field.y)-4.72)));
      float track=sin(p.x*3.14+.39*grain.g);
      float3 clay=diffuseColor.rgb*float3(.91,.91,.96)*(1.+1.3*grit+.22*grain.g+.18*mottling.g-.19*scuff+.035*track);
      // Broken chalk at the popping and return creases. Filter at
      // grazing angles, preserving the worn line on the original texture.
      float2 crease=abs(field)*2.789719626168224;
      float end=abs(crease.y-13.87);
      float chalk=min(max(end-.034,crease.x-3.08),
                      max(abs(crease.x-2.19)-.034,abs(crease.y-15.95)-2.08));
      float aa=max(.012,resolution*.66);
      float paint=(1.-smoothstep(-aa,aa,chalk+.023*grain.r))*saturate(.81+.26*dust.r+.18*grain.g);
      clay=lerp(clay,float3(.86,.78,.56),paint);
      turf=lerp(turf,clay,hard);
    }
    float3 macadam=diffuseColor.rgb*float3(.72,.82,.94)*(1.+grit+.175*grain.b+.12*mottling.g);
    diffuseColor.rgb=lerp(lerp(turf,macadam,road*smoothstep(-.23,.0,border)),stoneRGB,stone);
    // Feet polish the faces while the chipped lips stay dry and matte.
    float finish=resolved*(.145*variation.y+.042*variation.z+.078*mottling.g+.014)+lip*.118;
    roughness=clamp(.93-stone*(.14+.106*worn-finish)+.18*grain.r-.37*aggregate,.54+.06*stone,1.);
    float relief=.00122*aggregate+.0017*dust.r+.0023*grain.r+.0026*striation*stone;
    float3 dx=ddx(positionWS), dy=ddy(positionWS);
    float3 sx=cross(dy,normalWS),sy=cross(normalWS,dx);
    float det=dot(dx,sx);
    float3 slope=(sx*ddx(relief)+sy*ddy(relief))*sign(det)/max(.0000001,abs(det));
    float2 tilt=(across*variation.y+axis.xy*variation.z)*(.022*resolved);
    float2 nudge=(grain.rb+dust.gr)*.055+stone*(tilt+bevelN*bevel*close*(.29+.12*variation.z));
    normalWS=SafeNormalize(normalWS+float3(-nudge.x,0.,nudge.y)-slope);
}
