// A timed game on the path. All spatial values are in the same units
// as the campus. dt belongs to the simulation, never the wall clock.
const {hypot,atan2,sin,cos,min,max,abs,PI,exp}=Math
export const whistle=45
export const bellStart={x:-27.89719626168224,z:131.8,angle:0}
const start=bellStart
const routes=[
  // Lateral centre, distance up path, stride, phase, pace
  [0,4,4.3,-.12,1.30],
  [-3.7,12.7,5.2,-.62,1.6],
  [3.75,21.9,4.5,1.22,1.57],
  [-1.4,30.6,6.1,2.1,1.72]
]
function places(id){
  const [centre,dz,length,phase,pace]=routes[id>>1]
  const side=id%2?1:-1
  const track={x:start.x+centre+side*.42,z:start.z+dz+side*.92,length,phase,pace}
  const x=track.x+length*sin(phase),z=track.z
  return {id,x,z,y:0,yaw:cos(phase)>0?PI*.5:-PI*.5,track,watch:0,d:hypot(x-start.x,z-start.z),want:'',
    clear:true,won:false,since:0,gait:0,speed:abs(cos(phase))}
}
const approach=(a,b,t)=>a+(b-a)*(1-exp(-t))
const clamp=n=>max(0,min(1,n))
function walk(a,cat,dt){
  const {track:r}=a
  let x=a.x,z=a.z,yaw=a.yaw
  if(!a.won){
    r.phase+=dt*r.pace/r.length*(1-clamp(a.watch))
    x=r.x+r.length*sin(r.phase)
  }
  const dx=x-a.x,dz=z-a.z
  const dist=hypot(dx,dz)
  const close=hypot(cat.x-x,cat.z-z)
  if(dist>.0003)yaw=atan2(dx,dz)
  if(a.won&&close<5||a.watch>.16&&dist<dt*.56)yaw=atan2(cat.x-x,cat.z-z)
  a.yaw+=atan2(sin(yaw-a.yaw),cos(yaw-a.yaw))*(1-exp(-dt*6.9))
  a.gait+=dist
  a.speed=approach(a.speed,min(1,dist/(dt*r.pace)),dt*12)
  a.x=x;a.z=z
}
export function field(createRules,terrain){
  const apply=createRules()
  const f={t:0,dt:0,cat:{...start,y:0,yaw:0,speed:0},actors:Array.from({length:8},(_,i)=>places(i)),
    action:'',age:0,move:'',hint:'Jump near them, then pose',key:'jump',count:0,done:false,message:'',notice:0,finishAt:0,
    say(text){this.message=text;this.notice=this.t+1.78}}
  const eye={x:0,y:0,z:0},target={x:0,y:0,z:0}
  function step(dt,p,move='',action='',age=0){
    if(f.done||!Number.isFinite(dt)||dt<=0)return f
    f.dt=min(dt,whistle-f.t)
    f.t+=f.dt
    if(whistle-f.t<1e-8)f.t=whistle
    f.cat=p
    f.move=move;f.action=action;f.age=age
    eye.x=p.x;eye.y=p.y+.375;eye.z=p.z
    for(const a of f.actors){
      walk(a,p,f.dt)
      a.d=hypot(p.x-a.x,p.z-a.z)
      target.x=a.x;target.y=2.21;target.z=a.z
      a.clear=!terrain||a.d<16&&terrain.sight(eye,target,.03,.04)>=.98
    }
    apply(f)
    for(const a of f.actors)if(a.won){
      if(!a.since)f.count++
      a.since+=dt
    }
    if(f.count===f.actors.length&&!f.finishAt)f.finishAt=f.t
    f.done=f.t>=whistle||f.finishAt>0&&f.t>=f.finishAt+1.2
    return f
  }
  return {step,f}
}
