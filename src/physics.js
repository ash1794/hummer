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
    return -1.2*u*u*(3-2*u)
  }
  function floor(x,z,ceiling=Infinity,margin=.11){
    let height=base(x,z)
    const local=cells.get(key(x,z))
    if(local) for(const b of local)if(b.h<=ceiling&&b.h>height&&x>b.left-margin&&x<b.right+margin&&z>b.front-margin&&z<b.back+margin)height=b.h
    return height
  }
  function glide(p,dx,dz,r=.36){
    const y=p.y+.45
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
  return {solid,solids,base,floor,glide,sight}
}

export function motor(root,terrain){
  const p=root.position
  let vx=0,vz=0,vy=0,touch=true,coyote=.1,buffer=0,leap=0,stopped=0
  const state={speed:0,jumping:false,turn:0,floor:0,land:0}
  function reset(x,z,angle){
    p.set(x,terrain.floor(x,z),z);root.rotation.y=angle
    vx=vz=vy=leap=buffer=stopped=0;touch=true
    Object.assign(state,{speed:0,jumping:false,turn:0,floor:p.y,land:0})
  }
  function jump(){buffer=.15}
  function pounce(){
    if(!touch)return false
    const a=root.rotation.y
    vx=sin(a)*10;vz=cos(a)*10;vy=5.15;leap=.29;touch=false;coyote=0
    return true
  }
  function frame(dt,x,z,sprint=false){
    const mag=min(1,hypot(x,z))
    const speed=sprint?10:4.6
    if(mag>.05)stopped=0;else stopped+=dt
    state.turn=0
    if(leap<=0){
      const a=touch?14:5
      vx=toward(vx,speed*x,a,dt);vz=toward(vz,speed*z,a,dt)
      if(mag>.05){
        const turn=wrap(Math.atan2(x,z)-root.rotation.y)
        const d=clamp(turn,-dt*11,dt*11)
        state.turn=d/dt/11;root.rotation.y+=d
      }
    }
    coyote=touch?.1:coyote-dt
    if(buffer>0&&coyote>0){vy=10.3;touch=false;coyote=0;buffer=0}
    buffer-=dt;leap-=dt
    const steps=max(1,Math.ceil(dt*100)),sub=dt/steps
    let traveled=0
    state.land*=Math.exp(-15*dt)
    for(let i=0;i<steps;i++){
      const ox=p.x,oz=p.z
      terrain.glide(p,sub*vx,sub*vz)
      traveled+=hypot(p.x-ox,p.z-oz)
      const floor=terrain.floor(p.x,p.z,p.y+.46,.36)
      state.floor=floor
      if(touch&&floor>=p.y-.45) p.y=floor
      else touch=false
      if(!touch){
        vy-=23*sub;p.y+=vy*sub
        if(p.y<=floor){
          state.land=clamp(-vy/11,0,1);p.y=floor;vy=0;touch=true
        }
      }
    }
    state.jumping=!touch
    state.speed=toward(state.speed,min(1,traveled/max(dt,.001)/10),18,dt)
    state.idle=stopped
    return state
  }
  return {state,frame,jump,pounce,reset}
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
      let near=Infinity
      for(let a=-6;a<=6;a++)for(let b=-6;b<=6;b++){
        const j=cell+a+w*b,cost=a*a+b*b+dist[j]*.9
        if(cost<near&&dist[j]<99999){near=cost;cell=j}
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
