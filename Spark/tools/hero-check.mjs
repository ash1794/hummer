// Round-trip the generated GLB via a generic unmodified glTF loader. Local
// only, no external requests, game boot, telemetry or Unity credentials.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {chromium} from 'playwright'
import sharp from 'sharp'
const fitted=process.argv.includes('--fitted')
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:['--disable-background-networking','--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:720,height:620}})
const origin='http://127.0.0.1'
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
try{
  await page.route('**/*',route=>{
    const u=new URL(route.request().url()),p=decodeURIComponent(u.pathname)
    if(u.origin!==origin)return route.abort()
    if(p==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><style>body{margin:0}</style>
      <script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>`})
    if(p==='/Hummer.glb')return route.fulfill({path:resolve(fitted?'checks/spark/drop/Hummer.glb':'checks/spark/assets/Hummer.glb')})
    if(!/^\/(build|examples\/jsm)\/[\w./-]+\.js$/.test(p)||p.includes('..'))return route.abort()
    return route.fulfill({path:resolve('node_modules/three'+p),contentType:'text/javascript'})
  })
  await page.goto(origin)
  const info=await page.evaluate(async(fitted)=>{
    const T=await import('three')
    const {GLTFLoader}=await import('/examples/jsm/loaders/GLTFLoader.js')
    const {scene:hero,animations}=await new GLTFLoader().loadAsync('/Hummer.glb')
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(24,720/620,.008,30)
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
    renderer.setSize(720,620)
    document.body.append(renderer.domElement)
    scene.background=new T.Color(0xd8e2e4)
    const key=new T.DirectionalLight(0xffe7ce,2.2)
    key.position.set(-3,4,5)
    const rim=new T.DirectionalLight(0xfffff1,1.4)
    rim.position.set(3,2,-2)
    scene.add(new T.HemisphereLight(0xe2efff,0xc6b6a9,1.65),key,rim,hero)
    const mixer=new T.AnimationMixer(hero)
    const clips=Object.fromEntries(animations.map(c=>[c.name,c]))
    const meshes=[]
    hero.traverse(m=>{if(m.isSkinnedMesh){meshes.push(m);m.frustumCulled=false}})
    const scarf=hero.getObjectByName('Hummer_Bandana')
    if(scarf?.material?.name!=='Sky')throw new Error('Missing Sky cloth')
    function pose(name,time){
      mixer.stopAllAction()
      mixer.clipAction(clips[name]).reset().play()
      mixer.update(time)
      hero.updateMatrixWorld(true)
      for(const m of meshes)m.skeleton.update()
    }
    window.draw=(name,time,angle)=>{
      pose(name,time)
      scarf.visible=['loaf','walk','rise','sit'].includes(name)
      if(angle==='face'){
        const head=hero.getObjectByName('Head').getWorldPosition(new T.Vector3())
        camera.position.copy(head).add(new T.Vector3(.34,.041,.686))
        camera.lookAt(head)
      }else{
        camera.position.set(...(angle==='front'?[.4,.42,2.13]:angle==='side'?[3.01,.55,.27]:[-1.79,.78,1.6]))
        camera.lookAt(0,.28,-.115)
      }
      renderer.render(scene,camera)
    }
    function bounds(){
      const box=new T.Box3(),p=new T.Vector3()
      for(const m of meshes)for(let i=0;i<m.geometry.attributes.position.count;i+=16){
        m.getVertexPosition(i,p)
        box.expandByPoint(p)
      }
      return [...box.min.toArray(),...box.max.toArray()]
    }
    pose('idle',.1)
    const rest=bounds(),extents=[]
    const tail=Array.from({length:29},(_,i)=>hero.getObjectByName('Tail_'+i))
    const joints=tail.map(()=>new T.Vector3())
    let shortest=Infinity,longest=0,travel=0
    for(const name of ['idle','walk','trot','run','walkL','walkR']){
      const c=clips[name],action=mixer.clipAction(c)
      mixer.stopAllAction();action.reset().play()
      let prior
      for(let frame=0;frame<=60;frame++){
        mixer.update(frame?c.duration/60:0)
        hero.updateMatrixWorld(true)
        for(let i=0;i<tail.length;i++){
          tail[i].getWorldPosition(joints[i])
          if(i){
            const length=joints[i].distanceTo(joints[i-1])
            shortest=Math.min(shortest,length);longest=Math.max(longest,length)
          }
        }
        if(!prior)prior=joints[28].clone()
        travel=Math.max(travel,prior.distanceTo(joints[28]))
      }
    }
    const lens=meshes.find(m=>m.material?.name===(fitted?'Olive':'Iris'))
    if(lens?.material.map?.image?.width!==(fitted?384:256))throw new Error('Missing iris map')
    // A reflected triangle over one eye would flip its lighting in a
    // standard double-sided renderer. Catch it before portrait review.
    const g=lens.geometry,p=g.attributes.position,n=g.attributes.normal
    const v=(a,i)=>new T.Vector3().fromBufferAttribute(a,g.index.getX(i))
    for(let i=0;i<g.index.count;i+=3){
      const origin=v(p,i),d=v(p,i+1).sub(origin).cross(v(p,i+2).sub(origin))
      if(d.dot(v(n,i).add(v(n,i+1)).add(v(n,i+2)))<0)throw new Error('Reversed eye')
    }
    for(const c of animations){
      if(!c.validate())throw new Error('Invalid animation '+c.name)
      pose(c.name,c.duration*.37)
      extents.push(bounds())
    }
    return {rest,extents,shortest,longest,travel,clips:animations.length,bones:meshes[0].skeleton.bones.length}
  },fitted)
  const {rest,bones,clips,shortest,longest,travel}=info
  console.log({rest,bones,clips,shortest,longest,travel})
  // The 1.495-unit tail is scaled by .37 into 28 segments. Individual
  // tracks have separate key reduction so check actual interpolation.
  if(fitted)assert(shortest>.008&&longest<.024&&travel>.035)
  else assert(shortest>.0192&&longest<.0203&&travel>.035)
  assert(Math.abs(rest[1])<.01&&rest[4]>(fitted?.51:.59)&&rest[4]<(fitted?.57:.83))
  assert.equal(info.clips,fitted?33:49);assert.equal(info.bones,fitted?90:116)
  assert(info.extents.every(row=>row.every(v=>v!=null&&Math.abs(v)<1.5)))
  const takes=[['idle',.1,'face'],['idle',.1,'side'],['walk',.22,'front'],['run',.27,'side'],
    ['groom',1.66,'angle'],['rise',.14,'angle'],['sit',5.1,'front'],['loaf',4.5,'angle']]
  const shots=[]
  for(const [i,take] of takes.entries()){
    await page.evaluate(t=>window.draw(...t),take)
    const input=await page.screenshot()
    shots.push({input,left:(i%2)*720,top:Math.floor(i/2)*620})
  }
  await sharp({create:{width:1440,height:2480,channels:3,background:'#d8e2e4'}}).composite(shots).png().toFile(fitted?'checks/spark/bake/portrait.png':'checks/spark/hero-check.png')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
