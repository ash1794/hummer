// The seven static stages are never visible at once. Keep one asset reference,
// one buffer pool and a shared set of texture mips across the whole campus.
// There are no changes to site coordinates, materials, walls or contact geometry.
import {readFileSync as read} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import sharp from 'sharp'

const digest=data=>createHash('sha256').update(data).digest('hex')
export async function areas(folder,names,encode){
  const doc={asset:{version:'2.0',generator:'Hummer on Campus'},scene:0,
    scenes:[{name:'Campus collection',nodes:[]}],nodes:[],meshes:[],accessors:[],
    materials:[],samplers:[],textures:[],images:[],bufferViews:[],buffers:[]}
  const chunks=[],images=new Map(),views=new Map(),attributes=new Map()
  let size=0,original=0,fitted=0
  function view(raw,target){
    const key=digest(raw)+'-'+target
    if(!views.has(key)){
      const id=doc.bufferViews.push({buffer:0,byteOffset:size,byteLength:raw.length,target})-1
      const padding=(-raw.length)&3
      chunks.push(raw,Buffer.alloc(padding))
      size+=raw.length+padding
      views.set(key,id)
    }
    return views.get(key)
  }
  for(const name of names){
    const raw=read(folder+name+'.glb')
    const end=20+raw.readUInt32LE(12)
    const data=JSON.parse(raw.subarray(20,end))
    const readView=i=>{
      const v=data.bufferViews[i],off=end+8+v.byteOffset
      assert(!v.byteStride)
      return raw.subarray(off,off+v.byteLength)
    }
    const imageIds=[]
    for(const [i,image] of data.images.entries()){
      const bytes=readView(image.bufferView)
      const texture=sharp(bytes)
      const {width:w,height:h,hasAlpha}=await texture.metadata()
      original+=w*h
      const mat=data.materials.find(m=>data.textures[m.pbrMetallicRoughness.baseColorTexture?.index]?.source===i)
      const sign=w/h>3.6
      const side=sign?384:name==='Campus'?(mat?.name==='Pavement'?1024:512):384
      const factor=Math.min(side/Math.max(w,h),1)
      const width=Math.round(factor*w),height=Math.round(factor*h)
      const key=digest(bytes)+':'+width+'x'+height
      if(!images.has(key)){
        const bake=texture.resize(width,height,{fit:'fill',kernel:'lanczos3'})
        const masked=mat?.alphaMode==='MASK'||mat?.alphaMode==='BLEND'
        const png=masked||sign||hasAlpha&&w*h<160000
        const result=await (png?bake.png({compressionLevel:9}):bake.removeAlpha().jpeg({quality:89,chromaSubsampling:'4:4:4'})).toBuffer()
        images.set(key,doc.images.push({bufferView:view(result),mimeType:png?'image/png':'image/jpeg'})-1)
        fitted+=width*height
      }
      imageIds[i]=images.get(key)
    }
    const mats=doc.materials.length,tex=doc.textures.length,samplers=doc.samplers.length
    doc.samplers.push(...data.samplers)
    for(const t of data.textures)doc.textures.push({...t,sampler:samplers+t.sampler,source:imageIds[t.source]})
    for(const m of data.materials){
      const ref=m.pbrMetallicRoughness.baseColorTexture
      if(ref)ref.index+=tex
      doc.materials.push(m)
    }
    const ids=data.accessors.map(a=>{
      const v=data.bufferViews[a.bufferView]
      const bufferView=view(readView(a.bufferView),v.target)
      const record={...a,bufferView},key=JSON.stringify(record)
      if(!attributes.has(key))attributes.set(key,doc.accessors.push(record)-1)
      return attributes.get(key)
    })
    const parent={name:'Area_'+name.replace('Room-',''),children:[]}
    doc.scenes[0].nodes.push(doc.nodes.push(parent)-1)
    for(const i of data.scenes[0].nodes){
      const n=data.nodes[i],mesh=data.meshes[n.mesh]
      assert(!n.children && mesh)
      for(const p of mesh.primitives){
        for (const k in p.attributes)p.attributes[k]=ids[p.attributes[k]]
        p.indices=ids[p.indices]
        p.material+=mats
      }
      parent.children.push(doc.nodes.push({...n,mesh:doc.meshes.push(mesh)-1})-1)
    }
  }
  doc.buffers=[{byteLength:size}]
  console.log('Area maps, source '+(original/1e6).toFixed(2)+' MP, compiled '+(fitted/1e6).toFixed(2)+' MP')
  return encode(doc,Buffer.concat(chunks))
}
