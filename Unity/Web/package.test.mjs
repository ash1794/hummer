// Exercise the CLI on a release build without launching a player or contacting the network.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {brotliDecompressSync,gunzipSync} from 'node:zlib'

assert.equal(process.argv.length,4,'node Unity/Web/package.test.mjs <Web/Build> <main-freeze>')
const [build,main]=process.argv.slice(2).map(p=>resolve(p))
const script=fileURLToPath(new URL('./package.mjs',import.meta.url))
const tmp=mkdtempSync(join(tmpdir(),'hummer-web-test-'))
const terms=join(tmp,'test.txt'),out=join(tmp,'unity')
const files=['Web.data','Web.framework.js','Web.loader.js','Web.wasm']
const sha=b=>createHash('sha256').update(b).digest('hex')
function run(changes={},expected){
  const options={build,main,terms,out,...changes}
  const args=Object.entries(options).flatMap(([key,value])=>value?['--'+key,value]:[])
  const result=spawnSync(process.execPath,[script,...args],{encoding:'utf8'})
  assert.equal(result.status,expected?1:0,result.stderr)
  if(expected){
    assert.match(result.stderr,expected)
    assert(!result.stderr.includes('private-test-path'))
    if(!changes.out)assert(!existsSync(out))
    return
  }
  const info=JSON.parse(result.stdout)
  assert.match(info.id,/^[a-f0-9]{24}$/)
  assert.equal(info.build,'/unity/build/'+info.id)
  assert.equal(info.id,info.sha256.slice(0,24))
  return info
}
function verify(root,info){
  const folder='build/'+info.id
  const html=readFileSync(join(root,'index.html'),'utf8')
  assert(!html.includes('@@')&&!html.includes('/assets/'))
  assert(html.includes("const build = '"+info.build+"'"))
  assert(html.includes('href="/unity/terms.txt"')&&html.includes('href="/unity/licenses.txt"'))
  assert(html.includes('Game by <b>ash1794</b>'))
  assert(!html.includes('href="/"') && !html.includes('main edition'), 'No alternate game or self-loop during loading')
  assert(html.includes('<title>Hummer on Campus</title>'))
  assert(readFileSync(terms).equals(readFileSync(join(root,'terms.txt'))))
  const credits=readFileSync(join(root,'licenses.txt'),'utf8')
  assert.match(credits,/Unity 6000\..*WebGL IL2CPP/)
  assert(credits.includes(readFileSync(new URL('../Notices/web.txt',import.meta.url),'utf8')))
  assert(!/Player-(?:Windows|macOS)-Mono-/.test(credits))
  assert(credits.indexOf('Unity 6')<credits.indexOf('Three.js'))
  assert(credits.includes('Atkinson Hyperlegible Next')&&credits.includes('Newsreader (Fontsource)'))
  const names=['index.html','terms.txt','licenses.txt',...files.map(f=>folder+'/'+f)]
  const photo=folder+'/hummer-on-campus.jpg'
  const card=readFileSync(join(root,photo))
  assert(card.equals(readFileSync(new URL('./hummer-on-campus.jpg',import.meta.url))))
  assert(card.length<5_000_000 && card.readUInt16BE(0)===0xffd8)
  const frame=card.indexOf(Buffer.from([0xff,0xc0]))
  assert(frame>0,'Use a baseline JPEG')
  const url='https://hummer.ash1794.me/unity/'+photo
  const tags=new Map([...html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]+)">/g)].map(([,k,v])=>[k,v]))
  assert.equal(tags.get('og:image'),url)
  assert.equal(tags.get('og:image:secure_url'),url)
  assert.equal(tags.get('og:image:type'),'image/jpeg')
  assert.equal(tags.get('og:image:width'),String(card.readUInt16BE(frame+7)))
  assert.equal(tags.get('og:image:height'),String(card.readUInt16BE(frame+5)))
  assert.equal(tags.get('og:image:width'),'1200')
  assert.equal(tags.get('og:image:height'),'630')
  assert.equal(tags.get('twitter:card'),'summary_large_image')
  for(const key of ['title','description','image','image:alt']){
    assert(tags.get('og:'+key))
    assert.equal(tags.get('twitter:'+key),tags.get('og:'+key))
  }
  assert(html.includes('href="/hummer.webp" as="image"'))
  const expected=[photo]
  for(const name of names){
    const path=join(root,name),data=readFileSync(path)
    if(name.startsWith(folder))assert(data.equals(readFileSync(join(build,name.slice(folder.length+1)))))
    assert(brotliDecompressSync(readFileSync(path+'.br')).equals(data))
    assert(gunzipSync(readFileSync(path+'.gz')).equals(data))
    expected.push(name,name+'.br',name+'.gz')
  }
  const fonts=readdirSync(join(main,'assets')).filter(n=>n.endsWith('.woff2')&&/^(newsreader|atkinson-)/.test(n))
  assert.equal(fonts.length,3)
  for(const name of fonts){
    const target=folder+'/fonts/'+name.replace(/-(normal|italic)-[\w-]+\.woff2$/,'-$1.woff2')
    assert(html.includes('/unity/'+target))
    assert(readFileSync(join(root,target)).equals(readFileSync(join(main,'assets',name))))
    expected.push(target)
  }
  const actual=readdirSync(root,{recursive:true}).filter(n=>statSync(join(root,n)).isFile()).map(n=>n.replaceAll('\\','/')).sort()
  assert.deepEqual(actual,expected.sort())
  if(process.platform!=='win32')assert.equal(statSync(root).mode&5,5)
  return Object.fromEntries(actual.map(n=>[n,sha(readFileSync(join(root,n)))]))
}

try{
  run({terms:null},/--terms/)
  run({},/End-user terms/)
  writeFileSync(terms,'  \n')
  run({},/UTF-8 text/)
  writeFileSync(terms,'Packaging test fixture. Not for distribution.\n')
  const bad=join(tmp,'Build')
  mkdirSync(bad)
  run({build:bad},/only the four/)
  for(const name of files)copyFileSync(join(build,name),join(bad,name))
  const extra=join(bad,'Web.symbols.json')
  writeFileSync(extra,'{}')
  run({build:bad},/only the four/)
  rmSync(extra)
  const loader=join(bad,'Web.loader.js')
  writeFileSync(loader,readFileSync(join(build,'Web.loader.js'),'utf8')+'\n//# sourceMappingURL=debug.map')
  run({build:bad},/debug information/)
  const local=['','Users','example','private-test-path','project'].join('/')
  writeFileSync(loader,readFileSync(join(build,'Web.loader.js'),'utf8')+'\n// '+local+'\n')
  run({build:bad},/Private path/)
  if(process.platform!=='win32'){
    rmSync(loader)
    symlinkSync(join(build,'Web.loader.js'),loader)
    run({build:bad},/regular file/)
    rmSync(loader)
  }
  copyFileSync(join(build,'Web.loader.js'),loader)
  writeFileSync(join(bad,'Web.wasm'),'invalid')
  run({build:bad},/Invalid Web.wasm/)
  const freeze=join(tmp,'main')
  mkdirSync(join(freeze,'assets'),{recursive:true})
  for(const name of ['hummer.svg','hummer.webp','licenses.txt'])copyFileSync(join(main,name),join(freeze,name))
  run({main:freeze},/Expected one frozen/)
  for(const name of readdirSync(join(main,'assets')).filter(f=>f.endsWith('.woff2')))
    copyFileSync(join(main,'assets',name),join(freeze,'assets',name.replace(/-(normal|italic)-[\w-]+\.woff2$/,'-$1-DifferentHash.woff2')))
  const duplicate=join(freeze,'assets','newsreader-latin-wght-normal-Ambiguous.woff2')
  writeFileSync(duplicate,'invalid')
  run({main:freeze},/Expected one frozen/)
  rmSync(duplicate)
  const first=run()
  const hashes=verify(out,first)
  run({out},/new output directory/)
  const secondOut=join(tmp,'repeat')
  const second=run({out:secondOut,main:freeze})
  assert.deepEqual(first,second)
  assert.deepEqual(hashes,verify(secondOut,second))
  console.log('Verified identical releases with renamed Vite assets, both encodings, the file list and input rejection.')
}finally{
  rmSync(tmp,{recursive:true,force:true})
}
