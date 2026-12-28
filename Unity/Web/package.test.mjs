// Run the CLI on a fixture or a release build without launching Unity or contacting the network.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {brotliDecompressSync,gunzipSync} from 'node:zlib'
import {checkPage,releases} from '../../ops/web-history.mjs'
import {jpegFrame} from '../Export/jpeg.mjs'

assert([2,4].includes(process.argv.length),'node Unity/Web/package.test.mjs [<Web/Build> <main-freeze>]')
const script=fileURLToPath(new URL('./package.mjs',import.meta.url))
const project=fileURLToPath(new URL('../../',import.meta.url))
const version=/^m_EditorVersion: (\S+)/m.exec(readFileSync(join(project,'Unity/ProjectSettings/ProjectVersion.txt'),'utf8'))[1]
const gameVersion=readFileSync(join(project,'Unity/GAME_VERSION'),'utf8').trim()
const original=readFileSync(new URL('./terms.txt',import.meta.url),'utf8')
const custom=original+'\nRendering notice supplied only by the packaging fixture.\n'
const engine=join(project,'checks/engine')
mkdirSync(engine,{recursive:true})
const tmp=mkdtempSync(join(engine,'hummer-web-test-'))
const fixture=join(tmp,'fixture')
const [build=fixture,main=join(tmp,'frozen')]=process.argv.slice(2).map(p=>resolve(p))

// A minimal UnityWebData archive and a valid WebAssembly custom section keep
// the rejection tests runnable before the first editor build.
function playerFixture({editor=version,moduleVersion=editor,boot='wait-for-native-debugger=0\n',extra='',section='build'}={}){
  mkdirSync(fixture,{recursive:true})
  const wasm=Buffer.concat([Buffer.from([0,97,115,109,1,0,0,0,0,3+section.length+moduleVersion.length,section.length]),
    Buffer.from(section+'\0'+moduleVersion+'\0')])
  writeFileSync(join(fixture,'Web.wasm'),wasm)
  writeFileSync(join(fixture,'Web.loader.js'),'function createUnityInstance(){return {wasmFileSize:'+wasm.length+'}}')
  writeFileSync(join(fixture,'Web.framework.js'),'var unityFramework="CampusShare CampusCopy CampusEvent Hummer on Campus hummer-portal"')
  const entries=[
    ['data.unity3d','UnityFS\0\0\0\0\t5.x.x\0'+editor+'\0'],
    ['boot.config',boot],['resources.resource','PlayerNotices ThirdPartyNotices'],
    ['RuntimeInitializeOnLoads.json','{}'],['ScriptingAssemblies.json','{}'],
    ['Il2CppData/Metadata/global-metadata.dat','Game by ash1794 Hummer on Campus CampusShare CampusCopy'],
    ['Resources/unity default resources',Buffer.concat([Buffer.from([0]),Buffer.from(extra)])]
  ].map(([name,data])=>[name,Buffer.from(data)])
  const header=Buffer.alloc(20+entries.reduce((sum,[name])=>sum+12+name.length,0))
  header.write('UnityWebData1.0\0')
  header.writeUInt32LE(header.length,16)
  let pos=20,offset=header.length
  for(const [name,data] of entries){
    header.writeUInt32LE(offset,pos)
    header.writeUInt32LE(data.length,pos+4)
    header.writeUInt32LE(name.length,pos+8)
    header.write(name,pos+12)
    pos+=name.length+12
    offset+=data.length
  }
  writeFileSync(join(fixture,'Web.data'),Buffer.concat([header,...entries.map(([,data])=>data)]))
}
function mainFixture(){
  mkdirSync(join(main,'assets'),{recursive:true})
  for(const name of ['hummer.webp','hummer.svg','licenses.txt'])copyFileSync(join(project,'public',name),join(main,name))
  for(const [family,style] of [['newsreader','normal'],['newsreader','italic'],['atkinson-hyperlegible-next','normal']]){
    const name=family+'-latin-wght-'+style
    copyFileSync(join(project,'node_modules/@fontsource-variable',family,'files',name+'.woff2'),join(main,'assets',name+'-Test.woff2'))
  }
}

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
    assert.equal(result.stdout,'')
    assert.doesNotMatch(result.stderr,/private-test-path/i)
    if(!changes.out)assert(!existsSync(out))
    return
  }
  const info=JSON.parse(result.stdout)
  assert.match(info.id,/^[a-f0-9]{24}$/)
  assert.equal(info.build,'/unity/build/'+info.id)
  assert.equal(info.id,info.sha256.slice(0,24))
  assert.equal(info.gameVersion,gameVersion)
  return info
}
function verify(root,info){
  const folder='build/'+info.id
  const html=readFileSync(join(root,'index.html'),'utf8')
  assert(html.includes("productVersion: '"+gameVersion+"'"))
  assert(!html.includes('@@')&&!html.includes('/assets/'))
  assert(html.includes("const build = '"+info.build+"'"))
  assert(html.includes('href="/unity/terms.txt"')&&html.includes('href="/unity/licenses.txt"'))
  assert(html.includes('Game by <b>ash1794</b>'))
  assert(!html.includes('href="/"') && !html.includes('main edition'), 'No alternate game or self-loop during loading')
  assert(html.includes('<title>Hummer on Campus</title>'))
  assert(readFileSync(terms).equals(readFileSync(join(root,'terms.txt'))))
  const credits=readFileSync(join(root,'licenses.txt'),'utf8')
  assert(credits.includes('Unity '+version+' WebGL IL2CPP player notices'))
  assert(credits.includes(custom.slice(custom.indexOf('Unity rendering package notices follow.')).trim()))
  assert(credits.includes(readFileSync(new URL('../Notices/web.txt',import.meta.url),'utf8')))
  assert(!/Player-(?:Windows|macOS)-Mono-/.test(credits))
  assert(credits.indexOf('Unity 6')<credits.indexOf('Three.js'))
  assert(credits.includes('Atkinson Hyperlegible Next')&&credits.includes('Newsreader (Fontsource)'))
  const names=['index.html','terms.txt','licenses.txt',...files.map(f=>folder+'/'+f)]
  const photo=folder+'/hummer-on-campus.jpg'
  const card=readFileSync(join(root,photo))
  assert(card.equals(readFileSync(new URL('./hummer-on-campus.jpg',import.meta.url))))
  assert(card.length<5_000_000 && card.readUInt16BE(0)===0xffd8)
  const {marker,width,height}=jpegFrame(card)
  assert.equal(marker,0xffc0,'Use a baseline JPEG')
  const url='https://hummer.ash1794.me/unity/'+photo
  const tags=new Map([...html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]+)">/g)].map(([,k,v])=>[k,v]))
  assert.equal(tags.get('referrer'),'no-referrer')
  assert.equal(tags.get('og:image'),url)
  assert.equal(tags.get('og:image:secure_url'),url)
  assert.equal(tags.get('og:image:type'),'image/jpeg')
  assert.equal(tags.get('og:image:width'),String(width))
  assert.equal(tags.get('og:image:height'),String(height))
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
  // Verify the release record independently of the editor. An older
  // archived cut can be valid without being the latest website response.
  const history=releases()
  const [current,earlier]=history.keys()
  const page=(id,label=history.get(id))=>"const build = '/unity/build/"+id+"'; productVersion: '"+label+"'"
  assert.equal(checkPage(page(current),history,true),current)
  assert.equal(checkPage(page(earlier),history),earlier)
  assert.throws(()=>checkPage(page(earlier),history,true),/latest recorded/)
  assert.throws(()=>checkPage(page(current,'old'),history),/label differs/)
  assert.throws(()=>checkPage(page('a'.repeat(24)),history),/missing from changelog/)
  const entry='Website build `'+current+'` · [source](https://github.com/ash1794/hummer/commit/aaaaaaa)'
  assert.throws(()=>releases('## '+gameVersion+' · In development\n'+entry),/Unreleased/)
  assert.throws(()=>releases('## '+gameVersion+' · Released\n'+entry+'\n'+entry),/Repeated/)
  // Neither an APP segment nor entropy-coded scan data is a valid frame header.
  const fake=Buffer.from([0xff,0xd8,0xff,0xe1,0,4,0xff,0xc0,0xff,0xda,0xff,0xc0])
  assert.throws(()=>jpegFrame(fake),/SOF/)
  run({terms:null},/--terms/)
  run({},/End-user terms/)
  writeFileSync(terms,'  \n')
  run({},/UTF-8 text/)
  playerFixture()
  if(build===fixture)mainFixture()
  const early={build:fixture}
  const exportPage=join(tmp,'index.html')
  writeFileSync(exportPage,'productVersion: "'+gameVersion+'",')
  writeFileSync(terms,'Packaging test fixture. Not for distribution.\n')
  run(early,/Unity version/)
  const different=version+'9'
  writeFileSync(terms,custom.replace(version,different))
  run(early,/Unity version/)
  playerFixture({editor:different})
  run(early,/Unity version/)
  playerFixture({moduleVersion:different})
  writeFileSync(terms,custom)
  run(early,/matching Web.wasm/)
  playerFixture()
  writeFileSync(terms,custom.replace('Unity rendering package notices follow.',''))
  run(early,/rendering notices/)
  const suffix='private-test-path'
  const local=['','Users','example',suffix,'project'].join('/')
  const codex=['.codex-attachments',suffix].join('/')
  for(const path of [local.toLowerCase(),codex,'checks/'+codex.toUpperCase()]){
    writeFileSync(terms,custom+'\n'+path)
    run(early,/Private path/)
  }
  writeFileSync(terms,custom)
  writeFileSync(exportPage,'productVersion: "'+gameVersion+'.old",')
  run(early,/Exported game version/)
  writeFileSync(exportPage,'productVersion: "'+gameVersion+'",')
  for(const extra of [local.toLowerCase(),codex,'Hummer Review',Buffer.from(codex,'utf16le'),
    Buffer.from(local.replaceAll('/','\\'),'utf16le'),Buffer.concat([Buffer.from([1]),Buffer.from(local.toUpperCase(),'utf16le')])]){
    playerFixture({extra})
    run(early,/Private path or debug information/)
  }
  for(const flag of ['development=1','player-connection-debug=1','wait-for-native-debugger=1',
    'development = 1','script-debugging=true']){
    playerFixture({boot:'wait-for-native-debugger=0\n'+flag+'\n'})
    run(early,/debugging disabled/)
  }
  playerFixture({section:'name'})
  run(early,/stripped release Web.wasm/)
  playerFixture()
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
