// The procedural mesh supplies joint-local vertices and influences. Its live
// transforms, starting animation and world position have no authoring role.
import {createCat} from '../src/cat.js'
import {Matrix4,Quaternion,Vector3} from 'three'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'

const bind=JSON.parse(fs.readFileSync(new URL('authoring-bind.json',import.meta.url)))
// The sculpt sizes each paw before binding the procedural mesh. Undo that
// scale for positions only, before applying the frozen world transforms.
const pawInverse=new Matrix4().makeScale(.897,.96,.862).invert()
function authoringRig(mesh){
  const {bones,boneInverses}=mesh.skeleton
  const identity=new Matrix4(),world=[]
  assert.equal(bones.length,bind.length,'Movement rig joint count changed')
  assert(mesh.bindMatrix.equals(identity),'Expected joint-local source geometry')
  const poses=bind.map(([name,parent,translation,rotation,scale],id)=>{
    const b=bones[id]
    assert.equal(b.name,name,'Movement rig joint '+id+' should be '+name)
    assert.equal(b.index,id,'Movement rig order changed at '+name)
    assert(Number.isInteger(parent)&&parent>=-1&&parent<id,'Invalid authoring parent at '+id)
    assert(b.parent===(parent<0?mesh:bones[parent]),'Movement rig parent changed at '+name)
    assert(boneInverses[id].equals(name==='Paw'?pawInverse:identity),'Source bind changed at '+name)
    assert(translation.length===3&&translation.every(Number.isFinite)&&
      rotation.length===4&&Math.abs(Math.hypot(...rotation)-1)<1e-9&&
      scale.length===3&&scale.every(s=>Number.isFinite(s)&&s>0),'Invalid authoring transform at '+name)
    const m=new Matrix4().compose(new Vector3(...translation),new Quaternion(...rotation),new Vector3(...scale))
    if(parent>=0)m.premultiply(world[parent])
    world.push(m)
    return {name,id,parent,world:m.toArray(),rotation,translation,scale}
  })
  return {poses,world}
}

export function authoringInputs(cat){
  const mesh=cat.root.children[0],g=mesh.geometry
  const {poses,world}=authoringRig(mesh)
  const {position,normal,skinWeight,skinIndex,color,surface}=g.attributes
  const n=position.count
  const weights=new Float32Array(4*n),joints=new Uint16Array(4*n)
  const normals=new Float32Array(3*n)
  const source=new Vector3(),dest=new Vector3(),v=new Vector3()
  function project(attribute,out,direction=false){
    for(let i=0;i<n;i++){
      source.fromBufferAttribute(attribute,i)
      dest.set(0,0,0)
      for(let k=0;k<4;k++){
        const joint=skinIndex.getComponent(i,k),w=skinWeight.getComponent(i,k)
        if(!w)continue
        v.copy(source)
        if(direction)v.transformDirection(world[joint])
        else {
          if(poses[joint].name==='Paw')v.applyMatrix4(pawInverse)
          v.applyMatrix4(world[joint])
        }
        dest.addScaledVector(v,w)
      }
      if(direction)dest.normalize()
      dest.toArray(out,3*i)
    }
    return out
  }
  for(let i=0;i<n;i++){
    let sum=0
    for(let k=0;k<4;k++){
      const joint=skinIndex.getComponent(i,k),w=skinWeight.getComponent(i,k)
      assert(world[joint]&&w>=0&&w<=1,'Invalid source skin influence')
      sum+=w
      weights[4*i+k]=w
      joints[4*i+k]=joint
    }
    assert(Math.abs(sum-1)<1e-6,'Unnormalized source skin weights')
  }
  cat.setFur(1)
  const dry=project(position,new Float32Array(3*n))
  project(normal,normals,true)
  cat.setFur(0)
  const pressed=project(position,new Float32Array(3*n))
  return {
    rig:{bones:poses,n,parts:mesh.userData.parts},
    buffers:{position:dry,pressed,normal:normals,color:color.array,joints,weights,
      surface:surface.array,faces:new Uint32Array(g.index.array)}
  }
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const {rig,buffers}=authoringInputs(createCat())
  const dir=fileURLToPath(new URL('./build/',import.meta.url))
  fs.mkdirSync(dir,{recursive:true})
  for(const [name,array] of Object.entries(buffers))fs.writeFileSync(dir+name+'.bin',array)
  fs.writeFileSync(dir+'rig.json',JSON.stringify(rig))
  console.log({vertices:rig.n,triangles:buffers.faces.length/3,joints:rig.bones.length,parts:rig.parts.length})
}
