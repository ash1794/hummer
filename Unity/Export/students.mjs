// node Unity/Export/students.mjs <loopback Vite dev URL> <Unity/Assets/Hummer>
// The student builder has no DOM dependencies. Keep this export entirely local.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {studentCount,studentFigure} from '../../src/students.js'

const url=new URL(process.argv[2])
assert(['http:','https:'].includes(url.protocol)&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&
  !url.username&&!url.password&&process.argv[3],'Expected a loopback Vite URL and Unity asset root')
const out=join(process.argv[3],'Generated','Resources')
const blocks=[Buffer.from('HCS1')]
let vertices=0,triangles=0
assert.equal(studentCount,8)

function geometry(mesh){
  const {position,normal,color,skinWeight,skinIndex}=mesh.attributes
  const indices=mesh.index.array
  assert(position.count<65536&&indices.length%3===0)
  const data=Buffer.alloc(8+37*position.count+2*indices.length)
  let p=data.writeUInt32LE(position.count)
  p=data.writeUInt32LE(indices.length,p)
  for(let i=0;i<position.count;i++){
    // One rigid influence per vertex in both authored detail levels. Refuse
    // a newer weighted model until both sides speak its vertex format.
    assert(skinWeight.getX(i)===1&&skinWeight.getY(i)===0&&skinWeight.getZ(i)===0&&skinWeight.getW(i)===0)
    for(const a of [position,normal,color]){
      p=data.writeFloatLE(a.getX(i)*(a===color?1:-1),p)
      p=data.writeFloatLE(a.getY(i),p)
      p=data.writeFloatLE(a.getZ(i),p)
    }
    p=data.writeUInt8(skinIndex.getX(i),p)
  }
  // Mirroring X converts the bind pose to Unity. Reverse winding as well.
  for(let i=0;i<indices.length;i+=3)for(const k of [0,2,1])p=data.writeUInt16LE(indices[i+k],p)
  assert.equal(p,data.length)
  blocks.push(data)
  vertices+=position.count
  triangles+=indices.length/3
}

// The two class photographers carry the handset on their wrist.
// Other roles reuse the original hands-free models.
const classPhotographers=[0,2]
for(let slot=0;slot<studentCount+classPhotographers.length;slot++){
  const id=slot<studentCount?slot:classPhotographers[slot-studentCount]
  const {mesh,hip,stride,scale,near,far}=studentFigure(id,slot===4||slot>=studentCount?'phone':'pedestrian')
  const bones=mesh.skeleton.bones
  assert.equal(bones.length,17)
  const metadata=Buffer.alloc(12)
  metadata.writeFloatLE(hip)
  metadata.writeFloatLE(stride,4)
  metadata.writeFloatLE(scale,8)
  blocks.push(metadata)
  for(const [i,b] of bones.entries()){
    const index=bones.indexOf(b.parent)
    assert(index<i&&b.quaternion.w===1&&b.scale.x===1&&b.scale.y===1&&b.scale.z===1)
    const name=Buffer.from(b.name)
    assert(name.length<128)
    const joint=Buffer.alloc(13)
    joint.writeInt8(index)
    joint.writeFloatLE(-b.position.x,1)
    joint.writeFloatLE(b.position.y,5)
    joint.writeFloatLE(b.position.z,9)
    blocks.push(Buffer.from([name.length]),name,joint)
  }
  geometry(near)
  geometry(far)
}
const file=join(out,'HummerStudents.bytes')
mkdirSync(out,{recursive:true})
writeFileSync(file,Buffer.concat(blocks))
console.log(studentCount+classPhotographers.length,'outfits,',vertices,'vertices,',triangles,'triangles across both detail levels in',file)
