import {Vector3,Quaternion,Color} from 'three'
import {actions} from './actions.js'
export {groomingAt,washDuration} from './grooming.js'

const {sin,cos,max,min,PI}=Math
const V=Vector3
const clamp=x=>max(0,min(1,x))
const smooth=x=>(x=clamp(x),x*x*(3-2*x))
const ramp=(t,a,b)=>smooth((t-a)/(b-a))
const pulse=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d))

// R retains its wire name. He folds onto the marked foreleg and stays
// on that flank until his chin lifts and he pushes back up.
const rollKeys=[
  [0,0],[.59,0],[.82,-10],[1.22,-59],[1.54,-78],[1.94,-84],
  [3.68,-84],[4.01,-74],[4.42,-30],[4.82,0],[actions.roll.duration,0]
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
  const segments=hero?19:7,sides=hero?24:10
  for(let i=0;i<=segments;i++){
    const t=i/segments
    const radius=Math.sqrt(max(.0001,1-clamp((t-.685)/.315)**2))
    const w=radius*(.0158+.013*sin(1.94*t)),h=radius*(.0081-.0028*t)
    const row=ring(sides,a=>{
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

  function bind(mesh){
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes
    if(hero){
      // Four controls carried by the skull. A cubic curve keeps the lip
      // and pad fixed while eliminating the two rigid hinges in profile.
      const {vertexStart}=mesh.userData.parts.find(p=>p.name==='tongue')
      const j=tongue[0].index
      for(let row=0;row<=segments;row++){
        const t=row/segments,u=1-t
        // Round cumulative weights so four UNorm8 components sum to one.
        const a=Math.round(255*u**3),b=Math.round(255*u*u*(1+2*t)),c=255-Math.round(255*t**3)
        for(let i=vertexStart+row*sides;i<vertexStart+(row+1)*sides;i++){
          skinIndex.setXYZW(i,j,j+1,j+2,j+3)
          skinWeight.setXYZW(i,a/255,(b-a)/255,(c-b)/255,(255-c)/255)
        }
      }
    }
    // Ear positions are already relative to the ear root. Rotate
    // about an interior pivot and transfer only the upper rim.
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
    const curve=.016+.022*sit+.042*wash.duck+.021*wash.nod+.032*down+.041*wash.flank+.029*wash.chest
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
      // The base stays inside the lower lip even at full reach. Carry
      // the first joint forward along the mouth before turning the
      // blade down. Leave the end joint on its measured paw contact.
      const opening=clamp(tr*3.6+call*2.54)
      const anchor=hero?opening*(1-s)*(1-s):0
      const z=.259+.064*opening+s*length*(.876-.169*s)-.042*anchor
      const y=-.185-.024*tr-.018*call-s*curve+.024*tr*anchor
      link.position.set(wash.side*(.012*tr+.013*s*tr),y,z)
      link.rotation.set(extrude*(.29+1.13*s),.084*tr*wash.side,.084*tr*sin(time*8)*wash.side)
      link.scale.setScalar(.001+.949*clamp(2.2*tr+.484*call))
      if(wash.face&&s&&tr){
        // With the jaw tipped down, reach along the paw, widen against
        // it, then draw the tip back. These axes are in head space.
        const load=wash.face*tr
        const draw=wash.face*wash.pull
        const curl=wash.face*wash.curl
        const reach=(.025*load-.056*draw)*s*s+.028*(draw+.65*curl)*s*(1-s)
        const lift=(.031*load+.003*draw)*s-.015*curl*s*s
        link.position.z+=1.11*reach-.76*lift
        link.position.y+=.83*reach+1.15*lift
        link.rotation.x+=s*(-.42*load+.86*draw+.34*curl)
        link.scale.x*=1+.147*load-.087*draw
      }
    }
  }
  return {bind,pose}
}
