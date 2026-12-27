import {destinations} from '../doors.js'
import {makeRoom} from './kit.js'

const rooms=import.meta.glob(['./*.js','!./index.js','!./kit.js'],{eager:true})

export function doorways(low){
  const doors=[]
  for(const {index,slug,name,doorX:x,doorZ:z,nx,nz,gap,angle} of destinations){
    const kit=rooms['./'+slug+'.js']
    if(!kit||typeof kit['build'+slug[0].toUpperCase()+slug.slice(1)]!=='function')continue
    const library=slug==='library'
    const label='Enter '+name
    const title=slug[0].toUpperCase()+slug.slice(1)
    let stage
    const getRoom=()=>stage??=makeRoom(name,low,kit[slug+'Style'],kit['build'+title])
    const exit={inside:true,label:'Back to campus',name}
    const near=(p,threshold=false)=>{
      const qx=p.x-x,qz=p.z-z,depth=qx*nx+qz*nz
      return p.y<(library?1.54:.69)&&depth>-.63&&depth<(threshold?.97:gap+1.42)&&
        Math.abs(qx*nz-qz*nx)<(threshold?1.3:2.94)
    }
    doors.push({index,x,z,nx,nz,slug,angle,name,getRoom,label,inside:false,exit,near,
      outside:{x:x+nx*gap,z:z+nz*gap,angle}})
  }
  return {doors,find:p=>doors.find(d=>d.near(p))}
}
