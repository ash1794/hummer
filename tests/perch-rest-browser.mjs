// node tests/perch-rest-browser.mjs [Vite dev URL]
// Start just in front of the bench. Use the real pounce, Sphinx and
// walking controls, and the developer clock for deterministic time.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'
import {cats} from '../src/layout.js'
import {perchDuration} from '../src/perch-rest.js'

const url=process.argv[2]||'http://127.0.0.1:5283/'
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
async function test(touch){
  const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1280,height:720},
    hasTouch:touch,isMobile:touch,reducedMotion:'no-preference'})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))})
  await page.routeWebSocket('**/*',()=>{})
  await page.addInitScript(()=>{
    Object.defineProperty(window,'__hummer',{configurable:true,set(game){
      game.manual()
      Object.defineProperty(window,'__hummer',{value:game})
    }})
  })
  const action=async(id,key)=>{
    if(!touch)return page.keyboard.press(key)
    if(!await page.locator('#'+id).isVisible())await page.tap('#acts')
    await page.tap('#'+id)
  }
  const advance=seconds=>page.evaluate(dt=>{
    const h=__hummer,{cat,camera,world}=h,p=cat.root.position
    h.simulate(dt)
    h.render()
    const detail=cat.root.children[0]
    const paw=cat.feet.map(v=>v.clone().applyMatrix4(detail.matrixWorld)).sort((a,b)=>a.y-b.y)[0]
    const face=p.clone(),tip=p.clone()
    cat.headPoint(face)
    detail.skeleton.getBoneByName('Tail 28').getWorldPosition(tip)
    const visible=[face,paw,tip].map(v=>v.clone().project(camera).toArray().slice(0,2))
    return {action:h.action,auto:h.automatic,age:h.age,perch:h.move.state.perch?.side,
      view:h.rig.view,visible,clear:world.terrain.sight(face,camera.position,.035,.03),
      foot:paw.y-p.y,where:p.toArray(),yaw:cat.root.rotation.y,balance:h.quest.state.purse.coins,
      invited:h.quest.state.friends,near:h.quest.near?.action}
  },seconds)
  const approach=async offset=>{
    const seat=await page.evaluate(s=>{
      const h=__hummer,b=h.world.terrain.benches[0]
      h.teleport(b.x+1.35*b.nx+s*b.nz,b.z+1.35*b.nz-s*b.nx,Math.atan2(-b.nx,-b.nz))
      h.simulate(.39)
      return b
    },offset)
    await action('pounce','f')
    const start=await advance(1.45)
    assert.equal(start.where[1],seat.h)
    return start
  }
  const cdp=await page.context().newCDPSession(page)
  const finger=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  try{
    await page.goto(url)
    if(touch)await page.tap('#play')
    else await page.click('#play')
    await page.waitForFunction(()=>window.__hummer?.mode==='game')
    const start=await approach(0)
    await action('loaf','l')
    let before
    for(const age of [2.24,4.42,6.37,9.67,10.23,11.57,13.16,14.7]){
      const state=await advance(age-(before?.age||0))
      assert.equal(state.action,'loaf')
      assert.equal(state.auto,false)
      assert.equal(state.perch,-1)
      assert.deepEqual(state.where,start.where)
      assert.equal(state.yaw,start.yaw)
      assert.equal(state.clear,1)
      for(const [x,y] of state.visible)assert.ok(Math.abs(x)<.95&&Math.abs(y)<.87,JSON.stringify(state))
      if(age===2.24)assert.ok(state.foot<-.11)
      before=state
    }
    await action('loaf','l')
    assert.equal((await advance(.06)).action,'')
    const landing=await approach(.56)
    let idle=await advance(11)
    assert.equal(idle.auto,true)
    assert.equal(idle.perch,1)
    idle=await advance(perchDuration+.35-idle.age)
    assert.equal(idle.action,'nap')
    assert.equal(idle.balance,landing.balance)
    assert.deepEqual(idle.invited,landing.invited)
    assert.deepEqual(idle.where,landing.where)
    await approach(0)
    await action('loaf','l')
    const initial=await advance(2.5)
    if(touch){
      await finger('touchStart',[{x:128,y:354}])
      await finger('touchMove',[{x:213,y:362}])
      await finger('touchEnd')
    }else{
      await page.mouse.move(520,325)
      await page.mouse.down()
      await page.mouse.move(672,351)
      await page.mouse.up()
    }
    const moved=await advance(.72),held=await advance(2.1)
    assert.ok(Math.abs(initial.view-moved.view)>.18)
    assert.ok(Math.abs(held.view-moved.view)<.03)
    if(touch){
      const box=await page.locator('#pad').boundingBox()
      await finger('touchStart',[{x:box.x+box.width*.25,y:box.y+box.height*.5}])
    }else await page.keyboard.down('a')
    const cancelled=await advance(1/60)
    assert.equal(cancelled.action,'')
    assert.equal(cancelled.perch,undefined)
    if(touch)await finger('touchEnd')
    else await page.keyboard.up('a')
    await approach(0)
    await page.evaluate(()=>__hummer.game.motion(false))
    await action('loaf','l')
    const reduced=await advance(3)
    assert.equal(reduced.action,'loaf')
    assert.equal(reduced.perch,undefined)
    assert.ok(reduced.foot>-.004)
    await page.evaluate(([x,z])=>{__hummer.game.motion(true);__hummer.teleport(x,z,0)},[cats[0].x,cats[0].z-1.88])
    const near=await advance(.42)
    assert.ok(near.near)
    await action('loaf','l')
    const plain=await advance(2.33)
    assert.equal(plain.perch,undefined)
    assert.equal(plain.near,near.near)
    assert.deepEqual(plain.invited,near.invited)
    assert.deepEqual(errors,[])
    console.log(touch?'Touch':'Keyboard','both sides, idle, framing, drag, interruption, reduced motion and invitation passed')
  }finally{await page.close()}
}
try{
  for(const touch of [false,true])await test(touch)
}finally{await browser.close()}
