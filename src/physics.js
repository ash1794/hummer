import {amphitheatreHeight} from './props.js'
import {bench as design,fromSite,onSite,placement,siteBox} from './campus-props.js'
import {blocks,centre,clamp,fieldRadius,limit,readingLedge,surfaces,wrap,toward} from './layout.js'
import {PLAN,CAT_SCALE,fromMetres,bodyRadius} from './scale.js'
const {abs,hypot,sin,cos,max,min}=Math
const gravity=fromMetres(9.81),jumpHeight=fromMetres(1.14)
const launchSpeed=Math.sqrt(2*gravity*jumpHeight),riseTime=launchSpeed/gravity
const gather=.083,fullGather=.333
export const TROT=3.4,SPRINT=9.25
const {basketball,volleyball,pool,football,food,cricket}=surfaces
const courts=[basketball,volleyball,football,pool,food]
const waterX=pool.waterW*.5,waterZ=pool.waterD*.5
const [,atriumX,atriumZ,,atriumDepth]=blocks.find(([kind])=>kind==='academic')

// A square cell index keeps both the camera and feet clear of solid objects.
export function createGround(indoor=false){
  const solids=[],cells=new Map(),benches=[]
  const rows=Math.ceil((limit.south-limit.north)/8)+4
  const key=(x,z)=>Math.floor(x/8)*rows+Math.floor(z/8)
  function solid(x,z,w,d,h){
    const box={x,z,left:x-w/2,right:x+w/2,front:z-d/2,back:z+d/2,h}
    solids.push(box)
    for(let i=Math.floor((box.left-1)/8);i<=Math.floor((box.right+1)/8);i++)
      for(let j=Math.floor((box.front-1)/8);j<=Math.floor((box.back+1)/8);j++){
        const k=key(i*8,j*8)
        if(!cells.has(k))cells.set(k,[])
        cells.get(k).push(box)
      }
    return box
  }
  // The seat and the two rails have different heights. Store the local
  // axes as well, so a landing can aim between the armrests in any row.
  function bench(x,z,a=0){
    const seat={...placement(x,z,a),h:design.seat.h}
    benches.push(seat)
    for(const part of design.parts){
      const box=siteBox(solid,seat,part.s,part.t,part.w,part.d,part.h)
      box.bench=seat
      box.part=part.kind
    }
    return seat
  }
  function base(x,z){
    if(indoor)return 0
    if(abs(x-atriumX)<3.5*PLAN+.31&&abs(z-atriumZ)<atriumDepth*.5+.48)return .018
    if(abs(x-centre.x)<14*PLAN&&abs(z-centre.z)<13*PLAN)return amphitheatreHeight(x,z)
    for(const s of courts)if(abs(x-s.x)<s.w/2&&abs(z-s.z)<s.d/2)
      return s===pool&&!water(x,z)?pool.deck:s.y
    // Smoothly descend the cricket slope at the edge of Sunken Field.
    if(abs(x-cricket.x)>=cricket.w/2||abs(z-cricket.z)>=cricket.d/2)return 0
    const r=fieldRadius(x,z)
    const u=clamp((1-r)*5,0,1)
    return u>0 ? cricket.y*u*u*(3-2*u) : 0
  }
  function floor(x,z,ceiling=Infinity,margin=.11){
    let height=base(x,z)
    const local=cells.get(key(x,z))
    if(local) for(const b of local)if(b.h<=ceiling&&b.h>height&&x>b.left-margin&&x<b.right+margin&&z>b.front-margin&&z<b.back+margin)height=b.h
    return height
  }
  function water(x,z,margin=0){
    return !indoor&&abs(x-pool.x)<waterX+margin&&abs(z-pool.z)<waterZ+margin
  }
  function glide(p,dx,dz,r=.36,step=.27,heading,scale=CAT_SCALE,avoidWater=true,dt=1/120){
    const y=p.y+step,ox=p.x,oz=p.z,recovery=TROT*dt
    // The outdoor auditorium is part of the height field. Walk along
    // the edge of a high tier until a jump clears its vertical face.
    const nearSeats=!indoor&&abs(p.x-centre.x)<14*PLAN&&abs(p.z-centre.z)<13*PLAN
    if(!nearSeats||base(p.x+dx,p.z)<=y)p.x=clamp(p.x+dx,limit.west+r,limit.east-r)
    let local=cells.get(key(p.x,p.z))
    if(local) for (const b of local){
      if(b.bench&&heading!==undefined)continue
      if(b.h>y&&p.z>b.front-r&&p.z<b.back+r&&p.x>b.left-r&&p.x<b.right+r) p.x=p.x<b.x?b.left-r:b.right+r
    }
    if(!nearSeats||base(p.x,p.z+dz)<=y)p.z=clamp(p.z+dz,limit.north+r,limit.south-r)
    local=cells.get(key(p.x,p.z))
    if(local) for (const b of local){
      if(b.bench&&heading!==undefined)continue
      if(b.h>y&&p.z>b.front-r&&p.z<b.back+r&&p.x>b.left-r&&p.x<b.right+r) p.z=p.z<b.z?b.front-r:b.back+r
    }
    // A cat can slip through a gap shoulders first. Only extend the
    // waist radius along the body axis, with a little more room in front
    // for the nose. A jump tucks the head in to reach a lip with the paws.
    const ax=p.x,az=p.z
    if(local&&heading!==undefined){
      const fx=sin(heading),fz=cos(heading)
      const front=max(0,scale*(step>.1?1.11:.97)-r),rear=max(0,scale*.94-r)
      for(const b of local){
        // Leave the seated students their space, including on the way down.
        // Use their visible height for camera and sight checks.
        if(b.h<=y&&!b.occupied)continue
        const seat=b.bench
        const rail=seat?scale*(p.y>=seat.h-.04&&b.part==='back'?.72:.8):0
        const ahead=rail||front,behind=rail||rear
        const gap=b.occupied?r+.012:r
        const left=p.x-b.left+gap+max(fx*ahead,-fx*behind)
        const right=b.right-p.x+gap+max(-fx*ahead,fx*behind)
        const near=p.z-b.front+gap+max(fz*ahead,-fz*behind)
        const far=b.back-p.z+gap+max(-fz*ahead,fz*behind)
        // Rotation can introduce contact when neither axis moved.
        // Resolve the shallowest face to avoid sliding down a long wall.
        const penetration=min(left,right,near,far)
        if(penetration<=0)continue
        // Descending past a lip can introduce a full shoulder overlap in
        // one step. Keep the waist clear immediately, then regain the extra
        // nose or rail clearance at a trot instead of snapping sideways.
        if(penetration===left)p.x=max(p.x-left,min(b.left-gap,ox-recovery))
        else if(penetration===right)p.x=min(p.x+right,max(b.right+gap,ox+recovery))
        else if(penetration===near)p.z=max(p.z-near,min(b.front-gap,oz-recovery))
        else p.z=min(p.z+far,max(b.back+gap,oz+recovery))
      }
    }
    // Follow the rim at a walk, including a glancing approach at full
    // speed. Only an intentional launch can take the cat over the water.
    const pad=max(r,scale*.95)
    if(avoidWater&&water(p.x,p.z,pad)){
      const x=p.x-pool.x,z=p.z-pool.z
      // A landing on a protruding handrail is above the water. Allow
      // that support, then ease back to the safe rim on dismount. A walk
      // from dry land still stops at the rim in the very first step.
      if(p.y<=pool.deck+.01||floor(p.x,p.z,y,r+.001)<=pool.deck+.01){
        if(waterX-abs(x)<waterZ-abs(z)){
          const s=Math.sign(x)
          p.x=pool.x+s*min(waterX+pad,(ox-pool.x)*s+recovery)
        }else{
          const s=Math.sign(z)
          p.z=pool.z+s*min(waterZ+pad,(oz-pool.z)*s+recovery)
        }
      }
    }
    // Turning between a café chair and its table can leave less room than
    // the extended body needs. A shoulder or rim correction may not push
    // the waist through another solid. Keep the free axis where possible.
    if(local&&(p.x!==ax||p.z!==az)){
      const clear=(x,z)=>{
        for(const b of local)if((b.h>y||b.occupied)&&x>b.left-r+1e-8&&x<b.right+r-1e-8&&
          z>b.front-r+1e-8&&z<b.back+r-1e-8)return false
        return true
      }
      if(!clear(p.x,p.z)){
        if(clear(ax,p.z))p.x=ax
        else if(clear(p.x,az))p.z=az
        else if(clear(ax,az)){p.x=ax;p.z=az}
        else if(clear(ox,oz)){p.x=ox;p.z=oz}
      }
    }
  }
  function sight(start,end,margin=.15,extra=.15){
    const steps=Math.ceil(hypot(end.x-start.x,end.z-start.z)/.18)
    for(let n=1;n<=steps;n++) {
      const k=n/steps,x=start.x+(end.x-start.x)*k,z=start.z+(end.z-start.z)*k,y=start.y+(end.y-start.y)*k
      if(floor(x,z,Infinity,margin)>y-extra) return max(.03,(n-1)/steps)
    }
    return 1
  }
  const near=(x,z)=>cells.get(key(x,z))||[]
  // The follow camera usually occupies just one grid cell. At an edge
  // include only the extra cells its boom crosses, even on a large map.
  const crossed=new Set()
  function region(x,z,u,v){
    if(key(x,z)===key(u,v))return near(x,z)
    crossed.clear()
    for(let i=Math.floor(x/8);i<=Math.floor(u/8);i++)
      for(let j=Math.floor(z/8);j<=Math.floor(v/8);j++)
        for(const box of near(i*8,j*8))crossed.add(box)
    return crossed
  }
  return {solid,solids,bench,benches,base,floor,glide,sight,near,region,indoor,water}
}

// Test a straight swim and the entire pull-out, including the handrails
// that extend into the pool. Start at the nearest point on each edge
// and try small offsets to either side of any ladder or starting block.
function nearestDeck(p,terrain,detour=true){
  const start={x:p.x,y:pool.deck+.105,z:p.z}
  const end={...start}
  let best=Infinity,route=null
  for(const [nx,nz] of [[-1,0],[1,0],[0,-1],[0,1]]){
    const span=(nx?waterZ:waterX)-.79
    const along=nx?p.z-pool.z:p.x-pool.x
    const x=pool.x+nx*waterX,z=pool.z+nz*waterZ
    if(abs(nx*(x-p.x)+nz*(z-p.z))>=best)continue
    for(let i=0;i<=48;i++){
      const shift=Math.ceil(i/2)*(i%2?.145:-.145)
      if(abs(shift)>best+.79)break
      const cross=clamp(along+shift,-span,span)
      const ex=x+abs(nz)*cross,ez=z+abs(nx)*cross
      const distance=hypot(ex-p.x,ez-p.z)
      if(distance>=best)continue
      const toX=ex+.767*nx,toZ=ez+.767*nz
      if(terrain.floor(toX,toZ,Infinity,.421)>pool.deck+.025||
        terrain.floor(ex,ez,Infinity,.421)>pool.deck+.025)continue
      end.x=ex-.321*nx;end.z=ez-.321*nz
      if(terrain.sight(start,end,.243,0)<1)continue
      best=distance
      route={x:end.x,z:end.z,toX,toZ,yaw:Math.atan2(nx,nz)}
    }
  }
  // A landing between the rails can put the closest deck behind one
  // rail. Paddle out of that channel first, then approach from the side.
  if(detour&&best>min(waterX-abs(p.x-pool.x),waterZ-abs(p.z-pool.z))+2.39){
    const via={x:clamp(p.x,pool.x-waterX+1.68,pool.x+waterX-1.68),
      z:clamp(p.z,pool.z-waterZ+1.68,pool.z+waterZ-1.68)}
    const next=nearestDeck(via,terrain,false)
    if(next)return {...next,via}
  }
  return route
}

export function motor(root,terrain){
  const p=root.position
  const scale=root.scale?.x||1
  const radius=bodyRadius(scale)
  const ceiling=terrain.indoor?5.35:Infinity
  const pushOff=.16,drift=1.06,dropTravel=pushOff+.42*drift
  const height=()=>(touch?.26:.035)
  const ease=u=>u*u*(3-2*u)
  const mix=(a,b,t)=>a+(b-a)*t
  let vx,vz,vy,touch,coyote,buffer,stopped,phase,age,grab,launch,flight,impact,cancel,vault
  const events=[]
  let held=false,yawRate=0,pivotX=0,pivotZ=0
  let swim=null,launched=false,reading=null,arcTime=riseTime
  const state={events}
  function transition(next){
    phase=next;age=0
    if(next==='rise')events.push('takeoff')
    if(next==='hang')events.push('catch')
    if(next==='slip')events.push('miss')
    if(next==='land')events.push('land')
    if(next==='crest')events.push('climb')
  }
  function reset(x,z,angle){
    p.set(x,terrain.floor(x,z,ceiling),z)
    // A save from before a table or lawn was occupied can be inside a guest.
    const pad=radius+.012
    if(terrain.near(x,z).some(b=>b.occupied&&x>b.left-pad&&x<b.right+pad&&z>b.front-pad&&z<b.back+pad)){
      // Find the closest clear patch, including when two seated people overlap.
      // A normal rest on a nearby bench or spare stool keeps its saved position.
      search:for(let i=1;i<=30;i++)for(let j=0;j<24;j++){
        const a=angle+j*Math.PI/12,u=x+i*.09*sin(a),v=z+i*.09*cos(a)
        const y=terrain.base(u,v)
        if(terrain.floor(u,v,ceiling,max(pad,1.11*scale+.014))>y+.03)continue
        p.set(u,y,v)
        break search
      }
    }
    root.rotation.y=angle
    vx=vz=vy=buffer=stopped=age=flight=impact=cancel=yawRate=0
    grab=vault=swim=reading=null;held=launched=false;phase='';touch=true;coyote=.105;launch=p.y;arcTime=riseTime
    events.length=0
    Object.assign(state,{speed:0,jumping:false,gripping:false,holding:false,turn:0,floor:p.y,land:0,idle:0,jump:null,seat:null,reading:null,
      swim:0,swimPhase:'',swimAge:0,swimHeading:angle})
    if(terrain.water(p.x,p.z)&&p.y<=pool.deck+.01)enterWater()
  }
  function jump(holding=false){
    if(swim)return
    held=holding
    if(phase!=='hang'&&phase!=='pull'&&!grab)buffer=.16
  }
  function releaseJump(){held=false}
  function enterWater(){
    swim=nearestDeck(p,terrain)
    if(!swim)return
    p.y=state.floor=pool.y
    state.swimHeading=swim.yaw
    state.swimPhase='splash'
    state.swimAge=state.swim=0
    grab=vault=null;held=launched=touch=false;phase=''
    vx=vz=vy=buffer=coyote=age=impact=flight=yawRate=cancel=0
    swim.speed=0
    events.push('land')
  }
  function swimStep(dt){
    const s=swim
    const dest=s.via??s
    const dx=dest.x-p.x,dz=dest.z-p.z,distance=hypot(dx,dz)
    const heading=state.swimPhase!=='climb'&&(distance>.15||s.via)?Math.atan2(dx,dz):s.yaw
    const turn=wrap(heading-root.rotation.y)
    root.rotation.y+=clamp(turn*(1-Math.exp(-10*dt)),-6.45*dt,6.45*dt)
    const elapsed=state.swimAge+=dt
    if(state.swimPhase==='splash'){
      state.swim=ease(min(1,elapsed/.18))
      if(elapsed>=.22){state.swimPhase='paddle';state.swimAge=0}
    }else if(state.swimPhase==='paddle'){
      state.swimHeading=heading
      s.speed=toward(s.speed,1.96,6.4,dt)
      const step=min(distance,s.speed*dt*(.58+.42*cos(turn)))
      if(distance>.001){
        p.x+=dx*step/distance
        p.z+=dz*step/distance
      }
      if(s.via&&distance<=step+.002)s.via=null
      else if(distance<=step+.002&&elapsed>.21){
        state.swimPhase='climb';state.swimAge=0
      }
    }else{
      state.swimHeading=s.yaw
      const u=min(1,elapsed/.538),rise=ease(min(1,u*1.55))
      p.x=mix(s.x,s.toX,ease(u))
      p.z=mix(s.z,s.toZ,ease(u))
      p.y=mix(pool.y,pool.deck,rise)+.067*sin(Math.PI*rise)
      state.floor=u>.34?pool.deck:pool.y
      state.swim=1-ease(u)
      if(u===1){
        touch=true;coyote=.108;swim=null
        state.swimPhase='';state.swimAge=0
        p.y=state.floor=pool.deck
      }
    }
  }
  // A normal pounce peaks below the seat. Aimed pounces and short
  // jump taps use the reachable piece of seat in front of Hummer.
  // Ignore a bench behind us, across a wall or already under our feet.
  function seatAhead(a,pouncing,charge=0){
    const fx=sin(a),fz=cos(a),reach=pouncing?4.45:3.05
    let choice=null,best=Infinity
    for(const b of terrain.benches){
      if(b.h-p.y<.35||b.h-p.y>1.3)continue
      const {s,t}=fromSite(b,p.x,p.z)
      const along=fx*b.nz-fz*b.nx,across=fx*b.nx+fz*b.nz
      const half=design.seat.w/2-.09,lip=design.seat.d/2
      const nearestS=clamp(s,-half,half)-s,nearestT=clamp(t,-lip,lip)-t
      const gap=hypot(nearestS,nearestT)
      if(gap>reach||nearestS*along+nearestT*across<.24*gap)continue
      const travel=abs(across)>.13?clamp(-t/across,0,reach):gap
      const u=clamp(s+along*travel,-design.landingHalf,design.landingHalf)
      const {x,z}=onSite(b,u,design.landingDepth)
      const distance=hypot(x-p.x,z-p.z)
      const offAxis=abs((x-p.x)*fz-(z-p.z)*fx)
      const score=distance+.6*offAxis
      if(distance>reach||offAxis>design.arm.s||score>=best)continue
      let blocked=false
      for(let i=.15;i<distance;i+=.15){
        const px=mix(p.x,x,i/distance),pz=mix(p.z,z,i/distance)
        for(const box of terrain.near(px,pz)){
          if(box.bench===b||box.h<=p.y+.26)continue
          if(px>box.left-radius&&px<box.right+radius&&pz>box.front-radius&&pz<box.back+radius)blocked=true
        }
      }
      if(blocked)continue
      // Turn along the seat in the air so all four paws fit between
      // the rails. Crossing the backrest requires a higher arc.
      const side=abs(along)>.22?Math.sign(along):s>0?-1:1
      const yaw=Math.atan2(side*b.nz,-side*b.nx)
      const clearance=max(t<design.back.t?1.69:abs(s)>design.arm.s-.26?1.38:1.07,.91+.11*distance)
      const peak=mix(clearance,p.y+jumpHeight,charge)
      const up=Math.sqrt(2*(peak-p.y)/gravity),down=Math.sqrt(2*(peak-b.h)/gravity)
      choice={x,z,seat:b,fromX:p.x,fromZ:p.z,yaw,fromYaw:root.rotation.y,up,duration:up+down,
        delay:gap<1.3?(t<design.back.t?.29:.18):0}
      best=score
    }
    return choice
  }
  function vaultStep(dt){
    flight+=dt
    const v=vault,t=min(flight,v.duration),u=t/v.duration
    const progress=ease(clamp((u-v.delay)/(1-v.delay),0,1))
    p.x=mix(v.fromX,v.x,progress);p.z=mix(v.fromZ,v.z,progress)
    p.y=launch+gravity*t*(v.up-.5*t)
    vy=gravity*(v.up-t)
    root.rotation.y=v.fromYaw+wrap(v.yaw-v.fromYaw)*ease(clamp((u-.17)/.69,0,1))
    if(phase==='rise'&&vy<=0)transition('fall')
    state.floor=terrain.floor(p.x,p.z,p.y+.04,.04)
    if(t>=v.duration){
      state.floor=p.y=v.seat.h
      impact=clamp(-vy/launchSpeed,.01,1)
      vx=vz=vy=yawRate=0;touch=true;vault=null;cancel=.125
      transition('land')
    }
  }
  function pounce(){
    if(swim||!touch||phase==='gather')return false
    launched=true
    yawRate=0
    const a=root.rotation.y
    vault=seatAhead(a,true)
    vx=sin(a)*8.1;vz=cos(a)*8.1;vy=Math.sqrt(gravity*.96);touch=false;launch=p.y;coyote=buffer=flight=0
    if(vault)transition('rise')
    else {transition('pounce');events.push('takeoff')}
    return true
  }
  // The reading plinth teaches ledge catches. Guide the jump to the
  // closest clear face and leave room for both paws at the corners.
  // Regular perches keep their approach, angle and timing requirements.
  function readingEdge(){
    if(terrain.indoor||p.y>terrain.base(p.x,p.z)+.04)return null
    const {reach}=readingLedge,inset=.478
    for(const box of terrain.region(p.x-reach,p.z-reach,p.x+reach,p.z+reach)){
      if(!box.readingLedge)continue
      const dx=clamp(p.x,box.left,box.right)-p.x,dz=clamp(p.z,box.front,box.back)-p.z
      const gap=hypot(dx,dz)
      if(gap<.01||gap>reach+1e-6)continue
      const mx=abs(dx)>abs(dz)?Math.sign(dx):0,mz=mx?0:Math.sign(dz)
      const x=mx?(mx>0?box.left:box.right):clamp(p.x,box.left+inset,box.right-inset)
      const z=mz?(mz>0?box.front:box.back):clamp(p.z,box.front+inset,box.back-inset)
      const start={x:p.x,y:p.y+.28,z:p.z}
      const end={x:x-mx*.354,y:start.y,z:z-mz*.354}
      if(terrain.sight(start,end,radius,0)<1)continue
      return {box,mx,mz,x,z}
    }
    return null
  }
  // A tap loads the hind legs immediately. Holding deepens the crouch
  // before takeoff. Once airborne the arc is entirely ballistic.
  function charge(){return ease(clamp((age-gather)/(fullGather-gather),0,1))}
  function jumpSpeed(mag,speed,power){
    if(reading||vault)return launchSpeed
    // Clear 30 cm from rest, 36 at a trot, 53 at a sprint on a tap.
    const stride=speed*min(1,mag)/SPRINT
    const low=fromMetres(.30+.13*stride+.10*stride*stride)
    return Math.sqrt(2*gravity*mix(low,jumpHeight,power))
  }
  function guideJump(sub,dt){
    const {x,z,mx,mz}=reading
    steerBody(sub,dt,mx,mz,1,0)
    if(phase==='gather'){vx=vz=0;return}
    // Arrive just as the hind legs tuck. The same swept body contact
    // and paw reach tests as an unassisted jump decide the actual grip.
    const left=max(.045,riseTime-flight+sub)
    const gap=(x-p.x)*mx+(z-p.z)*mz
    // A diagonal start may put either shoulder beyond the chosen face.
    // Clear the corner before travelling along it, then tuck in to grip.
    const normal=flight<.32&&gap<.415?(gap-.415)/.047:max(.3,(gap-.31)/left)
    vx=mx?mx*normal:(x-p.x)/left
    vz=mz?mz*normal:(z-p.z)/left
  }
  // A catch is determined by the arc, facing and actual paw clearance.
  // A glancing approach or a lip just out of reach results in a slip.
  function seek(){
    const fx=sin(root.rotation.y),fz=cos(root.rotation.y)
    let best=null
    for(const box of terrain.near(p.x,p.z)){
      if(box.occupied||reading&&box!==reading.box)continue
      const y=box.h-p.y
      if(y<.124||y>scale*2.10||box.h<launch+1.54||box.h>ceiling)continue
      const px=clamp(p.x,box.left,box.right),pz=clamp(p.z,box.front,box.back)
      const dx=px-p.x,dz=pz-p.z,dist=hypot(dx,dz)
      if(dist<.011||dist>1.05*scale||dist>=(best?.dist??Infinity))continue
      const mx=abs(dx)>abs(dz)?Math.sign(dx):0,mz=mx?0:Math.sign(dz)
      const approach=mx*fx+mz*fz
      if(approach<.39||vx*mx+vz*mz<.1)continue
      const span=mx?box.back-box.front:box.right-box.left
      const depth=mx?box.right-box.left:box.back-box.front
      if(span<.58||depth<.35)continue
      const room=mx?min(p.z-box.front,box.back-p.z):min(p.x-box.left,box.right-p.x)
      if(room<-.04)continue
      const gx=px+mx*.084*scale,gz=pz+mz*.084*scale
      const dy=box.h-launch
      const above=terrain.floor(px+mx*.24,pz+mz*.24,Infinity,.025)
      if(above>box.h+.2)continue
      const success=approach>.68&&room>=.153*scale&&y<=scale*1.68&&dy<jumpHeight+.60
      best={px,pz,gx,gz,mx,mz,y,dist,depth,top:box.h,success,reading:reading&&box.readingLedge}
    }
    return best
  }
  // A wall immediately behind a catch leaves less room for the push-off.
  // Reserve a little over half the slot for the outstretched forepaws,
  // then divide the remaining travel between the slip and the fall.
  function recoil(lip,standoff){
    const {px,pz,mx,mz}=lip
    let opening=Infinity
    for(const b of terrain.near(px,pz)){
      if(b.h<=terrain.base(px,pz)+.26)continue
      if(mx?(pz<b.front-radius||pz>b.back+radius):(px<b.left-radius||px>b.right+radius))continue
      const gap=mx>0?px-b.right:mx<0?b.left-px:mz>0?pz-b.back:b.front-pz
      if(gap>0)opening=min(opening,gap)
    }
    const travel=max(0,.53*opening-standoff)
    return clamp(travel/dropTravel,0,1)
  }
  function latch(lip){
    grab=lip;buffer=0;reading=null
    const {mx,mz,top,px,pz}=lip
    // In a miss the forepaws strike the vertical face instead of
    // curling over the lip, so the shoulders stop a paw length sooner.
    const standoff=scale*(lip.success?.824:1.04)
    Object.assign(grab,{fromX:p.x,fromZ:p.z,fromY:p.y,angle:root.rotation.y,normal:Math.atan2(mx,mz),recoil:recoil(lip,standoff),
      x:px-mx*standoff,z:pz-mz*standoff,hangY:top-scale*1.51})
    vx=vz=vy=yawRate=0
    transition('reach')
  }
  function climb(dt,x,z){
    const g=grab
    const {mx,mz,top,gx,gz}=g
    if(phase==='reach'){
      const u=ease(clamp(age/.106,0,1))
      root.rotation.y=g.angle+wrap(g.normal-g.angle)*u
      p.x=mix(g.fromX,g.x,u);p.z=mix(g.fromZ,g.z,u)
      p.y=mix(g.fromY,g.success?g.hangY+.045:g.fromY+.027,u)
      if(age>=.106)transition(g.success?'hang':'slip')
    }else if(phase==='hang'){
      p.y=g.hangY+.045*(1-ease(min(1,age/.125)))
      if(mx*x+mz*z<-.44)transition('slip')
      else if(!held&&age>=.248)transition('pull')
    }else if(phase==='pull'){
      const u=clamp(age/.328,0,1),rise=ease(u)
      const d=scale*mix(.908,.634,rise)
      p.y=mix(g.hangY,top,rise)
      p.x=gx-mx*d;p.z=gz-mz*d
      if(u===1)transition('crest')
    }else if(phase==='crest'){
      const u=ease(min(1,age/.174))
      // Carry the hind feet beyond the lip before transferring weight.
      const d=mix(-.55*scale,min(g.depth*.5,1.01*scale),u)
      p.x=g.px+mx*d;p.z=g.pz+mz*d
      p.y=min(ceiling,top+sin(Math.PI*u)*.068)
      if(age>=.174){
        if(g.reading){cancel=.24;state.reading=g.reading===true?readingLedge:g.reading}
        touch=true;grab=null;impact=.46;transition('land')
      }
    }else{
      const u=clamp(age/.19,0,1)
      if(!g.lose)g.lose=p.y
      p.x=g.x-mx*pushOff*u*g.recoil;p.z=g.z-mz*pushOff*u*g.recoil;p.y=g.lose-.5*gravity*age*age
      if(u===1){
        vy=-gravity*age;vx=-mx*drift*g.recoil;vz=-mz*drift*g.recoil;cancel=.34
        grab=null;transition('fall')
      }
    }
    state.floor=terrain.floor(p.x,p.z,p.y+.1,radius)
  }
  function pose(){
    if(!phase||phase==='pounce')return null
    if(vault)return {phase,u:clamp(phase==='rise'?flight/vault.up:(flight-vault.up)/(vault.duration-vault.up),0,1),
      vy,grip:null,landingYaw:vault.yaw}
    let grip=null
    if(phase==='gather')return {phase,u:.68*min(1,age/gather)+.32*charge(),vy,grip}
    const duration={rise:arcTime,reach:.106,hang:.248,pull:.328,slip:.19,fall:arcTime,land:.215,crest:.174}
    if(grab&&phase!=='crest'&&phase!=='slip'&&(phase!=='reach'||grab.success)){
      const a=root.rotation.y,dx=grab.gx-p.x,dz=grab.gz-p.z
      grip={x:(dx*cos(a)-dz*sin(a))/scale,y:(grab.top-p.y)/scale,z:(dx*sin(a)+dz*cos(a))/scale}
    }
    return {phase:phase==='crest'?'land':phase,u:clamp((phase==='rise'?flight:age)/duration[phase],0,1),vy,grip,
      wallYaw:grab?.normal,dropDistance:grab?grab.recoil*dropTravel:0}
  }
  // Walk the arc traced by the paws. At low speed a planted hind foot
  // carries much of the turn. At a run the cat brakes into the bend,
  // following a wider radius and accelerating as his shoulders line up.
  function steerBody(sub,dt,x,z,mag,speed,analog=false){
    const angle=root.rotation.y,pace=hypot(vx,vz)
    const active=mag>.05
    let error=active?wrap(Math.atan2(x,z)-angle):0
    if(abs(error)>Math.PI-.003&&abs(yawRate)>.1)error=Math.sign(yawRate)*abs(error)
    const stride=clamp(pace/SPRINT,0,1)
    const turning=touch&&phase!=='gather'
    const previous=yawRate
    // Blend the steering with the same boost as the forward speed. The
    // first fraction of a sprint should still turn like a walk.
    const boost=(speed-TROT)/(SPRINT-TROT)
    const limitYaw=turning?10.65-4.38*stride:11.9
    const runningRate=toward(previous,clamp(error*15.3,-limitYaw,limitYaw),active?29:42,sub)
    if(turning&&active&&boost<1){
      // The eyes and shoulders lead as weight transfers between paws.
      // Brake early enough for the pelvis to settle into the new heading.
      const remaining=max(0,abs(error)-.5*sub*previous*Math.sign(error))
      const acceleration=64*(1+.3*(1-Math.tanh(2*abs(error))))
      const limit=7.63
      const braking=min(Math.sqrt(2*acceleration*remaining),70*remaining)
      const wanted=Math.sign(error)*limit*Math.tanh(.88*braking/limit)
      const walkingRate=clamp(wanted,previous-acceleration*sub,previous+acceleration*sub)
      yawRate=mix(walkingRate,runningRate,boost)
    }else yawRate=runningRate
    let bend=(previous+yawRate)*.5*sub
    if(active&&bend*error>=0&&(abs(bend)>=abs(error)||abs(error)<.0016)){bend=error;yawRate=0}
    const next=angle+bend
    state.turn+=bend/max(dt,.0001)/10.65
    root.rotation.y=next
    if(!active&&pace<.018){
      vx=vz=0
      return
    }
    if(!turning){
      // A launch keeps its selected trajectory. In flight the body can
      // turn more quickly than its ballistic momentum can change course.
      const response=touch?18:(active?5.6:2.2)
      const amount=phase==='gather'?(age<gather?.34:0):1
      vx=toward(vx,speed*x*amount,response,sub)
      vz=toward(vz,speed*z*amount,response,sub)
      return
    }
    if(!active){
      vx=toward(vx,0,18,sub);vz=toward(vz,0,18,sub)
      return
    }
    const alignment=.5+.5*cos(error)
    const bendSpeed=mix(.066+.934*alignment**2.7,.176+.824*alignment,boost)
    const wanted=speed*min(mag,1)*bendSpeed
    // Ease into the first supporting step even if a thumb goes straight
    // to the rim. Braking and the powered push from a ledge stay immediate.
    const acceleration=analog&&wanted>pace?Math.min(18,5.2+6.8*pace):18+14*(1-alignment)*(1-boost)
    const forward=toward(pace,wanted,acceleration,sub)
    const mid=angle+.5*bend
    vx=sin(mid)*forward;vz=cos(mid)*forward
    const pivot=scale*.31*(1-stride)**2
    pivotX=pivot*(sin(next)-sin(angle));pivotZ=pivot*(cos(next)-cos(angle))
  }
  function frame(dt,x,z,sprint=false){
    events.length=0
    let mag=hypot(x,z)
    if(mag>1){x/=mag;z/=mag}
    // When already perched, a push against the backrest should scoot
    // along the boards. A fresh jump is still free to cross the rail.
    if(touch&&!buffer&&phase!=='gather'&&mag>.05&&p.y>0){
      for(const b of terrain.near(p.x,p.z)){
        if(b.part!=='seat'||p.y!==b.h||p.x<b.left||p.x>b.right||p.z<b.front||p.z>b.back)continue
        const {nx,nz}=b.bench
        const inward=min(0,nx*x+nz*z)
        x-=nx*inward;z-=nz*inward;mag=hypot(x,z)
        break
      }
    }
    // Keyboard input is binary. Stick input supplies a continuous boost.
    const analog=typeof sprint==='number'
    const speed=analog?mix(TROT,SPRINT,clamp(sprint,0,1)):sprint?SPRINT:TROT
    if(mag>.05||!touch)stopped=0;else stopped+=dt
    state.turn=0
    // Allow the same timestamp rounding as the frame clock. Otherwise
    // a 120 Hz display alternates one and two steering steps per frame.
    const steps=max(1,Math.ceil(dt/.0085)),sub=dt/steps
    let traveled=0
    for(let i=0;i<steps;i++){
      age+=sub
      if(swim){
        const x0=p.x,z0=p.z
        swimStep(sub)
        traveled+=hypot(p.x-x0,p.z-z0)
        continue
      }
      if(grab){climb(sub,x,z);continue}
      if(vault){vaultStep(sub);continue}
      if(phase==='land'&&age>.215)transition('')
      cancel=max(0,cancel-sub)
      if(touch)coyote=.108
      else coyote-=sub
      if(buffer>0&&coyote>0&&phase!=='gather'){
        buffer=0;coyote=0
        reading=touch?readingEdge():null
        transition('gather')
      }
      buffer=max(0,buffer-sub)
      if(phase==='gather'&&age>=gather&&(!held||age>=fullGather||!touch)){
        const power=charge()
        launched=true
        if(!reading&&touch&&!sprint&&(!held||mag<.05))vault=seatAhead(mag>.05?Math.atan2(x,z):root.rotation.y,false,power)
        vy=jumpSpeed(mag,speed,power);arcTime=vy/gravity
        touch=false;launch=p.y;coyote=flight=0;transition('rise')
        if(vault){vaultStep(sub);continue}
        // Push from the hind paws at takeoff. A short approach still
        // reaches the next ledge, and neutral Space stays vertical.
        if(mag>.05&&hypot(vx,vz)<speed*min(mag,1)*.68){
          vx=x*speed*.68;vz=z*speed*.68
        }
      }
      if(!touch)flight+=sub
      pivotX=pivotZ=0
      if(reading)guideJump(sub,dt)
      else if(phase!=='pounce'&&cancel<=0)steerBody(sub,dt,x,z,mag,speed,analog)
      const ox=p.x,oz=p.z
      terrain.glide(p,sub*vx+pivotX,sub*vz+pivotZ,radius,height(),root.rotation.y,scale,touch||!launched,sub)
      traveled+=hypot(p.x-ox,p.z-oz)
      const floor=terrain.floor(p.x,p.z,min(ceiling,p.y+height()),radius+.001)
      state.floor=floor
      if(touch&&floor>=p.y-.38)p.y=floor
      else if(touch){
        touch=false;launch=p.y;flight=0;arcTime=riseTime
        if(phase!=='gather')transition('fall')
      }
      if(!touch){
        p.y+=sub*(vy-.5*gravity*sub);vy-=gravity*sub
        if(p.y>ceiling){p.y=ceiling;vy=0}
        if(phase==='rise'&&vy<=.07)transition('fall')
        if(phase==='fall'&&cancel<=0&&flight>.34&&vy>=-5.8&&p.y>launch+1.24){
          const lip=seek()
          if(lip){latch(lip);continue}
        }
        if(p.y<=floor){
          reading=null
          // A paw can still land on the rim after the centre crosses it.
          if(floor<=pool.y+.01&&terrain.water(p.x,p.z)){
            enterWater()
            if(swim)continue
          }
          launched=false
          impact=clamp(-vy/launchSpeed,.01,1)
          p.y=floor;vy=0;touch=true
          if(phase!=='gather')transition('land')
        }
      }
    }
    state.land=phase==='land'?impact*Math.exp(-age*13):0
    state.turn=clamp(state.turn,-1,1)
    state.jumping=!touch&&!swim
    if(state.reading&&(state.jumping||mag>.05&&cancel<=0))state.reading=null
    state.speed=toward(state.speed,grab?0:clamp(traveled/max(dt,.001)/SPRINT,0,1),18,dt)
    state.idle=stopped
    if(vault)state.seat=vault.seat
    else if(phase!=='land')state.seat=null
    state.jump=pose()
    state.gripping=Boolean(grab)
    state.holding=phase==='hang'&&held
    return state
  }
  reset(p.x,p.z,root.rotation.y)
  return {state,frame,jump,releaseJump,pounce,reset}
}

// A clear view over the seats can still point straight through a riser.
// Sweep a shoulder on either side of the intended stride. Start narrow so
// Hummer can steer away even if his paws are already against the corner.
export function aisleClear(p,q){
  const {x,z}=p,dx=q.x-x,dz=q.z-z
  if(abs(x-centre.x)>abs(dx)+14*PLAN||abs(z-centre.z)>abs(dz)+13*PLAN)return true
  const len=hypot(dx,dz),n=Math.ceil(len/.16)
  let footing=amphitheatreHeight(x,z)
  // Start with a centimetre near a polygon corner and double to full steps.
  for(let i=1/16;i<=n;i+=min(i,1)){
    const t=i/n,u=x+t*dx,v=z+t*dz,r=min(.34/len,t*.32)
    const next=amphitheatreHeight(u,v)
    if(next>footing+.26||amphitheatreHeight(u-dz*r,v+dx*r)>footing+.26||
      amphitheatreHeight(u+dz*r,v-dx*r)>footing+.26)return false
    footing=next
  }
  return true
}

// Use the same wall, step and water checks for joining a trail and
// looking ahead along it. Grid points omit the ground height.
export function trailClear(terrain,grounded,point,margin=.325){
  const origin={x:grounded.x,y:(grounded.y??terrain.base(grounded.x,grounded.z))+.48,z:grounded.z}
  // A cat at the edge of a wall can already be inside the route's
  // extra clearance. Allow him to leave along the actual movement
  // radius for one short stride, then require the full margin again.
  const end={x:point.x,z:point.z,y:(point.y??terrain.base(point.x,point.z))+.48}
  if(terrain.sight(origin,end,margin,.06)<1){
    if(terrain.floor(origin.x,origin.z,Infinity,.325)<=origin.y-.06)return false
    const f=Math.min(1,2.8/hypot(origin.x-end.x,origin.z-end.z))
    const edge={x:origin.x+(end.x-origin.x)*f,y:origin.y+(end.y-origin.y)*f,z:origin.z+(end.z-origin.z)*f}
    if(terrain.sight(origin,edge,bodyRadius(CAT_SCALE),.06)<1||terrain.sight(edge,end,.325,.06)<1)return false
  }
  if(!aisleClear(origin,end))return false
  // A line of sight across the pool need not be a walking route.
  if(terrain.water&&!terrain.water(origin.x,origin.z)&&!terrain.water(end.x,end.z)){
    const n=Math.ceil(hypot(origin.x-end.x,origin.z-end.z)/.56)
    for(let i=1;i<n;i++)if(terrain.water(origin.x+(end.x-origin.x)*i/n,origin.z+(end.z-origin.z)*i/n,.36))return false
  }
  return true
}

// A coarse walkable graph yields breadcrumbs that also lead around blind corners.
export function navigatorFor(terrain){
  const {west,east,north,south}=limit
  const size=1.4,w=Math.ceil((east-west)/size)+1,h=Math.ceil((south-north)/size)+1,n=w*h
  const walk=new Uint8Array(n)
  const index=(x,z)=>clamp(Math.round((x-west)/size),1,w-2)+clamp(Math.round((z-north)/size),1,h-2)*w
  const world=i=>({x:west+(i%w)*size,z:north+Math.floor(i/w)*size})
  for(let i=0;i<n;i++){
    const {x,z}=world(i)
    if(x<=west+1||x>=east-1||z<=north+1||z>=south-1||
      terrain.water(x,z,size/2)||terrain.floor(x,z,Infinity,.54)>.26)continue
    // A curved tier can cross the segment between two otherwise open
    // samples. Test the edges and corners of each cell in the stands.
    if(abs(x-centre.x)<14*PLAN&&abs(z-centre.z)<13*PLAN){
      const d=size/2
      if(terrain.base(x-d,z)>.26||terrain.base(x+d,z)>.26||terrain.base(x,z-d)>.26||terrain.base(x,z+d)>.26||
        terrain.base(x-d,z-d)>.26||terrain.base(x-d,z+d)>.26||terrain.base(x+d,z-d)>.26||terrain.base(x+d,z+d)>.26)continue
    }
    walk[i]=1
  }
  let last='',dist=new Int32Array(n),queue=new Int32Array(n)
  const dirs=[1,-1,w,-w]
  function next(p,target){
    if(!target)return []
    if(terrain.water(target.x,target.z)){
      const deck=nearestDeck(target,terrain)
      if(!deck)return []
      target={x:deck.toX,z:deck.toZ,y:pool.deck}
    }
    const goal=index(target.x,target.z)
    if(goal!==last){
      last=goal;dist.fill(99999)
      let a=0,b=1
      dist[goal]=0;queue[0]=goal
      while(a<b){
        const cell=queue[a++]
        for(const d of dirs)if(walk[cell+d]&&dist[cell+d]===99999){
          dist[cell+d]=dist[cell]+1;queue[b++]=cell+d
        }
      }
    }
    const path=[]
    let cell=index(p.x,p.z)
    if(dist[cell]===99999){
      // A cheaper cell can be behind a pier. Check shoulder clearance
      // plus half a sight sample on the way out of a narrow recess.
      // Dropping off a perch may cross its support in the sight test.
      const raised=p.y>terrain.base(p.x,p.z)+.26,margin=bodyRadius(CAT_SCALE)+.09
      const origin=cell,column=origin%w
      let near=Infinity
      for(let a=-6;a<=6;a++)for(let b=-6;b<=6;b++){
        const j=origin+a+w*b
        if(column+a<0||column+a>=w||j<0||j>=n||dist[j]===99999)continue
        const cost=a*a+b*b+dist[j]*.9
        if(cost>=near)continue
        const point=world(j)
        if(raised?aisleClear(p,point):trailClear(terrain,p,point,margin)){near=cost;cell=j}
      }
    }
    for(let j=0;j<n&&dist[cell]<99999&&dist[cell]>0;j++){
      path.push(world(cell))
      let best=cell,score=Infinity
      for(const d of dirs){
        if(dist[cell+d]>=dist[cell]||!walk[cell+d]&&cell+d!==goal)continue
        const v=world(cell+d)
        const e=(target.x-v.x)**2+(target.z-v.z)**2
        if(e<score){best=cell+d;score=e}
      }
      if(best===cell)break
      cell=best
    }
    path.push(target)
    return path
  }
  return next
}
