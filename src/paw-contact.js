import {Vector3} from 'three'
import {PLAN,CAT_SCALE} from './scale.js'
import {clamp,centre,streets,surfaces} from './layout.js'
import {contactShadow} from './atmosphere.js'

const {abs,hypot,max}=Math

export function underFoot(p,ground){
  const pool=surfaces.pool
  if(abs(p.x-pool.x)<pool.w/2&&abs(p.z-pool.z)<pool.d/2)return 'pool'
  if(p.y>ground+.09||hypot(p.x-centre.x,p.z-centre.z)<12.8*PLAN)return 'terrace'
  for(const [x,z,u,v,w] of streets){
    const dx=u-x,dz=v-z
    const t=clamp(((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz),0,1)
    if((p.x-x-t*dx)**2+(p.z-z-t*dz)**2<.25*w*w)return 'path'
  }
  return 'grass'
}

// Some hard playing surfaces share the lawn's scoring rules. Choose the
// existing foley separately so points and available moves stay unchanged.
const hardCourts=[surfaces.basketball,surfaces.volleyball,surfaces.food]
export function pawSurface(p,terrain,ground=underFoot(p,terrain.base(p.x,p.z))){
  if(terrain.indoor)return 'terrace'
  if(ground==='pool')return terrain.water(p.x,p.z)?'pool':'terrace'
  if(ground==='grass')for(const court of hardCourts)
    if(abs(p.x-court.x)<court.w/2&&abs(p.z-court.z)<court.d/2)return 'path'
  return ground
}

export function movementSounds(audio,m,p,terrain){
  for(const event of m.events){
    // Resolve the material on the frame the paws touch down. The previous
    // frame can still be above the floor or over a different surface.
    if(event!=='land')audio.effect(event)
    else if(m.swimPhase==='splash')audio.effect('splash')
    else audio.effect('land',0,1,null,pawSurface(p,terrain))
  }
}

export function contactRig(cat,world){
  const {scene,terrain}=world
  const p=cat.root.position
  const body=contactShadow(scene,1.24*CAT_SCALE,2.22*CAT_SCALE,.6)
  const toes=cat.feet.map(()=>contactShadow(scene,.39*CAT_SCALE,.492*CAT_SCALE,.78))
  const point=new Vector3(),bodyCenter=new Vector3(),detail=cat.root.children[0]
  // Contact sits just above the receiver. A centimetre here paints a
  // dark stripe across a planted paw at the height of a low camera.
  const lift=.00065
  // The decorative floor sits over the simulation floor. Furniture
  // and raised platforms already supply their own contact height.
  const receiver=y=>(y===0?terrain.floorFinish??0:y)+lift
  for(const [i,s] of [body,...toes].entries()){
    s.name=i?'Hummer paw contact '+i:'Hummer body contact'
    s.material.polygonOffset=true
    s.material.polygonOffsetUnits=-1
  }
  const spine=detail.skeleton.getBoneByName('Spine')
  const feet=new Float32Array(4)
  function sample(jumping){
    if(jumping)return feet.fill(0)
    cat.root.updateMatrix()
    detail.updateMatrix()
    for(let k=0;k<4;k++){
      point.copy(cat.feet[k]).applyMatrix4(detail.matrix).applyMatrix4(cat.root.matrix)
      const y=terrain.floor(point.x,point.z,p.y+.166,.014)
      feet[k]=clamp((y-p.y)/CAT_SCALE,-.258,.26)
    }
    return feet
  }
  function place(floor,swim=0,bank,perch){
    cat.contactPlane.value.set(swim>.075?-100:floor,perch?.nx??0,perch?.nz??0,perch?.lip??1)
    if(swim>.075){
      body.visible=false
      for(const toe of toes)toe.visible=false
      return
    }
    const root=cat.root
    const drop=max(0,p.y-floor)
    body.visible=drop<3.75
    // Offset only the airborne disk in depth. The long paving triangles
    // can otherwise hide it, even from a low hop above a flat path.
    if(!terrain.indoor)body.material.polygonOffsetFactor=-.5*clamp(drop*6,0,1)
    body.rotation.set(0,root.rotation.y+(perch?detail.rotation.y:0),0)
    root.updateMatrix();detail.updateMatrix()
    spine.updateMatrix()
    bodyCenter.set(0,0,.478).applyMatrix4(spine.matrix).applyMatrix4(detail.matrix).applyMatrix4(root.matrix)
    body.position.set(bodyCenter.x,receiver(floor),bodyCenter.z)
    if(bank){
      body.position.y=terrain.base(bodyCenter.x,bodyCenter.z)+lift
      body.quaternion.premultiply(bank.shadow)
    }
    const settled=clamp((.79-(bodyCenter.y-p.y)/CAT_SCALE)/.45,0,1)
    // Keep the landing visible when a low sun casts the silhouette away.
    body.material.opacity=(.602+.159*settled)/(1+drop*(terrain.indoor?3.45:1.6))
    body.scale.setScalar(1+drop*.28)
    for(let i=0;i<4;i++){
      const toe=toes[i]
      point.copy(cat.feet[i]).applyMatrix4(detail.matrix).applyMatrix4(root.matrix)
      const y=terrain.floor(point.x,point.z,point.y+.11,.014)
      toe.visible=point.y-y<.37
      toe.material.opacity=clamp(.852-4.24*abs(y-point.y),0,.852)
      toe.position.set(point.x,receiver(y),point.z)
      toe.rotation.set(0,root.rotation.y,0)
      if(bank)toe.quaternion.premultiply(bank.shadow)
    }
  }
  return {sample,place}
}
