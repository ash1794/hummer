// Bake only stale outputs. All Unity graphics are generated from this project's reviewed art.
import {createHash} from 'node:crypto'
import {closeSync,copyFileSync,existsSync,mkdirSync,mkdtempSync,openSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import path,{join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {runJob,withProjectLock} from './Export/job.mjs'
import {parseArgs} from 'node:util'
import {serve} from '../production/serve.mjs'

const root=fileURLToPath(new URL('..',import.meta.url))
const cache='checks/engine',out='Unity/Assets/Hummer/Generated/Resources'
const file=path=>readFileSync(join(root,path),'utf8')
const sha=paths=>{
  const h=createHash('sha256')
  for(const name of [...new Set(paths)].sort()){
    const data=readFileSync(name)
    h.update(JSON.stringify([name,data.length])).update(data)
  }
  return h.digest('hex')
}
const loops=['garden','golden-hour','purr']
const publicArt=['hummer.webp','tea.webp','licenses.txt',...loops.map(n=>n+'.mp3'),
  ...Array.from({length:10},(_,i)=>'mew'+i+'.mp3')]
const fonts=['newsreader-latin-wght-normal','newsreader-latin-wght-italic','atkinson-hyperlegible-next-latin-wght-normal']
  .map(id=>'node_modules/@fontsource-variable/'+id.split('-latin-')[0]+'/files/'+id+'.woff2')
export const exportTasks={
  art:{inputs:['Unity/Export/font.py','Unity/Web/terms.txt','Unity/ProjectSettings/ProjectVersion.txt',
    'Unity/Packages/manifest.json','Unity/Notices/web.txt','Unity/Notices/mac.txt','Unity/Notices/win.txt',
    ...fonts,...publicArt.map(id=>'public/'+id)],
    names:['Cover.bytes','Portrait.bytes','ThirdPartyNotices.txt','CatActions.json','Reading.ttf','Display.ttf','Heading.ttf','Slant.ttf',
          ...loops.map(n=>n+'.wav'),...publicArt.filter(x=>x.startsWith('mew'))]},
  journal:{names:['Journal.bytes']},
  students:{names:['HummerStudents.bytes']},
  hero:{inputs:['model/hummer-coat.glb','model/coat-atlas.webp'],names:['HummerHero.bytes','HummerCoat.bytes','HummerHairs.bytes']},
  ground:{names:['CampusGround.bytes']},
  adventure:{names:['CampusAdventure.json','HummerWing.png']},
  campus:{inputs:['index.html','src/main.js','src/loading.js','src/game.js','src/rooms/index.js'],names:['Campus.bytes',...['library','lecture','student','auditorium','dining','commons'].map(s=>'Room-'+s+'.bytes')]}
}
// Exporters import modules in both Node and the live Vite scene. Include literal
// dynamic imports, room factories, local URLs and the pinned dependency graph.
export function exportInputs(task,pathsAPI=path){
  const {dirname,relative,resolve}=pathsAPI
  const portable=name=>name.replaceAll('\\','/')
  const entry='Unity/Export/'+task+'.mjs',extra=exportTasks[task].inputs??[]
  const paths=new Set(['package-lock.json','Unity/sync.mjs','vite.config.js'])
  function add(name){
    if(paths.has(name))return
    paths.add(name)
    if(!/\.m?js$/.test(name))return
    const source=file(name)
    for(const [,spec] of source.matchAll(/['"]((?:\.{1,2}\/|\/src\/)[\w\/.-]+\.(?:m?js|glb|webp|png|json))['"]/g)){
      const local=spec.startsWith('/')?spec.slice(1):portable(relative(root,resolve(root,dirname(name),spec)))
      if(/^(src|model|Unity\/Export)\//.test(local))add(local)
    }
    // Vite expands the room registry at runtime. Include new factories as well
    // as edits or removals, while keeping unrelated exports reusable.
    if(/\bimport\.meta\.glob\s*\(/.test(source)||/import\s*\(\s*[^'"\s]/.test(source)){
      const base=name==='src/rooms/index.js'?'src/rooms':'src'
      for(const path of readdirSync(join(root,base),{recursive:true}))
        if(path.endsWith('.js'))add(base+'/'+portable(path))
    }
  }
  for(const name of [entry,...extra])add(name)
  return [...paths]
}
function keys(name){
  const task=exportTasks[name],entry='Unity/Export/'+name+'.mjs',receipt=cache+'/'+name+'.receipt.json'
  const input=sha(exportInputs(name)),outputs=task.names.map(x=>out+'/'+x)
  let hit=false
  try{
    const old=JSON.parse(file(receipt))
    hit=old.input===input&&old.output===sha(outputs)
  }catch{}
  return {entry,task,receipt,input,hit,outputs}
}
async function run(entry,url,dir,log,signal,timeout){
  const fd=openSync(log,'w',0o600)
  try{
    const {code,stopped}=await runJob(process.execPath,[entry,url,dir],{stdio:['ignore',fd,fd],signal,timeout})
    if(stopped||code!==0)throw Error(entry+' '+(stopped||'failed')+'. See '+log)
  }finally{closeSync(fd)}
}

function replace(path,write){
  const temp=path+'.new'
  try{write(temp);renameSync(temp,path)}
  finally{rmSync(temp,{force:true})}
}

async function sync({status,force},signal){
  const timeout=Number(process.env.UNITY_EXPORT_TIMEOUT_MS??240000)
  if(!Number.isInteger(timeout)||timeout<1||timeout>2147483647)
    throw Error('UNITY_EXPORT_TIMEOUT_MS must be a positive integer up to 2147483647.')
  const stale=[],valid=[]
  for(const name of Object.keys(exportTasks)){
    if(!force&&keys(name).hit)valid.push(name)
    else stale.push(name)
  }
  const summary=()=>console.log('Unity assets · '+valid.length+' reused · '+(status?'pending ':'rebuilt ')+(stale.join(', ')||'none'))
  if(status||!stale.length)return summary()
  mkdirSync(out,{recursive:true})
  await serve(root,null,async url=>{
    const push=async name=>{
      const {entry,task,receipt,input,outputs}=keys(name)
      const dir=mkdtempSync(cache+'/export-')
      try{
        await run(entry,url,resolve(dir),cache+'/'+name+'.log',signal,timeout)
        signal.throwIfAborted()
        if(input!==keys(name).input)throw Error('Inputs changed during '+name+'. Re-run sync.')
        const files=task.names.map(x=>join(dir,'Generated','Resources',x))
        for(const item of files)if(!readFileSync(item).length)throw Error('Empty '+item)
        for(const [i,path] of outputs.entries()){
          if(existsSync(path)&&readFileSync(path).equals(readFileSync(files[i])))continue
          replace(path,temp=>copyFileSync(files[i],temp))
        }
        replace(receipt,temp=>writeFileSync(temp,JSON.stringify({input,output:sha(outputs)})+'\n'))
      }finally{rmSync(dir,{recursive:true,force:true})}
    }
    // Bound simultaneous browser contexts and wait for both on failure.
    for(let i=0;i<stale.length;i+=2){
      signal.throwIfAborted()
      const pair=await Promise.allSettled(stale.slice(i,i+2).map(push))
      for(const r of pair)if(r.status==='rejected')throw r.reason
    }
  })
  signal.throwIfAborted()
  summary()
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.chdir(root)
  const {values}=parseArgs({options:{status:{type:'boolean'},force:{type:'boolean'}}})
  const {status}=values
  try{
    if(status)await sync(values)
    else await withProjectLock(cache,async signal=>{
      if(existsSync('Unity/Temp/UnityLockfile'))throw Error('Close the Unity project before replacing generated assets.')
      await sync(values,signal)
      signal.throwIfAborted()
      // Remove superseded inputs only after their replacements are installed.
      const remove=name=>{
        for(const suffix of ['','.meta'])rmSync(join(out,name+suffix),{force:true})
      }
      for(const name of loops)if(existsSync(join(out,name+'.wav')))remove(name+'.mp3')
      if(existsSync(join(out,'Journal.bytes')))remove('Journal.png')
      if(existsSync(join(out,'Cover.bytes'))&&existsSync(join(out,'Portrait.bytes')))
        for(const name of ['Cover.png','Portrait.png','Postcard.png'])remove(name)
    })
  }catch(e){
    console.error(e.message)
    process.exitCode=1
  }
}
