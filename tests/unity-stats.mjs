// The default test runs the source shell with a fake loader and tracker. Supply
// a saved tracker for integration, or a preview and tracker for real Unity input.
// Every request is intercepted. No test enters the dashboard.
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'

const args=process.argv.slice(2)
assert(args.length<=2,'node tests/unity-stats.mjs [<preview>] [<saved tracker> | --fixture]')
const root=args.length===2?args[0]:null
const assets=root||fileURLToPath(new URL('../public/',import.meta.url))
const html=root?readFileSync(join(root,'unity/index.html'),'utf8'):
  readFileSync(new URL('../Unity/Web/index.html',import.meta.url),'utf8').replaceAll('@@BUILD@@','/unity/build/test')
const src=html.match(/tracker.src = '([^']+)'/)[1]
const site='https://hummer.ash1794.me'
const api='https://stats.ash1794.me/api/event'
const campaign='?utm_source=playtest&utm_medium=early+test&utm_campaign=class'
const normal=campaign+'&region=in&other=private'
const invalid='?utm_source=private%40test&utm_medium=%2Fsecret&utm_campaign='+'a'.repeat(65)

// Model the tracker queue and transform hook. A native pageview can enable
// automatic engagement requests outside that hook, including on tab hide.
const tracker=args.length && args.at(-1)!=='--fixture'?readFileSync(args.at(-1),'utf8'):`(() => {
  const {o,q}=window.plausible;
  const send=event=>fetch('${api}',{method:'POST',body:JSON.stringify(event)});
  function track(name, options={}) {
    const event=o.transformRequest({n:name,d:location.hostname,u:location.href,r:document.referrer,p:options.props});
    if(!event)return;
    if(name==='pageview')document.addEventListener('visibilitychange',()=>{
      if(document.visibilityState==='hidden')send({...event,n:'engagement'});
    });
    send(event);
  }
  if(o.autoCapturePageviews!==false)track('pageview');
  for(const args of q)track(...args);
  window.plausible=Object.assign(track,{l:true});
})()`

const channel=process.env.CHROME_CHANNEL??'chrome'
const browser=await chromium.launch({channel:channel||undefined,args:['--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND']})
async function visit(scenario,hash='#late=8-184',entry='Class challenge'){
  const page=await browser.newPage({viewport:{width:1152,height:740},serviceWorkers:'block'})
  const events=[],errors=[],headers=[]
  const disabled=['gpc','ignore','dnt','window-dnt','portal','wrong-origin'].includes(scenario)
  const origin=scenario==='wrong-origin'?site+':7777':site
  const url=origin+'/unity/'+(scenario==='bad-utm'?invalid:normal)+hash
  const allowed=site+'/unity/'+(scenario==='bad-utm'?'':campaign)
  const referer=(scenario==='same-origin'?site:'https://example.org')+'/private?secret=test'
  let scripts=0,resume
  const held=new Promise(resolve=>{resume=resolve})
  page.on('pageerror',error=>errors.push(error.message))
  await page.context().route('**/*',async route=>{
    const req=route.request()
    const target=new URL(req.url())
    if(target.href===src&&req.method()==='GET'){
      scripts++
      headers.push(req.headers())
      if(scenario==='blocked')return route.abort()
      if(scenario==='slow')await held
      return route.fulfill({contentType:'application/javascript',body:tracker})
    }
    if(target.href===api&&req.method()==='POST'){
      headers.push(req.headers())
      events.push(JSON.parse(req.postData()))
      return route.fulfill({status:202,headers:{'Access-Control-Allow-Origin':'*'},body:'ok'})
    }
    if(target.origin===origin&&req.method()==='GET'){
      if(target.pathname==='/unity/')return route.fulfill({contentType:'text/html',body:scenario==='portal'?
        html.replace('<head>','<head><meta name="hummer-portal" content="1">'):html})
      if(target.pathname.endsWith('Web.loader.js')){
        if(scenario==='failure')return route.abort()
        if(!root||!['play','blocked'].includes(scenario))
          return route.fulfill({body:'window.createUnityInstance=async()=>({})',contentType:'application/javascript'})
      }
      if(!root&&target.pathname.endsWith('.woff2'))return route.abort()
      const file=join(assets,target.pathname)
      if(existsSync(file))return route.fulfill({path:file})
    }
    errors.push('Unexpected request to '+target.origin+target.pathname)
    return route.abort()
  })
  await page.addInitScript(scenario=>{
    window.__plausible=true
    if(scenario==='gpc')Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
    if(scenario==='ignore')localStorage.setItem('plausible_ignore','true')
    if(scenario==='dnt')Object.defineProperty(navigator,'doNotTrack',{value:'1'})
    if(scenario==='window-dnt')Object.defineProperty(window,'doNotTrack',{value:'1'})
    window.testVisibility=value=>{
      Object.defineProperty(document,'visibilityState',{value,configurable:true})
      document.dispatchEvent(new Event('visibilitychange'))
    }
    if(scenario==='hidden')window.testVisibility('hidden')
  },scenario)
  const names=()=>events.map(e=>e.n)
  const key=async k=>{await page.keyboard.down(k);await wait(140);await page.keyboard.up(k)}
  const expected=[]
  try{
    await page.goto(url,{waitUntil:'domcontentloaded',referer})
    if(scenario==='failure')await page.locator('#failure').waitFor({state:'visible'})
    else await page.locator('#unity-loading-container').waitFor({state:'hidden',timeout:root?90000:5000})
    if(scenario==='hidden'){
      assert.equal(await page.locator('head script[src]').count(),0)
      assert.equal(scripts,0)
      assert.deepEqual(events,[])
      await page.evaluate(()=>window.testVisibility('visible'))
    }
    resume()
    await page.waitForLoadState()
    if(disabled){
      assert.equal(scripts,0)
      assert(await page.evaluate(()=>!window.hummerEvent))
    }else if(scenario==='blocked'){
      if(root){await page.mouse.click(10,90);await key('a');await wait(1200);await key('e')}
      else await page.evaluate(()=>window.hummerEvent('Mode Opened','Adventure'))
      assert(await page.locator('#unity-canvas').isVisible())
    }else{
      await page.waitForFunction(()=>window.plausible?.l,null,{timeout:5000})
      expected.push('pageview',scenario==='failure'?'Load Failed':'Game Ready')
      if(scenario==='play'){
        await wait(700)
        await page.mouse.click(10,90);await key('t');await wait(1900)
        expected.push('Mode Opened')
        assert.deepEqual(names(),expected)
        await key('Space');await wait(750);await key('c');await wait(1500)
        expected.push('Play Started','First Class Photo')
        assert.equal(events.find(e=>e.n==='Play Started')?.p.mode,'Late to class')
      }else if(scenario==='interrupted'){
        await page.evaluate(()=>{
          const canvas=document.getElementById('unity-canvas')
          for(let i=0;i<2;i++)canvas.dispatchEvent(new Event('webglcontextlost'))
        })
        await page.locator('#failure').waitFor({state:'visible'})
        expected.push('Game Interrupted')
      }else if(scenario==='slow'){
        await page.evaluate(()=>{
          window.hummerEvent('Class Finished','Late to class',8)
          window.hummerEvent('Friend Invited','Adventure',2)
          window.hummerEvent('private')
          window.hummerEvent('Challenge Copied','private')
          window.plausible('engagement')
          location.hash='beat=123'
        })
        expected.push('Class Finished','Friend Invited','Challenge Copied')
      }
      await page.evaluate(()=>{window.testVisibility('hidden');window.testVisibility('visible')})
    }
    for(let i=0;events.length<expected.length&&i<100;i++)await wait(20)
    await wait(50)
    assert.equal(scripts,disabled?0:1)
    assert.deepEqual(errors,[])
    for(const header of headers)assert.equal(header.referer,undefined,'Tracker GET and event POST must omit Referer')
    assert(!names().includes('engagement'),'Unexpected automatic engagement')
    assert.deepEqual(names(),expected)
    for(const event of events){
      assert.equal(event.u,allowed)
      assert.equal(event.d,'hummer.ash1794.me')
      assert.equal(event.r,scenario==='same-origin'?null:'https://example.org/')
      assert.equal(event.p.entry,entry)
      assert.doesNotMatch(JSON.stringify(event),/private|secret|#late|region=|beat=/i)
      if(['pageview','Load Failed','Game Interrupted','Challenge Copied'].includes(event.n))assert.deepEqual(event.p,{entry})
      if(event.n==='Game Ready')assert(['Under 5s','5-10s','10-20s','20s+'].includes(event.p.load))
      if(event.n==='Class Finished')assert.deepEqual(event.p,{entry,mode:'Late to class',photos:'8',result:'All eight'})
      if(event.n==='Friend Invited')assert.deepEqual(event.p,{entry,mode:'Adventure',friends:'2'})
    }
    console.log(scenario,'PASS',names().join(', '))
  }catch(error){console.error('Failed scenario',scenario);throw error}
  finally{resume();await page.close()}
}
try{
  for(const scenario of ['slow','failure','interrupted','hidden','same-origin','bad-utm',
    'gpc','ignore','dnt','window-dnt','portal','wrong-origin','blocked'])await visit(scenario)
  for(const [entry,hashes] of [
    ['Standard',['','#late=7-31','#late=8-451','#late=8-000','#late=8-01','#late=8-0','#beat=0','#beat=10000']],
    ['Class challenge',['#late=0','#late=8','#late=8-1','#late=8-450']],
    ['Coin challenge',['#beat=1','#beat=9999']]
  ])for(const hash of hashes)await visit('entry '+hash,hash,entry)
  if(root)await visit('play')
}finally{await browser.close()}
