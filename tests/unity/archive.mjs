// Minimal real gzip records exercise the same parser as the seven exported
// archives without requiring the editor, a GPU or pre-generated resources.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import sharp from 'sharp'
import {checkArchive,checkLevels} from '../../Unity/Export/campus.test.mjs'
import {jpegFrame} from '../../Unity/Export/jpeg.mjs'

const ints=(...values)=>Buffer.from(new Int32Array(values).buffer)
const floats=(...values)=>Buffer.from(new Float32Array(values).buffer)
const blob=b=>Buffer.concat([ints(b.length),b])
const end=ints(0x21444e45)
const image=sharp({create:{width:3,height:2,channels:3,background:'#ffd482'}})

function room({texture=Buffer.alloc(24),flags=32,textures=1,materials=1,meshes=1,patches=1,indices=[],heights=indices.length,tail=end}={}){
  return gzipSync(Buffer.concat([
    ints(0x33435548,textures,flags,3,2),blob(texture),
    ints(materials,0,0),Buffer.alloc(40),ints(0),
    ints(meshes),blob(Buffer.from('Campus fixture')),ints(0,0,-1,3,3),
    floats(0,0,0,1,0,0,0,1,0),floats(0,0,1,0,0,1,0,0,1),Buffer.from([0,0,1,0,2,0]),
    ints(1),floats(1,0,0,0,0,1,0,0,0,0,1,0,1,1,1,0,0,0),
    ints(patches,0,0,heights),Buffer.alloc(196),floats(...indices.flatMap(n=>[n,.1])),tail
  ]))
}
const verify=options=>checkArchive('Room-fixture',room(options))

test('campus textures require PNG magic and a JPEG frame at a real segment boundary',async()=>{
  const png=await image.clone().png().toBuffer()
  const jpeg=await image.clone().jpeg().toBuffer()
  const result={meshes:1,placements:1,textures:1,tufts:0}
  assert.deepEqual(verify({texture:png,flags:4}),result)
  assert.deepEqual(verify({texture:jpeg,flags:4}),result)
  const malformed=Buffer.from(png)
  malformed[0]=0
  assert.throws(()=>verify({texture:malformed,flags:4}),/PNG signature/)
  malformed.set(png)
  malformed[12]=0
  assert.throws(()=>verify({texture:malformed,flags:4}),/IHDR/)
  const app=Buffer.from([255,225,0,8,255,192,0,0,0,0])
  const prefixed=Buffer.concat([jpeg.subarray(0,2),app,jpeg.subarray(2)])
  assert.deepEqual(jpegFrame(prefixed),{marker:0xffc0,width:3,height:2})
  assert.deepEqual(verify({texture:prefixed,flags:4}),result)
  const missing=Buffer.concat([jpeg.subarray(0,2),app,Buffer.from([255,218]),jpeg])
  assert.throws(()=>verify({texture:missing,flags:4}),/Missing JPEG SOF/)
  // The old loop stopped at the last nine bytes and trusted the dimension
  // offsets even if the marker at that position was EOI.
  const fake=Buffer.from([255,216,255,217,0,0,0,0,2,0,3])
  assert.throws(()=>verify({texture:fake,flags:4}),/Missing JPEG SOF/)
  for(const length of [0,1,65535]){
    const broken=Buffer.from(prefixed)
    broken.writeUInt16BE(length,4)
    assert.throws(()=>verify({texture:broken,flags:4}),/JPEG segment length/)
  }
})

test('campus reader enforces runtime allocation, inflater and lawn limits',()=>{
  assert.equal(verify({indices:Array.from({length:196},(_,i)=>i)}).meshes,1)
  for(const [name,value] of [['textures',513],['materials',513],['meshes',4097],['patches',65537],['heights',197]]){
    const message=new RegExp('Invalid '+name.slice(0,name==='meshes'||name==='patches'?-2:-1)+' count')
    for(const n of [-1,value])assert.throws(()=>verify({[name]:n}),message)
  }
  for(const index of [-1,.5,196])assert.throws(()=>verify({indices:[index]}),/Invalid height index/)
  assert.throws(()=>verify({indices:[0,0]}),/Duplicate height index/)
  assert.throws(()=>verify({heights:2,indices:[0]}),/Truncated campus array/)
  assert.throws(()=>verify({tail:Buffer.concat([end,end])}),/strictly equal/)
  for(const size of [0,256*1024*1024+1]){
    const packed=room()
    packed.writeUInt32LE(size,packed.length-4)
    assert.throws(()=>checkArchive('Room-fixture',packed),/archive size/)
  }
  assert.throws(()=>checkArchive('Room-fixture',Buffer.concat([room(),room()])),/decompressed length/)
})

test('LOD placements pair in both directions and only perimeter trees can be distant-only',()=>{
  const near=[0,0,0,0,12],mid=[0,0,0,12,35],far=[0,0,0,35,445],backdrop=[300,0,0,0,445]
  const rows=(a=[near],b=[mid],c=[far,backdrop])=>[
    {name:'Broadleaf 0',sites:a},{name:'Broadleaf 0 · middle',sites:b},{name:'Broadleaf 0 · distant',sites:c}]
  const check=(...args)=>checkLevels('Broadleaf 0',rows(...args))
  check()
  assert.throws(()=>check([near,near]),/Duplicate placement/)
  assert.throws(()=>check([near],[mid,mid]),/Duplicate placement/)
  assert.throws(()=>check([near],[mid],[far,far]),/Duplicate placement/)
  assert.throws(()=>check([near],[mid,[1,0,0,12,35]]),/Orphan middle/)
  assert.throws(()=>check([near],[mid],[far,[1,0,0,35,445]]),/Orphan distant/)
  assert.throws(()=>check([near],[mid],[far,[1,0,0,0,445]]),/Orphan distant/)
  assert.throws(()=>check([near],[],[far]),/Gap after near/)
  assert.throws(()=>check([near],[mid],[]),/Gap after middle/)
  assert.throws(()=>check([near],[[0,0,0,13,35]]),/Gap after near/)
  const flowers=[{name:'Daisies',sites:[near]},{name:'Daisies · distant',sites:[mid]}]
  checkLevels('Daisies',flowers)
  flowers[1].sites.push(backdrop)
  assert.throws(()=>checkLevels('Daisies',flowers),/Orphan distant/)
})
