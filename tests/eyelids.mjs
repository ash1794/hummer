// Run in checks/ or tests/. Inspect the same packed geometry as the player.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'

const cat=await loadCharacter({staged:process.argv.includes('--staged')}),{root,body}=cat,detail=body.parent
const head=body.skeleton.bones.find(b=>b.name==='Head')
const pose={aim:new Vector3(0,1.2,100),feet:[0,0,0,0],blink:0}
for(let i=0;i<81;i++)cat.update(i/60,1/60,0,false,'',0,0,pose)

const parts=name=>detail.userData.parts.filter(p=>p.name===name)
function read(blink,side){
  pose.blink=blink
  cat.update(81/60,1/60,0,false,'',0,0,pose)
  root.updateMatrixWorld(true)
  const inverse=head.matrixWorld.clone().invert().multiply(detail.matrixWorld)
  function surface(p){
    const points=Array.from({length:p.vertexCount},(_,k)=>{
      const v=detail.getVertexPosition(p.vertexStart+k,new Vector3()).applyMatrix4(inverse)
      v.x=v.x*side-.113
      v.y-=.021
      v.z-=.212
      return v
    })
    const ix=detail.geometry.index
    const triangles=[]
    for(let i=p.start;i<p.start+p.count;i+=3)
      triangles.push([0,1,2].map(k=>ix.getX(i+k)-p.vertexStart))
    return {points,triangles}
  }
  const eye=side>0?1:0
  return [surface(parts('iris')[eye]),surface(parts('lid')[eye])]
}
// Slice the projected iris and eyelid triangles. Their coverage must meet
// continuously at the inner corner from either side of the nose.
function inspect(surfaces,yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const slices=Array.from({length:61},()=>[])
  for(const [kind,{points,triangles}] of surfaces.entries()){
    const transformed=points.map(p=>({x:p.x*c-p.z*s,y:p.y,z:p.z*c+p.x*s}))
    for(const tri of triangles) {
      const p=tri.map(i=>transformed[i])
      const min=Math.min(...p.map(v=>v.y)),max=Math.max(...p.map(v=>v.y))
      for(let k=0;k<slices.length;k++){
        const y=(k-33+.21)*.001
        if(y<min||y>=max)continue
        const cuts=[]
        for(let i=0;i<3;i++){
          const a=p[i],b=p[(i+1)%3]
          if((a.y>y)===(b.y>y))continue
          const t=(y-a.y)/(b.y-a.y)
          cuts.push([a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t])
        }
        cuts.sort((a,b)=>a[0]-b[0])
        const [[x,z],[end,depth]]=cuts
        if(end-x>1e-10)slices[k].push({x,z,end,depth,kind})
      }
    }
  }
  let gap=0,visible=0,columns=[]
  for(const row of slices){
    const spans=row.filter(p=>!p.kind)
    if(!spans.length)continue
    const inner=Math.min(...spans.map(p=>p.x))
    const margin=row.filter(p=>p.kind&&p.x<=inner)
    if(margin.length)gap=Math.max(gap,inner-Math.max(...margin.map(p=>p.end)))
    const depths=new Float64Array(161).fill(-Infinity),labels=new Uint8Array(depths.length)
    for(const p of row){
      const step=.00075
      for(let i=Math.max(0,Math.ceil(p.x/step)+80);i<depths.length&&(i-80)*step<=p.end;i++){
        const z=p.z+(p.depth-p.z)*((i-80)*step-p.x)/(p.end-p.x)
        if(z>depths[i]){depths[i]=z;labels[i]=p.kind?0:1}
      }
    }
    visible+=labels.reduce((a,b)=>a+b,0)
    if(labels[80])columns.push(slices.indexOf(row)-33)
  }
  return {gap,visible,columns:columns.length?[columns[0],columns.at(-1)]:[]}
}

const reports=[]
for(const side of [-1,1]){
  const open=read(0,side),half=read(.5,side),closed=read(1,side)
  const travel=Math.max(...open[0].points.map((v,i)=>v.distanceTo(half[0].points[i])))
  const front=inspect(open,0),partial=inspect(half,0)
  const angles=[0,.47,1.1,Math.PI/2]
  const gaps=angles.map(yaw=>inspect(open,yaw).gap)
  const leaks=angles.map(yaw=>inspect(closed,yaw).visible)
  const fraction=partial.visible/front.visible
  const upper=front.columns[1]-partial.columns[1],lower=partial.columns[0]-front.columns[0]
  const report={side,travel,gaps,leaks,fraction,upper,lower}
  reports.push(report)
  console.log(report)
}
for(const {travel,gaps,leaks,fraction,upper,lower} of reports){
  assert(Math.max(...gaps)<.00015,'Skin shows through between the iris and upper lid')
  assert(travel<.0005,'Blink deforms the iris')
  assert(upper>lower&&lower>0&&fraction>.28&&fraction<.66,'Lids should meet below centre')
  assert(Math.max(...leaks)<4,'Iris is exposed after the lids meet')
}
