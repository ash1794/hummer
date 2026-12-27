// One quiet, weight-bearing stance. Measure the actual player in neutral
// space, with the same four feet as the real-time rig. His saddle has a
// short trailing point, a notch, and a longer lobe over the white leg.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {loadCharacter,sampleIdentity} from '../model/identity.mjs'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const shape=sampleIdentity(cat)
const body=cat.body, {color,_surface}=body.geometry.attributes
cat.root.updateMatrixWorld(true)
const heels=body.skeleton.bones.filter(b=>b.name==='Heel').map(b=>b.getWorldPosition(new Vector3())).sort((a,b)=>a.z-b.z)
const marked=heels.slice(2).find(v=>v.x>0),white=heels.slice(2).find(v=>v.x<0)
const H=(marked.z-heels[0].z)/shape.stance
const hind=(heels[1].z-heels[0].z)/H,front=(marked.z-white.z)/H
// The marked paw leads a little, but both feet fit beneath his
// brisket at rest. Leave room for the two separate white mitts.
const separation=(marked.x-white.x)/H
assert(separation>.141&&separation<.2,'Forepaws spread or crossed at rest, '+separation)
const dark=[]
for(let i=0;i<color.count;i++){
  if(color.getX(i)>.36||_surface.getX(i)>1.01)continue
  const v=body.getVertexPosition(i,new Vector3()).applyMatrix4(body.matrixWorld)
  if(v.y>.55&&v.z<.34&&v.z>-.52)dark.push(v)
}
function reach(side,station){
  const values=dark.filter(v=>v.x*side>.055&&Math.abs(v.z-station)<.026)
    .map(v=>1-v.y/H).sort((a,b)=>a-b)
  return values[Math.floor(.94*values.length)]??0
}
// Stations are distances behind the white wrist in back heights. The
// view foreshortens the torso, so use bands and compare relative depth.
const edge=[.58,.43,.316,.199,.13].map(d=>reach(-1,white.z-d*H))
console.log('Relaxed stance, fore and hind offsets in back heights',front.toFixed(3),hind.toFixed(3))
console.log('Two points on the unmarked foreleg side',edge.map(x=>Number(x.toFixed(3))))
assert(front>.046&&front<.12,'Both forepaws must read separately with the marked paw leading')
assert(hind>.247&&hind<.355,'Hind paw reaches too far under the ribs or too close to the trailing heel')
assert(edge[0]>.047&&edge[1]>.135&&edge[1]<.292,'Missing short point behind the shoulder')
assert(edge[1]-edge[2]>.032&&edge[3]-edge[2]>.088&&edge[3]>.237&&edge[3]<.387,'Missing notch and longer lobe on the shoulder')
assert(reach(1,.09)>.19,'Shoulder markings disappeared on the reverse side')
