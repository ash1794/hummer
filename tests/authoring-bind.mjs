// Run without Blender. Add --reference after building the original, unshaped
// base with Blender 4.5.18 to check every GLB byte and the lossless atlas.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createCat} from '../src/cat.js'
import {authoringInputs} from '../model/bind.mjs'

const baseline=authoringInputs(createCat())
const cat=createCat(),mesh=cat.root.children[0]
const bones=mesh.skeleton.bones
cat.root.position.set(-3,4,7)
cat.root.rotation.y=1.6
cat.root.scale.setScalar(.37)
cat.update(8,.02,.63,false,'',0,.24)
cat.update(11,.04,0,false,'sit',2)
cat.setFur(.23)
for(const b of bones){
  b.rotation.x+=.42
  b.position.y-=.73
  b.scale.y*=1.11
}
cat.root.updateMatrixWorld(true)
assert.notDeepEqual(bones[0].matrixWorld.elements,baseline.rig.bones[0].world)
const changed=authoringInputs(cat)
assert.deepEqual(changed.rig,baseline.rig)
for(const [name,expected] of Object.entries(baseline.buffers)){
  const actual=changed.buffers[name]
  assert(Buffer.from(actual.buffer).equals(Buffer.from(expected.buffer)),name+' depends on live pose')
}
// Paw joints have the same name and parent. Their order still matters.
function swapPaws(){
  const a=bones[26]
  bones[26]=bones[40]
  bones[40]=a
}
swapPaws()
assert.throws(()=>authoringInputs(cat),/Movement rig order/)
swapPaws()
const jaw=bones[3]
jaw.name='Changed'
assert.throws(()=>authoringInputs(cat),/Movement rig joint/)
jaw.name='Jaw'
mesh.add(jaw)
assert.throws(()=>authoringInputs(cat),/Movement rig parent/)
bones[2].add(jaw)
mesh.skeleton.boneInverses[0].makeScale(1.05,1,1)
assert.throws(()=>authoringInputs(cat),/Source bind changed/)
bones.pop()
assert.throws(()=>authoringInputs(cat),/joint count/)
console.log('All Blender inputs are pose-independent. Joint, hierarchy and source bind mismatches rejected.')

if(process.argv.includes('--reference')){
  const expected={
    'bind.glb':'32c4ba5998fd7e7919a9b5da47d49d0e59102cd56992d630d05f2640456c413f',
    'coat-atlas.webp':'4f1b77b5bb5348470bceedf4eb47b8325b98eec6f8737b3d9270aca5471d2517'
  }
  for(const [name,digest] of Object.entries(expected)){
    const path=new URL('../model/build/'+name,import.meta.url)
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),digest,name+' differs from the 116-joint authoring bind')
    console.log('Exact 116-joint bind match',name,digest)
  }
  for(const name of ['hummer-coat.glb','coat-atlas.webp']){
    const shipped=readFileSync(new URL('../model/'+name,import.meta.url))
    const staged=readFileSync(new URL('../model/build/'+name,import.meta.url))
    assert(shipped.equals(staged),name+' differs from the tracked game asset. Review the staged output before installing.')
    console.log('Reproduced the current game asset',name,staged.length)
  }
}
