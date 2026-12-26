// The ground grid and ledge grips have axis-aligned faces. Use the same
// quarter-turn basis for drawing, obstacles and approach points. Local s
// runs along a seat, t runs out through the open side.
export function placement(x,z,yaw=0){
  const turn=Math.round(yaw/(Math.PI/2))
  if(!Number.isFinite(turn)||Math.abs(yaw-turn*Math.PI/2)>1e-8)
    throw new RangeError('Campus supports require quarter turns')
  const k=(turn%4+4)%4
  return {x,z,yaw:turn*Math.PI/2,nx:[0,1,0,-1][k],nz:[1,0,-1,0][k]}
}
export function onSite({x,z,nx,nz},s,t){
  return {x:x+nz*s+nx*t,z:z-nx*s+nz*t}
}
export function fromSite(site,x,z){
  x-=site.x
  z-=site.z
  return {s:x*site.nz-z*site.nx,t:x*site.nx+z*site.nz}
}
export function footprint(site,w,d){
  return site.nx?{w:d,d:w}:{w,d}
}

export function siteBox(solid,site,s,t,width,depth,h){
  const center=onSite(site,s,t),{w,d}=footprint(site,width,depth)
  return solid(center.x,center.z,w,d,h)
}

// A slatted seat supports all four paws across its narrow joints. The
// arms and back have their own tops, independent of the landing plane.
const seat={kind:'seat',s:0,t:0,w:3.56,d:.982,h:.742}
const slat=.219,gap=.027,boards=4
const boardCenter=i=>seat.d/2-slat/2-i*(slat+gap)
const back={kind:'back',s:0,t:-.46,w:3.55,d:.132,h:1.395}
const arm={kind:'arm',s:1.61,t:-.06,w:.12,d:.78,h:1.106}
export const bench={
  seat,back,arm,parts:[seat,back,{...arm,s:-arm.s},arm],
  // Leave room for the nose and hind paws between the two armrests.
  // Put all four paw centres on the second slat from the open side.
  landingHalf:arm.s-arm.w/2-.90,landingDepth:boardCenter(1)-.025
}

export function drawBench(site,box,shadow){
  function part(color,s,y,t,w,h,d){
    const {x,z}=onSite(site,s,t)
    box(color,x,y,z,w,h,d,site.yaw)
  }
  for(const side of [-1,1]){
    part(0x463e38,side*1.29,.312,0,.16,.64,1.05)
    part(0x3c3e38,side*1.29,(back.h+.27)/2,back.t,.133,back.h-.27,.13)
    part(0x504238,side*arm.s,.87,.16,.085,.43,.085)
    part(0x534539,side*arm.s,arm.h-.082/2,arm.t,arm.w,.082,arm.d)
  }
  for(let j=0;j<boards;j++)part(j%2?0x885538:0x995f3c,0,seat.h-.102/2,boardCenter(boards-1-j),seat.w,.102,slat)
  for(let j=0;j<2;j++)part(j?0x966141:0x80543c,0,back.h-.203/2-(1-j)*.244,back.t,back.w,.203,back.d)
  const {w,d}=footprint(site,2.46,1.18)
  shadow(site.x,site.z,w,d,.57)
}

export function readingSite(site,approachDistance){
  const width=5.4,depth=3.6,h=2.22,reach=1.85
  if(!(approachDistance>depth/2&&approachDistance<=depth/2+reach))
    throw new RangeError('Library approach must be within paw reach of the ledge')
  const approach=onSite(site,0,approachDistance)
  return {...site,...footprint(site,width,depth),h,reach,width,depth,approach}
}
