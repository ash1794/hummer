// Run against a local Vite dev URL. Pass an optional proof directory and --all for All moves.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {cats} from '../src/layout.js'
import {PLAN,fromMetres} from '../src/scale.js'

const url=process.argv[2]||'http://127.0.0.1:5741/',output=process.argv[3]==='--all'?null:process.argv[3]
assert(['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname))
if(output)mkdirSync(output,{recursive:true})
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
const errors=[]
const z=59.5*PLAN,x=cats[1].x+Math.sqrt(fromMetres(61)**2-(z-cats[1].z)**2)

async function check(touch,scale,sizes){
  const page=await browser.newPage({isMobile:touch,hasTouch:touch,deviceScaleFactor:scale})
  page.on('pageerror',e=>errors.push(e.message))
  await page.routeWebSocket('**/*',()=>{})
  await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.continue():r.abort())
  await page.addInitScript(()=>{
    Object.defineProperty(window,'__hummer',{configurable:true,set(h){
      h.manual()
      Object.defineProperty(window,'__hummer',{value:h})
    }})
  })
  try{
    await page.goto(url)
    await page.click('#play')
    await page.waitForFunction(()=>window.__hummer?.mode==='game')
    await page.evaluate(()=>document.fonts.ready)
    if(process.argv.includes('--all')){
      await page.click('#acts')
      await page.waitForSelector('#actions.named')
    }
    await page.evaluate(([x,z])=>{
      const h=__hummer,sk=h.cat.body.skeleton,point=h.cat.root.position.clone()
      const head=sk.getBoneByName('Head'),ears=sk.bones.filter(b=>b.name==='Ear')
      const pin=document.querySelector('#tracker')
      h.game.track({type:'cat',index:1})
      window.arrange=(yaw=2.73,side=1,zoom=1)=>{
        h.teleport(x,z,yaw+side*Math.PI/2)
        h.rig.reset(h.cat.root.position,yaw)
        if(zoom!==1)h.game.zoom(zoom)
        h.simulate(1.45,1/30)
      }
      window.inspectMarker=()=>{
        const r=pin.getBoundingClientRect()
        const problems=[]
        if(!pin.checkVisibility({visibilityProperty:true})||r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1)
          problems.push('tracker unavailable')
        if(!pin.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))problems.push('tap intercepted')
        for(const el of document.querySelectorAll('.tools button,#hud button,#scoreHud,#pad,#notice')){
          if(el===pin||!el.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue
          const b=el.getBoundingClientRect()
          if(Math.min(r.right,b.right)-Math.max(r.left,b.left)>1&&Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>1)
            problems.push('tracker over '+el.id)
        }
        // Independently project the anatomical landmarks, including the
        // actual tips of the two swivelling ears and the nose.
        function gap(bone,x=0,y=0,z=0){
          bone.localToWorld(point.set(x,y,z)).project(h.camera)
          const u=(1+point.x)*innerWidth/2,v=(1-point.y)*innerHeight/2
          return Math.hypot(Math.max(0,r.left-u,u-r.right),Math.max(0,r.top-v,v-r.bottom))
        }
        const clearance=Math.min(gap(head),gap(head,0,-.121,.366),gap(head,0,.271,-.019),
          ...ears.map((b,i)=>gap(b,i?.124:-.124,.3,-.01)))
        if(clearance<6)problems.push('head clearance '+clearance.toFixed(1))
        return {problems,clearance}
      }
    },[x,z])
    for(const [width,height] of sizes){
      const name=width+'x'+height+(scale===1?'':'@'+scale)
      await page.setViewportSize({width,height})
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
      await page.evaluate(()=>arrange())
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
      await page.evaluate(()=>{__hummer.simulate(.1);__hummer.render()})
      assert.match(await page.locator('#tracker').getAttribute('aria-label'),/Toofan · 61 m/)
      if(output)await page.screenshot({path:output+'/'+name+'.png'})
      const result=await page.evaluate(()=>{
        const h=__hummer,views=[inspectMarker()]
        for(const yaw of [.29,1.42,2.73,3.14,3.69,4.6,5.75]){
          for(const side of [-1,1])for(const zoom of [.68,1,1.45]){
            arrange(yaw,side,zoom)
            views.push(inspectMarker())
          }
        }
        arrange()
        for(let i=0;i<180;i++){
          if(i===40||i===123)h.game.jump()
          h.game.drag(-6,2*Math.sin(i/21))
          h.simulate(1/30)
          views.push(inspectMarker())
        }
        return {count:views.length,min:Math.min(...views.map(v=>v.clearance)),
          errors:views.flatMap((v,i)=>v.problems.map(p=>i+' '+p))}
      })
      if(result.errors.length)errors.push({name,count:result.errors.length,details:result.errors.slice(0,6)})
      console.log(name,result.count,'views, minimum face clearance',result.min.toFixed(1),'px')
    }
  }finally{await page.close()}
}
try{
  await check(true,1,[[320,568],[390,844],[568,320],[480,320],[864,1920]])
  await check(true,2,[[432,960]])
  await check(false,1,[[1366,768]])
  assert.deepEqual(errors,[])
}finally{await browser.close()}
