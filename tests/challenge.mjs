// node tests/challenge.mjs [local Vite dev URL]
// Exercise actual player controls. Stub all outbound actions in an isolated profile.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {readChallenge} from '../src/challenge.js'
import {spawn,surfaces} from '../src/layout.js'

const origin=new URL(process.argv[2]||'http://127.0.0.1:5283/')
assert.ok(['localhost','127.0.0.1','[::1]'].includes(origin.hostname))
const canonical='https://hummer.ash1794.me/'
const saved={version:1,physical:true,friends:[0,2],found:[3],climbs:[1],target:{type:'room',index:2},player:{...spawn,angle:2.1},
  purse:{coins:438,best:108,longest:4,bestLine:['sit','groom','loaf'],worn:2,discoveries:['Clean sweep']}}
for(const hash of ['',null,4,'#beat=','beat=108','#beat=0','#beat=08','#beat=-1','#beat=+12','#beat=1.1',
  '#beat=1e2','#BEAT=1','#beat=%31','#beat=1 ','#beat=2\n','#beat=1&name=x','#beat=42&place=library',
  '#beat=3#beat=4','#beat=99999','#beat='+'1'.repeat(100000)])assert.equal(readChallenge(hash),0)
for(const n of [1,12,108,9999])assert.equal(readChallenge('#beat='+n),n)
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
const dir='checks/challenge/'
mkdirSync(dir,{recursive:true})

async function play(touch,record){
  const page=await browser.newPage({hasTouch:touch,isMobile:touch,serviceWorkers:'block',
    viewport:touch?{width:320,height:568}:{width:1366,height:768}})
  const name=(touch?'phone':'desktop')+(record?'-saved':'-new')
  const errors=[]
  const q=selector=>page.locator(selector)
  const click=selector=>touch?q(selector).tap():q(selector).click()
  const press=key=>page.keyboard.press(key)
  const snapshot=()=>page.evaluate(()=>({...localStorage}))
  const log=()=>page.evaluate(()=>window.testLog)
  const step=seconds=>page.evaluate(seconds=>{
    const h=__hummer
    h.simulate(seconds)
    h.render()
    return {kind:h.score.kind,total:h.score.total,amount:h.score.amount,move:h.score.move}
  },seconds)
  const view=async(label,selector)=>{
    await page.waitForTimeout(90)
    await page.evaluate(()=>window.__hummer?.render())
    const failures=await q(selector).evaluateAll(elements=>{
      const errors=[],boxes=[]
      for(const element of elements){
        if(!element.checkVisibility({visibilityProperty:true}))continue
        const {x,y,width,height,right,bottom}=element.getBoundingClientRect()
        const id=element.id||element.innerText
        if(x<0||y<0||right>innerWidth+.5||bottom>innerHeight+.5)errors.push(id+' clipped')
        if(element.matches('button')){
          if(!element.contains(document.elementFromPoint(x+width/2,y+height/2)))errors.push(id+' blocked')
          if(width<24||height<24||(!element.dataset.action&&element.scrollWidth>element.clientWidth+2))errors.push(id+' size')
        }
        for(const box of boxes)if(Math.min(right,box.right)>Math.max(x,box.x)+1&&Math.min(bottom,box.bottom)>Math.max(y,box.y)+1)
          errors.push(id+' overlaps '+box.id)
        boxes.push({id,x,y,right,bottom})
      }
      return errors
    })
    const file=name+'-'+label+'-'+page.viewportSize().width
    await page.screenshot({path:dir+file+'.png',animations:'disabled'})
    assert.deepEqual(failures,[],file+' '+failures.join(', '))
  }
  const check=async(label,selector)=>{
    if(touch){
      for(const [width,height] of [[320,568],[568,320],[390,844]]){
        await page.setViewportSize({width,height})
        await view(label,selector)
      }
      await page.setViewportSize({width:320,height:568})
    }else await view(label,selector)
  }
  const fragment=hash=>page.evaluate(hash=>new Promise(resolve=>{
    window.addEventListener('hashchange',()=>resolve(),{once:true})
    location.hash=hash
  }),hash)
  const again=async()=>{
    await click('[data-command=retry]')
    await q('#shade').waitFor({state:'hidden'})
    await step(.42)
    assert.equal(await page.evaluate(()=>__hummer.game.purse.coins),0)
    assert.equal(await q('#lineTarget b').textContent(),'108')
  }
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('popup',p=>{errors.push('popup');void p.close()})
  await page.routeWebSocket('**/*',ws=>{if(new URL(ws.url()).pathname!=='/')errors.push('Unexpected multiplayer')})
  await page.route('**/*',r=>{
    if(new URL(r.request().url()).origin===origin.origin&&r.request().method()==='GET')return r.continue()
    errors.push('Outbound request')
    return r.abort()
  })
  await page.addInitScript(({record,touch})=>{
    if(record){
      localStorage.setItem('hummer.campus.v1',JSON.stringify(record))
      localStorage.setItem('hummer.sharing.v1','allow')
      localStorage.setItem('hummer.roam','on')
      localStorage.setItem('hummer.controls.v1',JSON.stringify({tried:['groom'],names:true}))
    }
    let seed=2314
    Math.random=()=>{seed=seed*16807%2147483647;return seed/2147483647}
    const log=window.testLog={native:[],copies:[],outcome:'cancel',allowed:false,writes:[]}
    const original=Storage.prototype.setItem
    Storage.prototype.setItem=function(...args){log.writes.push(args[0]);return original.apply(this,args)}
    Object.defineProperties(navigator,{
      share:{value:touch?async data=>{
        log.native.push({...data,activated:navigator.userActivation.isActive})
        if(log.outcome==='cancel')throw new DOMException('Cancelled','AbortError')
        if(log.outcome==='fail')throw new DOMException('Blocked','NotAllowedError')
      }:undefined},
      clipboard:{value:{async writeText(value){
        log.copies.push(value)
        if(!log.allowed)throw new Error('Denied')
      }}}
    })
    Object.defineProperty(window,'__hummer',{configurable:true,set(h){
      h.manual()
      Object.defineProperty(window,'__hummer',{value:h})
    }})
  },{record,touch})
  try{
    await page.goto(origin.href+'?private=name&place=library#beat=42&x=2')
    await page.evaluate(()=>document.fonts.ready)
    const original=await snapshot()
    assert.equal(await q('#beat').count(),0)
    await fragment('#beat='+'9'.repeat(100000))
    assert.equal(await q('#beat').count(),0)
    await fragment('#beat=9999')
    await check('max','#home nav button,#settings,.tools button')
    await fragment('#beat=108')
    await check('title','#home nav button,#settings,.tools button')
    assert.equal(await q('#play small').textContent(),record?'Continue':'Story')
    await click('#beat')
    await page.waitForFunction(()=>window.__hummer?.mode==='game')
    await step(.5)
    assert.equal(await q('#here').textContent(),'Mess Lawns')
    assert.deepEqual(await page.evaluate(()=>[__hummer.game.purse.best,__hummer.game.purse.coins,__hummer.quest.state.friends.length]),[0,0,0])
    const hud='#hud button,.tools button,#lineTarget,#scoreHud,#pad'
    await check('start',hud)
    for(const key of ['o','m','v','b','q'])await press(key)
    assert.equal(await q('#shade').isVisible(),false)
    await fragment('#beat=812')
    assert.equal(await q('#lineTarget b').textContent(),'108','Current target remains fixed')
    await click('#near')
    assert.equal((await step(.93)).total,8)
    await click('#near')
    assert.equal((await step(1.95)).total,42)
    await check('portrait',hud)
    await page.evaluate(()=>{
      window.dispatchEvent(new Event('pagehide'))
      Object.defineProperty(document,'hidden',{configurable:true,value:true})
      document.dispatchEvent(new Event('visibilitychange'))
      delete document.hidden
    })
    await check('paused','#panel button')
    assert.ok(await q('.linePause').isVisible())
    await click('[data-command=close]')
    for(const [secs,move,score] of [[1.21,'purr',99],[2.4,'roll',148],[1.32,'nap',200]]){
      await click('#near')
      const s=await step(secs)
      assert.equal(s.move,move)
      assert.equal(s.total,score)
    }
    await check('result','#panel button')
    assert.equal(await q('.line-score strong').textContent(),'200')
    assert.equal(await q('#panel-name').textContent(),'You beat it!')
    assert.deepEqual((await log()).native,[])
    assert.deepEqual((await log()).copies,[])
    assert.deepEqual((await log()).writes,[])
    const status=q('#panel [role=status]')
    const text='Can you beat my 200-point line on Mess Lawns?',url=canonical+'#beat=200'
    if(touch){
      await click('#passLine')
      assert.match(await status.textContent(),/cancelled/)
      assert.deepEqual((await log()).copies,[])
      await page.evaluate(()=>testLog.outcome='fail')
      await click('#passLine')
      assert.match(await status.textContent(),/unavailable/)
      await page.evaluate(()=>testLog.outcome='ok')
      await click('#passLine')
      assert.deepEqual((await log()).native.at(-1),{title:'Hummer on Campus',text,url,activated:true})
    }
    const copy=touch?'#copyLine':'#passLine'
    await click(copy)
    assert.equal(await page.evaluate(()=>window.getSelection().toString()),text+' '+url)
    await check('fallback','#panel button')
    await page.evaluate(()=>testLog.allowed=true)
    await click(copy)
    assert.deepEqual((await log()).copies,[text+' '+url,text+' '+url])
    assert.match(await status.textContent(),/copied/)
    await again()
    await click('#nap')
    assert.equal((await step(1.32)).amount,3)
    assert.equal(await q('#panel-name').textContent(),'Another go?')
    await again()
    await press('e')
    assert.equal((await step(7.5)).amount,8,'One natural timeout ends the attempt')
    assert.ok(await q('.lineResult').isVisible())
    await again()
    await press('e')
    await step(.5)
    await press('c')
    assert.equal((await step(.92)).total,42)
    // Force only the location for a splash. The real scorer keeps the base.
    await page.evaluate(({x,z})=>__hummer.teleport(x,z,0),surfaces.pool)
    assert.equal((await step(.06)).kind,'miss')
    assert.equal(await q('.line-score strong').textContent(),'21')
    await press('Escape')
    assert.ok(await q('#play').isVisible())
    await fragment('#beat=3')
    await click('#beat')
    await q('#hud').waitFor()
    await step(.28)
    await click('#nap')
    await step(1.32)
    assert.equal(await q('#panel-name').textContent(),'A tie!')
    await click('[data-command=home]')
    assert.deepEqual(await snapshot(),original)
    assert.deepEqual((await log()).writes,[])
    await click('#play')
    await q('#hud').waitFor()
    await step(.1)
    const normal=await page.evaluate(()=>__hummer.game.snapshot())
    assert.equal(normal.purse.best,record?.purse.best??0)
    assert.equal(normal.purse.coins,record?.purse.coins??0)
    assert.deepEqual(normal.friends,record?.friends??[])
    assert.equal(normal.roaming,false,'Choosing Adventure must override a saved Free roam preference')
    assert.equal(normal.target.type,'cat','Adventure should point to the next friend after a Free roam detour')
    assert.equal(normal.player.x,spawn.x)
    assert.ok(!await q('#lineTarget').isVisible())
    await click('#pause')
    await q('#panel.pause').waitFor()
    assert.ok((await log()).writes.includes('hummer.campus.v1'))
    assert.deepEqual(errors,[])
    console.log(name,'valid / invalid, fresh score, real chain, pause, share, copy, retry, timeout, miss, tie and normal play passed')
  }finally{await page.close()}
}
try{
  await play(true,null)
  await play(true,saved)
  await play(false,saved)
}finally{await browser.close()}
