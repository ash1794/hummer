import {amphitheatreHeight} from './props.js'
import {clamp,limit,wrap,toward} from './layout.js'
const {abs,hypot,sin,cos,max,min}=Math

// A square cell index keeps both the camera and feet clear of solid objects.
export function createGround(){
  const solids=[],cells=new Map()
  const key=(x,z)=>(Math.floor(x/8)+20)*100+Math.floor(z/8)+20
  function solid(x,z,w,d,h){
    const box={x,z,left:x-w/2,right:x+w/2,front:z-d/2,back:z+d/2,h}
    solids.push(box)
    for(let i=Math.floor((box.left-1)/8);i<=Math.floor((box.right+1)/8);i++)
      for(let j=Math.floor((box.front-1)/8);j<=Math.floor((box.back+1)/8);j++){
        const k=key(i*8,j*8)
        if(!cells.has(k))cells.set(k,[])
        cells.get(k).push(box)
      }
  }
  function base(x,z){
    if(abs(x+10)<14 && abs(z)<13)return amphitheatreHeight(x,z)
    if(abs(x+34)<7.5 && abs(z-37)<13.5)return .064
    if(abs(x+47)<19 && abs(z+87)<26)return .055
    if(abs(x-29)<6.5 && abs(z+92)<14.5)return .14
    // Smoothly descend the cricket slope at the edge of Sunken Field.
    const r=hypot((x+46)/18,z/17)
    const u=clamp((1-r)*5,0,1)
    return u>0 ? -1.2*u*u*(3-2*u) : 0
  }
  function floor(x,z,ceiling=Infinity,margin=.11){
    let height=base(x,z)
    const local=cells.get(key(x,z))
    if(local) for(const b of local)if(b.h<=ceiling&&b.h>height&&x>b.left-margin&&x<b.right+margin&&z>b.front-margin&&z<b.back+margin)height=b.h
    return height
  }
  function glide(p,dx,dz,r=.36,step=.27){
    const y=p.y+step
    p.x=clamp(p.x+dx,limit.west+r,limit.east-r)
    let local=cells.get(key(p.x,p.z))
    if(local) for (const b of local){
      if(b.h>y&&p.z>b.front-r&&p.z<b.back+r&&p.x>b.left-r&&p.x<b.right+r) p.x=p.x<b.x?b.left-r:b.right+r
    }
    p.z=clamp(p.z+dz,limit.north+r,limit.south-r)
    local=cells.get(key(p.x,p.z))
    if(local) for (const b of local){
      if(b.h>y&&p.z>b.front-r&&p.z<b.back+r&&p.x>b.left-r&&p.x<b.right+r) p.z=p.z<b.z?b.front-r:b.back+r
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
  return {solid,solids,base,floor,glide,sight,near}
}

export function motor(root,terrain){
  const p=root.position
  const scale=root.scale?.x||1
  const radius=.32*scale+.04
  const height=()=>(touch?.26:.035)
  const ease=u=>u*u*(3-2*u)
  const mix=(a,b,t)=>a+(b-a)*t
  let vx,vz,vy,touch,coyote,buffer,stopped,phase,age,grab,launch,flight,impact,cancel
  const events=[]
  let held=false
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
    p.set(x,terrain.floor(x,z),z)
    root.rotation.y=angle
    vx=vz=vy=buffer=stopped=age=flight=impact=cancel=0
    grab=null;held=false;phase='';touch=true;coyote=.105;launch=p.y
    events.length=0
    Object.assign(state,{speed:0,jumping:false,turn:0,floor:p.y,land:0,idle:0,jump:null})
  }
  function jump(holding=false){
    held=holding
    if(phase!=='hang'&&phase!=='pull'&&!grab)buffer=.16
  }
  function releaseJump(){held=false}
  function pounce(){
    if(!touch||phase==='gather')return false
    const a=root.rotation.y
    vx=sin(a)*8.7;vz=cos(a)*8.7;vy=5.15;touch=false;launch=p.y;coyote=buffer=flight=0
    transition('pounce')
    events.push('takeoff')
    return true
  }
  // A catch is determined by the arc, facing and actual paw clearance.
  // A glancing approach or a lip just out of reach results in a slip.
  function seek(){
    const fx=sin(root.rotation.y),fz=cos(root.rotation.y)
    let best=null
    for(const box of terrain.near(p.x,p.z)){
      const y=box.h-p.y
      if(y<.21||y>scale*2.10||box.h<launch+1.54||box.h>6.4)continue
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
      const success=approach>.68&&room>=.153*scale&&y<=scale*1.68&&dy<3.62
      best={px,pz,gx,gz,mx,mz,y,dist,depth,top:box.h,success}
    }
    return best
  }
  function latch(lip){
    grab=lip;buffer=0
    const {mx,mz,top,px,pz}=lip
    Object.assign(grab,{fromX:p.x,fromZ:p.z,fromY:p.y,angle:root.rotation.y,
      x:px-mx*.824*scale,z:pz-mz*.824*scale,hangY:top-scale*1.51})
    vx=vz=vy=0
    transition('reach')
  }
  function climb(dt,x,z){
    const g=grab
    const {mx,mz,top,gx,gz}=g
    const aim=Math.atan2(mx,mz)
    if(phase==='reach'){
      const u=ease(clamp(age/.106,0,1))
      root.rotation.y=g.angle+wrap(aim-g.angle)*u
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
      const d=mix(-.55*scale,min(g.depth*.5,.51*scale),u)
      p.x=g.px+mx*d;p.z=g.pz+mz*d
      p.y=top+sin(Math.PI*u)*.068
      if(age>=.174){
        touch=true;grab=null;impact=.46;transition('land')
      }
    }else{
      const u=clamp(age/.19,0,1)
      if(!g.lose)g.lose=p.y
      p.x=g.x-mx*.205*u;p.z=g.z-mz*.205*u;p.y=g.lose-.37*u*u
      if(u===1){
        vy=-3.65;vx=-mx*1.14;vz=-mz*1.14;cancel=.34
        grab=null;transition('fall')
      }
    }
    state.floor=terrain.floor(p.x,p.z,p.y+.1,radius)
  }
  function pose(){
    if(!phase||phase==='pounce')return null
    let grip=null
    const duration={gather:.083,rise:.407,reach:.106,hang:.248,pull:.328,slip:.19,fall:.37,land:.215,crest:.174}
    if(grab&&phase!=='crest'&&phase!=='slip'&&(phase!=='reach'||grab.success)){
      const a=root.rotation.y,dx=grab.gx-p.x,dz=grab.gz-p.z
      grip={x:(dx*cos(a)-dz*sin(a))/scale,y:(grab.top-p.y)/scale,z:(dx*sin(a)+dz*cos(a))/scale}
    }
    return {phase:phase==='crest'?'land':phase,u:clamp(age/duration[phase],0,1),vy,grip}
  }
  function frame(dt,x,z,sprint=false){
    events.length=0
    const mag=hypot(x,z)
    if(mag>1){x/=mag;z/=mag}
    const speed=sprint?9.25:4.17
    if(mag>.05||!touch)stopped=0;else stopped+=dt
    state.turn=0
    const steps=max(1,Math.ceil(dt*120)),sub=dt/steps
    let traveled=0
    for(let i=0;i<steps;i++){
      age+=sub
      if(grab){climb(sub,x,z);continue}
      if(phase==='land'&&age>.215)transition('')
      cancel=max(0,cancel-sub)
      if(touch)coyote=.108
      else coyote-=sub
      if(buffer>0&&coyote>0&&phase!=='gather'){
        buffer=0;coyote=0
        transition('gather')
      }
      buffer=max(0,buffer-sub)
      if(phase==='gather'&&age>=.083){
        vy=10.3;touch=false;launch=p.y;coyote=flight=0;transition('rise')
      }
      if(!touch)flight+=sub
      if(phase!=='pounce'&&cancel<=0){
        const response=touch?18:(mag>.03?5.6:2.2)
        const amount=phase==='gather'?.34:1
        vx=toward(vx,speed*x*amount,response,sub);vz=toward(vz,speed*z*amount,response,sub)
        if(mag>.05){
          const d=clamp(wrap(Math.atan2(x,z)-root.rotation.y),-sub*12,sub*12)
          state.turn+=d/max(dt,.0001)/12;root.rotation.y+=d
        }
      }
      const ox=p.x,oz=p.z
      terrain.glide(p,sub*vx,sub*vz,radius,height())
      traveled+=hypot(p.x-ox,p.z-oz)
      const floor=terrain.floor(p.x,p.z,p.y+height(),radius+.001)
      state.floor=floor
      if(touch&&floor>=p.y-.38)p.y=floor
      else if(touch){
        touch=false;launch=p.y;flight=0
        if(phase!=='gather')transition('fall')
      }
      if(!touch){
        vy-=23*sub;p.y+=vy*sub
        if(phase==='rise'&&vy<=.07)transition('fall')
        if(phase==='fall'&&cancel<=0&&flight>.34&&vy>=-5.8&&p.y>launch+1.24){
          const lip=seek()
          if(lip){latch(lip);continue}
        }
        if(p.y<=floor){
          impact=clamp(-vy/11,.01,1)
          p.y=floor;vy=0;touch=true
          if(phase!=='gather')transition('land')
        }
      }
    }
    state.land=phase==='land'?impact*Math.exp(-age*13):0
    state.jumping=!touch
    state.speed=toward(state.speed,grab?0:clamp(traveled/max(dt,.001)/9.25,0,1),18,dt)
    state.idle=stopped
    state.jump=pose()
    state.gripping=Boolean(grab)
    state.holding=phase==='hang'&&held
    return state
  }
  reset(p.x,p.z,root.rotation.y)
  return {state,frame,jump,releaseJump,pounce,reset}
}

// A coarse walkable graph yields breadcrumbs that also lead around blind corners.
export function navigatorFor(terrain){
  const size=1.4,w=108,h=167,n=w*h
  const walk=new Uint8Array(n)
  const index=(x,z)=>clamp(Math.round((x+75)/size),1,w-2)+clamp(Math.round((z+121)/size),1,h-2)*w
  const world=i=>({x:(i%w)*size-75,z:Math.floor(i/w)*size-121})
  for(let i=0;i<n;i++){
    const {x,z}=world(i)
    if(x>-74&&x<73&&z>-120&&z<110&&terrain.floor(x,z,Infinity,.64)<.5)walk[i]=1
  }
  let last='',dist=new Int32Array(n),queue=new Int32Array(n)
  const dirs=[1,-1,w,-w]
  function next(p,target){
    if(!target)return []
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
      // A perch is above the walking grid. Search from its original cell
      // throughout, without wrapping between the east and west boundaries.
      const origin=cell,column=origin%w
      let near=Infinity
      for(let a=-6;a<=6;a++)for(let b=-6;b<=6;b++){
        const j=origin+a+w*b
        if(column+a<0||column+a>=w||j<0||j>=n||dist[j]===99999)continue
        const cost=a*a+b*b+dist[j]*.9
        if(cost<near){near=cost;cell=j}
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
