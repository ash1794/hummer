import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {basename,extname,join,posix,win32} from 'node:path'
import {exportInputs,exportTasks} from '../../Unity/sync.mjs'
import {editorPaths} from '../../Unity/Export/job.mjs'
import {browserOptions,fontPython,loopback,project} from '../../Unity/Export/tools.mjs'
import {courts,routeGround,verifyCourtSolids} from '../../Unity/Export/courtyards.mjs'
import {writer} from '../../Unity/Export/ground-writer.mjs'
import {encodeGrid} from '../../Unity/Export/grid.mjs'
import {journalSvg} from '../../Unity/Export/journal-svg.mjs'
import {PLAN} from '../../src/scale.js'

const source=name=>readFileSync(join(project,name),'utf8')
const portable=name=>name.replaceAll('\\','/')

test('Unity dependencies, browser channel, ANGLE and tool paths respect the host',()=>{
  for(const task of Object.keys(exportTasks)){
    const paths=exportInputs(task,win32)
    assert.deepEqual(paths,exportInputs(task,posix))
    assert(!paths.some(path=>path.includes('\\')))
  }
  for(const [task,module] of [['art','src/actions.js'],['hero','Unity/Export/hero-source.mjs'],
    ['campus','Unity/Export/courtyards.mjs'],['ground','Unity/Export/catnap.mjs']])
    assert(exportInputs(task,win32).includes(module),module)
  const version='991234.42.77f19'
  for(const platform of ['win32','linux','darwin']){
    const apple=platform==='darwin',windows=platform==='win32'
    const bundled=browserOptions({platform,desktop:true,channel:null,chrome:false})
    assert(!('channel' in bundled))
    assert.equal(bundled.args.includes('--use-angle=metal'),apple)
    assert(!browserOptions({platform}).args.includes('--use-angle=metal'))
    assert(portable(fontPython(platform)).endsWith(windows?'/Scripts/python.exe':'/bin/python'))
    const path=portable(editorPaths(version,platform,'studio')[0])
    assert(path.endsWith('/Unity/Hub/Editor/'+version+'/'+(apple?'Unity.app':windows?'Editor/Unity.exe':'Editor/Unity')))
  }
  assert.equal(browserOptions({platform:'darwin',chrome:true,channel:null}).channel,'chrome')
  assert(!('channel' in browserOptions({chrome:true,channel:''})))
  assert.equal(browserOptions({chrome:false,channel:'chromium'}).channel,'chromium')
})

test('exporters accept local hosts, reject credentials and require a destination before doing work',()=>{
  for(const host of ['localhost','127.0.0.1','[::1]'])assert.equal(loopback('http://'+host+':7070/').hostname,host)
  const withUser=new URL('http://localhost/')
  withUser.username='visitor'
  for(const bad of ['https://localhost/','http://example.invalid/','file:'+('/'.repeat(3)),withUser])
    assert.throws(()=>loopback(bad),/loopback/)
  for(const task of ['journal','art']){
    const result=spawnSync(process.execPath,[join(project,'Unity/Export',task+'.mjs'),'http://localhost/'],
      {cwd:join(project,'tests'),encoding:'utf8'})
    assert.equal(result.status,1)
    assert.match(result.stderr,/Usage: node Unity\/Export\//)
    assert.doesNotMatch(result.stderr,/TypeError/)
  }
})

test('the journal compass contains vectors only and unmapped host text fails export',()=>{
  const glyph=source('src/journal.js').match(/<text\b[^>]*>N<\/text>/)[0]
  const svg=journalSvg('<svg viewBox="-87 -130 174 250">'+glyph+'</svg>')
  assert.match(svg,/width="1218" height="1750"/)
  assert.match(svg,/<path d=/)
  assert.doesNotMatch(svg,/<text|font-family/)
  assert.throws(()=>journalSvg('<svg>'+glyph+'<text>extra</text></svg>'),/journal labels/)
  assert.throws(()=>journalSvg('<svg></svg>'),/journal labels/)
})

test('ground hooks apply identically through Vite queries and block cross-origin world modules',async()=>{
  const original=source('src/world.js'),origin='http://localhost:4197'
  async function request(url){
    const route={
      request:()=>({url:()=>url}),abort:()=>'blocked',continue:()=>'pass',
      fetch:async()=>({text:async()=>original}),fulfill:({body})=>body
    }
    return routeGround(route,origin)
  }
  const plain=await request(origin+'/src/world.js')
  assert.notEqual(plain,original)
  assert(plain.includes(JSON.stringify(courts)))
  assert.equal(await request(origin+'/src/world.js?t=1'),plain)
  assert.equal(await request('http://localhost:4198/src/world.js?t=1'),'blocked')
  assert.equal(await request(origin+'/src/other.js?t=1'),'pass')
})

test('all 23 courtyard seats and both cricket bags must be present exactly once',()=>{
  const all=[...courts,[46*PLAN+6.15,5.85,1.57,.69,.56],[46*PLAN-5.6,-12.4,1.57,.69,.56]]
  const boxes=all.map(([ux,z,w,d,h])=>({bounds:[-ux,z,-ux-w/2,-ux+w/2,z-d/2,z+d/2,h]}))
  assert.equal(boxes.length,25)
  verifyCourtSolids(boxes)
  for(const box of boxes){
    assert.throws(()=>verifyCourtSolids(boxes.filter(b=>b!==box)),/collider/)
    assert.throws(()=>verifyCourtSolids([...boxes,box]),/collider/)
  }
})

test('large navigation bitmaps round-trip without spreading data into arguments',()=>{
  const bytes=Uint8Array.from({length:500002},(_,i)=>i&255)
  const cells=bytes.subarray(1,-1)
  const grid={w:2000,h:2000,cells}
  assert.deepEqual(new Uint8Array(Buffer.from(encodeGrid(grid),'base64')),cells)
  assert.throws(()=>encodeGrid({...grid,cells:cells.subarray(1)}),/Truncated/)
})

test('ground and replay strings use one seven-bit UTF-8 byte length',async t=>{
  mkdirSync(join(project,'checks'),{recursive:true})
  const dir=mkdtempSync(join(project,'checks','ground-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'fixture.bytes')
  const out=writer('HCR1'),label='é'.repeat(63)+'x'
  out.string(label)
  assert.throws(()=>out.string('é'.repeat(64)),/127 UTF-8 bytes/)
  assert.throws(()=>out.string('a'.repeat(128)),/127 UTF-8 bytes/)
  out.int(29)
  await out.save(file)
  const bytes=readFileSync(file)
  assert.equal(bytes[4],127)
  assert.equal(bytes.subarray(5,132).toString(),label)
  assert.equal(bytes.readInt32LE(132),29)
})

test('editor typed load checks cover the generated manifest and every runtime shader',()=>{
  const hummer=join(project,'Unity/Assets/Hummer')
  const shaders=readdirSync(hummer,{recursive:true}).map(portable).filter(path=>/\/Resources\/[^/]+\.shader$/.test(path))
  const fitted=readdirSync(join(hummer,'Fitted/Resources')).filter(name=>!name.endsWith('.meta')&&!name.endsWith('.shader')).sort()
  assert.deepEqual(fitted,['FittedAlbedo.png','FittedElastic.bytes','FittedFans.bytes','FittedLocks.bytes',
    'FittedNormal.png','FittedSurface.bytes','FittedTargets.bytes'])
  const outputs=Object.values(exportTasks).flatMap(task=>task.names).concat(fitted)
  const types={'.bytes':'TextAsset','.txt':'TextAsset','.json':'TextAsset','.png':'Texture2D',
    '.ttf':'Font','.mp3':'AudioClip','.wav':'AudioClip','.shader':'Shader'}
  const expected=new Map()
  for(const file of [...outputs,...shaders,'PlayerNotices.bytes']){
    const ext=extname(file),key=basename(file,ext)
    assert(types[ext]&&!expected.has(key),'Unexpected or duplicate resource '+key)
    expected.set(key,types[ext])
  }
  // Compare the actual typed load table, including dynamic room and audio
  // keys which never appear as literal Resources.Load arguments at runtime.
  const declared=new Map()
  const build=source('Unity/Assets/Hummer/Editor/HummerResources.cs')
  for(const [,keys,type] of build.matchAll(/foreach\s*\(string key in new\[\]\{([^}]+)\}\)\s*if\s*\(!loaded\(typeof\((\w+)\),key\)\)\s*return/g))
    for(const key of JSON.parse('['+keys+']')){
      assert(!declared.has(key),'Duplicate check for '+key)
      declared.set(key,type)
    }
  assert.deepEqual(declared,expected)
})
