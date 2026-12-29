// Local export only. Exercise the same controls as a player and check what
// Unity actually persisted in the isolated browser, without a debug player.
import {chromium,webkit,devices} from 'playwright'
import assert from 'node:assert/strict'
import {controls} from './studio/touch-layout.mjs'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {serveSite} from './unity-host.mjs'
const [site,name,mode='desktop',tour,previous]=process.argv.slice(2)
assert(tour===undefined||['tour','practice','upgrade','campus'].includes(tour))
assert(!tour||mode==='desktop'||(['tour','practice'].includes(tour)&&mode==='touch'))
if(tour==='upgrade')assert(previous,'Specify the old packaged site for this run')
assert(site&&/^[a-z0-9-]+$/i.test(name)&&['desktop','touch','webkit'].includes(mode))
const mobile=mode!=='desktop',ios=mode==='webkit'
const viewport=mobile?{width:390,height:756}:{width:1280,height:774}
const out=join('checks/engine',name)
mkdirSync(out,{recursive:true})
let host=await serveSite(tour==='upgrade'?previous:site)
let browser,page
const errors=[],steps=[]
try {
  browser=ios?await webkit.launch():await chromium.launch({channel:(process.env.CHROME_CHANNEL??'chrome')||undefined,args:['--mute-audio']})
  page=await browser.newPage({...(mobile?devices[ios?'iPhone 13':'Pixel 7']:{}),viewport,screen:viewport,deviceScaleFactor:mobile?2.75:1})
  await page.route('**/*',route=>{
    const origin=new URL(route.request().url()).origin
    if(origin===host.origin)return route.continue()
    errors.push('Unexpected origin '+origin)
    return route.abort()
  })
  page.on('console',entry=>{
    if(entry.type()==='error'||/Exception:|ERROR:|Shader error|Failed to load/.test(entry.text()))errors.push(entry.text().slice(0,180))
  })
  page.on('pageerror',err=>errors.push(err.message.slice(0,180)))
  // The 290 ms settle is unique to planted paws in this scene. Count
  // non-silent playback rather than interpreting a button tap as a pin.
  await page.addInitScript(()=>{
    window.footSounds=[]
    const scheduled=new WeakMap()
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      const buffer=this.buffer
      const ms=Math.round((buffer?.duration||0)*1000)
      if((ms===174||ms===290)&&buffer.getChannelData(0).some(x=>Math.abs(x)>.0001)){
        const at=this.context.currentTime
        if(!scheduled.has(buffer)||at-scheduled.get(buffer)>.03)window.footSounds.push({ms,at})
        scheduled.set(buffer,at)
      }
      return start.apply(this,args)
    }
  })
  const sounds=()=>page.evaluate(()=>window.footSounds)
  const wait=t=>page.waitForTimeout(t)
  const shot=async label=>page.screenshot({path:join(out,label+'.png'),scale:'css'})
  const key=async (k,t=100)=>{await page.keyboard.down(k);await wait(t);await page.keyboard.up(k)}
  let w,h
  async function tap(x,y){
    const px=Math.round(x*viewport.width/w),py=Math.round(y*viewport.height/h)
    if(mobile)await page.touchscreen.tap(px,py)
    else await page.mouse.click(px,py,{delay:95})
    await wait(115)
  }
  const ready=async()=>{
    await page.goto(host.url,{waitUntil:'domcontentloaded'})
    const canvas=page.locator('#unity-canvas')
    await canvas.waitFor({state:'visible'})
    await page.locator('#unity-loading-container').waitFor({state:'hidden',timeout:95000})
    await wait(700)
    const [width,height]=await canvas.evaluate(e=>[e.width,e.height])
    const s=Math.max(.54,Math.min(Math.max(1,height/878),width/356,height/508))
    w=width/s;h=height/s
    if(mobile)await tap(w*.45,h*.80)
    else{await tap(12,147);await key('o')}
    await wait(1800)
  }
  // Read just the JSON record in this test's new origin. Leave storage
  // creation, byte layout, every write and the reload to Unity.
  const snapshot=()=>page.evaluate(async()=>{
    const req=r=>new Promise((ok,fail)=>{
      r.onsuccess=()=>ok(r.result)
      r.onerror=()=>fail(r.error)
    })
    const db=await req(indexedDB.open('/idbfs'))
    try{
      const store=()=>db.transaction('FILE_DATA').objectStore('FILE_DATA')
      const path=(await req(store().getAllKeys())).find(k=>k.endsWith('/PlayerPrefs'))
      if(!path)return null
      const data=new TextDecoder().decode((await req(store().get(path))).contents).replaceAll('\u0000','')
      const start=data.indexOf('{"version":1,')
      if(start<0)return null
      let depth=0
      for(let i=start;i<data.length;i++){
        if(data[i]==='{')depth++
        if(data[i]==='}'&&--depth===0)return JSON.parse(data.slice(start,i+1))
      }
      return null
    }finally{db.close()}
  })
  const until=async(test,note,timeout=2500)=>{
    const start=Date.now()
    let value
    do{
      value=await snapshot()
      if(value&&test(value))return value
      await wait(105)
    }while(Date.now()-start<timeout)
    throw new Error(note+' '+JSON.stringify(value?.leaves))
  }
  const record=(stage,game)=>{
    const receipt={stage,coins:game.purse.coins,...game.leaves}
    steps.push(receipt)
    console.log(stage,receipt.pins?.join('')??'legacy',receipt.coins)
  }
  const trails=async()=>{if(mobile)await tap(160,97);else await key('n');await wait(230)}
  const aim=async()=>{if(mobile)await tap(121,48);else await key('x');await wait(535)}
  const pounce=async()=>{if(mobile)await tap(...controls(w,h).action.pounce);else await key('f');await wait(633)}
  if(tour==='upgrade'){
    const {migrate}=await import('./studio/leaf-upgrade.mjs')
    await migrate({page,key,ready,wait,shot,snapshot,until,record,replace:async()=>{
      // Preserve the security origin. Both pages and the entire save
      // belong to this disposable browser, never the production domain.
      const {origin,id}=host
      await page.goto('about:blank')
      host.close()
      host=await serveSite(site,{port:Number(new URL(origin).port)})
      assert.equal(origin,host.origin)
      assert.notEqual(host.id,id,'must compare two different players')
      steps.push({prior:id,current:host.id})
    }})
  }else await play()
  assert.deepEqual(errors,[])
  console.log('Verified',mode,host.id)
  async function play(){
    await ready()
    await shot('opening')
    for(let i=1;i<=3;i++){
      if(i>1){await wait(i===2?1150:1450);await aim()}
      await pounce()
      const saved=await until(g=>g.leaves.pins[0]===i,'Landing '+i+' never saved')
      assert.equal(saved.purse.coins,i*5,'a pounce paid a second source')
      assert.equal(saved.leaves.known,i===3?1:0)
      record('pin-'+i,saved)
      await shot('pin-'+i)
    }
    const feedback=await sounds()
    assert.equal(feedback.filter(c=>c.ms===290).length,3,'missing contact audio or duplicate pin')
    assert(feedback.filter(c=>c.ms===174).length>=3,'missing leaf rustle')
    await trails();await shot('choices')
    const hh=Math.min(660,h-34)
    const half=(Math.min(580,w-36)-(w<431?24:42)+7)/4
    await tap(w/2-half,h/2+hh*.431)
    await wait(1150)
    await shot('practice')
    if(tour==='practice'){
      const {practise}=await import('./studio/leaf-practice.mjs')
      steps.push(await practise({page,aim,pounce,key,wait,shot,snapshot,sounds,mobile,tap,w,h}))
    }else{
      await aim()
      await pounce()
    }
    await trails()
    await tap(w/2-half,h/2+hh*.431)
    await wait(540)
    if(mobile)await tap(w-46,37)
    else await key('Escape')
    await wait(445)
    const afterPractice=await snapshot()
    assert.equal(afterPractice.purse.coins,15)
    assert.deepEqual(afterPractice.leaves,{
      follow:6,known:1,last:0,best:0,outings:0,turned:0,pins:[3,0,0,0,0,0]})
    record('practice',afterPractice)
    await ready()
    await trails();await shot('resume')
    const continued=await snapshot()
    assert.deepEqual(continued.leaves,afterPractice.leaves)
    assert.equal(continued.purse.coins,15)
    record('resumed',continued)
    if(mobile)await tap(w-80,h/2-hh*.44)
    else await trails()
    if(tour==='tour'||tour==='campus'){
      const {run}=await import('./studio/leaf-tour.mjs')
      await run({page,aim,pounce,key,wait,shot,trails,tap,snapshot,until,record,w,h,mobile,ready,goal:tour==='campus'?6:3})
    }
  }
} catch(err){
  await page?.screenshot({path:join(out,'failure.png'),scale:'css'}).catch(()=>{})
  throw err
} finally{
  writeFileSync(join(out,'evidence.json'),JSON.stringify({build:host.id,mode,errors,steps},null,2)+'\n')
  await browser?.close()
  host.close()
}
