// Bake only stale outputs. All Unity graphics are generated from this project's reviewed art.
import {createHash} from 'node:crypto'
import {closeSync,copyFileSync,existsSync,mkdirSync,mkdtempSync,openSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve,relative,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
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
const tasks={
  art:{inputs:['Unity/Export/font.py','Unity/Web/terms.txt','Unity/ProjectSettings/ProjectVersion.txt',
    'Unity/Packages/manifest.json','Unity/Notices/web.txt','Unity/Notices/mac.txt','Unity/Notices/win.txt',
    ...fonts,...publicArt.map(id=>'public/'+id)],
    names:['Cover.bytes','Portrait.bytes','ThirdPartyNotices.txt','CatActions.json','Reading.ttf','Display.ttf','Heading.ttf','Slant.ttf',
          ...loops.map(n=>n+'.wav'),...publicArt.filter(x=>x.startsWith('mew'))]},
  journal:{names:['Journal.png']},
  students:{names:['HummerStudents.bytes']},
  hero:{inputs:['model/hummer-coat.glb','model/coat-atlas.webp'],names:['HummerHero.bytes','HummerCoat.bytes','HummerHairs.bytes']},
  ground:{names:['CampusGround.bytes']},
  adventure:{names:['CampusAdventure.json','HummerWing.png']},
  campus:{inputs:['index.html','src/main.js','src/loading.js','src/game.js','src/rooms/index.js'],names:['Campus.bytes',...['library','lecture','student','auditorium','dining','commons'].map(s=>'Room-'+s+'.bytes')]}
}
// Exporters import modules in both Node and the live Vite scene. Include literal
// dynamic imports, room factories, local URLs and the pinned dependency graph.
export function exportInputs(task){
  const entry='Unity/Export/'+task+'.mjs',extra=tasks[task].inputs??[]
  const paths=new Set(['package-lock.json','Unity/sync.mjs','vite.config.js'])
  function add(name){
    if(paths.has(name))return
    paths.add(name)
    if(!/\.m?js$/.test(name))return
    const source=file(name)
    for(const [,spec] of source.matchAll(/['"]((?:\.{1,2}\/|\/src\/)[\w\/.-]+\.(?:m?js|glb|webp|png|json))['"]/g)){
      const local=spec.startsWith('/')?spec.slice(1):relative(root,resolve(root,dirname(name),spec)).split(sep).join('/')
      if(/^(src|model|Unity\/Export)\//.test(local))add(local)
    }
    // Vite expands the room registry at runtime. Include new factories as well
    // as edits or removals, while keeping unrelated exports reusable.
    if(/\bimport\.meta\.glob\s*\(/.test(source)||/import\s*\(\s*[^'"\s]/.test(source)){
      const base=name==='src/rooms/index.js'?'src/rooms':'src'
      for(const path of readdirSync(join(root,base),{recursive:true}))
        if(path.endsWith('.js'))add(base+'/'+path.split(sep).join('/'))
    }
  }
  for(const name of [entry,...extra])add(name)
  return [...paths]
}
function keys(name){
  const task=tasks[name],entry='Unity/Export/'+name+'.mjs',receipt=cache+'/'+name+'.receipt.json'
  const input=sha(exportInputs(name)),outputs=task.names.map(x=>join(out,x))
  let hit=false
  try{
    const old=JSON.parse(file(receipt))
    hit=old.input===input&&old.output===sha(outputs)
  }catch{}
  return {entry,task,receipt,input,hit,outputs}
}
function run(entry,url,dir,log){
  return new Promise((ok,fail)=>{
    const fd=openSync(log,'w',0o600)
    const child=spawn(process.execPath,[entry,url,dir],{stdio:['ignore',fd,fd],timeout:240000})
    closeSync(fd)
    child.once('error',fail)
    child.once('close',code=>code===0?ok():fail(Error(entry+' failed. See '+log)))
  })
}
async function sync({status,force}){
  const stale=[],valid=[]
  for(const name of Object.keys(tasks)){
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
        await run(entry,url,resolve(dir),cache+'/'+name+'.log')
        if(input!==keys(name).input)throw Error('Inputs changed during '+name+'. Re-run sync.')
        const files=task.names.map(x=>join(dir,'Generated','Resources',x))
        for(const item of files)if(!readFileSync(item).length)throw Error('Empty '+item)
        for(const [i,path] of outputs.entries()){
          if(existsSync(path)&&readFileSync(path).equals(readFileSync(files[i])))continue
          copyFileSync(files[i],path+'.new')
          renameSync(path+'.new',path)
        }
        const temp=receipt+'.new'
        writeFileSync(temp,JSON.stringify({input,output:sha(outputs)})+'\n')
        renameSync(temp,receipt)
      }finally{rmSync(dir,{recursive:true,force:true})}
    }
    // Bound simultaneous browser contexts and wait for both on failure.
    for(let i=0;i<stale.length;i+=2){
      const pair=await Promise.allSettled(stale.slice(i,i+2).map(push))
      for(const r of pair)if(r.status==='rejected')throw r.reason
    }
  })
  summary()
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.chdir(root)
  const {values}=parseArgs({options:{status:{type:'boolean'},force:{type:'boolean'}}})
  const {status}=values
  const lock=cache+'/unity.lock'
  let locked=false
  try{
    if(!status){
      mkdirSync(cache,{recursive:true})
      if(existsSync('Unity/Temp/UnityLockfile'))throw Error('Close the Unity project before replacing generated assets.')
      mkdirSync(lock)
      locked=true
    }
    await sync(values)
    if(!status){
      // Remove superseded inputs only after their replacements are installed.
      for(const name of loops)if(existsSync(join(out,name+'.wav')))
        for(const suffix of ['','.meta'])rmSync(join(out,name+'.mp3'+suffix),{force:true})
      for(const name of ['Cover.png','Portrait.png','Postcard.png']){
        if(!existsSync(join(out,'Cover.bytes'))||!existsSync(join(out,'Portrait.bytes')))break
        for(const suffix of ['','.meta'])rmSync(join(out,name+suffix),{force:true})
      }
    }
  }catch(e){
    console.error(e.code==='EEXIST'?'Another Unity command holds the project.':e.message)
    process.exitCode=1
  }finally{if(locked)rmSync(lock,{recursive:true})}
}
