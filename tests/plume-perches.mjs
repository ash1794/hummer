// A length and clearance check alone can miss a tip jumping from below
// a seat to above it. Replay the sit and the wash-to-rest handoff.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createCat} from '../src/cat.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE,METRES} from '../src/scale.js'
import {washDuration} from '../src/articulation.js'
import {chaiTable} from '../src/props.js'

const cat=createCat(),{root}=cat,detail=root.children[0]
root.scale.setScalar(CAT_SCALE)
const terrain=createGround(true),move=motor(root,terrain)
const {PI,min,max,sin,cos,atan2}=Math
const tip=detail.skeleton.getBoneByName('Tail 28'),v=new Vector3(),prev=new Vector3()
const pose={terrain,feet:new Float32Array(4)}
// Dhaba spare stool, library lounge, Student Commons sofa.
const offset=chaiTable.radius*Math.SQRT1_2
terrain.solid(-offset,47+offset,1.9043,1.9043,chaiTable.top)
terrain.solid(0,47,.685,.685,.7124)
terrain.solid(5,47,1.45,1.292,.825)
terrain.solid(5,46.46,1.48,.286,1.64)
for(const side of [-1,1])terrain.solid(5+side*.69,47,.184,1.318,1.072)
terrain.solid(10,47.132,3.984,1.161,.734)
terrain.solid(10,46.493,4.344,.399,1.623)

terrain.solid(16,47,1,12,4)
terrain.solid(23,47,4,.54,.742)
terrain.solid(23,46.69,4,.08,1.395)

function sample(t,dt,m,action,age,turnAim=null){
  root.updateMatrix();detail.updateMatrix()
  for(let j=0;j<4;j++){
    v.copy(cat.feet[j]).applyMatrix4(detail.matrix).applyMatrix4(root.matrix)
    const y=terrain.floor(v.x,v.z,root.position.y+.166,.014)
    pose.feet[j]=max(-.258,min(.26,(y-root.position.y)/CAT_SCALE))
  }
  if(m.jumping)pose.feet.fill(0)
  pose.jump=m.jump
  pose.turnAim=turnAim
  cat.update(t,dt,m.speed,m.jumping,action,age,m.turn,pose)
  tip.getWorldPosition(v)
}

for(const hz of [30,60,120]){
  const dt=1/hz
  for(const [seat,x,z,yaw] of [['stool',0,47,PI],['lounge',5,47.36,PI],['sofa',9.71,47.46,.75*PI]]){
    for(const action of ['sit','nap','loaf','groom']){
      const wash=action==='groom'
      move.reset(x,z,yaw)
      let speed=0,drop=Infinity,swing=0
      const first=new Vector3()
      for(let i=-hz;i<=(wash?8:6)*hz;i++){
        const t=i*dt,m=move.frame(dt,0,0)
        pose.fullWash=wash
        const age=i<0?4:t+(wash?4*washDuration:0)
        sample(t+1,dt,m,i<0?(wash?'sit':''):action,age)
        if(i>=0)speed=max(speed,v.distanceTo(prev)*METRES*hz)
        if(t>=3){
          drop=min(drop,(root.position.y-v.y)*METRES)
          if(i===3*hz)first.copy(v)
          swing=max(swing,v.distanceTo(first)*METRES)
        }
        prev.copy(v)
      }
      const id=seat+' '+action+' '+hz+' Hz'
      console.log(id,speed.toFixed(2)+' m/s',(100*drop).toFixed(1)+' cm below seat',(100*swing).toFixed(2)+' cm motion')
      assert(speed<3.3,id+' snapped')
      assert(drop>.07,id+' curled back onto seat')
      assert(swing>.003,id+' lost the tip flick')
    }
  }
  // Turn across the table corner, step off a lounge chair, and brush
  // past a wall and a thin backrest. Keep the motor and its yaw lag.
  pose.fullWash=false
  for(const [id,x,z,yaw] of [['table',0,47,PI/2],['arm',5,47.36,PI],
    ['wall',15.15,47,-PI/2],['rail',23,47.08,5*PI/6]]){
    move.reset(x,z,yaw)
    let speed=0
    for(let i=-hz;i<1.2*hz;i++){
      const t=i*dt,a=yaw+PI*(t<.44?.891:-.693)
      const dx=i<0?0:sin(a),dz=i<0?0:cos(a)
      const m=move.frame(dt,dx,dz)
      sample(t+1,dt,m,'',0,i<0?null:atan2(dx,dz)-root.rotation.y)
      if(i>=0)speed=max(speed,v.distanceTo(prev)*METRES*hz)
      prev.copy(v)
    }
    console.log(id,hz+' Hz turn',speed.toFixed(2)+' m/s')
    assert(speed<7.1,id+' switched sides in one frame at '+hz+' Hz')
  }
}
