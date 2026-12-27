// Offline after fetching the public Plausible script. Every request, including the
// event endpoint, is served in memory or from staging. No test enters the dashboard.
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const [root, script] = process.argv.slice(2)
assert(root && script, 'Expected a preview directory and the self-hosted tracker file')
const html = readFileSync(join(root, 'unity/index.html'), 'utf8')
const tracker = readFileSync(script, 'utf8')
const src = html.match(/tracker.src = '([^']+)'/)[1]
const site = 'https://hummer.ash1794.me'
const api = 'https://stats.ash1794.me/api/event'
const url = site + '/unity/?utm_source=playtest&utm_campaign=class&region=in&other=private#late=8-184'
const allowed = site + '/unity/?utm_source=playtest&utm_campaign=class'
const browser = await chromium.launch({channel:'chrome',args:['--mute-audio']})
const errors = []
async function visit(scenario) {
  const page=await browser.newPage({viewport:{width:1152,height:740},serviceWorkers:'block'})
  const events=[]
  let scripts=0
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/*',async route=>{
    const req=route.request()
    const target=new URL(req.url())
    if(target.href===src) {
      scripts++
      if(scenario==='blocked')return route.abort()
      if(scenario==='slow')await new Promise(resolve=>setTimeout(resolve,400))
      return route.fulfill({contentType:'application/javascript',body:tracker})
    }
    if(target.href===api && req.method()==='POST') {
      events.push(JSON.parse(req.postData()))
      return route.fulfill({status:202,headers:{'Access-Control-Allow-Origin':'*'},body:'ok'})
    }
    if(target.origin===site) {
      if(target.pathname==='/unity/')return route.fulfill({contentType:'text/html',body:html})
      if(target.pathname.endsWith('Web.loader.js')) {
        if(scenario==='failure')return route.abort()
        if(scenario!=='play' && scenario!=='blocked')
          return route.fulfill({body:'window.createUnityInstance=async()=>({})',contentType:'application/javascript'})
      }
      const file=join(root,target.pathname)
      if(existsSync(file))return route.fulfill({path:file})
    }
    errors.push('Unexpected request to '+target.origin+target.pathname)
    return route.abort()
  })
  await page.addInitScript(scenario=>{
    // Enable Plausible in this fully intercepted test only.
    window.__plausible=true
    if(scenario==='gpc')Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
    if(scenario==='ignore')localStorage.setItem('plausible_ignore','true')
    if(scenario==='dnt')Object.defineProperty(navigator,'doNotTrack',{value:'1'})
  },scenario)
  await page.goto(url,{waitUntil:'domcontentloaded',referer:'https://example.org/private?secret=test'})
  if(scenario==='failure')await page.locator('#failure').waitFor({state:'visible'})
  else await page.locator('#unity-loading-container').waitFor({state:'hidden',timeout:90000})
  await page.waitForTimeout(700)
  const names=()=>events.filter(e=>e.n!=='engagement').map(e=>e.n)
  const key=async k=>{await page.keyboard.down(k);await page.waitForTimeout(140);await page.keyboard.up(k)}
  try {
    if(['gpc','dnt','ignore'].includes(scenario)) {
      assert.equal(scripts,0);assert.deepEqual(events,[])
    } else if(scenario==='blocked') {
      await page.mouse.click(10,90);await key('a');await page.waitForTimeout(1200);await key('e')
      assert.equal(scripts,1);assert.deepEqual(events,[])
      assert(await page.locator('#unity-canvas').isVisible())
    } else if(scenario==='failure') {
      assert.deepEqual(names(),['pageview','Load Failed'])
    } else {
      assert.equal(scripts,1)
      assert.deepEqual(names(),['pageview','Game Ready'])
      if(scenario==='play') {
        await page.mouse.click(10,90);await key('t');await page.waitForTimeout(1900)
        assert.deepEqual(names(),['pageview','Game Ready','Mode Opened'])
        await key('Space');await page.waitForTimeout(750);await key('c');await page.waitForTimeout(1500)
        assert.deepEqual(names(),['pageview','Game Ready','Mode Opened','Play Started','First Class Photo'])
        assert.equal(events.find(e=>e.n==='Play Started').p.mode,'Late to class')
      } else {
        await page.evaluate(()=>{
          window.hummerEvent('Class Finished','Late to class',8)
          window.hummerEvent('Friend Invited','Adventure',2)
          window.hummerEvent('private')
          window.hummerEvent('Challenge Copied','private')
          location.hash='beat=123'
        })
        await page.waitForTimeout(200)
        assert.deepEqual(names(),['pageview','Game Ready','Class Finished','Friend Invited','Challenge Copied'])
        assert.equal(events.find(e=>e.n==='Class Finished').p.photos,'8')
      }
      for(const event of events) {
        assert.equal(event.u,allowed)
        assert.equal(event.d,'hummer.ash1794.me')
        if(event.n!=='engagement')assert.equal(event.r,'https://example.org/')
        assert.equal(event.p.entry,'Class challenge')
        assert(!JSON.stringify(event).match(/(private|secret|#late|region=|beat=)/))
      }
    }
    console.log(scenario,'PASS',names().join(', '))
  } catch(error) { console.error(scenario,events);throw error }
  finally {await page.close()}
}
try {
  for(const scenario of ['slow','failure','gpc','ignore','dnt','play','blocked'])await visit(scenario)
  assert.deepEqual(errors,[])
} finally {await browser.close()}
