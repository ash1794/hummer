import {Quaternion,Vector3} from 'three'
import {rollAngle} from './articulation.js'
import {fieldRadius} from './layout.js'

const {cos,sin,hypot,min,max,abs}=Math
const up=new Vector3(0,1,0)
const restStart=2.463,restEnd=2.952
const peak=rollAngle(restStart),returnPeak=rollAngle(restEnd)

// A little purchase is lost on the grassy bank. The two long sweeps of
// the existing roll carry him downhill. He stays put during the belly rub.
export function fieldRoll(root,terrain){
  const p=root.position,{x,z}=p,r=fieldRadius(x,z)
  if(terrain.indoor||r<=.8||r>=1||abs(p.y-terrain.base(x,z))>.002)return null
  const base=terrain.base
  const downhillX=()=>(base(p.x-.1,p.z)-base(p.x+.1,p.z))/.2
  const downhillZ=()=>(base(p.x,p.z-.1)-base(p.x,p.z+.1))/.2
  const dx=downhillX(),dz=downhillZ()
  const grade=hypot(dx,dz)
  if(grade<.074)return null
  const yaw=root.rotation.y,across=(dx*cos(yaw)-dz*sin(yaw))/grade
  const strength=min(1,(grade-.074)/.2)
  const travel=root.scale.x*(.53+1.23*across*across)*strength
  const u=travel*dx/grade,v=travel*dz/grade
  // Check the swept area, including the outstretched tail. A blocked
  // bank keeps the ordinary roll without adding a collision impulse.
  const pad=2.9*root.scale.x
  const left=min(x,x+u)-pad,right=max(x,x+u)+pad,front=min(z,z+v)-pad,back=max(z,z+v)+pad
  for(const b of terrain.region(left,front,right,back))
    if(b.left<right&&b.right>left&&b.front<back&&b.back>front)return null
  const normal=new Vector3(),incline=new Quaternion(),shadow=new Quaternion()
  // He tips toward local negative X first. Moving the root more on the
  // uphill stroke keeps the centre of his body travelling downhill.
  const first=.5+.335*across
  let along=0
  function advance(t,state){
    const out=rollAngle(min(t,restStart))/peak
    const unwind=1-rollAngle(max(t,restEnd))/returnPeak
    const target=min(1,max(along,first*out+(1-first)*unwind))
    p.x+=u*(target-along)
    p.z+=v*(target-along)
    along=target
    state.floor=p.y=base(p.x,p.z)
  }
  function align(roll,heading){
    const c=cos(heading),s=sin(heading),gx=downhillX(),gz=downhillZ()
    shadow.setFromUnitVectors(up,normal.set(gx,1,gz).normalize())
    const a=c*gx-s*gz,b=s*gx+c*gz
    normal.set(a*roll,1,b*roll).normalize()
    incline.setFromUnitVectors(up,normal)
    // While the paws still support the body, only part of the grade
    // tilts the trunk. Pass the remaining slope to its contact solver.
    const residual=(1-roll)/(1+roll*(gx*gx+gz*gz))
    return normal.set(a*residual,1,b*residual)
  }
  return {advance,align,incline,shadow}
}
