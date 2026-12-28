#!/usr/bin/env node
// node production/blender.mjs [--status | --force] [--install]
// The cache covers the mesh and atlas consumed by the game. Use --force
// for fresh authoring intermediates, or model/build.sh directly for --studio.
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,
  renameSync,rmdirSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {dirname,join,relative,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs,promisify} from 'node:util'
import {matches,pair,publish} from '../model/install-coat.mjs'
import {execute} from './process.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
process.chdir(root)
const engine='checks/engine',receipt=engine+'/blender.json',lock=engine+'/blender.lock'
const staged='model/build',installed='model'
const sha=data=>createHash('sha256').update(data).digest('hex')
const brief=s=>String(s).replace(/\s+/g,' ').slice(0,210)
let log

async function blender(signal){
  const fallback=join(homedir(),'Applications/Blender.app/Contents/MacOS/Blender')
  const probe=exe=>promisify(execFile)(exe,['--version'],{encoding:'utf8',timeout:15000,maxBuffer:65536,signal})
  let exe=process.env.BLENDER||'blender'
  if(/[\\/]/.test(exe))exe=resolve(exe)
  const result=await probe(exe).catch(error=>{
    if(!process.env.BLENDER&&error.code==='ENOENT')return probe(exe=fallback)
    throw error
  }).catch(()=>null)
  signal.throwIfAborted()
  if(!result||!/^Blender \d/.test(result.stdout))
    throw Error('Could not identify Blender. Set BLENDER to its executable.')
  return {exe,version:brief(result.stdout.split('\n')[0]),build:sha(result.stdout)}
}

// Follow the build script's checks and their local JS dependencies. A menu,
// unrelated test or Unity edit should not invalidate Hummer's Blender inputs.
function inputs(tool){
  const paths=new Set()
  function include(path){
    if(paths.has(path))return
    if(path.startsWith('..')||!lstatSync(path).isFile())throw Error('Invalid Blender input '+path)
    paths.add(path)
    if(!/\.m?js$/.test(path))return
    const source=readFileSync(path,'utf8')
    for(const [,dep] of source.matchAll(/\b(?:from|import)\s*(?:\(\s*)?['"](\.{1,2}\/[^'"]+\.m?js)['"]/g))
      include(relative(root,resolve(dirname(path),dep)).replaceAll('\\','/'))
  }
  for(const file of ['package.json','package-lock.json','production/blender.mjs'])include(file)
  for(const file of readdirSync('model'))if(/\.(?:mjs|json|py|png|sh)$/.test(file))include('model/'+file)
  for(const [,file] of readFileSync('model/build.sh','utf8').matchAll(/\bnode\s+(tests\/[\w./-]+\.mjs)\b/g))include(file)
  const hashes=[...paths].sort().map(path=>[path,sha(readFileSync(path))])
  const key=sha(JSON.stringify([tool.build,process.version,process.platform,process.arch,hashes]))
  return {key,paths}
}

function previous(){
  try{return JSON.parse(readFileSync(receipt,'utf8'))}
  catch(e){if(e.code==='ENOENT'||e instanceof SyntaxError)return null;throw e}
}
function directory(path){
  mkdirSync(path,{recursive:true})
  if(!lstatSync(path).isDirectory())throw Error('Expected a local directory at '+path)
}
// Only a complete directory can become the stage. Preserve the prior one
// through receipt publication, including any separately authored scenes.
function commitStage(dir,output,assets,record){
  const backup=join(dir,'previous'),pending=join(dir,'receipt.tmp')
  const old=lstatSync(staged,{throwIfNoEntry:false})
  if(old&&!old.isDirectory())throw Error('Expected a local directory at '+staged)
  if(record)writeFileSync(pending,JSON.stringify(record,null,2)+'\n',{flag:'wx'})
  if(old)renameSync(staged,backup)
  try{
    renameSync(output,staged)
    if(!matches(staged,assets))throw Error('Staged output digest mismatch.')
    if(record)renameSync(pending,receipt)
  }catch(error){
    if(existsSync(staged))renameSync(staged,output)
    if(old)renameSync(backup,staged)
    throw error
  }
  // Keep separately authored files (e.g. Hummer-motion.blend) in the log
  // directory. Don't accumulate another full bake on each forced rebuild.
  if(old){
    for(const file of readdirSync(staged)){
      const path=join(backup,file)
      if(lstatSync(path,{throwIfNoEntry:false})?.isFile())rmSync(path)
    }
    if(!readdirSync(backup).length)rmdirSync(backup)
  }
}

async function build(tool,source,signal){
  const dir=mkdtempSync(engine+'/blender-'),work=join(dir,'work')
  log=join(dir,'build.log')
  try{
    // A cold build starts from sources in a fresh workspace. Failed checks
    // cannot leave partial staged outputs or inherit an earlier game mesh.
    for(const file of source.paths){
      const out=join(work,file)
      mkdirSync(dirname(out),{recursive:true})
      copyFileSync(file,out)
    }
    if(existsSync('node_modules'))symlinkSync(resolve('node_modules'),join(work,'node_modules'),'dir')
    const result=await execute({name:'build',cmd:'sh',args:['model/build.sh'],timeout:900,env:{BLENDER:tool.exe}},
      {cwd:work,logDir:dir,signal})
    if(!result.ok)throw Error('Blender build or validation failed ('+(result.reason||result.code)+')')
    const output=join(work,staged),assets=pair(output)
    if(!assets)throw Error('Build did not produce a mesh and atlas.')
    if(inputs(await blender(signal)).key!==source.key)throw Error('Blender inputs changed during the build. Run again.')
    const record={passed:true,key:source.key,blender:tool.version,assets,log,finished:new Date().toISOString()}
    commitStage(dir,output,assets,record)
    return record
  }finally{
    rmSync(work,{force:true,recursive:true})
    rmSync(join(dir,'receipt.tmp'),{force:true})
  }
}

function restore(assets){
  const dir=mkdtempSync(engine+'/blender-'),output=join(dir,'work')
  mkdirSync(output)
  try{
    publish(installed,output,assets)
    commitStage(dir,output,assets)
  }finally{rmSync(output,{force:true,recursive:true})}
}

const controller=new AbortController()
const stop=()=>controller.abort()
let locked=false
try{
  const {values:{force,install,status}}=parseArgs({options:{
    force:{type:'boolean'},install:{type:'boolean'},status:{type:'boolean'}
  }})
  if(status&&(force||install))throw Error('--status is read only. Use it alone.')
  process.on('SIGINT',stop)
  process.on('SIGTERM',stop)
  if(!status){
    directory(engine)
    try{mkdirSync(lock);locked=true}
    catch(error){
      if(error.code==='EEXIST')throw Error('Coat workspace locked by another build.')
      throw error
    }
  }
  const tool=await blender(controller.signal),source=inputs(tool)
  let record=previous()
  const current=record?.passed===true&&record.key===source.key
  const stageOK=current&&matches(staged,record.assets),gameOK=current&&matches(installed,record.assets)
  let outcome
  if(status){
    outcome=stageOK?'validated staged pair':gameOK?'validated installed pair':'build required'
    if(gameOK&&stageOK)outcome+=' and installed match'
  }else{
    if(force||!stageOK&&!gameOK){
      record=await build(tool,source,controller.signal)
      outcome='built and validated'
    }else if(stageOK)outcome='reused validated stage'
    else{restore(record.assets);outcome='restored validated installed pair to stage'}
    if(install){
      if(!matches(installed,record.assets))publish(staged,installed,record.assets)
      outcome+=' · installed'
    }
  }
  console.log(tool.version+' · '+outcome)
  if(!status||stageOK||gameOK)console.log('Build log · '+brief(record.log))
}catch(e){
  console.error('Blender · '+brief(e.message))
  if(log)console.error('Build log · '+log)
  process.exitCode=1
}finally{
  if(locked)rmdirSync(lock)
  process.off('SIGINT',stop)
  process.off('SIGTERM',stop)
}
