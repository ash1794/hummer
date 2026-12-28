// node tests/class-browser.mjs <loopback Vite dev origin> [proof directory]
// Only the clock is controlled. Movement and poses use the actual inputs.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'

const url=new URL(process.argv[2]),out=process.argv[3]
assert(['http:','https:'].includes(url.protocol)&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)&&
  url.href===url.origin+'/','Pass a loopback Vite dev origin')
if(out)mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:['--mute-audio','--disable-background-networking',...(process.platform==='darwin'?['--use-angle=metal']:[])]})

async function play(touch){
  const name=touch?'phone':'desktop'
  const existing={
    'hummer.campus.v1':JSON.stringify({version:1,physical:true,friends:[0,1],found:[1],visits:[2],
      purse:{coins:83,bestLine:103},target:{type:'cat',index:2},player:{x:-27,z:134,angle:.75}}),
    'hummer.controls.v1':JSON.stringify({touch,sound:false,motion:touch,tried:['groom'],names:true}),
    'hummer.roam':'on','hummer.sharing.v1':'solo'
  }
  const localStorage=Object.entries(existing).map(([name,value])=>({name,value}))
  const page=await browser.newPage({isMobile:touch,hasTouch:touch,
    viewport:touch?{width:390,height:844}:{width:1280,height:800},
    serviceWorkers:'block',acceptDownloads:false,storageState:{cookies:[],origins:[{origin:url.origin,localStorage}]}})
  const cdp=await page.context().newCDPSession(page)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.routeWebSocket('**/*',()=>{})
  await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort())
  const q=s=>page.locator(s)
  const click=s=>touch?q(s).tap():q(s).click()
  const command=key=>click('#panel [data-command="'+key+'"]')
  async function readyCards(){
    for(const format of ['post','story'])await q('[data-export='+format+']:enabled').waitFor()
    // Keep Playwright from scrolling the entire game to centre a moving
    // retry button while the result panel is still sliding into view.
    await q('#panel.classResult').evaluate(panel=>Promise.all(panel.getAnimations().map(a=>a.finished)))
  }
  const proof=async stage=>{
    if(!out)return
    if(!await q('#panel').isVisible())await page.evaluate(()=>window.__hummer.render())
    await page.screenshot({path:join(out,name+'-'+stage+'.png'),animations:'disabled'})
  }
  async function saved(best){
    const disk=await page.evaluate(()=>({...window.localStorage}))
    const current=disk['hummer.late.v1']
    delete disk['hummer.late.v1']
    assert.deepEqual(disk,existing,'The challenge touched the journal or settings')
    assert.deepEqual(current&&JSON.parse(current),best)
  }
  const step=(seconds=0)=>page.evaluate(seconds=>{
    const h=window.__hummer
    if(seconds)h.simulate(seconds,1/30)
    const f=h.round,button=document.querySelector('#lateMove')
    return {time:f.t,count:f.count,started:f.started,paused:h.paused,done:f.done,finish:f.finishAt,
      distance:f.pin?.d,angle:f.pin?.angle,shortcut:button.hidden?'':button.getAttribute('aria-keyshortcuts'),
      clock:document.querySelector('.late-board time').textContent,total:document.querySelector('.late-board b').textContent}
  },seconds)
  async function fresh(){
    await page.waitForFunction(()=>window.__hummer?.round?.t===0&&!window.__hummer.paused&&
      document.body.hasAttribute('data-late')&&document.querySelector('#shade').hidden)
    await q('#lateMove').waitFor()
    assert.match(await q('.late-note').innerText(),/first pair.*sit.*photo/i)
    assert.match(await q('#lateMove').innerText(),/Jump here/i)
    const ready=await step()
    assert.deepEqual([ready.started,ready.count,ready.clock,ready.total,ready.shortcut],[false,0,'0:45','0/8','Space'])
    assert.deepEqual(await step(3),ready,'Clock ran before the first input')
    return ready
  }
  async function touchLayout(tracking=false){
    if(!touch)return
    const sizes=tracking?[[390,844,0,0,59,34],[844,390,59,0,0,21],[844,390,0,59,0,21],[390,844]]:
      [[320,568],[375,667],[480,320],[568,320],[568,320,44,0,0,21],[568,320,0,44,0,21],[844,390],[390,844]]
    for(const [width,height,left=0,right=0,top=0,bottom=0] of sizes){
      const insets={left,right,top,bottom}
      await page.setViewportSize({width,height})
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets})
      if(tracking){
        // Centre the next pair under the speech banner, then turn the camera
        // far enough to send the bearing to each side of a landscape phone.
        await click('#latePin')
        if(left||right){
          const drag=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
          const point={x:width/2,y:height/2,id:1}
          await drag('touchStart',point)
          await drag('touchMove',{...point,x:point.x+(left?310:-310)})
          await drag('touchEnd')
        }
        await step(.25)
      }
      await page.evaluate(()=>new Promise(done=>{
        window.__hummer.render()
        requestAnimationFrame(()=>requestAnimationFrame(done))
      }))
      const overlap=await page.evaluate(({left,right,top,bottom,tracking})=>{
        const boxes=[]
        for(const id of ['#pad','#leap','#lateMove','#audio','#expand','#pause','.late-note','.late-board','.late-guide>div','#latePin']){
          const button=document.querySelector(id),r=button.getBoundingClientRect()
          if(tracking&&id==='#latePin'){
            if(!r.width||left&&r.left>innerWidth*.2||right&&r.right<innerWidth*.8)return 'missing bearing'
            if(r.left<left+7||r.right>innerWidth-right-7)return 'bearing at cutout'
          }
          if(!r.height)continue
          if(r.top<top||r.left<left||r.right>innerWidth-right||r.bottom>innerHeight-bottom)return id+' bounds'
          if(['#pad','#leap','#lateMove'].includes(id)&&(r.width<44||r.height<42))return id+' target too small'
          if(id[0]==='#'&&!button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))return id+' blocked'
          for(const [name,b] of boxes)if(r.left<b.right&&b.left<r.right&&r.top<b.bottom&&b.top<r.bottom)return id+' overlaps '+name
          boxes.push([id,r])
        }
        return ''
      },{...insets,tracking})
      if(tracking&&top+left+right)await proof('bearing-'+(left?'left':right?'right':'portrait'))
      assert.equal(overlap,'',width+'×'+height+' '+overlap)
    }
  }
  async function press(action){
    assert(await q('#lateMove').isVisible(),'Missing prompted action')
    assert.equal(await q('#lateMove').getAttribute('aria-keyshortcuts'),action)
    if(touch){
      if(action==='C'||action==='Space'&&(await q('.late-board b').textContent())==='0/8')await touchLayout()
      await click('#lateMove')
    }
    else await page.keyboard.press(action==='Space'?action:action.toLowerCase())
  }
  async function move({angle,distance}){
    const x=-Math.sin(angle),y=-Math.cos(angle)
    const duration=Math.min(.44,Math.max(.14,(distance-1.5)/5))
    if(touch){
      const box=await q('#pad').boundingBox()
      assert(box,'Missing touch pad')
      const point={x:box.x+box.width/2,y:box.y+box.height/2,id:1}
      const drag=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
      await drag('touchStart',point)
      await drag('touchMove',{...point,x:point.x+x*box.width*.32,y:point.y+y*box.width*.32})
      await q('#pad.held').waitFor()
      await step(duration)
      await drag('touchEnd')
    }else{
      const keys=[]
      if(Math.abs(x)>.38)keys.push(x<0?'a':'d')
      if(Math.abs(y)>.38)keys.push(y<0?'w':'s')
      for(const key of keys)await page.keyboard.down(key)
      await step(duration)
      for(const key of keys)await page.keyboard.up(key)
    }
    return step()
  }
  async function pause(before,visibility=false){
    if(visibility){
      // Headless Chromium keeps background tabs visible. Exercise both
      // browser visibility events without invoking any game handlers.
      await page.evaluate(()=>{
        for(const key of ['hidden','visibilityState'])
          Object.defineProperty(document,key,{configurable:true,value:key==='hidden'?true:'hidden'})
        document.dispatchEvent(new Event('visibilitychange'))
        delete document.hidden
        delete document.visibilityState
        document.dispatchEvent(new Event('visibilitychange'))
      })
    }else if(touch)await click('#pause')
    else await page.keyboard.press('Escape')
    await q('#panel.classPause').waitFor()
    assert.deepEqual(await step(4),{...before,paused:true},'Pause changed the round')
  }

  try{
    await page.goto(url.href)
    assert.equal(await q('#play small').textContent(),'Continue')
    await click('#late')
    await q('body[data-late] #lateMove').waitFor()
    await page.evaluate(()=>window.__hummer.manual())
    await fresh()
    if(touch)assert.deepEqual(await page.evaluate(()=>{
      const button=document.querySelector('#lateMove'),game=window.__hummer.game
      const jump=game.jump,presses=[]
      game.jump=held=>presses.push(held)
      button.setPointerCapture=()=>{}
      button.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1}))
      window.dispatchEvent(new Event('blur'))
      button.dispatchEvent(new PointerEvent('pointerdown',{pointerId:2}))
      button.dispatchEvent(new PointerEvent('pointercancel',{pointerId:2}))
      delete button.setPointerCapture
      game.jump=jump
      return presses
    }),[true,true])
    await proof('opening')
    await press('Space')
    const request=await step(1.35)
    assert.equal(request.shortcut,'C')
    assert.match(await q('#lateMove').innerText(),/Sit/)
    assert(request.started&&request.time>1)
    await pause(request,true)
    await command('close')
    assert.deepEqual(await step(),request,'Resume lost the portrait request')
    await press('C')
    const paid=await step(.87)
    assert.equal(paid.count,2)
    assert.equal(await q('#latePin').isVisible(),false,'Next pin covers the reacting student')
    await proof('shutter')
    const first=await step(.13)
    assert.equal(first.count,2)
    assert.match(await q('.late-guide div').innerText(),touch?/Tap the (marker|arrow)/:/Press X/)
    await step(2)
    assert.match(await q('.late-note').innerText(),/run and hold Jump for a flying shot|face the students/)
    await proof('second-pair')
    await touchLayout(true)
    await pause(await step())
    await saved()
    await command('retry')
    let state=await fresh()
    await saved()
    await press('Space')
    const asking=await step(1.25)
    assert.equal(asking.shortcut,'C')
    const expired=await step(5.7)
    assert.notEqual(expired.shortcut,'C','Expired sit prompt still active')
    assert.equal(expired.count,0)
    await pause(expired)
    await command('retry')
    state=await fresh()

    const actions=[]
    for(let n=0;n<100&&state.count<8&&!state.done;n++){
      if(!state.shortcut||state.shortcut==='Space'&&state.distance>2.2){
        state=await move(state)
        continue
      }
      const action=state.shortcut,before=state.count
      actions.push(action)
      await press(action)
      if(action==='Space'){
        state=await step(1.35)
        if(!state.count)await proof('request')
      }else{
        for(let j=0;j<18&&state.count===before&&!state.done;j++)state=await step(.22)
        assert(state.count>before,'No photo for '+action)
        assert.equal(state.total,state.count+'/8')
      }
    }
    assert.equal(state.count,8,JSON.stringify({actions,state}))
    const best={count:8,ticks:Math.round(state.finish*10)}
    assert(best.ticks>0&&best.ticks<=450)
    await step(1.3)
    await q('#panel.classResult').waitFor()
    assert.equal(await q('#panel-name').textContent(),'8 late to class.')
    assert.equal(await q('.late-caption span').textContent(),(best.ticks/10).toFixed(1)+'s')
    await q('.late-photo [role="img"]').waitFor()
    await readyCards()
    await saved(best)
    await proof('result')

    await command('retry')
    await fresh()
    await press('Space')
    const timeout=await step(46)
    assert.deepEqual([timeout.done,timeout.count,timeout.time,timeout.clock],[true,0,45,'0:00'])
    await q('#panel.classResult').waitFor()
    assert.equal(await q('#panel-name').textContent(),'0 late to class.')
    await saved(best)
    await command('home')
    await q('#late').waitFor()
    assert.equal(await q('#late .record').textContent(),'Best '+(best.ticks/10).toFixed(1)+'s')
    assert.equal(await q('#play small').textContent(),'Continue')
    await saved(best)
    // Both exits should leave the timed round and open the player's actual
    // walk, in the requested mode, even when its last setting was different.
    for(const commandName of ['adventure','roam']){
      await click('#late')
      await fresh()
      await press('Space')
      await step(46)
      await q('#panel.classResult').waitFor()
      await command(commandName)
      await q('#roam[aria-pressed='+(commandName==='roam')+']').waitFor()
      assert.equal(await q('#quest').isVisible(),commandName==='adventure')
      assert.equal(await q('#lateMove').isVisible(),false)
      assert.deepEqual(await page.evaluate(()=>__hummer.quest.state.friends),[0,1])
      assert.equal(await page.evaluate(()=>__hummer.quest.state.purse.coins),83)
      assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('hummer.late.v1'))),best)
      await click('#pause')
      await command('home')
      await q('#late').waitFor()
    }
    // Even when the GPU disappears just before the bell, both local
    // keepsake formats should be available using the fallback artwork.
    if(touch){
      await click('#late')
      await fresh()
      await click('#lateMove')
      await step(44)
      await page.evaluate(()=>window.__hummer.renderer.forceContextLoss())
      await step(2)
      await q('#panel.classResult .late-photo.missing').waitFor()
      assert.equal(await q('.late-photo canvas').count(),0)
      await readyCards()
    }
    assert.deepEqual(errors,[])
    console.log(name,actions.join(' '),best.ticks/10,'s. Pauses, both restarts, timeout, best and journal passed.')
  }catch(error){
    console.error(name,errors,await step().catch(()=>null))
    if(out)await page.screenshot({path:join(out,name+'-failure.png')})
    throw error
  }finally{await page.close()}
}
try{
  await play(true)
  await play(false)
}finally{await browser.close()}
