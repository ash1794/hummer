// node tests/field-roll.mjs
import assert from 'node:assert/strict'
import {Group} from 'three'
import {fieldRoll} from '../src/field-roll.js'
import {getArea,surfaces} from '../src/layout.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE,METRES} from '../src/scale.js'

const root=new Group(),p=root.position,field=surfaces.cricket
root.scale.setScalar(CAT_SCALE)
const ground=createGround(),move=motor(root,ground)
const x=field.x+.45*field.w,z=field.z
const fixed=n=>Number(n.toFixed(4))
const rows=[]
for(let i=0;i<36;i++){
  const r=i*Math.PI/18
  assert.equal(getArea(field.x+.475*field.w*Math.cos(r),z+.475*field.d*Math.sin(r)),'Sunken Field')
}
assert.equal(getArea(field.x,z-.59*field.d),'Faculty Housing 2')
for(const hz of [30,60,120])for(const yaw of [0,Math.PI/2,Math.PI]){
  move.reset(x,z,yaw)
  const start=p.clone(),path=fieldRoll(root,ground)
  assert(path)
  let before=p.clone(),peak=0
  for(let i=1;i<=5.4*hz;i++){
    const t=i/hz,state=move.frame(1/hz,0,0)
    path.advance(t,state)
    assert.equal(p.y,ground.base(p.x,p.z))
    assert.equal(state.floor,p.y)
    assert.equal(state.speed,0)
    assert.equal(root.rotation.y,yaw)
    assert(p.x<=before.x&&p.y<=before.y&&p.z===z,'Uphill or sideways drift')
    if(t>2.51&&t<2.94)assert(p.equals(before),'Slide while belly-up')
    peak=Math.max(peak,p.distanceTo(before)*hz)
    before.copy(p)
  }
  const travel=(x-p.x)*METRES,drop=(start.y-p.y)*METRES
  assert(travel>.09&&travel<.42&&drop>.02&&drop<.13)
  assert(peak*METRES<.47)
  rows.push({hz,yaw:fixed(yaw),metres:fixed(travel),drop:fixed(drop)})
}
// Flat centre, top and foot of the bank, a different lawn and a perch.
for(const offset of [0,.4,.5,.65]){
  move.reset(field.x+offset*field.w,z,0)
  assert.equal(fieldRoll(root,ground),null)
}
move.reset(x,z,0)
p.y+=.55
assert.equal(fieldRoll(root,ground),null)
move.reset(x,z,0)
assert.equal(fieldRoll(root,createGround(true)),null)
ground.solid(x-1.22,z,.2,.2,.46)
assert.equal(fieldRoll(root,ground),null,'Swept a solid')
console.table(rows)
