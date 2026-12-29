// node --test tests/preflight.mjs
// Disposable local indexes only. No commits, remote repositories or real
// credentials. Build examples in pieces so the test source is safe to scan.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,truncateSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {preflight} from '../production/preflight.mjs'

const tool=fileURLToPath(new URL('../production/preflight.mjs',import.meta.url))
const canary='OpaqueFixture'+'377'
const pin=value=>createHash('sha256').update(value).digest('hex')
const image=Buffer.from([137,80,78,71,0,10,255,9])
const legal='Third-party notices and example licenses'
const policy=bytes=>JSON.stringify({modules:['src/main.js','src/menu.js'],assets:{
  'public/test.png':pin(bytes),'public/licenses.txt':pin(legal)}})
const env={...process.env,GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_NOSYSTEM:'1',
  GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'}
for(const key of Object.keys(env))if(/^GIT_(?:DIR|COMMON_DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG_(?:KEY|VALUE|COUNT))/.test(key))delete env[key]

function fixture(t){
  const cwd=mkdtempSync(join(tmpdir(),'preflight-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  function git(...args){
    const result=spawnSync('git',args,{cwd,env})
    assert.equal(result.status,0,'Fixture setup')
    return result.stdout
  }
  function write(path,body=''){
    const full=join(cwd,path)
    mkdirSync(dirname(full),{recursive:true})
    writeFileSync(full,body)
  }
  function cli(...args){
    const result=spawnSync(process.execPath,[tool,...args],{cwd,env,encoding:'utf8'})
    const output=result.stdout+result.stderr
    assert(!output.includes(canary)&&!output.includes(cwd),'Diagnostic exposed a value')
    return {status:result.status,output}
  }
  function check(staged=false){
    const report=preflight({cwd,staged})
    assert(!JSON.stringify(report).includes(canary),'Report exposed a value')
    return report
  }
  git('init','--quiet','--template=')
  write('.gitignore',['*.bak','.env*','public/*.raw','checks/','model/build/','*.blend'].join('\n'))
  write('ops/source-scope.json',policy(image))
  write('src/main.js','throw Error("Do not execute source")')
  write('src/menu.js','throw Error("Do not execute source")')
  write('src/walk.js','export const slot = 2')
  write('index.html','<span class="maker">Game by Fixture</span>')
  write('public/test.png',image)
  for(const name of ['index.html','hummer-on-campus.jpg','terms.txt'])
    write('Unity/Web/'+name,readFileSync(new URL('../Unity/Web/'+name,import.meta.url)))
  write('public/licenses.txt',legal)
  write('tests/probe.mjs','const re=/\\\\/Users\\\\//')
  for(const file of ['AGENTS.md','DIRECTION.md','RESOURCE_INDEX.md','production/cli.mjs',
      'tools/skills/simready-props/SKILL.md','tools/skills/simready-props/scripts/store.py',
      'tools/skills/simready-props/scripts/helper.mjs','tools/skills/simready-props/agents/openai.yaml'])
    write(file,'fixture')
  git('add','--force','--','.')
  return {cwd,git,write,check,cli}
}
const reasons=report=>report.findings.map(f=>f.code)

test('Existing source, approved bytes, licenses, tools and duplicate Git objects pass',t=>{
  const {write,check,cli}=fixture(t)
  for(const path of ['.vercelignore','checks/temp.bin','design/reference/test.mov',
      'model/build/output.bin','model/scene.blend','unrelated.md'])write(path)
  for(const staged of [false,true])assert.equal(check(staged).ok,true)
  const {status,output}=cli('--staged','--json')
  assert.equal(status,0)
  assert.equal(JSON.parse(output).mode,'staged')
})

test('Character tools accept source and replay tests while rejecting private and generated inputs',t=>{
  const {git,write,check}=fixture(t)
  for(const path of ['.agents/skills/character-sculpt/references/acceptance.md',
    'model/unity/solver/Tests~/CompareSolve.cs','model/portrait/regressions/test_grazing.py',
    'model/unity/coat/Resources/FittedCoat.shader'])write(path,'source')
  git('add','--','.')
  for(const staged of [false,true])assert(check(staged).ok)
  write('model/portrait/reference/inputs.py','private')
  write('model/unity/coat/Resources/FittedCoat.bin','binary')
  write('model/unity/solver/Draft~/Compare.cs','unreviewed')
  write('model/unity/solver/Tests~/test_solve.py',['/Us','ers/',canary,'/clip'].join(''))
  write('.agents/skills/character-sculpt/scripts/check.py',Buffer.from([0,1,2]))
  git('add','--','.')
  for(const staged of [false,true])
    assert.deepEqual(reasons(check(staged)).sort(),['binary','location','path','path','unexpected'])
})

test('The saved index and the current working file are checked independently',t=>{
  const {git,write,check,cli}=fixture(t)
  const sample=['gh','p_',canary.repeat(2)].join('')
  write('src/main.js',sample)
  git('add','--','src/main.js')
  write('src/main.js','export const ready = true')
  assert.equal(check().ok,true)
  assert.deepEqual(reasons(check(true)),['secret'])
  for(const args of [['--staged'],['--staged','--json']]){
    const {status,output}=cli(...args)
    assert.equal(status,1)
    assert(output.includes('src/main.js')&&output.includes('secret'))
  }
  git('add','--','src/main.js')
  write('src/main.js',sample)
  assert.equal(check(true).ok,true)
  assert.deepEqual(reasons(check()),['secret'])
})

test('The scope comes from the selected snapshot and pins the actual bytes',t=>{
  const {git,write,check}=fixture(t)
  const replacement=Buffer.concat([image,Buffer.from([1])])
  write('public/test.png',replacement)
  assert.deepEqual(reasons(check()),['changed'])
  git('add','public/test.png')
  write('ops/source-scope.json',policy(replacement))
  assert.equal(check().ok,true)
  assert.deepEqual(reasons(check(true)),['changed'])
  git('add','ops/source-scope.json')
  write('ops/source-scope.json','{}')
  assert.deepEqual(reasons(check()),['scope'])
  assert.equal(check(true).ok,true)
  git('rm','--cached','src/menu.js')
  assert.deepEqual(reasons(check(true)),['missing'])
})

test('Untracked and Git-ignored runtime inputs matter for a working build',t=>{
  const {write,check}=fixture(t)
  for(const path of ['public/hidden.raw','public/extra.txt','src/unused.js','src/foo.bak',
      'model/untested.glb','server/unknown.mjs','.env.local','extra.html'])write(path)
  assert.equal(check(true).ok,true)
  const report=check()
  assert.equal(report.findings.length,8)
  assert(reasons(report).includes('path')&&reasons(report).includes('unexpected'))
})

test('No private filenames, targets or matched data appear in diagnostics',t=>{
  const {git,write,check,cli}=fixture(t)
  for(const path of ['ops/private/'+canary+'.mjs','design/reference/'+canary+'.mov',
      'public/'+canary+'.wav','tests/'+canary+'.pem','checks/'+canary+'.json'])write(path,canary)
  git('add','-f','--','.')
  assert.equal(check(true).findings.length,5)
  for(const args of [[],['--staged'],['--json']])assert.equal(cli(...args).status,1)
  assert.equal(cli('--'+canary,'--json').status,2)
})

test('Symlinks in a file or its parent and Git submodules are not followed',t=>{
  const {cwd,git,write,check}=fixture(t)
  write('outside/'+canary,canary)
  try{symlinkSync('../outside/'+canary,join(cwd,'src/new.js'))}
  catch(error){if(error.code==='EPERM')return t.skip('Symlink unavailable');throw error}
  git('add','--','src/new.js')
  assert.deepEqual(reasons(check(true)),['link'])
  git('update-index','--add','--cacheinfo','160000,'+'a'.repeat(40)+',nested')
  assert.deepEqual(reasons(check(true)),['link','link'])
  rmSync(join(cwd,'src'),{recursive:true})
  symlinkSync('outside',join(cwd,'src'),'dir')
  assert(reasons(check()).filter(code=>code==='link').length>=4)
})

test('Detect common credential formats and local personal references in source',t=>{
  const {git,write,check}=fixture(t)
  const samples=[
    ['secret',['API','_KEY="',canary,'"'].join('')],
    ['secret',['client_','secret',': "',canary,'"'].join('')],
    ['secret',['Bearer',canary].join(' ')],
    ['secret',['-----BEGIN','PRIVATE KEY-----'].join(' ')],
    ['secret',['https:', '//fixture:',canary,'@example.invalid/'].join('')],
    ['location',['/Us','ers/',canary,'/notes'].join('')],
    ['location',['C:', 'Users',canary,'recording'].join('\\')],
    ['location',['.codex','-attachments/',canary].join('')],
    ['location',['IMG','_1234.jpg'].join('')],
    ['binary',['data:', 'image/png;base64,',canary.repeat(2)].join('')],
    ['binary',Buffer.from([0,1,2,3])],
    ['binary',Buffer.from([254,255])],
    ['binary',Buffer.from('GIF'+'89a')]
  ]
  for(const [i,[,value]] of samples.entries())write('tests/sample'+i+'.mjs',value)
  git('add','tests')
  const expected=samples.map(([code])=>code).sort()
  for(const mode of [false,true])assert.deepEqual(reasons(check(mode)).sort(),expected)
  write('src/menu.js','import "https://example.invalid/new.js"')
  assert(reasons(check()).includes('reference'))
})

test('Oversized input is rejected before a full read',t=>{
  const {cwd,check}=fixture(t)
  truncateSync(join(cwd,'src/main.js'),33*1024*1024)
  assert.deepEqual(reasons(check()),['size'])
  assert.equal(check(true).ok,true)
})

test('Unity character, shaders and export sources pass but baked copies and machine state stay local',t=>{
  const {write,git,check}=fixture(t)
  for(const file of ['Assets/Hummer/Character/Coat.cs','Assets/Hummer/Character/Coat.shader',
    'Assets/Hummer/Character/Lib.hlsl','Assets/Hummer/Movement/Tests~/verify.sh',
    'Assets/Hummer/Movement/Tests~/Rounds.cs','Assets/Hummer/Movement/Tests~/rounds.sh',
    'Assets/Hummer/Adventure/Tests~/LeafHarness.cs','Assets/Hummer/Adventure/Tests~/verify-leaf.sh',
    'Packages/manifest.json','Export/hero.mjs','cli.mjs','ProjectSettings/ProjectVersion.txt'])
    write('Unity/'+file,'reviewed')
  git('add','--','Unity')
  assert.equal(check(true).ok,true)
  for(const file of ['Assets/Hummer/Generated/Coat.cs','Assets/Hummer/Character/Hair.bytes',
    'Assets/Hummer/Character/Coat.cs.meta','Data/Plugins/lib_burst_generated.cpp',
    'Library/Settings.cs','UserSettings/EditorUserSettings.asset'])
    write('Unity/'+file,'generated')
  git('add','--','Unity')
  assert.deepEqual(reasons(check(true)),Array(6).fill('unexpected'))
})

test('Unity player references are restricted in the working tree and in the staged snapshot',t=>{
  const {git,write,check}=fixture(t)
  const share='Unity/Assets/Hummer/Plugins/WebGL/Share.jslib'
  const actor='Unity/Assets/Hummer/Runtime/CampusGame.cs'
  const page='Unity/Web/index.html'
  write(share,"fetch('https://invalid.example/')")
  write(page,'<script src="https://stats.ash1794.me/js/extra.js"></script>')
  write(actor,'string src="https://hummer.ash1794.me.example/";')
  git('add','--','Unity')
  for(const staged of [false,true])
    assert.deepEqual(reasons(check(staged)),Array(3).fill('reference'))
  write(page,'<img src="//invalid.example/">')
  write(share,"fetch('design/reference/clip.mov')")
  write(actor,'string src="https://stats.ash1794.me/js/pa-zoyIK4p9QvNM3gcnIo_9D.js";')
  assert.deepEqual(reasons(check()),Array(3).fill('reference'))
})

test('Unity builds require staged player sources and omit generated state from local discovery',t=>{
  const {write,check,git}=fixture(t)
  write('.gitignore','/Unity/Assets/Hummer/Generated/\n/Unity/Library/\n*.meta\n')
  for(const name of ['Assets/Hummer/Generated/Baked.cs','Library/Cache.log','Assets/Example.cs.meta'])
    write('Unity/'+name,'generated')
  assert.equal(check().ok,true)
  write('Unity/Assets/Hummer/Runtime/Unknown.cs','class Unknown {}')
  write('Unity/Assets/Hummer/private/'+canary+'.txt','private')
  assert.deepEqual(reasons(check()).sort(),['path','unexpected'])
  assert.equal(check(true).ok,true)
  git('add','--','Unity/Assets/Hummer/Runtime/Unknown.cs')
  assert.deepEqual(reasons(check()),['path'])
})

test('The reviewed Unity preview image and both web entry files are required',t=>{
  const {git,write,check}=fixture(t)
  write('Unity/Web/hummer-on-campus.jpg',image)
  assert.deepEqual(reasons(check()),['changed'])
  git('add','--','Unity/Web/hummer-on-campus.jpg')
  assert.deepEqual(reasons(check(true)),['changed'])
  git('rm','-q','--cached','--','Unity/Web/hummer-on-campus.jpg','Unity/Web/index.html','Unity/Web/terms.txt')
  assert.deepEqual(reasons(check(true)),Array(3).fill('missing'))
})
