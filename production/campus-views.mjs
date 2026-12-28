// node production/campus-views.mjs <edition> [checkout] [shot filter]
// The same world, lighting path and camera marks for each art review. No
// connection to the production host, no account data and no player saves.
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {PLAN, METRES} from '../src/scale.js'
import {blocks,surfaces} from '../src/layout.js'

const [edition='work',repo='.',pattern='']=process.argv.slice(2)
assert(/^[\w-]+$/.test(edition))
const out='checks/campus-views/'+edition
mkdirSync(out,{recursive:true})
const width=+process.env.REVIEW_WIDTH||768,height=Math.round(width*9/16)
assert(width>=256&&width<=2560)
const shots=[]
function shot(id,eye,aim,fov=59,dusk=0){
  assert(id.match(/^[\w-]+$/)&&!shots.some(s=>s.id===id))
  assert([...eye,...aim,fov,dusk].every(Number.isFinite))
  shots.push({id,eye,aim,fov,dusk})
}
const returns=new Map()
for(const [kind,x,z,w,d,h,turn,label,parent] of blocks){
  const count=1+(returns.get(parent)||0)
  if(parent)returns.set(parent,count)
  const tag=(label||parent+'-return-'+count).replaceAll(' ','-')
  const name=tag.toLowerCase()
  const a=turn*Math.PI/2
  const local=(u,v,y)=>[x+Math.cos(a)*u+Math.sin(a)*v,y,z+Math.cos(a)*v-Math.sin(a)*u]
  const close=kind==='wing'?4.1:7.2
  const front=d/2
  const eye=.96
  shot(name+'-door',local(1.1,front+close,eye),local(0,front-.75,2.52))
  const dist=Math.min(w*.49,32)
  shot(name+'-approach',local(.21*w,front+dist,1.48),local(0,front,Math.min(h*.36,dist*.42)),62)
  const east=kind==='residence'||label==='AC 01'?-1:1
  shot(name+'-side',local(east*(w*.5+6.32),d*.24,eye),local(east*w*.5,0,2.78),61)
  shot(name+'-back',local(w*.11,-front-6.5,eye),local(0,-front,2.13),58,.55)
}
for(const i of [1,2]){
  const cx=73.2*PLAN,cz=(i===1?102:-112)*PLAN
  shot('gate-'+i,[cx-13,1.15,cz+2],[cx,1.96,cz])
  shot('gate-'+i+'-booth',[cx-5.55,.97,cz-2],[cx-1.4,1.85,cz-6.3],59,.68)
}
const food=(u,y,v)=>[surfaces.food.x+u,y,surfaces.food.z+v]
shot('foodcourt',food(34,3.4,47),food(-6,4.8,12),57)
shot('dhaba',food(-.7,1.28,20),food(-12,2.82,18),56)
shot('dosai',food(-5,1.02,-13),food(-12.7,2.65,-19.25),54,.42)
shot('cash-machine',[(51+9)*PLAN+5,.98,11*PLAN+1],[(51+9)*PLAN,1.78,11*PLAN],58,.65)
shot('amphitheatre',[-10*PLAN,1.1,24],[-10*PLAN,-.73,0],59,.84)
shot('pathway',[-9.24*PLAN,1.04,47.14*PLAN+8.15],[-9.24*PLAN,1.11,47.14*PLAN-7])
shot('sunken-field',[-32*PLAN,1.25,1*PLAN],[-46*PLAN,-.66,1*PLAN],58,.22)
shot('south',[-20*PLAN,40,40*PLAN],[6*PLAN,1,78*PLAN],59)
shot('north',[24*PLAN,45,-18*PLAN],[-10*PLAN,4,-88*PLAN],55,.74)
const use=shots.filter(s=>new RegExp(pattern).test(s.id))
assert(use.length)
const args=['--disable-background-networking','--disable-extensions']
if(!process.env.CAMPUS_GPU)args.push('--use-angle=swiftshader','--enable-unsafe-swiftshader')
const channel=process.env.CHROME_CHANNEL??'chrome'
const browser=await chromium.launch({channel:channel||undefined,args})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width,height}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/*',route=>{
    const u=new URL(route.request().url()),p=u.pathname
    if(u.hostname!=='campus.test')return route.abort()
    if(p==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><link rel="icon" href="data:,"><script type="importmap">'+
      '{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>'})
    if(!/^\/(?:src(?:\/rooms)?|node_modules\/three\/build)\/[\w.-]+\.js$/.test(p))return route.abort()
    return route.fulfill({path:resolve(p.startsWith('/src/')?repo:'.','.'+p),contentType:'text/javascript'})
  })
  await page.goto('http://campus.test/')
  const stats=await page.evaluate(async({width,height,low})=>{
    const T=await import('three')
    const {createWorld}=await import('/src/world.js')
    const {lens}=await import('/src/lens.js')
    const world=createWorld(low),{scene,lights}=world
    const renderer=new T.WebGLRenderer({powerPreference:'low-power',preserveDrawingBuffer:true})
    renderer.setSize(width,height)
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFShadowMap
    const optics=lens(renderer,low),camera=new T.PerspectiveCamera(59,width/height,.043,680)
    const solids=world.terrain.solids.length
    let triangles=0,meshes=0
    scene.traverse(o=>{
      if(!o.isMesh||o.isInstancedMesh)return
      const g=o.geometry
      triangles+=(g.index?.count??g.attributes.position.count)/3
      meshes++
    })
    window.capture=({eye,aim,fov,dusk})=>{
      camera.position.fromArray(eye)
      camera.lookAt(...aim)
      camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld()
      const p=camera.position.clone().addScaledVector(camera.getWorldDirection(new T.Vector3()),2.3)
      p.y=0
      world.update(3,1/60,camera,p,'',0,dusk,{speed:0})
      optics.draw(scene,camera,lights.sun,{focus:3,aperture:1.61,dusk})
      return renderer.domElement.toDataURL('image/jpeg',.96).split(',')[1]
    }
    return {meshes,triangles,solids,low}
  },{width,height,low:!process.env.CAMPUS_HIGH})
  console.log(edition,use.length,stats)
  for(const [i,s] of use.entries()){
    const file=join(out,s.id+'.jpg')
    if(process.env.RESUME&&existsSync(file))continue
    const jpg=Buffer.from(await page.evaluate(s=>window.capture(s),s),'base64')
    assert((await sharp(jpg).stats()).channels.some(b=>b.stdev>3),s.id+' has no contrast')
    writeFileSync(file,jpg)
    assert.deepEqual(errors,[])
    if((i+1)%10===0)console.log(i+1,s.id)
  }
  writeFileSync(join(out,'shots.json'),JSON.stringify({width,height,...stats,metres:METRES,shots:use},null,2))
}finally{await browser.close()}

// Small matched sheets for navigation. The individual captures remain at
// full size for inspecting depth seams, openings and low-angle glare.
const before=process.env.WITH_BEFORE
if(before)assert(/^[\w-]+$/.test(before))
const editions=before?[before,edition]:[edition],columns=4,perPage=before?12:24
const cell=360,rowHeight=Math.round(cell*height/width),caption=25
for(let i=0;i<use.length;i+=perPage){
  const layers=[],list=use.slice(i,i+perPage)
  for(const [j,s] of list.entries()){
    const left=(j%columns)*cell,top=Math.floor(j/columns)*(rowHeight*editions.length+caption)
    layers.push({input:Buffer.from('<svg width="360" height="25"><text fill="#f1e4d1" font-family="sans-serif" font-size="14" x="8" y="18">'+s.id+'</text></svg>'),left,top})
    for(const [k,t] of editions.entries()){
      const buffer=readFileSync(join('checks/campus-views',t,s.id+'.jpg'))
      layers.push({input:await sharp(buffer).resize(cell,rowHeight).toBuffer(),left,top:top+caption+k*rowHeight})
    }
  }
  await sharp({create:{width:columns*cell,height:Math.ceil(list.length/columns)*(rowHeight*editions.length+caption),
    channels:3,background:'#142827'}}).composite(layers).jpeg({quality:91}).toFile(join(out,'sheet-'+(1+i/perPage)+'.jpg'))
}
