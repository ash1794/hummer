// node tests/scorecard.mjs [local game URL]
// Isolated profiles only. No system clipboard, share sheet or remote services.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,statSync} from 'node:fs'
import {chromium} from 'playwright'
import sharp from 'sharp'

const origin=new URL(process.argv[2]||'http://127.0.0.1:5283/')
assert.ok(['localhost','127.0.0.1','[::1]'].includes(origin.hostname),'Only test local builds')
origin.searchParams.set('scorecard-test','private-query')
origin.hash='private-fragment'
const dir='checks/share/'
mkdirSync(dir,{recursive:true})
const sample={version:1,physical:true,friends:[0,1,2],found:Array.from({length:14},(_,i)=>i),climbs:[0,1,2],
  purse:{coins:438,best:108,longest:6,combos:2,bestLine:['meow','sit','purr','stretch','groom','loaf'],
    discoveries:['Fast friends','Study break','Office hours']}}
const sizes={post:[1080,1350],story:[1080,1920]}
const issues=[]
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})

async function check(touch){
  const mode=touch?'touch':'desktop'
  const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1366,height:768},
    isMobile:touch,hasTouch:touch,reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true})
  page.setDefaultTimeout(14000)
  const downloads=[],requests=[]
  await page.routeWebSocket('**/*',()=>{})
  await page.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url())
    if(u.origin!==origin.origin||req.method()!=='GET'){
      issues.push('Blocked outbound request '+req.method()+' '+u.origin+u.pathname)
      return route.abort()
    }
    requests.push(u.pathname)
    return route.continue()
  })
  page.on('download',request=>downloads.push(request.suggestedFilename()))
  page.on('pageerror',error=>issues.push(error.message))
  page.on('websocket',ws=>{if(new URL(ws.url()).pathname==='/walk')issues.push('Unexpected multiplayer connection')})
  page.on('popup',popup=>{issues.push('Unexpected popup');void popup.close()})
  await page.addInitScript(({sample,touch})=>{
    localStorage.setItem('hummer.campus.v1',JSON.stringify(sample))
    localStorage.setItem('hummer.controls.v1',JSON.stringify({sound:false,motion:false}))
    const log=window.cardTest={native:touch,outcome:'cancel',allowCopy:false,
      shares:[],copies:[],probes:[],blocked:[],renders:0}
    const describe=file=>({name:file.name,type:file.type,size:file.size})
    Object.defineProperties(navigator,{
      canShare:{value:({files})=>{
        log.probes.push(files.map(describe))
        return log.native&&files.length===1&&files[0] instanceof File&&files[0].type==='image/png'
      }},
      share:{value:async data=>{
        log.shares.push({...data,files:data.files.map(describe),activated:navigator.userActivation.isActive})
        if(log.outcome==='cancel')throw new DOMException('Cancelled by test','AbortError')
        if(log.outcome==='fail')throw new DOMException('Not available','NotAllowedError')
      }},
      clipboard:{value:{
        async writeText(text){
          log.copies.push(text)
          if(!log.allowCopy)throw new DOMException('Clipboard blocked by test','NotAllowedError')
        },
        async write(){log.blocked.push('clipboard.write')}
      }},
      sendBeacon:{value:()=>{log.blocked.push('sendBeacon');return false}}
    })
    document.execCommand=command=>{log.blocked.push(command);return false}
    window.open=()=>{log.blocked.push('open');return null}
    const toBlob=HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob=function(...args){
      if(this.width===1080&&[1350,1920].includes(this.height)){
        log.renders++
        if(log.renders===1){
          window.finishFirstPost=()=>toBlob.apply(this,args)
          return
        }
      }
      return toBlob.apply(this,args)
    }
  },{sample,touch})
  const q=selector=>page.locator(selector)
  const click=selector=>touch?q(selector).tap():q(selector).click()
  const press=key=>page.keyboard.press(key)
  const advance=ms=>page.clock.fastForward(ms)
  const report=()=>page.evaluate(()=>window.cardTest)
  const shot=name=>page.screenshot({path:dir+mode+'-'+name+'.png',animations:'disabled'})
  const cue=q('#idleCard'),card=q('#scorecard'),link=q('[data-command=card]')
  const status=q('#scorecard [role=status]'),art=q('#scorecard canvas')
  const save='[data-export=save]',share='[data-export=share]',copy='[data-export=copy]'
  const screen=async(width,height)=>{
    await page.setViewportSize({width,height})
    await page.clock.runFor(33)
    // Resize events use the browser's compositor clock even with game time stopped.
    await page.waitForTimeout(50)
    await page.evaluate(()=>window.__hummer?.render())
  }
  const visibility=hidden=>page.evaluate(hidden=>{
    // Headless Chromium keeps every page visible. Drive the real visibility
    // listener using document state, including a tab switch while playing.
    for(const prop of ['hidden','visibilityState']){
      if(hidden)Object.defineProperty(document,prop,{configurable:true,value:prop==='hidden'?true:'hidden'})
      else delete document[prop]
    }
    document.dispatchEvent(new Event('visibilitychange'))
  },hidden)
  const untouched=async(ready=false)=>{
    const state=await report()
    assert.deepEqual(state.shares,[])
    assert.deepEqual(state.copies,[])
    assert.deepEqual(state.blocked,[])
    assert.deepEqual(downloads,[])
    if(!ready){
      assert.equal(state.renders,0)
      assert.deepEqual(state.probes,[])
      assert.equal(await card.count(),0)
    }
  }
  const ready=async size=>{
    const [width,height]=sizes[size]
    await q('#scorecard[aria-busy="false"] canvas[height="'+height+'"]').waitFor()
    assert.equal(await art.getAttribute('width'),String(width))
    assert.equal(await art.getAttribute('role'),'img')
    assert.equal(await q('[data-size='+size+']').getAttribute('aria-pressed'),'true')
    assert.equal(await q('[data-size][aria-pressed=true]').count(),1)
    assert.equal(await q(save).isEnabled(),true)
    assert.equal(await q(share).isVisible(),touch)
    assert.equal(await q('.card h2 small').innerText(),'2 Combos')
    const alt=await art.getAttribute('aria-label')
    for(const stat of ['438 Meowcoins','108 Best chain','6 Most moves','2 Combos','3/5 Friends','14/30 Butterflies','3/','Meow → Sit → Purr → Stretch → Groom → Sphinx'])
      assert.ok(alt.includes(stat),stat+' missing from '+alt)
    assert.match(await status.innerText(),/not.*automatic/i)
  }
  const fit=async label=>{
    const result=await page.evaluate(()=>{
      const panel=document.querySelector('#panel')
      const errors=[],boxes=[]
      const root=panel.getBoundingClientRect()
      if(root.x<0||root.y<0||root.right>innerWidth+1||root.bottom>innerHeight+1)errors.push('dialog offscreen')
      if(panel.scrollWidth>panel.clientWidth+1)errors.push('horizontal scroll '+(panel.scrollWidth-panel.clientWidth))
      if(panel.scrollHeight>panel.clientHeight+1)errors.push('vertical scroll '+(panel.scrollHeight-panel.clientHeight))
      for(const node of panel.querySelectorAll('button,#scorecard canvas,.challenge,#scorecard [role=status]')){
        if(!node.checkVisibility({visibilityProperty:true}))continue
        const {x,y,width,height,right,bottom}=node.getBoundingClientRect()
        const name=node.dataset.export||node.dataset.size||node.getAttribute('aria-label')?.slice(0,18)||node.innerText
        if(x<root.left-1||y<root.top-1||right>root.right+1||bottom>root.bottom+1)errors.push(name+' clipped')
        if(node.matches('button')){
          if(width<24||height<24||node.scrollWidth>node.clientWidth+2)errors.push(name+' size')
          if(!node.contains(document.elementFromPoint(x+width/2,y+height/2)))errors.push(name+' blocked')
        }
        if(node.matches('canvas')&&Math.abs(width/height-node.width/node.height)>.012)errors.push('preview ratio')
        for(const b of boxes)if(Math.min(right,b.right)>Math.max(x,b.x)+1&&Math.min(bottom,b.bottom)>Math.max(y,b.y)+1)
          errors.push(name+' covers '+b.name)
        boxes.push({name,x,y,right,bottom})
      }
      return {width:innerWidth,height:innerHeight,errors}
    })
    const id=label+'-'+result.width+'x'+result.height
    if(result.errors.length)issues.push(mode+' '+id+' '+result.errors.join(', '))
    if(result.errors.length||[320,360,390,480,568,1366].includes(result.width))await shot(id)
  }
  const download=async size=>{
    const pending=page.waitForEvent('download')
    await click(save)
    const output=await pending
    assert.equal(output.suggestedFilename(),'hummer-'+size+'.png')
    assert.ok(output.url().startsWith('blob:'+origin.origin+'/'))
    const path=dir+output.suggestedFilename()
    await output.saveAs(path)
    const {width,height,format}=await sharp(path).metadata()
    assert.deepEqual([width,height],sizes[size])
    assert.equal(format,'png')
    const pixels=await art.evaluate(canvas=>{
      const ctx=canvas.getContext('2d')
      return [[10,10],[682,290],[480,canvas.height-80]].map(([x,y])=>
        ({x,y,rgb:[...ctx.getImageData(x,y,1,1).data.slice(0,3)]}))
    })
    const rgb=await sharp(path).removeAlpha().raw().toBuffer()
    for(const p of pixels){
      const offset=3*(width*p.y+p.x)
      assert.deepEqual([...rgb.subarray(offset,offset+3)],p.rgb)
    }
    const bytes=statSync(path).size
    assert.ok(bytes>100000,'PNG includes the illustration')
    assert.equal((await report()).probes.at(-1)[0].size,bytes)
    console.log(path,width+'×'+height,bytes+' bytes')
  }
  try{
    const epoch=new Date('2026-01-01T00:00:00Z')
    await page.clock.install({time:epoch})
    await page.goto(origin.href)
    await page.evaluate(()=>document.fonts.ready)
    await click('#play')
    await q('#hud').waitFor()
    await page.evaluate(()=>window.__hummer?.manual())
    const canonical=await q('link[rel=canonical]').getAttribute('href')
    assert.equal(canonical,'https://hummer.ash1794.me/')
    await page.clock.pauseAt(new Date(epoch.getTime()+120000))
    await untouched()
    // Reset the timer at a known instant after loading the game.
    await press('Escape')
    await press('Escape')
    await advance(30000)
    assert.equal(await cue.isVisible(),false)
    await advance(1)
    assert.ok(await cue.isVisible())
    assert.equal(await q('#shade').isVisible(),false)
    assert.equal(await page.evaluate(()=>document.activeElement.id),'world')
    await advance(90000)
    await untouched()
    await press('Tab')
    assert.ok(await cue.isVisible(),'Tab can reach the idle invitation without dismissing it')
    await page.mouse.move(160,220)
    assert.ok(await cue.isVisible(),'Hover does not dismiss the invitation')
    if(!touch){
      await cue.focus()
      await page.keyboard.down('w')
      assert.equal(await cue.isVisible(),false,'Movement dismisses the focused invitation on keydown')
      assert.equal(await page.evaluate(()=>document.activeElement.id),'world')
      await advance(32000)
      assert.equal(await cue.isVisible(),false,'Held movement keeps the cue hidden')
      await page.keyboard.up('w')
      await advance(29999)
      assert.equal(await cue.isVisible(),false)
      await page.mouse.wheel(0,120)
      await page.waitForTimeout(75)
      await advance(29999)
      assert.equal(await cue.isVisible(),false,'Zoom restarts the idle timer')
      await page.mouse.move(600,400)
      await page.mouse.down()
      await advance(22000)
      await page.mouse.move(640,410)
      await advance(18000)
      assert.equal(await cue.isVisible(),false,'Camera drag restarts the idle timer')
      await page.mouse.up()
    }else{
      const input=await page.context().newCDPSession(page)
      const {x,y,width,height}=await q('#pad').boundingBox()
      await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width*.5,y:y+height*.22}]})
      await advance(32000)
      assert.equal(await cue.isVisible(),false,'Held joystick keeps the cue hidden')
      await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    }
    await advance(29999)
    assert.equal(await cue.isVisible(),false)
    await advance(3)
    assert.ok(await cue.isVisible())
    await visibility(true)
    await advance(120000)
    assert.equal(await cue.isVisible(),false)
    assert.ok(await q('#panel.pause').isVisible())
    assert.equal(await link.innerText(),'My card')
    await visibility(false)
    await advance(30000)
    assert.equal(await link.innerText(),'My card')
    await advance(1)
    assert.equal(await link.innerText(),'Share your run')
    assert.ok(await q('.pause .prompted').isVisible())
    await untouched()
    const viewports=touch?[[320,568],[360,640],[390,844],[480,320],[568,320],[667,375],[844,390]]:[[568,320],[1366,768]]
    const previews=touch?[[320,480],[390,320],[768,530],...viewports]:[[320,568],[1024,768],...viewports]
    for(const size of viewports){await screen(...size);await fit('pause')}
    if(touch)await screen(390,844)
    await click('[data-command=settings]')
    await advance(60000)
    assert.equal(await cue.isVisible(),false)
    assert.equal(await link.count(),0)
    await press('Escape')
    assert.equal(await link.innerText(),'My card')
    await press('Escape')
    await q('#world').focus()
    await advance(29999)
    assert.equal(await cue.isVisible(),false)
    await advance(2)
    assert.ok(await cue.isVisible())
    await page.evaluate(()=>{const h=window.__hummer;if(h){h.simulate(.04);h.render()}})
    await shot('idle')
    await untouched()
    console.log(mode,'idle, movement, Tab, visibility and pause checks passed')
    if(touch)await click('#idleCard')
    else{
      for(let n=0;n<25&&!await cue.evaluate(node=>node===document.activeElement);n++)await press('Tab')
      assert.ok(await cue.evaluate(node=>node===document.activeElement))
      await press('Shift+Tab')
      assert.ok(await cue.isVisible(),'Reverse tabbing preserves the invitation')
      await press('Tab')
      assert.ok(await cue.evaluate(node=>node===document.activeElement))
      await press('Enter')
    }
    // Even on a slow encoder the actual card is visible. No stale export
    // can be handed to the browser before this revision is ready.
    await q('#scorecard[aria-busy=true] canvas[aria-label][height="1350"]').waitFor()
    assert.match(await art.getAttribute('aria-label'),/108 Best chain/)
    assert(await q(save).isDisabled()&&await q(share).isDisabled())
    assert.match(await status.innerText(),/Preparing/)
    await page.evaluate(()=>window.finishFirstPost())
    await ready('post')
    await advance(65000)
    assert.equal(await cue.isVisible(),false)
    assert.equal(await q('#panel.card').getAttribute('aria-modal'),'true')
    assert.ok(await q('#hud').evaluate(node=>node.inert))
    await untouched(true)

    const caption=(await q('.challenge').innerText())+' '+canonical+'#beat=108'
    assert.ok(caption.includes('3 of 5')&&caption.includes('108-point'))
    assert.doesNotMatch(caption,/private-|127\.0\.0\.1|localhost/)
    const from=requests.length
    for(const size of ['post','story']){
      if(size==='story'){await click('[data-size=story]');await ready('story')}
      for(const viewport of previews){await screen(...viewport);await fit(size)}
      if(!touch)await download(size)
    }
    assert.deepEqual(downloads,touch?[]:['hummer-post.png','hummer-story.png'])
    assert.deepEqual((await report()).shares,[])
    assert.deepEqual((await report()).copies,[])
    if(touch){
      await screen(390,844)
      await click(share)
      assert.match(await status.innerText(),/cancelled/i)
      const log=await report()
      assert.equal(log.shares.length,1)
      assert.deepEqual(log.shares[0],{title:'Hummer on Campus',text:caption,files:log.probes.at(-1),activated:true})
      assert.equal(log.shares[0].files[0].name,'hummer-story.png')
      assert.equal(await q(share).isEnabled(),true)
      await page.evaluate(()=>window.cardTest.outcome='fail')
      await click(share)
      assert.match(await status.innerText(),/unavailable/i)
      await page.evaluate(()=>window.cardTest.outcome='success')
      await click(share)
      assert.match(await status.innerText(),/share sheet/i)
      assert.equal((await report()).shares.length,3)
      assert.deepEqual(downloads,[])
      assert.deepEqual((await report()).copies,[])
      await screen(320,568)
    }
    await click(copy)
    assert.equal(await page.evaluate(()=>window.getSelection().toString()),caption)
    assert.match(await status.innerText(),/select/i)
    assert.deepEqual((await report()).copies,[caption])
    await fit('fallback')
    if(touch)for(const size of [[320,480],[360,640],[390,320],[390,350],[480,320],[568,320]]){
      await screen(...size)
      await fit('fallback')
    }
    await page.evaluate(()=>window.cardTest.allowCopy=true)
    await click(copy)
    assert.match(await status.innerText(),/copied/i)
    assert.deepEqual((await report()).copies,[caption,caption])
    assert.deepEqual((await report()).blocked,[])
    assert.deepEqual(requests.slice(from).filter(path=>!/^\/(hummer\.webp|paper\.png)$/.test(path)),[],'No service requests during actions')
    await press('Escape')
    assert.equal(await q('#shade').isVisible(),false)
    assert.equal(await page.evaluate(()=>document.activeElement.id),'world')
    // The explicit Pause link works right away and returns focus to its origin.
    await press('Escape')
    await click('[data-command=card]')
    await ready('post')
    await press('Escape')
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.command),'card')
    assert.equal((await report()).shares.length,touch?3:0)
    assert.equal((await report()).copies.length,2)
    assert.equal(downloads.length,touch?0:2)
    console.log(mode,'image previews, explicit exports, copy fallback and dialog navigation passed')
  }finally{await page.close()}
}
try{
  await check(false)
  await check(true)
  assert.deepEqual(issues,[])
}finally{
  if(issues.length)console.error(issues)
  await browser.close()
}
