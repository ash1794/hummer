import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {createCat} from './cat.js'
import {randomSeed} from './layout.js'

const coatURL=new URL('../model/hummer-coat.glb',import.meta.url).href
let pending
export function preloadCoat(){
  pending??=new GLTFLoader().loadAsync(coatURL).catch(e=>{pending=null;throw e})
  return pending
}

// The GLB contains the fused, rest-space torso and head. Eyes, whiskers,
// ear cups, feet, flowing cloth and the sprung tail articulate separately.
export async function makeHummer(){
  const [cat,loaded]=await Promise.all([Promise.resolve().then(()=>createCat(0)),preloadCoat()])
  const details=cat.root.children[0]
  const geo=details.geometry,original=geo.index.array
  const accessory=[],cloth=[]
  const sk=details.skeleton
  const keep=['iris','lid','ear','mouth','jaw','nose','whiskers','tail','tailFur','pads','scarf']
  for(const p of details.userData.parts){
    const earHair=p.name==='faceFur' && sk.bones[geo.attributes.skinIndex.getX(p.vertexStart)].name.startsWith('Ear')
    if(!earHair&&!keep.includes(p.name))continue
    const out=p.name==='scarf'?cloth:accessory
    for(let j=p.start;j<p.start+p.count;j++)out.push(original[j])
  }
  geo.setIndex(accessory.concat(cloth))
  cat.scarf=visible=>geo.setDrawRange(0,accessory.length+(visible?cloth.length:0))
  let source
  loaded.scene.traverse(o=>{if(o.isSkinnedMesh)source=o})
  if(!source||source.skeleton.bones.length!==sk.bones.length)throw new Error('Hummer’s sculpt and movement rig differ. Rebuild the coat.')
  const model=new T.SkinnedMesh(source.geometry,peltMaterial())
  model.name='Hummer • Blender groom'
  model.castShadow=true
  model.receiveShadow=true
  model.boundingSphere=new T.Sphere(new T.Vector3(0,.92,0),2.6)
  details.add(model)
  model.bind(new T.Skeleton(sk.bones,source.skeleton.boneInverses),new T.Matrix4())
  const setFur=cat.setFur
  cat.setFur=value=>{
    setFur(value)
    model.morphTargetInfluences[0]=1-value
  }
  cat.body=model
  const head=sk.bones.find(b=>b.name==='Head')
  cat.headPoint=v=>head.getWorldPosition(v)
  return cat
}

function peltMaterial(){
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const seed=randomSeed(803)
  const arr=Uint8Array.from({length:256**2},()=>Math.floor(seed()*256))
  const tex=new T.DataTexture(arr,256,256,T.RedFormat)
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true;tex.needsUpdate=true
  mat.onBeforeCompile=shader=>{
    shader.uniforms.fibreMap={value:tex}
    const varying='centroid varying vec3 vGrowth; centroid varying float vType;\n'
    shader.vertexShader=varying+'attribute float _surface;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vGrowth=position;
        vType=clamp(_surface,0.,1.4);
      `)
    shader.fragmentShader='uniform sampler2D fibreMap;\n'+varying+shader.fragmentShader
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        normal*=faceDirection;`)
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 P=vGrowth;
        float faceMask = step(.74,vType)*(1.-step(.95,vType));
        float ax=abs(P.x);
        float side=smoothstep(.063,.21,ax);
        vec2 bodyFlow=vec2(P.y-.46*P.z+.49*ax,.2*P.z+.12*ax);
        vec2 forehead=vec2(ax-.217*P.y+.13*P.z,.122*P.y+.107*P.z);
        vec2 cheek=vec2(P.y+.316*ax-.214*P.z,.18*ax-.096*P.z);
        vec2 faceFlow=mix(forehead,cheek,smoothstep(.05,.159,ax-.34*(P.y-1.19)));
        vec2 flow=mix(bodyFlow,faceFlow*1.43,faceMask);
        flow.x+=.0019*sin(69.*P.z+59.*P.x+42.*P.y)+.0013*sin(94.*P.y);
        float fibres=texture2D(fibreMap,flow*1.91).r;
        float undercoat=texture2D(fibreMap,flow*.66).r;
        float tufts=texture2D(fibreMap,flow*.197).r;
        float response=.804+.204*fibres+.117*undercoat+.068*tufts;
        diffuseColor.rgb*=response;
      `)
      .replace('#include <opaque_fragment>',`
        vec3 v=normalize(vViewPosition);
        float grazing=1.-abs(dot(v,normal));
        float silk=grazing*grazing*(.62+.38*grazing);
        float scatter=.074+.145*step(.95,vType);
        vec3 sunlight=vec3(.93,.73,.51);
        #if NUM_DIR_LIGHTS > 0
          float back=max(0.,dot(-v,directionalLights[0].direction));
          sunlight+=vec3(1.,.65,.33)*2.3*back*back;
        #endif
        outgoingLight+=silk*sunlight*scatter*(.37+sqrt(clamp(diffuseColor.rgb,0.,1.)));
        outgoingLight+=vec3(.038,.043,.065)*diffuseColor.rgb;
        if(any(isnan(outgoingLight))||any(isinf(outgoingLight)))outgoingLight=vec3(.24,.21,.19);
        outgoingLight=clamp(outgoingLight,vec3(0.),vec3(1.46));
        #include <opaque_fragment>
      `)
  }
  return mat
}
