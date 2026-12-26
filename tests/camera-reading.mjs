import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Vector3} from 'three'
import {createGround,motor} from '../src/physics.js'
import {readingLedge} from '../src/layout.js'
import {CAT_SCALE} from '../src/scale.js'
import {createCamera} from '../src/camera.js'

const {x,z,w,d,h,reach}=readingLedge
const {PI,sin,cos,abs}=Math
const ground=createGround(),box=ground.solid(x,z,w,d,h)
const root=new Group()
root.scale.setScalar(CAT_SCALE)
const m=motor(root,ground)
let cases=0,frames=0,failures=0
const camera=new PerspectiveCamera(51,1.78,.026,735),rig=createCamera({terrain:ground},camera)
const point=new Vector3()
function trial(fps,ox,oz,yaw,mode,assist=true,follow=false){
  box.readingLedge=assist
  m.reset(x+ox,z+oz,yaw)
  if(follow)rig.reset(root.position,yaw)
  m.jump(mode!=='tap')
  const dt=1/fps,events=[]
  let phase='',dropped=false,blocked=0
  for(let i=0;i<fps*2.85;i++){
    const prev=m.state.jump
    const drop=mode==='drop'&&prev?.phase==='hang'
    const bearing=prev?.wallYaw??yaw
    const state=m.frame(dt,drop?-sin(bearing):0,drop?-cos(bearing):0)
    events.push(...state.events)
    phase=state.jump?.phase
    if(drop)dropped=true
    if(follow){
      rig.frame(i*dt,dt,{root},state)
      const target=point.copy(root.position)
      target.y+=.97*CAT_SCALE
      if(ground.sight(target,camera.position,.085,.08)<1)blocked++
    }
    frames++
  }
  cases++
  const q=root.position
  const success=mode==='drop'?dropped&&q.y===0&&events.includes('miss'):
    mode==='hold'?phase==='hang'&&m.state.holding:
    events.includes('climb')&&q.y===h&&abs(q.x-x)<w/2-.35&&abs(q.z-z)<d/2-.35
  const near=Math.hypot(Math.max(0,abs(ox)-w/2),Math.max(0,abs(oz)-d/2))<=reach+1e-6
  const good=assist&&near?success&&events.includes('catch'):!events.includes('catch')
  if(!good||blocked){
    if(++failures<9)console.log({fps,ox,oz,yaw,mode,assist,phase,events,end:[q.x-x,q.y,q.z-z],blocked})
  }
}
for(const fps of [24,30,60,144]){
  for(const s of [-1,1])for(const side of [-1,1]){
    for(const gap of [.245,.411,.85,reach]){
      for(const mode of ['tap','hold','drop']){
        for(const yaw of [0,PI*.51,PI,-PI*.5]){
          trial(fps,s*(w/2+gap),side*(d/2-.014),yaw,mode)
          trial(fps,side*w*.14,s*(d/2+gap),yaw,mode,true,gap===reach)
          trial(fps,s*(w/2+gap/Math.SQRT2),side*(d/2+gap/Math.SQRT2),yaw,mode)
        }
      }
    }
    trial(fps,0,s*(d/2+reach+.01),0,'tap')
    trial(fps,0,s*(d/2+.63),0,'tap',false)
  }
}
assert.equal(failures,0,'Reading ledge catch, drop or visibility mismatch')
console.log(cases,'reading ledge cases,',frames,'frames')
