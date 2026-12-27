import * as T from 'three'
import {fineCoat} from './guard-hair.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {coatBytes,coatURL} from './coat-cache.js'
import {exposeSun} from './coat-light.js'
import {createCat} from './cat.js'
import {randomSeed} from './layout.js'

const pigmentURL=new URL('../model/coat-atlas.webp',import.meta.url).href
let pending,pigmentPromise
function skinSource(){
  pigmentPromise??=new T.TextureLoader().loadAsync(pigmentURL).then(tex=>{
    tex.colorSpace=T.SRGBColorSpace
    tex.anisotropy=4
    return tex
  }).catch(e=>{pigmentPromise=null;throw e})
  return pigmentPromise
}
async function loadCoat(progress,buffer){
  if(buffer===undefined)buffer=await coatBytes(progress)
  const loader=new GLTFLoader()
  if(buffer)return loader.parseAsync(buffer,'')
  return loader.loadAsync(coatURL,({loaded,total})=>{
    if(total&&loaded<total)progress?.(loaded/total)
  })
}
export function prepareHummer(bytes,progress){
  return Promise.all([skinSource(),bytes.then(buffer=>preloadCoat(progress,buffer))])
}
export function preloadCoat(progress,buffer){
  pending??=loadCoat(progress,buffer).catch(e=>{pending=null;throw e})
  return progress?pending.then(model=>{progress(1);return model}):pending
}

// Each procedural part owns a contiguous vertex range. The sculpt replaces
// the torso, head and legs. Keep articulated pieces in their original order
// with the removable scarf last so a draw-range change can toggle it.
function packDetails(mesh){
  const {geometry:geo,skeleton:{bones}}=mesh
  const keep=new Set(['iris','lid','ear','mouth','tongue','jaw','nose','whiskers','tail','tailFur','pads'])
  const {position,skinIndex}=geo.attributes
  const parts=mesh.userData.parts
  const sections=[],cloth=[]
  for(const p of parts){
    if(p.name==='scarf')cloth.push(p)
    else if(keep.has(p.name)||(p.name==='faceFur'&&bones[skinIndex.getX(p.vertexStart)].name.startsWith('Ear')))sections.push(p)
  }
  sections.push(...cloth)
  let vertices=0,indices=0,withoutScarf=0
  const spans=sections.map(p=>{
    const span={...p,vertexStart:vertices,start:indices}
    vertices+=p.vertexCount
    indices+=p.count
    if(p.name!=='scarf')withoutScarf=indices
    return span
  })
  const source=geo.index.array,index=new Uint32Array(indices),earCup=new Uint8Array(vertices)
  for(let i=0;i<spans.length;i++){
    const p=sections[i],out=spans[i]
    if(p.name==='ear')earCup.fill(1,out.vertexStart,out.vertexStart+p.vertexCount)
    for(let j=0;j<p.count;j++){
      const local=source[p.start+j]-p.vertexStart
      if(local<0||local>=p.vertexCount)throw Error('Shared vertex across Hummer parts: '+p.name)
      index[out.start+j]=out.vertexStart+local
    }
  }
  geo.setIndex(new T.BufferAttribute(index,1))
  function copy(from,to,size){
    for(let i=0;i<spans.length;i++){
      const p=sections[i],start=p.vertexStart*size
      to.set(from.subarray(start,start+p.vertexCount*size),spans[i].vertexStart*size)
    }
  }
  for(const [key,attr] of Object.entries(geo.attributes)){
    const values=new attr.array.constructor(vertices*attr.itemSize)
    copy(attr.array,values,attr.itemSize)
    geo.setAttribute(key,new T.BufferAttribute(values,attr.itemSize,attr.normalized))
  }
  geo.setAttribute('earCup',new T.BufferAttribute(earCup,1))
  mesh.userData.parts=spans
  // The procedural groom still writes to its original position attribute.
  // Sync the packed positions only when the coat slider actually changes.
  const packed=geo.attributes.position
  const dyes=geo.attributes.color
  const first=spans.find(p=>p.name==='scarf').vertexStart
  const brick=dyes.array.slice(3*first)
  let version=position.version,colour=0xc3332b
  return {
    scarf(on,hex=0xc3332b){
      geo.setDrawRange(0,on?indices:withoutScarf)
      if(!on||colour===hex)return
      // Retain weave, seam and folds. Always re-dye from the original
      // fabric, so cycling rewards never compounds a previous tint.
      colour=hex
      if(hex===0xc3332b)dyes.array.set(brick,first*3)
      else{
        const tone=new T.Color(hex)
        for(let i=0;i<brick.length;i+=3){
          const light=.24+1.34*brick[i]
          const stitch=Math.max(0,brick[i+1]-.018)*1.92
          dyes.setXYZ(first+i/3,tone.r*light+stitch,tone.g*light+stitch,tone.b*light+stitch)
        }
      }
      dyes.addUpdateRange(3*first,brick.length)
      dyes.needsUpdate=true
    },
    sync(){
      if(version===position.version)return
      copy(position.array,packed.array,3)
      packed.needsUpdate=true
      version=position.version
    }
  }
}

// Keep the visible coat intact. The low campus light covers 34 units at
// 1024px, so each shadow texel spans about .09 units of Hummer's sculpt.
function campusShadows(model,details){
  const skin=model.geometry,{position,_surface,skinIndex}=skin.attributes
  const index=skin.index.array
  // Collapse the solid skin to one existing vertex per 1/32-unit cell
  // and primary bone. Reusing its index preserves skinning and wet morphs.
  const cells=new Map(),remap=new Uint32Array(position.count)
  const bin=n=>Math.round(n*32)
  for(let i=0;i<position.count;i++){
    if(_surface.getX(i)>.95)continue // individual hairs
    const x=bin(position.getX(i)),y=bin(position.getY(i)),z=bin(position.getZ(i))
    const key=x+256*(y+256*(z+256*skinIndex.getX(i)))
    if(!cells.has(key))cells.set(key,i)
    remap[i]=cells.get(key)
  }
  const body=[]
  for(let i=0;i<index.length;i+=3){
    if(_surface.getX(index[i])>.95)continue
    const a=remap[index[i]],b=remap[index[i+1]],c=remap[index[i+2]]
    if(a!==b&&b!==c&&c!==a)body.push(a,b,c)
  }
  const parts=[],source=details.geometry.index.array
  for(const p of details.userData.parts){
    if(p.name==='ear'||p.name==='tail'||p.name==='scarf'){
      for(let i=p.start;i<p.start+p.count;i++)parts.push(source[i])
    }
  }
  castWith(model,body)
  castWith(details,parts)
}

function castWith(mesh,indices){
  const geo=mesh.geometry,full=geo.index,shadow=new T.Uint32BufferAttribute(indices,1)
  const visible=geo.drawRange,depth={start:0,count:0}
  mesh.onBeforeShadow=(renderer,_object,_view,light)=>{
    // Leave the portrait studio's finely resolved self-shadows untouched.
    if(!light.isOrthographicCamera||light.right-light.left<.02*renderer.getRenderTarget().width)return
    // Both detail lists end in the removable scarf.
    depth.count=shadow.count-Math.max(0,full.count-visible.count)
    geo.setIndex(shadow)
    geo.drawRange=depth
  }
  mesh.onAfterShadow=()=>{
    geo.setIndex(full)
    geo.drawRange=visible
  }
}

export async function makeHummer(low=false,onCoatProgress){
  const [cat,loaded,ink]=await Promise.all([Promise.resolve().then(()=>createCat(0)),preloadCoat(onCoatProgress),skinSource()])
  const details=cat.root.children[0]
  const packed=packDetails(details)
  const coat=details.material.onBeforeCompile
  const tailStart=details.skeleton.getBoneByName('Tail 0').index
  details.material.customProgramCacheKey=()=>'Hummer markings and tail '+tailStart
  details.material.onBeforeCompile=shader=>{
    coat(shader)
    const input='centroid varying vec3 vMark;\n'
    // Join the local tail frames in rest space so the grain follows the
    // skin through bends. The last tuft extends beyond the final joint.
    shader.vertexShader=input+'attribute float earCup;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vMark=earCup*vec3(abs(position.x),position.y,.25+position.z);
      if(abs(surface-1.22)<.001) vRest.z+=(skinIndex.x-${tailStart}.+skinWeight.y)*(1.495/28.);`)
    shader.fragmentShader=input+shader.fragmentShader.replace('#include <alphamap_fragment>', `
      #include <alphamap_fragment>
      if(abs(coatSurface-1.22)<.001){
        // The longer wisps fall across the shorter tufts. Both follow
        // the curved shaft and fade into the mipmaps at play distance.
        float a=atan(-vRest.y,max(.0001,abs(vRest.x))),z=vRest.z;
        float wave=.0061*sin(12.*a-128.*z)+.0034*sin(19.*a+71.*z);
        float tufts=texture2D(coatGrain,vec2(.297*a-.39*z+wave,.213*z+.249*vRest.x)).r-.497;
        float wisps=texture2D(coatGrain,vec2(.502*a-1.72*z-1.1*wave,.292*z-.354*vRest.x)).r-.497;
        // Spare the bright silver bands the deeper shadows of the mantle.
        float contrast=1.-.57*smoothstep(.052,.257,diffuseColor.r);
        float strand=1.+contrast*(.68*wisps+.45*tufts);
        diffuseColor.rgb*=strand*strand;
      }
      if(vMark.z>.001){
        vec2 cup=vMark.xy;
        float root=1.-smoothstep(-.01,.16,cup.y);
        // Sample across the full rim before fading the outer hairs. Sampling
        // only half a triangle gives undefined mip gradients along the seam.
        vec2 lay=vec2(cup.x-.28*vRest.z,.73*cup.y-.23*vRest.z)*vec2(3.,.51);
        float backing=.815+.271*texture2D(coatGrain,lay).r+.099*texture2D(coatGrain,lay*.487).r;
        diffuseColor.rgb*=mix(1.,backing,smoothstep(.485,.528,coatSurface));
        // Only the outer ear carries a dense coat. Break up the short
        // inner hairs in two directions over the translucent cartilage.
        vec2 helix=vec2(cup.x-.38*cup.y,cup.y+.285*cup.x);
        vec2 curl=vec2(helix.x+.009*sin(16.*cup.y),helix.y*.23);
        float fibre=texture2D(coatGrain,vec2(1.54*cup.x+.637*cup.y+vMark.z,-cup.x+.43*cup.y)*5.3).r;
        float coat=texture2D(coatGrain,curl*4.4).r;
        float front=smoothstep(.266,.3,vMark.z+cup.y*.22);
        float transmit=smoothstep(.085,.28,cup.y)*front;
        diffuseColor.rgb*=mix(.722+.39*coat,.847+.13*fibre+.039*coat,front);
        diffuseColor.rgb*=vec3(1.011,.963,.926);
        diffuseColor.rgb+=vec3(.059,.023,.014)*transmit;
        diffuseColor.rgb*=1.-.23*root;
      }`)
  }
  const sk=details.skeleton
  cat.scarf=packed.scarf
  let source
  loaded.scene.traverse(o=>{if(o.isSkinnedMesh)source=o})
  if(!source||source.skeleton.bones.length!==sk.bones.length)throw new Error('Hummer’s sculpt and movement rig differ. Rebuild the coat.')
  cat.contactPlane={value:new T.Vector4(0,0,0,1)}
  const model=new T.SkinnedMesh(source.geometry,peltMaterial(ink,cat.contactPlane))
  model.name='Hummer • Blender groom'
  model.castShadow=true
  model.receiveShadow=true
  model.boundingSphere=new T.Sphere(new T.Vector3(0,.92,0),2.6)
  details.add(model)
  model.bind(new T.Skeleton(sk.bones,source.skeleton.boneInverses),new T.Matrix4())
  const setFur=cat.setFur
  cat.setFur=value=>{
    setFur(value)
    packed.sync()
    model.morphTargetInfluences[0]=1-value
  }
  if(low)campusShadows(model,details)
  let extra
  cat.detail=on=>{
    if(on&&!low&&!extra)extra=fineCoat(model)
    if(!extra||extra.visible===on)return
    extra.visible=on
    // Drop the GPU-only morph texture and buffers when we leave a
    // close-up. Keep the CPU arrays for the next trip to photo mode.
    if(!on)extra.geometry.dispose()
  }
  cat.body=model
  const head=sk.bones.find(b=>b.name==='Head')
  cat.headPoint=v=>head.getWorldPosition(v)
  return cat
}

function peltMaterial(ink,contactPlane){
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const seed=randomSeed(803)
  const arr=Uint8Array.from({length:256**2},()=>Math.floor(seed()*256))
  const tex=new T.DataTexture(arr,256,256,T.RedFormat)
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true;tex.needsUpdate=true
  mat.onBeforeCompile=shader=>{
    exposeSun(shader)
    shader.uniforms.fibreMap={value:tex}
    shader.uniforms.pigments={value:ink}
    shader.uniforms.contactPlane=contactPlane
    const varying='centroid varying float vClearance; centroid varying vec3 vGrowth; centroid varying float vType; centroid varying vec3 vPigmentUV;\n'
    shader.vertexShader=varying+'uniform vec4 contactPlane; attribute float _surface; attribute vec3 _pigment;\n'+shader.vertexShader
      .replace('#include <skinning_vertex>',`
        #include <skinning_vertex>
        // Distance to the supporting surface in cat space. Bounce light
        // falls away gently where the pads and chest meet the ground.
        // The support ends at the lip. A hanging wrist is in open air.
        vec3 worldPoint=(modelMatrix*vec4(transformed,1.)).xyz;
        float pastLip=dot(worldPoint.xz,contactPlane.yz)-contactPlane.w;
        float scaleY=length(modelMatrix[1].xyz);
        vClearance=max(worldPoint.y-contactPlane.x,pastLip)/scaleY;
        // Bend only the free ends. Spread their lost height across the
        // contact patch, tangent to the floor even midway through a roll.
        // The quadratic meets a flat tip and a free hair with equal slopes.
        if(_surface>1.001 && vClearance<.014){
          vec3 up=vec3(modelMatrix[0].y,modelMatrix[1].y,modelMatrix[2].y)/scaleY;
          float push=vClearance<-.010?.002-vClearance:pow(.014-vClearance,2.)/.048;
          vec3 lay=vec3(.43*clamp(transformed.x*8.,-1.,1.),0.,-.29);
          transformed+=push*(up+lay-up*dot(up,lay));
          vClearance+=push;
        }
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vGrowth=position;
        vPigmentUV=_pigment;
        vType=clamp(_surface,0.,1.4);
      `)
    shader.fragmentShader='uniform sampler2D fibreMap, pigments;\n'+varying+shader.fragmentShader
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        normal*=faceDirection;`)
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 P=vGrowth;
        float faceMask = smoothstep(.724,.771,vType)*(1.-step(.95,vType));
        float ax=sqrt(.00039+P.x*P.x);
        // Rest-space growth directions react to the cheek bones, sternum and
        // wrist. Cross-fade their intensities instead of their coordinates to
        // prevent stretched reflections or mirrored stripes down the breast.
        float bib=smoothstep(.37,.601,P.z)*smoothstep(.356,.711,P.y);
        float swirl=.009*sin(34.*P.x+18.*P.y-11.*P.z)+.006*sin(21.*P.y+27.*P.z);
        vec2 bodyFlow=vec2(P.y-.46*P.z+.49*ax+swirl,.2*P.z+.12*ax);
        vec2 bibFlow=vec2(P.x+.22*tanh(7.4*P.x+.1)*(P.y-.8)+swirl+.005*cos(39.*P.y+52.*P.x),.173*P.y+.081*P.z);
        vec2 forehead=vec2(P.x-.174*(P.y-1.15)*tanh(12.*P.x)+.052*P.z,.122*P.y+.107*P.z);
        vec2 cheek=vec2(P.y+.316*ax-.214*P.z,.18*ax-.096*P.z);
        vec2 faceFlow=mix(forehead,cheek,smoothstep(.056,.158,ax-.34*(P.y-1.19)));
        vec2 flow=mix(bodyFlow,faceFlow*1.43,faceMask);
        flow.x+=.0019*sin(69.*P.z+59.*P.x+42.*P.y)+.0013*sin(94.*P.y);
        float fibres=texture2D(fibreMap,flow*1.91).r;
        float undercoat=texture2D(fibreMap,flow*.66).r;
        float tufts=texture2D(fibreMap,flow*.197).r;
        float response=.747+.247*fibres+.165*undercoat+.097*tufts;
        float bibStrand=texture2D(fibreMap,bibFlow*2.28).r;
        float bibLock=texture2D(fibreMap,bibFlow*.38).r;
        response=mix(response,.827+.226*bibStrand+.115*bibLock,bib*(1.-faceMask));
        // At the stop, long vertical forehead hair gives way to a
        // close nap over the nasal bridge. The pads sweep outwards.
        // Keep two separate frames to avoid a pinched UV at each eye.
        if(P.z>.74 && P.y>1.026){
          float bridge=smoothstep(.74,.864,P.z)*smoothstep(1.026,1.093,P.y);
          float offset=.0017*sin(112.*P.x+91.*P.y)+.0009*cos(149.*P.z+74.*ax);
          vec2 shortHair=vec2(P.x*(1.217-.74*(P.y-1.22))+offset,.39*P.y-.224*P.z);
          vec2 muzzle=vec2(P.y-.19*P.z+.352*ax+offset,.317*ax-.183*P.z);
          float sweep=smoothstep(.024,.08,ax+.45*(1.179-P.y));
          float down=mix(texture2D(fibreMap,shortHair*4.96).r,texture2D(fibreMap,muzzle*4.38).r,sweep);
          float clump=texture2D(fibreMap,shortHair*1.16).r;
          float nap=1.+.348*(down-.5)+.136*(clump-.5)+.096*(fibres-.5);
          response=mix(response,nap,bridge);
        }
        // Follow the short hairs over the carpus, then fan front to
        // back over each foot. The hocks slant toward the heel. Derive
        // these two tangents in the authored stance so the grain follows
        // each skinned wrist and never swims during a step.
        if(P.y<.42){
          float xPaw=abs(P.x)-.15;
          float hand=step(0.,P.z),leftPaw=step(0.,P.x);
          float zPaw=P.z-mix(mix(-.337,-.789,leftPaw),mix(.377,.453,leftPaw),hand);
          float rise=smoothstep(.04,.252,P.y);
          float bend=mix(.087,.023,hand)*rise-(1.-hand)*leftPaw*.088*smoothstep(.236,.424,P.y);
          float sole=1.-smoothstep(.055,.16,P.y);
          float ridge=zPaw+bend;
          float side=smoothstep(.018,.056,abs(xPaw));
          float fan=.0024*sin(64.*P.y+54.*P.z)+.0012*sin(157.*xPaw+35.*P.y);
          float toe=xPaw*(1.-sole*.91*zPaw)+.004*sin(187.*xPaw)*sole+fan;
          vec2 top=vec2(toe,.298*P.y-.194*zPaw);
          vec2 across=vec2(mix(ridge+.33*xPaw,.78*P.y+.11*ridge,sole)+fan,.19*P.y-.257*zPaw);
          float strands=mix(texture2D(fibreMap,top*3.61).r,texture2D(fibreMap,across*3.94).r,side);
          float wisps=mix(texture2D(fibreMap,top*.87).r,texture2D(fibreMap,across*.78).r,side);
          float fine=.999+.258*(strands-.5)+.074*(wisps-.5);
          response=mix(fine,response,smoothstep(.269,.42,P.y));
        }
        if(vType>.95){
          float bristle=texture2D(fibreMap,vec2(vPigmentUV.x*.028,vPigmentUV.y*.009)+vGrowth.xz*.15).r;
          response*=.821+.358*bristle;
        }
        if(vPigmentUV.z>.005){
          vec3 pigment=texture2D(pigments,vPigmentUV.xy).rgb;
          vec3 contrast=clamp((pigment*vec3(1.,1.06,1.09)-.019)*1.014,.007,1.);
          float inkWeight=clamp(vPigmentUV.z,0.,1.)*.776;
          diffuseColor.rgb=mix(diffuseColor.rgb,contrast,inkWeight);
        }
        // Ear roots and temples have different growth directions. Blend
        // the grain samples to avoid stretching fibres across that turn.
        if(P.y>1.111 && P.z>.358 && P.z<.835){
          float temple=smoothstep(1.111,1.185,P.y)*smoothstep(.358,.482,P.z)*(1.-smoothstep(.769,.835,P.z));
          vec2 crest=vec2(P.x+.018*sin(14.*P.z+4.)*sin(9.*P.x)+.003*cos(34.*P.y+18.*P.z),.137*P.z);
          vec2 swept=vec2(P.y-.418*P.z+.095*ax+.006*cos(28.*P.z+19.*ax),.136*P.z);
          float side=smoothstep(.057,.144,ax-.32*(P.y-1.198));
          float strand=mix(texture2D(fibreMap,crest*3.1).r,texture2D(fibreMap,swept*3.4).r,side);
          response*=1.+temple*(1.-smoothstep(.36,.76,diffuseColor.r))*(1.09*(strand-.5)+.24*(undercoat-.5));
        }
        // Broken tabby bars follow the dark dorsal patch in rest space.
        // Leave white locks and the crown behind the ears untouched.
        if(P.z<.277 && P.z>-.535 && P.y>.576 && P.y<1.18){
          float saddle=1.-smoothstep(.19,.52,diffuseColor.r);
          float arc=P.z+.42*ax+.047*tufts+.032*undercoat+.046*fibres;
          float bands=sin(68.*arc+.96*sin(49.*P.x-18.*P.z+17.*P.y));
          diffuseColor.rgb*=1.+.43*bands*saddle;
        }
        // Hummer's left foreleg is striped above a clean white sock.
        // Anchor the darker guard hairs to the unskinned leg so the
        // colour travels with that paw through the face wash.
        if(P.x>.06 && P.y<.452 && P.z>.274){
          float edge=P.y+.019*sin(38.*P.z)+.051*(tufts-.5)+.031*(fibres-.5);
          float sock=smoothstep(.158,.22,edge)*(1.-smoothstep(.332,.43,edge));
          sock*=smoothstep(.092,.182,P.x+.012*(fibres-.5));
          sock*=1.-smoothstep(.023,.081,abs(P.z-.463-.31*(P.y-.289)));
          float bars=.5+.5*sin(139.*edge-33.*P.z+2.2*undercoat);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.153,.101,.072)*(.54+.87*bars),sock*.81);
        }
        diffuseColor.rgb*=response;
      `)
      .replace('#include <opaque_fragment>',`
        vec3 v=normalize(vViewPosition);
        float grazing=1.-abs(dot(v,normal));
        float silk=grazing*grazing*(.62+.38*grazing);
        float scatter=.062+.105*step(.95,vType);
        vec3 sunlight=vec3(.93,.73,.51);
        #if NUM_DIR_LIGHTS > 0
          float back=max(0.,dot(-v,directionalLights[0].direction));
          sunlight+=vec3(1.,.65,.33)*2.3*back*back;
        #endif
        vec3 sky=mix(vec3(.19,.235,.28),sunlight,coatSun);
        outgoingLight+=silk*sky*scatter*(.37+sqrt(clamp(diffuseColor.rgb,0.,1.)));
        // Sky and ground bounce stay soft under a tree. Only the sun
        // warms the guard hairs and the rim of the plume.
        outgoingLight+=mix(vec3(.038,.044,.052),vec3(.063,.047,.04),coatSun)*diffuseColor.rgb;
        outgoingLight=mix(outgoingLight, diffuseColor.rgb*mix(vec3(.62,.663,.705),vec3(.92,.874,.83),coatSun),.155);
        outgoingLight*=.45+.55*smoothstep(-.003,.092,vClearance);
        if(any(isnan(outgoingLight))||any(isinf(outgoingLight)))outgoingLight=vec3(.24,.21,.19);
        outgoingLight=clamp(outgoingLight,vec3(0.),vec3(1.46));
        #include <opaque_fragment>
      `)
  }
  return mat
}
