// node tests/field-roll.mjs
import assert from 'node:assert/strict'
import {Group,Vector3} from 'three'
import {fieldRoll} from '../src/field-roll.js'
import {getArea,surfaces,actions} from '../src/layout.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE} from '../src/scale.js'

const root=new Group(),p=root.position,field=surfaces.cricket
root.scale.setScalar(CAT_SCALE)
const ground=createGround(),move=motor(root,ground)
const x=field.x+.45*field.w,z=field.z
const up=new Vector3(0,1,0),normal=new Vector3(),shadow=new Vector3()
for(let i=0;i<36;i++){
  const r=i*Math.PI/18
  assert.equal(getArea(field.x+.475*field.w*Math.cos(r),z+.475*field.d*Math.sin(r)),'Sunken Field')
}
assert.equal(getArea(field.x,z-.59*field.d),'Faculty Housing 2')
for(const hz of [30,60,120])for(const yaw of [0,Math.PI/2,Math.PI]){
  move.reset(x,z,yaw)
  const start=p.clone(),bank=fieldRoll(root,ground)
  assert(bank)
  for(let i=1;i<=actions.roll.duration*hz;i++){
    const t=i/hz,state=move.frame(1/hz,0,0)
    const weight=Math.min(1,t,actions.roll.duration-t)
    const residual=bank.align(weight,yaw)
    assert(p.equals(start),'Resting on the grass moved the player')
    assert.equal(state.floor,p.y)
    assert.equal(state.speed,0)
    assert.equal(root.rotation.y,yaw)
    // On the way down the limb solver takes the remaining slope.
    normal.copy(residual).normalize().applyQuaternion(bank.incline).applyQuaternion(root.quaternion)
    shadow.copy(up).applyQuaternion(bank.shadow)
    assert(shadow.x<-.1&&shadow.y>.8,'Missing bank slope')
    assert(normal.distanceTo(shadow)<1e-6,'Shoulder and shadow on different slopes')
    if(weight===1)assert(residual.equals(up),'Residual tilt under resting paws')
  }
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
ground.solid(x-.98,z,.2,.2,.46)
assert.equal(fieldRoll(root,ground),null,'Rest would clip a solid')
console.log('Side rest stayed anchored to the bank at 30, 60 and 120 Hz')
