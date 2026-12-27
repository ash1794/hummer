// node tests/simulation-browser.mjs <loopback Vite dev origin>
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'
import {surfaces} from '../src/layout.js'
import {metres} from '../src/scale.js'

const url=new URL(process.argv[2])
assert(['127.0.0.1','localhost','[::1]'].includes(url.hostname)&&url.href===url.origin+'/')
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:['--mute-audio','--disable-background-networking',...(process.platform==='darwin'?['--use-angle=metal']:[])]})
try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.routeWebSocket('**/*',()=>{})
  await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort())
  await page.addInitScript(()=>{
    Object.defineProperty(window,'__hummer',{configurable:true,set(h){
      h.manual()
      Object.defineProperty(window,'__hummer',{value:h})
    }})
  })
  await page.goto(url.href)
  await page.tap('#play')
  await page.waitForFunction(()=>window.__hummer?.mode==='game')
  const results=await page.evaluate(field=>{
    const h=window.__hummer
    const runs=[]
    let worlds=0,shadows=0,markers=0,cameras=0,slices=0
    const watch=(obj,key,count)=>{
      const run=obj[key]
      obj[key]=(...args)=>{count(...args);return run(...args)}
    }
    watch(h.world,'update',()=>worlds++)
    watch(h.world.contact,'place',()=>shadows++)
    const waypoint=Object.getOwnPropertyDescriptor(h.quest,'waypoint').get
    Object.defineProperty(h.quest,'waypoint',{get(){markers++;return waypoint.call(h.quest)}})
    watch(h.rig,'frame',()=>cameras++)
    watch(h.move,'frame',dt=>{
      if(!(dt>0&&dt<=.017))throw Error('Unexpected motor slice '+dt)
      slices++
    })
    for(const hz of [15,20,24,30,60,90,120,144]){
      h.teleport(field.x+10,field.z+3,0)
      h.simulate(1)
      const start=h.time
      const events=[],steps=[]
      let frames=0
      worlds=shadows=markers=cameras=slices=0
      function move(seconds){
        for(let i=0;i<hz*seconds;i++){
          const dt=Math.min(1/hz,seconds-i/hz)
          h.simulate(dt,dt)
          events.push(...h.move.state.events)
          steps.push(...h.cat.steps)
          frames++
        }
      }
      h.game.input(-1,0,.54)
      move(.4)
      h.game.input(0,1,.8)
      h.game.jump()
      move(2)
      h.game.input()
      move(.2)
      runs.push({hz,frames,slices,cameras,worlds,shadows,markers,events,steps,time:h.time-start,
        body:h.cat.root.position.toArray(),eye:h.camera.position.toArray(),score:h.score.total})
    }
    const before=h.time
    h.game.pause(true)
    h.simulate(.4,1/30)
    h.game.pause(false)
    return {runs,paused:h.time-before}
  },surfaces.cricket)
  assert.equal(results.paused,0)
  const reference=results.runs.find(r=>r.hz===60)
  const distance=(a,b)=>metres(Math.hypot(...a.map((v,i)=>v-b[i])))
  for(const r of results.runs){
    const label=r.hz+' Hz'
    assert(Math.abs(r.time-2.6)<1e-9,label)
    assert.equal(r.cameras,r.slices,label)
    for(const work of [r.worlds,r.shadows,r.markers])assert.equal(work,r.frames,label)
    assert.deepEqual(r.events,['takeoff','land'],label)
    assert(r.score>0,label)
    const tolerance=60%r.hz===0?1e-6:.105
    assert(distance(r.body,reference.body)<tolerance,label+' turn and leap')
    assert(distance(r.eye,reference.eye)<tolerance,label+' follow camera')
    if(60%r.hz===0)assert.deepEqual(r.steps,reference.steps,label+' missing or duplicated footfall')
  }
  // Feed a controlled sequence of browser timestamps to the actual
  // animation callback. Resuming must never introduce a bonus tick.
  const intervals=await page.evaluate(()=>{
    const h=window.__hummer,raf=window.requestAnimationFrame
    let now=performance.now(),next,last=h.time
    try{
      window.requestAnimationFrame=fn=>{next=fn;return 0}
      h.manual(false)
      return [1000,7,50,0,180,1600,8].map(ms=>{
        next(now+=ms)
        const delta=h.time-last
        last=h.time
        return delta
      })
    }finally{
      h.manual()
      window.requestAnimationFrame=raf
    }
  })
  const expected=[0,.007,.05,0,4/60,0,.008]
  intervals.forEach((dt,i)=>assert(Math.abs(dt-expected[i])<1e-9,'RAF interval '+i+' was '+dt))

  // The walk-through threshold can fall on the last slice of a frame or
  // just before it. Only the destination should be visible in either case.
  const doors=await page.evaluate(()=>{
    const h=window.__hummer,door=h.doors.find(d=>d.slug==='dining')
    let painted=[]
    for(const stage of [h.world,door.getRoom()]){
      const update=stage.update
      stage.update=(...args)=>{painted.push(stage.indoors?'inside':'outside');return update(...args)}
    }
    return [20,15].map(hz=>{
      h.teleport(door.x+.68*door.nx,door.z+.68*door.nz,door.angle+Math.PI)
      h.simulate(.8)
      h.game.input(0,1)
      for(let i=0;i<hz*2&&!h.entry;i++){
        painted=[]
        h.simulate(1/hz,1/hz)
      }
      const result=[h.entry?.slug,...painted]
      if(h.entry){
        if(h.game.door())throw Error('A late B press undid the walk-in')
        if(hz===20&&h.quest.state.visits.includes(door.index))throw Error('Room credited before render')
        h.render()
        if(!h.quest.state.visits.includes(door.index))throw Error('No visit after room render')
        h.simulate(.44)
        if(!h.game.door())throw Error('A deliberate B press could not exit')
      }
      return result
    })
  })
  assert.deepEqual(doors,[['dining','inside'],['dining','inside']])
  assert.deepEqual(errors,[])
  console.log('Eight frame rates, turn and leap, camera, footfalls, live jitter, sleep, paused time and two doorway timings passed')
}finally{await browser.close()}
