// node production/character.mjs http://127.0.0.1:5173/ checks/character [--film]
// Add --compare <earlier proof directory> or reuse the same output directory.
// Each run keeps its own take. Open index.html directly for blind review.
import {chromium} from 'playwright'
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {copyFile,lstat,mkdir,mkdtemp,readFile,rename,rm,writeFile} from 'node:fs/promises'
import {basename,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs,promisify} from 'node:util'
import {prepare,route,seed,settings,start,studio} from './character-scene.mjs'
import {gallery} from './character-page.mjs'

const marker='<!doctype html>\n<!-- Hummer character proof -->'
const recipe=createHash('sha256').update(JSON.stringify([seed,settings,route,prepare.toString(),start.toString(),studio.toString()])).digest('hex')

export function options(args){
  const {positionals,values}=parseArgs({args,allowPositionals:true,options:{film:{type:'boolean',default:false},compare:{type:'string'}}})
  if(positionals.length!==2||!positionals[1]||values.compare==='')
    throw Error('Usage: node production/character.mjs <loopbackDevURL> <outputDir> [--film] [--compare <proofDir>]')
  const url=new URL(positionals[0])
  if(!['http:','https:'].includes(url.protocol)||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.href!==url.origin+'/')
    throw Error('Use the root of a loopback development server')
  return {url,dir:resolve(positionals[1]),film:values.film,compare:values.compare&&resolve(values.compare)}
}

async function encode(dir,view,signal){
  const {default:ffmpeg}=await import('@ffmpeg-installer/ffmpeg')
  await promisify(execFile)(ffmpeg.path,[
    '-hide_banner','-loglevel','error','-nostdin','-framerate',String(route.fps),'-start_number','1',
    '-i','frames/%04d.jpg','-an','-c:v','libx264','-crf','16','-preset','veryfast',
    '-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-pix_fmt','yuv420p','-movflags','+faststart',view+'.mp4'
  ],{cwd:dir,signal,timeout:60000,killSignal:'SIGKILL'})
  await rm(join(dir,'frames'),{recursive:true})
}

async function capture({url,film},dir){
  const signal=AbortSignal.timeout(film?240000:90000)
  const browser=await chromium.launch({
    channel:existsSync(chromium.executablePath())?undefined:'chrome',timeout:20000,
    args:['--mute-audio','--disable-background-networking','--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
      ...(process.platform==='darwin'?['--use-angle=metal']:[])]
  })
  const close=()=>browser.close().catch(()=>{})
  signal.addEventListener('abort',close,{once:true})
  const shots=[]
  try{
    for(const [view,{width,height,dpr}] of Object.entries(settings)){
      signal.throwIfAborted()
      const phone=view==='phone',room=view==='portrait',moving=film&&!room
      const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr,hasTouch:phone,
        isMobile:phone,serviceWorkers:'block',reducedMotion:'no-preference',locale:'en-US'})
      page.setDefaultTimeout(20000)
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',msg=>{if(msg.type()==='error'&&/THREE.WebGLProgram|GL_INVALID|shader error/i.test(msg.text()))errors.push(msg.text())})
      await page.context().routeWebSocket('**/*',()=>{})
      await page.context().route('**/*',async r=>{
        const target=new URL(r.request().url())
        if(target.origin!==url.origin||!['GET','HEAD'].includes(r.request().method()))return r.abort()
        try{
          // A continued redirect can escape Playwright's route interception.
          const response=await r.fetch({maxRedirects:0,timeout:15000})
          if(response.status()>=300&&response.status()<400)return await r.abort()
          await r.fulfill({response})
        }catch{await r.abort().catch(()=>{})}
      })
      await page.addInitScript(prepare,seed)
      await page.goto(url.href,{waitUntil:'domcontentloaded'})
      await page.click(room?'#meet':'#play')
      await page.waitForFunction(mode=>window.__hummer?.mode===mode,room?'studio':'game')
      await page.evaluate(start,route)
      async function record({name,png,jpg,...data}){
        signal.throwIfAborted()
        if(errors.length)throw Error(errors[0])
        if(name){
          const file=view+'-'+name+'.png'
          if(!png||!/^[a-z-]+\.png$/.test(file))throw Error('Missing image for '+file)
          await writeFile(join(dir,file),Buffer.from(png,'base64'))
          shots.push({view,name,...data})
        }
        if(moving)await writeFile(join(dir,'frames',String(data.frame).padStart(4,'0')+'.jpg'),Buffer.from(jpg,'base64'))
      }
      if(room){
        for(const shot of await page.evaluate(studio))await record(shot)
      }else{
        if(moving)await mkdir(join(dir,'frames'))
        for(let i=1;i<=route.frames;i++)if(moving||route.stills[i])
          await record(await page.evaluate(([frame,film])=>window.advanceProof(frame,film),[i,moving]))
      }
      await page.close()
      if(errors.length)throw Error(errors[0])
      if(moving)await encode(dir,view,signal)
      console.log('Captured '+view+(moving?' and silent film':''))
    }
    return shots
  }catch(error){
    signal.throwIfAborted()
    throw error
  }finally{
    signal.removeEventListener('abort',close)
    await close()
  }
}

// Only read our own proof format. Never embed earlier page HTML or copy a
// source tree. File names and dimensions come from the new capture.
async function earlier(dir){
  const file=join(dir,'character.json'),index=join(dir,'index.html')
  if(!existsSync(file)&&!existsSync(index))return null
  if(!existsSync(index)||!existsSync(file)||!(await lstat(file)).isFile()||!(await lstat(index)).isFile()||
     !(await readFile(index,'utf8')).startsWith(marker))
    throw Error('The output directory contains an unrelated index or manifest')
  const take=JSON.parse(await readFile(file,'utf8'))
  if(!/^take-[a-zA-Z0-9]{6}$/.test(take.folder)||!(await lstat(join(dir,take.folder))).isDirectory())
    throw Error('Invalid previous take directory')
  if(take.recipe!==recipe)throw Error('Different capture recipe. Use a new output directory for this sequence.')
  return take
}

export function compatible(before,shots){
  const dimensions=list=>list.map(s=>[s.view,s.name,s.width,s.height,s.frame])
  if(JSON.stringify(dimensions(before.shots))!==JSON.stringify(dimensions(shots)))
    throw Error('The two takes need the same views, frame numbers and drawing buffer dimensions')
}

export async function produce(args){
  const opts=options(args)
  const {dir,film,compare}=opts
  const current=await earlier(dir)
  const prior=compare?await earlier(compare):current
  if(compare&&!prior)throw Error('The comparison directory has no Hummer proof')
  await mkdir(dir,{recursive:true})
  const target=await mkdtemp(join(dir,'take-'))
  let published=false,imported
  try{
    const shots=await capture(opts,target)
    const take={recipe,folder:basename(target),film,shots,seed,settings,route}
    let ref=null
    if(prior){
      compatible(prior,shots)
      const external=compare&&compare!==dir
      if(external)imported=await mkdtemp(join(dir,'take-'))
      ref={folder:external?basename(imported):prior.folder,film:prior.film===true}
      const files=shots.map(s=>s.view+'-'+s.name+'.png')
      if(ref.film)files.push('desktop.mp4','phone.mp4')
      for(const name of files){
        const file=join(compare||dir,prior.folder,name)
        if(!(await lstat(file)).isFile())throw Error('Missing prior frame '+name)
        if(external)await copyFile(file,join(dir,ref.folder,name))
      }
    }
    const json=JSON.stringify(take,null,2)+'\n'
    await writeFile(join(target,'capture.json'),json)
    await writeFile(join(target,'index.tmp'),marker+'\n'+gallery(take,ref))
    await writeFile(join(target,'manifest.tmp'),json)
    await rename(join(target,'manifest.tmp'),join(dir,'character.json'))
    published=true
    await rename(join(target,'index.tmp'),join(dir,'index.html'))
    console.log('Character proof ready · '+shots.length+' views'+(prior?' · blind A/B':'')+' · index.html')
    return take
  }finally{
    if(!published){
      await rm(target,{recursive:true,force:true})
      if(imported)await rm(imported,{recursive:true,force:true})
    }
  }
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{await produce(process.argv.slice(2))}
  catch(e){console.error('Character proof failed. '+e.message);process.exitCode=1}
}
