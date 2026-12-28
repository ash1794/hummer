// node Unity/Export/campus.test.mjs Unity/Assets/Hummer
// Verify the actual packed files. No browser, editor or fixture texture needed.
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {Matrix4} from 'three'
import {centre} from '../../src/layout.js'
import {amphitheatreHeight} from '../../src/props.js'

const root=resolve(process.argv[2]||'Unity/Assets/Hummer','Generated/Resources')

function check(area){
  const bytes=gunzipSync(readFileSync(resolve(root,area+'.bytes')))
  let at=0
  const int=()=>{at+=4;return bytes.readInt32LE(at-4)}
  const blob=()=>{const n=int();at+=n;return bytes.subarray(at-n,at)}
  function take(type,n){
    const values=new type(n)
    new Uint8Array(values.buffer).set(bytes.subarray(at,at+values.byteLength))
    at+=values.byteLength
    if(type===Float32Array)assert.ok(values.every(Number.isFinite))
    return values
  }
  const many=fn=>Array.from({length:int()},fn)
  assert.equal(int(),0x33435548)
  function verifyImage(flags,w,h,data){
    assert.ok(w>0&&h>0)
    if(flags&32)assert.equal(data.length,w*h*4)
    else if(data.readUInt16BE(0)===0xffd8){
      assert.ok((flags&4)&&!(flags&8))
      let p=2
      while(p+9<data.length&&![0xffc0,0xffc1,0xffc2].includes(data.readUInt16BE(p))){
        assert.equal(data[p],255)
        p+=2+data.readUInt16BE(p+2)
      }
      assert.equal(data.readUInt16BE(p+7),w)
      assert.equal(data.readUInt16BE(p+5),h)
    }
    else{
      assert.equal(data.readUInt32BE(16),w)
      assert.equal(data.readUInt32BE(20),h)
    }
  }
  let compact=0
  const textures=many(()=>{
    const flags=int(),w=int(),h=int()
    verifyImage(flags,w,h,blob())
    assert.equal(!!(flags&64),Math.max(w,h)>2048,'every large map must ship with a reduced alternative')
    if(flags&64){
      assert(!(flags&32),'raw maps require a dedicated reduction policy')
      const smallW=int(),smallH=int()
      verifyImage(flags,smallW,smallH,blob())
      assert(Math.max(smallW,smallH)<=2048)
      assert(Math.abs(w/h-smallW/smallH)<.002)
      if(w===2560&&h===3840)assert.deepEqual([smallW,smallH],[1280,1920])
      compact++
    }
    return [w,h]
  })
  if(area==='Campus')assert(compact>0,'compact campus texture missing')
  if(area==='Room-library')assert(compact>=2,'missing portable library surfaces')
  const materials=many(()=>{
    const kind=int()
    int() // render state
    take(Float32Array,10)
    many(()=>{
      assert.ok(blob().toString().startsWith('_'))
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
  const rows=many(()=>{
    const name=blob().toString(),id=int(),flags=int(),grass=int(),n=int(),indices=int()
    assert.ok(name&&!/Guest |Seated reader|Contact shadows|Hummer · sketched meow/.test(name))
    assert.ok(Number.isInteger(materials[id]))
    take(Float32Array,n*6)
    if(flags&4)take(Float32Array,n*4)
    if(flags&8)take(Float32Array,n*2)
    if(flags&16)take(Float32Array,n*4)
    assert.equal(indices%3,0)
    assert.ok(take(flags&32?Uint32Array:Uint16Array,indices).every(j=>j<n))
    const spans=new Map()
    const count=int()
    assert.ok(count>0||grass>=0)
    for(let i=0;i<count;i++){
      const site=take(Float32Array,18)
      transform.set(...site.subarray(0,12),0,0,0,1)
      if(name==='Sunset catnap · cotton dhurrie'){
        // A valid mesh can still be underneath the raised stage floor.
        const [,y]=transform.elements.slice(12,14)
        assert.ok(Math.abs(y-amphitheatreHeight(centre.x,centre.z))<.001)
        assert.equal(count,1)
      }
      assert.ok(transform.determinant()>0,name)
      assert.ok(site[16]===0||site[16]<site[17])
      const key=[site[3],site[7],site[11]].join(',')
      spans.set(key,site.subarray(16))
    }
    placements+=count
    return {name,spans}
  })
  let tufts=0
  const patches=many(()=>{
    const x=int(),z=int(),heights=int()
    const mask=take(Uint8Array,196)
    for(const cell of mask)if(cell)tufts++
    take(Float32Array,heights*2)
    return x+z*256
  })
  assert.equal(int(),0x21444e45)
  assert.equal(at,bytes.length)
  if(area==='Campus'){
    assert.ok(tufts>1_000_000)
    assert.equal(new Set(patches).size,patches.length)
    const byName=new Map(rows.map(r=>[r.name,r.spans]))
    for(const key of ['Pavement','Library · elevations','ASHOKA UNIVERSITY','Chai and jalebis','Sunset catnap · cotton dhurrie',
      'Garden walls · contact','Fallen leaves','Leaf shadows','Grass blades','Fine grass'])
      assert.ok(byName.has(key),key)
    for(const name of ['Broadleaf 0','Broadleaf 1','Broadleaf 2','Palm','Glossy foliage','Hibiscus','Daisies','Flower borders']){
      const near=byName.get(name),middle=byName.get(name+' · middle'),far=byName.get(name+' · distant')
      for(const [site,span] of near){
        assert.equal(span[1],(middle||far).get(site)[0])
        if(middle)assert.equal(middle.get(site)[1],far.get(site)[0])
      }
    }
  }else{
    assert.equal(tufts,0)
    assert.ok(rows.some(row=>row.name.includes('Campus')))
  }
  console.log(area,rows.length,'meshes,',placements,'placements,',textures.length,'textures,',tufts,'grass sites')
}
check('Campus')
for(const room of ['library','dining','lecture','auditorium','commons','student'])check('Room-'+room)
