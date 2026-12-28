// Read Git's objects, never the worktree, filters or hooks. The review policy
// next to this trusted tool is independent of the repository being inspected.
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {privatePath} from './source-patterns.mjs'

let policy
const digest=data=>createHash('sha256').update(data).digest('hex')
const names=new Set()
const categories=new Set(['src','public','server','model','tests','ops','production','studio','tools','design'])
const known=new Set(['README.md','index.html','package.json',
  'package-lock.json','vite.config.js','HANDOVER.md','ARCHAEOLOGY.md','server/licenses.txt','model/markings.png',
  'tests/release.mjs','ops/source-audit.mjs','ops/source-export.mjs','ops/source-scope.json'])
const logical=path=>path.replace(/^production\//,'')
// Avoid turning the file list itself into a directory of personal names,
// signed links or secrets. Unknown names are grouped by location and type.
function display(path){
  if(!path)return ''
  if(known.has(logical(path)))return path
  const [folder]=path.split('/')
  const ext=path.match(/\.(?:[cm]?[jt]sx?|css|md|py|txt|html|png|webp|jpe?g|gif|heic|svg|glb|gltf|blend|mp[34]|mov|wav|m4a|ogg|zip|env|json|pem|key|sh)$/i)?.[0]??''
  return (categories.has(folder)?folder+'/':'')+'<redacted>'+ext.toLowerCase()
}
function bucket(){
  const records=new Map()
  function add(path,type,count=1){
    if(!count)return
    const file=display(path),key=file+'\0'+type
    const row=records.get(key)??{...(file?{path:file}:{}),type,count:0}
    row.count+=count
    records.set(key,row)
  }
  return {add,get findings(){return [...records.keys()].sort().map(k=>records.get(k))}}
}
function requireSafe(ok,type='invalid-source'){
  if(!ok)throw Object.assign(new Error(),{auditType:type})
}
const env={...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',
  GIT_NO_REPLACE_OBJECTS:'1',GIT_ALLOW_PROTOCOL:'',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'}
for(const key of Object.keys(env))if(/^GIT_(DIR|WORK_TREE|COMMON_DIR|OBJECT_DIRECTORY|INDEX_FILE|CONFIG_(?:COUNT|KEY_\d+|VALUE_\d+)|REPLACE_REF_BASE)$/.test(key))delete env[key]
function inspect(repo){
  function git(args,input){
    const result=spawnSync('git',['-C',repo,'--no-pager','--no-replace-objects',...args],
      {env,input,maxBuffer:128*1024*1024,windowsHide:true})
    requireSafe(!result.error&&result.status===0,'git-read-failed')
    return result.stdout
  }
  const lines=(args,input)=>git(args,input).toString().split('\n').filter(Boolean)
  requireSafe(lines(['rev-parse','--is-shallow-repository'])[0]==='false','incomplete-history')
  const [head]=lines(['rev-parse','--verify','HEAD^{commit}'])
  const refs=lines(['for-each-ref','--format=%(objectname) %(refname)'])
  const roots=new Set([head,...refs.map(r=>r.split(' ')[0])])
  const ids=lines(['rev-list','--all','--objects','--no-object-names','--stdin'],[...roots].join('\n')+'\n')
  const objects=lines(['cat-file','--batch-check'],ids.join('\n')+'\n').map(line=>{
    const [id,type,size]=line.split(' ')
    requireSafe(/^(?:tag|commit|tree|blob)$/.test(type)&&Number.isSafeInteger(+size),'incomplete-history')
    return {id,type,size:+size}
  })
  // Bound each binary request. Larger unreviewed objects still get an
  // explicit finding and cannot be included in an export.
  function batches(entries,visit){
    let providers=[],bytes=0
    function read(){
      if(!providers.length)return
      const raw=git(['cat-file','--batch'],providers.map(x=>x.id).join('\n')+'\n')
      let pos=0
      for(const item of providers){
        const end=raw.indexOf(10,pos)
        requireSafe(end>=0&&raw.toString('ascii',pos,end)===item.id+' '+item.type+' '+item.size,'git-read-failed')
        pos=end+1
        visit(item,raw.subarray(pos,pos+item.size))
        pos+=item.size
        requireSafe(raw[pos++]===10,'git-read-failed')
      }
      providers=[]
      bytes=0
    }
    for(const item of entries){
      if(bytes+item.size>16*1024*1024)read()
      providers.push(item)
      bytes+=item.size
    }
    read()
  }
  const current=bucket(),past=bucket(),identities=new Set(),messages=[],trees=new Set(),paths=new Map()
  let commits=0,tags=0,headTree
  const kind=new Map(objects.map(o=>[o.id,o.type]))
  for(const id of roots)if(kind.get(id)==='tree')trees.add(id)
  batches(objects.filter(x=>x.type==='commit'||x.type==='tag'),({id,type},body)=>{
    const raw=body.toString(),header=raw.split('\n\n',1)[0]
    if(type==='commit'){
      const tree=header.match(/^tree ([a-f0-9]+)$/m)?.[1]
      requireSafe(tree,'incomplete-history')
      if(id===head)headTree=tree
      trees.add(tree)
      commits++
    }else{
      tags++
      const target=header.match(/^object ([a-f0-9]+)$/m)?.[1]
      if(kind.get(target)==='tree')trees.add(target)
    }
    for(const [,role,name,email] of header.matchAll(/^(author|committer|tagger) (.*?) <(.*?)> /gm)){
      const where=id===head?current:past
      if(name)where.add('',role+'-name')
      if(email)where.add('',role+'-email')
      identities.add(name+'\n'+email)
      for(const part of [name,email.split('@')[0],...name.split(/[ ._-]/)]){
        if(part.length>=4&&part.length<=96)names.add(part.toLowerCase())
      }
    }
    messages.push([id===head?current:past,raw.slice(raw.indexOf('\n\n')+2)])
  })
  requireSafe(headTree,'incomplete-history')
  const files=new Map()
  for(const tree of [headTree,...trees]){
    if(tree===headTree&&files.size)continue
    for(const record of git(['ls-tree','-r','-z','--full-tree',tree]).toString().split('\0')){
      if(!record)continue
      const tab=record.indexOf('\t'),path=record.slice(tab+1)
      const [mode,type,id]=record.slice(0,tab).split(' ')
      requireSafe(tab>0&&!path.includes('\uFFFD'),'undecodable-path')
      const key=mode+' '+path
      let seen=paths.get(id)
      if(!seen){seen=new Map();paths.set(id,seen)}
      if(seen.has(key))continue
      const entry={path,mode,id,head:tree===headTree}
      seen.set(key,entry)
      if(entry.head)files.set(path,entry)
      const where=entry.head?current:past
      if(type==='commit')where.add(path,'submodule')
      if(mode==='120000')where.add(path,'symbolic-link')
      if(privatePath.test(logical(path)))where.add(path,'private-path')
      if(/(?:^|\/)\.git(?:\/|$)|[\\\x00-\x1f]|(^|\/)\.\.(?:\/|$)/i.test(path))where.add(path,'unsafe-path')
      reviewText(path,t=>where.add(path,'path-'+t))
    }
  }
  for(const [,ref] of refs.map(line=>line.split(' ')))reviewText(ref,t=>past.add('','ref-'+t))
  for(const [where,message] of messages)reviewText(message,t=>where.add('','message-'+t))
  const blobs=objects.filter(x=>x.type==='blob')
  const selected=new Set([...policy.modules,...Object.keys(policy.assets),'package.json','package-lock.json','index.html'])
  for(const item of blobs){
    if(!paths.has(item.id))paths.set(item.id,new Map([['',{path:'',head:false}]]))
    if(item.size<=32*1024*1024)continue
    for(const {head,path} of paths.get(item.id).values()){
      const where=head?current:past
      where.add(path,'oversized-uninspected')
      if(media.test(path))where.add(path,'unapproved-media')
    }
  }
  batches(blobs.filter(x=>x.size<=32*1024*1024),({id},body)=>{
    for(const entry of paths.get(id).values()){
      const {path,head}=entry,where=head?current:past
      review(path,body,t=>where.add(path,t))
      if(head&&selected.has(logical(path)))entry.body=body
    }
  })
  return {files,head:{files:files.size,findings:current.findings},history:{refs:refs.length,
    commits,tags,identities:identities.size,blobs:blobs.length,findings:past.findings}}
}

const media=/\.(?:mp[34]|mov|mkv|webm|avi|m4[av]|wav|flac|aac|ogg|opus|gif|webp|avif|jpe?g|png|heic|tiff?|cr[23]|dng|svg|glb|gltf|blend|psd|pdf)$/i
const patterns=[
  ['email',/[a-z0-9._%+-]{1,96}@[a-z0-9.-]{1,120}\.[a-z]{2,24}\b/i],
  // UPI payment addresses have a provider handle without a dotted domain.
  // Include the two support fields even when the address uses another encoding.
  ['payment-handle',/(?:\b(?:data-upi|hummer-india)\b|\bupi:\/\/pay\b|(?:^|[\s"'\x60=(>\[:,/*{}+#])\w[\w.-]{0,95}@[a-z][a-z0-9-]{2,63}(?=$|[\s"'\x60)&<\],:;!?/*{}]|\.(?!\w)))/i],
  ['personal-path',/(?:\/(?:Users|home|Volumes|private\/(?:var|tmp)|storage\/emulated|tmp|mnt\/[a-z]\/Users)\/|[a-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+|~[\\/]\w|\.codex(?:-attachments)?[\\/]|file:\/\/\/)/i],
  ['private-key',/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----/],
  ['credential',/\b(?:gh[pousr]_[\w-]{16,}|github_pat_[\w-]{20,}|glpat-[\w-]{12,}|sk-(?:proj-)?[\w-]{16,}|sk_live_[\w-]{12,}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[\w-]{30,}|xox[baprs]-[\w-]{12,}|(?:hf_|npm_)[\w-]{16,}|eyJ[\w-]{10,}\.[\w-]{8,}\.[\w-]{8,})/i],
  ['auth-value',/(?:\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]{10,}|(?:https?|wss?|ssh):\/\/[^/\s:@]{1,90}:[^/\s@]{2,}@|(?:api[_.-]?key|access[_.-]?token|secret(?:[_.-]?key)?|password|refresh[_.-]?token|client[_.-]?secret|auth[_.-]?token|sessionid|cookie|token|signature)["']?\s*[:=]\s*["']?[a-z0-9%_.+~-]{8,})/i],
  ['embedded-data',/data:(?:image|video|audio|application)\/[^;\s]{1,64};base64,[\da-z+/]{20,}/i],
  ['lfs-pointer',/^version https:\/\/git-lfs\.github\.com\/spec\//m],
  ['identity-credit',/(?:\bGame by\s+(?:<b>)?[a-z][\w-]+|class="maker" href=|"(?:author|creator|email|uploader|owner)"\s*:\s*"[^"]+)/i]
]
function reviewText(input,add){
  let s=input
  if(/%[a-f0-9]{2}/i.test(s))s+='\n'+s.replace(/%([a-f0-9]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)))
  for(const [type,pattern] of patterns)if(pattern.test(s))add(type)
  const lower=s.toLowerCase(),words=new Set(lower.match(/[\p{L}\p{N}_]{4,96}/gu)??[])
  for(const word of names){
    if(words.has(word)||/[^\p{L}\p{N}_]/u.test(word)&&lower.includes(word)){add('git-identity');break}
  }
}
function review(path,body,add){
  const start=body.subarray(0,64).toString('latin1')
  const approved=Object.hasOwn(policy.assets,logical(path))?policy.assets[logical(path)]:null
  const binary=body.includes(0)
  const isMedia=media.test(path)||/^(?:\x89PNG|\xff\xd8\xff|GIF8[79]a|RIFF|ID3|fLaC|OggS|glTF|BLENDER|%PDF-|....ftyp)/s.test(start)
  if(approved&&approved!==digest(body))add('asset-digest-changed')
  if(isMedia&&!approved)add('unapproved-media')
  if(/\.(?:zip|tar|tgz|gz|7z|xz|rar|bz2)$/i.test(path)||/^(?:PK\x03\x04|\x1f\x8b|7z\xbc|Rar!)/.test(start))add('archive-uninspected')
  if(binary&&!isMedia)add('opaque-binary')
  if(isMedia||binary){
    const raw=body.toString('latin1')
    if(/(?:Exif\x00\x00|eXIf|EXIF|GPSLatitude|GPSLongitude|com\.apple\.quicktime\.location)/.test(raw))add('exif-or-location')
    if(/(?:<x:xmpmeta|XMP |http:\/\/ns\.adobe\.com\/xap|c2pa\.|c2pa\x00|jumb)/i.test(raw))add('provenance-metadata')
    if(start.startsWith('\x89PNG')&&/(?:iTXt|tEXt|zTXt)/.test(raw))add('image-text')
    if(start.startsWith('ID3')){
      let size=10
      for(let i=6;i<10;i++)size+=(body[i]&127)*128**(9-i)
      if(size>body.length||!/^(?:TSSE.{6}[\x00\x03]Lavf[\d.]+)?\x00*$/s.test(raw.slice(10,size)))add('audio-metadata')
    }
    if(raw.slice(-128,-125)==='TAG'||/©(?:ART|nam|xyz)|aART/.test(raw)&&/ftyp/.test(start))add('media-metadata')
    if(start.startsWith('glTF')&&body.length>20){
      const header=body.subarray(20,20+body.readUInt32LE(12)).toString()
      reviewText(header,add)
      if(/"uri"\s*:\s*"(?!data:)/.test(header))add('external-model-reference')
    }
    if(binary){
      // Use the same rules for all printable metadata, including unaligned
      // UTF-16LE fields. A second credential prefix list can silently drift.
      for(const [value] of raw.matchAll(/[ -~]{12,}/g))reviewText(value,add)
      for(const [,value] of raw.matchAll(/(?:^|\0)([ -~]{4,11})(?=\0|$)/g))reviewText(value,add)
      for(const {index,0:value} of raw.matchAll(/(?:[ -~]\0){5,}/g))
        reviewText(body.toString('utf16le',index,index+value.length),add)
      return
    }
  }
  const text=body.toString()
  if(text.includes('\uFFFD'))add('unknown-encoding')
  reviewText(text,add)
}
async function main(){
  policy=JSON.parse(readFileSync(new URL('./source-scope.json',import.meta.url)))
  for(const path of [...policy.modules,...Object.keys(policy.assets)])known.add(path)
  const {values}=parseArgs({options:{repo:{type:'string'},export:{type:'string'},strict:{type:'boolean'},verify:{type:'boolean'}}})
  const {files,head,history}=inspect(values.repo??'.')
  const report={head,history}
  const veto=values.strict&&(head.findings.length||history.findings.length)
  if(values.export!==undefined||values.verify){
    const {exportSolo}=await import('./source-export.mjs')
    const candidate=bucket()
    const count=exportSolo({files,policy,digest,review,add:candidate.add,output:veto?undefined:values.export})
    report.candidate={files:count,findings:candidate.findings}
    if(candidate.findings.length)process.exitCode=2
  }
  if(!process.exitCode&&veto)process.exitCode=1
  console.log(JSON.stringify(report,null,2))
}
try{await main()}catch(error){
  // Never relay Git, JSON, filesystem, argument or parser diagnostics.
  console.log(JSON.stringify({findings:[{type:error.auditType??'audit-failed',count:1}]}))
  process.exitCode=2
}
