// node Unity/Export/campus.test.mjs Unity/Assets/Hummer
// Verify the actual packed files. No browser, editor or fixture texture needed.
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {Matrix4} from 'three'
import {centre,limit} from '../../src/layout.js'
import {amphitheatreHeight} from '../../src/props.js'
import {jpegFrame} from './jpeg.mjs'

const trees=['Broadleaf 0','Broadleaf 1','Broadleaf 2','Palm']
const plants=['Glossy foliage','Hibiscus','Daisies','Flower borders']
const families=[...trees,...plants]
const levels=new Set(families.flatMap(name=>[name,name+' · distant',...trees.includes(name)?[name+' · middle']:[]]))
const png=Buffer.from('89504e470d0a1a0a0000000d49484452','hex')

function verifyImage(flags,w,h,data){
  assert.ok(w>0&&h>0)
  if(flags&32)assert.equal(data.length,w*h*4)
  else if(data.readUInt16BE(0)===0xffd8){
    assert.ok((flags&4)&&!(flags&8))
    const {width,height}=jpegFrame(data)
    assert.deepEqual([width,height],[w,h])
  }else{
    assert.ok(data.length>=33&&data.subarray(0,png.length).equals(png),'Missing PNG signature or IHDR')
    assert.equal(data.readUInt32BE(16),w)
    assert.equal(data.readUInt32BE(20),h)
  }
}

// Only vegetation has paired levels. Architectural parts can legitimately
// share a translation or a name, so never reduce all meshes to a single map.
export function checkLevels(name,rows){
  function layer(label){
    const matches=rows.filter(r=>r.name===label)
    assert.equal(matches.length,1,'Expected one mesh for '+label)
    const spans=new Map()
    for(const [x,y,z,from,to] of matches[0].sites){
      const key=[x,y,z].join(',')
      assert(!spans.has(key),'Duplicate placement in '+label)
      spans.set(key,{x,z,from,to})
    }
    return spans
  }
  const near=layer(name),middle=trees.includes(name)&&layer(name+' · middle'),far=layer(name+' · distant')
  for(const [key,span] of near){
    assert.equal(span.from,0,'Missing near range for '+name)
    assert.equal((middle||far).get(key)?.from,span.to,'Gap after near '+name)
  }
  if(middle)for(const [key,span] of middle){
    assert(near.has(key),'Orphan middle '+name)
    assert.equal(far.get(key)?.from,span.to,'Gap after middle '+name)
  }
  for(const [key,{x,z,from,to}] of far){
    if((middle||near).has(key))continue
    // The perimeter trees in world.js have a single full-distance mesh.
    const outside=-x<limit.west||-x>limit.east||z<limit.north||z>limit.south
    assert(name.startsWith('Broadleaf ')&&outside&&from===0&&to===445,'Orphan distant '+name)
  }
}

export function checkArchive(area,packed){
  // Match CampusWorld.Input, including its ISIZE check. The inflater must
  // also enforce the cap if a corrupt stream lies about its decoded size.
  const maxOutputLength=256*1024*1024
  const size=packed.readUInt32LE(packed.length-4)
  assert(size>0&&size<=maxOutputLength,'Invalid campus archive size')
  const bytes=gunzipSync(packed,{maxOutputLength})
  assert.equal(bytes.length,size,'Unexpected decompressed length')
  let at=0
  const int=()=>{at+=4;return bytes.readInt32LE(at-4)}
  function count(limit,field){
    const n=int()
    assert(n>=0&&n<=limit,'Invalid '+field+' count')
    return n
  }
  function blob(max){
    const n=count(max,'blob')
    assert(at+n<=bytes.length,'Truncated campus blob')
    at+=n
    return bytes.subarray(at-n,at)
  }
  function take(type,n){
    assert(at+n*type.BYTES_PER_ELEMENT<=bytes.length,'Truncated campus array')
    const values=new type(n)
    new Uint8Array(values.buffer).set(bytes.subarray(at,at+values.byteLength))
    at+=values.byteLength
    if(type===Float32Array)assert.ok(values.every(Number.isFinite))
    return values
  }
  const many=(max,field,fn)=>Array.from({length:count(max,field)},fn)
  assert.equal(int(),0x33435548)
  let compact=0
  const textures=many(512,'texture',()=>{
    const flags=int(),w=count(8192,'width'),h=count(8192,'height')
    verifyImage(flags,w,h,blob(128*1024*1024))
    assert.equal(!!(flags&64),Math.max(w,h)>2048,'every large map must ship with a reduced alternative')
    if(flags&64){
      assert(!(flags&32),'raw maps require a dedicated reduction policy')
      const smallW=count(2048,'compact width'),smallH=count(2048,'compact height')
      verifyImage(flags,smallW,smallH,blob(128*1024*1024))
      assert(Math.abs(w/h-smallW/smallH)<.002)
      if(w===2560&&h===3840)assert.deepEqual([smallW,smallH],[1280,1920])
      compact++
    }
    return [w,h]
  })
  if(area==='Campus')assert(compact>0,'compact campus texture missing')
  if(area==='Room-library')assert(compact>=2,'missing portable library surfaces')
  const materials=many(512,'material',()=>{
    const kind=int()
    int() // render state
    take(Float32Array,10)
    many(16,'texture slot',()=>{
      assert.ok(blob(4096).toString().startsWith('_'))
      assert.ok(textures[int()])
    })
    if(kind===2){
      const streets=int()
      assert.ok(streets>1&&streets<=64)
      take(Float32Array,streets*8)
    }
    if(kind===5)take(Float32Array,8)
    return kind
  })
  const transform=new Matrix4()
  let placements=0
  const rows=many(4096,'mesh',()=>{
    const name=blob(4096).toString(),id=int(),flags=int(),grass=int(),n=count(2_000_000,'vertex'),indices=count(12_000_000,'index')
    assert.ok(name&&!/Guest |Seated reader|Contact shadows|Hummer · sketched meow/.test(name))
    assert.ok(Number.isInteger(materials[id]))
    take(Float32Array,n*6)
    if(flags&4)take(Float32Array,n*4)
    if(flags&8)take(Float32Array,n*2)
    if(flags&16)take(Float32Array,n*4)
    assert.equal(indices%3,0)
    assert.ok(take(flags&32?Uint32Array:Uint16Array,indices).every(j=>j<n))
    const sites=[]
    const total=count(500_000,'placement')
    assert.ok(total>0||grass>=0)
    assert(!/ · (middle|distant)$/.test(name)||levels.has(name),'Unpaired level '+name)
    for(let i=0;i<total;i++){
      const site=take(Float32Array,18)
      transform.set(...site.subarray(0,12),0,0,0,1)
      if(name==='Sunset catnap · cotton dhurrie'){
        // A valid mesh can still be underneath the raised stage floor.
        const [,y]=transform.elements.slice(12,14)
        assert.ok(Math.abs(y-amphitheatreHeight(centre.x,centre.z))<.001)
        assert.equal(total,1)
      }
      assert.ok(transform.determinant()>0,name)
      assert.ok(site[16]>=0&&(site[16]<site[17]||site[16]===0&&site[17]===0))
      if(levels.has(name))sites.push([site[3],site[7],site[11],site[16],site[17]])
    }
    placements+=total
    return {name,sites}
  })
  let tufts=0
  const patches=many(65536,'patch',()=>{
    const x=int(),z=int(),heights=count(196,'height')
    const mask=take(Uint8Array,196)
    for(const cell of mask)if(cell)tufts++
    const data=take(Float32Array,heights*2),used=new Set()
    for(let i=0;i<data.length;i+=2){
      const index=data[i]
      assert(Number.isInteger(index)&&index>=0&&index<196,'Invalid height index')
      assert(!used.has(index),'Duplicate height index')
      used.add(index)
    }
    return x+z*256
  })
  assert.equal(int(),0x21444e45)
  assert.equal(at,bytes.length)
  if(area==='Campus'){
    assert.ok(tufts>1_000_000)
    assert.equal(new Set(patches).size,patches.length)
    const names=new Set(rows.map(r=>r.name))
    for(const key of ['Pavement','Library · elevations','ASHOKA UNIVERSITY','Chai and jalebis','Sunset catnap · cotton dhurrie',
      'Garden walls · contact','Fallen leaves','Leaf shadows','Grass blades','Fine grass'])
      assert.ok(names.has(key),key)
    for(const name of families)checkLevels(name,rows)
  }else{
    assert.equal(tufts,0)
    assert.ok(rows.some(row=>row.name.includes('Campus')))
  }
  return {meshes:rows.length,placements,textures:textures.length,tufts}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const root=resolve(process.argv[2]||fileURLToPath(new URL('../Assets/Hummer',import.meta.url)),'Generated/Resources')
  for(const area of ['Campus','Room-library','Room-dining','Room-lecture','Room-auditorium','Room-commons','Room-student']){
    const result=checkArchive(area,readFileSync(resolve(root,area+'.bytes')))
    console.log(area,result.meshes,'meshes,',result.placements,'placements,',result.textures,'textures,',result.tufts,'grass sites')
  }
}
