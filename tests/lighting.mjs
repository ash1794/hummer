// Paired fixed-camera checks in Chrome. The movable flag is a shadow
// caster in the test scene only. It never enters a game bundle.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {UnsignedByteType,NoColorSpace,PerspectiveCamera,Scene,Vector3} from 'three'
import {skyLight} from '../src/atmosphere.js'
import {PLAN} from '../src/scale.js'
import {readingLedge} from '../src/layout.js'
// As Hummer walks, stationary shadows can scroll by whole texels only.
// Check both map sizes and both sun directions using Three's real light.
for(const low of [false,true]){
  const scene=new Scene(),camera=new PerspectiveCamera()
  const {key,update}=skyLight(scene,low)
  const player=new Vector3(),fixed=new Vector3(-19.35,.56,166.3)
  for(const dusk of [0,1]){
    let last
    for(let i=0;i<=120;i++){
      const t=i/120
      player.set(-20.77+2.4*t,0,163.13+2.4*t)
      update(t,camera,player,dusk)
      scene.updateMatrixWorld()
      key.shadow.updateMatrices(key)
      const p=fixed.clone().applyMatrix4(key.shadow.matrix).multiplyScalar(key.shadow.mapSize.x)
      if(last)for(const d of [p.x-last.x,p.y-last.y])
        assert(Math.abs(d-Math.round(d))<1e-7,'Stationary campus shadow drifted')
      last=p
    }
  }
}

const base=process.env.URL||process.argv[2]||'http://127.0.0.1:5283/'
const dir='checks/light'
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
const errors=[]
try{
for(const touch of [false,true]){
  const width=touch?390:750,height=touch?844:975
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:touch,hasTouch:touch})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,780))})
  await page.routeWebSocket('**/*',()=>{})
  await page.addInitScript(()=>{
    // Exercise the coarse-pointer low tier even on a many-core dev machine.
    Object.defineProperty(navigator,'hardwareConcurrency',{value:4})
    Object.defineProperty(window,'__hummer',{configurable:true,set(h){
      h.manual()
      Object.defineProperty(window,'__hummer',{value:h})
    }})
  })
  await page.goto(base)
  await page.click('#play')
  await page.waitForFunction(()=>window.__hummer?.mode==='game')
  const initial=await page.evaluate(plan=>{
    const h=window.__hummer,{cat,world,camera}=h
    h.teleport(-16.89*plan,58.37*plan,2.33)
    cat.root.rotation.y+=Math.PI
    h.game.drag(0,-68)
    h.game.zoom(1.43)
    h.simulate(.36);h.game.act('loaf');h.simulate(2.37)
    const features=cat.root.children[0]
    const {renderer}=h,original=renderer.renderBufferDirect
    let depth=0,visible=0
    renderer.renderBufferDirect=function(cam,scene,geo,material,object,group){
      const before=renderer.info.render.triangles
      original.call(renderer,cam,scene,geo,material,object,group)
      if(object!==features&&object!==cat.body)return
      const count=renderer.info.render.triangles-before
      if(cam.isOrthographicCamera)depth+=count
      else visible+=count
    }
    try{h.render()}finally{renderer.renderBufferDirect=original}
    const contacts=world.scene.children.filter(o=>/^Hummer .*contact/.test(o.name))
    const head=cat.headPoint(cat.root.position.clone()).project(camera)
    const foot=cat.root.position.clone().project(camera)
    window.inspection={features,contacts}
    return {low:world.low,depth,visible,receive:[features,cat.body].map(o=>o.receiveShadow),
      actors:world.scene.getObjectByName('Sunset catnap').children.filter(o=>o.isGroup).map(o=>o.children[0].receiveShadow),
      contacts:contacts.map(o=>o.position.y),pose:h.action,
      cx:(head.x+1)*innerWidth/2,top:(1-head.y)*innerHeight/2,bottom:(1-foot.y)*innerHeight/2}
  },PLAN)
  assert.equal(initial.pose,'loaf')
  if(touch)assert(initial.low)
  assert(initial.visible>180000,'Visible hero coat was reduced')
  if(initial.low)assert(initial.depth>10000&&initial.depth<22000,'Out-of-budget hero shadow')
  else assert.equal(initial.depth,initial.visible)
  assert.deepEqual(initial.receive,[true,true])
  assert.deepEqual(initial.actors,Array(5).fill(true))
  assert.equal(initial.contacts.length,5)
  assert(initial.contacts.every(h=>h>0&&h<.0015))
  const frame=async label=>{
    await page.evaluate(()=>window.__hummer.render())
    const target=dir+'/'+(touch?'phone':'desktop')+'-'+label+'.png'
    await page.screenshot({path:target})
    return sharp(target).removeAlpha().raw().toBuffer()
  }
  const lawn=await frame('bench')
  await page.evaluate(()=>{
    const {world,cat}=__hummer
    const {scene,lights}=world
    const {contacts}=inspection
    scene.traverse(o=>{if(o.isMesh||o.isLine||o.isPoints)o.castShadow=false})
    const flag=contacts[0].clone()
    flag.material=flag.material.clone()
    Object.assign(flag.material,{transparent:false,opacity:1,colorWrite:false,depthWrite:false,side:2,map:null})
    flag.position.copy(cat.root.position).addScaledVector(lights.sun,6)
    flag.scale.setScalar(40)
    flag.castShadow=true
    flag.frustumCulled=false
    scene.add(flag)
    inspection.flag=flag
  })
  const shade=await frame('shade')
  // Change just one receiver at a time. No resimulation, auto-exposure
  // or random movements between the four renders.
  await page.evaluate(()=>inspection.features.receiveShadow=false)
  const litFace=await frame('face-no-shadow')
  await page.evaluate(()=>{inspection.features.receiveShadow=true;__hummer.cat.body.receiveShadow=false})
  const litGroom=await frame('coat-no-shadow')
  await page.evaluate(()=>{__hummer.cat.body.receiveShadow=true;inspection.flag.visible=false})
  const sun=await frame('sun')
  const {cx,top,bottom}=initial
  const size=Math.max(34,bottom-top)
  function lighter(a,b,lo,hi){
    let changed=0,total=0
    for(let y=Math.round(top+size*lo);y<Math.min(height,top+size*hi);y++)
      for(let x=Math.max(0,Math.round(cx-size*.7));x<Math.min(width,cx+size*.7);x++){
        const i=(y*width+x)*3
        const delta=(a[i]-b[i])*.22+(a[i+1]-b[i+1])*.71+(a[i+2]-b[i+2])*.07
        if(delta>8)changed++
        total++
      }
    return +(changed/total).toFixed(4)
  }
  const changes={features:lighter(litFace,shade,-.8,.25),coat:lighter(litGroom,shade,.1,1),
    whole:lighter(sun,shade,-.8,1),actualShade:lighter(sun,lawn,-.8,1)}
  console.log(touch?'touch':'desktop',initial.depth,initial.visible,changes)
  assert(changes.features>.006,'Ear and face details ignored the shadow caster')
  assert(changes.coat>.02,'Groom ignored the shadow caster')
  assert(changes.whole>.17&&changes.actualShade>.035,'Missing key or natural shade')
  const supports=await page.evaluate(([plan,ledge])=>{
    const h=window.__hummer
    const out=[]
    for(const [x,z] of [[-15*plan,56*plan],[ledge.x,ledge.z],[0,0]]){
      h.teleport(x,z,Math.PI/2);h.simulate(.45)
      const p=h.cat.root.position,ground=h.world.terrain.floor(p.x,p.z,p.y+.04)
      const coords=inspection.contacts.filter(o=>o.visible&&o.material.opacity>.22).map(o=>o.position)
      out.push({ground,count:coords.length,
        gap:Math.max(...coords.map(v=>Math.abs(v.y-h.world.terrain.floor(v.x,v.z,v.y+.015,.014))))})
    }
    return out
  },[PLAN,readingLedge])
  assert(supports[0].ground>.7&&supports[0].ground<.8&&supports[1].ground===readingLedge.h)
  assert(supports.every(s=>s.count>=3&&s.gap<.0015),JSON.stringify(supports))
  await checkDisplay(page,initial.low,width,height)
  await checkSkinnedDetails(page)
  assert.deepEqual(errors,[])
  await page.close()
}
}finally{await browser.close()}

// Inspect the real pass destinations at a fixed simulation tick. Include
// fractional DPR where WebGLRenderer rounds a viewport up by one pixel.
async function checkDisplay(page,low,width,height){
  const scale=Math.min(low?1.44:1.92,Math.sqrt((low?1100000:2950000)/(width*height)))
  async function frame(dpr,ratio){
    const report=await page.evaluate(dpr=>{
      Object.defineProperty(window,'devicePixelRatio',{value:dpr,configurable:true})
      dispatchEvent(new Event('resize'))
      const h=__hummer,r=h.renderer,g=r.getContext(),render=r.render
      const passes=[]
      r.render=function(scene,camera){
        const t=r.getRenderTarget(),m=scene.children[0]?.material
        passes.push({dest:t?[t.width,t.height]:null,type:t?.texture.type,color:t?.texture.colorSpace,
          samples:t?.samples,prepare:m?.defines?.FSR_PREPARE,
          input:m?.uniforms?.inputSize?.value.toArray(),output:m?.uniforms?.outputSize?.value.toArray(),
          sharp:m?.uniforms?.sharpness?.value})
        return render.call(r,scene,camera)
      }
      try{h.render()}finally{r.render=render}
      return {passes,viewport:Array.from(g.getParameter(g.VIEWPORT)),textures:r.info.memory.textures,
        canvas:[g.drawingBufferWidth,g.drawingBufferHeight],error:g.getError()}
    },dpr)
    const {passes,canvas,viewport,textures,error}=report
    const pixels=s=>[Math.floor(width*s),Math.floor(height*s)]
    assert.equal(error,0)
    assert.deepEqual(passes[0].dest,pixels(scale))
    assert.deepEqual(canvas,pixels(scale*ratio))
    assert.equal(passes.at(-1).dest,null)
    assert.equal(passes.length,ratio>1?7:5)
    if(ratio>1){
      assert.deepEqual(viewport,[0,0,...canvas])
      const [film,easu,rcas]=passes.slice(-3)
      assert.equal(film.prepare,1)
      assert.deepEqual(film.dest,pixels(scale))
      for(const t of [film,easu])assert.deepEqual([t.type,t.color,t.samples],[UnsignedByteType,NoColorSpace,0])
      assert.deepEqual(easu.input,film.dest)
      assert.deepEqual(easu.output,canvas)
      assert.deepEqual(easu.dest,canvas)
      assert.ok(Number.isFinite(rcas.sharp))
    }
    return {textures,canvas}
  }
  const base=await frame(scale*1.12,1)
  const active=await frame(scale*1.20,1.20)
  const capped=await frame(3,1.30)
  assert.equal(active.textures,base.textures+2)
  assert.equal(capped.textures,active.textures)
  const photo=await page.evaluate(async()=>{
    const {game}=__hummer
    try{
      game.setPhoto(true)
      const bmp=await createImageBitmap(await game.capture())
      const size=[bmp.width,bmp.height]
      bmp.close()
      return size
    }finally{
      game.setPhoto(false)
    }
  })
  assert.deepEqual(photo,capped.canvas)
  assert.deepEqual(await frame(scale*1.12,1),base,'native switch retained extra buffers')
}

// Inspect the coordinate actually used for pigment on a skinned eye.
// Fixed local UVs look plausible head-on, then paint the pupil on the
// outside of the glass as the view swings to one side.
async function checkSkinnedDetails(page){
  const samples=await page.evaluate(()=>{
    const {renderer,world,camera}=window.__hummer
    const {features}=window.inspection
    const size=renderer.getSize(camera.position.clone()),dpr=renderer.getPixelRatio()
    const gl=renderer.getContext(),pixel=new Uint8Array(4)
    const scene=new world.scene.constructor(),view=camera.clone()
    const probe=features.clone(false)
    probe.material=features.material.clone()
    probe.material.defines={...features.material.defines}
    probe.material.onBeforeCompile=(shader,r)=>{
      features.material.onBeforeCompile(shader,r)
      shader.fragmentShader=shader.fragmentShader.replace('float r = length(st *',`
        float parallax=st.x-(vRest.x+side*felineGaze.z-felineGaze.x);
        gl_FragColor=vec4(.5+parallax*20.,.25,.75,1.);
        return;
        float r = length(st *`)
    }
    probe.matrixAutoUpdate=false
    probe.matrix.copy(features.matrixWorld)
    probe.frustumCulled=false
    probe.visible=true
    scene.add(probe)
    renderer.setRenderTarget(null)
    const shape=features.geometry,{start,count}=shape.drawRange
    const head=features.skeleton.getBoneByName('Head')
    const out=[]
    try{
      view.near=.001;view.far=8;view.fov=8;view.aspect=1;view.updateProjectionMatrix()
      renderer.setPixelRatio(1)
      renderer.setSize(65,65,false)
      for(const part of features.userData.parts.filter(p=>p.name==='iris')){
        shape.setDrawRange(part.start,part.count)
        const mid=part.vertexStart+(part.vertexCount-1)/2
        const centre=features.getVertexPosition(mid,view.position.clone()).applyMatrix4(features.matrixWorld)
        const side=shape.attributes.surface.getX(mid)<-3.5?-1:1
        const values=[]
        for(const theta of [0,.64,1.37]){
          const ray=view.position.clone().set(side*Math.sin(theta),0,Math.cos(theta))
          ray.transformDirection(head.matrixWorld)
          view.position.copy(centre).addScaledVector(ray,.24)
          view.lookAt(centre)
          renderer.render(scene,view)
          gl.readPixels(32,32,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
          if(Math.abs(pixel[1]-64)>2||Math.abs(pixel[2]-191)>2)
            throw Error('Missing iris sample '+side+' '+theta+' '+pixel)
          values.push(+((pixel[0]/255-.5)*side/20).toFixed(5))
        }
        out.push(values)
      }
      // A valid CPU tongue tip once appeared detached on the GPU. Draw
      // just the lifted tongue with the actual detail shader. Compare its
      // silhouette to Three's full four-weight skinning at the same pose.
      const {cat}=window.__hummer
      cat.washSide(1,0)
      for(let i=0;i<=48;i++)cat.update(i/60,1/60,0,false,'groom',i/60,0,{fullWash:true})
      cat.root.updateMatrixWorld(true)
      probe.matrix.copy(features.matrixWorld)
      const part=features.userData.parts.find(p=>p.name==='tongue')
      shape.setDrawRange(part.start,part.count)
      const tip=features.skeleton.getBoneByName('Tongue 3').getWorldPosition(view.position.clone())
      const lip=features.skeleton.getBoneByName('Tongue 0').getWorldPosition(view.position.clone())
      const centre=tip.lerp(lip,.5)
      const ray=view.position.clone().set(1,0,0).transformDirection(head.matrixWorld)
      view.position.copy(centre).addScaledVector(ray,.32)
      view.lookAt(centre)
      const side=128
      renderer.setSize(side,side,false)
      function mask(regular){
        probe.material.onBeforeCompile=(shader,r)=>{
          if(!regular)features.material.onBeforeCompile(shader,r)
          shader.fragmentShader='void main(){gl_FragColor=vec4(0.,1.,0.,1.);}'
        }
        probe.material.customProgramCacheKey=()=>regular?'reference-lick':'game-lick'
        probe.material.needsUpdate=true
        renderer.render(scene,view)
        const pixels=new Uint8Array(side*side*4)
        gl.readPixels(0,0,side,side,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        return pixels.filter((p,i)=>i%4===1).map(p=>Number(p>127))
      }
      const reference=mask(true),visible=mask(false)
      const area=reference.reduce((a,b)=>a+b,0)
      const diff=reference.reduce((a,b,i)=>a+Math.abs(visible[i]-b),0)
      if(area<120||diff>.02*area)throw Error('Tongue projection mismatch '+diff+' / '+area)
    }finally{
      shape.setDrawRange(start,count)
      renderer.setPixelRatio(dpr)
      renderer.setSize(size.x,size.y,false)
      probe.material.dispose()
    }
    return out
  })
  console.log('Iris offset behind each cornea',samples)
  assert.equal(samples.length,2)
  for(const [front,turn,profile] of samples){
    assert(Math.abs(front)<.001,'Corneal correction moved the front gaze')
    assert(turn<-.002&&profile<turn-.001&&profile>-.020,'Lost iris depth in profile')
  }
}
