import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {copyFileSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as pause} from 'node:timers/promises'
import {exportTasks} from '../../Unity/sync.mjs'
import {serve} from '../../production/serve.mjs'

const read=file=>readFileSync(file,'utf8')
const put=(file,data)=>{
  mkdirSync(dirname(file),{recursive:true})
  writeFileSync(file,data)
}
const childCode=`
import {spawn} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const out=join(process.argv[3],'Generated','Resources')
mkdirSync(out,{recursive:true})
if(process.env.BUSY){
  // Exit successfully on shutdown while a descendant ignores SIGTERM.
  process.on('SIGTERM',()=>process.exit(0))
  const script="process.on('SIGTERM',()=>{});require('node:fs').writeFileSync(process.argv[1],String(process.pid));setTimeout(()=>{},15000)"
  spawn(process.execPath,['-e',script,task+'.descendant'],{stdio:'ignore'})
  writeFileSync(task+'.pid',String(process.pid))
}else{
  for(const name of outputs)if(name!==process.env.MISSING)
    writeFileSync(join(out,name),name===process.env.EMPTY?'':process.env.BATCH||'one')
}
`

async function until(check,description){
  for(let i=0;i<250;i++){
    if(check())return
    await pause(20)
  }
  assert.fail(description)
}

function project(t,f){
  const at=name=>join(f.root,name)
  const cache=at('checks/engine'),out=at('Unity/Assets/Hummer/Generated/Resources')
  for(const path of ['Unity/sync.mjs','production/serve.mjs']){
    mkdirSync(dirname(at(path)),{recursive:true})
    copyFileSync(new URL('../../'+path,import.meta.url),at(path))
  }
  put(at('package-lock.json'),'{}')
  put(at('vite.config.js'),'export default {optimizeDeps:{noDiscovery:true,include:[]}}')
  for(const [task,{inputs=[],names}] of Object.entries(exportTasks)){
    for(const name of inputs)if(!existsSync(at(name)))put(at(name),'')
    put(at('Unity/Export/'+task+'.mjs'),'const task='+JSON.stringify(task)+',outputs='+JSON.stringify(names)+childCode)
  }
  const fault=at('fault.mjs')
  put(fault,`
    import fs from 'node:fs'
    import {syncBuiltinESMExports} from 'node:module'
    const rename=fs.renameSync
    fs.renameSync=(src,dest)=>{
      if(dest.endsWith(process.env.FAIL_RENAME))throw Object.assign(Error('Injected rename failure'),{code:'EEXIST'})
      rename(src,dest)
    }
    syncBuiltinESMExports()
  `)
  function sync(args=[],env={}){
    const inject=env.FAIL_RENAME?['--import',pathToFileURL(fault).href]:[]
    const child=spawn(process.execPath,[...inject,at('Unity/sync.mjs'),...args],{
      cwd:dirname(f.root),env:{...process.env,UNITY_EXPORT_TIMEOUT_MS:'10000',...env},stdio:['ignore','pipe','pipe']})
    let output=''
    child.stdout.on('data',data=>output+=data)
    child.stderr.on('data',data=>output+=data)
    const done=new Promise((resolve,reject)=>{
      child.once('error',reject)
      child.once('close',code=>resolve({code,output}))
    })
    t.after(async()=>{
      if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM')
      await done
    })
    return {child,done}
  }
  function clean(){
    assert(!existsSync(f.lock),'leaked project lock')
    assert.deepEqual(readdirSync(cache).filter(p=>p.startsWith('export-')||p.endsWith('.new')),[])
    assert.deepEqual(readdirSync(at('checks')).filter(p=>p.startsWith('review-vite')),[])
    if(existsSync(out)&&statSync(out).isDirectory())assert.deepEqual(readdirSync(out).filter(p=>p.endsWith('.new')),[])
  }
  return {sync,clean,out,cache,at}
}

export function testSync(fixture){
  for(const reason of ['SIGTERM','SIGINT','timeout'])test('interrupted sync releases both exporters, descendants, Vite and editor lock on '+reason,
    {skip:process.platform==='win32'&&reason!=='timeout'},async t=>{
      const f=fixture(t),p=project(t,f)
      const task=p.sync(['--force'],{BUSY:'1',UNITY_EXPORT_TIMEOUT_MS:reason==='timeout'?'1400':'12000'})
      const paths=['art.pid','art.descendant','journal.pid','journal.descendant'].map(p.at)
      await until(()=>paths.every(existsSync),'both exporters and child processes should be running')
      const ids=paths.map(path=>Number(read(path)))
      assert.ok(ids.every(pid=>pid>0))
      assert(statSync(f.lock).isFile())
      assert.equal(read(f.lock),String(task.child.pid))
      if(process.platform!=='win32')assert.equal(statSync(f.lock).mode&0o777,0o600)
      if(reason!=='timeout'){
        await f.check('check','ok',1,/Project locked/)
        assert.match((await p.sync().done).output,/Project locked/)
        assert.equal(read(f.lock),String(task.child.pid))
        task.child.kill(reason)
      }
      const result=await task.done
      assert.equal(result.code,1,result.output)
      assert.match(result.output,reason==='timeout'?/timed out/:/interrupted/)
      await until(()=>ids.every(pid=>{
        try{process.kill(pid,0);return false}catch(e){return e.code==='ESRCH'}
      }),'exporter process tree survived '+reason)
      p.clean()
      if(process.platform!=='win32')await f.check('check','ok',0,/HUMMER_OK/)
    })

  test('sync rejects incomplete tasks, cleans failed writes and never mistakes an unrelated EEXIST for a lock',async t=>{
    const f=fixture(t),p=project(t,f)
    const old=join(p.out,'Journal.png'),journal=join(p.out,'Journal.bytes'),receipt=join(p.cache,'journal.receipt.json')
    put(old,'previous image')
    put(old+'.meta','previous importer')
    for(const env of [{MISSING:'Journal.bytes'},{EMPTY:'Journal.bytes'}]){
      const result=await p.sync([],env).done
      assert.equal(result.code,1,result.output)
      assert.match(result.output,/Journal\.bytes/)
      assert(!existsSync(journal)&&!existsSync(receipt))
      assert(existsSync(old)&&existsSync(old+'.meta'))
      p.clean()
    }
    const first=await p.sync().done
    assert.equal(first.code,0,first.output)
    assert.equal(read(journal),'one')
    assert(!existsSync(old)&&!existsSync(old+'.meta'))
    const original=read(receipt)
    for(const target of [journal,receipt]){
      const result=await p.sync(['--force'],{BATCH:'two',FAIL_RENAME:target.split(/[\\/]/).at(-1)}).done
      assert.equal(result.code,1,result.output)
      assert.match(result.output,/Injected rename failure/)
      assert.doesNotMatch(result.output,/Project locked|Another Unity/)
      assert.equal(read(receipt),original)
      if(target===journal)assert.equal(read(journal),'one')
      p.clean()
    }
    const retry=await p.sync([],{BATCH:'three'}).done
    assert.equal(retry.code,0,retry.output)
    assert.equal(read(journal),'three')
    assert.match((await p.sync(['--status']).done).output,/7 reused · pending none/)
    p.clean()
  })

  test('a missing room or sound invalidates its receipt and an incomplete re-export cannot pass',async t=>{
    const p=project(t,fixture(t))
    const initial=await p.sync().done
    assert.equal(initial.code,0,initial.output)
    for(const [name,task] of [['Room-library.bytes','campus'],['mew4.mp3','art']]){
      const path=join(p.out,name)
      rmSync(path)
      const stale=await p.sync(['--status']).done
      assert(stale.output.includes('6 reused · pending '+task),stale.output)
      const result=await p.sync([],{MISSING:name}).done
      assert.equal(result.code,1,result.output)
      assert(result.output.includes(name),result.output)
      assert(!existsSync(path))
      p.clean()
      const retry=await p.sync().done
      assert.equal(retry.code,0,retry.output)
      assert.equal(read(path),'one')
    }
  })

  test('sync and the editor use the same exclusion lock in either order', {skip:process.platform==='win32'},async t=>{
    const f=fixture(t),p=project(t,f)
    const editor=f.run('mac','busy',{UNITY_TIMEOUT_MS:'10000'})
    try{
      await until(()=>existsSync(p.at('ready')),'the fake editor should be running')
      const result=await p.sync(['--force']).done
      assert.equal(result.code,1)
      assert.match(result.output,/Project locked/)
      assert.equal(read(f.lock),String(editor.child.pid))
      assert(!existsSync(p.out))
    }finally{
      editor.child.kill('SIGTERM')
      await editor.done
    }
    p.clean()
  })

  test('concurrent Vite servers use private caches and remove them on callback failure',async t=>{
    const {root}=fixture(t)
    put(join(root,'index.html'),'<h1>Review</h1>')
    put(join(root,'vite.config.mjs'),`
      import {appendFileSync} from 'node:fs'
      export default {plugins:[{name:'record-config',configResolved({root,cacheDir}){
        appendFileSync(root+'/cache-paths',cacheDir+'\\n')
      }}]}
    `)
    const caches=()=>read(join(root,'cache-paths')).trim().split('\n')
    await serve(root,null,async first=>{
      const [active]=caches()
      assert(existsSync(active))
      await assert.rejects(serve(root,null,async second=>{
        assert.notEqual(first,second)
        const paths=caches()
        assert.equal(new Set(paths).size,2)
        assert(paths.every(existsSync))
        assert.match(await (await fetch(second)).text(),/Review/)
        throw Error('Injected export failure')
      }),/Injected export failure/)
      assert(existsSync(active)&&!existsSync(caches()[1]))
      assert.match(await (await fetch(first)).text(),/Review/)
    })
    assert(!caches().some(existsSync))
  })
}
