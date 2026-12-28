// node tests/touch-pace.mjs [loopback Vite dev URL]
// The optional browser pass sends real touch events through the visible HUD.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {Group} from 'three'
import {chromium} from 'playwright'
import {stickPace} from '../src/controls.js'
import {readingLedge} from '../src/layout.js'
import {createGround,motor,TROT,SPRINT} from '../src/physics.js'
import {CAT_SCALE,METRES} from '../src/scale.js'

const {abs,hypot,min,max}=Math,ground=createGround(true)
function travel(hz,amount,boost,seconds,side=0){
  const root=new Group(),dt=1/hz
  root.scale.setScalar(CAT_SCALE)
  const sim=motor(root,ground)
  sim.reset(16,-35,0)
  const previous=root.position.clone()
  let distance=0,last=0
  for(let i=0;i<Math.round(seconds*hz);i++){
    sim.frame(dt,amount*side,side?0:amount,boost)
    last=previous.distanceTo(root.position)
    distance+=last
    previous.copy(root.position)
  }
  return {distance:distance*METRES,speed:last*hz,yaw:root.rotation.y}
}

for(const width of [92,96,115,130,168]){
  let speed=0
  for(let i=0;i<=800;i++){
    const {stride,run}=stickPace(i/10,width)
    const next=stride*(TROT+(SPRINT-TROT)*run)
    assert(stride>=0&&stride<=1&&run>=0&&run<=1)
    assert(next>=speed&&next-speed<.06,'Discontinuous speed at '+i/10+' px')
    speed=next
  }
  assert.equal(speed,SPRINT)
  assert.deepEqual(stickPace(4,width),{stride:0,run:0})
  const gentle=stickPace(12,width)
  const oldForce=min(1,max(0,(12/(width*.36)-.09)/.69))
  assert(gentle.stride>.055&&gentle.stride<oldForce)
  const edge=min(42,max(27,width*.30))+5
  for(const hz of [24,30,60,120]){
    const slow=travel(hz,gentle.stride,gentle.run,.2)
    const old=travel(hz,oldForce,false,.2)
    assert(slow.distance>0&&slow.distance<old.distance*.5,'Lost gentle start')
    assert(travel(hz,1,0,.2).distance<travel(hz,1,false,.2).distance,'Stick no longer eases in')
    assert(abs(travel(hz,1,1,1).speed-SPRINT)<.001)
    assert(abs(travel(hz,1,0,1).speed-TROT)<.001)
    // An almost invisible increase in pressure must not switch from
    // walking steering to full sprint steering in a single frame.
    const turns=[edge-.01,edge+.01].map(d=>{
      const {stride,run}=stickPace(d,width)
      return travel(hz,stride,run,.2,1)
    })
    assert(abs(turns[1].yaw-turns[0].yaw)<.002,'Heading jump at boost onset')
    assert(abs(turns[1].distance-turns[0].distance)<.001,'Position jump at boost onset')
  }
}
console.log('Continuous walk, sprint and cornering verified at five pad sizes and four frame rates')

if(process.argv[2]){
  const url=new URL(process.argv[2])
  assert(['localhost','127.0.0.1','[::1]'].includes(url.hostname))
  const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
    args:process.platform==='darwin'?['--use-angle=metal']:[]})
  const errors=[]
  try{
    const page=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    await page.routeWebSocket(/.*/,()=>{})
    await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort())
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>localStorage.setItem('hummer.controls.v1',JSON.stringify({touch:true,motion:false})))
    await page.goto(url.href)
    await page.tap('#play')
    await page.waitForSelector('#pad')
    await page.waitForFunction(()=>window.__hummer?.mode==='game'&&!window.__hummer.paused)
    await page.evaluate(async()=>{
      await document.fonts.ready
      const h=window.__hummer
      h.manual()
      window.start=h.cat.root.position.toArray()
      // Observe the controls without replacing any motor or camera logic.
      document.querySelector('#pad').addEventListener('pointermove',e=>{window.padX=e.clientX})
      const input=h.game.input
      h.game.input=(x,z,run)=>{window.stick=[x,z,run];return input(x,z,run)}
    })
    const cdp=await page.context().newCDPSession(page)
    const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    const reset=()=>page.evaluate(()=>{
      const h=window.__hummer
      h.teleport(window.start[0],window.start[2],0)
      h.simulate(.2)
    })
    const stop=async()=>{
      await send('touchEnd')
      assert.deepEqual(await page.evaluate(()=>window.stick),[0,0,false])
    }
    for(const [width,height] of [[320,568],[390,844],[420,912],[568,320],[844,390]]){
      await page.setViewportSize({width,height})
      await reset()
      const {pad,leap,diameter,look}=await page.evaluate(()=>{
        const centre=(selector,id)=>{
          const r=document.querySelector(selector).getBoundingClientRect()
          const x=r.x+r.width/2,y=r.y+r.height/2
          if(!document.elementFromPoint(x,y)?.closest(selector))throw Error('Covered '+selector)
          return {x,y,id}
        }
        const look={x:innerWidth*.61,y:innerHeight*.5,id:3}
        if(document.elementFromPoint(look.x,look.y)?.id!=='world')throw Error('No orbit surface')
        return {pad:centre('#pad',1),leap:centre('#leap',2),look,diameter:document.querySelector('#pad').getBoundingClientRect().width}
      })
      const drag=async(thumb,x)=>{
        await send('touchMove',{...thumb,x})
        // A completed CDP command can precede the coalesced pointer event.
        await page.waitForFunction(x=>Math.abs(window.padX-x)<.001,x,{timeout:2000})
      }
      const edge=min(42,max(27,diameter*.30))+5
      const angles=[]
      for(const d of [edge-.05,edge+.05]){
        await reset()
        await send('touchStart',pad)
        await drag(pad,pad.x+d)
        angles.push(await page.evaluate(()=>{
          const h=window.__hummer
          h.simulate(.2,1/120)
          return h.cat.root.rotation.y
        }))
        await stop()
      }
      assert(abs(angles[1]-angles[0])<.002,width+'px boost threshold '+angles)
      const paths=[]
      for(const side of [-1,1]){
        await reset()
        // Include a slightly off-centre landing and require the whole
        // outward sprint to fit inside each edge, even on narrow phones.
        const thumb={...pad,x:pad.x+side*15}
        await send('touchStart',thumb)
        assert.deepEqual(await page.evaluate(()=>window.stick),[0,0,0])
        for(const d of [4,12,20,30,40,50,64]){
          const x=thumb.x+side*d
          assert(x>0&&x<width)
          await drag(thumb,x)
          const [right,forward,boost]=await page.evaluate(()=>window.stick)
          const {stride,run}=stickPace(d,diameter)
          assert(abs(right-side*stride)<.001&&abs(forward)<.001&&abs(boost-run)<.001,width+'px thumb '+d+' '+JSON.stringify({right,forward,boost,stride,run,side}))
        }
        const path=await page.evaluate(()=>{
          const h=window.__hummer
          h.simulate(.2,1/120)
          const {position:p,rotation:r}=h.cat.root
          return [p.x-window.start[0],p.z-window.start[2],r.y]
        })
        paths.push(path)
        await stop()
      }
      const [a,b]=paths
      assert(hypot(a[0],a[1])>.1&&abs(a[0]+b[0])<.002&&abs(a[1]-b[1])<.002&&abs(a[2]+b[2])<.002,
        width+'px left and right differ '+JSON.stringify(paths))
      await reset()
      const count=await page.evaluate(()=>window.__hummer.rig.lookCount)
      await send('touchStart',pad,leap,look)
      await send('touchMove',{...pad,y:pad.y-64},leap,{...look,x:look.x+30})
      await page.waitForFunction(n=>window.stick?.[2]===1&&window.__hummer.rig.lookCount>n,count,{timeout:2000})
      const state=await page.evaluate(()=>{
        const h=window.__hummer
        // The thumb is still down. A charged jump gathers for a third
        // of a second while the other two fingers steer and orbit.
        h.simulate(.17,1/120)
        const charging=h.move.state.jump?.phase
        h.simulate(.2,1/120)
        return {input:window.stick,charging,phase:h.move.state.jump?.phase,look:h.rig.lookCount,y:h.cat.root.position.y}
      })
      assert.equal(state.charging,'gather','Jump lost the held touch')
      assert.deepEqual(state.input,[0,1,1])
      assert(state.phase==='rise'&&state.y>0&&state.look>count,'Move, jump and orbit must coexist')
      await stop()
      console.log(width+'×'+height,diameter+'px pad, mirrored runs and multi-touch passed')
    }
    // A missing pointer-up must not block the next finger. Force both
    // capture errors and a modal interruption without browser cleanup.
    const recovery=await page.evaluate(({x,z,d})=>{
      const h=window.__hummer,presses=[],stick=[],look=[]
      h.teleport(x,z+d/2+.73,Math.PI)
      h.simulate(.2)
      if(h.quest.near?.action!=='jump')throw Error('Missing ledge jump')
      h.game.jump=held=>presses.push(held)
      h.game.drag=dx=>look.push(dx)
      h.game.input=dx=>{if(dx)stick.push(dx)}
      for(const id of ['leap','near','pad','world']){
        const node=document.getElementById(id)
        const {x,y,width}=node.getBoundingClientRect()
        const send=(type,pointerId,dx=0)=>node.dispatchEvent(new PointerEvent(type,
          {pointerId,clientX:x+width/2+dx,clientY:y+width/2,button:0,cancelable:true}))
        for(const name of ['InvalidStateError','NotFoundError']){
          node.setPointerCapture=()=>{throw new DOMException('Lost contact',name)}
          send('pointerdown',11)
        }
        node.setPointerCapture=()=>{}
        send('pointerdown',12)
        send('pointermove',12,68)
        document.querySelector('#pause').click()
        document.querySelector('#panel [data-command=close]').click()
        send('pointerdown',13)
        send('pointercancel',12)
        send('pointermove',13,68)
        send('lostpointercapture',13)
        delete node.setPointerCapture
      }
      return {presses,stick,look}
    },readingLedge)
    assert.deepEqual(recovery,{presses:[true,true,true,true],stick:[1,1],look:[68,68]})
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
