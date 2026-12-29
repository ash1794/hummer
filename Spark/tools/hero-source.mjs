// Reader for v3 of Unity/Export/hero-source.mjs. Keep the same 116 joints,
// independent inverse binds, hinge correction and second-difference pose data.
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {Matrix4,Quaternion,Vector3} from 'three'
export function decode(file) {
  const data=gunzipSync(readFileSync(file))
  let at=0
  const read=n=>{assert(n>=0&&at+n<=data.length);at+=n;return data.subarray(at-n,at)}
  const int=()=>read(4).readInt32LE(), float=()=>read(4).readFloatLE()
  const str=()=>read(int()).toString(), floats=n=>Array.from({length:n},float)
  assert.equal(int(),0x524d5548); assert.equal(int(),3)
  const count=int(), tail=int(), scale=float()
  assert.equal(count,116)
  const bones=Array.from({length:count},()=>({name:str(),parent:int()}))
  assert.equal(bones[tail+28].name,'Tail 28')
  const lids=new Map()
  for(let i=0;i<2;i++){
    const index=int(), rotation=new Quaternion(...floats(4)).normalize(),stretch=new Vector3(...floats(3))
    assert.equal(bones[index].name,'Lid')
    const correction=new Matrix4().compose(new Vector3(),rotation,stretch).multiply(new Matrix4().makeRotationZ(-Math.PI/4)).invert()
    lids.set(index,{rotation,stretch,correction})
  }
  const pigment=read(int())
  const maps=[0,1].map(()=>{const w=int(),h=int();return {w,h,pixels:read(w*h)}})
  const meshes=[0,1,2].map(kind=>{
    assert.equal(int(),kind)
    const n=int(), length=int()
    const binds=bones.map((_,i)=>{
      const m=new Matrix4().fromArray(floats(16))
      if(lids.has(i))m.premultiply(lids.get(i).correction)
      return m
    })
    const stride=kind?7:10, fields=new Float32Array(stride*n), bytes=new Uint8Array(fields.buffer)
    for(let lane=0;lane<4*stride;lane++){
      const delta=read(n)
      let value=0
      for(let i=0;i<n;i++)bytes[lane+i*4*stride]=value+=delta[i]
    }
    const step=[11,19,12][kind], tags=read(step*n)
    const idx=new Uint32Array(length)
    const lo=read(length),mid=read(length),hi=read(length)
    let v=0
    for(let i=0;i<length;i++){
      const code=lo[i]+256*mid[i]+65536*hi[i]
      v+=(code>>>1)^-(code&1)
      assert(v>=0&&v<n)
      idx[i+[0,1,-1][i%3]]=v
    }
    return {kind,n,binds,fields,stride,tags,step,idx}
  })
  const width=(count+1)*10+8
  const clips=Array.from({length:int()},()=>{
    const name=str(),duration=float(),loop=float(),n=int(),range=floats(width*2)
    const rows=Array.from({length:n},()=>new Float32Array(width))
    for(let k=0;k<width;k++){
      const low=range[k*2],step=range[k*2+1]
      const lo=step&&read(n),hi=step&&read(n)
      let p=0,old=0
      for(let j=0;j<n;j++){
        const code=step?lo[j]+256*hi[j]:0
        const q=(2*p-old+((code>>>1)^-(code&1)))&65535
        rows[j][k]=low+Math.fround(q*step);old=p;p=q
      }
    }
    return {name,duration,loop,n,rows}
  })
  assert.equal(int(),0x21444e45); assert.equal(at,data.length)
  return {bones,scale,lids,pigment,maps,meshes,clips}
}
