// Narrow adapter for the tightly packed, single-mesh exports in game.py.
// A pass can change float values, never topology or joint ordering.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'

export function smooth(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
export const bell=(d,r)=>Math.exp(-(d*d)/(r*r))

export function openCoat(input,stage,previous){
  const bytes=readFileSync(input)
  assert.equal(bytes.readUInt32LE(0),0x46546c67)
  assert.equal(bytes.readUInt32LE(4),2)
  assert.equal(bytes.readUInt32LE(8),bytes.length)
  const end=20+bytes.readUInt32LE(12)
  assert.equal(bytes.readUInt32LE(16),0x4e4f534a)
  assert.equal(bytes.readUInt32LE(end+4),0x004e4942)
  const doc=JSON.parse(bytes.subarray(20,end)),data=bytes.subarray(end+8)
  assert.equal(bytes.readUInt32LE(end),data.length)
  assert(!doc.asset.extras?.[stage],stage+' already applied')
  if(previous)assert(doc.asset.extras?.[previous],previous+' must be applied before '+stage)
  assert.equal(doc.meshes.length,1)
  assert.equal(doc.meshes[0].primitives.length,1)
  const prim=doc.meshes[0].primitives[0],a=prim.attributes
  function array(index){
    const attr=doc.accessors[index],v=doc.bufferViews[attr.bufferView]
    assert(!v.byteStride&&!attr.byteOffset&&!attr.sparse&&!v.buffer)
    const Type=({5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[attr.componentType]
    const size=({SCALAR:1,VEC3:3,VEC4:4,MAT4:16})[attr.type]
    assert(size&&Type)
    assert.equal(v.byteLength,attr.count*size*Type.BYTES_PER_ELEMENT)
    return new Type(data.buffer,data.byteOffset+(v.byteOffset||0),attr.count*size)
  }
  const pos=array(a.POSITION),nor=array(a.NORMAL),wet=array(prim.targets[0].POSITION)
  const joints=array(a.JOINTS_0),weights=array(a.WEIGHTS_0)
  assert.equal(pos.length,wet.length)
  assert.equal(nor.length,pos.length)
  function save(output){
    for(const [key,values] of [[a.POSITION,pos],[prim.targets[0].POSITION,wet]]){
      const box=doc.accessors[key]
      box.min=[Infinity,Infinity,Infinity];box.max=[-Infinity,-Infinity,-Infinity]
      for(let j=0;j<values.length;j++){
        assert(Number.isFinite(values[j])&&Number.isFinite(nor[j]))
        box.min[j%3]=Math.min(box.min[j%3],values[j])
        box.max[j%3]=Math.max(box.max[j%3],values[j])
      }
    }
    doc.asset.extras={...doc.asset.extras,[stage]:1}
    const meta=Buffer.from(JSON.stringify(doc))
    const pad=Buffer.alloc((4-meta.length%4)%4,32)
    const blob=Buffer.concat([bytes.subarray(0,20),meta,pad,bytes.subarray(end)])
    blob.writeUInt32LE(blob.length,8);blob.writeUInt32LE(meta.length+pad.length,12)
    writeFileSync(output,blob)
  }
  return {doc,prim,a,pos,nor,wet,joints,weights,array,save}
}
