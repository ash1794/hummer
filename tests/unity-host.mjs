// Loopback-only host for the exact extracted output from portable.py.
// Only the hashed files are exposed. Exercise both a subpath and a host iframe.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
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
