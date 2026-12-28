// node tests/unity-published.mjs <origin> <staged-site-root>
// Read-only. Never follow a redirect or run the page, tracker or player.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream, lstatSync, readdirSync, readFileSync} from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import {extname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createBrotliDecompress, createGunzip} from 'node:zlib'
import {pipeline} from 'node:stream/promises'

const types={
  '.html':['text/html'],'.js':['text/javascript','application/javascript'],
  '.data':['application/octet-stream'],'.wasm':['application/wasm'],
  '.woff2':['font/woff2'],'.jpg':['image/jpeg'],'.txt':['text/plain'],
  '.svg':['image/svg+xml'],'.webp':['image/webp']
}
const fonts=['newsreader-latin-wght-normal','newsreader-latin-wght-italic','atkinson-hyperlegible-next-latin-wght-normal']
const player=['Web.loader.js','Web.framework.js','Web.wasm','Web.data']

async function digest(file,decoder){
  const hash=createHash('sha256')
  await pipeline(createReadStream(file),...decoder?[decoder]:[],hash)
  return hash.digest('hex')
}

async function inventory(root){
  const unity=join(root,'unity')
  const build=join(unity,'build')
  for(const dir of [unity,build])assert(lstatSync(dir).isDirectory(),'Expected staged directory '+dir)
  const ids=readdirSync(build)
  assert.equal(ids.length,1,'Point at one staged build')
  const id=ids[0]
  assert.match(id,/^[a-f0-9]{24}$/)
  const prefix='build/'+id+'/'
  const plain=['/hummer.webp','/hummer.svg',prefix+'hummer-on-campus.jpg',...fonts.map(f=>prefix+'fonts/'+f+'.woff2')]
  const compressed=['index.html','licenses.txt','terms.txt',...player.map(name=>prefix+name)]
  const expected=new Set([...plain.filter(f=>!f.startsWith('/')),...compressed.flatMap(f=>[f,f+'.br',f+'.gz'])])
  function visit(dir,key){
    for(const f of readdirSync(dir,{withFileTypes:true})){
      if(f.isDirectory())visit(join(dir,f.name),key+f.name+'/')
      else assert(f.isFile()&&expected.delete(key+f.name),'Unexpected or linked file '+key+f.name)
    }
  }
  visit(unity,'')
  assert.deepEqual([...expected],[],'Missing staged files')
  const html=readFileSync(join(unity,'index.html'),'utf8')
  assert(html.includes('/unity/'+prefix+'hummer-on-campus.jpg')&&html.includes('/unity/build/'+id), 'Stale player HTML')
  const checks=[]
  for(const path of [...compressed,...plain]){
    const file=path.startsWith('/')?join(root,path):join(unity,path)
    const url=path==='index.html'?'/unity/':path.startsWith('/')?path:'/unity/'+path
    const properties={url,mime:types[extname(path)],versioned:path.startsWith(prefix)}
    const info=lstatSync(file)
    assert(info.isFile()&&info.size>0,'Expected nonempty '+path)
    const sha=await digest(file)
    checks.push({...properties,encoding:'identity',size:info.size,sha})
    if(!compressed.includes(path))continue
    for(const [ext,decoder] of [['.br',createBrotliDecompress],['.gz',createGunzip]]){
      assert.equal(await digest(file+ext,decoder()),sha,'Wrong compressed sibling '+path+ext)
    }
    checks.push({...properties,encoding:'br',size:lstatSync(file+'.br').size,sha:await digest(file+'.br')})
  }
  return {id,checks}
}

// Use raw bytes. Fetch transparently inflates br and can hide a proxy rewrite.
function request(origin,path,encoding,maxBytes){
  const agent=origin.protocol==='https:'?https:http
  return new Promise((accept,reject)=>{
    const req=agent.get(new URL(path,origin),{headers:{'Accept-Encoding':encoding},
      signal:AbortSignal.timeout(60000)},res=>{
      let size=0
      const hash=createHash('sha256')
      res.on('data',chunk=>{
        size+=chunk.length
        if(size>maxBytes)res.destroy(Error('Oversized response for '+path))
        else hash.update(chunk)
      })
      res.once('error',reject)
      res.once('end',()=>accept({status:res.statusCode,h:res.headers,size,sha:hash.digest('hex')}))
    })
    req.once('error',reject)
  })
}

const tokens=value=>(value||'').toLowerCase().split(',').map(s=>s.trim())
export async function verifyUnitySite(site,root){
  const origin=new URL(site)
  assert.equal(origin.href,origin.origin+'/','Expected a bare origin')
  assert(origin.origin==='https://hummer.ash1794.me'||
    (origin.protocol==='http:'&&origin.hostname==='127.0.0.1'),'Expected the official site or a loopback fixture')
  const {id,checks}=await inventory(root)
  const query='?utm_source=verification&via=one%20two'
  for(const base of ['/','/unity','/unity/index.html']){
    const {status,h}=await request(origin,base+query,'identity',8192)
    assert.equal(status,302,'Redirect '+base)
    assert.equal(new URL(h.location,origin).href,origin.origin+'/unity/'+query,'Redirect changed path or query')
    assert.equal(h['referrer-policy'],'strict-origin','Redirect referrer policy')
    assert(tokens(h['cache-control']).includes('no-store'),'Redirect must not be cached')
  }
  for(const {url,encoding,size,sha,mime,versioned} of checks){
    const {status,h,...remote}=await request(origin,url,encoding,size)
    const label=url+' ('+encoding+')'
    assert.equal(status,200,'HTTP '+label)
    assert.equal(h['referrer-policy'],'no-referrer','Referrer policy '+label)
    assert.equal(h['x-content-type-options'],'nosniff','Missing nosniff '+label)
    assert(mime.includes((h['content-type']||'').split(';')[0].trim().toLowerCase()),'MIME '+label)
    assert.equal(h['content-encoding']||'identity',encoding,'Encoding '+label)
    if(encoding==='br')assert(tokens(h.vary).includes('accept-encoding'),'Vary '+label)
    const policy=tokens(h['cache-control'])
    if(versioned){
      assert(['public','immutable','max-age=31536000'].every(p=>policy.includes(p))&&
        !policy.some(p=>['no-store','private','no-cache'].includes(p)),'Immutable cache '+label)
    }else if(url.startsWith('/unity/')){
      assert(!policy.includes('immutable')&&(policy.includes('no-cache')||policy.includes('no-store')||
        (policy.includes('must-revalidate')&&policy.includes('max-age=0'))),'Revalidation '+label)
    }
    assert.equal(remote.size,size,'Length '+label)
    assert.equal(remote.sha,sha,'Bytes '+label)
  }
  return {id,redirects:3,responses:checks.length}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [origin,root]=process.argv.slice(2)
  assert(origin&&root,'Expected the site origin and staged directory')
  console.log('Verified Unity Web',await verifyUnitySite(origin,root))
}
