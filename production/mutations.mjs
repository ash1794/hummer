// node production/mutations.mjs [--json]
// Each counterexample changes one production expression. Its detector must
// first pass unchanged, then fail the named assertion in a fresh process.
import {AssertionError} from 'node:assert'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {copyFileSync,cpSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {availableParallelism} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const cases=[
  ['stick-left','play.css','touch-left',
    'left:max(calc(env(safe-area-inset-left) + 17px),calc(var(--grip) - .5 * var(--size)))',
    'left:var(--edge)','Sprint unreachable on the left'],
  ['landscape-inset','play.css','touch-left',
    '--grip:max(calc(env(safe-area-inset-left) + 92px),min(14vw,119px))','--grip:clamp(92px,14vw,119px)',
    'Sprint unreachable on the left at 844px with inset 44'],
  ['stick-speed','controls.js','touch-pace',
    'run:outer*outer*(3-2*outer)','run:outer>0?1:0','Discontinuous speed at'],
  ['stick-turn','physics.js','touch-pace',
    'const boost=(speed-TROT)/(SPRINT-TROT)','const boost=speed>TROT?1:0','Heading jump at boost onset'],
  ['shoulder-steering','camera.js','camera-steering',
    'basis=intro&&!leaving?yawAtReset:yaw','basis=intro&&!leaving?yawAtReset:view','shoulder steered the cat'],
  ['lens-clearance','camera.js','camera-rest',
    'const clearance=.105','const clearance=0','camera obstruction at tick'],
  ['ledge-boundary','physics.js','camera-reading',
    'gap<.01||gap>reach+1e-6','gap<.01||gap>=reach','Reading ledge catch, drop or visibility mismatch'],
  ['tail-turn','tail-contact.js','plume-perches',
    'track=continuous&&guard>0','track=continuous&&guard>0&&settled>.001','switched sides in one frame'],
  ['tail-overhang','tail-contact.js','plume-perches',
    'Infinity,pad*.98','Infinity,pad*1.12','curled back onto seat'],
  ['save-units','progress.js','adventure',
    'version:journalVersion,physical:true,purse','version:journalVersion,purse','Physical save coordinates were rescaled'],
  ['airborne-save','adventure.js','adventure',
    'saveProgress({...state,player:checkpoint})','saveProgress(state)','Airborne pose replaced the grounded checkpoint'],
  ['stale-tab','progress.js','save-boundaries',
    'if(localStorage.getItem(key)===lastDisk)','if(lastDisk!==undefined)','A stale tab overwrote newer progress'],
  ['practice-record','adventure.js','save-boundaries',
    'fresh||temporary?null:readProgress()','fresh?null:readProgress()','Practice inherited an adventure record'],
  ['practice-save','adventure.js','save-boundaries',
    'if(!state||temporary)return false','if(!state)return false','Practice overwrote the adventure save'],
  ['private-query','challenge.js','save-boundaries',
    "url.search=''","",'Shared link leaked extra data'],
  ['partial-target','challenge.js','save-boundaries',
    '[0-9]{0,3}$/.test(hash)','[0-9]{0,3}/.test(hash)','Accepted a malformed score target'],
  ['free-roam-reward','adventure.js','save-boundaries',
    'if(!temporary)collect(wing,airborne,','if(!temporary&&!roam)collect(wing,airborne,','Free roam missed a discovery'],
  ['repeat-room','adventure.js','save-boundaries',
    'if(!state.visits.includes(index)){','if(true){','Reload paid a second time'],
  ['free-roam-invite','adventure.js','save-boundaries',
    'if(roam||temporary)near=null','if(temporary)near=null','Free roam accepted an invitation']
].map(([id,source,test,before,after,expected])=>({id,source,test,before,after,expected}))

// Only direct ESM tests that finish their assertions on import belong here.
// Use IPC so a printed message, process crash or missing dependency cannot
// count as detection. Remove the private args before tests read a preview URL.
async function probe(){
  const [,test]=process.argv.splice(2)
  const entry=pathToFileURL(resolve('tests',test+'.mjs')).href
  try{
    await import(entry)
    process.send({status:'passed'})
  }catch(error){
    const site=error?.stack?.split('\n').find(line=>line.startsWith('    at '))
    if(!(error instanceof AssertionError)||error.code!=='ERR_ASSERTION'||!site?.includes(entry+':'))throw error
    process.send({status:'assertion',message:error.message.split('\n')[0]})
  }
}

async function run(dir,test,signal,timeout){
  signal.throwIfAborted()
  const group=process.platform!=='win32'
  const child=fork(new URL(import.meta.url),['--probe',test],{
    cwd:dir,detached:group,execArgv:[],stdio:['ignore','ignore','pipe','ipc']
  })
  let result,diagnostic='',expired=false,force
  child.on('message',message=>{result=message})
  child.stderr.setEncoding('utf8').on('data',text=>{
    if(diagnostic.length<2000)diagnostic+=text
  })
  function kill(name){
    if(!child.pid)return
    try{if(group)process.kill(-child.pid,name);else child.kill(name)}
    catch(error){if(error.code!=='ESRCH')throw error}
  }
  // Let Playwright close its own browser first. A stuck detector or a
  // surviving descendant must not keep the stderr pipe open forever.
  function stop(){
    if(force)return
    kill('SIGTERM')
    force=setTimeout(()=>kill('SIGKILL'),750)
  }
  signal.addEventListener('abort',stop)
  const deadline=setTimeout(()=>{expired=true;stop()},timeout)
  try{
    const [code,reason]=await once(child,'close')
    signal.throwIfAborted()
    if(expired)return {status:'timeout',message:'Detector exceeded '+timeout/1000+' seconds'}
    if(code!==0||reason||!result)return {status:'error',message:diagnostic.trim().slice(0,1000)||'Detector exited without a result'}
    return result
  }finally{
    clearTimeout(deadline)
    signal.removeEventListener('abort',stop)
    if(force){clearTimeout(force);kill('SIGKILL')}
  }
}

async function check(test,dir,signal,timeout){
  const variants=cases.filter(item=>item.test===test)
  const results=[]
  // The project package and dependencies resolve through the parent path.
  // Never write in the working source or copy the model or owner media.
  cpSync(join(root,'src'),join(dir,'src'),{recursive:true,filter:path=>{
    const entry=lstatSync(path)
    return entry.isDirectory()||entry.isFile()&&/\.(js|css)$/.test(path)
  }})
  mkdirSync(join(dir,'tests'))
  const script=test+'.mjs'
  copyFileSync(join(root,'tests',script),join(dir,'tests',script))
  const baseline=await run(dir,test,signal,timeout)
  for(const {id,source,before,after,expected} of variants){
    const item={id,source,test,expected}
    results.push(item)
    if(baseline.status!=='passed'){item.status='baseline-failed';continue}
    const path=join(dir,'src',source),clean=readFileSync(path,'utf8')
    if(before===after||clean.split(before).length!==2){
      item.status='invalid-target'
      item.message='Expected exactly one match for '+before
      continue
    }
    writeFileSync(path,clean.replace(before,()=>after))
    const result=await run(dir,test,signal,timeout)
    writeFileSync(path,clean)
    Object.assign(item,result)
    if(result.status==='passed')item.status='survived'
    if(result.status==='assertion')item.status=result.message.includes(expected)?'caught':'wrong-assertion'
  }
  return {test,baseline,results}
}

export async function audit(timeout=20000){
  const scratch=join(root,'checks')
  mkdirSync(scratch,{recursive:true})
  const dir=mkdtempSync(join(scratch,'mutations-'))
  const controller=new AbortController(),{signal}=controller
  const stop=()=>controller.abort(Error('Mutation review interrupted'))
  process.on('SIGINT',stop)
  process.on('SIGTERM',stop)
  try{
    const tests=[...new Set(cases.map(item=>item.test))]
    const queue=tests.entries(),groups=[]
    async function worker(){
      for(const [index,test] of queue){
        if(signal.aborted)return
        try{groups[index]=await check(test,join(dir,String(index)),signal,timeout)}
        catch(error){
          const failure={status:'error',message:error.message}
          const results=cases.filter(c=>c.test===test).map(({id,source})=>({id,source,test,...failure}))
          groups[index]={test,baseline:failure,results}
        }
      }
    }
    await Promise.all(Array.from({length:Math.min(4,availableParallelism(),tests.length)},worker))
    signal.throwIfAborted()
    const baselines=groups.map(({test,baseline})=>({test,...baseline}))
    const results=groups.flatMap(group=>group.results)
    const caught=results.filter(item=>item.status==='caught').length
    return {ok:caught===cases.length,caught,total:cases.length,baselines,results}
  }finally{
    process.off('SIGINT',stop)
    process.off('SIGTERM',stop)
    rmSync(dir,{recursive:true,force:true})
  }
}

if(process.send&&process.argv[2]==='--probe')await probe()
else if(resolve(process.argv[1]||'.')===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2)
  if(args.length>1||args.length===1&&args[0]!=='--json'){
    console.error('Run node production/mutations.mjs [--json]')
    process.exitCode=2
  }else{
    const report=await audit().catch(error=>({ok:false,caught:0,total:cases.length,error:error.message}))
    if(args.length)console.log(JSON.stringify(report,null,2))
    else if(report.error)console.error(report.error)
    else{
      for(const b of report.baselines)if(b.status!=='passed')console.error('baseline',b.test,b.status,b.message)
      for(const r of report.results)console.log(r.status,r.id,'→',r.test,r.message||r.expected)
      console.log(report.caught+'/'+report.total,'regressions caught')
    }
    if(!report.ok)process.exitCode=1
  }
}
