// node tests/required-catch.mjs [dev-server URL]
// Exercise the actual friend state, checkpoint and prompt on top of the
// motor tests in camera-reading.mjs. No extra garden perch is awarded.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {Scene,Group} from 'three'
import {cats,readingLedge} from '../src/layout.js'
import {createGround,motor,navigatorFor} from '../src/physics.js'
import {createPerches} from '../src/perches.js'
import {createAdventure} from '../src/adventure.js'
import {readProgress} from '../src/progress.js'
import {CAT_SCALE} from '../src/scale.js'

const {x,z,w,d,h,reach}=readingLedge
const index=cats.findIndex(cat=>cat.ledge),footnote=cats[index]
const target={type:'cat',index}
const source={version:1,physical:true,player:{x,z,angle:.624},target,friends:[0,1,2],
  found:[0,6,14],climbs:[1,2],visits:[0,3],purse:{coins:46,best:83}}
const key='hummer.campus.v1'
const store=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
let record
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:()=>record,setItem:(k,v)=>{record=v},removeItem:()=>{record=null}
}})
try{
  const terrain=createGround(),scene=new Scene(),root=new Group()
  root.scale.setScalar(CAT_SCALE)
  const move=motor(root,terrain),p=root.position
  const {perches}=createPerches(scene,terrain,true)
  assert.equal(perches.length,6)
  assert.equal(terrain.solids.filter(box=>box.readingLedge).length,1)
  const world={scene,terrain,perches,low:true,route:navigatorFor(terrain)}
  const quest=createAdventure(world,{effect(){}},()=>{},()=>{})
  const character=scene.getObjectByName(footnote.name)
  const at=player=>move.reset(player.x,player.z,player.angle)
  let time=0
  const run=(seconds,action='',dx=0,dz=0,roam=false)=>{
    const events=[]
    for(let i=0;i<Math.round(seconds*60);i++){
      const m=move.frame(1/60,dx,dz)
      time+=1/60
      quest.update(time,1/60,p,action,i/60,!!(dx||dz),m.jumping,root.rotation.y,roam,m.holding)
      events.push(...m.events)
    }
    return events
  }
  for(const [ox,oz] of [[0,d/2+reach],[w/2+.91,0],[0,-d/2-.63],[-w/2-.78,0],[-w/2-.73,-d/2-.73]]){
    record=JSON.stringify(source)
    const state=quest.reset()
    assert.deepEqual(state.player,{x:footnote.x,z:footnote.z,angle:Math.PI})
    assert.equal(quest.target.y,h)
    assert.equal(character.position.y,h)
    move.reset(x+ox,z+oz,Math.atan2(-ox,-oz))
    run(.2,'',0,0,true)
    assert.equal(quest.near,null)
    run(1.7,'nap')
    assert.equal(quest.near?.text,'Jump up to Footnote')
    assert.deepEqual(quest.state.friends,source.friends)
    move.jump(true)
    assert.deepEqual(run(1.2),['takeoff','catch'])
    assert.equal(quest.near?.holding,true)
    assert.equal(quest.near?.text,'Release to climb')
    assert.equal(move.state.jump.phase,'hang')
    quest.save()
    assert(!readProgress().player.onReadingLedge)
    const yaw=move.state.jump.wallYaw
    assert(run(.17,'',-Math.sin(yaw),-Math.cos(yaw)).includes('miss'))
    move.releaseJump()
    run(1.1)
    assert.equal(p.y,0)
    assert.equal(quest.near?.action,'jump')
    move.jump()
    assert.deepEqual(run(1.87),['takeoff','catch','climb','land'])
    assert.equal(p.y,h)
    assert.equal(quest.near?.text,footnote.ask)
    quest.save()
    assert.equal(readProgress().player.onReadingLedge,true)
    at(quest.reset().player)
    assert.equal(p.y,h)
    run(.24)
    assert.equal(quest.near?.action,'nap')
    run(1.22,'nap')
    assert.deepEqual(quest.state.friends,source.friends)
    run(1.53,'nap')
    assert.deepEqual(quest.state.friends,[0,1,2,3])
    assert.deepEqual(quest.state.climbs,source.climbs)
    assert.deepEqual(quest.state.visits,source.visits)
    assert.equal(quest.state.purse.coins,source.purse.coins)
    assert.equal(quest.state.target.index,index+1)
    let old=character.position.y,transit=false
    for(let frame=0;frame<260;frame++){
      run(1/60)
      assert(Math.abs(character.position.y-old)<.21,'Footnote hopped off smoothly')
      old=character.position.y
      if(old>.04&&old<h-.04)transit=true
    }
    assert(transit&&old===0)
    assert.deepEqual(quest.reset().friends,[0,1,2,3])
  }
  const completed={...source,friends:[0,1,2,3,4],finished:true}
  record=JSON.stringify(completed)
  const saved=quest.reset()
  assert.equal(saved.finished,true)
  assert.equal(saved.target,null)
  assert.deepEqual(saved.friends,completed.friends)
  assert.deepEqual(saved.player,completed.player)
  run(.5)
  assert.equal(quest.near,null)
  console.log('Footnote invitation, ground nap rejection, drop, retry, saves, departure and six garden discoveries passed.')
}finally{
  if(store)Object.defineProperty(globalThis,'localStorage',store)
  else delete globalThis.localStorage
}

if(process.argv[2]){
  const {chromium}=await import('playwright')
  const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
    args:process.platform==='darwin'?['--use-angle=metal']:[]})
  mkdirSync('checks',{recursive:true})
  try{
    for(const mobile of [false,true]){
      const mode=mobile?'phone':'desktop'
      const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:768},hasTouch:mobile,isMobile:mobile})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,440))})
      await page.routeWebSocket('**/*',()=>{})
      const cdp=await page.context().newCDPSession(page)
      const fingers=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
      const activate=s=>mobile?page.tap(s):page.click(s)
      const shot=s=>page.screenshot({path:'checks/ashoka-catch-'+mode+'-'+s+'.png'})
      const step=dt=>page.evaluate(dt=>{
        const h=__hummer,events=[]
        for(let n=0;n<Math.round(dt*60);n++){
          h.simulate(1/60)
          events.push(...h.move.state.events)
        }
        h.render()
        return {cue:h.quest.near?.text,holding:h.move.state.holding,pos:h.cat.root.position,
          action:h.action,events,friends:h.quest.state.friends,climbs:h.quest.state.climbs,finished:h.quest.state.finished}
      },dt)
      const play=async()=>{
        await page.reload()
        await activate('#play')
        await page.waitForFunction(()=>window.__hummer?.mode==='game')
        await page.evaluate(()=>__hummer.manual())
        return step(.7)
      }
      const resumeFrom=async data=>{
        await page.evaluate(([key,v])=>{
          window.__hummer?.game.home()
          localStorage.setItem(key,JSON.stringify(v))
        },[key,data])
        return play()
      }
      try{
        await page.goto(process.argv[2])
        const base=await resumeFrom(source)
        assert.equal(base.pos.y,0)
        assert.equal(base.cue,'Jump up to Footnote')
        await shot('approach')
        if(mobile){
          const b=await page.locator('#leap').boundingBox()
          await fingers('touchStart',[{x:b.x+b.width/2,y:b.y+b.height/2,id:1}])
        }else await page.keyboard.down('Space')
        const grip=await step(1.28)
        assert.deepEqual(grip.events,['takeoff','catch'])
        assert.equal(grip.holding,true)
        assert.equal(grip.cue,'Release to climb')
        assert.match(await page.locator('#near').innerText(),/Release to climb/i)
        await shot('hold')
        if(mobile)await fingers('touchEnd')
        else await page.keyboard.up('Space')
        const landed=await step(1.06)
        assert.equal(landed.cue,footnote.ask)
        assert.equal(landed.pos.y,h)
        assert.deepEqual(landed.events,['climb','land'])
        assert.deepEqual(landed.climbs,source.climbs)
        await shot('landing')
        const resumed=await play()
        assert.equal(resumed.pos.y,h)
        assert.equal(resumed.cue,footnote.ask)
        if(mobile)await activate('#near')
        else await page.keyboard.press('z')
        const invited=await step(1.66)
        assert.deepEqual(invited.friends,[0,1,2,3])
        // A nap has no timer. A touch player must be able to face the
        // next goal directly from the ledge without waking up first.
        const pin=page.locator('#tracker')
        for(const elapsed of [0,3.1]){
          if(elapsed)await step(elapsed)
          assert(await pin.isVisible(),'Next destination vanished during the library nap')
          assert.match(await pin.getAttribute('aria-label'),/Miso/)
          const tappable=await pin.evaluate(node=>{
            const r=node.getBoundingClientRect()
            return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===node
          })
          assert(tappable,'Next destination covered while resting')
        }
        await shot('nap')
        await activate('#tracker')
        await step(1.2)
        assert(await pin.isVisible())
        assert.equal(await page.evaluate(()=>__hummer.action),'nap')
        assert.deepEqual((await play()).friends,[0,1,2,3])
        // Retry from the actual takeoff after dropping the ledge.
        assert.equal((await resumeFrom(source)).cue,'Jump up to Footnote')
        if(mobile){
          const rect=async selector=>{
            const b=await page.locator(selector).boundingBox()
            return {x:b.x+b.width/2,y:b.y+b.height/2}
          }
          const grip={...await rect('#leap'),id:1},pad={...await rect('#pad'),id:2}
          await fingers('touchStart',[grip])
          assert((await step(1.1)).holding)
          await fingers('touchStart',[grip,pad])
          await fingers('touchMove',[grip,{...pad,y:pad.y+36}])
          assert((await step(.126)).events.includes('miss'))
          await fingers('touchEnd')
        }else{
          await page.keyboard.down('Space')
          assert((await step(1.1)).holding)
          await page.keyboard.down('s')
          assert((await step(.126)).events.includes('miss'))
          await page.keyboard.up('s')
          await page.keyboard.up('Space')
        }
        const retry=await step(1.16)
        assert.equal(retry.pos.y,0)
        assert.equal(retry.cue,'Jump up to Footnote')
        await shot('retry')
        if(mobile)await activate('#near')
        else await page.keyboard.press('Space')
        const tap=await step(1.98)
        assert.deepEqual(tap.events,['takeoff','catch','climb','land'])
        assert.equal(tap.cue,footnote.ask)
        const finished=await resumeFrom({...source,friends:[0,1,2,3,4],finished:true})
        assert.equal(finished.finished,true)
        assert.equal(finished.cue,undefined)
        assert.equal((await play()).finished,true)
        assert.deepEqual(errors,[])
        console.log(mode,'hold, release, landing reload, nap, drop, neutral tap and finished reload verified.')
      }catch(error){
        await shot('failure')
        console.error(errors)
        throw error
      }finally{await page.close()}
    }
  }finally{await browser.close()}
}
