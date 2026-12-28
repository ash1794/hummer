// Play the exact static release on a clean origin, with production Brotli
// responses. Simulate a failed bootstrap, a retry on mobile and a warm refresh.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFileSync,mkdirSync,writeFileSync,existsSync,readdirSync} from 'node:fs'
import {extname,join} from 'node:path'
import {brotliDecompressSync} from 'node:zlib'
import {chromium,devices} from 'playwright'
import sharp from 'sharp'

const [site,tag,rateArg='12']=process.argv.slice(2)
assert(site && tag && /^[a-zA-Z0-9-]+$/.test(tag))
const out=join('checks/engine',tag)
const rate=Number(rateArg)
assert(rate>0&&rate<=1000)
mkdirSync(out,{recursive:true})
const builds=readdirSync(join(site,'unity/build')).filter(p=>/^[\da-f]{24}$/.test(p))
assert.equal(builds.length,1)
const id=builds[0], prefix='/unity/build/'+id+'/'
const files=['Web.data','Web.framework.js','Web.wasm','Web.loader.js']
const responses=new Map(),seen=[],errors=[]
const mime={'.html':'text/html','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml','.js':'text/javascript','.wasm':'application/wasm','.data':'application/octet-stream'}
for(const path of ['/unity/index.html','/hummer.webp','/hummer.svg',
    ...files.map(f=>prefix+f),...readdirSync(join(site,prefix,'fonts')).filter(f=>f.endsWith('.woff2')).map(f=>prefix+'fonts/'+f)]){
  const file=join(site,path), hasBr=existsSync(file+'.br')
  const bytes=readFileSync(file+(hasBr?'.br':''))
  if(hasBr)assert(brotliDecompressSync(bytes).equals(readFileSync(file)),path)
  const headers={'Content-Type':mime[extname(path)],'Content-Length':bytes.length,
    'Cache-Control':path.startsWith(prefix)?'public, max-age=31536000, immutable':'no-cache',
    'X-Content-Type-Options':'nosniff',...(hasBr?{'Content-Encoding':'br'}:{})}
  responses.set(path,{headers,bytes})
}
let failOnce=true
const server=createServer((req,res)=>{
  const {pathname:path,search}=new URL(req.url,'http://localhost/')
  seen.push(path)
  if(path==='/'||path==='/unity'){
    res.writeHead(302,{Location:'/unity/'+search,'Cache-Control':'no-store','Referrer-Policy':'strict-origin'})
    return res.end()
  }
  if(failOnce && path===prefix+'Web.loader.js'){
    failOnce=false
    res.writeHead(503,{'Cache-Control':'no-store'})
    return res.end()
  }
  const asset=responses.get(path==='/unity/'?'/unity/index.html':path)
  if(!asset){res.writeHead(404);return res.end()}
  res.writeHead(200,asset.headers)
  res.end(asset.bytes)
})
await new Promise((ok,err)=>server.once('error',err).listen(0,'127.0.0.1',ok))
const origin='http://127.0.0.1:'+server.address().port
let browser
try{
  const device={...devices['Pixel 7'],viewport:{width:390,height:844},screen:{width:390,height:844}}
  const options={channel:'chrome',args:['--mute-audio']}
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
  await page.goto(origin+'/'+query+'#late=2')
  assert.equal(page.url(),origin+'/unity/'+query+'#late=2','Redirect lost query or fragment')
  const retry=page.locator('#retry')
  await retry.waitFor({state:'visible',timeout:6000})
  assert.match(await page.locator('#message').textContent(),/connection/i)
  await shot('failed')
  assert(!failOnce)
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
  server.closeAllConnections()
  server.close()
}
