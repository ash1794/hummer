// Local dev-server regression. Use the public controls for routes, visits and
// cancellations, with checkpoint placement just outside each doorway.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {destinations} from '../src/doors.js'
import {spawn} from '../src/layout.js'
import {metres} from '../src/scale.js'

const browser=await chromium.launch({
  channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]
})
mkdirSync('checks',{recursive:true})
const page=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true})
page.setDefaultTimeout(6800)
await page.routeWebSocket('**/*',()=>{})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const q=selector=>page.locator(selector)
const press=key=>page.keyboard.press(key)
const tap=selector=>q(selector).tap()
const visible=async(selector,yes=true)=>q(selector).waitFor({state:yes?'visible':'hidden'})
const wait=ms=>page.waitForTimeout(ms)
const shot=file=>page.screenshot({path:'checks/player-journal-'+file+'.png'})
const outside=()=>page.waitForFunction(()=>!__hummer.entry)
const inRoom=slug=>page.waitForFunction(id=>__hummer.entry?.slug===id,slug)
const snapshot=()=>page.evaluate(()=>__hummer.game.snapshot())
const teleport=(x,z,angle)=>page.evaluate(p=>__hummer.teleport(...p),[x,z,angle])
const map=async()=>{
  await tap('#mapBtn')
  await visible('.j-tabs')
  await wait(340)
}
async function inspect(label){
  const issues=await page.evaluate(()=>{
    const issues=[],boxes=[]
    for(const el of document.querySelectorAll('.j-tabs button,.j-row,.j-close,.j-view,.j-stop,.j-map-button.j-room,.j-room-name,.tools button,#hud button,#notice,#pad,#scoreHud')){
      if(!el.checkVisibility({visibilityProperty:true}))continue
      const id=el.id||el.dataset.spot||el.textContent.trim()
      const {left,top,right,bottom}=el.getBoundingClientRect()
      if(left<-.6||top<-.6||right>innerWidth+.6||bottom>innerHeight+.6)issues.push(id+' off screen')
      if(el.matches('.j-map-button,.j-room-name')){
        const hit=document.elementFromPoint((left+right)/2,(top+bottom)/2)?.closest('button')
        if(!hit||hit!==el.closest('button'))issues.push(id+' cannot be tapped')
      }
      for(const b of boxes){
        const x=Math.min(right,b.right)-Math.max(left,b.left)
        const y=Math.min(bottom,b.bottom)-Math.max(top,b.top)
        if(x>1&&y>1&&!b.el.contains(el)&&!el.contains(b.el))issues.push(b.id+' overlaps '+id)
      }
      boxes.push({el,id,left,top,right,bottom})
    }
    for(const el of document.querySelectorAll('.j-tabs,.j-tabs button,.j-room .j-info,#task,.tracker-body span,#door')){
      if(el.checkVisibility({visibilityProperty:true})&&el.clientWidth&&el.scrollWidth>el.clientWidth+1)issues.push(el.textContent.trim()+' clipped')
    }
    return issues
  })
  if(issues.length){
    await shot(label+'-issue')
    console.log(label,issues)
    errors.push(...issues)
  }
}
try{
  await page.goto(process.argv[2]||'http://127.0.0.1:5282/')
  await tap('#play')
  await q('#hud').waitFor({timeout:15000})
  await tap('#roam')
  await visible('#roam[aria-pressed=true]')
  await map()
  assert.equal(await q('[data-show=room]').getAttribute('aria-selected'),'true')
  assert.equal(await q('.j-map-button.j-room').count(),destinations.length)
  assert.equal(await q('.j-row.j-room').count(),destinations.length)
  assert.equal(await q('.j-trail').count(),0)
  for(const [width,height] of [[320,568],[375,667],[390,844],[430,932],[568,320],[667,375],[844,390],[740,415],[768,1024],[1024,768],[1366,768]]){
    await page.setViewportSize({width,height})
    await wait(200)
    await inspect('map-'+width)
    if([320,390,568,1366].includes(width))await shot('map-'+width)
    if(await q('.j-view').isVisible()){
      await tap('.j-view')
      await inspect('list-'+width)
      await tap('.j-view')
    }
  }
  await page.setViewportSize({width:320,height:568})
  await wait(240)
  const ready=await page.evaluate(()=>__hummer.doors.map(p=>p.slug))
  for(const room of destinations){
    const {slug,x,z,nx,nz,angle,index,name}=room
    if(index%2)await tap('.j-view')
    const button=(index%2?'.j-row':'.j-map-button')+'[data-spot="room-'+index+'"]'
    await tap(button)
    await visible('#tracker[data-target=room]')
    await wait(240)
    await inspect(slug+'-route')
    assert.equal(await q('#task').innerText(),'Find '+name)
    assert.equal(await q('#tracker b').innerText(),Math.round(metres(Math.hypot(x-spawn.x,z-spawn.z)))+' m')
    assert.equal(await q('#roam').getAttribute('aria-pressed'),'true')
    assert.equal(await q('#score').isVisible(),false)
    await shot(slug+'-route')
    if(ready.includes(slug)){
      await teleport(x+nx*2.9,z+nz*2.9,angle+Math.PI)
      await page.keyboard.down('w')
      try{await visible('#door')}finally{await page.keyboard.up('w')}
      await wait(280)
      assert.equal(await q('#tracker').isVisible(),false)
      assert.equal(await q('#quest').isVisible(),false)
      assert.equal(await q('#door span').innerText(),'Enter '+name)
      await inspect(slug+'-at-door')
      await shot(slug+'-at-door')
      if(index%3===0)await tap('#door')
      else if(index%3===1)await press('b')
      else await page.keyboard.down('w')
      try{await inRoom(slug)}finally{await page.keyboard.up('w')}
      await wait(280)
      const state=await snapshot()
      assert.equal(state.roaming,true)
      assert.notEqual(state.target?.type,'room')
      assert.ok(state.visits.includes(index))
      assert.equal(state.purse.coins,15*state.visits.length+5*state.found.length,'First visit reward')
      assert.equal(await q('#scoreHud .coin-wallet b').textContent(),String(state.purse.coins))
      assert.deepEqual(state.friends,[])
      assert.equal(await q('#tracker').isVisible(),false)
      await inspect(slug+'-inside')
      await shot(slug+'-inside')
      await tap('#door')
      await outside()
      await wait(150)
      assert.equal(await q('#tracker').isVisible(),false)
      assert.equal(await q('#quest').isVisible(),false)
      console.log('Entered and exited',name,'in free roam')
    }else console.log('Route only, module pending',name)
    await teleport(spawn.x,spawn.z,spawn.angle)
    await wait(150)
    await map()
  }
  assert.equal(await q('button.j-room.j-visited.j-row').count(),ready.length)
  await tap('.j-view')
  await inspect('visited')
  await shot('visited')
  await tap('.j-row[data-spot=room-3]')
  await visible('#tracker[data-target=room]')
  await page.reload()
  await tap('#roamStart')
  await visible('#tracker[data-target=room]')
  assert.equal((await snapshot()).visits.length,ready.length)
  await map()
  await visible('.j-trail')
  await shot('repeat')
  await tap('.j-stop')
  await visible('#tracker',false)
  assert.equal(await q('#roam').getAttribute('aria-pressed'),'true')
  for(const type of ['butterfly','perch']){
    await map()
    await tap('[data-show='+type+']')
    await tap('.j-link')
    await visible('#tracker[data-target='+type+']')
    assert.equal((await snapshot()).roaming,true)
    await map()
    assert.equal(await q('[data-show='+type+']').getAttribute('aria-selected'),'true')
    await tap('.j-stop')
    await visible('#tracker',false)
    assert.deepEqual((await snapshot()).friends,[])
  }
  await press('o')
  await visible('#tracker[data-target=cat]')
  await map()
  await tap('[data-show=room]')
  await tap('.j-map-button[data-spot=room-1]')
  await visible('#tracker[data-target=room]')
  assert.equal(await q('#roam').getAttribute('aria-pressed'),'false')
  await map()
  await tap('.j-stop')
  await visible('#tracker[data-target=cat]')
  assert.equal(await q('#task').innerText(),'Find Chai')
  console.log('Map, list, navigation, visits, repeat route, reload, free roam and adventure cancellation passed')
  assert.deepEqual(errors,[])
  assert.equal(ready.length,destinations.length)
}catch(error){
  console.error(errors,await page.evaluate(()=>window.__hummer?.cat.root.position))
  await shot('failure')
  throw error
}finally{await browser.close()}
