// Input, layout and support must work before a visitor downloads the 3D scene.
import assert from 'node:assert/strict'
import {mkdirSync,existsSync} from 'node:fs'
import {chromium} from 'playwright'

const base=new URL(process.argv[2]||'http://127.0.0.1:5283/')
assert(['127.0.0.1','localhost','[::1]'].includes(base.hostname)&&base.href===base.origin+'/')
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined})
const out='checks/title'
mkdirSync(out,{recursive:true})
const errors=[]
// The first press goes straight to play. Use a fresh origin profile for every
// mode so another test's last selection cannot satisfy this assertion.
async function firstPress(touch,id){
  const viewport=touch?{width:390,height:844}:{width:1366,height:768}
  const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,reducedMotion:'reduce',serviceWorkers:'block'})
  page.setDefaultTimeout(15000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.routeWebSocket('**/*',socket=>{if(new URL(socket.url()).pathname!=='/')errors.push('unexpected connection')})
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).origin===base.origin&&route.request().method()==='GET')return route.continue()
    errors.push('unexpected request')
    return route.abort()
  })
  const q=s=>page.locator(s)
  try{
    await page.goto(base.href)
    if(touch)await q('#'+id).tap()
    else await q('#'+id).press('Enter')
    await q('body[data-mode=game] #hud').waitFor()
    assert(await q('#shade').isHidden())
    assert.equal(await q('#lateMove').isVisible(),id==='late')
    if(id==='late'){
      assert.equal(await q('.late-board time').innerText(),'0:45')
      assert.match(await q('.late-note').innerText(),/Jump.*first pair.*sit.*photo/)
    }else{
      assert.equal(await q('#roam').getAttribute('aria-pressed'),String(id==='roamStart'))
      assert.equal(await q('#quest').isVisible(),id==='play')
      if(id==='play'){
        assert.equal(await q('#objective').innerText(),'INVITE 5 CATS')
        assert.equal(await q('#task').innerText(),'Find Chai')
      }else assert.match(await q('#notice').innerText(),/butterflies.*coins.*bandana/)
    }
    await page.screenshot({path:out+'/'+(touch?'phone':'desktop')+'-'+id+'.png'})
  }finally{await page.close()}
}
try{
  const page=await browser.newPage({hasTouch:true,isMobile:true,reducedMotion:'reduce',serviceWorkers:'block'})
  const cdp=await page.context().newCDPSession(page)
  await page.route('**/*',async route=>{
    const request=route.request()
    if(new URL(request.url()).origin!==base.origin||!['GET','HEAD'].includes(request.method())){
      errors.push('unexpected request')
      return route.abort()
    }
    return route.continue()
  })
  page.setDefaultTimeout(5500)
  page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(()=>{
    window.testCopy={allow:true,writes:[]}
    Object.defineProperty(navigator,'clipboard',{value:{async writeText(value){
      if(!testCopy.allow)throw new DOMException('Denied','NotAllowedError')
      testCopy.writes.push(value)
    }}})
  })
  await page.goto(base.href)
  const q=s=>page.locator(s)
  await q('#late .late-title').waitFor()
  // WebKit may deny a finger-down but accept the following click. A phone
  // interruption can happen again long after the first successful gesture.
  const audio=await page.evaluate(()=>{
    const Context=window.AudioContext,attempts=[]
    let state='suspended',gesture
    window.AudioContext=class extends Context{
      get state(){return state}
      async resume(){
        attempts.push(gesture)
        if(attempts.length===1)throw new DOMException('Blocked','NotAllowedError')
        state='running'
      }
    }
    const press=type=>{
      gesture=type
      const event=type==='keydown'?new KeyboardEvent(type,{bubbles:true,key:'a',code:'KeyA'}):new Event(type,{bubbles:true})
      document.body.dispatchEvent(event)
    }
    press('pointerdown')
    press('click')
    press('keydown') // already running
    for(const type of ['touchend','click','keydown']){
      state='interrupted'
      press(type)
    }
    document.querySelector('#audio').click()
    state='suspended'
    press('pointerdown') // muted
    gesture='unmute'
    document.querySelector('#audio').click()
    window.AudioContext=Context
    return attempts
  })
  assert.deepEqual(audio,['pointerdown','click','touchend','click','keydown','unmute'])
  await page.evaluate(()=>document.fonts.ready)
  assert(await q('#roamStart').isVisible(),'A first visit must offer Free roam alongside Adventure')
  for(const [id,goal] of [
    ['late',/Late to class.*45s.*8 students.*photo/i],
    ['play',/Adventure.*invite 5 cats.*sunset nap/i],
    ['roamStart',/Free roam.*no timer.*butterflies.*coins.*bandanas/i]
  ]){
    assert.match((await q('#'+id).innerText()).replace(/\s+/g,' '),goal)
    assert.equal(await page.getByRole('button',{name:goal}).count(),1,id+' must announce the same objective')
  }
  const views=[
    [320,480],[320,568],[360,640],[375,667],[390,844,0,0,47,34],[430,932,0,0,59,34],
    [480,320],[568,320],[667,375],[844,390,59,0,0,21],[844,390,0,59,0,21],
    [768,1024],[1024,768],[1440,900],[1920,1080],[812,375,44,44,0,21],[520,520],[600,600],[820,820],[390,600,0,0,47,34],[932,430,59,59,0,21],[360,540,0,0,24,24]
  ]
  let checked=0
  for(const hash of ['','#late=8-309','#beat=9999']){
    await page.evaluate(hash=>{location.hash=hash},hash)
    for(const [width,height,left=0,right=0,top=0,bottom=0] of views){
      const inset={left,right,top,bottom}
      await page.setViewportSize({width,height})
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:inset})
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
      const issues=await page.evaluate(i=>{
        const list=[...document.querySelectorAll('#home button,#home .maker,.tools button,#home .location,#home h1,.mode-heading')].filter(n=>n.offsetWidth)
        const id=n=>n.id||n.className||n.tagName
        const faults=[]
        const modes=['late','play','roamStart']
        if(location.hash.startsWith('#beat='))modes.push('beat')
        for(const mode of modes){
          const goal=document.querySelector('#'+mode+' em')
          if(!goal?.offsetWidth||parseFloat(getComputedStyle(goal).fontSize)<12)faults.push(mode+' goal hidden or too small')
        }
        for(const [k,n] of list.entries()){
          const a=n.getBoundingClientRect()
          if(a.left<i.left-1||a.right>innerWidth-i.right+1||a.top<i.top-1||a.bottom>innerHeight-i.bottom+1)faults.push(id(n)+' cropped')
          if(n.matches('button,a')){
            if(a.width<32||a.height<29)faults.push(id(n)+' target too small')
            if(n.scrollWidth>n.clientWidth+1)faults.push(id(n)+' overflow')
            const el=document.elementFromPoint(a.x+a.width/2,a.y+a.height/2)
            if(!n.contains(el))faults.push(id(n)+' obscured')
          }
          for(const m of list.slice(k+1)){
            const b=m.getBoundingClientRect()
            if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)
              faults.push(id(n)+' overlaps '+id(m))
          }
        }
        return faults
      },inset)
      const mark=(hash.split('=')[0].slice(1)||'new')+'-'+width+'x'+height+'-'+left
      if(issues.length||[320,390,844,1440].includes(width))await page.screenshot({path:out+'/'+mark+'.png'})
      if(issues.length)errors.push(mark+' '+issues.join(', '))
      checked++
    }
  }
  await page.evaluate(()=>{location.hash=''})
  for(const [w,h] of [[320,568],[480,320],[568,320],[390,844],[1440,900]]){
    await page.setViewportSize({width:w,height:h})
    await q('#coffee').tap()
    const field=q('#upi')
    assert.equal(await field.inputValue(),'ash1794@icici')
    assert(await field.evaluate(n=>n.readOnly))
    assert.equal(await q('.coffee a,.coffee form').count(),0)
    await page.screenshot({path:out+'/coffee-'+w+'.png'})
    const copy=q('[data-command=copy-upi]')
    await page.evaluate(()=>{testCopy.writes=[];testCopy.allow=true})
    await copy.tap()
    await q('.copy-status').filter({hasText:'copied'}).waitFor()
    assert.deepEqual(await page.evaluate(()=>testCopy.writes),['ash1794@icici'])
    await page.evaluate(()=>{testCopy.allow=false})
    await copy.tap()
    await q('.copy-status').filter({hasText:'Select'}).waitFor()
    assert.equal(await field.evaluate(n=>n.value.slice(n.selectionStart,n.selectionEnd)),'ash1794@icici')
    assert.deepEqual(await page.evaluate(()=>testCopy.writes),['ash1794@icici'])
    await page.keyboard.press('Escape')
    await q('#shade').waitFor({state:'hidden'})
  }
  let guideViews=0
  for(const [width,height,left=0,right=0,top=0,bottom=0] of views){
    await page.setViewportSize({width,height})
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left,right,top,bottom}})
    await q('#how').tap()
    const guide=(await q('.guide-modes').innerText()).replace(/\s+/g,' ')
    assert.match(guide,/Late to class.*45 seconds.*first pair.*sit.*photo/)
    assert.match(guide,/Adventure.*gold moves.*5 cats.*sunset nap/)
    assert.match(guide,/Free roam.*No timer.*butterflies.*coins.*bandanas/)
    assert(await q('.guide-modes').evaluate(n=>n.getBoundingClientRect().bottom<=n.closest('#panel').getBoundingClientRect().bottom))
    for(const view of ['modes','keys','touch']){
      const button=q('[data-guide="'+view+'"]')
      if(view!=='modes')await button.tap()
      assert.equal(await button.getAttribute('aria-pressed'),'true')
      assert.equal(await q('[data-sheet]:visible').getAttribute('data-sheet'),view)
      const faults=await q('#panel').evaluate(panel=>{
        const errors=[]
        if(panel.scrollHeight>panel.clientHeight||panel.scrollWidth>panel.clientWidth)errors.push('panel needs scrolling')
        for(const b of panel.querySelectorAll('button')){
          const {x,y,width,height}=b.getBoundingClientRect()
          if(!b.contains(document.elementFromPoint(x+width/2,y+height/2)))errors.push(b.innerText+' covered')
          if(b.scrollWidth>b.clientWidth+2)errors.push(b.innerText+' clipped')
        }
        return errors
      })
      if(faults.length)errors.push('guide '+width+'×'+height+' '+view+' '+faults.join(', '))
      if(faults.length||[320,390,480,568,1440].includes(width))
        await page.screenshot({path:out+'/how-'+width+'x'+height+'-'+view+'.png'})
      guideViews++
    }
    await page.keyboard.press('Escape')
  }
  await page.close()
  for(const touch of [true,false])for(const id of ['roamStart','play','late'])await firstPress(touch,id)
  assert.deepEqual(errors,[])
  console.log(checked+' menu layouts, '+guideViews+' guide views, local ID, denied clipboard, close and six first presses passed')
}finally{await browser.close()}
