// Run after the production Unity export. Unity's CPU scene and custom
// materials become ordinary, self-contained glTF 2.0 meshes. The browser
// editor needs neither HLSL, GZip decoding nor custom glTF extensions.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {Matrix3,Matrix4,Vector3} from 'three'
import sharp from 'sharp'
import validator from 'gltf-validator'
import {readArea} from './world-source.mjs'

const out=fileURLToPath(new URL('../../checks/spark/assets/',import.meta.url))
mkdirSync(out,{recursive:true})
const range=(v)=>Math.min(1,Math.max(0,v))
const channels=[0,1,2]
const names=['Stone','Brick','Jaali','Windows','Lights','Inset floor']

// The campus vertex shader uses the X axis in the original right-handed
// space. Restore X exactly once after applying the stored Unity site frame.
function buildGroups({materials,rows}) {
  const groups=new Map(),frame=new Matrix4(),normalFrame=new Matrix3(),point=new Vector3(),normal=new Vector3()
  let placements=0,triangles=0
  for(const row of rows) {
    const {name,mat,position,color,detail,uv,index,sites}=row
    const m=materials[mat],tree=m.kind===3,garden=m.kind===4,building=m.kind===1
    // The native renderer swaps levels per frame. In a standalone scene
    // avoid rendering all three copies. Keep one tree and one flowering
    // plant at each placement, and omit the streaming grass & leaf decals.
    if(row.grass>=0||name==='Leaf shadows'||name==='Fallen leaves'||name==='Flower shade')continue
    if((tree||garden)&&!name.endsWith('· distant'))continue
    const byFinish=new Map()
    for(let i=0;i<index.length;i+=3){
      const layer=building?detail[index[i]*4]:-1
      if(!byFinish.has(layer))byFinish.set(layer,[])
      byFinish.get(layer).push(index[i],index[i+1],index[i+2])
    }
    for(const site of sites) {
      placements++
      frame.set(...site.subarray(0,12),0,0,0,1)
      normalFrame.getNormalMatrix(frame)
      const mirrored=frame.determinant()<0
      const cell=sites.length>1 ? [Math.floor(-site[3]/96),Math.floor(site[11]/96)].join('_') : name
      for(const [layer,faces] of byFinish) {
        const label=building?names[layer]:name
        const key=[mat,layer,cell].join(':')
        const map=layer===1?m.maps._Bond:layer===2?m.maps._Fretwork:m.maps._BaseMap
        let g=groups.get(key)
        if(!g) {
          g={name:sites.length>1?label+' '+cell:name+(building?' '+label:''),m,mat,map,layer,positions:[],normals:[],colors:[],uv:[],faces:[]}
          groups.set(key,g)
        }
        const ids=new Int32Array(row.n).fill(-1),spec=site[15]
        function vertex(i){
          if(ids[i]>=0)return ids[i]
          ids[i]=g.positions.length/3
          point.fromArray(position,i*3).applyMatrix4(frame)
          normal.fromArray(row.normal,i*3).applyMatrix3(normalFrame).normalize()
          if(!normal.lengthSq())normal.set(0,1,0)
          g.positions.push(-point.x,point.y,point.z)
          g.normals.push(-normal.x,normal.y,normal.z)
          const d=detail?.[4*i]??0,finish=detail?.[4*i+1]??0
          const weight=garden?d:1
          for(const c of channels){
            let k=(color?.[4*i+c]??1)*(1+weight*(site[12+c]-1))
            if(building&&layer<4)k*=.61+.39*range(point.y/1.15)
            if(m.kind===5)k*=[.085,.42,.57][c] // pool without animated reflections
            if(m.kind===6)k*=[.31,.48,.56][c]
            g.colors.push(Math.round(255*range(k)))
          }
          g.colors.push(Math.round(255*range(color?.[4*i+3]??1)))
          if(map!==undefined) {
            let u=uv[2*i],v=uv[2*i+1]
            if(layer===1){u/=9.37;v/=9.37}
            if(layer===2){const k=finish>6.5?.98:.592;u*=k;v*=k}
            if(tree&&v>.8) {
              let species=d>0?spec:0
              if(spec===3)species=d<0||u<.25?3:0
              if(spec===4)species=d>0&&u<.5?2:0
              v-=.2*species
            }
            g.uv.push(u,1-v)
          }
          return ids[i]
        }
        for(let i=0;i<faces.length;i+=3){
          const a=vertex(faces[i]),b=vertex(faces[i+1]),c=vertex(faces[i+2])
          if(a!==b&&b!==c&&a!==c){g.faces.push(a,mirrored?c:b,mirrored?b:c);triangles++}
        }
      }
    }
  }
  return {groups,triangles,placements}
}

const add=(array,value)=>array.push(value)-1
function writeGlb(doc,chunks,size){
  doc.buffers=[{byteLength:size}]
  const json=Buffer.from(JSON.stringify(doc))
  const padding=(4-json.length%4)%4
  const header=Buffer.alloc(20)
  header.write('glTF')
  header.writeUInt32LE(2,4)
  header.writeUInt32LE(28+json.length+padding+size,8)
  header.writeUInt32LE(json.length+padding,12)
  header.write('JSON',16)
  const binary=Buffer.alloc(8)
  binary.writeUInt32LE(size);binary.write('BIN',4)
  return Buffer.concat([header,json,Buffer.alloc(padding,32),binary,...chunks])
}

// The terrain albedo describes the entire campus. Recover the much smaller
// sandstone courses at cat height by baking the real grain map and laying
// one translucent UV strip along each authored footpath. Leave roads bare.
async function paving({materials,textures},groups){
  const base=materials.find(m=>m.kind===2)
  if(!base)return
  const {width,height,data}=textures[base.maps._GrainMap]
  const pixels=Buffer.alloc(width*height*4)
  for(let i=0;i<width*height;i++){
    const x=i%width*8/width,y=Math.floor(i/width)*4/height+(Math.floor(x)%2)*.462
    const grain=data[4*i]/255-.5
    const edge=Math.min(x%1,1-x%1,1.86*(y%1),1.86*(1-y%1))
    const wear=Math.sin(17*Math.floor(x)+41*Math.floor(y))
    const seam=range(1.5-edge*54+grain*.9)
    const c=Math.round(158+grain*116+wear*19-seam*93)
    pixels.set([c,Math.max(0,c-16),Math.max(0,c-28),Math.round(68+106*seam)],4*i)
  }
  const tile=await sharp(pixels,{raw:{width,height,channels:4}}).png().toBuffer()
  const map=add(textures,{flags:23,data:tile})
  const row={name:'Sandstone courses',m:{...base,flags:2},mat:-1,map,layer:-1,
    positions:[],normals:[],colors:[],uv:[],faces:[]}
  for(const [u,v,x,z,w,slab,d] of base.streets){
    if(!w||w>=10)continue
    const start=row.positions.length/3
    for(const [s,t] of [[0,0],[w,0],[w,d],[0,d]]){
      row.positions.push(x+u*t-v*(s-w/2),.001,z+v*t+u*(s-w/2))
      row.normals.push(0,1,0)
      row.colors.push(255,255,255,255)
      row.uv.push(s/(8*slab),t/(4*1.86*slab))
    }
    row.faces.push(start,start+1,start+2,start,start+2,start+3)
  }
  groups.set('Sandstone',row)
}

async function emit(name) {
  const area=readArea(name)
  const {groups,placements,triangles}=buildGroups(area)
  await paving(area,groups)
  const doc={asset:{version:'2.0',generator:'Hummer on Campus'},scene:0,scenes:[{name,nodes:[]}],
    nodes:[],meshes:[],materials:[],textures:[],images:[],samplers:[],accessors:[],bufferViews:[]}
  const chunks=[],byTexture=new Map(),byMaterial=new Map()
  let size=0
  function view(data,target){
    const n=data.byteLength
    const id=add(doc.bufferViews,{buffer:0,byteOffset:size,byteLength:n,target})
    const pad=(4-n%4)%4
    size+=n+pad
    chunks.push(Buffer.from(data.buffer,data.byteOffset,n),Buffer.alloc(pad))
    return id
  }
  function accessor(type,componentType,data,extra={}){
    const count=data.length/(type==='SCALAR'?1:Number(type.at(-1)))
    assert(Number.isInteger(count)&&count>0)
    const bufferView=view(data,type==='SCALAR'?34963:34962)
    return add(doc.accessors,{bufferView,type,componentType,count,...extra})
  }
  async function texture(id,layer) {
    if(byTexture.has(id))return byTexture.get(id)
    let {flags,width,height,data}=area.textures[id]
    if(flags&32)data=await sharp(data,{raw:{width,height,channels:4}}).flip().png().toBuffer()
    // Bake the light-through-lattice mask to warm stone with a dark recess.
    // A standard PBR reader cannot sample the original fragment program.
    if(layer===2)data=await sharp(data).removeAlpha().linear([.69,.71,.75],[79,74,69]).png().toBuffer()
    const mimeType=data[0]===255?'image/jpeg':'image/png'
    const source=add(doc.images,{bufferView:view(data),mimeType})
    const sampler=add(doc.samplers,{wrapS:flags&1?10497:33071,wrapT:flags&2?10497:33071,
      magFilter:flags&8?9728:9729,minFilter:flags&8?9728:9987})
    const idx=add(doc.textures,{source,sampler})
    byTexture.set(id,idx)
    return idx
  }
  async function material(g) {
    const {mat,layer,m,map}=g
    const key=[mat,layer].join('/')
    if(byMaterial.has(key))return byMaterial.get(key)
    const pbr={baseColorFactor:m.tint.map(range),roughnessFactor:layer===3?.28:range(m.roughness),metallicFactor:0}
    if(map!==undefined)pbr.baseColorTexture={index:await texture(map,layer)}
    const surface={name:layer>=0?names[layer]:g.name,pbrMetallicRoughness:pbr,doubleSided:!!(m.flags&12),
      emissiveFactor:layer===4?[.62,.34,.12]:layer===3?[.023,.036,.047]:m.glow.map(range)}
    if(m.cutoff>0){surface.alphaMode='MASK';surface.alphaCutoff=range(m.cutoff)}
    else if(m.flags&2)surface.alphaMode='BLEND'
    const i=add(doc.materials,surface)
    byMaterial.set(key,i)
    return i
  }
  for(const g of groups.values()){
    const positions=Float32Array.from(g.positions)
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
    for(let i=0;i<positions.length;i++){
      const k=i%3;lo[k]=Math.min(lo[k],positions[i]);hi[k]=Math.max(hi[k],positions[i])
    }
    const attributes={
      POSITION:accessor('VEC3',5126,positions,{min:lo,max:hi}),
      NORMAL:accessor('VEC3',5126,Float32Array.from(g.normals)),
      COLOR_0:accessor('VEC4',5121,Uint8Array.from(g.colors),{normalized:true})
    }
    if(g.uv.length)attributes.TEXCOORD_0=accessor('VEC2',5126,Float32Array.from(g.uv))
    const wide=positions.length/3>65535
    const indices=accessor('SCALAR',wide?5125:5123,(wide?Uint32Array:Uint16Array).from(g.faces))
    const mesh=add(doc.meshes,{name:g.name,primitives:[{attributes,indices,material:await material(g)}]})
    doc.scenes[0].nodes.push(add(doc.nodes,{name:g.name,mesh}))
  }
  for(const k of ['textures','images','samplers'])if(!doc[k].length)delete doc[k]
  const file=writeGlb(doc,chunks,size)
  const {issues}=await validator.validateBytes(new Uint8Array(file),{maxIssues:16})
  assert.equal(issues.numErrors,0,JSON.stringify(issues.messages.slice(0,3)))
  writeFileSync(join(out,name+'.glb'),file)
  console.log({name,placements,triangles:triangles+(groups.get('Sandstone')?.faces.length??0)/3,meshes:doc.meshes.length,bytes:file.length,warnings:issues.numWarnings})
}

for(const name of ['Campus','Room-library','Room-student','Room-auditorium','Room-dining','Room-commons','Room-lecture'])await emit(name)
if(!process.argv.includes('--areas-only')){
  const {exportStudents}=await import('./world-students.mjs')
  await exportStudents(out)
}
