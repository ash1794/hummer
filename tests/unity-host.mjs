// Loopback-only host for the exact extracted output from portable.py.
// Only the hashed files are exposed. Exercise both a subpath and a host iframe.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { brotliDecompressSync } from 'node:zlib'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, extname } from 'node:path'

export async function servePackage(dir) {
  const {files, profile, unity} = JSON.parse(readFileSync(join(dir, 'distribution.json')))
  const mime = {
    '.html':'text/html; charset=utf-8', '.txt':'text/plain; charset=utf-8',
    '.wasm':'application/wasm', '.js':'application/javascript', '.data':'application/octet-stream',
    '.webp':'image/webp', '.svg':'image/svg+xml', '.woff2':'font/woff2'
  }
  const data = new Map()
  let total = 0
  for (const [name,info] of Object.entries(files)) {
    assert(/^[A-Za-z0-9_./-]+$/.test(name) && !name.startsWith('/') && !name.includes('..'))
    const bytes = readFileSync(join(dir,'game',name))
    assert.equal(bytes.length,info.size)
    assert.equal(createHash('sha256').update(bytes).digest('hex'),info.sha256,name)
    const br = name.endsWith('.br')
    const type = mime[extname(br?name.slice(0,-3):name)]
    assert(type, name)
    const headers = {'Content-Type':type, 'Content-Length':bytes.length,'X-Content-Type-Options':'nosniff'}
    if (br) headers['Content-Encoding']='br'
    data.set('/games/entry/'+name,{bytes,headers})
    total+=bytes.length
  }
  assert(profile==='html5' || (profile==='unity-br' && total<=50_000_000))
  const html=data.get('/games/entry/index.html').bytes.toString()
  assert(html.includes('name="hummer-portal"') && !/hummer-india|@icici|https?:\/\//.test(html))
  const server=createServer((req,res)=>{
    if (req.url==='/') {
      res.writeHead(200, {'Content-Type':'text/html'})
      return res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>body,iframe{margin:0;border:0;display:block;width:100vw;height:100dvh}</style><iframe title="Game" allow="autoplay; fullscreen" src="/games/entry/index.html"></iframe>')
    }
    const entry=data.get(req.url)
    if (!entry) return res.writeHead(404).end()
    res.writeHead(200,entry.headers).end(entry.bytes)
  })
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
  return {url:'http://127.0.0.1:'+server.address().port+'/',unity,profile,total,
    close:()=>{server.closeAllConnections();server.close()}}
}

// Only expose the files read by this release. Never mount the surrounding
// workspace. A broken loader is opt-in for the cold-start retry test.
export async function serveSite(site,{failOnce=false,port=0,probe=null}={}){
  const builds=readdirSync(join(site,'unity/build')).filter(p=>/^[\da-f]{24}$/.test(p))
  assert.equal(builds.length,1)
  const id=builds[0], prefix='/unity/build/'+id+'/'
  const files=['Web.data','Web.framework.js','Web.wasm','Web.loader.js']
  const responses=new Map(),seen=[]
  const mime={'.html':'text/html','.txt':'text/plain; charset=utf-8','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml','.js':'text/javascript','.wasm':'application/wasm','.data':'application/octet-stream'}
  for(const path of ['/unity/index.html','/hummer.webp','/hummer.svg',
      ...['/unity/terms.txt','/unity/licenses.txt'].filter(f=>existsSync(join(site,f))),
      ...files.map(f=>prefix+f),...readdirSync(join(site,prefix,'fonts')).filter(f=>f.endsWith('.woff2')).map(f=>prefix+'fonts/'+f)]){
    const file=join(site,path), hasBr=existsSync(file+'.br')
    if(path.startsWith(prefix+'Web.'))assert(hasBr,'Missing Brotli stream for '+path)
    const bytes=readFileSync(file+(hasBr?'.br':''))
    if(hasBr)assert(brotliDecompressSync(bytes).equals(readFileSync(file)),path)
    const headers={'Content-Type':mime[extname(path)],'Content-Length':bytes.length,
      'Cache-Control':path.startsWith(prefix)?'public, max-age=31536000, immutable':'no-cache',
      'X-Content-Type-Options':'nosniff',...(hasBr?{'Content-Encoding':'br'}:{})}
    if (probe && path==='/unity/index.html'){
      // The optional USB timing observer only changes the in-memory HTML.
      const page = Buffer.from(probe.inject(readFileSync(file,'utf8')))
      delete headers['Content-Encoding']
      headers['Content-Length']=page.length
      headers['Cache-Control']='no-store'
      responses.set(path,{headers,bytes:page})
    } else responses.set(path,{headers,bytes})
  }
  const server=createServer((req,res)=>{
    const {pathname:path,search}=new URL(req.url,'http://localhost/')
    if(probe){
      const host='127.0.0.1:'+server.address().port
      if(req.headers.host!==host){res.writeHead(403).end();return}
      if(req.method==='POST')return probe.receive(req,res,host)
    }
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
  await new Promise((ok,err)=>server.once('error',err).listen(port,'127.0.0.1',ok))
  const origin='http://127.0.0.1:'+server.address().port
  return {id,files,origin,prefix,seen,url:origin+'/unity/',
    close:()=>{server.closeAllConnections();server.close()}}
}
