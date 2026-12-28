// node tests/startup.mjs [loopback production preview URL]
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {chromium} from 'playwright'

const origin=new URL(process.argv[2]||'http://127.0.0.1:4173/')
assert.ok(['127.0.0.1','localhost','[::1]'].includes(origin.hostname)&&origin.href===origin.origin+'/')
const out='checks/startup/'
mkdirSync(out,{recursive:true})
const completed=JSON.stringify({version:1,physical:true,friends:[0,1,2,3,4],finished:true,purse:{best:108,coins:260}})
const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']})
async function test(mode){
  const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844},
    serviceWorkers:'block',reducedMotion:'reduce'})
  const page=await context.newPage()
  const errors=[],files=[]
  let fail=mode==='failed'
  page.on('pageerror',e=>errors.push(e.message))
  await context.routeWebSocket('**/*',()=>errors.push('Unexpected socket'))
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin.origin||req.method()!=='GET'){
      errors.push('Unexpected destination or method')
      return route.abort()
    }
    files.push(url.pathname)
    if(fail&&url.pathname.endsWith('.glb')){
      fail=false
      return route.abort()
    }
    return route.continue()
  })
  await page.addInitScript(({mode,completed})=>{
    if(mode==='saved'||mode==='challenge')localStorage.setItem('hummer.campus.v1',completed)
    if(!['saved','studio','new','challenge','roam','damaged','oversize'].includes(mode))return
    const native=window.fetch
    // Progress uses decoded GLB bytes, regardless of compressed Content-Length.
    window.fetch=async(input,init)=>{
      const response=await native(input,init)
      if(!response.url.endsWith('.glb')||window.resumeBody)return response
      if(mode==='damaged'){
        // An immutable HTTP cache replays its bad copy until a fresh fetch.
        if(init.cache==='reload')return response
        const bytes=new Uint8Array(await response.arrayBuffer())
        bytes[bytes.length-1]^=1
        return new Response(bytes)
      }
      const data=new Uint8Array(await response.arrayBuffer())
      if(mode==='oversize'){
        if(init.cache==='reload')return new Response(data)
        return new Response(new ReadableStream({
          start(controller){
            controller.enqueue(data)
            controller.enqueue(new Uint8Array(64))
          },
          cancel(reason){window.cancelled=reason?.message}
        }))
      }
      let split=Math.ceil(data.length/(mode==='studio'?50:4))
      return new Response(new ReadableStream({
        start(controller){
          controller.enqueue(data.subarray(0,split))
          window.failBody=()=>controller.error(new Error('Interrupted transfer'))
          window.trickle=()=>{controller.enqueue(data.subarray(split,split+1));split++}
          window.resumeBody=()=>{
            controller.enqueue(data.subarray(split))
            if(mode==='studio')window.finishBody=()=>controller.close()
            else controller.close()
          }
        },
        cancel(){window.cancelled=true}
      }),{headers:{'Content-Encoding':'gzip','Content-Length':String(Math.ceil(data.length/2))}})
    }
  },{mode,completed})
  const shot=name=>page.screenshot({path:out+name+'.png',animations:'disabled'})
  const studio=mode==='studio',challenge=mode==='challenge',roam=mode==='roam',loader=page.locator('#loading')
  await page.goto(origin.href+(challenge?'#beat=108':''))
  await page.waitForSelector('#play')
  assert(!files.some(s=>/\.glb$|\/(game-|world-|studio-|coat-atlas-)/.test(s)))
  assert.equal(await page.evaluate(()=>'__hummer' in window),false,'Use a production preview')
  if(mode==='offline')await context.setOffline(true)
  await page.tap(studio?'#meet':challenge?'#beat':roam?'#roamStart':'#play')
  if(mode==='offline'||mode==='failed'||mode==='damaged'||mode==='oversize'){
    await page.waitForSelector('#panel.error')
    if(mode==='oversize')assert.equal(await page.evaluate(()=>window.cancelled),'Unexpected coat size')
    assert(await loader.isHidden())
    if(mode==='offline'){
      assert.match(await page.locator('#panel').textContent(),/offline/)
      await shot('offline')
      await context.setOffline(false)
    }
    await page.tap('[data-command=retry]')
  }else{
    const pct=studio?2:25
    await page.waitForFunction(pct=>document.querySelector('#loading progress')?.value===pct,pct)
    const title=studio?'Meet Hummer':challenge?'Beat 108 pts':roam?'Free roam':mode==='saved'?'Welcome back':'Adventure'
    assert(await page.getByRole('dialog',{name:title}).isVisible())
    assert(await page.getByRole('progressbar',{name:'Loading Hummer’s coat'}).isVisible())
    assert.equal(await loader.locator('b').textContent(),pct+'%')
    assert(await page.evaluate(()=>document.querySelector('#home').inert&&document.activeElement.id==='loading'))
    await page.waitForFunction(studio=>performance.getEntriesByType('resource').some(r=>
      r.name.includes(studio?'/studio-':'/world-')),studio)
    assert.equal(files.some(s=>s.includes(studio?'/world-':'/studio-')),false)
    assert(files.some(s=>s.includes('/coat-atlas-')))
    await shot(mode)
    if(mode==='saved'){
      for(const [width,height] of [[320,568],[568,320]]){
        await page.setViewportSize({width,height})
        const b=await loader.locator('.load-card').boundingBox()
        assert(b.x>=0&&b.y>=0&&b.x+b.width<=width&&b.y+b.height<=height)
        await shot('loading-'+width)
      }
      await page.waitForFunction(()=>document.querySelector('#loading small').textContent.includes('Still waiting'))
      await shot('delayed')
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(()=>document.activeElement.id),'load-back')
      await page.keyboard.press('Escape')
      await loader.waitFor({state:'hidden'})
      assert.equal(await page.evaluate(()=>document.activeElement.id),'play')
      assert.equal(await page.evaluate(()=>localStorage.getItem('hummer.campus.v1')),completed)
      assert.equal(await page.evaluate(()=>window.cancelled),true,'Abandoned stream left open')
      await page.setViewportSize({width:390,height:844})
      await page.tap('#play')
    }else if(studio){
      const back=loader.locator('button')
      const initial=await back.boundingBox()
      await page.waitForFunction(()=>document.querySelector('#loading small').textContent.includes('Still waiting'))
      assert.equal(await loader.locator('b').textContent(),'2%')
      assert.deepEqual(await back.boundingBox(),initial)
      await page.evaluate(()=>window.trickle())
      await page.waitForFunction(()=>!document.querySelector('#loading small').textContent,null,{timeout:1500})
      assert.equal(await loader.locator('b').textContent(),'2%')
      await page.evaluate(()=>window.resumeBody())
      // The last bytes are here, even if stream closure arrives later.
      await page.waitForFunction(()=>!document.querySelector('#loading progress').hasAttribute('value'),null,{timeout:1500})
      assert.equal(await loader.locator('small').textContent(),'')
      assert.equal(await loader.locator('b').textContent(),'')
      await page.evaluate(()=>window.finishBody())
    }else if(roam){
      await page.tap('#load-back')
      await loader.waitFor({state:'hidden'})
      assert.equal(await page.evaluate(()=>document.activeElement.id),'roamStart')
      assert.equal(await page.evaluate(()=>localStorage.getItem('hummer.roam')),null)
      assert.equal(await page.evaluate(()=>window.cancelled),true,'Abandoned stream left open')
      await page.tap('#roamStart')
    }else if(challenge){
      // The target that started the attempt survives a failed transfer, even
      // if another invitation arrives in the fragment before Try again.
      await page.evaluate(()=>{location.hash='#beat=42';window.failBody()})
      await page.waitForSelector('#panel.error')
      await page.tap('[data-command=retry]')
    }else await page.evaluate(()=>window.resumeBody())
  }
  await page.waitForSelector(studio?'#studio':'#hud')
  assert(await loader.isHidden())
  assert.equal(await page.evaluate(()=>document.querySelector('#home').inert),false)
  if(roam){
    assert.equal(await page.locator('#roam').getAttribute('aria-pressed'),'true')
    assert(await page.locator('#quest').isHidden())
  }
  if(mode==='saved')assert.equal(await page.locator('#task').textContent(),'Explore campus')
  if(challenge){
    assert.equal(await page.locator('#lineTarget b').textContent(),'108')
    await page.tap('#pause')
    await page.tap('[data-command=home]')
    assert.equal(await page.evaluate(()=>localStorage.getItem('hummer.campus.v1')),completed)
    await page.tap('#play')
    await page.waitForSelector('#hud')
    assert.equal(await page.locator('#task').textContent(),'Explore campus')
    assert(await page.locator('#lineTarget').isHidden())
  }
  assert.deepEqual(errors,[])
  await context.close()
  console.log(mode,'passed')
}
async function stalledRound(warm){
  const context=await browser.newContext({viewport:{width:375,height:667},hasTouch:true,isMobile:true,serviceWorkers:'block'})
  const page=await context.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  let resume,started=false
  const gate=new Promise(resolve=>resume=resolve)
  try{
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url())
      if(url.origin!==origin.origin)throw Error('Unexpected external request')
      if(/\/class-round-[\w-]+\.js$/.test(url.pathname)){
        started=true
        await gate
      }
      await route.continue()
    })
    await page.goto(origin.href+'#late=4')
    if(warm){
      await page.tap('#play')
      await page.tap('#pause')
      await page.tap('#panel [data-command=home]')
      await page.waitForSelector('#late')
      assert(!started,'The adventure should not fetch the class round')
    }
    const request=page.waitForRequest(r=>r.url().includes('/class-round-'))
    await page.tap('#late')
    await request
    await page.waitForSelector('#loading')
    if(!warm)await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.endsWith('.glb')))
    const back=page.locator('#load-back')
    assert(await back.isVisible()&&await back.isEnabled(),'Cannot cancel class setup')
    if(warm)await page.keyboard.press('Escape')
    else await back.tap()
    await page.waitForSelector('#loading',{state:'hidden'})
    assert.equal(await page.evaluate(()=>document.activeElement.id),'late')
    resume()
    await page.tap('#late')
    await page.waitForSelector('#lateMove')
    assert.equal(await page.locator('.late-board time').textContent(),'0:45')
    assert.deepEqual(errors,[])
    console.log('Cancellable class import after',warm?'adventure':'cold start','passed')
  }finally{resume();await context.close()}
}
try{
  for(const mode of ['oversize','new','saved','roam','studio','challenge','offline','failed','damaged'])await test(mode)
  await stalledRound(false)
  await stalledRound(true)
}
finally{await browser.close()}
