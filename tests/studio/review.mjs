import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {copyFileSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'

// Used only by the copied CLI scripts in this test's private dependency tree.
// Every browser request is synthetic, including the redirect and sockets.
export const chromium={
  async launch({channel}){
    if(process.argv[1].endsWith('campus-views.mjs')){
      console.log(channel??'bundled')
      process.exit(0)
    }
    let route,socket
    const context={
      route(pattern,handler){assert.equal(pattern,'**/*');route=handler},
      routeWebSocket(pattern,handler){assert.equal(pattern,'**/*');socket=handler}
    }
    return {
      async newPage(options){
        assert.equal(options.serviceWorkers,'block')
        return {context:()=>context,async goto(href){
          const local=new URL(href),credentials=new URL(href)
          credentials.username='test'
          for(const [target,method,status,want] of [
            [local.href,'GET',200,'fulfilled'],[local.origin+'/tea.webp','HEAD',200,'fulfilled'],
            [local.href,'GET',302,'aborted'],[local.href,'POST',200,'aborted'],
            [credentials.href,'GET',200,'aborted'],['http://localhost:9000/','GET',200,'aborted'],
            ['blob:'+local.href,'GET',200,'aborted'],['https://example.invalid/','GET',200,'aborted']
          ]){
            let fetched=false,outcome
            await route({
              request:()=>({url:()=>target,method:()=>method}),
              async fetch({maxRedirects}){fetched=maxRedirects===0?'one':'redirects';return {status:()=>status}},
              async abort(){outcome='aborted'},
              async fulfill(){outcome='fulfilled'}
            })
            assert.equal(outcome,want)
            assert.equal(fetched,want==='fulfilled'||status===302?'one':false)
          }
          let closed=false
          await socket({close(){closed=true}})
          assert(closed)
          console.log('local requests checked')
          process.exit(0)
        }}
      },
      async close(){}
    }
  }
}

async function checkDetector(cwd,signal){
  const marker=join(cwd,'pids')
  const args=signal?['production/mutations.mjs','--json']:['--input-type=module','-e',
    'import {audit} from "./production/mutations.mjs";console.log(JSON.stringify(await audit(1000)))']
  const worker=spawn(process.execPath,args,{cwd,env:{...process.env,MARKER:marker},timeout:8000,killSignal:'SIGKILL'})
  const done=once(worker,'close')
  let output='',pids=[]
  worker.stdout.setEncoding('utf8').on('data',data=>{output+=data})
  try{
    for(let i=0;i<200&&(!existsSync(marker)||!readFileSync(marker).length);i++)await pause(20)
    assert(existsSync(marker),'Detector grandchild did not start')
    pids=JSON.parse(readFileSync(marker))
    assert(pids.every(pid=>pid>1))
    if(signal)worker.kill(signal)
    const [code]=await done
    assert.equal(code,signal?1:0,output)
    const report=JSON.parse(output)
    if(signal)assert.match(report.error,/interrupted/)
    else assert.equal(report.baselines.find(b=>b.test==='touch-left').status,'timeout')
    assert.deepEqual(readdirSync(join(cwd,'checks')),[])
    for(const pid of pids)assert.throws(()=>process.kill(pid,0),{code:'ESRCH'})
    pids=[]
  }finally{
    if(worker.exitCode===null&&worker.signalCode===null)worker.kill('SIGKILL')
    for(const pid of pids)try{process.kill(pid,'SIGKILL')}catch(e){if(e.code!=='ESRCH')throw e}
    rmSync(marker,{force:true})
  }
}

export async function checkReview(dir){
  const cwd=join(dir,'review'),path=name=>join(cwd,name)
  const write=(name,data)=>writeFileSync(path(name),data)
  for(const name of ['production','ops','tests','src','node_modules/playwright','node_modules/sharp'])
    mkdirSync(path(name),{recursive:true})
  for(const file of ['production/campus-views.mjs','production/mutations.mjs','ops/postcard.mjs'])
    copyFileSync(new URL('../../'+file,import.meta.url),path(file))
  if(process.platform!=='win32'){
    // This simulated browser deliberately ignores SIGTERM.
    write('tests/touch-left.mjs',[
      'import {spawn} from "node:child_process"',
      'spawn(process.execPath,["-e",\'process.on("SIGTERM",()=>{});setTimeout(()=>{},10000);'+
        'require("node:fs").writeFileSync(process.env.MARKER,JSON.stringify([process.ppid,process.pid]))\'],{stdio:"ignore"})'
    ].join('\n'))
    for(const signal of [null,'SIGTERM','SIGINT'])await checkDetector(cwd,signal)
  }
  for(const name of ['playwright','sharp'])write('node_modules/'+name+'/package.json','{"type":"module","main":"index.js"}')
  write('node_modules/playwright/index.js','export {chromium} from '+JSON.stringify(import.meta.url))
  write('node_modules/sharp/index.js','export default null')
  write('package.json','{"type":"module"}')
  write('src/layout.js','export const blocks=[],surfaces={food:{x:0,z:0}}')
  write('src/scale.js','export const PLAN=1,METRES=1')
  for(const [value,expected] of [[undefined,'chrome'],['','bundled'],['msedge','msedge']]){
    const result=spawnSync(process.execPath,['production/campus-views.mjs'],{cwd,encoding:'utf8',
      env:{...process.env,CHROME_CHANNEL:value}})
    assert.equal(result.status,0,result.stderr)
    assert.equal(result.stdout.trim(),expected)
  }
  const postcard=url=>spawnSync(process.execPath,['ops/postcard.mjs',url],{cwd,encoding:'utf8'})
  const auth=new URL('http://localhost/'),user=new URL('http://localhost/')
  auth.password='x'
  user.username='name'
  for(const url of [auth.href,user.href,'https://localhost/','http://example.invalid/','ftp://localhost/']){
    const result=postcard(url)
    assert.notEqual(result.status,0)
    assert.match(result.stderr,/local HTTP game server/)
  }
  for(const url of ['http://127.0.0.1:5283/','http://localhost/','http://[::1]/']){
    const result=postcard(url)
    assert.equal(result.status,0,result.stderr)
    assert.match(result.stdout,/local requests checked/)
  }
}
