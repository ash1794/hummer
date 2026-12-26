// Standalone check of cup, saucer, palms, feet and listener lifetimes.
import assert from 'node:assert/strict'
import {Group,Vector3} from 'three'
import {chaiTable} from '../src/props.js'
import {createTeaBreak} from '../src/dhaba.js'
import {student} from '../src/students.js'
const {x,z,top,ground,radius}=chaiTable,group=new Group(),listeners=[]
const run=createTeaBreak(group,listeners),player=new Vector3(x+4,ground,z-4)
const shadows={add(){}}
// The street cast is present before the first visit.
for(const i of [1,7])student(new Group(),i,0,false)
const start=performance.now()
run(0,0,player,false,false,shadows)
const first=performance.now()-start
const actors=group.children[0].children.filter(m=>m.isSkinnedMesh)
assert.equal(actors.length,2)
assert.equal(listeners.length,2)
const tmp=new Vector3(),q=Math.SQRT1_2
const saucer=new Vector3((.87-radius+.218)*q,top+.023,(.87-radius-.218)*q)
  .applyAxisAngle(new Vector3(0,1,0),chaiTable.rotation).add(new Vector3(x,0,z))
let rest=0,sip=0,feet=0,palm=Infinity
for(const m of actors){
 const bones=m.skeleton.bones
 const idx=m.geometry.attributes.skinIndex,points=[]
 for(let i=0;i<idx.count;i++){
  const part=bones[idx.getX(i)].name
  if(part.startsWith('hand')||part.startsWith('shoe'))points.push([i,part])
 }
 m.userData.samples=points
}
for(let i=0;i<1296;i++){
 const t=i/60
 if(i>=648){
   const a=(i-648)*Math.PI/162
   player.set(x+3*Math.cos(a),i>=972?top:ground,z+3*Math.sin(a))
 }
 run(t,1/60,player,i>=648&&i%229<31,false,shadows)
 group.updateMatrixWorld(true)
 for(const mesh of actors){
   mesh.skeleton.update()
   for(const val of mesh.skeleton.boneMatrices)assert.ok(Number.isFinite(val))
   for(const s of [-1,1]){
     const pos=mesh.getObjectByName('shoe'+s).getWorldPosition(tmp)
     feet=Math.max(feet,Math.abs(pos.y-.087*mesh.scale.y-ground))
   }
   if(i%3===0)for(const [j,part] of mesh.userData.samples){
     if(!part.startsWith('hand'))continue
     mesh.getVertexPosition(j,tmp).applyMatrix4(mesh.matrixWorld)
     if(Math.hypot(tmp.x-x,tmp.z-z)<1.04)palm=Math.min(palm,tmp.y-top)
   }
   if(mesh===actors[0]||i>=648)continue
   const mug=mesh.getObjectByName('hand1')
   if(t<1.1||t>4.65){
     const bottom=mug.localToWorld(new Vector3(-.073,-.143,-.107))
     rest=Math.max(rest,bottom.distanceTo(saucer))
   }
   if(t>=2.33&&t<=3.41){
     const lip=mesh.getObjectByName('head').localToWorld(new Vector3(0,-.13,.169))
     const rim=mug.localToWorld(new Vector3(-.073,-.076,.067))
     sip=Math.max(sip,lip.distanceTo(rim))
   }
 }
}
assert.ok(rest<.001&&sip<.001&&feet<.001&&palm>-.003)
const begin=performance.now(),steps=12000
for(let i=0;i<steps;i++)run(i/60,1/60,player,i%360<31,false,shadows)
const ms=(performance.now()-begin)/steps
for(let i=0;i<10;i++){
 player.x=x+42;run(1,1/60,player,false,false,shadows)
 assert.equal(listeners.length,0)
 assert.equal(group.children.length,0)
 player.x=x+4;run(3,1/60,player,false,false,shadows)
 assert.equal(listeners.length,2)
 assert.equal(group.children.length,1)
}
console.log('1296 poses, 10 exits, 10 returns, 2 guests')
console.log({rest,sip,feet,palm,firstVisitMs:first,poseMs:ms})
