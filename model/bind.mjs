// Freeze the animation rig at frame zero. Blender sculpts in posed metres.
// Rig-space data is private working material, the browser only needs the GLB.
import {createCat} from '../src/cat.js'
import * as T from 'three'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
const dir=fileURLToPath(new URL('./build/',import.meta.url))
fs.mkdirSync(dir,{recursive:true})
const cat=createCat()
const mesh=cat.root.children[0]
cat.root.updateMatrixWorld(true)
const {geometry:g,skeleton:s}=mesh
const poses=s.bones.map((b,i)=>({
 name:b.name,id:i,parent:s.bones.indexOf(b.parent),
 world:b.matrixWorld.toArray(), rotation:b.quaternion.toArray(),
 translation:b.position.toArray(),scale:b.scale.toArray()
}))
const n=g.attributes.position.count
const write=(name,array)=>fs.writeFileSync(dir+name+'.bin',Buffer.from(array.buffer,array.byteOffset,array.byteLength))
const pos=new T.Vector3(),norm=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3()
const joints=g.attributes.skinIndex, mw=g.attributes.skinWeight
const p=new Float32Array(n*3),weights=new Float32Array(n*4),idx=new Uint16Array(n*4)
const nn=new Float32Array(3*n)
for(let i=0;i<n;i++){
  norm.fromBufferAttribute(g.attributes.normal,i)
  a.set(0,0,0)
  for(let k=0;k<4;k++){
    const id=joints.getComponent(i,k),w=mw.getComponent(i,k)
    weights[4*i+k]=w;idx[4*i+k]=id
    if(w) a.addScaledVector(b.copy(norm).transformDirection(s.bones[id].matrixWorld),w)
  }
  a.normalize().toArray(nn,3*i)
}
for(const amount of [1,0]){
  cat.setFur(amount)
  for(let i=0;i<n;i++)mesh.getVertexPosition(i,pos).toArray(p,3*i)
  write(amount?'position':'pressed',p)
}
write('normal',nn)
write('color',g.attributes.color.array)
write('joints',idx)
write('weights',weights)
write('surface',g.attributes.surface.array)
write('faces',new Uint32Array(g.index.array))
fs.writeFileSync(dir+'rig.json',JSON.stringify({bones:poses,n,parts:mesh.userData.parts}))
console.log({vertices:n,triangles:g.index.count/3,joints:poses.length,parts:mesh.userData.parts?.length})
