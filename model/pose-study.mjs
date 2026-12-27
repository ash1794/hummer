// A short, continuous rig study sampled from Hummer's actual movement.
// Write the joint transforms as binary, without a second set of motion curves.
import {Vector3} from 'three'
import {CAT_SCALE,METRES} from '../src/scale.js'
import {loadCharacter,sampleIdentity} from './identity.mjs'
import {starter,scarves} from '../src/wardrobe.js'
import {washDuration} from '../src/grooming.js'

const cat=await loadCharacter({staged:true})
sampleIdentity(cat)
cat.detail(true)
const cloth=[starter,...scarves].find(s=>s.name.toLowerCase()===process.argv[2])
if(!cloth)throw Error('Unknown scarf')
cat.scarf(true,cloth.color)
const material={uniforms:{},vertexShader:'',fragmentShader:''}
cat.body.parent.material.onBeforeCompile(material)
const bones=cat.body.skeleton.bones
const gaze=material.uniforms.felineGaze.value
const fps=60,dt=1/fps
const pose={profileTail:1,feet:[0,0,0,0],aim:new Vector3(0,1.2,100)}
const pulse=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
const start=102,sit=206,wash=sit+Math.round(washDuration*fps)
const markers={'Look up':1,'Blink':49,'Sit':start+1,'Wash':sit+1,'Lick':sit+41,
  'Wipe':sit+121,'Settle':wash+1,'Rise':wash+46}
const count=wash+148,stride=bones.length*16+4
// The tongue is almost collapsed in the opening pose. Keep the original
// joint-local section and four influences for a full-size editable bind.
const detail=cat.body.parent
const {vertexStart,vertexCount}=detail.userData.parts.find(p=>p.name==='tongue')
const {position,skinIndex,skinWeight}=detail.geometry.attributes
const tongue=[]
for(let i=vertexStart;i<vertexStart+vertexCount;i++){
  const v=[]
  for(const a of [position,skinIndex,skinWeight])
    for(let j=0;j<a.itemSize;j++)v.push(a.getComponent(i,j))
  tongue.push(v)
}
const frames=new Float64Array(count*stride)
for(let i=0;i<count;i++){
  if(i){
    const t=i*dt
    pose.aim.set(-3*pulse(t/.63)+4.5*pulse((t-1.15)/1.02),1.2+.6*pulse(t/1.4),100-93*pulse(t/.48))
    pose.blink=pulse((i-40)/8)*(1-pulse((i-49)/16))
    const mode=i<start?'':i<sit?'sit':i<wash?'groom':i<wash+45?'sit':''
    const age=i<wash?(i<start?0:i<sit?i-start:i-sit)*dt:mode?4+(i-wash)*dt:(i-wash-45)*dt
    // The first face pass of the automatic wash starts and ends seated.
    pose.fullWash=mode==='groom'
    cat.update(2.4+t,dt,0,false,mode,age,0,pose)
  }
  cat.root.updateMatrixWorld(true)
  let k=i*stride
  for(const b of bones){b.matrixWorld.toArray(frames,k);k+=16}
  gaze.toArray(frames,k)
}
if(!frames.every(Number.isFinite))throw Error('Invalid joint matrix')
process.stdout.write(JSON.stringify({fps,markers,count,tongue,metresPerUnit:CAT_SCALE*METRES,names:bones.map(b=>b.name)})+'\n')
process.stdout.write(Buffer.from(frames.buffer))
