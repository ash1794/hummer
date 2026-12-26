import {Vector3,Quaternion,Color} from 'three'
import {actions,washPasses} from './actions.js'

const {sin,cos,max,min,PI}=Math
const V=Vector3
const clamp=x=>max(0,min(1,x))
const smooth=x=>(x=clamp(x),x*x*(3-2*x))
const ramp=(t,a,b)=>smooth((t-a)/(b-a))
const pulse=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d))

// A forepaw wash has two different passes over the face. The second
// barely reaches the ear and finishes with small, quick strokes. Automatic
// grooming alternates sides, then moves on to the bib and the flanks.
export const washDuration=actions.groom.duration
const wet=[.661,1.18,2.856,3.36,3.97,5.67,6.115]
const clean=[.852,1.363,1.882,2.55,3.103,4.236,4.81,5.417,6.12]
export function groomingAt(age,weight,out,side=1,variant=0){
  const phase=(Math.floor(age/washDuration)+variant)%washPasses
  const t=age%washDuration
  const dir=phase%2===1?-side:side
  const face=phase<2
  const hold=face?weight*pulse(t,.155,.63,6.375,6.893):0
  const sweep=hold*(pulse(t,1.58,1.936,2.481,2.783)+pulse(t,4.338,4.658,5.109,5.476))
  const duck=hold*(pulse(t,1.513,1.932,2.283,2.759)+.85*pulse(t,4.276,4.617,4.939,5.366))
  const rub=hold*(pulse(t,1.71,2.038,2.142,2.634)+.78*pulse(t,4.464,4.745,4.866,5.251))
  const ear=hold*(pulse(t,1.87,2.022,2.23,2.406)+.56*pulse(t,4.606,4.76,4.896,5.113))
  const release=hold*(pulse(t,2.29,2.452,2.463,2.692)+pulse(t,4.957,5.125,5.158,5.395))
  let tongue=0,nod=0,stroke=0
  for(const start of face?wet:clean){
    const offset=t-start
    const tr=weight*pulse(offset,-.058,.077,.173,.277)
    tongue+=tr
    nod+=weight*pulse(offset,-.169,.029,.136,.366)
    stroke+=tr*ramp(offset,-.027,.247)
  }
  out.side=dir
  out.face=face?weight*pulse(t,0,.5,6.69,washDuration):0
  out.chest=phase===2?weight*pulse(t,.14,.777,6.42,7.038):0
  out.flank=phase===3?weight*pulse(t,.27,.843,6.366,6.918):0
  out.shift=weight*pulse(t,3.17,3.97,6.343,6.864)
  out.hold=hold
  out.curl=rub
  out.nod=nod
  out.duck=duck
  out.wipe=sweep
  out.tongue=tongue
  out.stroke=stroke
  out.fold=ear-.173*release
  out.forward=sweep*(t<3.3?ramp(t,1.99,2.595):ramp(t,4.739,5.218))
  out.blink=clamp(.35*hold+.8*nod+.92*duck+.49*sweep+.23*(out.chest+out.flank))
  return out
}

const rollKeys=[
  [0,0],[.34,5],[.49,18],[.725,77],[.936,99],[1.33,106],[1.91,184],
  [2.191,238],[2.463,246],[2.714,238],[2.952,247],[3.377,190],
  [3.842,105],[4.271,87],[4.52,72],[4.941,12],[actions.roll.duration,0]
]
// Tangents stop where the direction changes. Between those points the
// angular speed carries through an entire weight transfer.
export function rollAngle(t){
  if(t<=0||t>=actions.roll.duration)return 0
  let k=0
  while(rollKeys[k+1][0]<t)k++
  const a=rollKeys[k],b=rollKeys[k+1]
  const derivative=i=>{
    const before=rollKeys[i-1],after=rollKeys[i+1],v=rollKeys[i][1]
    return before&&after&&(v-before[1])*(after[1]-v)>0?(after[1]-before[1])/(after[0]-before[0]):0
  }
  const h=b[0]-a[0],x=(t-a[0])/h
  return (a[1]+(b[1]-a[1])*x*x*(3-2*x)+x*(1-x)*h*((1-x)*derivative(k)-x*derivative(k+1)))*PI/180
}

export function stretchAt(t,out){
  // Set the paws first, then sink through the shoulder blades. The
  // second exhale is slower. Hips fold under before he raises his chin.
  out.left=pulse(t,.552,1.606,5.894,6.819)
  out.right=pulse(t,1.126,2.03,6.279,7.213)
  out.drop=pulse(t,.986,2.56,5.934,7.389)
  out.press=.82*pulse(t,2.355,3.157,3.32,3.969)+pulse(t,4.253,5.215,5.483,6.241)
  out.kneadL=pulse(t,2.11,2.431,2.511,2.953)+.54*pulse(t,4.23,4.535,4.62,5.041)
  out.kneadR=pulse(t,2.682,3.065,3.242,3.664)+.83*pulse(t,4.786,5.143,5.239,5.786)
  out.head=pulse(t,1.16,2.611,6.636,8.367)
  out.hips=pulse(t,.826,1.861,5.886,7.69)
  out.settle=pulse(t,6.418,7.785,8.073,actions.stretch.duration)
  out.eyes=clamp(.72*pulse(t,.094,.417,.529,1.057)+.98*pulse(t,1.83,2.56,3.61,4.15)
    +.91*pulse(t,4.47,5.071,5.947,6.661)+.72*pulse(t,7.368,7.943,8.101,8.564))
  return out
}

export function secondaryRig(api,head,ears,hero){
  const {joint,part,vert,bridge,ring}=api
  const nape=joint('Nape')
  const throat=joint('Lower neck')
  const chest=joint('Ribcage')
  const loin=joint('Lumbar')
  const blades=[joint('Scapula R'),joint('Scapula L')]
  const tips=ears.map((ear,i)=>joint('Pinna '+(i?'L':'R'),ear))
  const tongue=[0,1,2,3].map(i=>joint('Tongue '+i,head))
  const p=new V(),q=new V(),delta=new V()
  const spin=new Quaternion(),axis=new V(1,0,0)
  part('tongue')
  let last
  const segments=hero?19:7
  for(let i=0;i<=segments;i++){
    const t=i/segments
    const radius=Math.sqrt(max(.0001,1-clamp((t-.685)/.315)**2))
    const w=radius*(.0158+.013*sin(1.94*t)),h=radius*(.0081-.0028*t)
    const row=ring(hero?24:10,a=>{
      const x=sin(a),y=cos(a)
      const fold=y*.0017*Math.exp(-64*x*x)
      const pos=new V(x*w,h*y-fold+.0035*x*x,.00001)
      const n=new V(x*.39,y,.6*ramp(t,.79,1)).normalize()
      const c=new Color(0xb94b65).lerp(new Color(0xf69298),.26+.59*t+.16*y)
      return vert(tongue[0].index+t*3,pos,n,c,.13)
    })
    if(last)bridge(last,row)
    last=row
  }

  // Ear positions in the detail mesh are already relative to the ear
  // root. Rotate about an interior pivot and transfer only the upper rim.
  function bind(mesh){
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes
    for(let i=0;i<position.count;i++){
      const original=skinIndex.getX(i)
      const k=original===ears[0].index?0:original===ears[1].index?1:-1
      if(k===-1)continue
      const w=ramp(position.getY(i),.044,.176)
      skinIndex.setY(i,tips[k].index)
      skinWeight.setX(i,1-w)
      skinWeight.setY(i,w)
    }
    skinWeight.needsUpdate=skinIndex.needsUpdate=true
  }
  function neckAt(bone,along,turn,curve,shoulder,skull,base){
    bone.position.copy(shoulder).lerp(skull.position,along)
    const arch=4*along*(1-along)
    bone.position.y+=arch*curve
    bone.position.z-=.016*arch
    bone.position.x-=turn*arch*.033
    bone.quaternion.copy(base.quaternion).slerp(skull.quaternion,along*along*.83)
    bone.scale.set(1,1,1)
  }
  function spineAt(bone,s,hip,shoulder,spine,arc,sway){
    const f=4*s*(1-s)
    bone.position.copy(hip).lerp(shoulder,s)
    bone.position.y+=arc*f
    bone.position.x+=sway*f
    bone.quaternion.copy(spine.quaternion).multiply(spin.setFromAxisAngle(axis,(s-.5)*arc*2.8))
    bone.scale.set(spine.scale.x,spine.scale.y,spine.scale.z)
  }
  function pose(hip,shoulder,neck,body,limbs,wash,turn,arch,sit,down,step,aerial,call,time){
    const curve=.016+.022*sit+.042*wash.duck+.021*wash.nod+.032*down
    neckAt(nape,.766,turn,curve,shoulder,head,neck)
    neckAt(throat,.287,turn,curve*.78,shoulder,head,neck)
    const ridge=.026*sit-.011*step+.019*aerial+.035*wash.duck+.061*arch
    spineAt(loin,.344,hip,shoulder,body,ridge,-.036*turn)
    spineAt(chest,.73,hip,shoulder,body,ridge*.58,.008*turn)
    for(let k=0;k<2;k++){
      const dir=k?1:-1
      const limb=limbs[2+k]
      const reach=max(-1,min(1,(limb.paw.position.z-shoulder.z-.048)*2.7))
      const lift=clamp(limb.paw.position.y*4)
      // Scapula motion is coordinated with the swinging forepaw.
      const blade=blades[k]
      blade.position.copy(shoulder)
      p.set(dir*(.122+.013*lift),.11+(.027+.023*step)*lift+.013*reach,-.041+(.051+.057*step)*reach)
      p.applyQuaternion(body.quaternion)
      blade.position.add(p)
      blade.quaternion.copy(body.quaternion).multiply(spin.setFromAxisAngle(axis,-(.148+.087*step)*reach))
      const tip=tips[k]
      const fold=(dir===wash.side?wash.fold:0)+(wash.flatten||0)
      tip.rotation.set(-.79*fold,.39*fold,-dir*.42*fold)
      q.set(dir*.022,.074,.008)
      tip.position.copy(q).sub(delta.copy(q).applyQuaternion(tip.quaternion))
    }
    for(let i=0;i<tongue.length;i++){
      const link=tongue[i],s=i/3,tr=wash.tongue
      const extrude=tr+.078*call
      const length=extrude*(.09+.032*wash.stroke)
      const curve=extrude*(.035+.038*s)
      const z=.259+.064*clamp(tr*3.6+call*2.54)+s*length*(.876-.169*s)
      const y=-.185-.024*tr-.018*call-s*curve
      link.position.set(wash.side*(.012*tr+.013*s*tr),y,z)
      link.rotation.set(extrude*(.29+1.13*s),.084*tr*wash.side,.084*tr*sin(time*8)*wash.side)
      link.scale.setScalar(.001+.949*clamp(2.2*tr+.484*call))
    }
  }
  return {bind,pose}
}
