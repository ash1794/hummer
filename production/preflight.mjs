// Quick local check before building or staging a release. This inspects one
// snapshot, not Git history, dependency behavior or the finished website.
import {isUtf8} from 'node:buffer'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {privatePath} from '../ops/source-patterns.mjs'

const scopeFile='ops/source-scope.json'
const unityWeb=['Unity/Web/index.html','Unity/Web/terms.txt','Unity/Web/hummer-on-campus.jpg']
const unitySite='https://hummer.ash1794.me'
const playerUrls=new Set([unitySite,unitySite+'/',
  'https://stats.ash1794.me/js/pa-zoyIK4p9QvNM3gcnIo_9D.js'])
const shared=['src/sharing.css','src/sharing.js','src/visitors.js','src/walk.js']
// Authoring input only. It must never be copied to public/ or imported by src/.
const markings='c1c23819891c59e845311f2a9f3a88ffb87d8d10573b16482580d4e0730ec434'
// Public, finished link card only. The painting inputs stay outside the public tree.
const socialPreview='335543931a3da6d4d901a3173dbefc86ba6c4f7812f8ac19c91fccfd3d7e08c7'
const digest=data=>createHash('sha256').update(data).digest('hex')
const limit=32*1024*1024
// Only the exact finished character resources may enter the release.
// The authored RGB16 normal map is larger than the standard text and binary limit.
const fitted=new Map(Object.entries({
  "Unity/Assets/Hummer/Fitted/Resources/FittedAlbedo.png": "6d52e4c962c4b078edc278e6f8e875078ae3291f6bdc9e2a59c6b7878daa9924",
  "Unity/Assets/Hummer/Fitted/Resources/FittedElastic.bytes": "9d77467cf63fc81281021ffd801b039b1fc1b7205ac74e8c1c6096938abb4df1",
  "Unity/Assets/Hummer/Fitted/Resources/FittedFans.bytes": "5d61f7607846048f2e6afa76fd5af6791f5bfdbf48d4a46787242678f54fa46d",
  "Unity/Assets/Hummer/Fitted/Resources/FittedLocks.bytes": "fa36edaf1c005124bc195559cc632e6193892a47c031385a61a8ed0ca8b39544",
  "Unity/Assets/Hummer/Fitted/Resources/FittedNormal.png": "9b772f5f469cbfef92d84e316bad92e6d3082474d02d15c8cacda46482adb67f",
  "Unity/Assets/Hummer/Fitted/Resources/FittedSurface.bytes": "a68279e2e98b7e255e44a2636aec321a6d6f732864179428ec25a123e1300d2f",
  "Unity/Assets/Hummer/Fitted/Resources/FittedTargets.bytes": "33b8e3e11cb22faf9440fe2c743cec16a5cebd56cfc2625aa51c3180c005a38e"
}))
const normalMap='Unity/Assets/Hummer/Fitted/Resources/FittedNormal.png'
const maxAtlas=40186102
const byteLimit=path=>path===normalMap?maxAtlas:limit

// Unity skips folders ending with a tilde during imports. Only replay tests need it.
const replayTest=/^Unity\/Assets\/Hummer\/(?:Movement\/Tests~\/(?:CampusMotorReplay\.cs|verify\.sh|Rounds\.cs|rounds\.sh)|Adventure\/Tests~\/(?:LeafHarness\.cs|verify-leaf\.sh))$/
const fittedTest=/^model\/unity\/(?:articulation|balance|solver|targets|whiskers)\/Tests~\/[\w-]+\.(?:cs|cpp|py)$/
const pathRules=[
  replayTest,fittedTest,
  // Authoring code is text. Keep generated models, source media and trial outputs out.
  /^\.agents\/skills\/character-sculpt\/(?:SKILL\.md|agents\/openai\.yaml|references\/(?:acceptance|delivery|hummer)\.md|scripts\/[\w-]+\.py)$/,
  /^model\/(?:bake|form|portrait|posing|retopo|validation)\/[\w.-]+\.(?:md|py|cpp|hpp|cs)$/,
  /^model\/(?:form\/baseline|portrait\/regressions|retopo\/tests)\/[\w-]+\.(?:py|cs)$/,
  /^model\/unity\/(?:(?:articulation|balance|coat|nap|solver|targets|whiskers)\/)?[\w.-]+\.(?:md|py|cs|cpp|hlsl)$/,
  /^model\/unity\/(?:(?:coat|whiskers)\/)?Resources\/Fitted(?:Skin|Coat|Whiskers)\.shader$/,
  /^Unity\/Notices\/(?:web|win|mac)\.txt$/,
  /^tests\/PlayStatsChecks\.cs$/,
  /^Unity\/Web\/(?:index\.html|package(?:\.test)?\.mjs|README\.md|terms\.txt)$/,
  /^Unity\/(?:GAME_VERSION|Packages\/manifest\.json|ProjectSettings\/ProjectVersion\.txt|(?:cli|sync)\.mjs|tools\.sh|Export\/[\w.-]+\.(?:mjs|py))$/,
  /^Unity\/Assets\/Hummer\/(?!Generated\/)[\w./-]+\.(?:cs|hlsl|shader|jslib|md|sh)$/,
  /^(?:index\.html|vite\.config\.js|package(?:-lock)?\.json|\.gitignore|\.vercelignore|\.env\.example)$/,
  /^[\w.-]+\.md$/,
  /^(?:design|docs)\/[\w./-]+\.(?:md|txt|json)$/,
  /^(?:production|ops|tests)\/[\w./-]+\.(?:m?js|cjs|json|md|sh|py|txt|html|css|ya?ml)$/,
  /^model\/[\w.-]+\.(?:mjs|py|json|sh|md)$/,
  /^server\/(?:README\.md|licenses\.txt|rooms\.mjs)$/,
  /^tools\/skills\/simready-props\/(?:SKILL\.md|scripts\/[\w.-]+\.(?:mjs|py)|agents\/openai\.yaml)$/
]
const personalMedia=/(?:\b(?:IMG|VID|DSC|PXL|AUD)[_-]?\d{4,}|\bWA\d{4}|WhatsApp (?:Video|Audio|Image)|\bDCIM[\\/]|Camera Roll[\\/])/i
const localSource=/(?:^|[\s'"(=`<>])(?:\/(?:Users|home|Volumes|private\/(?:var|tmp)|storage\/emulated|tmp|mnt\/[a-z]\/Users)\/[^\s"'\/]+\/|[a-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+[\w.-]+[\\/]|file:\/\/)|\.codex-attachments[\\/]|\.photoslibrary[\\/]/im
const credential=/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----|\b(?:gh[pousr]_[\w-]{16,}|github_pat_[\w-]{20,}|(?:hf_|npm_|glpat-|sk-(?:proj-)?|sk_live_)[\w-]{16,}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[\w-]{30,}|xox[baprs]-[\w-]{12,}|eyJ[\w-]{10,}\.[\w-]{8,}\.[\w-]{8,})|\b(?:bearer|basic)\s+[\w.~+/=-]{10,}|(?:https?|wss?|ssh):\/\/[^/\s@]{1,160}@/i
const assignment=/(?:^|[\s({;&,?])["']?(?:[\w.-]+[_-])?(?:api[_.-]?key|access[_.-]?(?:token|key)|auth[_.-]?token|secret(?:[_.-]?key)?|passwd|password|refresh[_.-]?token|client[_.-]?secret|sessionid|cookie|token|signature)["']?\s*[:=]\s*(?:(["'`])([\w!@#$%^&*+~./=:-]{6,})\1|([\w%+~./=-]{8,})(?=[&;\s,]|$))/gim
const binaryStart=/^(?:\x89PNG|\xff\xd8\xff|GIF8[79]a|RIFF|ID3|OggS|fLaC|glTF|BLENDER|%PDF-|PXR-USDC|....ftyp|PK\x03\x04|\x1f\x8b|Rar!|7z\xbc)/s
const embedded=/data:(?:image|audio|video|application)\/[^;\s]{1,64};base64,[a-z0-9+/]{20,}|^version https:\/\/git-lfs\.github\.com\/spec\//im
const messages={
  path:'Move personal, credential or generated files out of the selected inputs.',
  link:'Replace links, submodules and special files with ordinary reviewed files.',
  conflict:'Resolve the index conflict before checking.',
  missing:'Restore the required input or review the deletion.',
  scope:'Check the reviewed module paths and asset digests in ops/source-scope.json.',
  unexpected:'Remove this extra file or review its role and update the allowed paths.',
  binary:'Remove this unreviewed media, archive, binary or non-UTF-8 file.',
  changed:'Restore the reviewed file or review its provenance and digest before updating the pin.',
  size:'Review this file separately. The fast check accepts files up to 32 MiB.',
  location:'Remove the local path or recording name. Use project-relative references.',
  secret:'Remove the possible credential. Check whether a real credential needs revocation.',
  reference:'Replace the remote, private or embedded reference with an approved local asset.'
}

function gitReader(cwd){
  const env={...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:'',
    GIT_TERMINAL_PROMPT:'0',GIT_NO_REPLACE_OBJECTS:'1'}
  // Preserve a caller's temporary index in this repository only.
  for(const key of Object.keys(env)){
    if(/^GIT_(DIR|COMMON_DIR|WORK_TREE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG_(?:COUNT|KEY_\d+|VALUE_\d+))$/.test(key))delete env[key]
  }
  if(resolve(cwd)!==process.cwd())delete env.GIT_INDEX_FILE
  return (args,input)=>{
    const result=spawnSync('git',['--no-pager','-c','core.fsmonitor=false',...args],
      {cwd,env,input,maxBuffer:maxAtlas+1024*1024,windowsHide:true})
    if(result.error||result.status!==0)throw Error('Git read failed')
    return result.stdout
  }
}

function inventory(git,staged){
  if(git(['rev-parse','--show-prefix']).toString().trim())throw Error('Expected project root')
  const files=new Map()
  const list=args=>git(['ls-files','-z',...args]).toString().split('\0').filter(Boolean)
  for(const row of list(['--stage'])){
    const sep=row.indexOf('\t')
    const [mode,id,stage]=row.slice(0,sep).split(' '),path=row.slice(sep+1)
    files.set(path,{path,id,mode,stage})
  }
  if(!staged){
    // Git ignores do not prevent Vite from copying public files or reading
    // local environment files. Avoid searching private working directories.
    const extra=list(['--others','--','src','public','package.json','package-lock.json',
      ...['*.html','*.js','*.mjs','*.cjs','*.ts','*.css','vite.config.*','.env*'].map(p=>':(top,glob)'+p)])
    extra.push(...list(['--others','--exclude-standard','--','model','server','Unity']))
    for(const path of extra)if(!files.has(path))files.set(path,{path})
  }
  return [...files.values()]
}

// A single ls-files snapshot fixes every staged object ID. Read those blobs
// in batches with git show, splitting by byte length, never by line breaks.
function indexBytes(git,entries,add){
  if(!entries.length)return
  const sizes=git(['cat-file','--batch-check=%(objecttype) %(objectsize)'],
    entries.map(file=>file.id+'\n').join('')).toString().trim().split('\n')
  let batch=[],total=0
  function flush(){
    if(!batch.length)return
    const data=git(['show','--no-color','--no-ext-diff','--no-textconv',...batch.map(f=>f.id),'--'])
    if(data.length!==total)throw Error('Incomplete index')
    let pos=0
    for(const file of batch){
      file.bytes=data.subarray(pos,pos+file.size)
      pos+=file.size
    }
    batch=[]
    total=0
  }
  for(const [i,file] of entries.entries()){
    const [type,length]=sizes[i].split(' ')
    if(type!=='blob'||!/^\d+$/.test(length))throw Error('Expected blob')
    file.size=Number(length)
    if(file.size>byteLimit(file.path)){add(file,'size');continue}
    if(total+file.size>limit||batch.length>=256)flush()
    batch.push(file)
    total+=file.size
  }
  flush()
}

function workingBytes(cwd,entries,add){
  const dirs=new Set()
  for(const file of entries){
    try{
      let dir=cwd
      for(const part of file.path.split('/').slice(0,-1)){
        dir=join(dir,part)
        if(!dirs.has(dir)){
          if(!lstatSync(dir).isDirectory()){add(file,'link');break}
          dirs.add(dir)
        }
      }
      if(file.issue)continue
      const name=join(cwd,file.path),info=lstatSync(name)
      if(!info.isFile())add(file,'link')
      else if(info.size>byteLimit(file.path))add(file,'size')
      else file.bytes=readFileSync(name)
    }catch{add(file,'missing')}
  }
}

function getScope(file){
  try{
    const {modules,assets}=JSON.parse(file.bytes)
    if(!Array.isArray(modules)||!modules.length||new Set(modules).size!==modules.length||
      modules.some(path=>typeof path!=='string'||!/^src\/(?:[\w-]+\/)*[\w.-]+\.(?:js|css)$/.test(path)))return
    if(!assets||!Object.keys(assets).length||Object.entries(assets).some(([path,hash])=>
      !/^(?:public\/[\w.-]+\.(?:mp3|png|jpe?g|webp|svg|txt|woff2)|model\/(?:coat-atlas\.webp|hummer-coat\.glb))$/.test(path)||
      typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)))return
    return {modules:new Set(modules),assets:new Map(Object.entries(assets))}
  }catch{return}
}

function approvedUnityReference(path,url){
  if(path==='Unity/Web/index.html')return playerUrls.has(url)
  if(path==='Unity/Assets/Hummer/Runtime/Memories.cs')return url===unitySite+'/'
  if(path==='Unity/Assets/Hummer/Editor/HummerBuild.cs')return url===unitySite+'/?start#late=8-133'
  return false
}

function reviewText(file,add){
  const text=file.bytes.toString('utf8')
  if(credential.test(text))add(file,'secret')
  for(const match of text.matchAll(assignment)){
    const value=match[2]||match[3]
    if(/^(?:process\.env\.|import\.meta\.env\.|os\.getenv|\$|<|example|placeholder|replace[_-]?me|your[_-]|[x*]+$)/i.test(value))continue
    add(file,'secret')
    break
  }
  if(localSource.test(text)||personalMedia.test(text))add(file,'location')
  if(embedded.test(text))add(file,'binary')
  if(file.path==='Unity/Web/index.html'||/^Unity\/Assets\/Hummer\/.*\.(?:cs|jslib|hlsl|shader)$/.test(file.path)){
    // Exempt the link classifier, editor menu label and build output prefix.
    // Keep these literal exceptions specific to the files that own them.
    let source=text
    if(file.path==='Unity/Assets/Hummer/Plugins/WebGL/Share.jslib')
      source=source.replaceAll("url.indexOf('https://')===0",'')
    if(file.path==='Unity/Assets/Hummer/Adventure/Editor/AdventureParity.cs')
      source=source.replaceAll('[MenuItem("Hummer/Checks/Adventure parity")]','')
    if(file.path==='Unity/Assets/Hummer/Editor/HummerBuild.cs')
      source=source.replaceAll('Path.GetFullPath("../checks/engine/"+','')
    const urls=source.match(/(?:https?|wss?):\/\/[^\s"'`<>)]*/gi)||[]
    if(urls.some(url=>!approvedUnityReference(file.path,url))||
      /(?:javascript:|vbscript:|["'`]\/\/|(?:src|href)\s*=\s*\/\/|(?:checks|design\/reference|ops\/private|audio-source|art-source)\/|model\/markings\.png)/i.test(source))
      add(file,'reference')
  }
  if(file.path==='index.html'||file.path.startsWith('src/')){
    const urls=text.match(/(?:https?|wss?):\/\/[^\s"'`<>)]*/gi)||[]
    if(urls.some(url=>!/^https:\/\/(?:ash1794\.me\/|hummer\.ash1794\.me\/(?:postcard\.jpg)?)$/.test(url))||
      /(?:javascript:|vbscript:|(?:src|href)=["']\/\/|(?:checks|design\/reference|ops\/private|audio-source|art-source)\/|model\/markings\.png)/i.test(text))
      add(file,'reference')
  }
}

function inspect(file,scope,add){
  const {path,bytes}=file
  if(!bytes)return
  const pin=fitted.get(path)??(path==='model/markings.png'?markings:
    path==='Unity/Web/hummer-on-campus.jpg'?socialPreview:scope.assets.get(path))
  if(pin){
    if(digest(bytes)!==pin)add(file,'changed')
    if(!/\.(?:txt|svg)$/i.test(path))return
  }else if(!scope.modules.has(path)&&!shared.includes(path)&&!pathRules.some(test=>test.test(path))){
    add(file,'unexpected')
    return
  }
  if(bytes.includes(0)||!isUtf8(bytes)||binaryStart.test(bytes.subarray(0,32).toString('latin1')))
    add(file,'binary')
  else reviewText(file,add)
}

// Never print matching text, symlink targets, raw Git diagnostics, or names
// of private or unrecognized files. The ordinal identifies an inventory row.
function display(path,ordinal,redact){
  if(!redact&&/^[\w./-]+$/.test(path)&&!credential.test(path)&&!personalMedia.test(path))return path
  const folder=/^(src|public|ops|model|production|tests|tools|design|server)\//.exec(path)
  return (folder?folder[0]:'')+'<file #'+ordinal+'>'
}

export function preflight({cwd=process.cwd(),staged=false}={}){
  const git=gitReader(cwd),files=inventory(git,staged)
  const byPath=new Map(files.map((f,i)=>[f.path,Object.assign(f,{ordinal:i+1})]))
  const findings=[]
  function add(file,code){
    if(file.issue)return
    file.issue=code
    const mask=code==='path'||code==='unexpected'||code==='link'||privatePath.test(file.path)
    findings.push({path:display(file.path,file.ordinal,mask),code,message:messages[code]})
  }
  for(const file of files){
    const {path,stage,mode}=file
    if(stage&&stage!=='0')add(file,'conflict')
    else if(mode&&mode!=='100644'&&mode!=='100755')add(file,'link')
    else if((!/^[\w./-]+$/.test(path)&&!replayTest.test(path)&&!fittedTest.test(path))||path.split('/').some(p=>!p||p==='.'||p==='..')||
      path!=='.env.example'&&privatePath.test(path)||personalMedia.test(path)||credential.test(path))add(file,'path')
    else if(!file.id&&path.startsWith('Unity/'))add(file,'unexpected')
  }
  const candidates=files.filter(f=>!f.issue)
  if(staged)indexBytes(git,candidates,add)
  else workingBytes(cwd,candidates,add)
  const policy=byPath.get(scopeFile)??{path:scopeFile}
  const scope=getScope(policy)
  if(!scope)add(policy,'scope')
  else{
    for(const path of [...scope.modules,...scope.assets.keys(),...unityWeb])if(!byPath.has(path))add({path},'missing')
    for(const file of candidates)inspect(file,scope,add)
  }
  return {ok:!findings.length,mode:staged?'staged':'working',files:files.length,findings}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const json=process.argv.includes('--json')
  try{
    const {values}=parseArgs({options:{staged:{type:'boolean'},json:{type:'boolean'}}})
    const result=preflight(values)
    if(json)console.log(JSON.stringify(result))
    else{
      console.log('Preflight',result.mode,result.ok?'passed':'failed',`(${result.files} files)`)
      for(const row of result.findings)console.error(row.path,row.code,'—',row.message)
    }
    if(!result.ok)process.exitCode=1
  }catch{
    const error='Run node production/preflight.mjs [--staged] [--json] from a readable project Git root.'
    if(json)console.log(JSON.stringify({ok:false,error}))
    else console.error(error)
    process.exitCode=2
  }
}
