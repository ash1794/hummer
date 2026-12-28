// Local glTF test renderer. The game (including camera and animation selection)
// runs in the same Luau module as the editor handoff.
import * as T from 'three'
import {GLTFLoader} from '/three/loaders/GLTFLoader.js'

export function makeScene(canvas,map) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  const camera=new T.PerspectiveCamera(52,1,.017,575),scene=new T.Scene()
  const loader=new GLTFLoader(), models=new Map(), tasks=new Map()
  const mobile=matchMedia('(pointer:coarse)').matches
  const sun=new T.DirectionalLight(0xffdec3,2.15)
  const bounce=new T.HemisphereLight(0xfff9f1,0xaca39b,1.68)
  const rim=new T.DirectionalLight(0xfffff1,1.1)
  rim.position.set(3,2,-2)
  scene.add(sun,sun.target,bounce,rim)
  scene.fog=new T.FogExp2(0xe6d9c5,.0073)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  sun.castShadow=true
  sun.shadow.mapSize.setScalar(mobile?1024:2048)
  Object.assign(sun.shadow.camera,{near:.5,far:100,left:-20,right:20,top:20,bottom:-20})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias=-.00014
  sun.shadow.normalBias=.018
  const sky=new T.Mesh(new T.SphereGeometry(480,36,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{studio:{value:0},dusk:{value:0}},
    vertexShader:'varying vec3 ray; void main(){ ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:`
      varying vec3 ray;
      uniform float studio,dusk;
      void main() {
        vec3 d=normalize(ray);
        vec3 l=normalize(vec3(-.76,.64,.43));
        float sun=max(0.,dot(l,d));
        vec3 haze=mix(vec3(.808,.709,.56),vec3(.94,.42,.19),dusk);
        vec3 zenith=mix(vec3(.162,.431,.757),vec3(.152,.174,.426),dusk);
        vec3 c=mix(haze,zenith,1.-exp(-3.45*max(0.,d.y)));
        c+=vec3(.91,.55,.20)*(pow(sun,8.)*.3+pow(sun,260.)*.9);
        c=mix(c,mix(vec3(.626,.516,.388),vec3(.371,.324,.28),smoothstep(.0,.67,d.y)),studio);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }))
  sky.renderOrder=-1
  scene.add(sky)
  const studioFloor=new T.Mesh(new T.PlaneGeometry(80,80),new T.ShadowMaterial({color:0x402418,opacity:.24}))
  studioFloor.rotation.x=-Math.PI/2;studioFloor.receiveShadow=true
  scene.add(studioFloor)
  const shadowCanvas=document.createElement('canvas')
  shadowCanvas.width=shadowCanvas.height=128
  const ctx=shadowCanvas.getContext('2d'),gradient=ctx.createRadialGradient(64,64,0,64,64,64)
  gradient.addColorStop(0,'rgba(36,20,12,.62)');gradient.addColorStop(.46,'rgba(43,25,18,.36)');gradient.addColorStop(1,'rgba(32,19,9,0)')
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128)
  const shadowTex=new T.CanvasTexture(shadowCanvas)
  shadowTex.colorSpace=T.SRGBColorSpace
  const shadowMaterial=new T.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1})
  const shadowPlane=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2)
  const ball=new T.Mesh(new T.SphereGeometry(.074,24,12),new T.MeshStandardMaterial({color:0xf99637,roughness:.68}))
  ball.castShadow=true;scene.add(ball)
  models.set('Ball',{root:ball})
  const loaderImage=new T.TextureLoader()
  const wingTexture=loaderImage.load('/assets/HummerWing.png')
  wingTexture.colorSpace=T.SRGBColorSpace
  const insects=map.wings.map(w=>{
    const wing=new T.Sprite(new T.SpriteMaterial({map:wingTexture,alphaTest:.05,color:new T.Color().setHSL(w.hue,.75,.68)}))
    scene.add(wing)
    return wing
  })
  const colorOptions=[0x3574aa,0xb7472b,0x773777,0x168277,0xeeaa27]
  const ensure=name=>{
    if(models.has(name))return
    if(!tasks.has(name))tasks.set(name,loader.loadAsync('/assets/'+name+'.glb').then(gltf=>{
      const root=gltf.scene,actor=gltf.animations.length>0
      root.visible=false
      root.traverse(m=>{
        if(!m.isMesh)return
        m.receiveShadow=true
        m.castShadow=!m.material.transparent || m.material.alphaTest>.01
        if(m.isSkinnedMesh)m.frustumCulled=false
      })
      const friend=map.friends.find(f=>'Friend-'+f.name===name)
      if(friend)root.scale.setScalar(friend.scale)
      const model={root,cloth:root.getObjectByName('Hummer_Bandana')}
      if(model.cloth)model.cloth.visible=false
      if(actor) {
        model.mixer=new T.AnimationMixer(root)
        model.clips=new Map(gltf.animations.map(clip=>[clip.name,clip]))
        model.shadow=new T.Mesh(shadowPlane,shadowMaterial.clone())
        scene.add(model.shadow)
      }
      models.set(name,model);scene.add(root)
    }).finally(()=>tasks.delete(name)))
    return tasks.get(name)
  }
  async function ready(mode) {
    const list=['Hummer']
    if(mode!=='studio')list.push('Campus')
    if(mode==='class')list.push(...Array.from({length:8},(_,i)=>'Students-'+i))
    if(mode==='adventure'||mode==='roam')list.push(...map.friends.map(f=>'Friend-'+f.name))
    await Promise.all(list.map(ensure))
  }
  function resize(){
    renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.4:1.6,Math.sqrt(3e6/(innerWidth*innerHeight))))
    renderer.setSize(innerWidth,innerHeight,false)
    camera.aspect=innerWidth/innerHeight
    camera.updateProjectionMatrix()
  }
  resize(); addEventListener('resize',resize)
  function animate(model,v,dt,pose) {
    const clip=model.clips.get(v.clip)||model.clips.get('idle')||model.clips.get('Idle')
    if(!clip)return
    if(model.clip!==clip) {
      const prev=model.anim
      model.anim=model.mixer.clipAction(clip).reset().play()
      if(prev && !pose)prev.crossFadeTo(model.anim,/rise|fall|pounce|gather|land/.test(clip.name)?.052:.16,false)
      else if(prev)prev.stop()
      model.clip=clip
    }
    const at=v.age
    if(Number.isFinite(at)&&at>=0) {
      model.anim.time=Math.min(at,clip.duration-.001)
      model.anim.timeScale=0
    } else {
      model.anim.timeScale=1
      if(/^(sit|loaf|nap)$/.test(clip.name)&&model.anim.time+dt>=clip.duration)model.anim.time=3
    }
    model.mixer.update(dt)
  }
  const screen=new T.Vector3()
  function draw(frame,dt) {
    const c=frame.camera,studio=frame.mode==='studio',hero=frame.actors.Hummer
    if(!c||!hero)return
    const pose=frame.round?.done
    camera.fov=c.fov
    camera.position.set(-c.x,c.y,c.z)
    camera.lookAt(-c.tx,c.ty,c.tz)
    camera.updateProjectionMatrix()
    if(c.shift){
      camera.projectionMatrix.elements[9]=c.shift
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }
    const dusk=Math.min(1,(frame.story?.endingTime||0)/5)
    sky.position.copy(camera.position)
    sky.material.uniforms.studio.value=studio?1:0
    sky.material.uniforms.dusk.value=dusk
    studioFloor.visible=studio
    rim.intensity=studio?1.12:.19
    sun.target.position.set(-hero.x,hero.y,hero.z)
    sun.position.copy(sun.target.position).add(studio?new T.Vector3(-16,21,30):new T.Vector3(-25,27-dusk*19,21))
    sun.color.setRGB(1,.74-.31*dusk,.57-.33*dusk)
    sun.intensity=studio?2.22:2.22-dusk*.32
    bounce.intensity=studio?1.62:1.58-dusk*.44
    for(const [name,model] of models){
      const v=frame.actors[name]
      const far=v&&name.startsWith('Friend-')&&Math.hypot(v.x-hero.x,v.z-hero.z)>62
      model.root.visible=!!v&&!far
      if(model.shadow)model.shadow.visible=model.root.visible
      if(!model.root.visible || v.x==null)continue
      model.root.position.set(-v.x,v.y,v.z)
      model.root.rotation.y=-v.yaw
      if(model.cloth){
        model.cloth.visible=name==='Hummer'&&frame.cloth>=-1
        if(model.cloth.visible)model.cloth.material.color.setHex(colorOptions[frame.cloth+1])
      }
      if(model.shadow){
        const floor=name==='Hummer'&&!pose?frame.floor??v.y:v.y
        model.shadow.position.set(-v.x,floor+.009,v.z)
        model.shadow.rotation.y=-v.yaw
        model.shadow.scale.set(.54,1,name.startsWith('Students-')?.67:1.04)
        model.shadow.material.opacity=1/(1+.76*Math.max(0,v.y-floor))
      }
      if(v.clip&&model.mixer)animate(model,v,dt,pose)
    }
    for(const [i,wing] of insects.entries()){
      const w=map.wings[i],t=w.offset+frame.time*w.speed
      wing.visible=!!frame.story&&!frame.story.room&&!frame.story.found?.includes?.(i)&&Math.hypot(w.at.x-hero.x,w.at.z-hero.z)<50
      if(!wing.visible)continue
      wing.position.set(-w.at.x+Math.sin(t)*.4,w.at.y+w.height+.15*Math.sin(t*3),w.at.z+.4*Math.cos(t))
      wing.scale.set(.22*(.3+.7*Math.abs(Math.sin(t*11))),.19,1)
    }
    renderer.render(scene,camera)
    const mark=frame.goal
    if(mark){
      screen.set(-mark.x,(mark.y||0)+(frame.goal?.type==='cat'?.8:1.05),mark.z).project(camera)
      return {left:screen.x,top:screen.y,behind:screen.z>1,metres:Math.round(.6*Math.hypot(mark.x-hero.x,mark.z-hero.z))}
    }
  }
  function photograph(frame){
    // Class.photo positions both rows for a 16:9 lens, independent of the HUD.
    // Render the camera again at that aspect so portrait screens retain both edges.
    const group=frame.round?.done
    try{
      if(group){
        renderer.setPixelRatio(1)
        renderer.setSize(1600,900,false)
        camera.aspect=16/9
      }
      draw(frame,0)
      return canvas.toDataURL('image/jpeg',.94)
    }finally{
      if(group){
        resize()
        draw(frame,0)
      }
    }
  }
  return {draw,ready,ensure,resize,photograph}
}
