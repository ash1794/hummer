// Attach the groom to the finished skin, after haunch and shoulder fitting.
// The seven doubles per lock stay in the bake folder and never ship.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

export function anchorLocks({doc,prim,a,pos,joints,weights,array},path){
  const data=readFileSync(path),records=new Map()
  assert.equal(data.byteLength%(7*8),0)
  const table=new Float64Array(data.buffer,data.byteOffset,data.byteLength/8)
  for(let i=0;i<table.length;i+=7)records.set(table[i],table.subarray(i+1,i+7))
  assert.equal(records.size,table.length/7)

  // Each limb is a contiguous chain, with three extra joints per segment.
  // Prefer merging neighbours on one chain over losing a whole leg's
  // contribution at the shoulder or hip when four joint slots are full.
  const limb=[]
  let chain=-1
  doc.skins[0].joints.forEach((node,i)=>{
    const name=doc.nodes[node].name
    if(/^(Thigh|Shoulder)_/.test(name))chain=i
    limb.push(chain)
    if(/^Paw_/.test(name))chain=-1
  })
  const rank=(a,b)=>b[1]-a[1]||a[0]-b[0]
  function pack(parts){
    const slots=[...parts].sort(rank)
    while(slots.length>4){
      let best=Infinity,from,to
      for(let i=1;i<slots.length;i++)for(let j=0;j<i;j++){
        const [u,m]=slots[i],v=slots[j][0]
        const cost=limb[u]!==limb[v]?1:limb[u]===-1?.5:Math.min(1,Math.abs(u-v)/3)
        if(m*cost<best){best=m*cost;from=i;to=j}
      }
      const [u,m]=slots.splice(from,1)[0]
      if(limb[u]===limb[slots[to][0]]){
        if(limb[u]!==-1)slots[to][1]+=m
        else{
          const body=slots.filter(([b])=>limb[b]===-1)
          const total=body.reduce((s,[,w])=>s+w,0)
          for(const slot of body)slot[1]*=1+m/total
        }
      }
      slots.sort(rank)
    }
    return slots
  }

  const f=array(prim.indices),surface=array(a._SURFACE)
  for(let k=0;k<f.length;k+=3){
    const l=f[k],r=f[k+1],m=f[k+2]
    if(surface[l]<.95)continue
    const strip=surface[m]<1.28
    const ids=strip?[l,r,m,f[k+4],f[k+8]]:[l,r,m]
    if(strip)k+=6
    const row=records.get(l),parts=new Map()
    assert(records.delete(l),'Missing coat anchor')
    // Check the sampled position against the root rail after sculpting,
    // allowing for the deliberate inset and the local contour adjustment.
    const offset=[0,1,2].map(d=>(pos[3*l+d]+pos[3*r+d])*.5)
    for(let t=0;t<3;t++){
      const src=row[t],fraction=row[t+3]
      assert(Number.isInteger(src)&&surface[src]<.95&&fraction>=0&&fraction<=1)
      for(let d=0;d<3;d++)offset[d]-=fraction*pos[3*src+d]
      for(let j=4*src;j<4*src+4;j++)if(weights[j]&&fraction){
        const b=joints[j]
        parts.set(b,(parts.get(b)||0)+fraction*weights[j])
      }
    }
    assert(Math.abs(row[3]+row[4]+row[5]-1)<1e-6&&Math.hypot(...offset)<.012,'Stale coat anchor')
    const slots=pack(parts),mass=slots.reduce((s,[,w])=>s+w,0)
    let residual=255
    for(let j=3;j>=0;j--){
      const q=j===0?residual:Math.round(255*(slots[j]?.[1]||0)/mass)
      residual-=q
      for(const id of ids){
        joints[id*4+j]=q?slots[j][0]:0
        weights[id*4+j]=q
      }
    }
  }
  assert.equal(records.size,0,'Unused coat anchors')
}
