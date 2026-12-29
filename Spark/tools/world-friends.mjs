// Build sibling rigs after hero.mjs. Keep locomotion, resting and greeting
// clips on the same joints but spend fewer triangles on distant cats.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {Color} from 'three'
import {MeshoptSimplifier} from 'three/addons/libs/meshopt_simplifier.module.js'
import {validateBytes} from 'gltf-validator'
import {resources} from './world-source.mjs'

const folder=new URL('../../checks/spark/assets/',import.meta.url)
const source=readFileSync(new URL('Hummer.glb',folder))
const jsonEnd=20+source.readUInt32LE(12)
const glb=JSON.parse(source.subarray(20,jsonEnd))
// The player's optional accessory never belongs on a campus resident.
if(glb.meshes.at(-1).name==='Bandana'){
  assert.equal(glb.scenes[0].nodes.pop(),glb.nodes.length-1)
  glb.nodes.pop();glb.meshes.pop();glb.materials.pop();glb.skins.pop()
}
const {friends}=JSON.parse(readFileSync(new URL('CampusAdventure.json',resources)))
const clips=['idle','sit','nap','loaf','walk','trot','run','meow','purr','pounce']
glb.animations=glb.animations.filter(a=>clips.includes(a.name))
assert.equal(clips.length,glb.animations.length)
const views=glb.bufferViews.map(v=>source.subarray(jsonEnd+8+v.byteOffset,jsonEnd+8+v.byteOffset+v.byteLength))
function values(i){
  const a=glb.accessors[i],buf=views[a.bufferView]
  assert(!a.byteOffset)
  const Type=({5126:Float32Array,5125:Uint32Array,5121:Uint8Array})[a.componentType]
  return new Type(buf.buffer,buf.byteOffset,buf.byteLength/Type.BYTES_PER_ELEMENT)
}
function replace(i,data,count){
  const a=glb.accessors[i]
  views[a.bufferView]=Buffer.from(data.buffer,data.byteOffset,data.byteLength)
  a.count=count
  if(a.min) {
    a.min=[Infinity,Infinity,Infinity];a.max=a.min.map(x=>-x)
    for(const [k,x] of data.entries()){
      a.min[k%3]=Math.min(a.min[k%3],x)
      a.max[k%3]=Math.max(a.max[k%3],x)
    }
  }
}
await MeshoptSimplifier.ready
for(const m of glb.meshes)for(const p of m.primitives){
  const points=values(p.attributes.POSITION),tri=values(p.indices)
  // Loose fibre tips dominate the tail and ear triangle counts. Leave
  // eyelids and whiskers present while collapsing nearby strands.
  const joints=values(p.attributes.JOINTS_0)
  const tail=[],main=[]
  const parent=Int32Array.from({length:points.length/3},(_,i)=>i)
  function root(i){while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i]}return i}
  for(let i=0;i<tri.length;i+=3){
    const a=tri[i],b=tri[i+1],c=tri[i+2]
    if(joints[4*a]>=69&&joints[4*a]<98){
      // Tail joints coincide in rest space, so spatial simplification
      // would join unrelated segments. Preserve the continuous sheath
      // and a stable subset of complete, separately rooted hair ribbons.
      parent[root(a)]=root(c);parent[root(b)]=root(c);tail.push(a,b,c)
    }else main.push(a,b,c)
  }
  const count=new Int32Array(parent.length)
  for(let i=0;i<parent.length;i++)count[root(i)]++
  const [simple]=MeshoptSimplifier.simplify(Uint32Array.from(main),points,3,[40500,26001,1800][p.material],.0028,['Prune'])
  const reduced=[...simple]
  for(let i=0;i<tail.length;i+=3) {
    const k=root(tail[i])
    if(count[k]>5 || ((Math.imul(k,0x9e3779b1)>>>0)%5===0))reduced.push(tail[i],tail[i+1],tail[i+2])
  }
  const old=[...new Set(reduced)]
  const ids=new Map(old.map((idx,i)=>[idx,i]))
  assert(old.length<65535)
  replace(p.indices,Uint16Array.from(reduced,k=>ids.get(k)),reduced.length)
  glb.accessors[p.indices].componentType=5123
  for(const i of Object.values(p.attributes)){
    const prev=values(i),stride=prev.length/glb.accessors[i].count
    const next=new prev.constructor(old.length*stride)
    for(const [n,k] of old.entries())next.set(prev.subarray(k*stride,k*stride+stride),n*stride)
    replace(i,next,old.length)
  }
}
const clamp=x=>Math.min(1,Math.max(0,x))
const mix=(a,b,t)=>a+(b-a)*t
function smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
const {max,abs,sin,cos}=Math
// Bake the Resident equations from HummerPigment.hlsl once in rest space.
function dye({variant:k,coat,flank,ink,bib,iris}){
  const paint=[coat,flank,ink,bib,iris].map(x=>new Color(x).toArray())
  const eye=glb.materials[2].pbrMetallicRoughness
  eye.baseColorFactor=[...paint[4].map(v=>clamp(.17+v*1.6)),1]
  const result=new Map()
  for(const m of glb.meshes){
    const {POSITION,COLOR_0,JOINTS_0}=m.primitives[0].attributes
    const src=values(COLOR_0),rgb=new Uint8Array(src),xyz=values(POSITION),joints=values(JOINTS_0)
    for(let i=0;i<rgb.length/4;i++){
      const x=-xyz[i*3]/.37,y=xyz[i*3+1]/.37,z=xyz[i*3+2]/.37,ax=abs(x)
      const base=src[i*4]/255,j=joints[4*i]
      const tuft=.006*sin(39*ax+12*y)
      const face=smooth(.39,.71,z)*smooth(.99,1.19,y)
      const jaw=face*(1-smooth(1.115,1.22,y+ax*.46+tuft))
      const chest=smooth(.34,.58,z-.58*ax+tuft)*(1-smooth(.9,1.136,y))
      const belly=(1-smooth(.54,.72,y+.45*ax))*(1-smooth(.18,.27,ax))
      const socks=1-smooth(.105,.168,y+tuft+.026*sin(z*8+k))
      const blaze=face*(1-smooth(.034,.063,ax+.16*(y-1.16)+tuft))
      let side=1-smooth(.7,1.09,y-.51*ax)
      const stripe=smooth(.13,.94,sin(z*30+ax*4+3*sin(5*y+1.3*z)+tuft*30))*(1-smooth(.34,.52,abs(z)))
      const bars=smooth(.14,.78,sin(68*y+21*z+tuft*24))
      let mark=mix(mix(stripe,bars,1-smooth(.29,.51,y)),1-smooth(.045,.20,base),face)
      let white=max(socks,chest,jaw)
      if(k===1)white=max(white,.6*belly,blaze)
      if(k===2){white=max(white,blaze*.68);side*=.56;mark*=.32}
      if(k===3){white=max(white,.79*belly,blaze);mark*=.64}
      if(k===4){white=.81*jaw+.14*chest;side*=.86}
      if(k===5){
        const patch=.57*sin(12*z+4*x)+.38*cos(17*y-8*z+3*x)
        mark=mix(smooth(.21,.44,patch+tuft),smooth(-.07,.11,x+tuft),face)
        white=max(white,blaze,.8*belly)
      }
      for(let c=0;c<3;c++){
        let v=mix(paint[0][c],paint[1][c],side*.89)
        v=mix(mix(v,paint[2][c],mark*.89),paint[3][c],clamp(white))*(.91+.11*base)
        if(m===glb.meshes[1]){
          if(j<69||j>97)continue
          v=mix(paint[2][c],paint[0][c],smooth(.012,.117,base))*(.87+.37*base)
        }
        rgb[4*i+c]=Math.round(255*clamp(v))
      }
    }
    result.set(glb.accessors[COLOR_0].bufferView,rgb)
  }
  return result
}
function pack(friend){
  const replacements=dye(friend),doc=structuredClone(glb)
  doc.scenes[0].name=friend.name
  const chunks=[],seen=new Map(),used=new Map()
  doc.bufferViews=[]; doc.accessors=[]
  let size=0
  function copyView(i){
    if(!seen.has(i)){
      const data=replacements.get(i)??views[i],pad=(-data.byteLength)&3
      seen.set(i,doc.bufferViews.push({...glb.bufferViews[i],byteLength:data.byteLength,byteOffset:size})-1)
      chunks.push(data,Buffer.alloc(pad));size+=data.byteLength+pad
    }
    return seen.get(i)
  }
  function copy(i){
    const a=glb.accessors[i]
    if(!used.has(i))used.set(i,doc.accessors.push({...a,bufferView:copyView(a.bufferView)})-1)
    return used.get(i)
  }
  for(const m of doc.meshes)for(const p of m.primitives){
    p.indices=copy(p.indices)
    for(const attr in p.attributes)p.attributes[attr]=copy(p.attributes[attr])
  }
  for(const s of doc.skins)s.inverseBindMatrices=copy(s.inverseBindMatrices)
  for(const image of doc.images)image.bufferView=copyView(image.bufferView)
  for(const a of doc.animations)for(const s of a.samplers){s.input=copy(s.input);s.output=copy(s.output)}
  doc.buffers=[{byteLength:size}]
  const text=Buffer.from(JSON.stringify(doc))
  const json=Buffer.concat([text,Buffer.alloc((-text.length)&3,32)])
  const words=(...v)=>Buffer.from(Uint32Array.from(v).buffer)
  return Buffer.concat([words(0x46546c67,2,28+size+json.length,json.length,0x4e4f534a),json,words(size,0x004e4942),...chunks])
}
for(const friend of friends){
  assert(/^[a-z]+$/i.test(friend.name))
  const data=pack(friend)
  const {issues}=await validateBytes(data,{maxIssues:10})
  assert.equal(issues.numErrors,0,JSON.stringify(issues.messages.slice(0,3)))
  writeFileSync(new URL('Friend-'+friend.name+'.glb',folder),data)
  console.log(friend.name,data.length,'bytes',issues.numWarnings,'warnings')
}
