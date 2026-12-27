import * as T from 'three'
import {easuFragment,rcasKernel} from './fsr.js'
const vertexShader=`
varying vec2 st;
void main(){
  st=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`

// Small highlights are sampled from a quarter-resolution buffer. The radial
// samples only see bright gaps through the real trees and building silhouettes.
const glowFragment=`
varying vec2 st;
uniform sampler2D image,depth;
uniform vec2 px;
uniform vec3 sun;
void main(){
  vec3 m=vec3(0.);
  float air=0.;
  for(int i=0;i<4;++i){
    vec2 p=st+px*(vec2(float(i/2),mod(float(i),2.))-.5)*2.;
    vec3 c=clamp(texture2D(image,p).rgb,vec3(0.),vec3(5.));
    if(any(isnan(c)))c=vec3(0.);
    float y=dot(c,vec3(.28,.6,.12));
    m+=c*smoothstep(.53,1.45,y);
    air+=smoothstep(.99945,.99993,texture2D(depth,p).x);
  }
  vec2 d=st-sun.xy;
  float rays=0.;
  if(sun.z>0.){
    for(int i=0;i<12;++i){
      float u=(float(i)+.5)/12.;
      vec2 p=st-d*(u*.68);
      rays+=smoothstep(.99945,.99993,texture2D(depth,p).x)*(1.-u*.4);
    }
  }
  gl_FragColor=vec4(m*.25,(air*.033+rays*.091)*max(0.,sun.z));
}`
const blurFragment=`
varying vec2 st;
uniform sampler2D image;
uniform vec2 px;
void main(){
  vec4 result=texture2D(image,st)*.226;
  for(int side=0;side<2;++side){
    vec2 dir=px*(side==0?1.:-1.);
    result+=texture2D(image,st+dir*1.27)*.262;
    result+=texture2D(image,st+dir*3.11)*.102;
    result+=texture2D(image,st+dir*5.15)*.023;
  }
  gl_FragColor=result;
}`
const grain=`float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5;`
const sharpenFragment=rcasKernel+`
void main(){
  gl_FragColor=fsrRcas();
  ${grain}
  gl_FragColor.rgb+=grain*.0045;
}`
const finishFragment=`
varying vec2 st;
uniform sampler2D image,depth,glow;
uniform vec2 px;
uniform vec2 bounds;
uniform vec3 sun;
uniform float focus,aperture,dusk,studio,exposure;
float metres(vec2 p){
  float d=texture2D(depth,p).r;
  return bounds.x*bounds.y/(bounds.y-d*(bounds.y-bounds.x));
}
vec3 getRGB(vec2 uv){
  vec3 x=texture2D(image,uv).rgb;
  if(any(isnan(x))||any(isinf(x))) return vec3(.26,.19,.16);
  return clamp(x,0.,6.);
}
float y(vec3 c){return dot(c,vec3(.256,.665,.079));}
vec3 film(vec3 x){
  x=max(x,vec3(0.));
  vec3 k=clamp((x-.007)/.69,0.,1.);
  vec3 toe=vec3(.004,.006,.008)+.69*k*(.78+.22*smoothstep(vec3(.006),vec3(.56),k));
  vec3 shoulder=vec3(.694)+.304*(1.-exp(-max(x-.697,0.)*3.137));
  return mix(toe,shoulder,step(vec3(.697),x));
}
void main(){
  vec2 p=st;
  vec3 centre=getRGB(p);
  float d=metres(p);
  float w=px.y/px.x;
  vec2 coord=(p-.5)*vec2(w,1.);
  float blur=aperture*clamp(abs(1.-focus/max(d,.01))-.28,0.,1.);
  float occ=0.;
  vec3 c=centre;
  #ifndef LITE
    if(d<36.){
      float span=clamp(.083*focus+.08,.175,.6);
      vec2 strip=px*clamp(span/max(.002,d)*.41/px.y,2.,19.);
      float local=0.;
      for(int i=0;i<5;i++){
        float angle=float(i)*1.256637+.19;
        vec2 v=vec2(cos(angle),sin(angle))*strip*(.38+.12*float(i));
        float h0=d-metres(p+v);
        float h1=d-metres(p-v);
        float nearer=max(h0,h1);
        float valley=max(0.,h0+h1+.005);
        float prevent=1.-smoothstep(span*.8,span*2.,nearer);
        local+=smoothstep(.019,.17,nearer)*prevent*smoothstep(.006,.08,valley);
      }
      occ=local*.054*(1.-smoothstep(17.,36.,d));
    }
    if(blur>.52){
      vec2 stepPx=px*blur;
      float weight=1.;
      for(int i=0;i<10;i++){
        float angle=float(i)*2.39996;
        vec2 uv=p+stepPx*sqrt((float(i)+.5)*.1)*vec2(cos(angle),sin(angle));
        float t=metres(uv);
        float f=1.-smoothstep(.12,.37,1.-t/max(d,.02));
        vec3 nearby=getRGB(uv);
        float amount=(1.+.33*max(0.,y(nearby)-.72))*f;
        c+=nearby*amount;weight+=amount;
      }
      c=mix(centre,c/weight,smoothstep(.51,1.15,blur));
    }
  #endif
  c*=1.-occ;
  vec4 bloom=texture2D(glow,p);
  float dist=length((p-sun.xy)*vec2(w,1.));
  float air=(1.-smoothstep(.07,.87,dist))*max(sun.z,0.);
  vec3 light=mix(vec3(1.,.603,.238),vec3(1.,.32,.15),dusk);
  vec3 flare=light*air*(.015+bloom.a*.159);
  float lum=y(c);
  float mid=smoothstep(.02,.81,lum);
  c=mix(vec3(lum),c,mix(.94,1.016,studio));
  c*=mix(vec3(.973,1.034,1.09),vec3(1.103,1.011,.941),mid);
  c=mix(c,c*vec3(.99,.987,1.08)+vec3(.008,0.,.007),dusk*.41);
  c+=bloom.rgb*(.048-.018*studio)+flare;
  float vignette=dot(p-.5,p-.5);
  c*=exposure*(1.-.37*vignette-.35*vignette*vignette);
  c=film(c);
  #ifdef FSR_PREPARE
    // Store display-encoded bytes. An sRGB texture would undo this
    // transfer when sampled by the following reconstruction pass.
    gl_FragColor=sRGBTransferOETF(vec4(c,1.));
  #else
    ${grain}
    c+=grain*.0045;
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  #endif
}`

export function lens(renderer,lite=false){
  const high=renderer.extensions.has('EXT_color_buffer_float')&&!lite
  const targetOpts={type:high?T.HalfFloatType:T.UnsignedByteType,depthBuffer:false}
  const source=new T.WebGLRenderTarget(8,8,{...targetOpts,depthBuffer:true,samples:Math.min(high?4:2,renderer.capabilities.maxSamples)})
  const depth=source.depthTexture=new T.DepthTexture(8,8,T.UnsignedIntType)
  const glow=new T.WebGLRenderTarget(2,2,targetOpts)
  const soft=new T.WebGLRenderTarget(2,2,targetOpts)
  const flat=new T.Scene()
  const camera2=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const u={image:{value:source.texture},depth:{value:depth},glow:{value:glow.texture},sun:{value:new T.Vector3()},
    px:{value:new T.Vector2()},bounds:{value:new T.Vector2()},focus:{value:4},aperture:{value:2},
    studio:{value:0},dusk:{value:0},exposure:{value:1.04}}
  const direction={value:new T.Vector2()}
  function pass(fragmentShader,uniforms=u){
    return new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,defines:lite?{LITE:1}:{},depthTest:false,depthWrite:false})
  }
  const highlight=pass(glowFragment)
  const horizontal=pass(blurFragment,{image:{value:glow.texture},px:direction})
  const vertical=pass(blurFragment,{image:{value:soft.texture},px:direction})
  const finish=pass(finishFragment)
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),finish);quad.frustumCulled=false
  flat.add(quad)
  const pos=new T.Vector3(),forward=new T.Vector3()
  function resize(w,h){
    source.setSize(w,h)
    const w4=Math.max(2,Math.ceil(w/4)),h4=Math.max(2,Math.ceil(h/4))
    glow.setSize(w4,h4);soft.setSize(w4,h4)
    u.px.value.set(1/w,1/h)
  }
  // Allocate extra surfaces only for a display larger than the scene.
  // Native frames and offscreen photographs use the original film pass.
  let upscale
  function createUpscale(){
    const bytes={type:T.UnsignedByteType,colorSpace:T.NoColorSpace,depthBuffer:false,
      minFilter:T.NearestFilter,magFilter:T.NearestFilter}
    const encoded=new T.WebGLRenderTarget(1,1,bytes),expanded=new T.WebGLRenderTarget(1,1,bytes)
    const prepare=pass(finishFragment)
    prepare.defines.FSR_PREPARE=1
    const inputSize={value:new T.Vector2()}
    const easu=pass(easuFragment,{image:{value:encoded.texture},inputSize,outputSize:{value:size}})
    // A gentle setting keeps the fine guard hairs and whiskers soft.
    const rcas=pass(sharpenFragment,{image:{value:expanded.texture},sharpness:{value:1.75}})
    return {
      draw(paint){
        encoded.setSize(source.width,source.height)
        expanded.setSize(size.x,size.y)
        inputSize.value.set(source.width,source.height)
        paint(encoded,prepare)
        paint(expanded,easu)
        paint(null,rcas)
      },
      dispose(){for(const item of [encoded,expanded,prepare,easu,rcas])item.dispose()}
    }
  }
  const size=renderer.getDrawingBufferSize(new T.Vector2())
  resize(size.x,size.y)
  renderer.info.autoReset=false
  function draw(scene,camera,sun,{focus=4,aperture=1.85,dusk=0,studio=false,exposure=1.07,indoor=false,target=null}={}){
    renderer.info.reset()
    renderer.setRenderTarget(source);renderer.render(scene,camera)
    const c=camera.getWorldDirection(forward).dot(sun)
    pos.copy(camera.position).addScaledVector(sun,100).project(camera)
    u.sun.value.set(pos.x*.5+.5,pos.y*.5+.5,studio||indoor?0:T.MathUtils.smoothstep(c,.42,.94))
    u.focus.value=focus;u.aperture.value=aperture;u.dusk.value=dusk;u.studio.value=studio?1:0
    u.bounds.value.set(camera.near,camera.far)
    u.exposure.value=exposure
    const paint=(target,material)=>{
      quad.material=material;renderer.setRenderTarget(target);renderer.render(flat,camera2)
    }
    paint(glow,highlight)
    direction.value.set(1.18/glow.width,0);paint(soft,horizontal)
    direction.value.set(0,1.18/glow.height);paint(glow,vertical)
    if(!target){
      renderer.getDrawingBufferSize(size)
      if(size.x>source.width&&size.y>source.height){
        upscale??=createUpscale()
        return upscale.draw(paint)
      }
      upscale?.dispose()
      upscale=null
    }
    paint(target,finish)
  }
  return {draw,resize,getSize:size=>size.set(source.width,source.height),dispose(){
    upscale?.dispose()
    for(const item of [source,glow,soft,highlight,horizontal,vertical,finish,quad.geometry])item.dispose()
  }}
}
