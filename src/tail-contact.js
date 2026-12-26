// Contact for the articulated plume. Work in world space while testing
// furniture. Tangents and springs remain in the cat's rolling local frame.
// All vectors are reused, including on 120 Hz displays.
import {Vector3} from 'three'

const {abs,min,max,sign,sqrt}=Math
const clamp=x=>max(0,min(1,x))

export function tailContact(length,count){
  const point=new Vector3(),d=new Vector3(),offset=new Vector3(),fallback=new Vector3()
  const facing=new Vector3(),right=new Vector3(),up=new Vector3()
  const normal=new Vector3(),obstacles=[]
  const previous=Array.from({length:count},()=>new Vector3())
  const travel=new Vector3(),lag=new Vector3(),lastOffset=new Vector3()
  let scale,step,ground,rim,sag=0,enabled=false
  let index=0,guard=0,track=false,limit=0
  function begin(terrain,root,mesh,settled,dt){
    enabled=!!terrain?.base
    if(!enabled){index=0;return false}
    const sameGround=terrain===ground
    ground=terrain
    const p=root.position
    sag=0
    scale=root.scale.x
    step=scale*length/count
    // A rolled body can also be pitched by a sloping lawn.
    facing.set(0,0,1).applyQuaternion(mesh.quaternion).applyQuaternion(root.quaternion)
    right.set(1,0,0).applyQuaternion(mesh.quaternion).applyQuaternion(root.quaternion)
    up.set(0,1,0).applyQuaternion(mesh.quaternion).applyQuaternion(root.quaternion)
    offset.copy(mesh.position).multiplyScalar(scale).applyQuaternion(root.quaternion).add(p)
    let tall=false
    obstacles.length=0
    const reach=scale*(length+1.24)
    for(const item of terrain.near?.(p.x,p.z)??[]){
      if(p.x+reach>item.left&&p.x-reach<item.right&&p.z+reach>item.front&&p.z-reach<item.back&&
         p.y-1.66*scale<item.h){
        obstacles.push(item)
        if(item.h>p.y+.02)tall=true
      }
    }
    // Keep some of the old world heading beside a wall or armrest.
    // Let the limit ease off over .2 s when the furniture falls behind.
    travel.subVectors(offset,lastOffset)
    const continuous=sameGround&&dt>0&&index===count&&travel.lengthSq()<.64*scale*scale
    guard=tall?1:continuous?max(0,guard-dt*5):0
    track=continuous&&guard>0
    limit=scale*dt*(9+35*(1-guard))
    travel.multiplyScalar(.43)
    lastOffset.copy(offset)
    index=0
    if(settled>.001&&ground.floor)findRim(p.y,settled)
    return true
  }
  // Cast backwards from the body once. A flick of a single link must
  // never decide whether the entire plume hangs outside or curls inside.
  function findRim(height,settled){
    const pad=.18*scale
    for(const b of obstacles){
      if(abs(b.h-height)>.02||offset.x<b.left-pad||offset.x>b.right+pad||
        offset.z<b.front-pad||offset.z>b.back+pad)continue
      const dx=pad+(facing.x>0?offset.x-b.left:b.right-offset.x)
      const dz=pad+(facing.z>0?offset.z-b.front:b.back-offset.z)
      const x=dx/max(.0001,abs(facing.x)),z=dz/max(.0001,abs(facing.z))
      const distance=min(x,z)
      if(distance>scale*1.57)continue
      // A neighbouring cushion, armrest or table may hide this edge.
      const below=ground.floor(offset.x-facing.x*distance,offset.z-facing.z*distance,Infinity,pad*.98)
      if(height-below<.22*scale)continue
      rim=x<z?dx:dz
      normal.set(x<z?-sign(facing.x):0,0,x<z?0:-sign(facing.z))
      sag=clamp((height-below-.03)/(.65*scale))*min(.91,settled*3)
      return
    }
  }
  function locate(v){
    point.copy(offset).addScaledVector(right,scale*v.x).addScaledVector(up,scale*v.y).addScaledVector(facing,scale*v.z)
  }
  function orient(v){
    d.copy(facing).multiplyScalar(v.z).addScaledVector(right,v.x).addScaledVector(up,v.y)
  }
  function local(v){
    v.set(d.dot(right),d.dot(up),d.dot(facing))
  }
  function component(v,axis){return axis===0?v.x:axis===1?v.y:v.z}
  function add(axis,x){
    if(axis===0)d.x+=x
    else if(axis===1)d.y+=x
    else d.z+=x
  }
  // Raise the leading links before the guard hairs would brush a rail.
  // The preview modifies the desired pose. The spring still supplies lag.
  function prepare(start,target,radius){
    if(!enabled)return
    locate(start)
    orient(target)
    if(sag){
      // Reach out over the lip first. Bend into gravity across several
      // links, retaining the sweep and flick in each spring target.
      const distance=(point.x-offset.x)*normal.x+(point.z-offset.z)*normal.z
      const drop=clamp(.4+(distance-rim)/(.48*scale))
      d.multiplyScalar(1-.68*sag).addScaledVector(facing,-(.83-.62*drop)*sag)
      d.addScaledVector(normal,.5*sag*(1-.73*drop))
      d.y-=(.05+1.16*drop)*sag
      d.normalize()
    }
    const preview=step*6.5,r=radius*scale
    for(const b of obstacles){
      const x=point.x+preview*d.x,z=point.z+preview*d.z,y=point.y+preview*d.y
      const gap=max(b.left-x,x-b.right,b.front-z,z-b.back,y-b.h)
      if(gap>=r+preview*.55)continue
      const dx=max(b.left-point.x,point.x-b.right),dz=max(b.front-point.z,point.z-b.back),dy=point.y-b.h
      const axis=dy>=max(dx,dz)?1:dx>=dz?0:2
      const sign=axis===1?1:axis===0?(point.x<b.x?-1:1):(point.z<b.z?-1:1)
      const slope=component(d,axis)*sign
      if(slope>=.075)continue
      const effort=clamp(.38+(r-gap)/preview)*clamp((.075-slope)*1.63)
      add(axis,sign*(.17-slope)*effort)
      if(axis!==1){
        d.y+=.58*effort
        // Slight sideways bias breaks symmetry on a head-on approach.
        add(2-axis,.26*component(right,2-axis)*effort)
      }
    }
    local(target)
    target.normalize()
  }
  // Project a unit tangent onto the cap cut from its sphere by a plane.
  // A radial clamp on the endpoint would stretch the chain or let it leak.
  function constrain(axis,sign,minimum){
    const before=component(d,axis)*sign
    if(minimum<=before)return false
    const after=min(1,minimum)
    add(axis,-before*sign)
    if(d.lengthSq()<1e-10){
      fallback.copy(axis===1?facing:up)
      d.copy(fallback)
      add(axis,-component(d,axis))
      if(d.lengthSq()<1e-10)d.set(0,0,0).setComponent(axis===0?2:0,1)
    }
    d.multiplyScalar(sqrt(max(0,1-after*after)/d.lengthSq()))
    add(axis,after*sign)
    return true
  }
  function fit(start,axis,tip,radius){
    locate(start)
    orient(axis)
    const r=radius*scale
    // Carry part of the body's translation. Only steer a large excursion
    // back towards the last endpoint, then solve contact at full length.
    const old=previous[index++]
    if(track){
      lag.copy(old).add(travel).sub(point).addScaledVector(d,-step)
      const displacement=lag.length()
      if(displacement>limit){
        d.addScaledVector(lag,.96*(1-limit/displacement)/step)
        if(d.lengthSq()<1e-10)orient(axis)
        else d.normalize()
      }
    }
    // A low tail can hang past a ledge. Test the support directly below
    // this link, including during flight and along the Sunken Field bank.
    const support=ground.base(point.x+d.x*step,point.z+d.z*step)
    constrain(1,1,(support+r-point.y)/step)
    for(let pass=0;pass<3;pass++){
      let changed=false
      for(const b of obstacles){
        const x=point.x+d.x*step,z=point.z+d.z*step,y=point.y+d.y*step
        if(y>b.h+r-.000001||x<b.left-r+.000001||x>b.right+r-.000001||
          z<b.front-r+.000001||z>b.back+r-.000001)continue
        const dx=max(b.left-point.x,point.x-b.right),dz=max(b.front-point.z,point.z-b.back),dy=point.y-b.h
        let k=dy>=max(dx,dz)?1:dx>=dz?0:2
        if(track){
          // At a corner prefer the face that also cleared the previous
          // endpoint. Discard faces the link cannot comfortably reach.
          const reach=r-.8*step
          const sx=dx<reach?-Infinity:dx+max(b.left-old.x,old.x-b.right)
          const sy=dy<reach?-Infinity:dy+old.y-b.h
          const sz=dz<reach?-Infinity:dz+max(b.front-old.z,old.z-b.back)
          if(max(sx,sy,sz)>-Infinity)k=sy>=max(sx,sz)?1:sx>=sz?0:2
        }
        const sign=k===1?1:k===0?(point.x<b.x?-1:1):(point.z<b.z?-1:1)
        const gap=k===0?dx:k===1?dy:dz
        if(constrain(k,sign,(r-gap)/step))changed=true
      }
      if(!changed)break
    }
    old.copy(point).addScaledVector(d,step)
    local(axis)
    tip.copy(start).addScaledVector(axis,length/count)
  }
  return {begin,prepare,fit}
}
