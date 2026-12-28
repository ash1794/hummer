import {test} from 'node:test'
import {testSync} from './unity/sync.mjs'
import './unity/exports.mjs'
import './unity/archive.mjs'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {chmodSync,copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {setTimeout as pause} from 'node:timers/promises'

const here = dirname(fileURLToPath(import.meta.url))
function fixture(t) {
  const temp = join(here,'..','checks','engine')
  mkdirSync(temp,{recursive:true})
  const root = mkdtempSync(join(temp,'CLI lab '))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const project = join(root,'Unity')
  // A synthetic version and a private HOME prevent discovery of any installed Unity.
  const version = '991234.42.77f19'
  const bundle = join(root,'Applications/Unity/Hub/Editor',version,'Unity.app')
  const editor = join(bundle,'Contents/MacOS/Unity')
  const cli = join(project,'cli.mjs')
  const lock = join(root,'checks/engine/unity.lock')
  mkdirSync(join(project,'ProjectSettings'),{recursive:true})
  mkdirSync(dirname(editor),{recursive:true})
  writeFileSync(join(root,'package.json'),'{"type":"module"}')
  writeFileSync(join(project,'ProjectSettings/ProjectVersion.txt'),'m_EditorVersion: '+version+'\n')
  copyFileSync(join(here,'fixtures/fake-editor.mjs'),editor)
  chmodSync(editor,0o700)
  copyFileSync(join(here,'../Unity/cli.mjs'),cli)
  mkdirSync(join(project,'Export'))
  copyFileSync(join(here,'../Unity/Export/job.mjs'),join(project,'Export/job.mjs'))
  if(process.platform==='linux'){
    const linux=join(root,'Unity/Hub/Editor',version,'Editor/Unity')
    mkdirSync(dirname(linux),{recursive:true})
    copyFileSync(editor,linux)
    chmodSync(linux,0o700)
  }

  function run(command, mode='ok', env={}) {
    const child = spawn(process.execPath,[cli,...(Array.isArray(command)?command:[command])],{
      cwd:here,env:{HOME:root,PATH:process.env.PATH,UNITY_EDITOR:editor,TEST_MODE:mode,...env}})
    let output=''
    child.stdout.on('data',data=>output+=data)
    child.stderr.on('data',data=>output+=data)
    const done = new Promise((done,reject)=>{
      child.once('error',reject)
      child.once('close', code => done({code,output}))
    })
    return {child,done}
  }
  const calls = () => readFileSync(join(root,'calls.ndjson'),'utf8').trim().split('\n').map(s=>JSON.parse(s))
  const check = async (cmd,mode,code,text,env) => {
    const result = await run(cmd,mode,env).done
    assert.equal(result.code,code,result.output)
    assert.match(result.output,text)
    assert.ok(result.output.length<190)
    assert.doesNotMatch(result.output,/SECRET|secret|example.invalid|\/Users|CLI lab/)
    return result
  }
  return {root,project,editor,bundle,lock,run,check,calls}
}

test('targets, methods, installation discovery, spaces, permissions and fresh logs',async t=>{
  const f=fixture(t)
  const targets={check:'osxuniversal',mac:'osxuniversal',web:'webgl',win:'win64'}
  const logs=new Set()
  for (const cmd of ['check','mac','web','win','mac']) {
    const env=cmd==='check'?{UNITY_EDITOR:''}:cmd==='win'?{UNITY_EDITOR:f.bundle}:{}
    const status=await f.check(cmd,'ok',0,new RegExp('^HUMMER_OK '+cmd+' '),env)
    const args=f.calls().at(-1)
    const file=args.at(-1)
    const method=cmd[0].toUpperCase()+cmd.slice(1)
    assert.deepEqual(args,['-batchmode','-quit','-nographics','-buildTarget',targets[cmd],'-projectPath',f.project+'/',
      '-executeMethod','Hummer.Game.Editor.HummerBuild.'+method,'-logFile',file])
    assert.equal(dirname(file),join(f.root,'checks/engine'))
    assert.equal(resolve(f.root,status.output.trim().split(' · ')[1]),file)
    assert.equal(statSync(file).mode & 0o077,0)
    assert.match(readFileSync(file,'utf8'),/token-SECRET/)
    assert.equal(existsSync(f.lock),false)
    logs.add(file)
  }
  assert.equal(f.calls().length,5)
  assert.equal(logs.size,5)
})

test('strict logs, launcher noise and useful errors',async t=>{
  const f=fixture(t)
  await f.check('mac','ok',0,/^HUMMER_OK/)
  for (const mode of ['wrong','empty','prefix']) await f.check('mac',mode,1,/missing success marker/)
  await f.check('mac','failed',1,/editor failed/)
  await f.check('mac','compiler',1,/CS0165/)
  await f.check('mac','license',1,/license unavailable/)
  await f.check('check','parity',1,/adventure regression/)
  assert.equal(existsSync(f.lock),false)
})

test('zero exit and matching marker cannot mask compiler, shader or build failures',async t=>{
  const f=fixture(t)
  for(const mode of ['shader','shader-late']) await f.check('mac',mode,1,/shader compilation/)
  await f.check('mac','compiler-late',1,/CS0433/)
  await f.check('mac','compile-zero',1,/CS0176/)
  await f.check('mac','canceled',1,/unsuccessful build/)
  await f.check('mac','shader-warning',0,/HUMMER_OK/)
})

test('reject invalid input and explicit missing executables',async t=>{
  const f=fixture(t)
  for (const cmd of [[],['web','extra'],'prototype','toString','__proto__','license'])
    await f.check(cmd,'ok',1,/Usage/)
  for (const value of ['0','-1','abc','99999999999','1.2'])
    await f.check('mac','ok',1,/UNITY_TIMEOUT_MS/,{UNITY_TIMEOUT_MS:value})
  await f.check('mac','ok',1,/unavailable/,{UNITY_EDITOR:join(f.root,'secret')})
  assert.equal(existsSync(join(f.root,'calls.ndjson')),false)
  writeFileSync(f.editor,'#!/nonexistent/secret\n')
  await f.check('check','ok',1,/launch failed/)
  assert.equal(existsSync(f.lock),false)
})

test('interlock covers all builds and releases on interrupt even if editor reports success',async t=>{
  const f=fixture(t)
  const first=f.run('mac','busy',{UNITY_TIMEOUT_MS:'5000'})
  try {
    for(let i=0;i<120&&!existsSync(join(f.root,'ready'));++i)await pause(20)
    assert.equal(existsSync(join(f.root,'ready')),true)
    await f.check('win','ok',1,/Project locked/)
    assert.equal(f.calls().length,1)
  } finally { first.child.kill('SIGINT') }
  const result=await first.done
  assert.equal(result.code,1)
  assert.match(result.output,/interrupted/)
  assert.equal(existsSync(f.lock),false)
  await f.check('web','ok',0,/HUMMER_OK/)
})

test('deadline wins over success on shutdown, kills a stuck editor and unlocks for retry',async t=>{
  const f=fixture(t)
  for (const mode of ['busy','hard']) {
    await f.check('web',mode,1,/timed out/,{UNITY_TIMEOUT_MS:'400'})
    assert.equal(existsSync(f.lock),false)
  }
  await f.check('web','ok',0,/HUMMER_OK/)
})

test('Unity cache keys follow Vite room factories and the campus boot chain',async()=>{
  const {exportInputs}=await import('../Unity/sync.mjs')
  for(const name of ['campus','ground','adventure']){
    const paths=new Set(exportInputs(name))
    for(const room of ['auditorium','commons','dining','lecture','library','student']){
      const file='src/rooms/'+room+'.js'
      assert(paths.has(file),name+' must invalidate on '+file)
    }
    if(name==='campus')for(const page of ['index.html','src/main.js','src/loading.js','src/game.js'])
      assert(paths.has(page),'campus must invalidate on '+page)
  }
  assert(!exportInputs('hero').includes('src/rooms/library.js'))
})

test('Each shipping target carries the locked player notices and all manifest credits',async()=>{
  const {gameNotices}=await import('../Unity/Export/notices.mjs')
  const read=file=>readFileSync(join(here,'../Unity',file),'utf8')
  const modules=JSON.parse(read('Packages/manifest.json')).dependencies
  const [,version,revision]=/m_EditorVersionWithRevision: (\S+) \((\w+)\)/.exec(read('ProjectSettings/ProjectVersion.txt'))
  for(const [target,label,pages] of [['web','WebGL IL2CPP',28],['mac','macOS Mono',32],['win','Windows Mono',36]]){
    const text=gameNotices(target)
    for(const [id,v] of Object.entries(modules))assert(text.includes(id+' '+v),'Missing '+id)
    assert(text.includes('Unity '+version+' '+label+' player notices'))
    assert(text.includes(revision)&&text.includes(read('Notices/'+target+'.txt')))
    assert.equal(text.match(/^Product: +Player$/gm)?.length,1)
    for(let i=1;i<=pages;i++)assert(text.includes('Page '+i+' of '+pages+' '))
    const fsr=text.indexOf('AMD FidelityFX Super Resolution 1 (MIT)')
    assert(fsr>text.indexOf('Player and rendering notices')&&fsr<text.indexOf('Authoring tools'))
  }
  assert.throws(()=>gameNotices('unknown'))
})

test('Web shell and Unity agree on compact devices and the canvas pixel cap',async()=>{
  const {runInNewContext}=await import('node:vm')
  const html=readFileSync(join(here,'../Unity/Web/index.html'),'utf8')
  const policy=html.slice(html.indexOf('const compactRenderer ='),html.indexOf("retry.addEventListener('click'"))
  const plugin=readFileSync(join(here,'../Unity/Assets/Hummer/Plugins/WebGL/Share.jslib'),'utf8')
  for(const [platform,userAgent,maxTouchPoints,coarse,expected] of [
    ['MacIntel','Macintosh',0,false,false],['Win32','Windows NT',10,false,false],
    ['MacIntel','Macintosh',5,false,true],['iPhone','iPhone',5,true,true],
    ['Linux armv8l','Android',5,false,true],['Linux','Linux',1,true,true]
  ]){
    const window={devicePixelRatio:3,matchMedia:q=>({matches:q==='(pointer: coarse)'&&coarse})}
    const context={window,navigator:{platform,userAgent,maxTouchPoints},matchMedia:window.matchMedia,
      canvas:{clientWidth:1180,clientHeight:820},LibraryManager:{library:{}},mergeInto:Object.assign}
    runInNewContext(plugin,context)
    const test=context.LibraryManager.library.CampusCompact
    assert.equal(test(),Number(expected),'bare canvas '+platform)
    const scale=runInNewContext(policy+';density()',context)
    assert.equal(window.hummerCompactRenderer,expected,platform)
    assert.equal(test(),Number(expected),'packaged '+platform)
    assert(1180*820*scale**2<=(expected?1000000:1920*1080)+.01)
    if(!expected)assert.equal(scale,1.25)
  }
})

testSync(fixture)
