import {blocks} from './layout.js'
import {PLAN} from './scale.js'

// One floor-plan definition for the renderer, route finder, journal and
// thresholds. Positive local Z points away from the front elevation.
const doorInsets={library:2.234,ac02:1.61,ac04:1.63,commons:1.63,dining:1.64,residence:1.60,sports:.04}
export function offsetFor(kind,name=''){
  if(kind==='ac02'&&/shanghvi|commons/i.test(name))return -1.622
  return -(doorInsets[kind]||0)
}

const entries=[
  ['library','Library','HDFC Library','Library steps'],
  ['dining','Mess','Dining Hall','Mess Lawns'],
  ['lecture','AC 02','Lecture Room 1','Academic Block 2'],
  ['auditorium','AC 01','Dr Reddy’s Auditorium','Academic Block 1'],
  ['commons','AC 01','Shanghvi Library','Academic Block 1 · Foyer',-6],
  ['student','Commons','Student Commons','Student Centre']
]

// Aim at the foot of the approach so routes finish on walkable ground.
// The indoor threshold is farther in, at the actual recessed double doors.
export const destinations=entries.map(([slug,building,name,area,side=0],index)=>{
  const [kind,cx,cz,,depth,,turn]=blocks.find(b=>b[7]===building)
  const angle=turn*Math.PI/2,nx=Math.round(Math.sin(angle)),nz=Math.round(Math.cos(angle))
  const front=depth/2+offsetFor(kind,name)
  const doorX=cx+nx*front+side*PLAN,doorZ=cz+nz*front
  const gap=slug==='library'?5.06:3.39
  return {index,slug,building,name,area,doorX,doorZ,gap,angle,nx,nz,x:doorX+gap*nx,z:doorZ+gap*nz}
})
