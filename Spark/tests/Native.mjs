// Check what goes into Spark, after all native conversions and before upload.
import {readFileSync, readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {out,pack} from '../tools/assemble.mjs'
import sharp from 'sharp'

const file=k=>readFileSync(resolve(out,k))
const manifest=JSON.parse(file('bake/batch.json'))
const code=file('bake/HummerGame.luau').toString()
const files=manifest.files.map(f=>f.name)
const known=['Ashoka','Details','Hummer',...['Chai','Miso','Nimbu','Toofan','Footnote'].map(n=>'Friend-'+n),
  ...Array.from({length:8},(_,i)=>'Students-'+i)].map(x=>x+'.glb')
known.push('Heading.ttf','Reading.ttf','garden.mp3','golden-hour.mp3','purr.mp3','Moments.wav','Cover.jpg','Journal.png')
assert.deepEqual(files.slice().sort(),known.sort(),'The reviewed export list changed')
assert.deepEqual(files.slice().sort(),readdirSync(resolve(out,'drop')).filter(n=>!n.startsWith('.')).sort())
assert(manifest.total<250000000&&files.length<=50)
assert(code.includes(await pack(true)),'Stale game modules')
for(const name of ['Save','Sound','World','HUD','Input','Main']){
  assert(code.includes(readFileSync(new URL('../native/'+name+'.luau',import.meta.url),'utf8')),'Repack '+name)
}
assert(!/\/Users\/|file:\/\/|\/var\/folders\/|https?:\/\/127\.0\.0\.1|[?&]code=|https?:\/\/localhost|\brequire\s*\(/.test(code))
assert(code.includes('SIL OPEN FONT LICENSE')&&code.replaceAll('\\n',' ').includes('Atkinson Hyperlegible Next Project Authors'))
for(const f of manifest.files){
  const bytes=file('drop/'+f.name)
  assert(bytes.length===f.bytes && createHash('sha256').update(bytes).digest('hex')===f.sha256,'Stale '+f.name)
  if(f.name.endsWith('.glb'))assert(code.includes('"'+f.name.slice(0,-4)+'"'),f.name)
}

function glb(bytes){
  assert.equal(bytes.toString('ascii',0,4),'glTF')
  const end=20+bytes.readUInt32LE(12)
  const g=JSON.parse(bytes.subarray(20,end))
  assert(!g.buffers.some(x=>x.uri)&&!g.images?.some(x=>x.uri))
  function raw(id){
    const v=g.bufferViews[id],start=end+8+v.byteOffset
    return bytes.subarray(start,start+v.byteLength)
  }
  function attr(id){
    const a=g.accessors[id]
    const b=raw(a.bufferView),T=({5126:Float32Array,5125:Uint32Array,5123:Uint16Array,5121:Uint8Array})[a.componentType]
    assert(!a.byteOffset)
    return new T(b.buffer,b.byteOffset,b.byteLength/T.BYTES_PER_ELEMENT)
  }
  return {g,attr,raw}
}
function checkClips(hero){
  const channels=a=>a.channels.map(c=>c.target.node+':'+c.target.path).sort()
  const all=[...new Set(hero.animations.flatMap(channels))].sort()
  for(const clip of hero.animations)assert.deepEqual(channels(clip),all,'Pose leakage in '+clip.name)
}
function winding({g,attr},name){
  const p=g.meshes.find(m=>m.name===name).primitives[0]
  const v=attr(p.attributes.POSITION),n=attr(p.attributes.NORMAL),idx=attr(p.indices)
  let kept=0
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
    let dot=0
    for(let j=0;j<3;j++){
      const u=(j+1)%3,w=(j+2)%3
      dot+=((v[b+u]-v[a+u])*(v[c+w]-v[a+w])-(v[b+w]-v[a+w])*(v[c+u]-v[a+u]))*(n[a+j]+n[b+j]+n[c+j])
    }
    if(dot>0)kept++
  }
  assert(kept/(idx.length/3)>.994,'Inward lighting on '+name)
}
const hero=glb(file('drop/Hummer.glb'))
assert.equal(hero.g.skins[0].joints.length,90)
assert.equal(hero.g.animations.length,33)
checkClips(hero.g)
for(const name of ['Hummer_Locks','Hummer_Fans','Hummer_Coat','Hummer_Muzzle','Hummer_Iris'])winding(hero,name)
if(process.argv[2]){
  const before=glb(readFileSync(process.argv[2]))
  assert.throws(()=>checkClips(before.g),/Pose leakage/)
  assert.throws(()=>winding(before,'Hummer_Locks'),/Inward lighting/)
  console.log('Previous Hummer rejected on both pose coverage and fur winding.')
}
const {g,attr,raw}=glb(file('drop/Ashoka.glb'))
const zones=g.scenes[0].nodes.map(i=>g.nodes[i])
let pixels=0
for(const i of g.images){
  const {width,height}=await sharp(raw(i.bufferView)).metadata()
  pixels+=width*height
}
assert(pixels<7500000,'Review phone texture budget')
assert.equal(zones.length,7)
for(const zone of zones){
  const base=zone.name.slice(5),name=base==='Campus'?base:'Room-'+base
  const src=glb(file('assets/'+name+'.glb'))
  assert.equal(zone.children.length,src.g.nodes.length)
  for(const [j,k] of zone.children.entries()){
    const p=g.meshes[g.nodes[k].mesh].primitives[0],q=src.g.meshes[src.g.nodes[j].mesh].primitives[0]
    assert.deepEqual(attr(p.indices),src.attr(q.indices),name)
    for(const key of Object.keys(q.attributes))assert.deepEqual(attr(p.attributes[key]),src.attr(q.attributes[key]),name+' '+key)
  }
}
const sounds=Object.entries(JSON.parse(file('bake/moments.json'))).sort((a,b)=>a[1][0]-b[1][0])
const wav=file('drop/Moments.wav')
let prior=0
for(const [id,[at,length]] of sounds){
  assert(at>=prior && length>0,'Overlapping audio '+id)
  prior=at+length
}
assert(prior<=wav.length/wav.readUInt32LE(28))
console.log('Spark package OK. '+files.length+' files, '+zones.length+' stages with unchanged geometry, '+pixels+' map texels, '+hero.g.animations.length+' complete Hummer clips, '+sounds.length+' sound cues.')
