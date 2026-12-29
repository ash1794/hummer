// Exercise the release with real input. The evidence needs visual review.
// node tests/unity-play.mjs <url or portable folder> <run name> [desktop|touch|webkit]
import { chromium, webkit, devices } from 'playwright'
import { join } from 'node:path'
import sharp from 'sharp'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import {controls} from './studio/touch-layout.mjs'
import { verifyExchange, verifyPhotoSounds } from './studio/unity-sound.mjs'
import { steerAndPose, verifyTouchPortrait } from './studio/unity-touch.mjs'
import { desktopFrame, verifyDesktop, verifyExposure, verifyPhoto } from './studio/unity-visuals.mjs'
import { servePackage } from './unity-host.mjs'

const [target,name,mode='desktop']=process.argv.slice(2)
assert(target && name && /^[a-z0-9-]+$/i.test(name))
assert(['desktop','touch','webkit'].includes(mode))
const out=join('checks/engine',name)
mkdirSync(out,{recursive:true})
const hosted=/^https?:/.test(target)?null:await servePackage(target)
const url=hosted?.url||target
const errors=[],log=[],downloads=[]
const mobile=mode!=='desktop',ios=mode==='webkit'
const viewport=ios?{width:375,height:812}:mobile?{width:390,height:750}:{width:1152,height:740}
const origin=new URL(url).origin
const audioHistory={},frames={}
let browser
try {
  browser=ios?await webkit.launch():await chromium.launch({channel:(process.env.CHROME_CHANNEL??'chrome')||undefined,args:['--mute-audio']})
  const device=ios?devices['iPhone 13']:devices['Pixel 7']
  const page=await browser.newPage({
    ...mobile?device:{},viewport,screen:viewport,deviceScaleFactor:mobile?2.75:1,acceptDownloads:true
  })
  await page.route('**/*',route=>{
    const requested=new URL(route.request().url())
    if(requested.origin===origin)return route.continue()
    errors.push('Unexpected network destination '+requested.origin)
    return route.abort()
  })
  page.on('console',msg=>{
    const entry=msg.text().slice(0,1200)
    log.push(msg.type()+' '+entry)
    if(msg.type()==='error'||/Exception:|Shader error|Failed to load|ERROR:/.test(entry))errors.push(entry)
  })
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname)})
  page.on('download',d=>downloads.push(d.suggestedFilename()))
  page.on('pageerror',e=>errors.push(e.message))
  page.on('dialog',async d=>{errors.push(d.message().slice(0,140));await d.dismiss()})
  await page.addInitScript(()=>{
    // The release smoke test must not add artificial visits to the live site.
    if(location.origin==='https://hummer.ash1794.me')localStorage.setItem('plausible_ignore','true')
    window.fullscreenCalls=0
    const fullscreen=Element.prototype.requestFullscreen
    if(fullscreen)Element.prototype.requestFullscreen=function(...args){
      window.fullscreenCalls++
      return fullscreen.apply(this,args)
    }
    window.audioProof=0
    window.photoCues=[]
    window.fieldCues=[]
    const scheduled=new WeakMap()
    window.audioBeds={created:[],played:{}}
    const create=BaseAudioContext.prototype.createBuffer
    BaseAudioContext.prototype.createBuffer=function(channels,length,rate){
      if(length/rate>3)window.audioBeds.created.push(length/rate)
      return create.apply(this,arguments)
    }
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      const data=this.buffer?.getChannelData(0)
      if(data?.some(x=>Math.abs(x)>.0001)){
        window.audioProof++
        const ms=Math.round(this.buffer.duration*1000)
        if(ms<1600){
          const at=this.context.currentTime
          if(!scheduled.has(this.buffer)||at-scheduled.get(this.buffer)>.03){
            if([235,245,290].includes(ms))window.photoCues.push({ms,at})
            if(ms===245)window.dispatchEvent(new Event('test-photo-shutter'))
            window.fieldCues.push({ms,at})
            scheduled.set(this.buffer,at)
          }
        }
      }
      if(this.buffer?.duration>3 && data?.some(x=>Math.abs(x)>.0001)){
        const seconds=Math.round(this.buffer.duration*1000)
        let step=0,gap=0
        for(let i=0;i<this.buffer.numberOfChannels;i++){
          const c=this.buffer.getChannelData(i)
          let a=0,b=0
          while(a<c.length && Math.abs(c[a])<1e-5)a++
          while(b<c.length && Math.abs(c[c.length-1-b])<1e-5)b++
          step=Math.max(step,Math.abs(c[0]-c[c.length-1]))
          gap=Math.max(gap,(a+b)/this.buffer.sampleRate)
        }
        window.audioBeds.played[seconds]={step,gap}
      }
      return start.apply(this,args)
    }
  })
  await page.goto(url,{waitUntil:'domcontentloaded'})
  const frame=hosted?page.frameLocator('iframe'):page
  const canvas=frame.locator('#unity-canvas')
  const ready=async()=>{
    await canvas.waitFor({state:'visible'})
    await frame.locator('#unity-loading-container').waitFor({state:'hidden',timeout:95000})
  }
  const checkMode=async label=>{
    const [audio,beds]=await canvas.evaluate(()=>[window.audioProof,window.audioBeds])
    assert(audio>0,'No non-silent sound scheduled')
    assert.deepEqual(beds.created,[],'Long source PCM copied into a second runtime buffer')
    for(const ms of [26650,47988]){
      const key=Object.keys(beds.played).find(k=>Math.abs(Number(k)-ms)<100)
      assert(key,'Missing decoded ambience at '+ms+' ms')
    }
    for(const {step,gap} of Object.values(beds.played))
      assert(step<.05 && gap<.005,'Discontinuous or padded ambient loop')
    audioHistory[label]={audio,beds}
    if(label==='class'){
      const cues=await canvas.evaluate(()=>window.photoCues)
      audioHistory[label].cues=verifyPhotoSounds(cues,ios?1:2)
    }
    if(hosted){
      const portal=await canvas.evaluate(()=>({
        hosted:document.querySelector('meta[name="hummer-portal"]')?.content,
        payment:!!document.querySelector('meta[name="hummer-india"]'),
        stats:!!(document.querySelector('#hummer-stats')||window.plausible||window.hummerEvent),
        fullscreen:window.fullscreenCalls
      }))
      assert.deepEqual(portal,{hosted:'1',payment:false,stats:false,fullscreen:0},label+' portal isolation')
    }
  }
  const wait=ms=>page.waitForTimeout(ms)
  const shot=async (label,ms=550)=>{
    await wait(ms)
    const picture=await page.screenshot({path:join(out,label+'.png'),scale:'css'})
    if(!mobile)frames[label]=await desktopFrame(picture)
    return picture
  }
  const key=async (k,ms=120)=>{await page.keyboard.down(k);await wait(ms);await page.keyboard.up(k)}
  await ready()
  // The loader used to report readiness about 2.8 s before the menu
  // appeared. Test the actual pixels in both the embed and the stand-alone page.
  const loaderClosed=performance.now()
  await shot('home',390)
  const homeMs=Math.round(performance.now()-loaderClosed)
  const pixels=await sharp(join(out,'home.png')).resize(128).removeAlpha().raw().toBuffer()
  let warm=0
  for(let i=0;i<pixels.length;i+=3)
    if(pixels[i]>126 && pixels[i]>pixels[i+2]+25)warm++
  const coverPercent=Math.round(300*warm/pixels.length)
  assert(coverPercent>=6,'The loader vanished before the title was visible')
  const dims=await canvas.evaluate(c=>[c.width,c.height])
  const [bx,by]=dims
  const scale=Math.max(.54,Math.min(Math.max(1,by/878),bx/356,by/508))
  const w=bx/scale,h=by/scale
  const tap=async(x,y)=>{
    const px=Math.round(x*viewport.width/w),py=Math.round(y*viewport.height/h)
    if(mobile)await page.touchscreen.tap(px,py)
    else await page.mouse.click(px,py,{delay:95})
    await wait(230)
  }
  if(mobile){
    await tap(w*.44,h*.62)
  } else {
    await tap(16,120)
    await key('h');await shot('meet',1900)
    await key('2');await shot('profile',1200)
    await key('Escape');await wait(750)
    await key('a')
  }
  await shot('adventure',1900)
  if(mobile)await tap(w-52,87)
  else {await key('x');await key('e');await wait(320);await key('v')}
  await shot('preview',450)
  if(!mobile){await key('1');await shot('face',1220)}
  const snap=async()=>{if(mobile)await tap(w/2,h-54);else await key('Space');await wait(680)}
  await snap()
  await shot('confirm',90)
  assert.equal(downloads.length,0,'photo downloaded before confirmation')
  await tap(w/2-64,h-43)
  await shot('retake',220)
  assert.equal(downloads.length,0,'retake triggered a download')
  await snap()
  const [file]=await Promise.all([page.waitForEvent('download',{timeout:9000}),tap(w/2+64,h-43)])
  const path=join(out,'save.jpg')
  await file.saveAs(path)
  const data=readFileSync(path)
  assert(data.length>9000 && data[0]===255 && data[1]===216 && data.at(-2)===255 && data.at(-1)===217)
  assert.equal(downloads.length,1,'duplicate photo export')
  const photo=await verifyPhoto(data,dims)
  await shot('saved')
  if(hosted&&!mobile)await key('F11')
  await checkMode('adventure')
  assert.deepEqual(await canvas.evaluate(()=>window.photoCues.map(c=>c.ms)),[245,245],
    'Take and retake each get one shutter. Preview and save must stay quiet.')
  if(!mobile){
    await page.reload({waitUntil:'domcontentloaded'})
    await ready();await wait(1400);await tap(16,120)
    await key('o');await shot('free-roam',1600)
    await key('g');await shot('groom',950)
    await key('g')
    const before=await canvas.evaluate(()=>window.fieldCues.filter(c=>c.ms===174).length)
    assert(before>=1,'No brush on the first visible lick')
    await wait(640)
    assert.equal(await canvas.evaluate(()=>window.fieldCues.filter(c=>c.ms===174).length),before,
      'Another lick played after cancelling the wash')
    await checkMode('roam')
    // The same stop on the lawn is a conversation in Free roam and an
    // invitation in Adventure. A second caller must survive a long meow.
    await key('w',1600)
    await wait(230)
    const exchange=async invited=>{
      await canvas.evaluate(()=>{window.fieldCues.length=0})
      await key('e')
      await wait(2080)
      return verifyExchange(await canvas.evaluate(()=>window.fieldCues),invited)
    }
    audioHistory.roam.exchanges=[await exchange(false)]
    await key('o')
    await wait(450)
    audioHistory.roam.exchanges.push(await exchange(true))
    await page.reload({waitUntil:'domcontentloaded'})
    await ready();await wait(1400);await tap(16,120)
    await key('t');await shot('lane',1800)
    await key('Space');await shot('hop',310)
    // No pose key. The live print precedes a held frame and the move cue.
    const live=await shot('phone-wait',745)
    const print=await shot('first-pair',1610)
    const frozen=await shot('frozen-print',380)
    await verifyExposure(live,print,frozen)
    await assert.rejects(verifyExposure(live,live,live),/never changed/)
    await assert.rejects(verifyExposure(live,print,live),/kept changing/)
    await page.keyboard.down('Space');await shot('hold',2090)
    await page.keyboard.up('Space');await shot('leap',330)
    await wait(1000);await key('Tab');await shot('pause')
    // The second landing belongs to the player. Repeating the automatic
    // Sit should cue Lounge, never take the photograph or eat the request.
    await key('Tab');await wait(240)
    await key('w',2520);await wait(310)
    await key('Space');await wait(820)
    await key('c');await shot('wrong-sit',930)
    verifyPhotoSounds(await canvas.evaluate(()=>window.photoCues),'waiting')
    await key('r')
    const settling=await shot('lounge-live',335)
    const lounge=await shot('lounge-print',820)
    const held=await shot('lounge-held',350)
    await verifyExposure(settling,lounge,held)
  }
  let thumbs
  if(mobile){
    await page.reload({waitUntil:'domcontentloaded'})
    await ready();await wait(1400)
    await tap(w*.44,h*.707)
    const lane=await shot('thumbs-lane',1700)
    await assert.rejects(verifyTouchPortrait(lane),/Missing opening portrait/)
    if(ios){
      await tap(...controls(w,h).jump)
      // The live print appears before the shutter. At a fixed 2570 ms
      // a busy WebKit run captured "Wait for it" and 0/8. Synchronize on
      // the real audio edge, then check the image and exact cue sequence.
      const started=performance.now()
      await canvas.evaluate(()=>new Promise((resolve,reject)=>{
        if(window.photoCues.some(c=>c.ms===245)){resolve();return}
        const timer=setTimeout(()=>reject(Error('No opening shutter within 3.5 s')),3500)
        window.addEventListener('test-photo-shutter',()=>{clearTimeout(timer);resolve()},{once:true})
      }))
      const shutterMs=Math.round(performance.now()-started)
      const image=await shot('thumbs-print',365)
      thumbs={paper:await verifyTouchPortrait(image),shutterMs}
    }else thumbs=await steerAndPose(page,canvas,shot,w,h)
  }
  await checkMode('class')
  const {audio,beds}=audioHistory[mobile?'adventure':'class']
  const proof={mode,profile:hosted?.profile||'site',unity:hosted?.unity,bytes:hosted?.total,homeMs,coverPercent,dims,audio,beds,audioHistory,frames,thumbs,photo,downloads,jpeg:data.length,errors}
  writeFileSync(join(out,'results.json'),JSON.stringify(proof,null,2))
  console.log(mode,proof.profile,proof.unity||'',{homeMs,coverPercent,dims,audio,photo,downloads,errors})
  if(!mobile){
    verifyDesktop(frames)
    // A screenshot with working pixels from the previous state cannot pass
    // as a new action. Also catches overly permissive visual thresholds.
    for(const [after,before] of [['profile','meet'],['groom','free-roam'],['hop','lane'],
      ['first-pair','hop'],['leap','hold'],['pause','leap'],['lounge-live','wrong-sit'],
      ['lounge-print','wrong-sit']]){
      assert.throws(()=>verifyDesktop({...frames,[after]:frames[before]}),assert.AssertionError,
        'The display check accepted stale pixels for '+after)
    }
  }
  assert.deepEqual(errors,[])
} catch(error) {
  const page=browser?.contexts()[0]?.pages()[0]
  if(page)await page.screenshot({path:join(out,'error.png'),scale:'css'}).catch(()=>{})
  console.error(errors.slice(0,4))
  throw error
} finally {
  writeFileSync(join(out,'browser.log'),log.join('\n'))
  await browser?.close()
  hosted?.close()
}
