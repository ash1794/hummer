import {Quaternion,Vector3} from 'three'
import {fieldRadius} from './layout.js'

const {cos,sin,hypot,abs}=Math
const up=new Vector3(0,1,0)

// Keep the resting cat where he was standing. Tilt the body and shadows
// onto the grass without adding travel to the motor or changing its floor.
export function fieldRoll(root,terrain){
  const p=root.position,{x,z}=p,r=fieldRadius(x,z)
  if(terrain.indoor||r<=.8||r>=1||abs(p.y-terrain.base(x,z))>.002)return null
  const base=terrain.base
  const gx=(base(x-.1,z)-base(x+.1,z))/.2,gz=(base(x,z-.1)-base(x,z+.1))/.2
  if(hypot(gx,gz)<.074)return null
  const pad=2.9*root.scale.x
  for(const b of terrain.region(x-pad,z-pad,x+pad,z+pad))
    if(b.left<x+pad&&b.right>x-pad&&b.front<z+pad&&b.back>z-pad)return null
  const normal=new Vector3(),incline=new Quaternion(),shadow=new Quaternion()
  shadow.setFromUnitVectors(up,normal.set(gx,1,gz).normalize())
  function align(roll,heading){
    const c=cos(heading),s=sin(heading)
    const a=c*gx-s*gz,b=s*gx+c*gz
    normal.set(a*roll,1,b*roll).normalize()
    incline.setFromUnitVectors(up,normal)
    // While the paws still support the body, only part of the grade
    // tilts the trunk. Pass the remaining slope to its contact solver.
    const residual=(1-roll)/(1+roll*(gx*gx+gz*gz))
    return normal.set(a*residual,1,b*residual)
  }
  return {align,incline,shadow}
}
