// node tests/departure.mjs
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Scene} from 'three'
import {createAdventure} from '../src/adventure.js'
import {building} from '../src/architecture.js'
import {placement,siteBox} from '../src/campus-props.js'
import {destinations} from '../src/doors.js'
import {createCamera} from '../src/camera.js'
import {blocks,cats,readingLedge,surfaces} from '../src/layout.js'
import {createGround,motor,navigatorFor} from '../src/physics.js'
import {butterflies,distance} from '../src/progress.js'
import {CAT_SCALE,bodyRadius,mapPoint,metres} from '../src/scale.js'

// Use the recessed facades and piers from the campus. A rectangular
// envelope would hide the difference between a wall and a clear passage.
const terrain=createGround()
for(const [kind,x,z,w,d,h,turn,name] of blocks){
  if(name!=='AC 02'&&name!=='AC 04'&&name!=='Mess')continue
  const site=placement(x,z,turn*Math.PI/2)
  for(const [u,v,width,depth,top] of building(kind,w,d,h,name).userData.solids)
    siteBox(terrain.solid,site,u,v,width,depth,top)
}
const shelf=readingLedge
terrain.solid(shelf.x,shelf.z,shelf.w,shelf.d,shelf.h).readingLedge=true
// A short test rail beside the east deck puts the first pool departure
// inside the extra clearance too. The north deck stays unobstructed.
const pool=surfaces.pool,east=pool.x+pool.waterW/2+1
terrain.solid(east,pool.z+.335,1,.2,1.4)
const world={terrain,scene:new Scene(),perches:[],low:true,route:navigatorFor(terrain)}
const quest=createAdventure(world,{effect(){}},()=>{},()=>{})
const root=new Group(),p=root.position
root.scale.setScalar(CAT_SCALE)
const move=motor(root,terrain),camera=new PerspectiveCamera(48,320/568,.026,735)
const rig=createCamera(world,camera),cat={root}

// Reproduce a tracker tap, the camera settling, then one full forward
// stick gesture. Use simulated time so a busy GPU cannot shorten the run.
function sprint(start,target,fps,label){
  const dt=1/fps
  let time=0
  move.reset(start.x,start.z,start.angle)
  rig.reset(p,start.angle)
  quest.reset(true)
  function advance(seconds,moving=false){
    for(let i=0;i<Math.round(seconds*fps);i++){
      const yaw=rig.steer(0,moving?1:0,dt)
      const m=move.frame(dt,moving?Math.sin(yaw):0,moving?Math.cos(yaw):0,moving)
      time+=dt
      quest.update(time,dt,p,'',0,moving,m.jumping,root.rotation.y)
      m.moving=moving
      rig.frame(time,dt,cat,m)
      assert(!m.jumping&&!m.swimPhase&&!terrain.water(p.x,p.z,.3),label+' left the walking surface')
      assert(terrain.floor(p.x,p.z,Infinity,bodyRadius(CAT_SCALE)-.005)<=p.y+.26,label+' entered a solid')
    }
  }
  advance(.3)
  assert(quest.track(target),label+' missing target')
  const point=quest.bearing()
  for(let i=0,n=Math.ceil(distance(p,point)/.1);i<=n;i++){
    const t=i/n
    assert(!terrain.water(p.x+(point.x-p.x)*t,p.z+(point.z-p.z)*t,.25),label+' aimed across the pool')
  }
  if(target.type==='room'){
    // The first grid segment feeds the prints. The tracker can look
    // farther along the trail. Neither may cut through the pier.
    for(const end of [quest.snapshot().route[1],point]){
      const n=Math.ceil(distance(p,end)/.04)
      for(let i=1;i<=n;i++){
        const x=p.x+(end.x-p.x)*i/n,z=p.z+(end.z-p.z)*i/n
        assert(terrain.floor(x,z,Infinity,bodyRadius(CAT_SCALE))<=p.y+.26,label+' aimed through a pier')
      }
    }
  }
  rig.face(Math.atan2(point.x-p.x,point.z-p.z))
  advance(.9)
  advance(.7,true)
  assert(metres(distance(start,p))>2.4,label+' made too little progress')
  return point
}

// Positions and yaw at two corners from a 320 × 568 touch run.
// The waypoint may vary. The first stride should follow the wall.
const corners=[
  {name:'AC 04 toward Footnote',x:-45.603,z:-59.745,deg:107.518,dx:1,dz:0,
    target:{type:'cat',index:cats.findIndex(c=>c.ledge)}},
  {name:'AC 02 toward the amphitheatre',x:68.623,z:10.31,deg:-152.47,dx:0,dz:-1,
    target:{type:'stage',index:0}}
]
const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem(){}}})
try{
  for(const {name,x,z,deg,dx,dz,target} of corners){
    let shortest=Infinity
    for(const fps of [30,60,120])for(const offset of [-.6,0,.6]){
      const start={x:x+dx*offset,z:z+dz*offset,angle:deg*Math.PI/180}
      const label=name+' at '+fps+' Hz, offset '+offset
      const waypoint=sprint(start,target,fps,label)
      const along=q=>metres((q.x-start.x)*dx+(q.z-start.z)*dz)
      assert(along(waypoint)>1.6,label+' chose a short outward nudge')
      assert(along(p)>2.5,label+' failed to travel along the wall')
      shortest=Math.min(shortest,along(p))
    }
    console.log(name,'advanced at least',shortest.toFixed(2),'m in 0.7 s')
  }

  // Reopening the Dining Hall trail beside an arcade pier used to
  // select a cheaper cell on the opposite side of the column.
  const dining={type:'room',index:destinations.findIndex(d=>d.slug==='dining')}
  for(const [name,x,z,angle] of [
    ['AC 02',27.2123,115.7968,0],
    ['Dining Hall',95.1294,173.4226,-Math.PI/2],
  ])for(const fps of [30,60,120]){
    sprint({x,z,angle},dining,fps,name+' pier at '+fps+' Hz')
  }
  console.log('Dining Hall prints and tracker cleared both piers.')

  for(const [x,z,goal] of [
    [east,pool.z,mapPoint(-55,-93)],
    [pool.x,pool.z-pool.waterD/2-1,mapPoint(24,-70)]
  ]){
    const index=butterflies.findIndex(b=>distance(b,goal)<.01)
    assert(index>=0&&terrain.water(x+.1*(goal.x-x),z+.1*(goal.z-z)),'expected a target across the water')
    sprint({x,z,angle:Math.atan2(goal.x-x,goal.z-z)},{type:'butterfly',index},60,'Pool deck')
  }
  console.log('Both routes around the pool kept the waypoint and cat on land.')
}finally{
  if(storage)Object.defineProperty(globalThis,'localStorage',storage)
  else delete globalThis.localStorage
}
