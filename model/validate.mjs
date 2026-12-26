import fs from 'node:fs'
import assert from 'node:assert/strict'
import validator from 'gltf-validator'
import {Matrix4,Quaternion,Vector3} from 'three'

const staged=process.argv.includes('--staged')
const coat=staged?'model/build/hummer-coat.glb':'model/hummer-coat.glb'
const handoff='model/build/Hummer.glb'
const bind=JSON.parse(fs.readFileSync(new URL('authoring-bind.json',import.meta.url)))

// These checks cover the game's joint ordering, bind and ink conventions.
// Khronos also checks the mesh, unit normals, influences and morph targets.
function checkCoat(bytes){
  const end=20+bytes.readUInt32LE(12)
  const doc=JSON.parse(bytes.toString('utf8',20,end))
  const skin=doc.skins[0],prim=doc.meshes[0].primitives[0]
  const {attributes:a}=prim
  const n=doc.accessors[a.POSITION].count
  assert.equal(skin.joints.length,bind.length)
  assert.equal(doc.accessors[prim.targets[0].POSITION].count,n)
  for(const name of ['NORMAL','COLOR_0','JOINTS_0','WEIGHTS_0','_SURFACE','_PIGMENT'])
    assert.equal(doc.accessors[a[name]]?.count,n,'Incomplete coat attribute '+name)
  function floats(index,type,stride,count){
    const ac=doc.accessors[index],view=doc.bufferViews[ac.bufferView]
    assert(ac.componentType===5126&&ac.type===type&&ac.count===count&&!ac.sparse)
    assert.equal(view.byteStride??stride*4,stride*4)
    return new Float32Array(bytes.buffer,bytes.byteOffset+end+8+(view.byteOffset??0)+(ac.byteOffset??0),stride*count)
  }
  const inv=floats(skin.inverseBindMatrices,'MAT4',16,bind.length)
  const world=[],identity=new Matrix4()
  for(const [id,[name,parent,translation,rotation,scale]] of bind.entries()){
    const key=skin.joints[id],node=doc.nodes[key]
    const owner=doc.nodes[parent<0?skin.skeleton:skin.joints[parent]]
    assert.equal(node.name,name+'_'+id)
    assert(owner.children.includes(key),'Unexpected parent for '+node.name)
    assert.deepEqual([node.translation,node.rotation,node.scale],[translation,rotation,scale],node.name)
    const m=new Matrix4().compose(new Vector3(...translation),new Quaternion(...rotation),new Vector3(...scale))
    if(parent>=0)m.premultiply(world[parent])
    world.push(m)
    const product=m.clone().multiply(new Matrix4().fromArray(inv,id*16))
    assert(product.elements.every((v,k)=>Math.abs(v-identity.elements[k])<1e-5),'Inverse bind mismatch at '+node.name)
  }
  const ink=floats(a._PIGMENT,'VEC3',3,n)
  let active=0
  for(let i=0;i<ink.length;i+=3){
    const u=ink[i],v=ink[i+1],w=ink[i+2]
    assert(u>=0&&u<=1&&v>=0&&v<=1&&w>=0&&w<=1,'Invalid pigment at vertex '+i/3)
    if(w>.005)active++
  }
  assert(active>0&&active<n,'Missing coat ink or masking')
  console.log({vertices:n,triangles:doc.accessors[prim.indices].count/3,joints:world.length,activeInk:active})
}

for(const file of [coat,handoff]){
  if(!staged&&file===handoff&&!fs.existsSync(file))continue
  const bytes=fs.readFileSync(file)
  const report=await validator.validateBytes(bytes,{uri:file,maxIssues:40})
  const {numErrors,numWarnings,messages}=report.issues
  console.log(file,{numErrors,numWarnings},messages.slice(0,3))
  if(numErrors||numWarnings)process.exitCode=1
  else if(file===coat)checkCoat(bytes)
}
