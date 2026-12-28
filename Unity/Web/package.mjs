// Stage a new directory mounted at /unity/. Never copy a whole Unity export.
import {createHash} from 'node:crypto'
import {chmodSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve,sep} from 'node:path'
import {parseArgs} from 'node:util'
import {Script} from 'node:vm'
import {brotliCompressSync,constants,gzipSync} from 'node:zlib'

import {gameNotices,reviewedUnityVersion} from '../Export/notices.mjs'
const usage='node Unity/Web/package.mjs --build <Web/Build> --main <main-freeze> --terms <terms.txt> --out <new-directory>'
const player=['Web.data','Web.framework.js','Web.loader.js','Web.wasm']
const faces=['newsreader-latin-wght-normal','newsreader-latin-wght-italic','atkinson-hyperlegible-next-latin-wght-normal']
const stat=path=>lstatSync(path,{throwIfNoEntry:false})
const digest=data=>createHash('sha256').update(data).digest('hex')
class InputError extends Error {}
function check(ok,message){if(!ok)throw new InputError(message)}
function file(path,label){
  const info=stat(path)
  check(info?.isFile()&&info.size>0,label+' must be a nonempty regular file')
  return readFileSync(path)
}
function text(bytes,label){
  let result
  try{result=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{}
  check(result?.trim()&&!result.includes('\0'),label+' must contain UTF-8 text')
  return result
}

// Unity's stripped IL2CPP runtime can retain editor filenames in diagnostics.
// Accept only this public handle and engine source files, never project paths.
function checkPaths(label,bytes){
  const rejected='Private path or debug information in '+label
  const paths=/[\\/](?:Users|home|projects|Volumes|private|Documents|Desktop|Downloads|\.ssh|Library|var[\\/]folders|tmp|workspaces?)[\\/]|\.codex(?:-attachments|[\w.-]*[\\/])/gi
  const diagnostic=/^\/Users\/([^/]+)\/Applications\/Unity\/Hub\/Editor\/[\d.a-z]+\/Unity\.app\/Contents\/Resources\/Scripting\/il2cpp\/libil2cpp\/(?:vm|icalls)\/(?:\w[\w.]*\/)*\w+\.cpp\(\d+\) : Unsupported internal call for IL2CPP/
  let count=0
  function scan(raw,known=false){
    for(const {index} of raw.matchAll(paths)){
      // Only byte-exact diagnostics and URLs from the reviewed release.
      // A similarly named UTF-16 string is not part of these exceptions.
      check(known,rejected)
      const path=raw.slice(index,index+512)
      if(label==='player notices'){
        if(raw.endsWith('https://sourceforge.net',index)&&path.startsWith('/projects/polyclipping/files/'))continue
        if(raw.endsWith('http://oss.sgi.com',index)&&path.startsWith('/projects/FreeB/'))continue
      }
      if(label==='Web.framework.js'&&path.startsWith('/home/web_user"'))continue
      if(label==='Web.data'&&path.startsWith('/Library/PackageCache/com.unity.'))continue
      if(label==='Web.wasm'){
        if(path.startsWith('/tmp/v2_join_div_%s_%x\0'))continue
        if(raw.endsWith('./Runtime/Shaders',index)&&path.startsWith('/Private/Variants/VariantParameters.cpp\0'))continue
        if(diagnostic.exec(path)?.[1]==='ash1794'){count++;continue}
      }
      throw new InputError(rejected)
    }
    check(!/[a-z]:[\\/]+(?:users|projects|source|repos|workspace|builds?)[\\/]/i.test(raw),rejected)
    check(!/sourceMappingURL|external_debug_info|\.symbols\.json|\.debug_(?:info|line|str)\b|Hummer Review/i.test(raw),rejected)
  }
  scan(bytes.toString('latin1'),true)
  // Unity binary strings can start on either byte boundary.
  scan(bytes.toString('utf16le'))
  scan(bytes.toString('utf16le',1))
  if(count)console.error('Warning: '+count+' Unity editor diagnostics in Web.wasm contain the public handle ash1794.')
}

function checkData(data,wasm){
  const error='Expected the Hummer release Web.data and matching Web.wasm'
  check(data.length>=20&&data.toString('latin1',0,16)==='UnityWebData1.0\0',error)
  const required=new Set(['data.unity3d','resources.resource','RuntimeInitializeOnLoads.json',
    'ScriptingAssemblies.json','boot.config','Il2CppData/Metadata/global-metadata.dat','Resources/unity default resources'])
  const end=data.readUInt32LE(16)
  let at=20,position=end,version
  while(at<end){
    check(at+12<=end&&end<=data.length,error)
    const offset=data.readUInt32LE(at),size=data.readUInt32LE(at+4),length=data.readUInt32LE(at+8)
    at+=12
    check(at+length<=end&&offset===position&&size>0&&offset+size<=data.length,error)
    const name=data.toString('utf8',at,at+length)
    check(required.delete(name),error)
    if(name==='boot.config'){
      const boot=data.toString('utf8',offset,offset+size).split(/\r?\n/).map(line=>line.trim())
      const flags=boot.filter(line=>/^(?:development|[\w-]*debug[\w-]*)\s*=/i.test(line))
      check(flags.includes('wait-for-native-debugger=0')&&flags.every(line=>/=\s*0$/.test(line)),
        'Expected a release build with debugging disabled')
    }
    if(name==='data.unity3d'){
      version=/^UnityFS\0.{4}5\.x\.x\0([\d.a-z]+)\0/s.exec(data.toString('latin1',offset,offset+Math.min(size,64)))?.[1]
      check(version&&wasm.includes('\0'+version+'\0'),error)
    }
    position+=size
    at+=length
  }
  check(!required.size&&position===data.length,error)
  for(const marker of ['Game by ash1794','Hummer on Campus','ThirdPartyNotices','PlayerNotices','CampusShare','CampusCopy'])
    check(data.includes(marker),error)
  return version
}

function readPlayer(dir){
  check(stat(dir)?.isDirectory(),'Supply the uncompressed Web/Build directory')
  const entries=readdirSync(dir)
  check(entries.length===player.length&&player.every(n=>entries.includes(n)),
    'Build must contain only the four uncompressed Web release files. Remove any debug or symbol outputs.')
  const payload=new Map(player.map(name=>[name,file(join(dir,name),name)]))
  const wasm=payload.get('Web.wasm')
  let module
  try{module=new WebAssembly.Module(wasm)}catch{}
  check(module,'Invalid Web.wasm')
  check(!WebAssembly.Module.customSections(module,'name').length,'Expected a stripped release Web.wasm')
  const version=checkData(payload.get('Web.data'),wasm)
  const loader=text(payload.get('Web.loader.js'),'Web.loader.js')
  const framework=text(payload.get('Web.framework.js'),'Web.framework.js')
  check(/^function createUnityInstance\(/.test(loader)&&Number(/wasmFileSize:(\d+)/.exec(loader)?.[1])===wasm.length,
    'The release loader and Web.wasm do not match')
  check(/^var unityFramework=/.test(framework)&&['CampusShare','CampusCopy','CampusEvent','Hummer on Campus'].every(s=>framework.includes(s)),
    'Expected the Hummer Web.framework.js with sharing and game events')
  try{new Script(loader);new Script(framework)}catch{throw new InputError('Invalid Unity JavaScript')}
  return {payload,version}
}

function addFonts(main,payload){
  const assets=join(main,'assets')
  check(stat(main)?.isDirectory()&&stat(assets)?.isDirectory(),'Supply a main-edition freeze with an assets directory')
  for(const name of ['hummer.webp','hummer.svg','licenses.txt'])file(join(main,name),name)
  const files=readdirSync(assets)
  for(const face of faces){
    const found=files.filter(name=>name.startsWith(face+'-')&&/^[\w-]+\.woff2$/.test(name))
    check(found.length===1,'Expected one frozen '+face+' font')
    const bytes=file(join(assets,found[0]),face)
    check(bytes.length>=48&&bytes.toString('latin1',0,4)==='wOF2'&&bytes.readUInt32BE(8)===bytes.length,
      'Invalid WOFF2 file for '+face)
    payload.set('fonts/'+face+'.woff2',bytes)
  }
}

function write(path,data){
  writeFileSync(path,data,{flag:'wx',mode:0o644})
  if(path.endsWith('.woff2')||path.endsWith('.jpg'))return
  const br=brotliCompressSync(data,{params:{[constants.BROTLI_PARAM_QUALITY]:8}})
  writeFileSync(path+'.br',br,{flag:'wx',mode:0o644})
  writeFileSync(path+'.gz',gzipSync(data,{level:9}),{flag:'wx',mode:0o644})
}

function pack(){
  const str={type:'string'}
  const {values:{build,main,terms,out}}=parseArgs({options:{build:str,main:str,terms:str,out:str}})
  check(build&&main&&terms&&out,usage)
  const dest=resolve(out)
  check(!stat(dest)&&!dest.startsWith(resolve(build)+sep),'Supply a new output directory outside the Unity build')
  const legal=file(terms,'End-user terms')
  const legalText=text(legal,'End-user terms')
  checkPaths('end-user terms',legal)
  const image='hummer-on-campus.jpg'
  const site='https://hummer.ash1794.me'
  const gameVersion=readFileSync(new URL('../GAME_VERSION',import.meta.url),'utf8').trim()
  check(/^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){2}$/.test(gameVersion),'Invalid Unity/GAME_VERSION')
  const template=text(file(new URL('./index.html',import.meta.url),'Loading page'),'Loading page')
    .replaceAll('@@GAME_VERSION@@',gameVersion)
    .replaceAll('@@SOCIAL_IMAGE@@',site+'@@BUILD@@/'+image)
  const {payload,version}=readPlayer(build)
  // Never put a new release label on a stale player. Read the editor's
  // own version from the sibling page without executing or shipping it.
  const exported=text(file(join(dirname(resolve(build)),'index.html'),'Unity export index'),'Unity export index')
  const labels=[...exported.matchAll(/^\s*productVersion:\s*"([^"]+)"/gm)]
  check(labels.length===1 && labels[0][1]===gameVersion,'Exported game version differs from Unity/GAME_VERSION. Rebuild the Unity player.')
  const stated=[...legalText.matchAll(/\bUnity\s+([\w.]+)\s+WebGL IL2CPP\b/g)]
  check(stated.length===1&&stated[0][1]===version&&version===reviewedUnityVersion,
    'Expected the same Unity version in the player, terms and reviewed WebGL IL2CPP report')
  check(/Unity rendering package notices follow\.\s*\S/.test(legalText),'End-user terms must include the rendering notices')
  addFonts(main,payload)
  payload.set(image,file(new URL(image,import.meta.url),'Social preview'))
  for(const [name,bytes] of payload)checkPaths(name,bytes)
  checkPaths('loading page',Buffer.from(template))
  const notices=Buffer.from(gameNotices('web',legalText))
  checkPaths('player notices',notices)
  // Include names and length-independent hashes. Source paths, Vite suffixes
  // and filesystem metadata never enter the release ID.
  const inputs=[...payload,['index.html',template],['terms.txt',legal],['licenses.txt',notices]]
  const sha256=digest(JSON.stringify(inputs.map(([name,bytes])=>[name,digest(bytes)])))
  const id=sha256.slice(0,24)
  const html=template.replaceAll('@@BUILD@@','/unity/build/'+id)
  check(!html.includes('@@')&&!html.includes('/assets/')&&faces.every(face=>html.includes('/unity/build/'+id+'/fonts/'+face+'.woff2')),
    'Unresolved loading page paths')
  mkdirSync(dirname(dest),{recursive:true})
  const stage=mkdtempSync(join(dirname(dest),'.unity-'))
  try{
    const folder=join(stage,'build',id)
    mkdirSync(join(folder,'fonts'),{recursive:true})
    for(const [name,bytes] of payload)write(join(folder,name),bytes)
    write(join(stage,'index.html'),html)
    write(join(stage,'terms.txt'),legal)
    write(join(stage,'licenses.txt'),notices)
    // mkdtemp starts private. A separate static server must be able to traverse the finished tree.
    chmodSync(stage,0o755)
    check(!stat(dest),'The output directory was created during packaging')
    renameSync(stage,dest)
  }catch(error){
    rmSync(stage,{recursive:true,force:true})
    throw error
  }
  console.log(JSON.stringify({id,sha256,gameVersion,build:'/unity/build/'+id}))
}

try{pack()}catch(error){
  const message=error instanceof InputError?error.message:error.code?.startsWith('ERR_PARSE_ARGS')?usage:'Packaging failed ('+(error.code||'unexpected input')+')'
  console.error(message)
  process.exitCode=1
}
