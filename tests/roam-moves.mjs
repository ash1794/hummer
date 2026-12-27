// node tests/roam-moves.mjs [local Vite dev URL]
// Set only the approach and clock. Use the actual controls, prompts, ledger
// and saved friends, including the pounce before its first landing.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'
import {actions,quietMoves} from '../src/actions.js'
import {cats,centre,surfaces} from '../src/layout.js'

const url=process.argv[2]||'http://127.0.0.1:5283/'
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
async function check(touch){
  const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1366,height:768},
    hasTouch:touch,isMobile:touch})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(15000)
  await page.routeWebSocket('**/*',()=>{})
  await page.addInitScript(()=>{
    Object.defineProperty(window,'__hummer',{configurable:true,set(h){
      h.manual()
      Object.defineProperty(window,'__hummer',{value:h})
    }})
  })
  const tap=selector=>touch?page.tap(selector):page.click(selector)
  const toggle=()=>touch?tap('#roam'):page.keyboard.press('o')
  const perform=async id=>{
    if(!touch)return page.keyboard.press(actions[id].key.toLowerCase())
    const open=!await page.isVisible('#'+id)
    if(open)await tap('#acts')
    await tap('#'+id)
    if(open)await tap('#acts')
  }
  const jump=()=>touch?tap('#leap'):page.keyboard.press('Space')
  const place=(x,z,angle=0)=>page.evaluate(args=>__hummer.teleport(...args),[x,z,angle])
  const advance=seconds=>page.evaluate(dt=>{
    const h=__hummer
    h.simulate(dt)
    const {friends,finished,purse}=h.quest.state
    return {friends,finished,coins:purse.coins,ending:h.quest.endingTime,action:h.action,
      age:h.age,air:h.move.state.jumping,near:h.quest.near?.text,
      saved:JSON.parse(localStorage.getItem('hummer.campus.v1'))?.friends??[]}
  },seconds)
  try{
    await page.goto(url)
    await tap('#play')
    await page.waitForFunction(()=>window.__hummer?.mode==='game')
    const field=surfaces.cricket
    await place(field.x+10,field.z+3)
    await advance(.2)
    // Space buffers its takeoff. Switch during the gather, before the
    // scoring system has received any flight events.
    await toggle()
    await jump()
    await advance(.02)
    await toggle()
    assert.equal((await advance(.13)).air,true)
    assert.equal((await advance(1.2)).coins,0,'Free roam takeoff earned a landing')
    await jump()
    assert.ok((await advance(1.4)).coins>0,'Fresh Adventure jump should still count')
    for(const id of quietMoves){
      await toggle()
      await perform(id)
      const start=await advance(.2)
      assert.equal(start.action,id)
      await toggle()
      const end=await advance(3.5)
      assert.equal(end.action,id)
      assert.equal(end.coins,start.coins,id)
      if(actions[id].duration===Infinity){
        await perform(id)
        assert.equal((await advance(.02)).action,'','Unprompted rest toggles off')
      }
    }

    await toggle()
    await perform('roll')
    await advance(2.31)
    await perform('stretch')
    await advance(3.7)
    await perform('loaf')
    const settled=await advance(1.6)
    assert.ok(settled.coins>=30,'Free roam should unlock Brick through a three-move combo')
    assert.equal(await page.isVisible('#scoreHud'),true)
    assert.equal((await advance(15)).coins,settled.coins,'Idle income in Free roam')
    await perform('loaf')
    await toggle()
    const invited=[]
    for(const [i,cat] of cats.entries()){
      const approach=cat.ledge??cat
      await place(approach.x,approach.z+(cat.ledge?1.16:-1.88),cat.ledge?Math.PI:0)
      assert.equal((await advance(.21)).near,cat.ask)
      if(cat.action==='purr'){
        // A pending Adventure invitation is also abandoned if the
        // player leaves the mission before the response.
        await perform('purr')
        await advance(.24)
        await toggle()
        await advance(1.2)
        await toggle()
        assert.deepEqual((await advance(.1)).friends,invited)
      }
      await toggle()
      await advance(.06)
      assert.equal(await page.isVisible('#quest'),false)
      await perform(cat.action)
      const start=await advance(.04)
      assert.equal(start.action,cat.action)
      if(cat.action==='purr'){
        // Tracking a friend resumes Adventure without the compass button.
        await tap('#mapBtn')
        await tap('[data-show=cat]')
        if(!await page.isVisible('.j-row[data-spot="cat-1"]'))await tap('.j-view')
        await tap('.j-row[data-spot="cat-1"]')
      }else await toggle()
      const early=await advance(.06)
      assert.equal(early.action,start.action)
      assert.ok(early.age>start.age)
      assert.equal(early.air,cat.action==='pounce')
      if(early.air){
        await perform('pounce')
        assert.ok((await advance(.02)).age>.1,'A new pounce cannot start in flight')
      }
      assert.deepEqual(early.friends,invited,cat.name+' on resume')
      const later=await advance(1.42)
      assert.deepEqual(later.friends,invited,cat.name+' at the response time')
      assert.deepEqual(later.saved,invited)
      assert.equal(later.coins,start.coins)
      assert.equal(await page.getAttribute('#roam','aria-pressed'),'false')
      assert.equal(await page.isVisible('#quest'),true)
      assert.equal(later.near,cat.ask)
      assert.ok(await page.isVisible('#'+cat.action+'.suggested'),cat.name+' has a shortcut')
      if(touch)assert.ok(await page.locator('#actions button:visible').count()<=3)
      if(cat.action==='meow'){
        // A second call just after the switch must bypass the normal
        // duplicate-greeting guard while the first call is still audible.
        await advance(1.9) // Let the previous call leave the voice cooldown.
        await toggle()
        await perform('meow')
        assert.equal((await advance(.2)).action,'meow')
        await toggle()
        await advance(.04)
      }
      await tap('#near')
      const fresh=await advance(.04)
      assert.equal(fresh.action,cat.action)
      assert.ok(fresh.age<.05,cat.name+' one-tap retry')
      invited.push(i)
      const accepted=await advance(2.3)
      assert.deepEqual(accepted.friends,invited)
      assert.deepEqual(accepted.saved,invited)
      assert.ok(accepted.coins>later.coins,cat.name+' deliberate invitation')
    }

    await place(centre.x,centre.z+.22,Math.PI)
    await advance(.1)
    await toggle()
    await perform('nap')
    await advance(2)
    await toggle()
    const quiet=await advance(6.4)
    assert.equal(quiet.ending,-1)
    assert.equal(quiet.finished,false)
    assert.equal(quiet.near,'Nap with your friends')
    await tap('#near')
    assert.equal((await advance(6.1)).finished,true)
    assert.equal(await page.isVisible('#reunion'),true)
    assert.deepEqual(errors,[])
    console.log(touch?'Touch':'Keyboard','all nine moves, buffered jump, journal resume, invitations, save and sunset passed')
  }finally{await page.close()}
}
try{
  await check(false)
  await check(true)
}finally{await browser.close()}
