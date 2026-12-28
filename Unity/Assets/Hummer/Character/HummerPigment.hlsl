// Pigment and rest-space growth functions ported from src/hummer.js and
// src/cat.js. The coat and iris coordinates stay in the original cat space.
float4 HairTexture(float2 uv) { return SAMPLE_TEXTURE2D(_CoatGrain,sampler_CoatGrain,uv); }
float4 CoatTexture(float2 uv) { return SAMPLE_TEXTURE2D(_FibreMap,sampler_FibreMap,uv); }
float4 Atlas(float2 uv) { return SAMPLE_TEXTURE2D(_Pigments,sampler_Pigments,uv); }

// The campus cats have their own markings in rest space, so a grey
// tabby keeps its stripes while running and the bib follows the chest.
// A single sample supplies the short hair. Only Hummer needs the atlas.
float3 Resident(float3 p,float3 baked)
{
    float ax=abs(p.x), y=p.y;
    float kind=_Tint.w;
    float hair=CoatTexture(float2(p.z+.24*ax,.31*y-.18*p.z)*3.45).r-.5;
    float tufts=.023*hair+.006*sin(39.*ax+12.*y);
    float face=smoothstep(.39,.71,p.z)*smoothstep(.99,1.19,y);
    float jaw=face*(1.-smoothstep(1.115,1.22,y+ax*.46+tufts));
    float bib=smoothstep(.34,.58,p.z-.58*ax+tufts)*(1.-smoothstep(.90,1.136,y));
    float belly=(1.-smoothstep(.54,.72,y+.45*ax))*(1.-smoothstep(.18,.27,ax));
    float socks=1.-smoothstep(.105,.168,y+tufts+.026*sin(p.z*8.+kind));
    float blaze=face*(1.-smoothstep(.034,.063,ax+.16*(y-1.16)+tufts));
    float flank=1.-smoothstep(.7,1.09,y-.51*ax);
    float phase=p.z*30.+ax*4.+3.*sin(5.*y+1.3*p.z)+tufts*30.;
    float stripe=smoothstep(.13,.94,sin(phase))*(1.-smoothstep(.34,.52,abs(p.z)));
    float bars=smoothstep(.14,.78,sin(68.*y+21.*p.z+tufts*24.));
    float mark=lerp(stripe,bars,1.-smoothstep(.29,.51,y));
    float brow=1.-smoothstep(.045,.20,baked.r+.014*hair);
    mark=lerp(mark,brow,face);
    float white=max(socks,max(bib,jaw));
    if(kind<1.5) { // Chai, blue silver with a broken white blaze
        white=max(white,max(.6*belly,blaze));
    } else if(kind<2.5) { // Footnote, dark tuxedo with clean white paws
        white=max(white,blaze*.68);
        flank*=.56;
        mark*=.32;
    } else if(kind<3.5) { // Nimbu, cream and honey
        white=max(white,max(.79*belly,blaze));
        mark*=.64;
    } else if(kind<4.5) { // Toofan, charcoal tabby
        white=.81*jaw+.14*bib;
        flank*=.86;
    } else { // Miso, mottled patches with a dark half mask
        float pie=.57*sin(12.*p.z+4.*p.x)+.38*cos(17.*y-8.*p.z+3.*p.x);
        mark=lerp(smoothstep(.21,.44,pie+tufts),smoothstep(-.07,.11,p.x+tufts),face);
        white=max(white,max(blaze,.80*belly));
    }
    float3 body=lerp(_Tint.rgb,_Flank.rgb,flank*.89);
    body=lerp(body,_Ink.rgb,mark*.89);
    return lerp(body,_Bib.rgb,saturate(white))*(.947+.43*hair);
}

float3 CoatColor(float3 albedo, float3 P, float vType, float3 vPigmentUV)
{
    if(_Tint.w>.5) return Resident(P,albedo);
    float faceMask = smoothstep(.724,.771,vType)*(1.-step(.95,vType));
    float ax=sqrt(.00039+P.x*P.x);
    // Rest-space growth directions react to the cheek bones, sternum and
    // wrist. Cross-fade their intensities instead of their coordinates to
    // prevent stretched reflections or mirrored stripes down the breast.
    float bib=smoothstep(.37,.601,P.z)*smoothstep(.356,.711,P.y);
    float swirl=.009*sin(34.*P.x+18.*P.y-11.*P.z)+.006*sin(21.*P.y+27.*P.z);
    float2 bodyFlow=float2(P.y-.46*P.z+.49*ax+swirl,.2*P.z+.12*ax);
    float2 bibFlow=float2(P.x+.22*tanh(7.4*P.x+.1)*(P.y-.8)+swirl+.005*cos(39.*P.y+52.*P.x),.173*P.y+.081*P.z);
    float2 forehead=float2(P.x-.174*(P.y-1.15)*tanh(12.*P.x)+.052*P.z,.122*P.y+.107*P.z);
    float2 cheek=float2(P.y+.316*ax-.214*P.z,.18*ax-.096*P.z);
    float2 faceFlow=lerp(forehead,cheek,smoothstep(.056,.158,ax-.34*(P.y-1.19)));
    float2 flow=lerp(bodyFlow,faceFlow*1.43,faceMask);
    flow.x+=.0019*sin(69.*P.z+59.*P.x+42.*P.y)+.0013*sin(94.*P.y);
    float fibres=CoatTexture(flow*1.91).r;
    float undercoat=CoatTexture(flow*.66).r;
    float tufts=CoatTexture(flow*.197).r;
    float response=.747+.247*fibres+.165*undercoat+.097*tufts;
    float bibStrand=CoatTexture(bibFlow*2.28).r;
    float bibLock=CoatTexture(bibFlow*.38).r;
    response=lerp(response,.827+.226*bibStrand+.115*bibLock,bib*(1.-faceMask));
    // At the stop, long vertical forehead hair gives way to a
    // close nap over the nasal bridge. The pads sweep outwards.
    // Keep two separate frames to avoid a pinched UV at each eye.
    if(P.z>.74 && P.y>1.026){
      float bridge=smoothstep(.74,.864,P.z)*smoothstep(1.026,1.093,P.y);
      float offset=.0017*sin(112.*P.x+91.*P.y)+.0009*cos(149.*P.z+74.*ax);
      float2 shortHair=float2(P.x*(1.217-.74*(P.y-1.22))+offset,.39*P.y-.224*P.z);
      float2 muzzle=float2(P.y-.19*P.z+.352*ax+offset,.317*ax-.183*P.z);
      float sweep=smoothstep(.024,.08,ax+.45*(1.179-P.y));
      float down=lerp(CoatTexture(shortHair*4.96).r,CoatTexture(muzzle*4.38).r,sweep);
      float clump=CoatTexture(shortHair*1.16).r;
      float nap=1.+.348*(down-.5)+.136*(clump-.5)+.096*(fibres-.5);
      response=lerp(response,nap,bridge);
    }
    // Follow the short hairs over the carpus, then fan front to
    // back over each foot. The hocks slant toward the heel. Derive
    // these two tangents in the authored stance so the grain follows
    // each skinned wrist and never swims during a step.
    if(P.y<.42){
      float xPaw=abs(P.x)-.15;
      float hand=step(0.,P.z),leftPaw=step(0.,P.x);
      float zPaw=P.z-lerp(lerp(-.337,-.789,leftPaw),lerp(.377,.453,leftPaw),hand);
      float rise=smoothstep(.04,.252,P.y);
      float bend=lerp(.087,.023,hand)*rise-(1.-hand)*leftPaw*.088*smoothstep(.236,.424,P.y);
      float sole=1.-smoothstep(.055,.16,P.y);
      float ridge=zPaw+bend;
      float side=smoothstep(.018,.056,abs(xPaw));
      float fan=.0024*sin(64.*P.y+54.*P.z)+.0012*sin(157.*xPaw+35.*P.y);
      float toe=xPaw*(1.-sole*.91*zPaw)+.004*sin(187.*xPaw)*sole+fan;
      float2 top=float2(toe,.298*P.y-.194*zPaw);
      float2 across=float2(lerp(ridge+.33*xPaw,.78*P.y+.11*ridge,sole)+fan,.19*P.y-.257*zPaw);
      float strands=lerp(CoatTexture(top*3.61).r,CoatTexture(across*3.94).r,side);
      float wisps=lerp(CoatTexture(top*.87).r,CoatTexture(across*.78).r,side);
      float fine=.999+.258*(strands-.5)+.074*(wisps-.5);
      response=lerp(fine,response,smoothstep(.269,.42,P.y));
    }
    if(vType>.95){
      float bristle=CoatTexture(float2(vPigmentUV.x*.028,vPigmentUV.y*.009)+P.xz*.15).r;
      response*=.821+.358*bristle;
    }
    if(vPigmentUV.z>.005){
      float3 pigment=Atlas(vPigmentUV.xy).rgb;
      float3 contrast=clamp((pigment*float3(1.,1.06,1.09)-.019)*1.014,.007,1.);
      float inkWeight=clamp(vPigmentUV.z,0.,1.)*.776;
      albedo=lerp(albedo,contrast,inkWeight);
    }
    // Ear roots and temples have different growth directions. Blend
    // the grain samples to avoid stretching fibres across that turn.
    if(P.y>1.111 && P.z>.358 && P.z<.835){
      float temple=smoothstep(1.111,1.185,P.y)*smoothstep(.358,.482,P.z)*(1.-smoothstep(.769,.835,P.z));
      float2 crest=float2(P.x+.018*sin(14.*P.z+4.)*sin(9.*P.x)+.003*cos(34.*P.y+18.*P.z),.137*P.z);
      float2 swept=float2(P.y-.418*P.z+.095*ax+.006*cos(28.*P.z+19.*ax),.136*P.z);
      float side=smoothstep(.057,.144,ax-.32*(P.y-1.198));
      float strand=lerp(CoatTexture(crest*3.1).r,CoatTexture(swept*3.4).r,side);
      response*=1.+temple*(1.-smoothstep(.36,.76,albedo.r))*(1.09*(strand-.5)+.24*(undercoat-.5));
    }
    // Hummer has white hocks and a single marked forearm. Retain
    // a few softer hairs where the dark breeches taper into the sock.
    if (P.z<-.33 && P.y<.64){
      float fringe=P.y+.039*(fibres-.5)+.037*sin(11.*P.z+14.*ax);
      float sock=(1.-smoothstep(.27,.51,fringe))*smoothstep(.31,.46,-P.z);
      float cuff=smoothstep(.117,.217,P.y)*smoothstep(.07,.13,-P.x);
      albedo=lerp(albedo,float3(.79,.748,.68),sock*(.89-.72*cuff));
    }
    // Broken tabby bars follow the dark dorsal patch in rest space.
    // Leave white locks and the crown behind the ears untouched.
    if(P.z<.277 && P.z>-.535 && P.y>.576 && P.y<1.18){
      float saddle=1.-smoothstep(.19,.52,albedo.r);
      float arc=P.z+.42*ax+.047*tufts+.032*undercoat+.046*fibres;
      float bands=sin(68.*arc+.96*sin(49.*P.x-18.*P.z+17.*P.y));
      albedo*=1.+.43*bands*saddle;
      // The tabby mark sits across the withers. Taper the lower locks
      // before they reach the white flank, keeping both lobes separate.
      {
        float feather=.029*(tufts-.5)+.022*(fibres-.5)+.016*(undercoat-.5);
        float withers=smoothstep(-.38,-.26,P.z)*(1.-smoothstep(.234,.28,P.z));
        float low=1.-smoothstep(.807,.982,P.y+feather);
        float trail=1.-smoothstep(-.23,-.016,P.z+feather);
        float tips=withers*max(.46*low,.32*trail)*(1.-smoothstep(.296,.567,albedo.r));
        albedo=lerp(albedo,float3(.83,.78,.70),tips);
      }
    }
    // Hummer's left foreleg is striped above a clean white sock.
    // Anchor the darker guard hairs to the unskinned leg so the
    // colour travels with that paw through the face wash.
    if(P.x>.06 && P.y<.47 && P.z>.274){
      // The baked pigment already includes a dark wrist. Replace its outer
      // edge instead of layering a second stripe all the way round the leg.
      float fleck=.037*(tufts-.5)+.026*(fibres-.5)+.014*(undercoat-.5);
      float edge=P.y+fleck+.009*sin(41.*P.z+19.*P.x);
      float fore=smoothstep(.08,.139,P.x)*smoothstep(.115,.204,edge)*
                 (1.-smoothstep(.377,.466,edge))*smoothstep(.315,.39,P.z);
      float2 spot=float2((P.z-.468-.23*(edge-.297)+.46*fleck)/.068,
                         (edge-.296+.22*(P.x-.184))/.111);
      float patch=(1.-smoothstep(.42,1.47,dot(spot,spot)))*
                  smoothstep(.131,.196,P.x+.57*fleck+.21*(P.z-.45));
      float bars=.5+.5*sin(132.*edge-46.*P.z+2.6*undercoat);
      float3 white=float3(.84,.79,.725);
      float3 tabby=float3(.156,.098,.066)*(.65+.81*bars);
      albedo=lerp(albedo,lerp(white,tabby,patch),fore*.91);
    }
    return albedo*response;
}

float3 CoatLight(float3 outgoingLight, float3 albedo, float3 v, float3 normal, float3 sunView, float coatSun, float vType, float vClearance)
{
    float grazing=1.-abs(dot(v,normal));
    float silk=grazing*grazing*(.62+.38*grazing);
    float scatter=.062+.105*step(.95,vType);
    float3 sunlight=float3(.93,.73,.51);

      float rimLight=max(0.,dot(-v,sunView));
      sunlight+=float3(1.,.65,.33)*2.3*rimLight*rimLight;

    float3 sky=lerp(float3(.19,.235,.28),sunlight,coatSun);
    outgoingLight+=silk*sky*scatter*(.37+sqrt(clamp(albedo,0.,1.)));
    // Sky and ground bounce stay soft under a tree. Only the sun
    // warms the guard hairs and the rim of the plume.
    outgoingLight+=lerp(float3(.038,.044,.052),float3(.063,.047,.04),coatSun)*albedo;
    outgoingLight=lerp(outgoingLight, albedo*lerp(float3(.62,.663,.705),float3(.92,.874,.83),coatSun),.155);
    outgoingLight*=.45+.55*smoothstep(-.003,.092,vClearance);
    if(any(isnan(outgoingLight))||any(isinf(outgoingLight)))outgoingLight=float3(.24,.21,.19);
    outgoingLight=clamp(outgoingLight,(0.).xxx,(1.46).xxx);
    return outgoingLight;
}

float3 DetailColor(float3 vPigment, float3 vRest, float coatSurface, float earCup)
{
    float3 albedo = saturate(vPigment);
    if (_Part > 1.5 && _Dye.w > .5)
        albedo = saturate(_Dye.rgb*(.24 + 1.34*vPigment.r) + max(0.,vPigment.g-.018)*1.92);
    float3 vMark = earCup*float3(abs(vRest.x),vRest.y,.25+vRest.z);
    // Short hairs on the folds travel with the skin. Keep the wet
    // edge clear, so a slit of light survives in the last blink frame.
    if(coatSurface>.027 && coatSurface<.038){
      float2 fold=float2(vRest.x-.26*vRest.y,vRest.y+.17*vRest.x);
      float guard=HairTexture(fold*float2(4.5,2.55)).r;
      float under=HairTexture(fold*float2(2.52,.84)).r;
      albedo*=1.+.469*(guard-.5)+.182*(under-.5);
    }
    if(coatSurface > .055 && coatSurface < .065){
      float2 tissue = float2(vRest.x, vRest.y-.49*vRest.z);
      float pores = HairTexture(tissue*4.3).r;
      float speckle = HairTexture(tissue*1.83).r;
      albedo *= .855+.214*pores+.079*speckle;
      albedo *= 1.-.19*exp(-pow(abs(vRest.x)*339.,2.)) * (1.-smoothstep(-.14,-.109,vRest.y));
    }
    if(coatSurface > .18 && coatSurface < .20){
      float2 threads=float2(vRest.x+.62*vRest.z, vRest.y-.39*vRest.z);
      float weave=HairTexture(threads*float2(5.,3.)).r;
      albedo *= .839+.306*weave;
    }
    if(coatSurface > .55 && coatSurface < .9){
      float3 p = float3(abs(vRest.x),vRest.yz);
      float2 flow = float2(p.y - .36*p.z + .25*p.x, p.z+.39*p.x);
      if(coatSurface < .63) flow=float2(p.x-.28*p.z,.73*p.y-.23*p.z);
      if(coatSurface > .73) flow=float2(p.y+.36*p.x-.18*p.z,.64*p.x-.76*p.z);
      float2 uv = flow * float2(3.,.51);
      float hairs = HairTexture(uv).r;
      float shadow = HairTexture(uv*.487).r;
      if(coatSurface > .73){
        float2 blaze = float2(p.x-.33*p.y-.18*p.z,p.y+.16*p.z);
        float fore = HairTexture(blaze * float2(3.6,.67)).r;
        hairs=lerp(fore,hairs,smoothstep(-.027,.071,p.x-.15-.46*p.y));
      }
      albedo *= .815 + .271*hairs + .099*shadow;
    }
    if(abs(coatSurface-1.22)<.001){
      // The longer wisps fall across the shorter tufts. Both follow
      // the curved shaft and fade into the mipmaps at play distance.
      float a=atan2(-vRest.y,max(.0001,abs(vRest.x))),z=vRest.z;
      float wave=.0061*sin(12.*a-128.*z)+.0034*sin(19.*a+71.*z);
      float tufts=HairTexture(float2(.297*a-.39*z+wave,.213*z+.249*vRest.x)).r-.497;
      float wisps=HairTexture(float2(.502*a-1.72*z-1.1*wave,.292*z-.354*vRest.x)).r-.497;
      // Spare the bright silver bands the deeper shadows of the mantle.
      float contrast=1.-.57*smoothstep(.052,.257,albedo.r);
      float strand=1.+contrast*(.68*wisps+.45*tufts);
      albedo*=strand*strand;
    }
    if(vMark.z>.001){
      float2 cup=vMark.xy;
      float root=1.-smoothstep(-.01,.16,cup.y);
      // Sample across the full rim before fading the outer hairs. Sampling
      // only half a triangle gives undefined mip gradients along the seam.
      float2 lay=float2(cup.x-.28*vRest.z,.73*cup.y-.23*vRest.z)*float2(3.,.51);
      float backing=.815+.271*HairTexture(lay).r+.099*HairTexture(lay*.487).r;
      albedo*=lerp(1.,backing,smoothstep(.485,.528,coatSurface));
      // Only the outer ear carries a dense coat. Break up the short
      // inner hairs in two directions over the translucent cartilage.
      float2 helix=float2(cup.x-.38*cup.y,cup.y+.285*cup.x);
      float2 curl=float2(helix.x+.009*sin(16.*cup.y),helix.y*.23);
      float fibre=HairTexture(float2(1.54*cup.x+.637*cup.y+vMark.z,-cup.x+.43*cup.y)*5.3).r;
      float coat=HairTexture(curl*4.4).r;
      float front=smoothstep(.266,.3,vMark.z+cup.y*.22);
      float transmit=smoothstep(.085,.28,cup.y)*front;
      albedo*=lerp(.722+.39*coat,.847+.13*fibre+.039*coat,front);
      albedo*=float3(1.011,.963,.926);
      albedo+=float3(.059,.023,.014)*transmit;
      albedo*=1.-.23*root;
    }
    if (_Part < 1.5 && _Tint.w>.5 && (coatSurface > .55 || earCup > .5)){
      // Colour the locks along their rest length. Leave pink skin inside the ear.
      float3 tone=lerp(_Ink.rgb,_Tint.rgb,smoothstep(.012,.117,vPigment.r));
      if(earCup>.5) tone=lerp(tone,albedo,smoothstep(.04,.25,albedo.r-albedo.g));
      albedo=tone*(.87+.37*saturate(albedo.r));
    }
    return albedo;
}

float3 DetailLight(float3 outgoingLight, float3 albedo, float3 eye, float3 normal, float coatSun, float coatSurface, float3 vRest, float3 viewWS)
{
    float grazing = clamp(1. - abs(dot(eye,normal)),0.,1.);
    float fur = max(0.,coatSurface);
    outgoingLight += fur * grazing * grazing * lerp(float3(.24,.29,.34),float3(1.,.91,.81),coatSun) *
                   (.056 + .16 * sqrt(max((0.).xxx,albedo)));
    if(coatSurface > .055 && coatSurface < .065){
      float3 reflectionDir = reflect(-eye,normal);
      float highlight = max(0.,dot(reflectionDir,normalize(float3(-.136,.65,1.))));
      float glisten=HairTexture(vRest.xy*3.58).r;
      outgoingLight+=float3(.107,.083,.06)*pow(highlight,15.)*glisten*(.28+.72*coatSun);
    }
    if(abs(coatSurface-.94)<.001)
      outgoingLight=lerp(outgoingLight,albedo*(.366+.54*coatSun),.69);
    if(coatSurface < -2.5){
      float side = coatSurface < -3.5 ? -1. : 1.;
      float2 st = vRest.xy + float2(side*_Gaze.z,.0032) - _Gaze.xy;
      // Refract toward a recessed iris. Subtract the head-on ray so
      // the fitted gaze stays registered to the lids in portrait.
      float3 sight=RotateLock(_EyeFrame,viewWS)*float3(-1.,1.,1.);
      float3 axisN=normalize(float3(.325*side,.063,1.));
      float3 surfaceN=normalize(float3(vRest.xy*float2(13.64,14.1),0.)+axisN);
      float3 lensRay=refract(-sight,surfaceN,.748);
      float3 primary=refract(float3(0.,0.,-1.),surfaceN,.748);
      float3 trace=lensRay/max(.48,-dot(lensRay,axisN))-primary/max(.48,-dot(primary,axisN));
      float depth=max(.0045,.0138-3.18*dot(vRest.xy,vRest.xy));
      st+=depth*trace.xy;
      float r = length(st * float2(21.1,22.75));
      float a = r>1.e-5?atan2(st.y,st.x):0.;
      // The iris moves behind the cornea. Keep the pupil edge smooth
      // as its fibres contract into the collarette in dim light.
      // Native takes carry the behavioural response. In the field
      // the sun also drops from y=.43 to y=.17 as evening falls.
      float sunset=1.-smoothstep(.17,.43,_MainLightPosition.y);
      float aperture=_Gaze.w+.0049+.009*sunset+.003*(1.-coatSun);
      float dusk=smoothstep(.016,.034,aperture);
      float2 axis=abs(st+float2(0.,.001))/float2(min(.033,.008+.738*aperture),.028+.005*dusk);
      float pupil=lerp(axis.x+axis.y*axis.y,length(axis),.667+.333*dusk);
      float soft=max(.062,.65*fwidth(pupil));
      // Fibres run outward from the contracting iris. A broken warm
      // ring wraps the pupil and light collects under the lower rim.
      float2 fibre=float2(a*.31831,r*.068);
      float strands=HairTexture(fibre*.5).r;
      float ray=HairTexture(fibre+float2(.008*strands,.021*pupil)).r;
      float fold=1.-smoothstep(1.03+.09*strands,1.21+.15*strands,pupil+.27*(.5-ray));
      float sunArc=smoothstep(.003,.031,-st.y+.29*st.x);
      float3 eyeColour=_Tint.w>.5?_Iris.rgb:float3(.601,.630,.496);
      float3 field=outgoingLight*eyeColour*(.31+.84*ray+.532*strands);
      field=lerp(field,float3(.224,.166,.072),(.14+.36*ray)*fold);
      field+=float3(.099,.069,.022)*sunArc*(.11+strands)*smoothstep(.38,.718,r);
      field*=.52+.48*smoothstep(.97,1.19,pupil);
      field=lerp(field,float3(.008,.008,.009),smoothstep(.685,.974,r+.04*(strands-.5)));
      field*=1.-.57*smoothstep(-.003,.022,vRest.y+.15*abs(vRest.x));
      field=lerp(float3(.0017,.0027,.0042)+float3(.001,.0018,.004)*dusk,field*(1.-.56*dusk),smoothstep(1.-soft,1.+soft,pupil));

      // Both corners sit in shadow, even as the pupil dilates.
      float lid=.34*smoothstep(.025,.048,abs(vRest.x));
      field*=1.-lid;
      // The cornea reflects a broad skylight. Keep the catchlight
      // on the glass while the pupil looks around beneath it.
      float3 dome=normalize(normal+float3(vRest.xy*float2(7.,6.2)-float2(.29*side,.05),.155));
      float3 reflected=reflect(-eye,dome);
      float glass=1.-smoothstep(.72,1.11,length((vRest.xy+float2(side*.004,-.004))*float2(20.6,24.)));
      float sky=smoothstep(.064,.77,reflected.y);
      // A slightly lower, wider reflection stays visible through a
      // relaxed upper lid. Reflected rays anchor it to the moving cornea.
      float2 windowRay=reflected.xy-float2(-.23,.397);
      float2 q=float2(windowRay.x+.17*windowRay.y,windowRay.y-.16*windowRay.x);
      float pane=exp(-dot(q,q)*6.4);
      float aa=clamp(fwidth(q.x)+fwidth(q.y),.012,.46);
      // A narrow mullion and a quiet secondary return break up
      // the specular shape without turning it into a pair of dots.
      float border=max(abs(q.x)-.136,abs(q.y)-.097);
      float glint=(1.-smoothstep(-.51*aa,.59*aa,border))
        *(.16+.84*smoothstep(.008,.019+.41*aa,abs(q.x-.049)));
      glint*=min(1.,.224/aa);
      float2 bead=(q-float2(.221,.072))*float2(16.5,21.);
      glint+=.247*exp(-dot(bead,bead));
      float light=glass*(.54+.46*coatSun)*(1.-.32*dusk)*smoothstep(.02,.59,reflected.z);
      float fresnel=1.-abs(dot(dome,eye));
      float sheen=fresnel*fresnel*smoothstep(-.32,.49,reflected.y)*glass;
      field+=float3(.023,.033,.048)*(sky+.86*pane)*light+float3(.074,.11,.149)*sheen;
      // At a shallow angle the dark pupil rolls under the far lip.
      // A reflected ribbon of sky stays on the exposed glass.
      float outer=smoothstep(.27,.87,abs(sight.x));
      float2 ribbon=(reflected.xy-float2(-.864*side,.326))*float2(8.8,14.1);
      float skylight=exp(-dot(ribbon,ribbon))*smoothstep(-.45,.43,reflected.z);
      float roll=smoothstep(.64,1.,abs(sight.x));
      float horizon=smoothstep(-.02,.02,vRest.y+.27*side*vRest.x);
      float rim=1.-smoothstep(-.042,.008,side*vRest.x);
      float film=outer*glass*(.042*sky+.46*skylight+.44*roll*rim*(.19+.81*horizon));
      field+=float3(.43,.57,.69)*film*(.53+.47*coatSun);
      outgoingLight=field+float3(.92,1.02,1.08)*glint*light;
    }else if(coatSurface < -.5) {
      float reflection = smoothstep(.10,.74,reflect(-eye,normal).y);
      outgoingLight += float3(.066,.095,.116) * reflection * reflection;
      outgoingLight += max(0.,-coatSurface - 1.) * albedo;
    }
    if(coatSurface > .15){
      float3 bright = max(outgoingLight - (.69).xxx, (0.).xxx);
      outgoingLight += .31 * (1. - exp(-3.22*bright)) - bright;
    }
    if(any(isnan(outgoingLight))||any(isinf(outgoingLight))) outgoingLight=albedo*.52;
    outgoingLight=clamp(outgoingLight,(0.).xxx,(1.1).xxx);
    return outgoingLight;
}
