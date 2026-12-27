#!/usr/bin/env node
// node production/blender.mjs [--status | --force] [--install]
// The cache covers the mesh and atlas consumed by the game. Use --force
// for fresh authoring intermediates, or model/build.sh directly for --studio.
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {closeSync,copyFileSync,cpSync,existsSync,lstatSync,mkdirSync,mkdtempSync,openSync,
  readFileSync,readdirSync,renameSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {dirname,join,relative,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'

const root=fileURLToPath(new URL('../',import.meta.url))
process.chdir(root)
const engine='checks/engine',receipt=engine+'/blender.json'
const staged='model/build',installed='model',files=['hummer-coat.glb','coat-atlas.webp']
const sha=data=>createHash('sha256').update(data).digest('hex')
const brief=s=>String(s).replace(/\s+/g,' ').slice(0,210)
let log

function blender(){
  const fallback=join(homedir(),'Applications/Blender.app/Contents/MacOS/Blender')
  const probe=exe=>spawnSync(exe,['--version'],{encoding:'utf8',timeout:15000,maxBuffer:65536})
  let exe=process.env.BLENDER||'blender'
  if(exe.includes('/'))exe=resolve(exe)
  let result=probe(exe)
  if(!process.env.BLENDER&&result.error?.code==='ENOENT')result=probe(exe=fallback)
  if(result.status!==0||!/^Blender \d/.test(result.stdout))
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
      include(relative(root,resolve(dirname(path),dep)))
  }
  for(const file of ['package.json','package-lock.json','production/blender.mjs'])include(file)
  for(const file of readdirSync('model'))if(/\.(?:mjs|json|py|png|sh)$/.test(file))include('model/'+file)
  for(const [,file] of readFileSync('model/build.sh','utf8').matchAll(/\bnode\s+(tests\/[\w./-]+\.mjs)\b/g))include(file)
  const hashes=[...paths].sort().map(path=>[path,sha(readFileSync(path))])
  const key=sha(JSON.stringify([tool.build,process.version,process.platform,process.arch,hashes]))
  return {key,paths}
}

function pair(dir){
  const digests={}
  for(const file of files){
    const path=join(dir,file),s=lstatSync(path,{throwIfNoEntry:false})
    if(!s?.isFile()||!s.size)return null
    digests[file]=sha(readFileSync(path))
  }
  return digests
}
function matches(dir,expected){
  const actual=pair(dir)
  return actual&&files.every(f=>actual[f]===expected?.[f])
}
function previous(){
  try{return JSON.parse(readFileSync(receipt,'utf8'))}
  catch(e){if(e.code==='ENOENT'||e instanceof SyntaxError)return null;throw e}
}
function directory(path){
  mkdirSync(path,{recursive:true})
  if(!lstatSync(path).isDirectory())throw Error('Expected a local directory at '+path)
}
function replace(path,bytes){
  const temp=path+'.'+process.pid+'.tmp'
  try{writeFileSync(temp,bytes,{flag:'wx'});renameSync(temp,path)}
  finally{rmSync(temp,{force:true})}
}
function publish(from,to,expected){
  directory(to)
  // Verify both source files before replacing either destination. Keep the
  // previous pair in memory for rollback if the second write fails.
  const updates=files.map(file=>{
    const bytes=readFileSync(join(from,file)),path=join(to,file)
    if(sha(bytes)!==expected[file])throw Error('Output changed during copy. Run again.')
    const stat=lstatSync(path,{throwIfNoEntry:false})
    if(stat&&!stat.isFile())throw Error('Expected a regular file at '+path)
    return {path,bytes,old:stat?readFileSync(path):null}
  })
  const written=[]
  try{for(const item of updates){replace(item.path,item.bytes);written.push(item)}}
  catch(e){
    for(const {path,old} of written)if(old)replace(path,old);else rmSync(path,{force:true})
    throw e
  }
}

function build(tool,source){
  directory(engine)
  const dir=mkdtempSync(engine+'/blender-'),work=join(dir,'work')
  log=join(dir,'build.log')
  const fd=openSync(log,'wx')
  try{
    // A cold build starts from sources in a fresh workspace. Failed checks
    // cannot leave partial staged outputs or inherit an earlier game mesh.
    rmSync(receipt,{force:true})
    for(const file of source.paths){
      const out=join(work,file)
      mkdirSync(dirname(out),{recursive:true})
      copyFileSync(file,out)
    }
    if(existsSync('node_modules'))symlinkSync(resolve('node_modules'),join(work,'node_modules'),'dir')
    const result=spawnSync('sh',['model/build.sh'],{cwd:work,env:{...process.env,BLENDER:tool.exe},stdio:['ignore',fd,fd]})
    if(result.status!==0)throw Error('Blender build or validation failed ('+(result.signal||result.status||result.error?.code)+')')
    const output=join(work,staged),assets=pair(output)
    if(!assets)throw Error('Build did not produce a mesh and atlas.')
    if(inputs(blender()).key!==source.key)throw Error('Blender inputs changed during the build. Run again.')
    directory(staged)
    for(const file of readdirSync(output)){
      if(!files.includes(file))cpSync(join(output,file),join(staged,file),{recursive:true})
    }
    publish(output,staged,assets)
    if(!matches(staged,assets))throw Error('Staged output digest mismatch.')
    const record={passed:true,key:source.key,blender:tool.version,assets,log,finished:new Date().toISOString()}
    replace(receipt,JSON.stringify(record,null,2)+'\n')
    return record
  }finally{
    closeSync(fd)
    rmSync(work,{force:true,recursive:true})
  }
}

try{
  const {values:{force,install,status}}=parseArgs({options:{
    force:{type:'boolean'},install:{type:'boolean'},status:{type:'boolean'}
  }})
  if(status&&(force||install))throw Error('--status is read only. Use it alone.')
  const tool=blender(),source=inputs(tool)
  let record=previous()
  const current=record?.passed===true&&record.key===source.key
  const stageOK=current&&matches(staged,record.assets),gameOK=current&&matches(installed,record.assets)
  let outcome
  if(status){
    outcome=stageOK?'validated staged pair':gameOK?'validated installed pair':'build required'
    if(gameOK&&stageOK)outcome+=' and installed match'
  }else{
    if(force||!stageOK&&!gameOK){
      record=build(tool,source)
      outcome='built and validated'
    }else if(stageOK)outcome='reused validated stage'
    else{publish(installed,staged,record.assets);outcome='restored validated installed pair to stage'}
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
}
