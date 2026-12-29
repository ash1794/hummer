// Run from the game root after node Unity/sync.mjs. No browser or Editor
// runtime is needed once the reviewed HummerHero archive exists.
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {Color,Matrix3,Matrix4,Quaternion,Vector3} from 'three'
import {validateBytes} from 'gltf-validator'
import {starter} from '../../src/wardrobe.js'
import {bakeTail} from './hero-tail.mjs'
import {decode} from './hero-source.mjs'
import {paint,shape,detail,iris} from './hero-pigment.mjs'

const file='Unity/Assets/Hummer/Generated/Resources/HummerHero.bytes'
const out='checks/spark/assets/Hummer.glb'
const archive=decode(file)
const {scale,meshes,bones,lids,clips}=archive
const coat=await paint(archive)
bakeTail(archive)
const gltf={asset:{version:'2.0',generator:'Hummer on Campus | Game by ash1794'},scene:0,
  scenes:[{name:'Hummer',nodes:[0]}],nodes:[],skins:[],meshes:[],animations:[],materials:[],
  textures:[],images:[],buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
const blocks=[]
function view(arr,target){
  const data=Buffer.from(arr.buffer,arr.byteOffset,arr.byteLength)
  const buffer=gltf.buffers[0],byteOffset=buffer.byteLength
  const padding=(-data.length)&3
  blocks.push(data,Buffer.alloc(padding))
  buffer.byteLength+=data.length+padding
  return gltf.bufferViews.push({buffer:0,byteOffset,byteLength:data.length,target})-1
}
function access(a,width,target,bounds=false,normalized=false){
  const componentType=a instanceof Float32Array?5126:a instanceof Uint8Array?5121:5125
  const type=width===16?'MAT4':width===1?'SCALAR':'VEC'+width
  const meta={bufferView:view(a,target),type,componentType,count:a.length/width}
  if(normalized)meta.normalized=true
  if(bounds){
    meta.min=Array(width).fill(Infinity);meta.max=Array(width).fill(-Infinity)
    for(let i=0;i<a.length;i++){
      const j=i%width
      meta.min[j]=Math.min(meta.min[j],a[i]);meta.max[j]=Math.max(meta.max[j],a[i])
    }
  }
  return gltf.accessors.push(meta)-1
}
const mirror=new Matrix4().makeScale(-1,1,1)
const spin=deg=>new Quaternion().setFromAxisAngle(new Vector3(0,0,1),deg*Math.PI/180)
const orbit=i=>spin(i<7?-11.6:11.6)
const xyz=p=>[-p[0]*scale,p[1]*scale,p[2]*scale]
const quat=q=>[q.x,-q.y,-q.z,q.w]
const nodes=gltf.nodes
nodes.push({name:'Hummer_Pivot'})
const used=new Set()
for(const {name} of bones){
  const key=name.replace(/[^A-Za-z0-9_]+/g,'_')
  const label=used.has(key)?key+'_'+nodes.length:key
  used.add(label)
  nodes.push({name:label})
}
const translationNodes=[0]
for(const [i,{parent}] of bones.entries()){
  let joint=i+1
  if(lids.has(i)){
    const {rotation,stretch}=lids.get(i)
    nodes[joint].rotation=quat(spin(-45))
    joint=nodes.push({name:'Hinge_'+i,rotation:quat(orbit(i).multiply(rotation)),scale:stretch.toArray(),children:[joint]})-1
  }
  ;(nodes[parent+1].children??=[]).push(joint)
  translationNodes.push(joint)
}
const lens=await iris()
gltf.images.push({name:'Hazel',mimeType:'image/png',bufferView:view(lens)})
gltf.textures.push({source:0})
for(const name of ['Coat','Features','Iris']){
  const eye=name==='Iris'
  gltf.materials.push({name,doubleSided:true,pbrMetallicRoughness:{metallicFactor:0,
    roughnessFactor:eye?.29:.9,...(eye?{baseColorTexture:{index:0}}:{})}})
}
// Fabric folds remain in the vertex channel so a material colour change
// can equip any unlocked swatch without regenerating the skin.
gltf.materials.push({name:starter.name,doubleSided:true,pbrMetallicRoughness:{
  metallicFactor:0,roughnessFactor:.86,baseColorFactor:[...new Color(starter.color).toArray(),1]}})
const stats={bones:bones.length,meshes:[],clips:{}}
// Separate the lenses from face hairs so importers need neither a custom
// shader nor UVs on the rest of the model. Keep the wardrobe separate.
for(const mesh of meshes){
  const {kind,binds,idx,fields:f,stride:s,tags:t,step:b}=mesh
  const name=['Coat','Features','Bandana'][kind]
  const head=binds[2],inverse=new Matrix3().setFromMatrix4(head.clone().invert())
  const matrices=new Float32Array(16*bones.length)
  for(const [i,bind] of binds.entries()){
    const m=mirror.clone().multiply(bind).multiply(mirror)
    for(let j=12;j<15;j++)m.elements[j]*=scale
    matrices.set(m.elements,16*i)
  }
  const skin=gltf.skins.push({name,skeleton:0,joints:bones.map((_,i)=>i+1),inverseBindMatrices:access(matrices,16)})-1
  const primitives=[]
  const regions=kind===1?[[],[]]:[[]]
  for(let i=0;i<idx.length;i+=3){
    const lens=kind===1&&f[idx[i]*s+6]<-2.5?1:0
    regions[lens].push(idx[i],idx[i+1],idx[i+2])
  }
  for(const [eye,indices] of regions.entries()){
    const originals=[...new Set(indices)],n=originals.length
    const remap=new Map(originals.map((id,i)=>[id,i]))
    const p=new Float32Array(n*3),norm=new Float32Array(n*3),c=new Uint8Array(n*4)
    const uv=new Float32Array(n*2),ids=new Uint8Array(n*4),weights=new Uint8Array(n*4)
    for(const [i,id] of originals.entries()){
      const k=id*s,j=id*b
      const point=new Vector3().fromArray(f,k)
      const color=kind?Array.from(f.subarray(k+3,k+6)):coat(point,[t[j]/255,t[j+1]/255,t[j+2]/255],f[k+7],f[k+8],f[k+9])
      if(kind===2)color.fill(Math.min(1,.24+1.34*color[0]+Math.max(0,color[1]-.018)*1.92))
      if(eye)uv.set([.5-point.x/.15,.5-point.y/.15],2*i)
      const rest=kind===2?point:kind?detail(point,t[j+3],t[j+4],t[j+7]/255):shape(point,head,inverse)
      p.set(xyz(rest.toArray()),3*i)
      const normal=kind?new Vector3(t.readInt8(j),t.readInt8(j+1),t.readInt8(j+2)):new Vector3(-f[k+3],f[k+4],f[k+5])
      normal.normalize().toArray(norm,3*i)
      let sum=0
      for(let l=0;l<4;l++){
        const mass=t[j+7+l]
        weights[4*i+l]=mass;sum+=mass
        ids[4*i+l]=mass?t[j+3+l]:0
        c[i*4+l]=l===3?255:Math.max(0,Math.min(255,Math.round(color[l]*255)))
      }
      assert.equal(sum,255)
    }
    // The source shader lights mirrored detail from its authored normal
    // on either side. Standard two-sided glTF materials flip back faces.
    // Align their winding with those normals to avoid one dark eye or
    // half a dark nose in a conventional metallic-roughness renderer.
    if(kind){
      const point=(a,i)=>new Vector3().fromArray(a,3*remap.get(indices[i]))
      for(let i=0;i<indices.length;i+=3){
        const k=f[indices[i]*s+6]
        if(!eye&&(k>.6||k===0))continue
        const normal=point(norm,i).add(point(norm,i+1)).add(point(norm,i+2))
        const origin=point(p,i)
        const triangle=point(p,i+1).sub(origin).cross(point(p,i+2).sub(origin))
        if(triangle.dot(normal)<0)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]]
      }
    }
    const attributes={POSITION:access(p,3,34962,true),NORMAL:access(norm,3,34962),
      JOINTS_0:access(ids,4,34962),WEIGHTS_0:access(weights,4,34962,false,true)}
    if(eye)attributes.TEXCOORD_0=access(uv,2,34962)
    else attributes.COLOR_0=access(c,4,34962,false,true)
    primitives.push({attributes,indices:access(Uint32Array.from(indices,x=>remap.get(x)),1,34963),material:eye?2:kind===2?3:kind})
    stats.meshes.push({name:eye?'Iris':name,vertices:n,triangles:indices.length/3})
  }
  const id=gltf.meshes.push({name,primitives})-1
  gltf.scenes[0].nodes.push(nodes.push({name:'Hummer_'+name,mesh:id,skin})-1)
}
// Every joint is local to its parent. Freeze static channels in the bind
// graph unless this take differs from idle. Bound linear sample error at
// each original frame to preserve the cat's quick steps and slow blink.
function track(row,i,path){
  const k=i*10
  if(path==='translation')return xyz(row.subarray(k,k+3))
  if(path==='scale')return Array.from(row.subarray(k+7,k+10))
  const q=new Quaternion().fromArray(row,k+3).normalize()
  if(i===6||i===9)q.premultiply(orbit(i-1))
  return quat(q)
}
function reduce(samples,tolerance){
  const selected=new Set([0,samples.length-1])
  function split(a,b){
    let err=tolerance,splitAt=0
    const first=samples[a],last=samples[b]
    for(let i=a+1;i<b;i++){
      const w=(i-a)/(b-a),sample=samples[i]
      for(let k=0;k<sample.length;k++){
        const d=Math.abs(sample[k]-first[k]-(last[k]-first[k])*w)
        if(d>err){err=d;splitAt=i}
      }
    }
    if(splitAt){selected.add(splitAt);split(a,splitAt);split(splitAt,b)}
  }
  split(0,samples.length-1)
  return [...selected].sort((a,b)=>a-b)
}
assert.equal(clips[0].name,'idle')
for(const {name,rows,duration,loop,n} of clips){
  const channels=[],samplers=[],times=new Map()
  for(let i=0;i<=bones.length;i++)for(const path of ['translation','rotation','scale']){
    if(path==='rotation'&&lids.has(i-1))continue
    const node=path==='translation'?translationNodes[i]:i
    const samples=rows.map(r=>track(r,i,path))
    const base=nodes[node][path]??=samples[0]
    const tolerance=path==='translation'?.000035:.00018
    if(samples.every(v=>v.every((x,j)=>Math.abs(x-base[j])<1e-7)))continue
    const keys=reduce(samples,tolerance)
    const key=keys.join(',')
    if(!times.has(key))times.set(key,access(Float32Array.from(keys,k=>duration*k/(n-1)),1,undefined,true))
    const output=Float32Array.from(keys.flatMap(k=>samples[k]))
    const sampler=samplers.push({input:times.get(key),output:access(output,base.length)})-1
    channels.push({sampler,target:{node,path}})
  }
  assert(channels.length)
  gltf.animations.push({name,channels,samplers,extras:{loopStart:loop}})
  stats.clips[name]={duration,loop,tracks:channels.length}
}
const json=Buffer.from(JSON.stringify(gltf))
const text=Buffer.concat([json,Buffer.alloc((-json.length)&3,32)])
const binary=Buffer.concat(blocks)
const header=(...numbers)=>{const b=Buffer.alloc(numbers.length*4);numbers.forEach((v,i)=>b.writeUInt32LE(v,4*i));return b}
const glb=Buffer.concat([header(0x46546c67,2,28+text.length+binary.length,text.length,0x4e4f534a),text,
  header(binary.length,0x004e4942),binary])
await mkdir('checks/spark/assets',{recursive:true})
const {issues}=await validateBytes(glb,{maxIssues:25})
console.log({bytes:glb.length,meshes:stats.meshes,clips:clips.length,errors:issues.numErrors,warnings:issues.numWarnings})
if(issues.numErrors||issues.numWarnings)console.log(issues.messages.slice(0,5))
assert.equal(issues.numErrors,0)
await writeFile(out,glb)
assert((await readFile(out)).equals(glb))
await writeFile('checks/spark/hero.json',JSON.stringify({...stats,bytes:glb.length,issues},null,2))
