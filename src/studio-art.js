import * as T from 'three'
import {randomSeed} from './layout.js'

// A sheet of warm pressed paper. The two channels store the tooth of the
// paper and longer fibres. They stay fixed to the sheet as the camera orbits.
function stock(){
  const n=512, random=randomSeed(4217)
  const grain=new Uint8Array(n*n*2)
  for(let i=0;i<grain.length;i+=2){
    grain[i]=(random()+random()+random())*85
    grain[i+1]=128
  }
  for(let i=0;i<18400;i++){
    const x=random()*n,y=random()*n,a=random()*Math.PI
    const dx=Math.cos(a),dy=Math.sin(a),length=2+8*random()
    const tint=(random()-.5)*145
    for(let j=0;j<length;j++){
      const k=((Math.floor(y+j*dy)&511)*n+(Math.floor(x+j*dx)&511))*2+1
      grain[k]=Math.min(255,Math.max(0,grain[k]+tint*Math.sin(Math.PI*j/length)))
    }
  }
  const tex=new T.DataTexture(grain,n,n,T.RGFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.needsUpdate=true
  return tex
}

export function paperStage(scene){
  const sheet=stock()
  const size=new T.Vector2(1280,720)
  const paper=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{stock:{value:sheet},size:{value:size}},
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      uniform sampler2D stock;
      uniform vec2 size;
      void main(){
        vec2 p=st*size/512.;
        vec2 fine=texture2D(stock,p).rg-.5;
        vec2 medium=texture2D(stock,p*vec2(.47,.655)).rg-.5;
        vec2 pulp=texture2D(stock,p*vec2(.182,.278)).rg-.5;
        float grain=dot(fine,vec2(.101,.181))+dot(medium,vec2(.067,.115))+.047*pulp.r;
        vec2 r=st-.5;
        float wash=.038*sin(4.2*st.x+st.y)+.044*st.y;
        vec3 cream=vec3(.98,.823,.697)+vec3(.94,.91,.87)*(grain+wash);
        cream*=1.+.23*dot(r,r);
        gl_FragColor=vec4(cream,1.);
        #include <colorspace_fragment>
      }`
  }))
  paper.renderOrder=-100
  paper.frustumCulled=false
  scene.add(paper)

  // The broad source sets the direction of the cast shadow. Tight, soft
  // smudges track the actual feet, belly and low sections of the plume.
  const pads=Array.from({length:4},()=>new T.Vector3())
  const elbows=[new T.Vector3(),new T.Vector3()]
  const plume=Array.from({length:7},()=>new T.Vector3())
  const spine=new T.Vector3(),chest=new T.Vector3()
  const shadow=new T.ShadowMaterial({color:0x4f3423,opacity:.101,depthWrite:false})
  shadow.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      pads:{value:pads},elbows:{value:elbows},plume:{value:plume},
      hip:{value:spine},chest:{value:chest},stock:{value:sheet}
    })
    shader.vertexShader='varying vec2 plane;\n'+shader.vertexShader
      .replace('#include <project_vertex>','#include <project_vertex>\n plane=(modelMatrix*vec4(transformed,1.)).xz;')
    shader.fragmentShader=`
      varying vec2 plane;
      uniform vec3 pads[4],elbows[2],plume[7],hip,chest;
      uniform sampler2D stock;
      float oval(vec2 p,vec2 span){
        vec2 d=p/span;
        return exp(-dot(d,d));
      }`+shader.fragmentShader.replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );',`
        vec3 center=mix(hip,chest,.5);
        float a=opacity*(1.-getShadowMask());
        a+=.12*oval(plane-center.xz,vec2(.481,1.08));
        a+=.32*oval(plane-center.xz,vec2(.296,.84))*(1.-smoothstep(.27,.83,center.y));
        for(int i=0;i<4;i++){
          vec3 toe=pads[i];
          vec2 p=plane-toe.xz+vec2(0.,.041);
          float lift=max(0.,toe.y);
          float contact=exp(-15.*lift);
          a+=.64*contact*oval(p,vec2(.069,.102)+lift*.74);
          a+=.28*exp(-7.*lift)*oval(p,vec2(.15,.198)+lift*.6);
        }
        for(int i=0;i<2;i++){
          vec2 forearm=pads[i].xz-elbows[i].xz;
          float f=clamp(dot(plane-elbows[i].xz,forearm)/max(.0001,dot(forearm,forearm)),0.,.91);
          vec2 v=plane-elbows[i].xz-forearm*f;
          float lean=(1.-smoothstep(.11,.33,elbows[i].y))*(1.-smoothstep(.004,.092,pads[i].y));
          a+=.44*lean*(1.-f*.55)*oval(v,vec2(.091));
        }
        for(int i=0;i<7;i++){
          vec2 p=plane-plume[i].xz;
          a+=.195*(1.-smoothstep(.1,.5,plume[i].y))*oval(p,vec2(.194));
        }
        a*=.911+.178*texture2D(stock,plane*vec2(.46,.73)).r;
        gl_FragColor=vec4(color,clamp(a,0.,.91));`)
  }
  const floor=new T.Mesh(new T.PlaneGeometry(8,8),shadow)
  floor.rotation.x=-Math.PI/2
  floor.position.y=-.004
  floor.receiveShadow=true
  scene.add(floor)
  return {size,pads,elbows,plume,spine,chest}
}

export function portraitLights(scene,low){
  const ambient=new T.HemisphereLight(0xe9f1ff,0xded0bf,1.38)
  const key=new T.DirectionalLight(0xfff3dd,1.746)
  const rim=new T.DirectionalLight(0xffdbbb,1.072)
  const fill=new T.DirectionalLight(0xe2ebf9,.68)
  const sun=new T.Vector3()
  scene.add(ambient,key,key.target,rim,fill)
  key.castShadow=true
  key.shadow.mapSize.setScalar(low?1024:2048)
  const camera=key.shadow.camera
  Object.assign(camera,{left:-2.87,right:2.87,top:2.87,bottom:-2.87,near:.3,far:23})
  camera.updateProjectionMatrix()
  key.shadow.bias=-.000095
  key.shadow.normalBias=.0047
  key.shadow.radius=low?4.35:7.72
  key.target.position.set(0,.79,-.1)
  function update(azimuth,elevation,portrait){
    const theta=azimuth-1.057
    sun.set(Math.sin(theta),1.04+.284*elevation,Math.cos(theta)).normalize()
    key.position.copy(key.target.position).addScaledVector(sun,10)
    rim.position.set(Math.sin(azimuth+2.558),.884,Math.cos(azimuth+2.558))
    fill.position.set(Math.sin(azimuth+.599),.402,Math.cos(azimuth+.599))
    fill.intensity=.694+.173*portrait
  }
  return {ambient,key,rim,fill,sun,update}
}
