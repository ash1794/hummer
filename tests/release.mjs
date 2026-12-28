// node tests/release.mjs [directory] [--exported] [--url http://127.0.0.1:4173/]
// Build without local .env files. If given a directory (e.g. dist), also check
// that it contains exactly this release. Never write into the candidate.
// --exported projects the reference to the earlier browser source export.
// --url adds a signed-out browser test to an already-running local preview.
// Reports and screenshots go under checks/distribution/browser-<port>/.
import assert from 'node:assert/strict'
import {mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs'
import {join, relative, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import {gzipSync} from 'node:zlib'
import {build, normalizePath} from 'vite'
import sharp from 'sharp'
import validator from 'gltf-validator'
import {soloIndex} from '../ops/source-export.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const read=path=>readFileSync(join(root,path),'utf8')
const site='https://hummer.ash1794.me/'
function options(args){
  let candidate,preview,exported=false
  for(let i=0;i<args.length;i++){
    const arg=args[i]
    if(arg==='--exported'){
      assert(!exported,'Provide --exported only once')
      exported=true
    }else if(arg==='--url'||/^https?:/.test(arg)){
      assert(!preview,'Provide a single local preview URL')
      preview=new URL(arg==='--url'?args[++i]:arg)
      assert(['127.0.0.1','localhost','[::1]'].includes(preview.hostname)&&
        ['http:','https:'].includes(preview.protocol)&&preview.href===preview.origin+'/',
        'Use the root of an existing loopback preview server')
    }else{
      assert(!arg.startsWith('-')&&!candidate,'Expected an optional directory, --exported and --url <local preview>')
      candidate=resolve(arg)
    }
  }
  assert(!exported||candidate,'Provide the exported build directory with --exported')
  return {candidate,preview,exported}
}
const browserPackages=['@fontsource-variable/atkinson-hyperlegible-next','@fontsource-variable/newsreader','three']
const packages=[...browserPackages,'ws']
const publicNames=files(join(root,'public'),false)
const publicFiles=[
  'garden.mp3','golden-hour.mp3','mew0.mp3','mew1.mp3','purr.mp3',
  ...publicNames.filter(name=>/^mew[2-9]\.mp3$/.test(name)),
  'hummer.svg','hummer.webp','tea.webp','paper.png','postcard.jpg','licenses.txt'
]
const coat='model/hummer-coat.glb', atlas='model/coat-atlas.webp'
const origins=new Set([
  'index.html',coat,atlas,
  'node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2',
  ...['normal','italic'].map(style=>'node_modules/@fontsource-variable/newsreader/files/newsreader-latin-wght-'+style+'.woff2')
])

function checkDependencies(){
  const manifest=JSON.parse(read('package.json'))
  const lock=JSON.parse(read('package-lock.json'))
  const installed=Object.entries(lock.packages)
    .filter(([path,entry])=>path && !entry.dev).map(([path])=>path).sort()
  assert.deepEqual(Object.keys(manifest.dependencies).sort(),packages,'Review runtime dependencies')
  assert.deepEqual(installed,packages.map(pkg=>'node_modules/'+pkg),'Review transitive runtime dependencies')
  const ws=lock.packages['node_modules/ws'].version
  assert.equal(manifest.dependencies.ws,ws,'Pin the room relay dependency to its exact lockfile version')
  assert.equal(JSON.parse(read('node_modules/ws/package.json')).version,ws,'Run npm ci before testing')
  assert.equal(read('server/licenses.txt').trim(),read('node_modules/ws/LICENSE').trim(),'Update the server-only ws notice')
}

// List only the two directories Vite uses. Reject links and unexpected
// directories without traversing them, even if they would normally be hidden.
function files(dir,allowAssets=true){
  const result=[]
  for(const item of readdirSync(dir,{withFileTypes:true})){
    if(allowAssets && item.isDirectory() && item.name==='assets'){
      for(const file of files(join(dir,'assets'),false))result.push('assets/'+file)
    }else{
      assert(item.isFile(),'Unexpected directory or symlink in release')
      result.push(item.name)
    }
  }
  return result.sort()
}

export function checkNotices(text){
  for(const pkg of [...browserPackages,'rolldown']){
    const license=read('node_modules/'+pkg+'/LICENSE').trim()
    assert(text.includes(license),'Missing or outdated license for '+pkg)
  }
  const vite=read('node_modules/vite/LICENSE.md').split('# Licenses of bundled dependencies')[0]
  assert(text.includes(vite.slice(vite.indexOf('MIT License')).trim()),'Missing or outdated Vite notice')
  const fsr=read('src/fsr.js').match(/^\/\*!\s*([\s\S]*?)\s*\*\//)?.[1]
  assert(fsr?.includes('Advanced Micro Devices')&&fsr.includes('Michal Drobot')&&text.includes(fsr),
    'Missing or outdated FidelityFX FSR 1 notices')
}

function checkCode(name,text,names){
  // Share and canonical links are inert metadata. The loaded assets still
  // have to belong to this release, including the card when fetched locally.
  let safe=text.replaceAll('http://www.w3.org/2000/svg','').replaceAll('http://www.w3.org/1999/xhtml','')
  if(name==='index.html'){
    const values=new Map()
    safe=safe.replace(/<(?:meta|link)\b[^>]*>/gi,tag=>{
      const key=tag.match(/\s(?:property|name|rel)=["']([^"']+)["']/i)?.[1]
      if(!['og:image','og:image:width','og:image:height','og:image:secure_url','twitter:image',
        'canonical','og:url','og:title','og:type','og:description','twitter:card','description'].includes(key))return tag
      assert(!values.has(key),'Duplicate metadata field '+key)
      const value=tag.match(/\s(?:content|href)=(["'])(.*?)\1/i)?.[2]
      assert(value?.trim(),'Empty metadata field '+key)
      values.set(key,value)
      if(['og:image','og:image:secure_url','twitter:image','canonical','og:url'].includes(key)){
        assert.equal(value,['canonical','og:url'].includes(key)?site:site+'postcard.jpg','Unexpected metadata URL in '+key)
        return tag.replace(value,'')
      }
      return tag
    })
    const maker='<a class="maker" href="https://ash1794.me/" target="_blank" rel="noopener noreferrer"'
    assert(safe.includes(maker),'Missing author link or new-tab protection')
    assert(safe.includes('Game by <b>Ashwin</b><small>ash1794</small>'),'Missing two-line author credit')
    safe=safe.replace(maker,'<a class="maker"')
    for(const key of ['description','og:description','og:image'])assert(values.has(key),'Missing '+key)
    assert.equal(values.get('og:title'),'Hummer on Campus')
    assert.equal(values.get('og:type'),'website')
    assert.equal(values.get('twitter:card'),'summary_large_image')
    if(values.has('og:image:width')||values.has('og:image:height')){
      assert.equal(values.get('og:image:width'),'1200')
      assert.equal(values.get('og:image:height'),'630')
    }
  }
  assert(!/WebSocket|EventSource|sendBeacon|hummer\.sharing|sharingAsk|shareCampus|Visiting cats|["']\/walk(?:["'?#])/i.test(text),
    'Network or shared-walk hook in solo release: '+name)
  assert(!/(?:https?|wss?):\/\/|["'`]\/\/[\w.-]/i.test(safe),'External URL in '+name)
  assert(!/sourceMappingURL|__hummer|@vite\/client|\/@fs\/|\/Users\/|\/home\/|design\/reference|ops\/private|markings\.png|;base64,/i.test(text),
    'Development artifact or embedded data in '+name)
  for(const [,path] of text.matchAll(/(?:\b(?:src|href)=|url\()["']?\/([^"')\s]+)/g)){
    assert(names.has(path),'Broken reference in '+name+' to '+path)
    if(name==='index.html')assert(!/\.glb$|\.mp3$|\/coat-atlas-/.test(path),'Heavy preload on title screen: '+path)
  }
}

function checkGraph(output){
  // Vite resolves a worktree's node_modules link to its physical directory.
  // Keep checking every package against the same narrow source allowlist.
  const deps=realpathSync(join(root,'node_modules'))+sep
  function source(file){
    const path=resolve(root,file)
    return normalizePath(path.startsWith(deps)?'node_modules/'+path.slice(deps.length):relative(root,path))
  }
  const products=new Map(output.map(item=>[item.fileName,item]))
  const sources=new Map()
  for(const item of output){
    const {fileName}=item
    assert(/^(index\.html|assets\/[\w-]+\.(?:css|js|woff2|glb|webp))$/.test(fileName),'Unexpected output: '+fileName)
    if(item.type==='asset'){
      assert(item.originalFileNames.length,'Unknown asset source: '+fileName)
      for(const path of item.originalFileNames){
        const src=source(path)
        assert(origins.has(src),'Unapproved asset: '+src)
        sources.set(src,fileName)
      }
      continue
    }
    for(const id of item.moduleIds){
      if(/^\0vite\/(?:modulepreload-polyfill|preload-helper)\.js$/.test(id)||id==='\0rolldown/runtime.js')continue
      const src=source(id)
      assert(!/^src\/(?:walk|sharing|visitors)\.(?:js|css)$/.test(src),'Shared module in solo release: '+src)
      assert(/^(?:index\.html|src\/[\w/-]+\.(js|css)|node_modules\/three\/(build|examples\/jsm)\/[\w./-]+\.js)$/.test(src),
        'Unapproved browser module: '+src)
    }
    for(const dep of [...item.imports,...item.dynamicImports]){
      assert(products.has(dep),'Missing or external import from '+fileName)
    }
  }
  for(const src of origins)assert(sources.has(src),'Missing production asset: '+src)

  // The title screen should not pay for WebGL or the model before Play.
  const initial=new Set(output.filter(x=>x.isEntry))
  assert(initial.size,'Missing entry point')
  for(const item of initial){
    assert(!item.moduleIds.some(id=>id.includes('/node_modules/three/')),'Three.js loaded at startup')
    for(const dep of item.imports)initial.add(products.get(dep))
  }
  return sources
}

async function checkModel(bytes){
  const {issues}=await validator.validateBytes(bytes,{maxIssues:5})
  assert.equal(issues.numErrors+issues.numWarnings,0,JSON.stringify(issues.messages))
  const json=bytes.toString('utf8',20,20+bytes.readUInt32LE(12))
  checkCode('coat metadata',json,new Set())
  const doc=JSON.parse(json)
  assert(!doc.images?.length && doc.buffers.every(b=>!b.uri),'Coat must not embed images or fetch external data')
  const part=doc.meshes[0].primitives[0]
  assert(doc.skins.length && part.targets[0].POSITION!=null,'Missing motion rig or fur morph')
  // A valid GLB can still attach the wrong limbs if the rig was reordered.
  const {createCat}=await import('../src/cat.js')
  const bones=createCat(0).root.children[0].skeleton.bones
  assert.deepEqual(doc.skins[0].joints.map(id=>doc.nodes[id].name),bones.map((b,i)=>b.name+'_'+i),
    'Coat and runtime joint order differ. Rebuild the coat.')
  for(const key of ['POSITION','NORMAL','COLOR_0','JOINTS_0','WEIGHTS_0','_SURFACE','_PIGMENT']){
    assert(key in part.attributes,'Coat missing '+key)
  }
}

async function checkImage(name,bytes,isAtlas){
  const image=sharp(bytes)
  const info=await image.metadata()
  assert.equal(info.format,name.endsWith('.jpg')?'jpeg':name.split('.').pop(),'Unexpected format in '+name)
  assert(!info.exif && !info.xmp && !info.iptc && !info.comments?.length,'Image metadata in '+name)
  if(name==='postcard.jpg')assert.deepEqual([info.width,info.height],[1200,630],'Unexpected share card dimensions')
  if(!isAtlas)return
  assert.deepEqual([info.width,info.height],[1536,1024])
  // Even a renamed or partially blanked turnaround is a leak. Only the two
  // reviewed islands and their mip padding can contain non-neutral pixels.
  const pixels=await image.toColourspace('srgb').removeAlpha().raw().toBuffer()
  let flank=false,face=false
  for(let i=0;i<pixels.length;i+=3){
    if(pixels[i]===pixels[0] && pixels[i+1]===pixels[1] && pixels[i+2]===pixels[2])continue
    const x=(i/3)%info.width,y=Math.floor(i/3/info.width)
    if(x>=178 && x<=557 && y>=168 && y<=347)flank=true
    else if(x>=693 && x<=1092 && y>=548 && y<=970)face=true
    else assert.fail('Unmasked artwork in coat atlas')
  }
  assert(face && flank,'Missing pigment in coat atlas')
}

function checkAudio(name,bytes){
  // The encoder adds a single ID3v2 TSSE frame. Reject embedded artwork,
  // comments and other tags until they have been deliberately reviewed.
  let offset=0
  if(bytes.toString('ascii',0,3)==='ID3'){
    const size=bytes.subarray(6,10).reduce((n,v)=>n*128+v,0)
    offset=10+size
    assert(/^(?:TSSE.{6}[\x00\x03]Lavf[\d.]+)?\x00*$/s.test(bytes.toString('latin1',10,offset)),
      'Unexpected ID3 metadata in '+name)
  }
  assert(bytes[offset]===255 && (bytes[offset+1]&224)===224,'Missing MPEG frame in '+name)
  assert(bytes.subarray(-128,-125).toString('latin1')!=='TAG','Unexpected ID3v1 metadata in '+name)
}

// An existing local production preview is the only network destination.
// Byte comparison also catches a server that quietly serves a different build.
async function checkPreview(base,dir,names){
  const {chromium}=await import('playwright')
  const out=join(workspace,'browser-'+(base.port||'default'))
  mkdirSync(out,{recursive:true})
  const files=[]
  for(const name of names){
    const response=await fetch(new URL(name==='index.html'?'/':name,base),{
      redirect:'manual',signal:AbortSignal.timeout(10000)
    })
    assert.equal(response.status,200,'Not served locally: '+name)
    assert(!response.headers.has('set-cookie'),'Unexpected cookie on '+name)
    const bytes=Buffer.from(await response.arrayBuffer())
    assert(bytes.equals(readFileSync(join(dir,name))),'Preview differs from the release: '+name)
    const type=response.headers.get('content-type')?.split(';')[0]
    if(name==='postcard.jpg')assert.equal(type,'image/jpeg')
    files.push({name,type,bytes:bytes.length})
  }
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-default-apps']})
  const report={version:browser.version(),files,profiles:[]}
  try{
    for(const touch of [false,true]){
      const profile={device:touch?'touch':'desktop',requests:[],errors:[],websockets:0}
      report.profiles.push(profile)
      await exercisePreview(browser,base,names,out,touch,profile)
      profile.passed=true
      console.log('Solo preview',profile.device,profile.requests.length,'local requests, zero sockets, warm offline play verified')
    }
  }finally{
    writeFileSync(join(out,'trace.json'),JSON.stringify(report,null,2))
    await browser.close()
  }
}

async function exercisePreview(browser,base,names,out,touch,trace){
  const viewport=touch?{width:390,height:844}:{width:1440,height:900}
  const context=await browser.newContext({viewport,deviceScaleFactor:1,isMobile:touch,hasTouch:touch,serviceWorkers:'block'})
  let stage='title',offline=false
  const {errors,requests}=trace
  assert.equal((await context.cookies()).length,0)
  await context.routeWebSocket('**/*',socket=>{
    trace.websockets++
    errors.push('Unexpected WebSocket')
    return socket.close()
  })
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    const name=url.pathname==='/'?'index.html':url.pathname.slice(1)
    const allowed=url.origin===base.origin&&!url.search&&!url.username&&!url.password&&names.has(name)
    if(offline||!allowed||req.method()!=='GET'||req.postData()!=null){
      errors.push('Blocked '+req.method()+' during '+stage+' ('+(allowed?name:'outside release')+')')
      return route.abort()
    }
    requests.push({stage,name,type:req.resourceType()})
    return route.continue()
  })
  await context.addInitScript(()=>{
    const audit=window.releaseAudit={local:localStorage.length,session:sessionStorage.length,violations:[]}
    document.addEventListener('securitypolicyviolation',e=>audit.violations.push(e.effectiveDirective))
  })
  const page=await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(e.message.slice(0,180)))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))})
  page.on('response',r=>{if(!r.ok())errors.push('Unexpected HTTP '+r.status)})
  page.on('requestfailed',r=>errors.push('Request failed in '+stage+' '+r.resourceType()))
  const press=selector=>touch?page.locator(selector).tap():page.locator(selector).click()
  const mode=name=>page.waitForFunction(n=>document.body.dataset.mode===n,name)
  const shot=name=>page.screenshot({path:join(out,trace.device+'-'+name+'.png')})
  try{
    const doc=await page.goto(base.href,{waitUntil:'networkidle'})
    const header=await doc.headerValue('content-security-policy')
    const meta=await page.evaluate(async()=>{
      await document.fonts.ready
      const get=q=>document.querySelector(q)
      const content=q=>get(q)?.content
      return {title:document.title,description:content('meta[name=description]'),
        og:Object.fromEntries(Array.from(document.querySelectorAll('meta[property^="og:"]'),m=>[m.getAttribute('property'),m.content])),
        card:content('meta[name="twitter:card"]'),canonical:get('link[rel="canonical"]')?.href,
        csp:content('meta[http-equiv="Content-Security-Policy" i]'),
        modes:['#late','#play','#roamStart'].map(id=>get(id)?.innerText.replace(/\s+/g,' ').trim()),
        viewport:[innerWidth,innerHeight],signedOut:!get('input[type=password],#sharingAsk,#shareCampus'),
        debug:'__hummer' in window,initial:[window.releaseAudit.local,window.releaseAudit.session]}
    })
    trace.meta=meta
    trace.csp=header||meta.csp||null
    assert.deepEqual(meta.initial,[0,0])
    assert.deepEqual(meta.viewport,[viewport.width,viewport.height])
    assert(meta.signedOut&&!meta.debug)
    assert.match(meta.modes[0],/Late to class.*45s.*Jump.*Pose.*8 students.*photos/)
    assert.match(meta.modes[1],/Adventure.*Story.*Invite 5 cats.*sunset nap/)
    assert.match(meta.modes[2],/Free roam.*No timer.*butterflies.*coins.*bandanas/)
    assert(meta.title.includes('Hummer on Campus')&&meta.description)
    assert.equal(meta.og['og:title'],'Hummer on Campus')
    assert.equal(meta.og['og:type'],'website')
    assert(meta.og['og:description'])
    assert.equal(meta.card,'summary_large_image')
    assert.equal(meta.og['og:image'],site+'postcard.jpg')
    if(meta.canonical)assert.equal(meta.canonical,site)
    if(meta.og['og:url'])assert.equal(meta.og['og:url'],site)
    assert(!requests.some(r=>/\.glb$|\.mp3$|\/coat-atlas-|^postcard\.jpg$/.test(r.name)),'Heavy asset on title')
    await shot('title')
    stage='card'
    // Test the card like a crawler while keeping the public origin untouched.
    const size=await page.evaluate(async path=>{
      const image=new Image()
      image.src=path
      await image.decode()
      return [image.naturalWidth,image.naturalHeight]
    },new URL(meta.og['og:image']).pathname)
    assert.deepEqual(size,[1200,630])
    trace.card=size
    stage='settings'
    await press('#settings')
    await page.locator('#panel button[data-command=close]').last().waitFor()
    assert.equal(await page.locator('#shareCampus,#sharingAsk').count(),0)
    await page.keyboard.press('Escape')
    stage='play'
    await press('#play')
    await mode('game')
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(850)
    assert(requests.some(r=>r.name.endsWith('.glb')))
    assert(requests.some(r=>r.name.includes('/coat-atlas-')))
    trace.canvas=await page.evaluate(()=>{
      const canvas=document.querySelector('#world'),gl=canvas.getContext('webgl2')
      return {width:canvas.width,height:canvas.height,ready:!!gl&&!gl.isContextLost()}
    })
    assert(trace.canvas.ready&&!await page.evaluate(()=>'__hummer' in window))
    await shot('game')
    // Cut connectivity after all game assets are loaded. Studio may use
    // another lazy chunk, so restore local access before changing scenes.
    stage='offline'
    offline=true
    await context.setOffline(true)
    await press('#actions [data-action=purr]')
    await page.locator('#actions [data-action=purr][aria-pressed=true]').waitFor()
    await press('#view')
    await mode('photo')
    await press('#light')
    // A real player can still save a local photo after losing connectivity.
    // Chrome's temporary download disappears when this context closes.
    await press('#capture')
    const frame=await page.locator('.photo-review img').evaluate(async image=>{
      await image.decode()
      return [image.naturalWidth,image.naturalHeight]
    })
    const [download]=await Promise.all([page.waitForEvent('download'),press('#save-photo')])
    assert(download.url().startsWith('blob:'+base.origin+'/'),'Photo left this browser')
    const image=sharp(await download.path())
    const {format,width,height}=await image.metadata()
    assert.equal(format,'jpeg')
    assert.deepEqual([width,height],frame)
    assert((await image.stats()).channels.slice(0,3).some(channel=>channel.stdev>5),'Blank photo')
    trace.offlinePhoto={format,width,height}
    await press('#back-photo')
    await mode('game')
    await page.waitForTimeout(750)
    await context.setOffline(false)
    offline=false
    stage='studio'
    await press('#pause')
    await press('#panel button[data-command=home]')
    await mode('home')
    await press('#meet')
    await mode('studio')
    await press('#angles [data-angle=portrait]')
    await page.locator('#angles [data-angle=portrait][aria-pressed=true]').waitFor()
    await page.waitForTimeout(950)
    await shot('portrait')
    await press('#leave-studio')
    await mode('home')
    stage='free-roam'
    await press('#roamStart')
    await mode('game')
    assert.equal(await page.locator('#roam').getAttribute('aria-pressed'),'true')
    assert(await page.locator('#quest').isHidden())
    await shot('free-roam')
    await press('#pause')
    await press('#panel button[data-command=home]')
    await mode('home')
    trace.violations=await page.evaluate(()=>window.releaseAudit.violations)
    if(!touch){
      // The private mode may have been tested on this origin previously.
      // Its stored preference must never activate networking in solo play.
      stage='returning'
      await page.evaluate(()=>localStorage.setItem('hummer.sharing.v1','allow'))
      await page.reload({waitUntil:'networkidle'})
      await press('#play')
      await mode('game')
      assert.equal(await page.locator('#roam').getAttribute('aria-pressed'),'false')
      assert.equal(await page.locator('#objective').textContent(),'Invite 5 cats')
      await page.waitForTimeout(1050)
      assert.equal(await page.locator('#sharingAsk,#shareCampus').count(),0)
      trace.violations.push(...await page.evaluate(()=>window.releaseAudit.violations))
      trace.legacyConsentIgnored=trace.websockets===0
    }
    assert.deepEqual(trace.violations,[])
    assert.equal((await context.cookies()).length,0)
    assert.deepEqual(errors,[])
  }finally{await context.close()}
}

async function audit(dir,{candidate,preview,exported}){
  const plugins=exported?[{name:'solo-source',transformIndexHtml:{order:'pre',handler:soloIndex}}]:[]
  const {output}=await build({root,mode:'production',envDir:false,configLoader:'native',plugins,
    logLevel:'error',build:{outDir:dir,emptyOutDir:false}})
  const sources=checkGraph(output)
  const expected=[...publicFiles,...output.map(x=>x.fileName)].sort()
  assert.deepEqual(files(dir),expected,'Unexpected or missing build files')
  if(candidate)assert(isDeepStrictEqual(files(candidate),expected),'Candidate has extra, missing or stale files')
  const names=new Set(expected)
  let total=0,js=0,jsGzip=0
  for(const name of expected){
    const bytes=readFileSync(join(dir,name))
    assert(bytes.length,'Empty file: '+name)
    if(candidate)assert(bytes.equals(readFileSync(join(candidate,name))),'Candidate differs: '+name)
    total+=bytes.length
    if(name.endsWith('.js')){js+=bytes.length;jsGzip+=gzipSync(bytes).length}
    if(/\.(?:css|js|html|svg)$/.test(name))checkCode(name,bytes.toString(),names)
    if(name==='licenses.txt')checkNotices(bytes.toString())
    if(name===sources.get(coat))await checkModel(bytes)
    if(name.endsWith('.mp3'))checkAudio(name,bytes)
    if(/\.(?:webp|png|jpg)$/.test(name))await checkImage(name,bytes,name===sources.get(atlas))
  }
  const kb=n=>Math.round(n/1000)+' kB'
  if(preview)await checkPreview(preview,dir,names)
  console.log('Release verified.',expected.length,'files,',kb(total),'total,',kb(js),'JS ('+kb(jsGzip)+' gzip).')
  if(candidate)console.log('Candidate matches the isolated build.')
}

const workspace=join(root,'checks/distribution')
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=options(process.argv.slice(2))
  // Keep Vite's generated module IDs stable even when called from a parent folder.
  process.chdir(root)
  checkDependencies()
  assert(publicNames.includes('postcard.jpg'),'Missing approved share image public/postcard.jpg')
  assert.deepEqual(publicNames,publicFiles.sort(),'Review the public directory before copying')
  mkdirSync(workspace,{recursive:true})
  const dir=mkdtempSync(join(workspace,'release-'))
  try{await audit(dir,args)}finally{rmSync(dir,{recursive:true,force:true})}
}
