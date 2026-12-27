import {Vector3,Quaternion,Int8BufferAttribute,MeshDepthMaterial,RGBADepthPacking} from 'three'

import {hairLift,plumeTuft} from './tail-profile.js'

// A lock responds to the local motion of the tail, with the longer outer
// fibres trailing the close coat. Each layer has a rate in radians/s, damping ratio and flexibility.
const layers=[[16.5,.52,1.14],[24,.56,.78],[37,.67,.28]]

// The two vertices on a ribbon's root keep a zero weight. Store the dry
// growth vector in its local frame. +Z runs along the chain, so the length
// between its skin attachments isn't part of either vertex's local position.
function tagFibres(mesh,tail,length){
  const {index,attributes:{position:p,skinIndex:b,skinWeight:w}}=mesh.geometry
  const tag=new Int8BufferAttribute(p.count*4,4)
  const {start,count}=mesh.userData.parts.find(part=>part.name==='tailFur')
  const along=i=>b.getX(i)-tail[0].index+w.getY(i)
  const faces=index.array
  for(let i=start;i<start+count;){
    // Guard hairs are one triangle. The fuller awns are three triangles
    // with a shared edge between the root and tip.
    const j=faces[i],h=faces[i+1],awn=faces[i+3]===h
    const tip=faces[i+(awn?8:2)]
    const at=along(j)
    const x=p.getX(tip)-.5*(p.getX(j)+p.getX(h))
    const y=p.getY(tip)-.5*(p.getY(j)+p.getY(h))
    const z=p.getZ(tip)+length*(along(tip)-at)/(tail.length-1)
    // Nearby hairs share some stiffness along the same swept tufts.
    const a=Math.atan2(p.getX(j)+p.getX(h),p.getY(j)+p.getY(h))
    const tuft=plumeTuft(at/(tail.length-1),a)
    const flex=z+.013*tuft
    const layer=flex>(awn?.109:.068)?0:awn&&flex<.076?2:1
    // A long lock can cross three joints. Use the spring near its
    // centre of mass while the two root corners stay fixed.
    const anchor=Math.round(at+.35*(along(tip)-at))
    const field=1+anchor*layers.length+layer
    const dx=Math.round(x*512),dy=Math.round(y*512),dz=Math.round(z*512)
    tag.setXYZW(tip,field,dx,dy,dz)
    // A negative slot marks the two less flexible midpoints.
    if(awn){
      tag.setXYZW(faces[i+2],-field,dx,dy,dz)
      tag.setXYZW(faces[i+4],-field,dx,dy,dz)
    }
    i+=awn?9:3
  }
  // A full coat opens outward while a combed coat lies along the tail.
  // The shell and both root corners move together. Only the tips rotate
  // toward the root, so a puff doesn't extend the skeleton or its reach.
  const shape=new Int8BufferAttribute(p.count*3,3)
  for(const part of mesh.userData.parts){
    if(part.name!=='tailFur'&&part.name!=='tail')continue
    for(let i=part.vertexStart;i<part.vertexStart+part.vertexCount;i++){
      const s=along(i)/(tail.length-1),field=tag.getX(i)
      const arm=field===0?0:field<0?.49:1
      const x=p.getX(i),y=p.getY(i),r=Math.hypot(x,y)
      const height=hairLift(s,arm)/Math.max(.042,r)
      const shorten=arm*Math.min(.040,tag.getW(i)*.00062)
      shape.setXYZ(i,Math.round(1024*x*height),Math.round(1024*y*height),-Math.round(1024*shorten))
    }
  }
  mesh.geometry.setAttribute('pilo',shape)
  mesh.geometry.setAttribute('plumeHair',tag)
}

function bend(material,flow,amount,alert){
  const coat=material.onBeforeCompile
  material.customProgramCacheKey=()=>'Hummer plume'
  material.onBeforeCompile=shader=>{
    coat(shader)
    shader.uniforms.plumeFlow=flow
    shader.uniforms.plumeLift=amount
    shader.uniforms.alertCoat=alert
    shader.vertexShader=`
      attribute vec4 plumeHair;
      attribute vec3 pilo;
      uniform float alertCoat;
      uniform vec3 plumeFlow[${flow.value.length/3}];
      uniform float plumeLift;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed+=pilo.xyz*(alertCoat/1024.);
      if(plumeHair.x!=0. && plumeLift>0.){
        vec3 growth=plumeHair.yzw/512.;
        float span=max(.001,length(growth));
        vec3 axis=growth/span;
        vec3 force=plumeFlow[int(abs(plumeHair.x))-1]*clamp(9.6*span,.43,1.18);
        // The tips above the taper have fewer neighbouring fibres to
        // brace them against a crosswise swing of the plume.
        float freeEnd=smoothstep(.25,.77,normal.z);
        force.xy*=1.+.5*freeEnd;
        // Bend across the shaft. The undercoat resists inward compression.
        vec3 swing=force-axis*dot(axis,force);
        vec3 shift=(growth+span*swing)*inversesqrt(1.+dot(swing,swing))-growth;
        shift-=normal*(.97*min(dot(shift,normal),0.));
        // Flexible tips, stiff roots. Limit the largest changes to keep
        // the curled end rounded through abrupt stops.
        shift*=inversesqrt(1.+(470.-206.*freeEnd)*dot(shift,shift));
        transformed+=plumeLift*(plumeHair.x<0. ? .32 : 1.)*shift;
      }`)
  }
}

export function loosePlume(mesh,tail,length){
  tagFibres(mesh,tail,length)
  const flow={value:new Float32Array(tail.length*layers.length*3)}
  const amount={value:1},alert={value:0}
  let raised=0
  bend(mesh.material,flow,amount,alert)
  mesh.customDepthMaterial=new MeshDepthMaterial({depthPacking:RGBADepthPacking})
  bend(mesh.customDepthMaterial,flow,amount,alert)
  const links=tail.map(()=>({
    previous:new Vector3(),average:new Vector3(),
    locks:layers.map(()=>({offset:new Vector3(),speed:new Vector3()}))
  }))
  const springs=layers.map(([w,d,flex])=>({w,d,flex}))
  const previous=new Vector3(),p=new Vector3(),v=new Vector3(),load=new Vector3(),tmp=new Vector3()
  const body=new Quaternion(),local=new Quaternion()
  let scale=0
  function update(root,dt,alarm){
    if(!dt)return
    raised=alarm
    alert.value=raised*amount.value
    // Portal entry and studio rescaling must not kick the hairs.
    const reset=scale!==root.scale.x||previous.distanceTo(root.position)>Math.max(.6,dt*16)
    scale=root.scale.x
    previous.copy(root.position)
    body.multiplyQuaternions(root.quaternion,mesh.quaternion)
    // Exact damped spring step for a constant load during this frame.
    for(const s of springs){
      const a=s.w*s.d,b=Math.sqrt(s.w*s.w-a*a),e=Math.exp(-a*dt)
      const c=e*Math.cos(b*dt),k=e*Math.sin(b*dt)/b
      s.xx=c+a*k;s.xv=k;s.vx=-s.w*s.w*k;s.vv=c-a*k
    }
    const response=1-Math.exp(-14*dt)
    for(let i=0;i<tail.length;i++){
      const link=links[i],joint=tail[i]
      p.copy(joint.position).applyQuaternion(mesh.quaternion).add(mesh.position)
        .applyQuaternion(root.quaternion).multiplyScalar(scale).add(root.position)
      if(reset){
        link.average.set(0,0,0)
        link.previous.copy(p)
        for(const lock of link.locks){lock.offset.set(0,0,0);lock.speed.set(0,0,0)}
      }
      v.subVectors(p,link.previous).multiplyScalar(1/(dt*scale))
      link.previous.copy(p)
      // The difference between mean and current velocity catches starts,
      // stops and reversals. A mild drag persists at cruising speed.
      load.subVectors(link.average,v).multiplyScalar(.25*response/(14*dt)).addScaledVector(v,-.036)
      load.multiplyScalar(1/Math.sqrt(1+1.25*load.lengthSq()))
      link.average.lerp(v,response)
      local.multiplyQuaternions(body,joint.quaternion).invert()
      for(let k=0;k<springs.length;k++){
        const {offset,speed}=link.locks[k],s=springs[k]
        tmp.subVectors(offset,load)
        offset.copy(load).addScaledVector(tmp,s.xx).addScaledVector(speed,s.xv)
        speed.multiplyScalar(s.vv).addScaledVector(tmp,s.vx)
        tmp.copy(offset).multiplyScalar(s.flex).applyQuaternion(local).toArray(flow.value,3*(i*springs.length+k))
      }
    }
  }
  // A swinging guard hair reaches beyond the resting outline. Reserve
  // its bend before fitting the next link, using the outer spring and
  // the same soft limit as the shader. No extra gap once settled or wet.
  const span=3*length/(tail.length-1)*springs[0].flex
  function clearance(i,dt){
    const {offset,speed}=links[i].locks[0]
    const predicted=tmp.copy(offset).addScaledVector(speed,dt)
    const swing2=span*span*Math.max(offset.lengthSq(),predicted.lengthSq())
    return amount.value*Math.sqrt(swing2/(1+470*swing2))
  }
  return {update,clearance,setFur:f=>{amount.value=f*f;alert.value=raised*amount.value}}
}
