// Functions passed to Playwright run in a fresh game page. The stills and
// film use the same simulation clock, inputs and camera easing.
export const seed=1701
export const settings={
  portrait:{width:1440,height:900,dpr:1.5},
  desktop:{width:1366,height:768,dpr:1},
  phone:{width:390,height:844,dpr:3}
}
export const route={
  fps:30,frames:270,
  cues:{
    21:[-.34,0],75:[-.24,-.24],90:[0,-.32],108:[.24,-.24],123:[.34,0],
    138:'jump',176:[0,0],201:'loaf'
  },
  stills:{8:'profile',48:'walk',78:'turn',103:'front',132:'return',151:'jump',191:'stop',266:'rest'}
}

export function prepare(seed){
  let state=seed
  Math.random=()=>{state=state*16807%2147483647;return state/2147483647}
  Object.defineProperty(navigator,'hardwareConcurrency',{value:matchMedia('(pointer:coarse)').matches?6:12})
  Object.defineProperty(window,'__hummer',{configurable:true,set(h){
    h.manual()
    Object.defineProperty(window,'__hummer',{value:h})
  }})
}

export async function start(route){
  const h=window.__hummer,{renderer,cat,game}=h
  const canvas=renderer.domElement
  if(!cat.body?.isSkinnedMesh||!cat.body.geometry.attributes._pigment||!cat.root.parent)
    throw Error('Expected the loaded, pigmented Hummer rig')
  window.readFrame=(name,details={},film=false)=>{
    if(renderer.getContext().isContextLost())throw Error('WebGL context lost')
    const result={name,width:canvas.width,height:canvas.height,...details}
    // Read the rendered framebuffer immediately, before browser compositing.
    // This includes the in-game lens and leaves menus and HUD out of the proof.
    if(name)result.png=canvas.toDataURL('image/png').split(',')[1]
    if(film)result.jpg=canvas.toDataURL('image/jpeg',.95).split(',')[1]
    return result
  }
  if(h.mode==='studio')return
  const {PLAN}=await import('/src/scale.js')
  game.roam(true)
  h.teleport(-4.5*PLAN,59.5*PLAN,Math.PI*1.5)
  h.rig.reset(cat.root.position,Math.PI)
  h.simulate(1.5)
  let frame=0
  window.advanceProof=(to,film)=>{
    for(;frame<to;){
      const i=++frame
      // A tiny vertical orbit keeps the game camera side-on while walking.
      if(i%18===0)game.drag(0,i%36===0?-.2:.2)
      const cue=route.cues[i]
      if(Array.isArray(cue))game.input(...cue,0)
      else if(cue==='jump')game.jump()
      else if(cue&&!game.act(cue))throw Error('Could not begin '+cue)
      h.simulate(1/route.fps)
    }
    h.render()
    const m=h.move.state,name=route.stills[frame]
    const delta=cat.root.rotation.y-h.rig.view
    const angle=Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI
    const phase=m.jump?.phase??''
    if(![angle,m.speed,...cat.root.position.toArray(),...h.camera.position.toArray()].every(Number.isFinite))
      throw Error('Invalid pose or camera at '+frame)
    if((name==='profile'&&Math.abs(angle-90)>5)||(name==='walk'&&m.speed<=0)||
       (name==='turn'&&Math.abs(m.turn)<.01)||(name==='jump'&&!['rise','fall'].includes(phase))||
       (name==='rest'&&h.action!=='loaf'))throw Error('Missed '+name+' at frame '+frame)
    return window.readFrame(name,{frame,angle:+angle.toFixed(1),action:h.action,phase},film)
  }
}

export function studio(){
  const h=window.__hummer,{cat,game,renderer}=h
  const shots=[]
  game.view('profile')
  h.simulate(2.4)
  h.render()
  shots.push(window.readFrame('studio'))
  game.view('portrait')
  h.simulate(2.3)
  h.render()
  shots.push(window.readFrame('portrait'))

  // Keep the actual meshes, skinning, eye highlights, fur and self-shadow.
  // Isolate the silhouette with a neutral backdrop, white stage lights and
  // a fixed lens. These diagnostic frames bypass the game's film treatment.
  const scene=cat.root.parent,camera=h.camera.clone()
  const lamps=scene.children.filter(o=>o.isDirectionalLight)
  const ambient=scene.children.find(o=>o.isHemisphereLight)
  if(!ambient||!lamps.length)throw Error('Expected the in-game portrait lights')
  for(const o of scene.children)if(o.isMesh)o.visible=false
  scene.background=ambient.color.clone().set(0x767d7b)
  const plain=(name,azimuth,head=false)=>{
    const target=camera.position.clone().set(0,head?1.23:.865,head?.69:-.476)
    const distance=head?4.8:32,span=head?.827:2.25
    const vector=a=>camera.position.clone().set(Math.sin(a),0,Math.cos(a))
    camera.position.copy(target).addScaledVector(vector(azimuth),distance)
    if(name==='overhead'){
      camera.position.copy(target)
      camera.position.y+=distance
      camera.up.set(-1,0,0)
    }else camera.up.set(0,1,0)
    camera.lookAt(target)
    camera.fov=Math.atan(.5*span/distance)*360/Math.PI
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    ambient.color.set(0xffffff)
    ambient.groundColor.set(0xe0e0e0)
    ambient.intensity=1.51
    for(const [i,lamp] of lamps.entries()){
      lamp.color.set(0xffffff)
      lamp.intensity=lamp.castShadow?1.64:.46
      const side=lamp.castShadow?-.85:i===1?2.48:.79
      const dir=vector(azimuth+side)
      dir.y=lamp.castShadow?1.12:.53
      lamp.position.copy(lamp.target.position).addScaledVector(dir,5.5)
    }
    renderer.setRenderTarget(null)
    renderer.render(scene,camera)
    shots.push(window.readFrame(name))
  }
  game.drag(.163*730/Math.PI,0)
  h.simulate(1.38)
  plain('front',0,true)
  game.view('profile')
  h.simulate(2.4)
  plain('profile',Math.PI/2)
  plain('opposite',-Math.PI/2)
  plain('overhead',Math.PI/2)
  game.fur(0)
  plain('pressed',Math.PI/2)
  return shots
}
