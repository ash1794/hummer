// node tests/actions-browser.mjs [local Vite dev URL]
// Start on a clear patch of grass. Use the real action controls and motor,
// observing the rig's requests while stepping the development clock.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'
import {surfaces} from '../src/layout.js'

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
  await page.evaluate(field=>{
    const h=__hummer
    h.teleport(field.x+10,field.z+3,0)
    const {washSide,react}=h.cat
    window.washes=[]
    window.calls=[]
    h.cat.washSide=(...args)=>{washes.push(args);washSide(...args)}
    h.cat.react=value=>{calls.push(value);react(value)}
  },surfaces.cricket)
  const advance=dt=>page.evaluate(seconds=>{
    const h=__hummer
    h.simulate(seconds)
    const {purse,friends}=h.quest.state
    return {action:h.action,age:h.age,auto:h.automatic,coins:purse.coins,friends,
      speed:h.move.state.speed,washes,calls}
  },dt)
  const press=key=>page.keyboard.press(key)
  let state=await advance(11)
  for(const [id,duration] of [['sit',4.33],['groom',37],['loaf',6.3],['nap',23.9],['stretch',8.8]]){
    assert.equal(state.action,id)
    assert.equal(state.auto,true)
    assert.equal(state.coins,0)
    assert.deepEqual(state.friends,[])
    state=await advance(duration-state.age+.05)
  }
  assert.equal(state.action,'')
  assert.equal(state.coins,0)
  assert.deepEqual(state.washes,[[-1,0]])
  state=await advance(11)
  assert.equal(state.action,'sit')
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForFunction(()=>document.body.dataset.motion==='off')
  assert.equal((await advance(.03)).action,'')
  assert.equal((await advance(12)).action,'')
  for(let i=0;i<5;i++){
    await press('g')
    state=await advance(.05)
    assert.equal(state.action,'groom')
    await press('g')
    state=await advance(.05)
    assert.equal(state.action,'','G must stop a manual wash')
    assert.equal(state.washes.length,i+2,'Stopping a wash must not advance to another body part')
  }
  assert.deepEqual(state.washes.slice(1),[[1,0],[1,1],[1,2],[1,3],[1,0]])
  await press('r')
  await advance(.35)
  await press('r')
  assert((await advance(.05)).age>.39,'Repeating roll restarted the clip')
  await page.keyboard.down('w')
  assert.equal((await advance(.13)).action,'')
  await press('e')
  await advance(.12)
  await press('e')
  state=await advance(.08)
  assert.equal(state.action,'meow')
  assert.equal(state.calls.length,1)
  assert(state.speed>0)
  await page.keyboard.up('w')
  await press('c')
  assert.equal((await advance(.1)).action,'sit')
  await press('c')
  assert.equal((await advance(.1)).action,'')
  assert.deepEqual(errors,[])
  console.log('Idle sequence, reduced motion, wash passes, repeated roll, mobile meow and rest toggle passed')
}finally{await browser.close()}
