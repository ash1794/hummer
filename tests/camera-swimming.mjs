import {Group,PerspectiveCamera,Scene,Vector3} from 'three'
import assert from 'node:assert/strict'
import {createGround,motor,navigatorFor} from '../src/physics.js'
import {createCamera} from '../src/camera.js'
import {surfaces} from '../src/layout.js'
import {CAT_SCALE} from '../src/scale.js'
import {placeProps} from '../src/props.js'

const {abs,atan2,hypot,PI}=Math
const terrain=createGround(),root=new Group()
placeProps(new Scene(),terrain.solid)
root.scale.setScalar(CAT_SCALE)
const m=motor(root,terrain),p=root.position
const {x,z,deck,waterW,waterD,y}=surfaces.pool
const hw=waterW/2,hd=waterD/2
const camera=new PerspectiveCamera(54,16/9,.026,735),rig=createCamera({terrain},camera)
const q=new Vector3(),cat={root}
let cases=0,frames=0,t=0,deep=0
function nearDeck(){
  assert(!terrain.water(p.x,p.z,.34),'not safely on dry land '+p.toArray())
  assert(abs(p.y-deck)<.001,'wrong height '+p.toArray())
  assert(terrain.floor(p.x,p.z,Infinity,.39)<=deck+.001,'exit through rail or block')
  assert.equal(m.state.swimPhase,'')
  assert.equal(m.state.swim,0)
  assert.equal(m.state.jumping,false)
}
function frame(dt,dx=0,dz=0,sprint=false){
  const s=m.frame(dt,dx,dz,sprint)
  s.moving=!!dx||!!dz
  rig.frame(t+=dt,dt,cat,s)
  assert(terrain.sight(q.copy(p).setY(p.y+CAT_SCALE*(.97-.21*s.swim)),camera.position,.085,.08)===1,'camera blocked '+p.toArray())
  assert(Number.isFinite(camera.fov))
  assert(s.swim>=0&&s.swim<=1)
  if(s.swimPhase){
    assert.equal(s.jumping,false)
    assert.equal(s.jump,null)
    if(s.swimPhase!=='climb')assert.equal(p.y,y)
  }
  frames++
  return s
}
for(const fps of [24,60,144]){
  const dt=1/fps
  for(const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    for(const ds of [-4.2,0,4.2])for(const mode of ['trot','sprint','pounce']){
      const a=atan2(-nx,-nz)
      m.reset(x+nx*(hw+1.42)+ds*nz,z+nz*(hd+1.42)+ds*nx,a)
      rig.reset(p,a)
      for(let i=0;i<fps;i++)frame(dt,-nx,-nz,mode==='sprint')
      nearDeck()
      assert((p.x-x)*nx+(p.z-z)*nz<(nx?hw:hd)+.44)
      if(mode==='pounce')assert(m.pounce())
      else m.jump(true)
      const phases=new Set()
      for(let i=0;i<fps*9;i++){
        const forward=i<fps*.79
        const s=frame(dt,forward?-nx:0,forward?-nz:0,mode==='sprint')
        if(s.swimPhase){
          phases.add(s.swimPhase)
          if(s.swimPhase==='paddle'){
            m.jump(true)
            assert(!m.pounce())
          }
        }else if(phases.size)break
      }
      assert.deepEqual([...phases],['splash','paddle','climb'])
      nearDeck()
      assert((p.x-x)*nx+(p.z-z)*nz>(nx?hw:hd),'wrong bank')
      const prev=p.clone()
      for(let i=0;i<Math.ceil(fps*.33);i++)frame(dt,nx,nz)
      assert(prev.distanceTo(p)>.7,'control did not resume '+[fps,nx,nz,mode,ds,prev.toArray(),p.toArray(),root.rotation.y])
      cases++
    }
  }
  // Include the gap between the handrails, each starting block and
  // the pool centre, including recovery from an old saved position.
  camera.aspect=390/844
  const entries=[[0,0],[-hw+.04,-15.17],[-hw+.04,15.17],[-hw+.45,-15.4],[-hw+.45,15.4],
    [-hw+.21,-hd+.22],[hw-.05,-hd+.03],[hw-.05,hd-.03],[-hw+.02,hd-.03]]
  for(let i=0;i<8;i++)entries.push([(i-3.5)*2.5/.6,hd-2.68])
  for(const [u,v] of entries){
    m.reset(x+u,z+v,PI/2)
    rig.reset(p,PI/2)
    assert(m.state.swimPhase,'no recovery '+[u,v])
    const start=p.clone()
    for(let i=0;i<fps*13&&m.state.swimPhase;i++)frame(dt)
    nearDeck()
    const limit=Math.min(hw-abs(u),hd-abs(v))+2.79
    assert(start.distanceTo(p)<limit,'long detour '+[u,v,p.x-x,p.z-z])
    cases++
  }
  camera.aspect=16/9
}
for(let i=0;i<80;i++)for(let j=0;j<100;j++){
  const a=x+waterW*(i/80-.5)+.021,b=z+waterD*(j/100-.5)+.022
  m.reset(a,b,0)
  if(p.y<=deck+.001){assert(m.state.swimPhase,'no recovery '+[a-x,b-z]);deep++}
}
const nav=navigatorFor(terrain)
const west={x:x-hw-6,z},east={x:x+hw+6,z},south={x,z:z+hd+5},north={x,z:z-hd-5}
for(const [a,b] of [[west,east],[north,south],[west,{x,z}],[east,{x,z}]]){
  let prev=a
  for(const next of nav(a,b)){
    const n=Math.ceil(hypot(next.x-prev.x,next.z-prev.z)/.18)
    for(let k=0;k<=n;k++){
      const u=n?k/n:1
      assert(!terrain.water(prev.x+(next.x-prev.x)*u,prev.z+(next.z-prev.z)*u,.31),'route crosses water')
    }
    prev=next
  }
}
console.log({cases,frames,recoverableStarts:deep})
