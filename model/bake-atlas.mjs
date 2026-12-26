// Run after game.py. Only the runtime GLB's sampled coat pixels belong in
// the web build. The original artwork stays in the local Blender directory.
import assert from 'node:assert/strict'
import {readFileSync, writeFileSync, renameSync, rmSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import sharp from 'sharp'

const dir=process.argv[2]?resolve(process.argv[2]):fileURLToPath(new URL('.',import.meta.url))
const width=1536,height=1024,size=width*height
const threshold=.005 // Keep in step with vPigmentUV.z in peltMaterial.
const halo=12
const source=process.argv[3]?resolve(process.argv[3]):resolve(dir,'markings.png')
const target=resolve(dir,'coat-atlas.webp')

// The game exporter writes one indexed, uncompressed glTF 2.0 primitive.
function geometry(bytes){
  assert.equal(bytes.toString('ascii',0,4),'glTF')
  assert.equal(bytes.readUInt32LE(4),2)
  assert.equal(bytes.readUInt32LE(8),bytes.length)
  const end=20+bytes.readUInt32LE(12)
  const doc=JSON.parse(bytes.toString('utf8',20,end))
  assert.equal(bytes.toString('ascii',end+4,end+8),'BIN\0')
  const primitive=doc.meshes[0].primitives[0]
  assert.equal(primitive.mode??4,4)
  function array(id,type,fields){
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView]
    const offset=bytes.byteOffset+end+8+(v.byteOffset??0)+(a.byteOffset??0)
    assert(v.buffer===0 && !a.sparse && !a.normalized)
    assert(!v.byteStride || v.byteStride===fields*type.BYTES_PER_ELEMENT)
    return new type(bytes.buffer,offset,a.count*fields)
  }
  const pigment=primitive.attributes._PIGMENT,index=primitive.indices
  assert.equal(doc.accessors[pigment].componentType,5126)
  assert.equal(doc.accessors[pigment].type,'VEC3')
  assert([5123,5125].includes(doc.accessors[index].componentType))
  const indices=array(index,doc.accessors[index].componentType===5123?Uint16Array:Uint32Array,1)
  return {indices,uv:array(pigment,Float32Array,3)}
}

// Clip a triangle at the shader's pigment threshold. Interpolate at the
// boundary because hair tips often have zero weight while their roots do not.
function clip(vertices){
  const out=[]
  let a=vertices.at(-1)
  for(const b of vertices){
    if((a.w>threshold)!==(b.w>threshold)){
      const t=(threshold-a.w)/(b.w-a.w)
      out.push({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)})
    }
    if(b.w>threshold)out.push(b)
    a=b
  }
  return out
}

// Intersect every edge with the entire pixel row. This conservatively covers
// thin whisker-like slivers and triangles whose three UVs coincide.
function raster(poly,mask){
  const ys=poly.map(p=>p.y)
  const first=Math.max(0,Math.floor(Math.min(...ys))),last=Math.min(height-1,Math.floor(Math.max(...ys)))
  for(let y=first;y<=last;y++){
    let left=Infinity,right=-Infinity,a=poly.at(-1)
    for(const b of poly){
      if(a.y>=y && a.y<=y+1){left=Math.min(left,a.x);right=Math.max(right,a.x)}
      if(a.y!==b.y){
        for(const edge of [y,y+1]){
          const t=(edge-a.y)/(b.y-a.y)
          if(t>=0 && t<=1){
            const x=a.x+(b.x-a.x)*t
            left=Math.min(left,x);right=Math.max(right,x)
          }
        }
      }
      a=b
    }
    if(left<=right)mask.fill(1,y*width+Math.max(0,Math.floor(left)),y*width+Math.min(width,Math.floor(right)+1))
  }
}

function coverage({indices,uv}){
  const coat=new Uint8Array(size),bridges=new Uint8Array(size)
  let active=0,spanning=0
  const vertex=i=>({x:uv[3*i]*width,y:(1-uv[3*i+1])*height,w:uv[3*i+2]})
  for(let t=0;t<indices.length;t+=3){
    const tri=[vertex(indices[t]),vertex(indices[t+1]),vertex(indices[t+2])]
    const poly=clip(tri)
    if(!poly.length)continue
    active++
    // The profile and frontal projections are disjoint. A few triangles
    // straddle their boundary. Their interpolated UVs cross printed notes.
    // Treat these as a separate footprint, never as a stripe of source art.
    const bridge=tri.some(p=>p.x<630) && tri.some(p=>p.x>=630)
    if(bridge)spanning++
    raster(poly,bridge?bridges:coat)
  }
  assert(active>0,'No visible coat UVs')
  return {coat,bridges,active,spanning}
}

// Average the highly minified seams to a single neutral background. A distant
// mip can still see similar luminance, without publishing any extra outlines.
function neutral(rgb,{coat,bridges}){
  const sum=[0,0,0]
  let count=0
  for(let i=0;i<size;i++)if(bridges[i] && !coat[i]){
    for(let c=0;c<3;c++)sum[c]+=rgb[3*i+c]
    count++
  }
  return Buffer.from(count?sum.map(n=>Math.round(n/count)):[235,218,196])
}

function paint(rgb,coverage){
  const {coat}=coverage
  const fill=neutral(rgb,coverage)
  const out=Buffer.alloc(size*3,fill)
  const queue=new Uint32Array(size)
  let start=0,end=0
  for(let i=0;i<size;i++)if(coat[i])queue[end++]=i
  // One pixel for actual bilinear taps. Further mip padding extends valid
  // colors outwards, instead of dilating the private source itself.
  let copied=0
  for(let layer=0;layer<=halo;layer++){
    const stop=end
    for(;start<stop;start++){
      const i=queue[start],x=i%width,y=Math.floor(i/width)
      if(layer<2){
        assert((x>=190 && x<=545 && y>=180 && y<=335) ||
               (x>=705 && x<=1080 && y>=560 && y<=958),
               'UVs left reviewed coat regions. Inspect the new projection before exporting.')
        out.set(rgb.subarray(3*i,3*i+3),3*i)
        copied++
      }
      if(layer===halo)continue
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const j=i+dy*width+dx
        if(coat[j])continue
        coat[j]=1
        queue[end++]=j
        if(layer>0)out.set(out.subarray(3*i,3*i+3),3*j)
      }
    }
  }
  return {out,copied,padded:end}
}

const mask=coverage(geometry(readFileSync(resolve(dir,'hummer-coat.glb'))))
const {data,info}=await sharp(source).toColourspace('srgb').removeAlpha().raw().toBuffer({resolveWithObject:true})
assert.deepEqual([info.width,info.height,info.channels],[width,height,3])
const {out,copied,padded}=paint(data,mask)
const encoded=await sharp(out,{raw:{width,height,channels:3}}).webp({lossless:true,effort:6}).toBuffer()
const decoded=await sharp(encoded).raw().toBuffer()
assert(out.equals(decoded),'Expected a lossless RGB atlas')
const temp=target+'.'+process.pid+'.tmp'
try{writeFileSync(temp,encoded);renameSync(temp,target)}finally{rmSync(temp,{force:true})}
console.log('Coat atlas',{active:mask.active,bridges:mask.spanning,copied,padded,bytes:encoded.length})
