// Reproducible, allow-listed Spark batch. Never walk the source tree or upload a ZIP.
import {readFileSync as read,writeFileSync as write,copyFileSync as cp,mkdirSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import sharp from 'sharp'
import {validateBytes} from 'gltf-validator'
import {areas} from './areas.mjs'
import {art} from '../tools/assemble.mjs'
const folder=fileURLToPath(new URL('../../checks/spark/',import.meta.url))
const asset=folder+'assets/',out=folder+'drop/',work=folder+'bake/'
mkdirSync(out,{recursive:true})
const map=JSON.parse(read(folder+'map.json'))
const model=[...art,...map.friends.map(f=>'Friend-'+f.name)]
const files=[]
const emit=(name,bytes)=>{assert(!files.includes(name));files.push(name);if(bytes)write(out+name,bytes)}
const header=(...a)=>Buffer.from(new Uint32Array(a).buffer)
const chunk=(bytes,fill)=>Buffer.concat([bytes,Buffer.alloc((-bytes.length)&3,fill)])
function encode(doc,b){
  const js=chunk(Buffer.from(JSON.stringify(doc)),32)
  const bin=chunk(b,0)
  return Buffer.concat([header(0x46546c67,2,28+js.length+bin.length,js.length,0x4e4f534a),js,header(bin.length,0x004e4942),bin])
}
const districts=model.filter(key=>key==='Campus'||key.startsWith('Room-'))
emit('Ashoka.glb',await areas(asset,districts,encode))
for(const key of model){
  if(districts.includes(key))continue
  const name=key+'.glb'
  if(key==='Hummer'){emit(name);continue}
  if(!key.startsWith('Students')){emit(name,read(asset+name));continue}
  // Keep the authored skeleton generic. Humanoid import used to alias hands and knees.
  const data=read(asset+name),end=20+data.readUInt32LE(12)
  const doc=JSON.parse(data.subarray(20,end))
  for(const [i,node] of doc.nodes.entries())node.name=i===0?'Student'+key.slice(-1):'Pin'+i
  emit(name,encode(doc,data.subarray(end+8)))
}
// A small prelit atlas of world props. Each plane is cloned at runtime so
// collectibles and shadows need one GPU resource regardless of map size.
const sheet={asset:{version:'2.0',generator:'Hummer on Campus'},scene:0,scenes:[{name:'Details',nodes:[]}],
  nodes:[],materials:[],meshes:[],accessors:[],bufferViews:[],images:[],textures:[],buffers:[{}]}
const chunks=[]
let size=0
function view(b){
  const ix=sheet.bufferViews.push({buffer:0,byteLength:b.length,byteOffset:size})-1
  const q=chunk(b,0);size+=q.length;chunks.push(q);return ix
}
function attribute(a,n,lo,hi){
  const type=n===2?'VEC2':n===1?'SCALAR':'VEC3'
  const b=n===1?new Uint16Array(a):new Float32Array(a)
  return sheet.accessors.push({bufferView:view(Buffer.from(b.buffer)),type,componentType:n===1?5123:5126,count:a.length/n,min:lo,max:hi})-1
}
const floor=attribute([-.5,0,-.5,-.5,0,.5,.5,0,.5,.5,0,-.5],3,[-.5,0,-.5],[.5,0,.5])
const facing=attribute([-.5,-.5,0,-.5,.5,0,.5,.5,0,.5,-.5,0],3,[-.5,-.5,0],[.5,.5,0])
const up=attribute(Array(4).fill([0,1,0]).flat(),3),toward=attribute(Array(4).fill([0,0,-1]).flat(),3)
const uv=attribute([0,1,0,0,1,0,1,1],2),idx=attribute([0,1,2,0,2,3],1)
async function tile(name,bytes,billboard=false,glow=[0,0,0]){
  const t=sheet.images.push({bufferView:view(bytes),mimeType:'image/png',name})-1
  sheet.textures.push({source:t})
  sheet.materials.push({name,alphaMode:'BLEND',doubleSided:true,emissiveFactor:glow,
    emissiveTexture:{index:t},pbrMetallicRoughness:{baseColorTexture:{index:t},metallicFactor:0,roughnessFactor:1}})
  const attrs={POSITION:billboard?facing:floor,NORMAL:billboard?toward:up,TEXCOORD_0:uv}
  sheet.meshes.push({name,primitives:[{attributes:attrs,indices:idx,material:t}]})
  sheet.scenes[0].nodes.push(sheet.nodes.push({name,mesh:t})-1)
}
const stamp=async body=>sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">'+body+'</svg>')).png().toBuffer()
await tile('Contact',await stamp('<defs><radialGradient id="s"><stop stop-color="#32211d" stop-opacity=".64"/><stop offset=".54" stop-color="#32211d" stop-opacity=".32"/><stop offset="1" stop-color="#32211d" stop-opacity="0"/></radialGradient></defs><circle fill="url(#s)" cx="64" cy="64" r="63"/>'))
await tile('Wing',read(asset+'HummerWing.png'),true,[.26,.21,.10])
await tile('Trail',await stamp('<g fill="#ffc456"><path d="M27 88Q27 70 47 59Q63 42 79 57Q102 72 102 93Q98 113 75 105Q62 98 49 104Q23 112 27 88"/><ellipse cx="19" cy="54" rx="11" ry="15"/><ellipse cx="46" cy="30" rx="12" ry="16"/><ellipse cx="80" cy="30" rx="12" ry="16"/><ellipse cx="109" cy="54" rx="11" ry="15"/></g>'),false,[.69,.54,.25])
await tile('Halo',await stamp('<circle fill="none" stroke="#ffda69" stroke-width="4.5" cx="64" cy="64" r="55"/>'),false,[.65,.46,.16])
sheet.buffers[0].byteLength=size
emit('Details.glb',encode(sheet,Buffer.concat(chunks)))
function ff(args,source){
  const r=spawnSync(ffmpeg.path,['-hide_banner','-loglevel','error',...args],{input:source,maxBuffer:32*1024*1024})
  assert.equal(r.status,0,r.stderr.toString());return r.stdout
}
for(const key of ['garden','golden-hour','purr']){
  emit(key+'.mp3',ff(['-i',asset+key+'.wav','-map_metadata','-1','-c:a','libmp3lame','-b:a','128k','-f','mp3','pipe:1']))
}
const table={},pcm=[],rate=32000
let clock=0
function sample(key,b){
  assert(b.length&&b.length%4===0)
  table[key]=[clock/rate,b.length/(4*rate)]
  // Silence on both sides allows for frame scheduling on a busy phone.
  const blank=Buffer.alloc(rate*4*.25)
  pcm.push(b,blank)
  clock+=(b.length+blank.length)/4
}
for(const key of 'step step_grass step_terrace step_pool takeoff land catch climb slide miss hover shutter phone settle bell coin wallet splash confirm heart brush leather butterfly'.split(' '))
  sample(key,read(work+key+'.raw'))
for(let i=0;i<10;i++)sample('mew'+i,ff(['-i',asset+'mew'+i+'.mp3','-ac','1','-ar','32000','-f','f32le','pipe:1']))
emit('Moments.wav',ff(['-ac','1','-ar','32000','-f','f32le','-i','pipe:0','-c:a','pcm_s16le','-f','wav','pipe:1'],Buffer.concat(pcm)))
// Write a seekable WAV length even on non-seekable FFmpeg pipes.
const wav=read(out+'Moments.wav'),at=wav.indexOf('data')
assert(at>32&&at<100)
wav.writeUInt32LE(wav.length-8,4);wav.writeUInt32LE(wav.length-at-8,at+4);write(out+'Moments.wav',wav)
write(work+'moments.json',JSON.stringify(table))
for(const file of ['Heading.ttf','Reading.ttf','Cover.jpg','Journal.png']) emit(file,read(asset+file))
const list=[]
for(const name of files){
  const bytes=read(out+name)
  if(name.endsWith('.glb')){
    const {issues}=await validateBytes(bytes,{maxIssues:60})
    assert.equal(issues.numErrors,0,JSON.stringify([name,issues.messages.filter(e=>!e.severity).slice(0,3)]))
  }
  list.push({name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})
}
const total=list.reduce((s,f)=>s+f.bytes,0)
assert(files.length<=50&&total<250000000)
assert.deepEqual(readdirSync(out).filter(x=>!x.startsWith('.')).sort(),files.sort())
write(work+'batch.json',JSON.stringify({edition:'1.2.0',total,files:list},null,2)+'\n')
console.log(files.length,'assets,',(total/1e6).toFixed(2),'MB •',Object.keys(table).length,'indexed sounds, all models valid')
