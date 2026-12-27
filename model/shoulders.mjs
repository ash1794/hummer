// Bind-space support for the forelegs and the skin sliding over the
// shoulder. Run after combing so every root retains the same groom.
import {smooth} from './coat-file.mjs'
import assert from 'node:assert/strict'

export function shoulders({doc,prim,a,pos,joints,weights,array}){
  const surface=array(a._SURFACE),index=array(prim.indices)
  const protectedJoint=doc.skins[0].joints.map(j=>/^(Head|Jaw|Eye|Ear|Tail|Thigh|Heel|Paw)/.test(doc.nodes[j].name))
  const skin=[]
  function source(i){
    const influences=[]
    for(let k=4*i;k<4*i+4;k++)if(weights[k]){
      if(protectedJoint[joints[k]])return null
      influences.push([joints[k],weights[k]])
    }
    return influences
  }
  // Take the samples before editing anything. Keep the throat-to-head
  // seam, paws, waist and rump outside the correction.
  for(let i=0;i<surface.length;i++){
    if(surface[i]>.95||pos[3*i+1]<.14||pos[3*i+1]>1.15||pos[3*i+2]<.01)continue
    const [x,y,z]=pos.slice(3*i,3*i+3),influences=source(i)
    if(influences)skin.push({i,x,y,z,influences})
  }
  function fit(x,y,z,ids,original){
    const fade=smooth(.28,.416,y)*smooth(1.04,.886,y)*smooth(.127,.248,z)
    if(!fade)return
    original??=source(ids[0])
    if(!original)return
    const blade=smooth(.601,.744,y),radius=.069+.014*blade
    const bucket=new Map()
    let sum=0
    for(const p of skin){
      const r2=(x-p.x)**2+(y-p.y)**2+(z-p.z)**2
      if(r2>7*radius*radius)continue
      const w=Math.exp(-r2/(radius*radius))
      for(const [id,m] of p.influences)bucket.set(id,(bucket.get(id)||0)+w*m)
      sum+=w
    }
    if(!sum)return
    const result=Array.from(bucket,([id,m])=>[id,fade*m/sum])
    for(const [id,m] of original){
      const entry=result.find(a=>a[0]===id)
      if(entry)entry[1]+=(1-fade)*m
      else result.push([id,(1-fade)*m])
    }
    result.sort((a,b)=>b[1]-a[1])
    // A hard cut to four bones can suddenly lose all support from the
    // ribs. Fade the smallest contribution as two joints exchange rank.
    const cutoff=(result[4]?.[1]??0)*(.48+.52*blade)
    let mass=0
    for(const part of result.slice(0,4)){part[1]-=cutoff;mass+=part[1]}
    assert(mass>0)
    let total=255
    for(let k=3;k>=0;k--){
      const value=k===0?total:Math.round(255*(result[k]?.[1]||0)/mass)
      total-=value
      for(const id of ids){
        weights[id*4+k]=value
        joints[id*4+k]=value?result[k][0]:0
      }
    }
  }
  for(const p of skin)fit(p.x,p.y,p.z,[p.i],p.influences)
  // A strip must remain one lock through the full elbow flexion.
  for(let i=0;i<index.length;i+=3){
    const l=index[i],r=index[i+1],m=index[i+2]
    if(surface[l]<.95)continue
    const bent=surface[m]<1.28
    const ids=bent?[l,r,m,index[i+4],index[i+8]]:[l,r,m]
    const at=k=>.5*(pos[3*l+k]+pos[3*r+k])
    fit(at(0),at(1),at(2),ids)
    if(bent)i+=6
  }
}
