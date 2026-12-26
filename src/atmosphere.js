import * as T from 'three'
import {randomSeed} from './layout.js'

export function skyLight(scene,low=false,studio=false){
  const ambient=new T.HemisphereLight(0xfff9f4,0xf6c4a3,1.82)
  const key=new T.DirectionalLight(0xffe3ae,2.15)
  scene.add(key,ambient,key.target)
  const rim=new T.DirectionalLight(0xffd898,studio?1.65:.43)
  rim.position.set(4,6,8)
  scene.add(rim)
  const size=studio?3:low?23:32
  key.shadow.mapSize.setScalar(low||studio?1024:2048)
  Object.assign(key.shadow.camera,{left:-size,right:size,bottom:-size,top:size,near:.8,far:190})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias=studio?.009:.037
  key.shadow.bias=studio?-.00005:-.0002
  key.shadow.radius=2
  key.castShadow=true
  const sunPos=new T.Vector3(-.58,.67,-.45).normalize()
  const skySun=new T.Vector3(-.46,.24,.85).normalize()
  scene.fog=new T.FogExp2(0xffd8ae,studio?.037:.0098)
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
      vec3 sky=mix(vec3(.997,.68,.41),vec3(.96,.36,.26),dusk);
      sky=mix(sky,mix(vec3(.188,.62,.819),vec3(.25,.22,.48),dusk),smoothstep(.01,.42,ht+.06-.14*toward));
      sky=mix(sky,mix(vec3(.052,.26,.49),vec3(.031,.058,.21),dusk),smoothstep(.35,.88,ht));
      vec2 projected=d.xz/(.13+ht);
      float c=clouds(projected*vec2(1.75,2.2)+vec2(time*.004,0.));
      vec3 cloud=mix(vec3(1.,.956,.79),vec3(.94,.61,.51),smoothstep(.43,.74,c));
      cloud=mix(cloud,vec3(.83,.37,.36),dusk*.73);
      sky=mix(sky,cloud,.87*smoothstep(.462,.59,c)*smoothstep(.025,.15,ht));
      sky+=vec3(1.,.52,.18)*(.22*pow(toward,6.)+.76*pow(toward,64.)+.58*pow(toward,230.));
      sky+=vec3(1.,.95,.8)*2.*smoothstep(.9977,.9982,toward);
      gl_FragColor=vec4(sky,1.);
      #include <colorspace_fragment>
    }`
  })
  const sky=new T.Mesh(new T.SphereGeometry(310,32,16),material)
  sky.renderOrder=1300;sky.frustumCulled=false;scene.add(sky)
  const day=new T.Color(0xffd8ae),evening=new T.Color(0xed9d98),baseKey=new T.Color(0xffe3ae),nightKey=new T.Color(0xffb489)
  const normalSky=new T.Color(0xfff9f4),lateSky=new T.Color(0xb2bcf3)
  function update(t,camera,target,dusk=0){
    const unit=size*2/key.shadow.mapSize.x
    key.target.position.set(Math.round(target.x/unit)*unit,0,Math.round(target.z/unit)*unit)
    key.position.copy(key.target.position).addScaledVector(sunPos,94)
    if(studio)key.position.set(-31,41,36)
    sky.position.copy(camera.position)
    uniforms.time.value=t;uniforms.dusk.value=dusk
    scene.fog.color.copy(day).lerp(evening,dusk)
    key.color.copy(baseKey).lerp(nightKey,dusk)
    key.intensity=(studio?1.85:2.15)-dusk*.45
    ambient.color.copy(normalSky).lerp(lateSky,dusk)
  }
  return {update,key,ambient,rim}
}

// A quiet layer of sunlit motes, with irregular spiralling petals lower down.
export function petals(scene,low){
  const rng=randomSeed(744),count=low?95:185
  const g=new T.OctahedronGeometry(1)
  const m=new T.MeshBasicMaterial({side:T.DoubleSide})
  const batch=new T.InstancedMesh(g,m,count)
  batch.frustumCulled=false
  const M=new T.Object3D(),c=new T.Color()
  const seeds=[]
  for(let i=0;i<count;i++){
    const flower=rng()>.56
    batch.setColorAt(i,c.setHex(flower?[0xff7544,0xffc52a,0xff566a][i%3]:0xffed9f))
    seeds.push([rng()*50,rng()*16,rng()*50,.4+rng(),flower?(rng()+.5)*.076:.018])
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
  grad.addColorStop(0,'#241328');grad.addColorStop(.34,'rgba(40,14,37,.72)')
  grad.addColorStop(1,'rgba(70,26,25,0)')
  ctx.fillStyle=grad;ctx.fillRect(0,0,96,96)
  const mat=new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:new T.CanvasTexture(el),opacity})
  mat.map.colorSpace=T.SRGBColorSpace
  const foot=new T.Mesh(new T.PlaneGeometry(width,depth).rotateX(-Math.PI/2),mat)
  scene.add(foot);return foot
}

