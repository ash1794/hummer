// Play the exact static release on a clean origin, with production Brotli
// responses. Simulate a failed bootstrap, a retry on mobile and a warm refresh.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {serveSite} from './unity-host.mjs'
import {chromium,devices} from 'playwright'
import sharp from 'sharp'

const [site,tag,rateArg='12']=process.argv.slice(2)
assert(site && tag && /^[a-zA-Z0-9-]+$/.test(tag))
const out=join('checks/engine',tag)
const rate=Number(rateArg)
assert(rate>0&&rate<=1000)
mkdirSync(out,{recursive:true})
const errors=[]
const host=await serveSite(site,{failOnce:true})
const {id,prefix,files,seen,origin}=host
let browser
try{
  const device={...devices['Pixel 7'],viewport:{width:390,height:844},screen:{width:390,height:844}}
  const options={channel:(process.env.CHROME_CHANNEL??'chrome')||undefined,args:['--mute-audio']}
  const privateWindow=process.env.PRIVATE_WINDOW==='1'
  browser=privateWindow?await chromium.launch(options):await chromium.launchPersistentContext('',{...options,...device})
  const page=privateWindow?await browser.newPage(device):await browser.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  // A Playwright page.route disables the HTTP cache and defeats the warm-start test.
  // Stop external traffic at request time and keep the browser cache in play.
  cdp.on('Fetch.requestPaused',async({requestId,request,resourceType})=>{
    const local=request.url.startsWith(origin+'/')||/^(blob:|data:)/.test(request.url)
    if(!local)errors.push('Offsite '+resourceType)
    try{
      if(local)await cdp.send('Fetch.continueRequest',{requestId})
      else await cdp.send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'})
    }catch(e){if(!page.isClosed())errors.push(e.message)}
  })
  await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]})
  const shot=async label=>page.screenshot({path:join(out,label+'.png'),scale:'css'})
  const query='?utm_source=delivery&test=one%20two'
  const [bootstrap]=await Promise.all([
    page.waitForResponse(res=>new URL(res.url()).pathname===prefix+'Web.loader.js',{timeout:9000}),
    page.goto(origin+'/'+query+'#late=2')
  ])
  assert.equal(bootstrap.status(),503,'The first loader request must fail on purpose')
  assert.equal(page.url(),origin+'/unity/'+query+'#late=2','Redirect lost query or fragment')
  const retry=page.locator('#retry')
  await retry.waitFor({state:'visible',timeout:6000})
  assert.match(await page.locator('#message').textContent(),/connection/i)
  await shot('failed')
  seen.length=0
  const menu=async label=>{
    await page.locator('#unity-loading-container').waitFor({state:'hidden',timeout:Math.ceil(500000/rate)+30000})
    await page.waitForTimeout(460)
    await shot(label)
    const rgb=await sharp(join(out,label+'.png')).resize(100).removeAlpha().raw().toBuffer()
    let gold=0
    for(let i=0;i<rgb.length;i+=3)if(rgb[i]>170&&rgb[i]>rgb[i+2]+35)gold++
    assert(gold*3/rgb.length>.05,'Menu failed to draw')
    assert.equal(new URL(page.url()).hash,'#late=2')
    return await page.evaluate(()=>({ms:Math.round(performance.now()),
      sizes:performance.getEntriesByType('resource').filter(r=>r.name.includes('/Web.')).map(r=>[new URL(r.name).pathname.split('/').pop(),r.transferSize])}))
  }
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:55,downloadThroughput:rate*125000,uploadThroughput:500000})
  await Promise.all([page.waitForEvent('domcontentloaded'),retry.tap()])
  await page.waitForTimeout(650)
  await shot('retrying')
  if(rate<=15){
    await page.waitForTimeout(9700)
    await shot('halfway')
  }
  const cold=await menu('cold')
  assert.equal(new URL(page.url()).search,query,'Retry lost campaign parameters')
  assert.deepEqual(seen.filter(p=>p.startsWith(prefix+'Web.')).sort(),files.map(f=>prefix+f).sort())
  seen.length=0
  await page.goto(origin+'/unity/?repeat=1#late=2',{waitUntil:'domcontentloaded'})
  const warm=await menu('warm')
  assert(seen.includes('/unity/'),'Return must navigate to a fresh document')
  assert.equal(warm.sizes.length,4)
  // A private context can drop large entries from its memory cache.
  // Report those transfers separately without requiring private persistence.
  const downloaded=seen.filter(p=>p.startsWith(prefix+'Web.'))
  if(!privateWindow){
    assert(warm.sizes.every(([_,size])=>size===0),'Browser bypassed its HTTP cache')
    assert.deepEqual(downloaded,[],'Warm launch redownloaded an immutable file')
  }
  assert.equal(downloaded.length,new Set(downloaded).size,'Duplicate request in one launch')
  assert.deepEqual(errors,[])
  const result={id,mbps:rate,privateWindow,cold,warm,downloaded}
  console.log(JSON.stringify(result))
  writeFileSync(join(out,'results.json'),JSON.stringify(result,null,2))
}finally{
  await browser?.close()
  host.close()
}
