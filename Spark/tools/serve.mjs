// Local-only viewer for the Luau simulation and the portable GLB files.
// Explicit file allowlist. No asset proxy, upload path or account integration.
import {createServer} from 'node:http'
import {createReadStream} from 'node:fs'
import {stat,readFile} from 'node:fs/promises'
import {extname,join} from 'node:path'
import {root,out} from './assemble.mjs'
const port=Number(process.env.PORT||5497)
const host='127.0.0.1'
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.glb':'model/gltf-binary',
  '.jpg':'image/jpeg','.png':'image/png','.ttf':'font/ttf','.wav':'audio/wav','.mp3':'audio/mpeg','.json':'application/json','.luau':'text/plain'}
const manifest=JSON.parse(await readFile(join(out,'manifest.json'),'utf8'))
const allowed=new Map()
function scope(prefix,base,names){
  for(const name of names){
    if(!/^[\w.-]+(\/[\w.-]+)*$/.test(name)||name.includes('..')) throw Error('Unexpected file '+name)
    allowed.set(prefix+name,join(base,name))
  }
}
scope('/',out,['Preview.luau','map.json',...manifest.files.map(e=>e.file).filter(f=>f.startsWith('assets/'))])
scope('/',join(root,'Spark/preview'),['index.html','style.css','app.js','scene.js'])
scope('/vm/',join(root,'Spark/node_modules/luau-web/src'),['index.js','lib/Luau.Web.JSPI.js','lib/Luau.Web.Asyncify.js'])
scope('/three/',join(root,'node_modules/three/build'),['three.module.js','three.core.js'])
scope('/three/',join(root,'node_modules/three/examples/jsm'),['loaders/GLTFLoader.js','utils/BufferGeometryUtils.js','utils/SkeletonUtils.js'])
allowed.set('/',allowed.get('/index.html'))
createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' blob:; img-src 'self' blob: data:; media-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
  res.setHeader('Cache-Control','no-store')
  const bail=status=>{res.writeHead(status);res.end()}
  if(req.headers.host!==host+':'+port||!['GET','HEAD'].includes(req.method))return bail(403)
  const file=allowed.get(req.url.split('?')[0])
  if(!file)return bail(404)
  try{
    const {size}=await stat(file)
    let start=0,end=size-1
    const m=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    if(m){
      start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]))
      if(start>end)return bail(416)
      res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
    }
    res.writeHead(m?206:200,{'Content-Type':mime[extname(file)]||'text/plain','Content-Length':end-start+1,'Accept-Ranges':'bytes'})
    if(req.method==='HEAD')return res.end()
    createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res)
  }catch{bail(404)}
}).listen(port,host,()=>console.log('Hummer · local Luau preview at http://'+host+':'+port+'/'))
