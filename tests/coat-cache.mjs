// node tests/coat-cache.mjs [local production preview URL]
// The HTTP cache is deliberately disabled for every load, including reload.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync} from 'node:fs'
import {chromium} from 'playwright'

const origin=new URL(process.argv[2]||'http://127.0.0.1:4173/')
assert.ok(['127.0.0.1','localhost','[::1]'].includes(origin.hostname)&&origin.href===origin.origin+'/')
const source=readFileSync(new URL('../model/hummer-coat.glb',import.meta.url))
const digest=createHash('sha256').update(source).digest('hex')
const dir='checks/coat-replay/'
mkdirSync(dir,{recursive:true})

const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']})
try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'})
  const page=await context.newPage()
  const session=await context.newCDPSession(page)
  await session.send('Network.enable')
  await session.send('Network.setCacheDisabled',{cacheDisabled:true})
  const requests=[],errors=[]
  let expected=0
  await context.routeWebSocket('**/*',()=>errors.push('Unexpected socket'))
  await context.route('**/*',route=>{
    const request=route.request(),url=new URL(request.url())
    if(url.origin!==origin.origin||request.method()!=='GET'){
      errors.push('Unexpected destination or method')
      return route.abort()
    }
    if(url.pathname.endsWith('.glb')){
      requests.push(url.href)
      if(!expected)return route.abort()
    }
    return route.continue()
  })
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    const fault=sessionStorage.getItem('coat-test')
    const denied=()=>{throw new DOMException('Blocked for test','SecurityError')}
    if(fault==='unavailable')Object.defineProperty(window,'caches',{get:denied})
    if(fault==='denied')CacheStorage.prototype.open=async()=>denied()
    if(fault==='stalled')CacheStorage.prototype.open=()=>new Promise(()=>{})
    if(fault==='unreadable')Cache.prototype.match=async()=>denied()
    if(fault==='digest')Object.defineProperty(crypto.subtle,'digest',{value:async()=>denied()})
    if(fault==='full')Cache.prototype.put=async()=>{
      window.quotaTest=true
      throw new DOMException('Full for test','QuotaExceededError')
    }
  })
  const storage='hummer.coat.v1'
  const validate=async url=>{
    await page.waitForFunction(async([storage,url])=>{
      const keys=await (await caches.open(storage)).keys()
      return keys.length===1&&keys[0].url===url
    },[storage,url])
    const cached=await page.evaluate(async([storage,url])=>{
      const bytes=await (await (await caches.open(storage)).match(url)).arrayBuffer()
      const hash=await crypto.subtle.digest('SHA-256',bytes)
      return [bytes.byteLength,Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')]
    },[storage,url])
    assert.deepEqual(cached,[source.length,digest])
  }
  const run=async(label,count,studio=false)=>{
    const start=requests.length
    expected=0
    if(label==='first')await page.goto(origin.href)
    else{
      await page.evaluate(label=>sessionStorage.setItem('coat-test',label),label)
      await page.reload()
    }
    await page.waitForSelector('#play')
    assert.equal(requests.length,start,'Heavy asset requested before Play')
    assert.equal(await page.evaluate(()=>'__hummer' in window),false,'Use a production preview')
    expected=count
    const now=performance.now()
    await page.tap(studio?'#meet':'#play')
    await page.waitForSelector(studio?'#studio':'#hud',{timeout:15000})
    const elapsed=Math.round(performance.now()-now)
    assert.equal(requests.length-start,count,label+' GLB requests')
    assert.ok(await page.evaluate(()=>!document.querySelector('#world').getContext('webgl2').isContextLost()))
    assert.deepEqual(errors,[])
    console.log(label,count,'GLB request(s)',elapsed,'ms to',studio?'studio':'HUD')
    if(['first','reload','repaired'].includes(label))await page.screenshot({path:dir+label+'.png'})
  }
  await run('first',1)
  const url=requests[0]
  assert.match(new URL(url).pathname,/^\/assets\/hummer-coat-[\w-]{8,}\.glb$/)
  await validate(url)
  await run('reload',0)
  await page.evaluate(()=>localStorage.setItem('hummer.campus.v1',JSON.stringify({
    version:1,physical:true,friends:[0,1,2,3,4],finished:true,purse:{best:108,coins:260}
  })))
  await run('completed-game',0)
  assert.equal(await page.locator('#task').textContent(),'Explore campus')
  await run('portrait',0,true)
  // Corrupt a valid-looking model without changing its length or GLB header.
  await page.evaluate(async([storage,url])=>{
    const cache=await caches.open(storage)
    const data=new Uint8Array(await (await cache.match(url)).arrayBuffer())
    data[data.length-1]^=1
    await cache.put(url,new Response(data))
  },[storage,url])
  await run('repaired',1)
  await validate(url)
  await run('warm-repair',0,true)
  await page.evaluate(async([storage,url])=>{
    const cache=await caches.open(storage)
    await cache.delete(url)
    await cache.put(url.replace(/-[\w-]+\.glb$/,'-oldbuild.glb'),new Response('older build'))
    await (await caches.open('another-app')).put('/keep',new Response('keep'))
  },[storage,url])
  await run('new-build',1,true)
  await validate(url)
  assert.equal(await page.evaluate(async()=>!!await (await caches.open('another-app')).match('/keep')),true)
  await page.evaluate(storage=>caches.delete(storage),storage)
  await run('full',1,true)
  await page.waitForFunction(()=>window.quotaTest)
  for(const fault of ['denied','unavailable','unreadable','digest','stalled'])await run(fault,1,true)
  assert.ok(requests.every(request=>request===url))
  await context.close()
}finally{await browser.close()}
