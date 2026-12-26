// Contact for the articulated plume. Work in world space while testing
// furniture. Tangents and springs remain in the cat's rolling local frame.
// All vectors are reused, including on 120 Hz displays.
import {Vector3} from 'three'

const {min,max,sqrt}=Math
const clamp=x=>max(0,min(1,x))

export function tailContact(length,count){
  const point=new Vector3(),d=new Vector3(),offset=new Vector3(),fallback=new Vector3()
  const facing=new Vector3(),right=new Vector3(),up=new Vector3()
  const obstacles=[]
  let scale,step,ground,height,overhang=0,enabled=false
  function begin(terrain,root,mesh){
    enabled=!!terrain?.base
    if(!enabled)return false
    ground=terrain
    const p=root.position
    height=p.y
    overhang=0
    scale=root.scale.x
    step=scale*length/count
    // A rolled body can also be pitched by a sloping lawn.
    facing.set(0,0,1).applyQuaternion(mesh.quaternion).applyQuaternion(root.quaternion)
    right.set(1,0,0).applyQuaternion(mesh.quaternion).applyQuaternion(root.quaternion)
    up.set(0,1,0).applyQuaternion(mesh.quaternion).applyQuaternion(root.quaternion)
    offset.copy(mesh.position).multiplyScalar(scale).applyQuaternion(root.quaternion).add(p)
    obstacles.length=0
    const reach=scale*(length+1.24)
    for(const item of terrain.near?.(p.x,p.z)??[]){
      if(p.x+reach>item.left&&p.x-reach<item.right&&p.z+reach>item.front&&p.z-reach<item.back&&
         p.y-1.66*scale<item.h)obstacles.push(item)
    }
    return true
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
  function prepare(start,target,radius,relaxation){
    if(!enabled)return
    locate(start)
    orient(target)
    if(relaxation>0&&ground.floor){
      // When the pelvis settles near a rim, the plume can pour over the
      // edge. Once it clears the lip, remove the impulse to curl forward.
      const x=point.x+step*d.x*5,z=point.z+step*d.z*5
      const below=ground.floor(x,z,height+.007,.006)
      const free=clamp((height-below-.03)/(.65*scale))
      overhang=max(overhang,free)
      if(overhang>0){
        const sag=overhang*relaxation
        d.multiplyScalar(1-.74*sag).addScaledVector(facing,-.28*sag)
        d.y-=.86*sag
        d.normalize()
      }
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
        const k=dy>=max(dx,dz)?1:dx>=dz?0:2
        const sign=k===1?1:k===0?(point.x<b.x?-1:1):(point.z<b.z?-1:1)
        if(constrain(k,sign,(r-max(dx,dy,dz))/step))changed=true
      }
      if(!changed)break
    }
    local(axis)
    tip.copy(start).addScaledVector(axis,length/count)
  }
  return {begin,prepare,fit}
}
