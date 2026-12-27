// Real skinned hands, camera prop, hearing, and the ground used in play.
import assert from 'node:assert/strict'
import {Group,Scene,Vector3} from 'three'
import {createLawn,lawnSpot} from '../src/lawn.js'
import {createGround,motor} from '../src/physics.js'
import {placeProps,chaiTable} from '../src/props.js'
import {scoreContext} from '../src/combos.js'
import {spawn} from '../src/layout.js'
import {CAT_SCALE,bodyRadius} from '../src/scale.js'

const {x,z}=lawnSpot,near=new Vector3(x+3.4,0,z+.3)
const sun=new Vector3(-.6,.47,.78).normalize()
const shadows={add(){}},terrain=createGround()
for(const hz of [24,60,120]){
  const root=new Group(),listeners=[{id:'before',x:0,y:0,z:0}]
  const world={terrain:hz===60?terrain:createGround(),listeners,perches:[]}
  const update=createLawn(root,listeners,world.terrain)
  update(0,0,spawn,false,shadows)
  listeners.push({id:'after',x:0,y:0,z:0})
  const [photo,friend]=root.children[0].children
  const triangles=()=>[photo,friend].reduce((n,m)=>n+m.geometry.index.count/3,0)
  assert.ok(triangles()<4500)
  const expressions=[photo,friend].map(m=>m.getObjectByName('plait'))
  const neutral=expressions.map(j=>j.position.y)
  const hand=photo.getObjectByName('hand1'),head=photo.getObjectByName('head')
  const last=new Vector3(),aim=new Vector3(),eye=new Vector3(),lens=new Vector3(),center=new Vector3()
  let minGap=1,speed=0
  const samples={}
  for(let frame=1;frame<=hz*22;frame++){
    const t=frame/hz,p=t<=2||t>12?spawn:near
    const voice=t>2&&t<2.7||t>9&&t<9.65
    update(t,1/hz,p,voice,shadows)
    root.updateMatrixWorld(true)
    center.set(-.09,-.17,-.026).applyMatrix4(hand.matrixWorld)
    const gap=center.distanceTo(eye.set(0,0,.036).applyMatrix4(head.matrixWorld))
    minGap=Math.min(gap,minGap)
    if(frame>1)speed=Math.max(speed,last.distanceTo(center)*hz)
    last.copy(center)
    if(frame%(hz/2))continue
    for(const m of [photo,friend]){
      m.skeleton.update()
      assert.ok(m.skeleton.boneMatrices.every(Number.isFinite))
    }
    aim.copy(near);aim.y+=.366;aim.sub(center).normalize()
    lens.set(0,0,-1).transformDirection(hand.matrixWorld)
    eye.set(0,0,1).transformDirection(head.matrixWorld)
    const score=scoreContext(world,p,'Mess Lawns',null,'grass')
    samples[t]={height:center.y,gaze:eye.dot(aim),cat:lens.dot(aim),sky:lens.dot(sun),heard:score.heard}
    if(t===4){
      assert.ok(triangles()<17000&&triangles()>12000)
      assert.ok(expressions.every((j,i)=>j.position.y>neutral[i]+.006),'both smile for Hummer')
    }
    if(t===14)assert.ok(expressions.every((j,i)=>Math.abs(j.position.y-neutral[i])<.0001))
  }
  assert.ok(samples[2].sky>.965)
  assert.ok(samples[2.5].gaze>.88&&samples[2.5].cat<.2,'eyes should lead the phone')
  assert.ok(samples[3.5].cat>.975&&samples[8.5].height<.75&&samples[10.5].cat>.975)
  assert.equal(samples[4].heard,'lawn-photo')
  assert.equal(samples[14].heard,null)
  assert.ok(speed<6&&minGap>.24,JSON.stringify({hz,speed,minGap}))
  const away={x:x+45,y:0,z}
  for(let i=0;i<4;i++){
    update(23+i,1/hz,away,false,shadows)
    assert.deepEqual(listeners.map(p=>p.id),['before','after'])
    assert.equal(root.children.length,0)
    update(23.5+i,1/hz,near,false,shadows)
    assert.equal(listeners.length,4)
    assert.equal(listeners.at(-2).attention,0)
  }
  console.log({hz,speed,minGap})
}

// Previous saves can predate either group. Rescue only a position now
// occupied by a person. Nearby safe stools must keep their exact position.
placeProps(new Scene(),terrain.solid)
const cat=new Group()
cat.scale.setScalar(CAT_SCALE)
const m=motor(cat,terrain),p=cat.position
const people=terrain.solids.filter(b=>b.occupied)
assert.equal(people.length,8)
const margin=bodyRadius(CAT_SCALE)
const inside=()=>people.some(b=>p.x>b.left-margin&&p.x<b.right+margin&&p.z>b.front-margin&&p.z<b.back+margin)
let saves=0,runs=0
for(const b of people)for(let i=0;i<12;i++){
  for(const x of [b.left,b.x,b.right])for(const z of [b.front,b.z,b.back]){
    m.reset(x,z,i*Math.PI/6)
    assert.ok(!inside()&&p.y===terrain.base(p.x,p.z)&&Math.hypot(p.x-x,p.z-z)<2.2)
    m.frame(1/60,0,0)
    assert.ok(!inside())
    saves++
  }
}
const seat=chaiTable.radius*Math.SQRT1_2
for(const sign of [-1,1]){
  const x=chaiTable.x+sign*seat,z=chaiTable.z+sign*seat
  m.reset(x,z,0)
  assert.ok(p.x===x&&p.z===z&&p.y>chaiTable.ground+.2&&p.y<chaiTable.top)
}
for(const action of ['jump','pounce','sprint'])for(const d of [1.6,2.1,2.5,2.9,3.3,3.75,4.1])for(let i=0;i<72;i++){
  const angle=i*Math.PI/36,vx=Math.sin(angle),vz=Math.cos(angle)
  m.reset(x-vx*d,z-vz*d,angle)
  if(p.y>0)continue
  if(action==='pounce')m.pounce()
  else m.jump()
  for(let j=0;j<140;j++){
    const state=m.frame(1/60,j<68?vx:0,j<68?vz:0,action==='sprint')
    assert.ok(!inside()&&!state.gripping,JSON.stringify({action,d,i,j,p}))
    if(!state.jumping)assert.ok(p.y<.05)
  }
  runs++
}
assert.equal(runs,1512)
console.log({saves,runs})
