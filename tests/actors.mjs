import assert from 'node:assert/strict'
import {Group,Bone,Vector3} from 'three'
import {ActorGroup} from '../src/actors.js'

const crowd=new ActorGroup()
const current=new Group(),remote=new Group(),chin=new Bone(),ankle=new Bone()
current.add(chin);remote.add(ankle);crowd.add(current,remote)
ankle.position.set(0,1,1)
chin.position.set(0,1,0)
remote.visible=false
const point=node=>new Vector3().setFromMatrixPosition(node.matrixWorld).toArray()
for(let i=1;i<=30;i++){
  remote.position.set(0,0,i)
  crowd.position.set(i,0,0)
  crowd.updateMatrixWorld(true)
  assert.deepEqual(point(chin),[i,1,0])
  assert.deepEqual(point(ankle),[0,0,0])
}
remote.visible=true
crowd.updateMatrixWorld()
assert.deepEqual(point(ankle),[30,1,31])
remote.visible=false
remote.position.z=35
remote.updateWorldMatrix(true,true)
assert.deepEqual(point(ankle),[30,1,36])
console.log('Visible children refresh on the first frame, hidden transforms remain queryable')
