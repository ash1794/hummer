#!/usr/bin/env node
import {existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync} from 'node:fs'
import {availableParallelism} from 'node:os'
import {join,relative,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {promises,coveredBy,casesFor} from './intent.mjs'
import {preflight} from './preflight.mjs'
import {auditCoverage,job,suite} from './suites.mjs'
import {changes,cleanAt,current,freeze,git,measure,sha,snapshot,staged,unchanged} from './artifact.mjs'
import {checkGroup} from './process.mjs'
import {receipt} from './receipt.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
process.chdir(root)
// Reuse the local Playwright cache when a project keeps the optional
// mobile engines outside the user's browser profile.
const browsers=join(root,'checks/cross-engine/browsers')
if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync(browsers))
  process.env.PLAYWRIGHT_BROWSERS_PATH=browsers
const {positionals:[command='plan',...keys],values}=parseArgs({allowPositionals:true,options:{
  film:{type:'boolean'},compare:{type:'string'},message:{type:'string',short:'m'},jobs:{type:'string'}
}})
const full=command==='candidate',index=command==='staged'||command==='save'
const modes=['plan','test','staged','save','proof','play','ship','verify','candidate','mutate','model','doctor']
if(!modes.includes(command))throw Error('Choose '+modes.join(', '))
if((full||index)&&keys.length)throw Error('This command always checks the full tree')
if(command==='save'&&!values.message?.trim())throw Error('Supply a commit message with -m')
const all=Object.keys(promises)
const focus=keys.length?[...new Set(keys)]:all
const jobs=Number(values.jobs??Math.min(4,availableParallelism()))
if(!Number.isInteger(jobs)||jobs<1||jobs>6)throw Error('Choose 1 to 6 workers')
casesFor('unit',focus)

if(command==='plan'){
  const paths=changes(),areas=coveredBy(paths)
  const show=keys.length?focus:areas.length?areas:all
  console.log(paths.length+' pending paths · '+(areas.length?areas.join(', '):'general review'))
  for(const key of show){
    const p=promises[key]
    console.log('\n'+key+' · '+p.title+'\n'+p.stop+'\n'+p.review+'\n'+['unit','play','ship'].map(k=>k+' → '+p[k].join(' ')).join('\n'))
  }
  console.log('\nRun npm test or npm run studio -- verify '+show.join(' '))
}else if(command==='doctor'){
  const {chromium,webkit,firefox}=await import('playwright')
  console.log('Node',process.version,'Git',current().slice(0,10),auditCoverage())
  for(const [name,engine] of Object.entries({chromium,webkit,firefox})){
    const found=existsSync(engine.executablePath())||name==='chromium'&&existsSync('/Applications/Google Chrome.app')
    console.log(name,found?'available':'check local installation')
  }
  console.log('Working tree privacy check',preflight().ok?'passed':'needs review')
  console.log('No deployment, source publication or device claims are made by this tool.')
}else{
  try{await run()}catch(e){console.error(e.message);process.exitCode=1}
}

async function run(){
  const controller=new AbortController(),{signal}=controller
  const stop=()=>controller.abort()
  process.once('SIGINT',stop);process.once('SIGTERM',stop)
  const commit=current(),tree=index?staged():git('rev-parse','HEAD^{tree}')
  const store=join(root,'checks/studio')
  mkdirSync(store,{recursive:true})
  const logDir=mkdtempSync(join(store,command+'-'+commit.slice(0,7)+'-'))
  const runPath=relative(root,logDir)
  console.log('Review ·',runPath)
  const isolated=full||index
  const cwd=isolated?join(logDir,'workspace'):root
  const r={command,commit,tree:isolated?tree:null,focus,started:new Date().toISOString(),node:process.version,
    scope:full?'Committed snapshot':index?'Staged snapshot':'Working files',checks:[],passed:false}
  const record=entry=>{
    r.checks.push(entry)
    receipt(logDir,r)
    console.log(entry.ok?'  ✓':'  ×',entry.name,entry.ms+'ms')
  }
  const group=(tasks,parallel=1,where=cwd)=>{
    for(const task of tasks){
      if(process.platform!=='darwin')continue
      if(task.env?.PLAYER_ENGINE==='webkit')task.env.TMPDIR='/tmp'
      if(task.env?.PLAYER_ENGINE==='firefox'){
        // An independent profile avoids reading personal macOS preferences.
        const home=join(logDir,'firefox')
        mkdirSync(home,{recursive:true})
        Object.assign(task.env,{HOME:home,CFFIXED_USER_HOME:home})
      }
    }
    return checkGroup(tasks,{signal,logDir,cwd:where,record},parallel)
  }
  const runOne=(task,where=cwd)=>group([task],1,where)
  try{
    if(full)cleanAt(commit)
    const trust=preflight({staged:index})
    if(!trust.ok)throw Error(trust.findings.map(x=>x.path+' · '+x.message).join('\n'))
    r.inputs=trust.files
    if(index)git('diff','--cached','--check')
    if(full){
      const {webkit,firefox}=await import('playwright')
      for(const engine of [webkit,firefox])if(!existsSync(engine.executablePath()))
        throw Error('Install the matching Playwright WebKit and Firefox binaries, or point PLAYWRIGHT_BROWSERS_PATH at their cache.')
    }
    if(isolated){
      snapshot(tree,cwd)
      // A staged edit cannot accidentally depend on an unstaged runtime file.
      await runOne({name:'locked-dependencies',cmd:'npm',args:['ci','--ignore-scripts','--no-audit','--no-fund','--prefer-offline'],timeout:180})
      await runOne(job('catalogue','production/catalogue.mjs'))
    }else r.coverage=auditCoverage()
    const hash=file=>sha(readFileSync(join(cwd,file)))
    r.inputsHash=Object.fromEntries(['package-lock.json','model/hummer-coat.glb','model/coat-atlas.webp',
      'model/intended-character.json','production/intent.mjs','ops/source-scope.json'].map(file=>[file,hash(file)]))
    const common={focus,full,repo:root}
    if(!['proof','mutate','model'].includes(command)){
      await group([job('coat','model/validate.mjs'),job('proof-tools','production/character.test.mjs'),
        ...suite('unit',common)],jobs)
      if(focus.some(x=>['motion','control','campus','evening'].includes(x)))
        await runOne(job('campus-swarm','tests/swarm/run.mjs',
          [...(full?['--count','10000']:['--smoke']),'--out',join(logDir,'swarm')],{},300))
      if(focus.includes('class'))
        await runOne(job('class-matches','tests/late/run.mjs',
          ['--count',full?'1000':'40','--out',join(logDir,'matches')],{},180))
    }
    if(full||index||['mutate','verify'].includes(command))
      await runOne(job('counterexamples','production/mutations.mjs'))
    if(full||command==='model'){
      await runOne({name:'blender',cmd:'sh',args:['model/build.sh'],timeout:900})
      await runOne(job('reproduced-assets','tests/authoring-bind.mjs',['--reference']))
    }
    if(['verify','play','proof','ship','candidate'].includes(command)){
      const {serve}=await import('./serve.mjs')
      if(command!=='ship')await serve(cwd,null,async url=>{
        if(command!=='proof')await group(suite('play',{...common,url}),Math.min(jobs,2))
        if(full||command==='proof'){
          const args=[url,join(logDir,'proof')]
          if(values.film||full)args.push('--film')
          if(values.compare)args.push('--compare',resolve(root,values.compare))
          await runOne(job('character','production/character.mjs',args,{},900))
        }
      })
      if(['verify','ship','candidate'].includes(command)){
        const dir=join(logDir,'site')
        await runOne(job('production-build','production/compile.mjs',[dir]))
        r.build=measure(dir)
        // Detect a stale or unreproducible package before the long browser runs.
        await runOne(job('matching-bytes','tests/release.mjs',[dir]))
        await serve(cwd,dir,url=>group(suite('ship',{...common,url,dir}),1))
        unchanged(dir,r.build)
        if(full){
          cleanAt(commit)
          await runOne(job('history','ops/source-audit.mjs',['--verify']),root)
          const target=freeze(dir,{...r,passed:true},join(root,'checks'))
          await runOne({name:'static-archive',cmd:'python3',args:['production/package.py',target],timeout:60})
          const zip=join(root,'checks/distribution/hummer-on-campus-'+commit.slice(0,7)+'.zip')
          r.archive={file:relative(root,zip),sha:sha(readFileSync(zip))}
          cleanAt(commit)
        }
      }
    }
    if(index){
      if(staged()!==tree||current()!==commit)throw Error('The index or branch moved during the checks')
      if(command==='save'){
        console.log(git('commit','-m',values.message))
        if(git('rev-parse','HEAD^{tree}')!==tree)throw Error('Committed tree differs from tested tree')
        r.saved=current()
      }
    }
    r.passed=true
  }catch(e){
    r.failure=e.message
    throw e
  }finally{
    if(isolated&&existsSync(cwd)){
      if(existsSync(join(cwd,'checks')))renameSync(join(cwd,'checks'),join(logDir,'evidence'))
      rmSync(cwd,{recursive:true,force:true})
    }
    r.finished=new Date().toISOString()
    receipt(logDir,r,true)
    console.log(r.passed?'Passed':'Stopped','·',runPath+'/index.html')
    process.off('SIGINT',stop);process.off('SIGTERM',stop)
  }
}
