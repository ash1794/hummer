import * as T from 'three'
import {randomSeed} from './layout.js'

export function skyLight(scene,low=false,studio=false){
  const ambient=new T.HemisphereLight(0xb8d6ff,studio?0xf3b6a2:0xd8c2ac,studio?1.65:1.34)
  const key=new T.DirectionalLight(0xffd5a1,3.4)
  scene.add(key,ambient,key.target)
  const rim=new T.DirectionalLight(studio?0xffc080:0xb2d4ff,studio?1.87:.23)
  rim.position.set(3,4,-4)
  scene.add(rim)
  const size=studio?2.73:low?17:24
  key.shadow.mapSize.setScalar(low?1024:2048)
  Object.assign(key.shadow.camera,{left:-size,right:size,bottom:-size,top:size,near:.8,far:190})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias=studio?.0038:.015
  key.shadow.bias=studio?-.000023:-.000095
  key.shadow.radius=low?1.45:2.22
  key.castShadow=true
  const sunPos=new T.Vector3(-.60,.47,.78).normalize()
  const skySun=sunPos.clone()
  scene.fog=new T.FogExp2(0xffcf9e,studio?.025:.0049)
  const uniforms={sun:{value:skySun},time:{value:0},dusk:{value:0}}
  // Layered noise over a hemispherical projection, with an airy warm horizon.
  const material=new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 ray;
      void main() {
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
    varying vec3 ray;
    uniform float time,dusk;
    uniform vec3 sun;
    float h(vec2 p){
      vec3 k=fract(p.xyx*vec3(.113,.217,.339));
      k+=dot(k,k.zxy+23.92);
      return fract((k.x+k.y)*k.z);
    }
    float noise(vec2 p){
      vec2 u=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(h(u),h(u+vec2(1,0)),f.x),mix(h(u+vec2(0,1)),h(u+vec2(1,1)),f.x),f.y);
    }
    float clouds(vec2 p) {
      float sum=.0,amp=.54;
      for(int i=0;i<5;++i){
        sum+=amp*noise(p);p=mat2(1.94,-.67,.67,1.94)*p+vec2(2.,4.);amp*=.5;
      }
      return sum;
    }
    void main(){
      vec3 d=normalize(ray);
      float ht=max(0.,d.y);
      float toward=clamp(dot(d,sun),0.,1.);
      vec3 sky=mix(vec3(.95,.784,.615),vec3(.93,.425,.30),dusk);
      sky=mix(sky,mix(vec3(.229,.462,.74),vec3(.25,.22,.48),dusk),smoothstep(.01,.49,ht+.059-.18*toward));
      sky=mix(sky,mix(vec3(.083,.198,.392),vec3(.031,.058,.21),dusk),smoothstep(.35,.88,ht));
      vec2 projected=d.xz/(.13+ht);
      float c=clouds(projected*vec2(1.75,2.2)+vec2(time*.004,0.));
      vec3 cloud=mix(vec3(1.27,1.097,.905),vec3(.78,.71,.674),smoothstep(.43,.74,c));
      cloud=mix(cloud,vec3(.83,.37,.36),dusk*.73);
      sky=mix(sky,cloud,(.57+.20*dusk)*smoothstep(.447,.634,c)*smoothstep(.025,.15,ht));
      sky+=vec3(1.,.704,.428)*(.235*pow(toward,6.)+.83*pow(toward,46.)+1.35*pow(toward,230.));
      sky+=vec3(1.,.88,.53)*4.7*smoothstep(.99972,.99996,toward);
      gl_FragColor=vec4(sky,1.);
      #include <colorspace_fragment>
    }`
  })
  const sky=new T.Mesh(new T.SphereGeometry(310,32,16),material)
  sky.renderOrder=1300;sky.frustumCulled=false;scene.add(sky)
  const day=new T.Color(studio?0xffd4a7:0xe9d9c2),evening=new T.Color(0xe2aa96),baseKey=new T.Color(0xffe0bd),nightKey=new T.Color(0xff975c)
  const normalSky=new T.Color(0xbcdcff),lateSky=new T.Color(0xb1b5e4)
  const cool=new T.Color(0xb2d4ff),warm=new T.Color(0xffcca3)
  // The sun is oblique. A whole world-grid step still moves a fixed
  // shadow edge by a fraction of a pixel. Snap in the light's image plane.
  const right=new T.Vector3(),up=new T.Vector3()
  function snap(axis,unit){
    const d=key.target.position.dot(axis)
    key.target.position.addScaledVector(axis,Math.round(d/unit)*unit-d)
  }
  function update(t,camera,target,dusk=0){
    const unit=size*2/key.shadow.mapSize.x
    sunPos.set(-.60-.12*dusk,.47-.303*dusk,.78).normalize()
    skySun.copy(sunPos)
    if(studio){
      key.target.position.set(Math.round(target.x/unit)*unit,0,Math.round(target.z/unit)*unit)
      key.position.set(-36,38,42)
    }else{
      right.crossVectors(key.shadow.camera.up,sunPos).normalize()
      up.crossVectors(sunPos,right)
      key.target.position.set(target.x,0,target.z)
      snap(right,unit)
      snap(up,unit)
      key.position.copy(key.target.position).addScaledVector(sunPos,94)
    }
    sky.position.copy(camera.position)
    uniforms.time.value=t;uniforms.dusk.value=dusk
    scene.fog.color.copy(day).lerp(evening,dusk)
    key.color.copy(baseKey).lerp(nightKey,dusk)
    key.intensity=(studio?2.32:3.42)-dusk*.32
    if(studio)key.color.set(0xffefdd)
    // A low sun leaves open shade from above and warm light reflected
    // by the stone and brick. Reuse the fill so the draw count stays flat.
    if(!studio){
      rim.color.copy(cool).lerp(warm,dusk)
      rim.intensity=.23+.37*dusk
    }
    ambient.intensity=(studio?1.65:1.32)-.226*dusk
    ambient.color.copy(normalSky).lerp(lateSky,dusk)
  }
  return {update,key,ambient,rim,sun:sunPos}
}

// A quiet layer of sunlit motes, with irregular spiralling petals lower down.
export function petals(scene,low){
  const rng=randomSeed(744),count=low?64:116
  const g=new T.OctahedronGeometry(1)
  const m=new T.MeshBasicMaterial({side:T.DoubleSide})
  const batch=new T.InstancedMesh(g,m,count)
  batch.frustumCulled=false
  const M=new T.Object3D(),c=new T.Color()
  const seeds=[]
  for(let i=0;i<count;i++){
    const flower=rng()>.8
    batch.setColorAt(i,c.setHex(flower?[0xff7544,0xffc52a,0xff566a][i%3]:0xffed9f))
    seeds.push([rng()*50,rng()*16,rng()*50,.4+rng(),flower?(rng()+.5)*.049:.006])
  }
  scene.add(batch)
  return (t,p)=>{
    for(let i=0;i<count;i++){
      const [x,y,z,rate,r]=seeds[i]
      const xx=p.x+((x-p.x+t*.37+500)%50)-25
      const zz=p.z+((z-p.z+500)%50)-25
      const yy=(y+16-((t*rate*(r>.019?.52:.115))%16))%16
      const s=r*Math.min(1,yy*2,(16-yy)*2)
      M.position.set(xx+Math.sin(t*rate+i),yy,zz+Math.sin(t*rate+3*i)*.76)
      M.rotation.set(t*rate,i*3+t*1.2,.8*Math.cos(3*t+i))
      M.scale.set(s,r>.019?s*.23:s,s*.63)
      M.updateMatrix();batch.setMatrixAt(i,M.matrix)
    }
    batch.instanceMatrix.needsUpdate=true
  }
}

export function contactShadow(scene,width=1.2,depth=2.35,opacity=.52){
  const el=document.createElement('canvas');el.width=el.height=96
  const ctx=el.getContext('2d')
  const grad=ctx.createRadialGradient(48,48,1,48,48,48)
  grad.addColorStop(0,'#0f1417')
  grad.addColorStop(.36,'rgba(19,23,26,.77)')
  grad.addColorStop(.75,'rgba(24,27,29,.16)')
  grad.addColorStop(1,'rgba(26,28,30,0)')
  ctx.fillStyle=grad;ctx.fillRect(0,0,96,96)
  const mat=new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:new T.CanvasTexture(el),opacity})
  mat.map.colorSpace=T.SRGBColorSpace
  const foot=new T.Mesh(new T.PlaneGeometry(width,depth).rotateX(-Math.PI/2),mat)
  scene.add(foot);return foot
}

