// Compare each animated root rail with its exact point on the animated
// triangle. The distance includes the small deliberate inset beneath the skin.
// Clean checkouts replay the worst roots from 17efbb2. A Blender build
// checks the entire new sampling against the matching coat-anchors.bin.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'
import {motor,createGround} from '../src/physics.js'
import {CAT_SCALE,METRES} from '../src/scale.js'

const probes=[
  [104731,20743,20756,20742,0.4789349,0.3255725,0.1954926],
  [105295,19595,5392,19597,0.5904064,0.3969549,0.0126386],
  [111880,5392,5389,5390,0.4575159,0.1453429,0.3971412],
  [115534,30121,30203,30118,0.4573013,0.1979383,0.3447604],
  [44636,12803,12799,12888,0.3788355,0.2579707,0.3631938],
  [52100,18493,18489,18491,0.5847544,0.2426011,0.1726446],
  [56966,11483,30109,11539,0.4365214,0.478502,0.0849767],
  [65783,32466,32465,18353,0.1030472,0.132186,0.7647668],
  [70574,18492,32657,18354,0.5690515,0.1970768,0.2338717],
  [72398,12920,12915,12916,0.4197313,0.3969616,0.1833071],
  [97408,12984,12985,12991,0.2848578,0.3109105,0.4042317]
]
const staged=process.argv.includes('--staged')
const cat=await loadCharacter({staged})
const {root,body}=cat
const source=staged&&readFileSync(new URL('../model/build/coat-anchors.bin',import.meta.url))
const anchors=staged?new Float64Array(source.buffer,source.byteOffset,source.byteLength/8):probes.flat()
if(staged)assert.equal(anchors.length,24030*7)
const mm=1000*CAT_SCALE*METRES,dt=1/60,ground=createGround(true)
const actual=new Vector3(),expected=new Vector3(),v=new Vector3()
const errors=new Float32Array(anchors.length/7)
let snapshots=0,max=0,p99=0
function measure(label){
  root.updateMatrixWorld(true)
  for(let k=0;k<anchors.length;k+=7){
    const l=anchors[k]
    body.getVertexPosition(l,actual).lerp(body.getVertexPosition(l+1,v),.5)
    expected.set(0,0,0)
    for(let d=0;d<3;d++)
      expected.addScaledVector(body.getVertexPosition(anchors[k+1+d],v),anchors[k+4+d])
    errors[k/7]=mm*actual.distanceTo(expected)
  }
  errors.sort()
  const worst=errors.at(-1),q=errors[Math.floor(.99*errors.length)]
  assert(worst<5.6&&(!staged||q<2.15),label+' detached coat, max '+worst+' mm and p99 '+q+' mm')
  max=Math.max(max,worst)
  p99=Math.max(p99,q)
  snapshots++
}
root.scale.setScalar(CAT_SCALE)
for(const sign of [-1,1]){
  cat.washSide(sign,0)
  for(let i=-120;i<=1815;i++){
    const t=i*dt
    cat.update(t,dt,0,false,t<0?'sit':'groom',t<0?4:t,0,{fullWash:true})
    if([-1,120,540,985,1360,1815].includes(i))measure('Groom '+sign+' at '+t)
  }
  const sim=motor(root,ground)
  sim.reset(16,-35,0)
  for(let i=-120;i<=104;i++){
    const t=i*dt,yaw=sign*2.12*Math.max(0,Math.min(1,t/.4)),amount=t< -1.3?0:.22
    const s=sim.frame(dt,amount*Math.sin(yaw),amount*Math.cos(yaw),false)
    cat.update(t+2,dt,s.speed,false,'',0,s.turn,{
      terrain:ground,feet:[0,0,0,0],turnAim:amount?yaw-root.rotation.y:null
    })
    if([-45,0,14,24,48,90].includes(i))measure('Turn '+sign+' at '+t)
  }
}
console.log(errors.length,'locks across',snapshots,'poses, max',max.toFixed(3),'mm, p99',p99.toFixed(3),'mm')
