// Run with Node. Add the dev-server URL to test the same jumps in Chrome.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {Group,Scene} from 'three'
import {createGround,motor} from '../src/physics.js'
import {createPerches} from '../src/perches.js'
import {CAT_SCALE,metres} from '../src/scale.js'

const terrain=createGround()
const {perches}=createPerches(new Scene(),terrain)
const root=new Group()
root.scale.setScalar(CAT_SCALE)
const move=motor(root,terrain)
const routes=[[0,0,1],[4,1,0]]
for(const [first,x,z] of routes){
  const end=first===0?2:5
  const a=terrain.solids[end-1],b=terrain.solids[end]
  const gap=x?b.left-a.right:b.front-a.back
  assert.ok(Math.abs(metres(gap)-.90)<.001)
  assert.ok(Math.abs(metres(perches[first].y)-.45)<.001)
  assert.ok(Math.abs(metres(b.h-a.h)-1.344)<.001)
  for(const hz of [24,30,60,120,144]){
    const dt=1/hz
    const run=(time,dx,dz)=>{for(let t=0;t<time;t+=dt)move.frame(dt,dx,dz)}
    const bench=perches[first]
    move.reset(bench.x-2.52*x,bench.z-2.52*z,Math.atan2(x,z))
    // Chain the jumps from level ground without resetting on a perch.
    for(let i=first;i<=end;i++){
      move.jump(true)
      const events=[]
      for(let t=0;t<2.5;t+=dt){
        const frame=move.frame(dt,x,z)
        events.push(...frame.events)
        if(frame.holding)move.releaseJump()
        if(frame.events.includes('land'))break
      }
      run(.35,0,0)
      assert.deepEqual(events,i===end?['takeoff','catch','climb','land']:['takeoff','land'])
      assert.equal(root.position.y,perches[i].y)
    }
    if(first===0){
      run(.57,-1,.58)
      run(.6,0,0)
      assert.equal(root.position.y,perches[3].y)
    }
    // Drop back into the gap on purpose, then walk sideways out of it.
    move.reset(a.x+.6*x,a.z+.6*z,Math.atan2(x,z))
    move.jump(true)
    run(1.25,x,z)
    assert.equal(move.state.holding,true)
    run(.1,-x,-z)
    run(1,0,0)
    assert.equal(root.position.y,0)
    const {x:px,z:pz}=root.position
    run(1,z,-x)
    assert.ok(Math.hypot(root.position.x-px,root.position.z-pz)>1.65)
  }
}
console.log('All six capstones, both 90 cm gaps, hang, release and recovery passed at 24, 30, 60, 120 and 144 Hz.')

if(process.argv[2]){
  const {chromium}=await import('playwright')
  const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
    args:process.platform==='darwin'?['--use-angle=metal']:[]})
  mkdirSync('checks',{recursive:true})
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.routeWebSocket('**/*',()=>{})
  const cdp=await page.context().newCDPSession(page)
  const fingers=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const shot=id=>page.screenshot({path:'checks/player-perch-'+id+'.png'})
  const advance=seconds=>page.evaluate(s=>{__hummer.simulate(s);__hummer.render()},seconds)
  const point=async selector=>{
    const {x,y,width,height}=await page.locator(selector).boundingBox()
    return {x:x+width/2,y:y+height/2}
  }
  try{
    await page.goto(process.argv[2])
    await page.locator('#play').click()
    await page.locator('#hud').waitFor()
    await page.waitForTimeout(650)
    await page.evaluate(()=>__hummer.manual())
    for(const [first,x,z] of routes){
      const touch=first===4,end=touch?5:2
      if(touch){
        await page.setViewportSize({width:390,height:844})
        await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
        await page.locator('#pad').waitFor({timeout:3000})
      }
      const bench=perches[first]
      await page.evaluate(([px,pz,angle])=>__hummer.teleport(px,pz,angle),
        [bench.x-2.52*x,bench.z-2.52*z,Math.atan2(x,z)])
      await advance(.4)
      await shot(first+'-start')
      for(let i=first;i<=end;i++){
        if(touch){
          const jump={...await point('#leap'),id:2}
          const pad={...await point('#pad'),id:1}
          const {width}=await page.locator('#pad').boundingBox()
          await fingers('touchStart',[pad,jump])
          await fingers('touchMove',[{...pad,y:pad.y-width*.31},jump])
        }else{
          await page.keyboard.down('w')
          await page.keyboard.down('Space')
        }
        const phase=await page.evaluate(()=>{
          const h=__hummer
          for(let t=0;t<150;t++){
            h.simulate(1/60)
            if(h.move.state.holding||h.move.state.events.includes('land'))break
          }
          h.render()
          return h.move.state.jump?.phase
        })
        assert.equal(phase,i===end?'hang':'land')
        if(i===end){await advance(.55);await shot(i+'-hang')}
        if(touch)await fingers('touchEnd')
        else{await page.keyboard.up('Space');await page.keyboard.up('w')}
        await advance(1.1)
        const state=await page.evaluate(()=>({y:__hummer.cat.root.position.y,climbs:__hummer.quest.state.climbs}))
        assert.equal(state.y,perches[i].y)
        assert.ok(state.climbs.includes(i))
        await shot(i+'-land')
        console.log(touch?'Touch':'Keyboard',perches[i].name,metres(state.y).toFixed(2)+' m',phase)
      }
      if(!touch){
        await page.evaluate(()=>__hummer.game.track({type:'perch',index:3}))
        await page.keyboard.press('x')
        await advance(1)
        await page.keyboard.down('w')
        await advance(.57)
        await page.keyboard.up('w')
        await advance(1)
        await shot('3-land')
        assert.equal(await page.evaluate(()=>__hummer.cat.root.position.y),perches[3].y)
      }
    }
    const climbs=await page.evaluate(()=>__hummer.quest.state.climbs)
    assert.deepEqual(climbs,[0,1,2,3,4,5])
    assert.deepEqual(errors,[])
    console.log('All six registered in the full scene using keyboard and touch controls.')
  }catch(error){
    await shot('failed')
    console.error(errors,await page.evaluate(()=>window.__hummer?.cat.root.position))
    throw error
  }finally{await browser.close()}
}
