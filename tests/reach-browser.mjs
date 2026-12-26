// node tests/reach-browser.mjs <loopback production origin> [proof directory]
// Only visible controls drive the game. Browser sharing is a local cancel stub.
import {strict as assert} from 'node:assert'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'

const url=new URL(process.argv[2])
assert(['http:','https:'].includes(url.protocol)&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)&&
  !url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash,'Pass a loopback production origin')
const out=process.argv[3]||'checks/reach'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:['--mute-audio','--disable-background-networking',...(process.platform==='darwin'?['--use-angle=metal']:[])]})
const issues=[],samples=[],markers=[]
try{
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:320,height:568},
    reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false})
  const cdp=await page.context().newCDPSession(page)
  const q=s=>page.locator(s),tap=s=>q(s).tap(),key=k=>page.keyboard.press(k)
  const shot=name=>page.screenshot({path:join(out,name+'.png')})
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>issues.push(e.message))
  page.on('download',()=>issues.push('unexpected download'))
  await page.routeWebSocket('**/*',socket=>{issues.push('unexpected socket');return socket.close()})
  await page.route('**/*',route=>{
    const req=route.request()
    if(req.method()==='GET'&&new URL(req.url()).origin===url.origin)return route.continue()
    issues.push('unexpected request')
    return route.abort()
  })
  await page.addInitScript(()=>{
    window.reachLog={actions:[],shares:0}
    document.addEventListener('click',e=>{
      const item=e.target.closest('#hud button')
      if(item)window.reachLog.actions.push(item.id)
    },true)
    Object.defineProperties(navigator,{
      canShare:{value:()=>true},
      share:{value:async()=>{
        window.reachLog.shares++
        throw new DOMException('Cancelled locally','AbortError')
      }},
      clipboard:{value:{writeText:async()=>{throw new Error('Clipboard disabled')}}}
    })
  })
  await page.goto(url.href)
  assert.equal(await page.locator('script[src*="/@vite/client"]').count(),0,'Use a production build')
  await tap('#play')
  await q('#pad').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await page.getAttribute('body','data-motion'),'off')
  assert.equal(await q('#pad div').evaluate(el=>getComputedStyle(el).transitionDuration),'0s')
  await tap('#purr')
  await q('#purr[aria-pressed=true]').waitFor()

  async function resize(width,height,left=0,right=0,top=0,bottom=0){
    const insets={left,right,top,bottom}
    await page.setViewportSize({width,height})
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    return insets
  }
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const clicks=()=>page.evaluate(()=>window.reachLog.actions.length)
  async function checkLayout(name,insets,all){
    if(await q('#acts').getAttribute('aria-pressed')!==String(all))await tap('#acts')
    const result=await page.evaluate(({left,right,top,bottom})=>{
      const boxes=[],errors=[]
      for(const el of document.querySelectorAll('.tools button,#actions button,#acts,#pad,#leap,#mapBtn,#butterflies,#roam,#view')){
        if(!el.checkVisibility({visibilityProperty:true}))continue
        const r=el.getBoundingClientRect()
        const center=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
        if(!el.contains(center))errors.push('blocked '+el.id)
        if(r.left<left-1||r.right>innerWidth-right+1||r.top<top-1||r.bottom>innerHeight-bottom+1)errors.push('unsafe '+el.id)
        for(const [id,b] of boxes){
          if(Math.min(b.right,r.right)-Math.max(b.left,r.left)>1&&Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top)>1)
            errors.push('overlap '+el.id+'/'+id)
        }
        boxes.push([el.id,r])
      }
      const pad=document.querySelector('#pad').getBoundingClientRect()
      return {errors,x:pad.x+pad.width/2,y:pad.y+pad.height/2,d:pad.width,
        jumpGap:innerWidth-right-document.querySelector('#leap').getBoundingClientRect().right}
    },insets)
    for(const issue of result.errors)issues.push(name+(all?' all ':' first ')+issue)
    return result
  }
  async function sweep(width,height,left=0,right=0,top=0,bottom=0){
    const insets=await resize(width,height,left,right,top,bottom)
    const name=width+'x'+height+'-'+[left,right,top,bottom].join('-')
    await checkLayout(name,insets,false)
    const {x,y,d,jumpGap}=await checkLayout(name,insets,true)
    // Start at the furthest point where the thumb can still land at rest.
    const slip=Math.min(d*.18,18),travel=Math.ceil(Math.max(60,Math.min(74,d*.54)))
    const gap=x-slip-travel-left
    if(gap<10)issues.push(name+' left travel '+gap.toFixed(1))
    samples.push({name,leftGap:+gap.toFixed(1),jumpGap:+jumpGap.toFixed(1)})
    const count=await clicks()
    for(const side of [-1,1]){
      const start=x+side*slip
      await touch('touchStart',{x:start,y,id:1})
      await q('#pad.held').waitFor()
      assert(!await q('#pad').evaluate(el=>el.classList.contains('sprint')))
      await touch('touchMove',{x:start+side*travel,y,id:1})
      await page.waitForFunction(([d,side])=>{
        const pad=document.querySelector('#pad.sprint')
        return pad&&new DOMMatrix(pad.querySelector('div').style.transform).m41*side>d*.35
      },[d,side])
      if(side===-1)await shot(name)
      await touch(side===-1?'touchEnd':'touchCancel')
      await q('#pad.held').waitFor({state:'hidden'})
      assert.equal(await q('#pad div').evaluate(el=>el.style.transform),'')
    }
    assert.equal(await clicks(),count,'Stick triggered a HUD button')
  }
  // Turn the camera until the destination would sit under the cutout.
  for(const side of [-1,1]){
    await resize(844,390,side<0?59:0,side>0?59:0,0,21)
    await tap('#tracker')
    await touch('touchStart',{x:422,y:265,id:1})
    await touch('touchMove',{x:422-312*side,y:265,id:1})
    await page.waitForFunction(sign=>{
      const r=document.querySelector('#tracker').getBoundingClientRect()
      return sign*(r.x+r.width/2-innerWidth/2)>innerWidth*.23
    },side)
    await touch('touchEnd')
    const r=await q('#tracker').boundingBox()
    const gap=(side<0?r.x:844-r.x-r.width)-59
    const edge=side<0?'left':'right'
    markers.push({edge,space:+gap.toFixed(1)})
    if(gap<14)issues.push('unsafe arrow '+edge)
    await shot('marker-'+edge)
  }
  await tap('#tracker')
  for(const [w,h,inset] of [[320,568,44],[360,800,44],[390,844,59],[432,960,59]]){
    await sweep(w,h)
    await sweep(h,w,inset,0,0,21)
    await sweep(h,w,0,inset,0,21)
  }

  await sweep(320,568,0,0,44,34)
  const pad=await q('#pad').boundingBox(),purr=await q('#purr').boundingBox(),before=await clicks()
  await touch('touchStart',{x:pad.x+pad.width/2,y:pad.y+pad.height/2,id:1})
  await touch('touchMove',{x:purr.x+purr.width/2,y:purr.y+purr.height/2,id:1})
  await touch('touchEnd')
  await q('#pad.held').waitFor({state:'hidden'})
  assert.equal(await clicks(),before,'Releasing over a different control fired its action')

  // Track a room from the map, then return to the friend objective.
  await tap('#mapBtn')
  await tap('[data-show=room]')
  if(await q('.j-view').isVisible())await tap('.j-view')
  await q('.j-list button').first().tap()
  await q('#tracker[data-target=room]').waitFor()
  await shot('room')
  await tap('#mapBtn')
  await tap('.j-stop')
  await q('#tracker[data-target=cat]').waitFor()

  async function focus(selector,label){
    const ok=await page.evaluate(selector=>{
      const el=document.activeElement
      if(selector==='#world')return el.matches(selector)&&!el.inert
      const r=el.getBoundingClientRect()
      return el.matches(selector)&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    },selector)
    if(!ok)issues.push('focus '+label)
  }
  await key('Escape')
  await key('Shift+Tab')
  await focus('[data-command=home]','pause reverse wrap')
  await shot('pause-wrap')
  await key('Tab')
  await focus('.close-btn','pause forward wrap')
  await tap('[data-command=settings]')
  assert(await q('[data-setting=motion]').isChecked())
  await key('Shift+Tab')
  await focus('button.gold[data-command=close]','settings reverse wrap')
  await key('Escape')
  await focus('[data-command=settings]','settings return')
  await tap('[data-command=card]')
  await q('#scorecard[aria-busy=false]').waitFor()
  assert.equal(await page.evaluate(()=>window.reachLog.shares),0)
  await tap('[data-export=share]')
  await q('#scorecard [role=status]').filter({hasText:'cancelled'}).waitFor()
  assert.equal(await page.evaluate(()=>window.reachLog.shares),1)
  await key('Escape')
  await focus('[data-command=card]','card return')
  await key('Escape')
  await focus('#world','resume')

  await resize(568,320,44,0,0,21)
  await tap('#pause')
  await tap('[data-command=settings]')
  await key('Shift+Tab')
  await focus('button.gold[data-command=close]','landscape reverse wrap')
  await shot('landscape-settings')
  await key('Space')
  await focus('[data-command=settings]','landscape return')
  await key('Escape')
  await q('#hud').waitFor()
  await key('m')
  await q('.journal').waitFor()
  await key('m')
  await q('.journal').waitFor({state:'hidden'})
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.waitForFunction(()=>document.body.dataset.motion==='on')
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForFunction(()=>document.body.dataset.motion==='off')
  console.log(samples.length,'layouts, mirrored sweeps, touch release, room tracking, dialog focus, reduced motion and stubbed share')
  assert.deepEqual(issues,[])
}finally{
  writeFileSync(join(out,'result.json'),JSON.stringify({samples,markers,issues},null,2)+'\n')
  await browser.close()
}
