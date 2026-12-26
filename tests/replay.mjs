// Supply a loopback dev origin in URL or use the default, then run
//   node tests/replay.mjs [--seed=1701] [--diagnostics] [--cpu-canvas | --reference]
// --cpu-canvas requests software rasterization of the painted 2D maps.
// --reference also runs the same WebGL shaders through SwiftShader.
// Both are optional and leave the exact pixel comparison unchanged.
// Actual gameplay, recorded twice in fresh Chrome processes. Nothing here
// runs in the game bundle. All times below are completed 60 Hz ticks.
import {chromium} from 'playwright'
import sharp from 'sharp'
import {mkdir,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {randomSeed,readingLedge} from '../src/layout.js'

const {values}=parseArgs({options:{
  reference:{type:'boolean'},'cpu-canvas':{type:'boolean'},diagnostics:{type:'boolean'},seed:{type:'string',default:'1701'}
}})
const seed=Number(values.seed)
if(!Number.isInteger(seed)||seed<1||seed>=2147483647)throw Error('Use an integer seed between 1 and 2147483646.')
const url=process.env.URL||'http://127.0.0.1:5282/',hz=60
const origin=new URL(url)
if(origin.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(origin.hostname)||url!==origin.origin+'/')throw Error('Use a loopback dev root')
const reference=!!values.reference
const software=reference||!!values['cpu-canvas']
const suffix=reference?'-reference':software?'-cpu-canvas':''
const out=fileURLToPath(new URL('../checks/replay'+suffix+'/',import.meta.url))
const viewport={width:1280,height:720},deviceScaleFactor=1.25
const json=(file,obj)=>writeFile(join(out,file),JSON.stringify(obj,null,2)+'\n')
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

async function sourceDigest(){
  const src=new URL('../src/',import.meta.url)
  const names=(await readdir(src,{recursive:true})).filter(s=>s.endsWith('.js')).sort()
  names.push('../model/hummer-coat.glb','../model/coat-atlas.webp')
  const hash=createHash('sha256')
  for(const name of names)hash.update(name).update(await readFile(new URL(name,src)))
  return hash.digest('hex')
}

// Generate the input stream once. Both passes consume the same events,
// including one explicit location cut so the short test reaches Footnote.
const random=randomSeed(seed),side=random()<.5?'a':'d'
const {x,z,d,h}=readingLedge
const timeline=[
  [26,'still','arrival'],
  [54,'down','w'],
  [115,'up','w'],[115,'down',side],
  [129,'still','turn'],
  [160,'up',side],
  [196,'look',-598-Math.round(random()*27),-45],
  [197,'zoom',1.3],
  [246,'press','e'],
  [263,'still','meow'],
  [334,'press','c'],
  [409,'still','seated'],
  [424,'place',x+.64*(random()-.5),z-d/2-3.47,0],
  [438,'down','w'],[474,'up','w'],
  [520,'still','footnote'],
  [535,'down','Space'],
  [561,'still','reach'],
  [617,'still','hanging'],
  [643,'up','Space'],
  [658,'still','pull'],
  [729,'still','landing'],
  [739,'press','z'],
  [820,'still','nap']
]
const shots=timeline.filter(([,op])=>op==='still').map(([tick,,name])=>({tick,name}))

// Inject only in the isolated test context. Take manual control before
// start() schedules its first RAF, including on a very fast machine.
function prepare(seed){
  let state=seed
  Math.random=()=>{state=state*16807%2147483647;return state/2147483647}
  Object.defineProperty(window,'__hummer',{configurable:true,set(value){
    value.manual(true)
    Object.defineProperty(window,'__hummer',{value})
  }})
}

// Batching reduces browser round trips. The engine still sees exactly one
// simulation step per row. Tick one was already performed by present().
function advance({from,to,hz}){
  const h=window.__hummer,rows=[]
  for(let tick=from+1;tick<=to;tick++){
    if(tick!==1)h.simulate(1/hz,1/hz)
    const {cat,camera,rig,time,move,score,quest,action,age}=h
    const m=move.state,root=cat.root
    const position=root.position.toArray(),quaternion=camera.quaternion.toArray()
    const eye=camera.position.toArray(),fov=camera.fov,bearing=rig.view
    if(![time,...position,...quaternion,...eye,fov,bearing,m.speed,m.turn].every(Number.isFinite))
      throw Error('Non-finite transform at tick '+tick)
    if(Math.abs(time-tick/hz)>1e-9)throw Error('Game clock drift at tick '+tick+' ('+time+'s)')
    rows.push({tick,time,action,age,
      motor:{position,yaw:root.rotation.y,speed:m.speed,turn:m.turn,floor:m.floor,
        phase:m.jump?.phase??'',holding:m.holding,events:[...m.events]},
      camera:{position:eye,quaternion,fov,bearing,shift:camera.projectionMatrix.elements.slice(8,10)},
      game:{coins:score.coins,best:score.best,total:score.total,multiplier:score.multiplier,
        labels:[...score.labels],friends:quest.state.friends.length,found:quest.state.found.length,
        prompt:quest.near?.text??'',requested:quest.near?.action??''}})
  }
  return rows
}

// Capture the game's own fully shaded WebGL image. Reading it immediately
// after paint avoids compositor timing and includes the real lens pass.
async function capture(){
  const h=window.__hummer,{renderer}=h
  h.render()
  const {width,height}=renderer.domElement
  const {calls,triangles}=renderer.info.render
  const gl=renderer.getContext()
  const extension=gl.getExtension('WEBGL_debug_renderer_info')
  const device=gl.getParameter(extension?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)
  const pixels=renderer.domElement.toDataURL('image/png').split(',')[1]
  // A second paint with no clock step separates variation in rendering
  // from differences between the two simulations.
  function read(){
    const bytes=new Uint8Array(width*height*4)
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
    return new Uint32Array(bytes.buffer)
  }
  const first=read()
  h.render()
  const second=read()
  const repaint={count:0,samples:[]}
  for(let i=0;i<first.length;i++){
    if(first[i]===second[i])continue
    repaint.count++
    if(repaint.samples.length<6){
      const color=data=>Array.from(new Uint8Array(data.buffer,4*i,4))
      repaint.samples.push({x:i%width,y:height-1-Math.floor(i/width),a:color(first),b:color(second)})
    }
  }
  const matrices=[]
  h.world.scene.traverseVisible(o=>matrices.push(...o.matrixWorld.elements))
  async function hash(array){
    const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',array))
    return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
  }
  const pose=await hash(h.cat.body.skeleton.boneMatrices)
  const scene=await hash(new Float64Array(matrices))
  repaint.digest=await hash(second)
  return {pixels,render:{width,height,device,calls,triangles,low:h.world.low,pose,scene,repaint}}
}

async function play(browser,pass){
  const dir=join(out,pass)
  await mkdir(dir,{recursive:true})
  const context=await browser.newContext({viewport,deviceScaleFactor,reducedMotion:'no-preference',
    locale:'en-US',timezoneId:'UTC',serviceWorkers:'block'})
  const rows=[],renders={},errors=[]
  const diagnostic=pass==='diagnostics'
  try{
    const page=await context.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',line=>{if(line.type()==='error')errors.push(line.text().slice(0,400))})
    // Keep visitors and Vite hot updates out of both isolated runs.
    await page.routeWebSocket('**/*',()=>{})
    await page.addInitScript(prepare,seed)
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await page.click('#play')
    await page.waitForFunction(()=>window.__hummer?.mode==='game',null,{timeout:30000})
    await page.evaluate(()=>{
      const h=window.__hummer
      if(h.time!==1/60||h.paused)throw Error('Did not start on the first game tick')
      h.game.motion(true)
    })
    for(const [tick,op,a,b,c] of timeline){
      if(tick>rows.length)rows.push(...await page.evaluate(advance,{from:rows.length,to:tick,hz}))
      if(op==='still'){
        if(diagnostic){
          if(a==='seated'||a==='hanging'){
            const pair=await page.evaluate(study)
            for(const kind of ['clay','wire'])await writeFile(join(dir,a+'-'+kind+'.png'),Buffer.from(pair[kind],'base64'))
            renders[a]=pair.geometry
          }
          if(a==='hanging')break
        }else{
          const {pixels,render}=await page.evaluate(capture)
          renders[a]=render
          await writeFile(join(dir,a+'.png'),Buffer.from(pixels,'base64'))
        }
      }else if(op==='place')await page.evaluate(q=>window.__hummer.teleport(...q),[a,b,c])
      else if(op==='look')await page.evaluate(q=>window.__hummer.game.drag(...q),[a,b])
      else if(op==='zoom')await page.evaluate(n=>window.__hummer.game.zoom(n),a)
      else await page.keyboard[op](a)
    }
    return {rows,renders,errors}
  }finally{
    await context.close()
    if(!diagnostic)await writeFile(join(dir,'ticks.jsonl'),rows.map(r=>JSON.stringify(r)+'\n').join(''))
    await json(join(pass,'render.json'),{renders,errors})
  }
}

// Optional third pass in a separate browser context. The diagnostic
// renderer draws a posed, skeleton-aware copy, with no campus or HUD.
async function study(){
  const module=performance.getEntriesByType('resource').find(e=>e.name.includes('/deps/three.js?'))
  const T=await import(module?.name||'/node_modules/three/build/three.module.js')
  const {clone}=await import('/node_modules/three/examples/jsm/utils/SkeletonUtils.js')
  const subject=clone(window.__hummer.cat.root),scene=new T.Scene()
  subject.position.set(0,0,0)
  subject.rotation.set(0,0,0)
  scene.add(subject)
  subject.updateMatrixWorld(true)
  const geometry=[]
  subject.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    mesh.skeleton.update()
    geometry.push({name:mesh.name,bones:mesh.skeleton.bones.length,vertices:mesh.geometry.attributes.position.count})
  })
  if(!geometry.length)throw Error('No skinned Hummer meshes in diagnostic pass')
  const bounds=new T.Box3().setFromObject(subject,true)
  const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3())
  const half=Math.max(size.y*.66,size.z*.45,size.x*.66)
  const lens=new T.OrthographicCamera(-half*1.5,half*1.5,half,-half,.01,30)
  lens.position.copy(center).add(new T.Vector3(6,1.9,3.6))
  lens.lookAt(center)
  const key=new T.DirectionalLight(0xffeedb,2.05),rim=new T.DirectionalLight(0xe1efff,2.4)
  key.position.set(3,5,6)
  rim.position.set(-4,3,-5)
  scene.add(key,rim,new T.HemisphereLight(0xfff6ee,0x8d9caf,1.15))
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(1440,960,false)
  renderer.setClearColor(0x222932)
  const clay=new T.MeshStandardMaterial({color:0xd1bda2,roughness:.83,side:T.DoubleSide})
  const solid=new T.MeshBasicMaterial({color:0x152432,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1})
  const wire=new T.MeshBasicMaterial({color:0xa4daff,wireframe:true,transparent:true,opacity:.46})
  const read=()=>renderer.domElement.toDataURL('image/png').split(',')[1]
  try{
    scene.overrideMaterial=clay
    renderer.render(scene,lens)
    const shaded=read()
    scene.overrideMaterial=solid
    renderer.render(scene,lens)
    renderer.autoClear=false
    scene.overrideMaterial=wire
    renderer.render(scene,lens)
    return {clay:shaded,wire:read(),geometry}
  }finally{
    clay.dispose();solid.dispose();wire.dispose()
    renderer.dispose()
  }
}

// Compare decoded RGBA values. Highlight every differing pixel at full
// intensity in a separate mask independent of the PNG compression.
async function compareShot({name,tick},first,second){
  const read=pass=>sharp(join(out,pass,name+'.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true})
  const [a,b]=await Promise.all([read('run-1'),read('run-2')])
  const {width,height}=a.info
  if(width!==b.info.width||height!==b.info.height)throw Error(name+' image sizes differ')
  const result={name,tick,seconds:tick/hz,width,height,changed:0,maxChannelDelta:0,
    hashes:[digest(a.data),digest(b.data)],poseMatch:first.pose===second.pose,sceneMatch:first.scene===second.scene,
    repaintMatch:first.repaint.digest===second.repaint.digest,
    sameTickRepaint:[first.repaint.count,second.repaint.count],
    renderMatch:['width','height','device','calls','triangles','low'].every(k=>first[k]===second[k])}
  const maskPath=join(out,name+'-diff.png')
  if(a.data.equals(b.data)){
    // An old mask must not imply that a matching pair failed this run.
    await rm(maskPath,{force:true})
  }else{
    const mask=Buffer.alloc(width*height)
    for(let i=0;i<a.data.length;i+=4){
      let delta=0
      for(let c=0;c<4;c++)delta=Math.max(delta,Math.abs(a.data[i+c]-b.data[i+c]))
      if(delta){
        result.changed++
        result.maxChannelDelta=Math.max(result.maxChannelDelta,delta)
        mask[i/4]=255
      }
    }
    await sharp(mask,{raw:{width,height,channels:1}}).png().toFile(maskPath)
  }
  return result
}
function compareTicks(a,b){
  const count=Math.max(a.length,b.length),examples=[]
  let different=0
  for(let i=0;i<count;i++){
    if(JSON.stringify(a[i])===JSON.stringify(b[i]))continue
    different++
    if(examples.length>=5)continue
    const keys=Object.keys(a[i]||b[i]).filter(k=>JSON.stringify(a[i]?.[k])!==JSON.stringify(b[i]?.[k]))
    examples.push({tick:i+1,keys,first:a[i],second:b[i]})
  }
  return {count,different,examples}
}
function checks(rows){
  const at=name=>rows[shots.find(s=>s.name===name).tick-1]
  const events=rows.flatMap(row=>row.motor.events)
  const tests={
    arrival:at('arrival').motor.speed===0,
    turn:Math.abs(at('turn').motor.turn)>.08,
    meow:at('meow').action==='meow',
    seated:at('seated').action==='sit',
    footnote:at('footnote').game.requested==='jump',
    hanging:at('hanging').motor.holding&&at('hanging').motor.phase==='hang',
    landing:at('landing').motor.position[1]===h&&at('landing').game.requested==='nap',
    nap:at('nap').action==='nap',
    events:['takeoff','catch','climb','land'].every(e=>events.includes(e))
  }
  return Object.entries(tests).filter(([,passed])=>!passed).map(([key])=>key)
}
async function overview(){
  const width=460,height=259,columns=2,images=[]
  for(const [i,{name}] of shots.entries()){
    const input=await sharp(join(out,'run-1',name+'.png')).resize(width,height).toBuffer()
    images.push({input,left:i%columns*width,top:Math.floor(i/columns)*height})
  }
  await sharp({create:{width:width*columns,height:height*Math.ceil(shots.length/columns),channels:3,background:'#202630'}})
    .composite(images).jpeg({quality:91}).toFile(join(out,'overview.jpg'))
}
// Fully restart Chrome between passes. Two incognito contexts in a single
// process can still share renderer caches and shader compilation state.
async function fresh(pass){
  const args=reference?['--use-angle=swiftshader']:process.platform==='darwin'?['--use-angle=metal']:[]
  if(software)args.push('--disable-accelerated-2d-canvas')
  const browser=await chromium.launch({channel:process.platform==='darwin'?'chrome':undefined,args})
  try{
    return {chrome:browser.version(),...await play(browser,pass)}
  }finally{await browser.close()}
}
async function main(){
  await mkdir(out,{recursive:true})
  const setup={url,hz,seed,viewport,deviceScaleFactor,timeline,source:await sourceDigest(),
    canvas2d:software?'software requested':'browser default'}
  await json('inputs.json',setup)
  const a=await fresh('run-1'),b=await fresh('run-2')
  const ticks=compareTicks(a.rows,b.rows)
  const images=[]
  for(const shot of shots)images.push(await compareShot(shot,a.renders[shot.name],b.renders[shot.name]))
  const failures=[a,b].map(({rows,errors})=>[...checks(rows),...errors])
  if(reference&&!/swiftshader/i.test(a.renders.arrival.device))failures[0].push('Reference renderer unavailable')
  if(a.chrome!==b.chrome)failures[1].push('Browser version changed between passes')
  if(setup.source!==await sourceDigest())failures[1].push('Source or model changed during replay')
  if(values.diagnostics){
    try{
      const diag=await fresh('diagnostics')
      failures.push(diag.errors)
    }catch(error){failures.push([error.message])}
  }
  const changed=images.reduce((n,image)=>n+image.changed,0)
  const repaints=images.reduce((n,image)=>n+image.sameTickRepaint[0]+image.sameTickRepaint[1],0)
  // Compare like with like, including each second paint. A difference
  // *within* one tick is also reported, even when exactly reproducible.
  const ok=!ticks.different&&!changed&&!failures.flat().length&&
    images.every(image=>image.renderMatch&&image.poseMatch&&image.sceneMatch&&image.repaintMatch)
  const report={ok,repaints,chrome:a.chrome,renderer:a.renders.arrival.device,...setup,ticks,images,failures,diagnostics:!!values.diagnostics}
  await json('report.json',report)
  await overview()
  const text=['# Hummer replay', '',
    '**'+(ok?'Replays matched':'Replay differences detected')+'**. Two fresh Chrome processes produced '+ticks.different+
    ' differing ticks out of '+ticks.count+' and '+changed+' differing pixels across '+images.length+' frames.',
    '', 'Run `node tests/replay.mjs --seed='+seed+(reference?' --reference':software?' --cpu-canvas':'')+(values.diagnostics?' --diagnostics':'')+
    '` with the development server at '+url+'. Chrome '+report.chrome+' used a 1280 × 720 viewport at 1.25× and a fixed 60 Hz simulation.',
    '', '2D canvas '+setup.canvas2d+'. WebGL renderer '+report.renderer+'.',
    '', 'The opening, turn, meow and sit start at the real spawn. Tick 424 places Hummer on the library approach. Movement, jump, release and nap use the game controls. The PNGs show the game canvas without HTML overlays.',
    '', 'The test compares the first and second paints separately between runs. Repainting without advancing time changed '+repaints+' pixels in total within the two runs.'+
      (repaints?' The render logs contain sample coordinates and before/after RGBA values.':''),
    '', '| Frame | Tick | Time | Changed pixels | Max channel difference | Second paints match | Repaint changes A / B | Counters match | Pose matches | Scene matrices match |',
    '|---|---:|---:|---:|---:|---|---|---|---|---|',
    ...images.map(r=>'| ['+r.name+'](run-1/'+r.name+'.png) | '+r.tick+' | '+r.seconds.toFixed(3)+' s | '+r.changed+' | '+r.maxChannelDelta+' | '+r.repaintMatch+' | '+r.sameTickRepaint.join(' / ')+' | '+r.renderMatch+' | '+r.poseMatch+' | '+r.sceneMatch+' |'),
    '', 'Each `ticks.jsonl` contains full-precision player and camera transforms, field of view, motor events, prompt and score. The comparison uses exact tick values and decoded RGBA channels. `report.json` lists hashes and the first divergent ticks.',
    '', 'This checks two passes on this browser and GPU. Other renderers can produce different pixels.',
    ...(values.diagnostics?['','The isolated third pass renders only Hummer with the live skeleton and poses.',
      '', '[Seated clay](diagnostics/seated-clay.png) · [Seated wireframe](diagnostics/seated-wire.png) · [Hanging clay](diagnostics/hanging-clay.png) · [Hanging wireframe](diagnostics/hanging-wire.png)']:[]),
    ...failures.flatMap((list,i)=>list.map(s=>'\nFailure in pass '+(i+1)+' — '+s))]
  await writeFile(join(out,'report.md'),text.join('\n')+'\n')
  console.log(text.slice(0,22).join('\n'))
  if(!ok){
    console.error(JSON.stringify({failures,examples:ticks.examples.slice(0,1)},null,2))
    process.exitCode=1
  }
}
main().catch(async error=>{
  console.error(error)
  process.exitCode=1
  await json('report.json',{ok:false,error:error.message})
})
