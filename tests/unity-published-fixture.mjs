// Negative controls for the production verifier. This server is always loopback.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join,dirname,extname} from 'node:path'
import {brotliCompressSync,gzipSync} from 'node:zlib'
import {verifyUnitySite} from './unity-published.mjs'

const id='0123456789abcdef01234567', assets='/unity/build/'+id+'/'
const root=mkdtempSync(join(tmpdir(),'hummer-serving-')), files=new Map()
const types={'.js':'application/javascript','.woff2':'font/woff2','.wasm':'application/wasm',
  '.html':'text/html','.txt':'text/plain','.webp':'image/webp','.svg':'image/svg+xml',
  '.jpg':'image/jpeg','.data':'application/octet-stream'}
let fault=''
const server=createServer((req,res)=>{
  const {pathname,search}=new URL(req.url,'http://127.0.0.1')
  const file=files.get(pathname)
  if(!file){
    if(!['/','/unity','/unity/index.html'].includes(pathname))return res.writeHead(404).end()
    res.writeHead(302,{'Referrer-Policy':'strict-origin','Cache-Control':'no-store',
      Location:(fault==='away'?'https://example.invalid':'')+'/unity/'+(fault==='query'?'':search)})
    return res.end()
  }
  const cached=pathname.startsWith(assets)
  const compressed=file.br&&req.headers['accept-encoding']==='br'
  const h={'Content-Type':file.mime,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Cache-Control':cached?'public, immutable, max-age=31536000':'public, max-age=0, must-revalidate',
    ...compressed?{'Content-Encoding':'br',Vary:'Accept-Encoding'}:{}}
  let body=compressed?file.br:file.bytes
  if(fault==='referrer')delete h['Referrer-Policy']
  if(fault==='old-shell'&&pathname==='/unity/')h['Cache-Control']='immutable'
  if(fault==='no-vary')delete h.Vary
  if(fault==='decoded'&&compressed)delete h['Content-Encoding']
  if(fault==='short'&&pathname.endsWith('terms.txt'))body=body.subarray(1)
  if(fault==='mime'&&pathname.endsWith('Web.wasm'))h['Content-Type']='text/plain'
  if(fault==='stale'&&pathname.endsWith('Web.data')&&compressed){body=Buffer.from(body);body[1]^=1}
  if(fault==='font'&&pathname.endsWith('.woff2'))h['Cache-Control']='no-store'
  if(fault==='preview'&&pathname.endsWith('.jpg'))body=Buffer.alloc(body.length,0)
  if(fault==='cover'&&pathname==='/hummer.webp')body=Buffer.alloc(body.length,0)
  res.writeHead(200,h)
  res.end(body)
})
try{
  const mounts=['/unity/index.html','/unity/licenses.txt','/unity/terms.txt',...['data','loader.js','framework.js','wasm'].map(n=>assets+'Web.'+n)]
  for(const path of [...mounts,'/hummer.webp','/hummer.svg',assets+'hummer-on-campus.jpg',
    ...['newsreader-latin-wght-normal','newsreader-latin-wght-italic','atkinson-hyperlegible-next-latin-wght-normal'].map(n=>assets+'fonts/'+n+'.woff2')]){
    const bytes=Buffer.from(path.endsWith('index.html')?'<meta content="'+assets+'hummer-on-campus.jpg">':path)
    const filename=join(root,path)
    mkdirSync(dirname(filename),{recursive:true})
    writeFileSync(filename,bytes)
    const br=mounts.includes(path)?brotliCompressSync(bytes):null
    if(br){
      writeFileSync(filename+'.br',br)
      writeFileSync(filename+'.gz',gzipSync(bytes))
    }
    files.set(path.replace(/index\.html$/,''),{br,bytes,mime:types[extname(filename)]})
  }
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok))
  const site='http://127.0.0.1:'+server.address().port
  assert.deepEqual(await verifyUnitySite(site,root),{id,redirects:3,responses:20})
  const mutations={query:/Redirect changed/,away:/Redirect changed/,referrer:/Referrer policy/,
    'old-shell':/Revalidation/,'no-vary':/Vary/,decoded:/Encoding/,short:/Length/,mime:/MIME/,
    stale:/Bytes.*Web\.data/,font:/Immutable cache/,preview:/Bytes.*jpg/,cover:/Bytes.*webp/}
  for(const [name,error] of Object.entries(mutations)){
    fault=name
    await assert.rejects(verifyUnitySite(site,root),error,name)
  }
  fault=''
  writeFileSync(join(root,'unity/terms.txt.gz'),gzipSync('old terms'))
  await assert.rejects(verifyUnitySite(site,root),/Wrong compressed sibling/)
  console.log('Unity delivery proof rejected',Object.keys(mutations).length+1,'deployment faults')
}finally{
  server.closeAllConnections()
  server.close()
  rmSync(root,{recursive:true,force:true})
}
