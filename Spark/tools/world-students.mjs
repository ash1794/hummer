// Transfer the real class cast, including the cup, phone, books, face gestures,
// and leg IK. Each walk loop advances exactly one "stride" in campus units.
// Keep characters in place. The gameplay route still owns every world position.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Scene,AnimationMixer,Vector3,LoopOnce} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {validateBytes} from 'gltf-validator'
import {createBellCast} from '../../src/bell-cast.js'
import {studentCount,studentFigure} from '../../src/students.js'

const fps=30
const steps={Idle:120,Walk:30,React:75}

function sample(mesh,cast,id,stride,clip) {
  const count=steps[clip], react=clip==='React', walk=clip==='Walk'
  const actor={id,x:0,z:0,yaw:0,speed:walk?1:0,watch:0}
  const poses=[],fade=8
  // Reset the production solver with a time rewind at the start of each take.
  // Pre-roll by the fade length. Give the legs the same phase one loop later
  // so only non-periodic secondary motion needs to crossfade at the seam.
  for(let f=-fade;f<=count;f++){
    actor.gait=walk?(1+f/count)*stride:0
    actor.won=react&&f>=0
    actor.since=actor.won?f/fps:0
    cast.update(1+f/fps,1/fps,{x:0,y:0,z:2},[actor])
    assert(mesh.visible)
    const frame=mesh.skeleton.bones.map((bone,i)=>{
      const translation=bone.position.clone(),rotation=bone.quaternion.clone(),scale=bone.scale.clone()
      if(!react && f>count-fade){
        const earlier=poses[f+fade-count][i], t=(f+fade-count)/fade
        const factor=t*t*(3-2*t)
        translation.lerp(earlier.translation,factor)
        rotation.slerp(earlier.rotation,factor)
        scale.lerp(earlier.scale,factor)
      }
      return {translation,rotation,scale}
    })
    poses.push(frame)
  }
  return poses.slice(fade)
}

function binary(mesh,id,stride,poses) {
  const data=[],bufferViews=[],accessors=[],nodes=[]
  let byteLength=0
  function append(array,type,target,normalized=false,bounds=false){
    const size={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[type]
    const b=Buffer.from(array.buffer,array.byteOffset,array.byteLength)
    const pad=Buffer.alloc((4-b.length%4)%4)
    const view={buffer:0,byteOffset:byteLength,byteLength:b.length,target}
    data.push(b,pad)
    byteLength+=b.length+pad.length
    const componentType={Uint8Array:5121,Uint16Array:5123,Float32Array:5126}[array.constructor.name]
    const attr={bufferView:bufferViews.push(view)-1,componentType,type,count:array.length/size}
    if(normalized)attr.normalized=true
    if(bounds){
      attr.min=Array(size).fill(Infinity)
      attr.max=Array(size).fill(-Infinity)
      array.forEach((v,i)=>{
        attr.min[i%size]=Math.min(attr.min[i%size],v)
        attr.max[i%size]=Math.max(attr.max[i%size],v)
      })
    }
    return accessors.push(attr)-1
  }

  const geometry=mesh.geometry, a=geometry.attributes, normals=a.normal.array.slice()
  // The source includes collapsed pole triangles on spherical details.
  for(let i=0;i<normals.length;i+=3)if(!Math.hypot(...normals.subarray(i,i+3)))normals[i+1]=1
  const attributes={
    POSITION:append(a.position.array,'VEC3',34962,false,true),
    NORMAL:append(normals,'VEC3',34962),
    COLOR_0:append(a.color.array,'VEC3',34962),
    JOINTS_0:append(a.skinIndex.array,'VEC4',34962),
    WEIGHTS_0:append(a.skinWeight.array,'VEC4',34962,true)
  }
  const indices=append(geometry.index.array,'SCALAR',34963)
  const {bones,boneInverses}=mesh.skeleton
  assert.equal(bones.length,17)
  // Store the figure scale on the skeleton rather than on a skinned mesh
  // (glTF ignores skinned node transforms). The bind pose is in authored units.
  nodes.push({name:mesh.name,mesh:0,skin:0})
  nodes.push({name:'Rig',translation:mesh.position.toArray(),scale:mesh.scale.toArray(),children:[]})
  const joints=bones.map((bone,i)=>{
    const parent=bone.parent===mesh?1:bones.indexOf(bone.parent)+2
    const base=poses.Idle[0][i]
    ;(nodes[parent].children??=[]).push(i+2)
    return nodes.push({name:bone.name,translation:base.translation.toArray(),
      rotation:base.rotation.toArray(),scale:base.scale.toArray()})-1
  })
  const inverseBindMatrices=append(Float32Array.from(boneInverses.flatMap(b=>b.toArray())),'MAT4')
  const animations=Object.entries(poses).map(([name,frames])=>{
    const input=append(Float32Array.from(frames,(_,i)=>i/fps),'SCALAR',undefined,false,true)
    const channels=[],samplers=[]
    for(const [i,node] of joints.entries()){
      for(const path of ['translation','rotation','scale']){
        const rest=poses.Idle[0][i][path]
        if(frames.every(f=>f[i][path].equals(rest)))continue
        const values=Float32Array.from(frames.flatMap(f=>f[i][path].toArray()))
        const output=append(values,path==='rotation'?'VEC4':'VEC3')
        const sampler=samplers.push({input,output,interpolation:'LINEAR'})-1
        channels.push({sampler,target:{node,path}})
      }
    }
    return {name,channels,samplers}
  })
  const json={
    asset:{version:'2.0',generator:'Hummer on Campus'},
    scene:0,scenes:[{name:'Student'+id,nodes:[0,1],extras:{stride,id}}],
    meshes:[{primitives:[{attributes,indices,material:0}]}],
    materials:[{name:'Fabric',doubleSided:true,pbrMetallicRoughness:{roughnessFactor:mesh.material.roughness,metallicFactor:0}}],
    nodes,skins:[{skeleton:1,joints,inverseBindMatrices}],animations,
    accessors,bufferViews,buffers:[{byteLength}]
  }
  const text=Buffer.from(JSON.stringify(json)), space=Buffer.alloc((4-text.length%4)%4,32)
  const length=text.length+space.length
  const words=(...values)=>Buffer.from(Uint32Array.from(values).buffer)
  return Buffer.concat([words(0x46546c67,2,28+length+byteLength,length,0x4e4f534a),
    text,space,words(byteLength,0x004e4942),...data])
}

// Validate the bytes and independently replay the GLB skin. Compare joint
// positions and the full bind-space transforms to catch hierarchy or axis bugs.
async function verify(bytes,source,poses){
  const report=await validateBytes(bytes)
  assert.equal(report.issues.numErrors+report.issues.numWarnings,0,JSON.stringify(report.issues.messages.slice(0,3)))
  const {scene,animations}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
  const actor=scene.children.find(m=>m.isSkinnedMesh)
  assert.equal(actor.geometry.index.count,source.geometry.index.count)
  assert.deepEqual(animations.map(a=>a.name),Object.keys(steps))
  const mixer=new AnimationMixer(scene)
  const point=new Vector3()
  for(const clip of animations){
    const action=mixer.clipAction(clip).setLoop(LoopOnce,1)
    action.clampWhenFinished=true
    action.play()
    const frames=poses[clip.name]
    for(let i=0;i<frames.length;i++){
      mixer.setTime(i/fps)
      scene.updateMatrixWorld(true)
      for(const [k,b] of source.skeleton.bones.entries()){
        const pose=frames[i][k]
        b.position.copy(pose.translation)
        b.quaternion.copy(pose.rotation)
        b.scale.copy(pose.scale)
      }
      source.updateMatrixWorld(true)
      for(const [k,b] of actor.skeleton.bones.entries()){
        const ref=source.skeleton.bones[k]
        assert.equal(b.name,ref.name)
        assert(b.matrixWorld.elements.every((n,index)=>Math.abs(n-ref.matrixWorld.elements[index])<1e-4),
          'Incorrect '+clip.name+' matrix at '+i+' for '+b.name)
      }
      // Also check actual transformed vertices, including inverse bind matrices.
      for(let v=0;v<actor.geometry.attributes.position.count;v+=131){
        actor.getVertexPosition(v,point)
        actor.localToWorld(point)
        const expected=source.localToWorld(source.getVertexPosition(v,new Vector3()))
        assert(point.distanceTo(expected)<1e-4,'Skinning mismatch')
      }
    }
    action.stop()
  }
}

export async function exportStudents(out){
  mkdirSync(out,{recursive:true})
  const scene=new Scene(),cast=createBellCast(scene)
  const actors=scene.children[0].children.filter(o=>o.isSkinnedMesh)
  assert.equal(actors.length,studentCount)
  try{
    for(const [id,mesh] of actors.entries()){
      const {stride,scale}=studentFigure(id,id===4?'phone':'pedestrian')
      const distance=stride*scale
      const poses=Object.fromEntries(Object.keys(steps).map(name=>[name,sample(mesh,cast,id,distance,name)]))
      const glb=binary(mesh,id,distance,poses)
      await verify(glb,mesh,poses)
      const name='Students-'+id+'.glb'
      writeFileSync(join(out,name),glb)
      console.log(name,glb.length,'bytes',mesh.geometry.index.count/3,'triangles',mesh.name)
    }
  }finally{cast.dispose()}
}

if(process.argv[1]===fileURLToPath(import.meta.url))await exportStudents(fileURLToPath(new URL('../../checks/spark/assets/',import.meta.url)))
