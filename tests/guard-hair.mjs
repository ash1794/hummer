// A close-up may show individual fibres, never a second cat or loose
// strands when the bind changes. Exercise the actual loaded GLB.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {body}=cat
const extra=()=>body.children.find(mesh=>mesh.name==='Guard hairs')
assert.equal(extra(),undefined,'Walking across campus must not allocate the portrait layer')
assert.equal(typeof cat.detail,'function','No close-focus fibres at the edge of the groom')
cat.detail(true)
const groom=extra(),g=groom.geometry,a=g.attributes
assert.equal(groom.skeleton,body.skeleton)
assert.equal(groom.castShadow,false)
assert.ok(g.index.count>90000&&g.index.count<=480000,'Keep the detail pass bounded')
const p=new Vector3(),q=new Vector3()
let maxWidth=0,vertices=0
for(let i=0;i<a.position.count;i+=5){
  p.fromBufferAttribute(a.position,i)
  q.fromBufferAttribute(a.position,i+1)
  maxWidth=Math.max(p.distanceTo(q),maxWidth)
  for(let j=i;j<i+5;j++){
    assert.ok(Number.isFinite(a.position.getX(j)+a.position.getY(j)+a.position.getZ(j)))
    for(let k=0;k<4;k++){
      assert.equal(a.skinIndex.getComponent(j,k),a.skinIndex.getComponent(i,k))
      assert.equal(a.skinWeight.getComponent(j,k),a.skinWeight.getComponent(i,k))
    }
    vertices++
  }
}
assert.ok(maxWidth<.002,'Too wide at the root for a fine hair')
for(const [pose,t] of [['sit',2.32],['groom',1.5],['roll',1.4],['stretch',4.2]]){
  for(let i=0;i<35;i++)cat.update(3.8,1/60,0,false,pose,t,0,{feet:[0,0,0,0]})
  cat.root.updateMatrixWorld(true)
  for(const fullness of [0,.35,1]){
    cat.setFur(fullness)
    assert.equal(groom.morphTargetInfluences[0],1-fullness)
    for(let i=0;i<vertices;i+=175){
      groom.getVertexPosition(i,p)
      groom.getVertexPosition(i+4,q)
      assert.ok(Number.isFinite(p.length()+q.length())&&p.distanceTo(q)<.34,'Detached lock in '+pose)
    }
  }
}
let released=0
g.addEventListener('dispose',()=>released++)
cat.detail(false)
cat.detail(false)
assert.equal(released,1,'Release the close-up buffers once when leaving a portrait')
assert.equal(groom.visible,false)
cat.detail(true)
assert.equal(groom,extra())
console.log(vertices/5,'curved strands,',g.index.count/3,'triangles, max width',maxWidth.toFixed(5))
