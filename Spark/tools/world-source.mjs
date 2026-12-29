// Decode the same HUC3 records as CampusWorld.cs. Keep the decompressed size
// bounded even if input is stale, and refuse a different schema.
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'

export const resources = new URL('../../Unity/Assets/Hummer/Generated/Resources/',import.meta.url)
export function readArea(name) {
  const bytes=gunzipSync(readFileSync(new URL(name+'.bytes',resources)), {maxOutputLength:256*1024*1024})
  let offset=0
  function int(){ const n=bytes.readInt32LE(offset);offset+=4;return n }
  function take(n){ assert(n>=0 && offset+n<=bytes.length);offset+=n;return bytes.subarray(offset-n,offset) }
  function array(Type,n){
    const data=take(n*Type.BYTES_PER_ELEMENT)
    return new Type(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength))
  }
  const floats=n=>array(Float32Array,n),blob=()=>take(int()),list=fn=>Array.from({length:int()},fn)
  assert.equal(int(),0x33435548)
  const textures=list(()=>{
    const flags=int(),width=int(),height=int(),data=blob()
    if(flags&64) return {flags,width:int(),height:int(),data:blob()}
    return {flags,width,height,data}
  })
  const materials=list(()=>{
    const kind=int(),flags=int(),[r,g,b,a,er,eg,eb,cutoff,roughness,range]=floats(10)
    const maps=Object.fromEntries(list(()=>[blob().toString(),int()]))
    const streets=kind===2?list(()=>floats(8)):[]
    if(kind===5)take(32)
    return {kind,flags,tint:[r,g,b,a],glow:[er,eg,eb],cutoff,roughness,range,maps,streets}
  })
  const rows=list(()=>{
    const name=blob().toString(),mat=int(),flags=int(),grass=int(),n=int(),j=int()
    const position=floats(n*3),normal=floats(n*3),color=flags&4?floats(n*4):null
    const uv=flags&8?floats(n*2):null,detail=flags&16?floats(n*4):null
    const index=array(flags&32?Uint32Array:Uint16Array,j)
    const sites=list(()=>floats(18))
    return {name,mat,flags,grass,n,position,normal,color,uv,detail,index,sites}
  })
  const grassCells=int()
  for(let i=0;i<grassCells;i++){take(8);take(196+8*int())}
  assert.equal(int(),0x21444e45);assert.equal(offset,bytes.length)
  return {materials,textures,rows,grassCells}
}
