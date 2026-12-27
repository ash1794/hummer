// node tests/butterfly-play-browser.mjs [local Vite dev URL]
// Interrupt the crouch and then the raised paw. The clock and starting
// point are controlled, the actions use the same keys as normal play.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'
import {butterflies} from '../src/progress.js'

const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
try{
  const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'no-preference'})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.routeWebSocket('**/*',()=>{})
  await page.addInitScript(()=>{
    Object.defineProperty(window,'__hummer',{configurable:true,set(game){
      game.manual()
      Object.defineProperty(window,'__hummer',{value:game})
    }})
  })
  await page.goto(process.argv[2]||'http://127.0.0.1:5283/')
  await page.click('#play')
  await page.waitForFunction(()=>window.__hummer?.mode==='game')
  await page.keyboard.press('o')
  const expected={l:'loaf',z:'nap',g:'groom',f:'pounce'}
  let headStep=0,pawStep=0
  for(const time of [.48,1.032])for(const key of [...Object.keys(expected),'Space','w','v','reduced']){
    const ready=await page.evaluate(async({spot,time})=>{
      const h=__hummer
      // Each independent pose test needs its own uncollected butterfly.
      await h.game.start(true)
      h.game.motion(true)
      h.teleport(spot.x,spot.z-.85,0)
      h.simulate(time)
      return {low:h.cat.head.position.y,high:Math.max(h.cat.feet[0].y,h.cat.feet[1].y),free:h.game.roaming()}
    },{spot:butterflies[0],time})
    assert(ready.free&&(time<1?ready.low<.95:ready.high>1.2),JSON.stringify({time,key,ready}))
    if(key==='w')await page.keyboard.down(key)
    else if(key==='reduced')await page.evaluate(()=>__hummer.game.motion(false))
    else await page.keyboard.press(key)
    const result=await page.evaluate(()=>{
      const h=__hummer,points=[h.cat.head.position,...h.cat.feet.slice(0,2)]
      const prior=points.map(p=>p.clone()),start=h.cat.root.position.clone()
      const peak=[0,0,0]
      let first
      for(let i=0;i<17;i++){
        h.simulate(1/60)
        if(!i)first={action:h.action,jump:h.move.state.jump?.phase,motion:h.move.state.motion}
        points.forEach((p,k)=>{
          peak[k]=Math.max(peak[k],prior[k].distanceTo(p))
          prior[k].copy(p)
        })
      }
      const {found,friends,purse}=h.quest.state
      return {first,peak,photo:!document.querySelector('#photo').hidden,moved:start.distanceTo(h.cat.root.position),
        found,friends,coins:purse.coins}
    })
    if(expected[key])assert.equal(result.first.action,expected[key])
    if(key==='Space')assert.equal(result.first.jump,'gather')
    if(key==='w'){
      assert(result.moved>0)
      await page.keyboard.up(key)
    }
    if(key==='v'){
      assert(result.photo)
      await page.keyboard.press(key)
    }
    if(key==='reduced')assert.equal(result.first.motion,false)
    assert.deepEqual([result.found,result.friends,result.coins],[[0],[],5])
    headStep=Math.max(headStep,result.peak[0])
    pawStep=Math.max(pawStep,...result.peak.slice(1))
    assert(headStep<.15&&pawStep<.31,JSON.stringify({time,key,result}))
  }
  assert.deepEqual(errors,[])
  console.log('16 crouch and swipe interruptions at 60 Hz. Largest head and forepaw steps',{headStep,pawStep})
}finally{await browser.close()}
