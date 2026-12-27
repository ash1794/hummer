// node Unity/Export/hero-check.mjs http://127.0.0.1:5283/ Unity/Assets/Hummer
// Independent reader. Rebuild the Unity hierarchy and skin sampled vertices
// from the binary, comparing them to a fresh running browser character.
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import {Matrix4,Quaternion,Vector3} from 'three'
import {chromium} from 'playwright'

const [, ,url,output]=process.argv
if(!output||!url)throw Error('Pass the same Vite URL and Hummer folder used for hero.mjs')
const {origin,hostname,protocol}=new URL(url)
assert(protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(hostname))
const archive=readFileSync(resolve(output,'Generated/Resources/HummerHero.bytes'))
const data=gunzipSync(archive)
const hash=a=>createHash('sha256').update(new Uint8Array(a.buffer,a.byteOffset,a.byteLength)).digest('hex')
let offset=0
const read=n=>{const result=data.subarray(offset,offset+n);offset+=n;return result}
const int=()=>read(4).readInt32LE(),float=()=>read(4).readFloatLE()
const text=()=>read(int()).toString()
assert.equal(int(),0x524d5548)
assert.equal(int(),3)
const count=int(),tail=int(),scale=float()
assert.equal(count,116)
assert.equal(scale,Math.fround(.37))
const bones=Array.from({length:count},()=>[text(),int()])
assert.equal(bones[tail+28][0],'Tail 28')
assert.deepEqual(bones.slice(-6).map(b=>b[0]),['Whiskers R 0','Whiskers R 1','Whiskers R 2','Whiskers L 0','Whiskers L 1','Whiskers L 2'])
assert(bones.slice(-6).every(b=>bones[b[1]][0]==='Head'))
const hinges=new Map()
for(let i=0;i<2;i++){
  const joint=int()
  assert.equal(bones[joint][0],'Lid')
  const orient=new Quaternion(float(),float(),float(),float())
  const size=new Vector3(float(),float(),float())
  const basis=new Matrix4().compose(new Vector3(),orient,size).multiply(new Matrix4().makeRotationZ(-Math.PI/4))
  hinges.set(joint,{basis,inverse:basis.clone().invert()})
}
assert.equal(hinges.size,2)
const atlas=read(int())
assert.equal(atlas.readUInt32BE(16),1536)
assert.equal(atlas.readUInt32BE(20),1024)
const maps=[0,1].map(()=>hash(read(int()*int())))
const meshes=[]
for(let kind=0;kind<3;kind++){
  assert.equal(int(),kind)
  const n=int(),length=int()
  const binds=bones.map(()=>new Matrix4().fromArray(Array.from({length:16},float)))
  // Reassemble the original float records independently from the runtime.
  // Every attribute and triangle is checked against the live character below.
  const stride=kind===1?68:60,raw=Buffer.alloc(n*stride)
  for(const field of kind?[0,1,2,6,7,8,9]:[0,1,2,3,4,5,9,10,11,12]){
    for(let lane=0;lane<4;lane++){
      const delta=read(n)
      let v=0
      for(let i=0;i<n;i++)raw[i*stride+field*4+lane]=v=(v+delta[i])&255
    }
  }
  const tagSize=kind===1?19:kind?12:11,tags=read(n*tagSize)
  for(let i=0;i<n;i++){
    const b=i*stride,t=i*tagSize
    for(let j=0;j<3;j++){
      if(kind)raw.writeFloatLE(tags.readInt8(t+j)/127*(j===0?-1:1),b+12+4*j)
      else raw.writeFloatLE(tags[t+j]/255,b+24+4*j)
    }
    tags.copy(raw,b+52,t+3,t+11)
    if(kind)raw.writeFloatLE(tags[t+11],b+40)
    if(kind===1)tags.copy(raw,b+60,t+12,t+19)
  }
  const at=(i,k)=>raw.readFloatLE(stride*i+k*4)
  const points=Array.from({length:n},(_,i)=>new Vector3(at(i,0),at(i,1),at(i,2)))
  // Reverse the conversion to compare every source attribute and index,
  // including signs, weights, the two pigment spaces and all tip tags.
  const xyz=k=>Float32Array.from({length:n*3},(_,i)=>at(Math.floor(i/3),k+i%3)*(i%3===0?-1:1))
  const tuple=(k,d,Type=Uint8Array)=>Type.from({length:n*d},(_,i)=>raw[Math.floor(i/d)*stride+k+i%d])
  const indices=new Uint32Array(length)
  const lo=read(length),mid=read(length),hi=read(length)
  let index=0
  for(let k=0;k<length;k++){
    const q=lo[k]+256*mid[k]+65536*hi[k]
    index+=q%2?-(q+1)/2:q/2
    indices[k+(k%3===1?1:k%3===2?-1:0)]=index
  }
  assert(indices.every(v=>v<n))
  const ids=tuple(52,4),weights=tuple(56,4)
  assert(ids.every(v=>v<count))
  for(let i=0;i<4*n;i+=4)assert.equal(weights[i]+weights[i+1]+weights[i+2]+weights[i+3],255)
  const attrs={
    position:hash(xyz(0)),normal:hash(kind?Int8Array.from(xyz(3),x=>Math.round(x*127)):xyz(3)),
    color:hash(kind?Float32Array.from({length:n*3},(_,i)=>at(i/3|0,6+i%3)):
      Uint8Array.from({length:n*4},(_,i)=>i%4===3?255:Math.round(255*at(i/4|0,6+i%4)))),
    [kind?'surface':'_surface']:hash(Float32Array.from({length:n},(_,i)=>at(i,9))),
    skinIndex:hash(ids),skinWeight:hash(weights),indices:hash(indices)
  }
  if(!kind)attrs._pigment=hash(Float32Array.from({length:n*3},(_,i)=>at(i/3|0,10+i%3)))
  else attrs.earCup=hash(Uint8Array.from({length:n},(_,i)=>at(i,10)))
  if(kind===1){
    attrs.plumeHair=hash(tuple(60,4,Int8Array))
    attrs.pilo=hash(tuple(64,3,Int8Array))
  }
  meshes.push({n,points,ids,weights,binds,attrs})
}
const coat=readFileSync(resolve(output,'Generated/Resources/HummerCoat.bytes'))
let pos=0
const word=()=>{const n=coat.readInt32LE(pos);pos+=4;return n}
const val=()=>{const n=coat.readFloatLE(pos);pos+=4;return n}
assert.equal(word(),0x434d5548)
assert.equal(word(),1)
for(const [part,mesh] of meshes.entries()){
  assert.equal(word(),mesh.n)
  const changed=word(),shift=mesh.shift=new Float32Array(3*mesh.n)
  assert(part<2?changed>1000:changed===0)
  let prior=-1
  for(let i=0;i<changed;i++){
    const index=word()
    assert(index>prior&&index<mesh.n)
    prior=index
    shift.set([-val()||0,val()||0,val()||0],3*index)
  }
  assert(shift.every(Number.isFinite))
}
assert.equal(pos,coat.length)
const clips={},width=(count+1)*10+8,takeCount=int()
for(let i=0;i<takeCount;i++){
  const name=text(),duration=float(),loop=float(),n=int(),limits=[]
  for(let k=0;k<width;k++)limits.push([float(),float()])
  const rows=Array.from({length:n},()=>new Float32Array(width))
  for(const [k,[min,step]] of limits.entries()){
    const lo=step?read(n):null,hi=step?read(n):null
    let prev=0,older=0
    for(let j=0;j<n;j++){
      const code=step?lo[j]+256*hi[j]:0
      const change=code%2?-(code+1)/2:code/2
      const value=(2*prev-older+change)&65535
      rows[j][k]=min+Math.fround(step*value)
      older=prev;prev=value
    }
  }
  for(const row of rows)assert(row.every(Number.isFinite))
  clips[name]={duration,loop,n,rows}
}
assert.equal(int(),0x21444e45)
assert.equal(offset,data.length)
assert.equal(clips.fullGroom.duration,37)
let wrapError=0
for(const [name,{loop,duration,rows}] of Object.entries(clips)){
  if(loop<0)continue
  const a=rows[Math.round(loop/duration*(rows.length-1))],b=rows.at(-1)
  for(let i=0;i<width;i++){
    if(i<width-8&&i%10===3){
      const sign=[0,1,2,3].reduce((v,k)=>v+a[i+k]*b[i+k],0)<0?-1:1
      for(let k=0;k<4;k++)wrapError=Math.max(wrapError,Math.abs(a[i+k]-sign*b[i+k]))
      i+=3
    }else wrapError=Math.max(wrapError,Math.abs(a[i]-b[i]))
  }
  assert(wrapError<.00005,name+' loop discontinuity')
  if(/^(walk|trot|run)/.test(name)){
    const paw=bones.findLastIndex(([label])=>label==='Paw')
    const k=(paw+1)*10
    assert(a[k+1]<.0001&&a[k+2]>.48,name+' does not start on the striped forepaw')
  }
}
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,args:['--disable-background-networking']})
let proof
const hairData=readFileSync(resolve(output,'Generated/Resources/HummerHairs.bytes'))
assert.equal(hairData.readUInt32LE(0),0x52494148)
assert.equal(hairData.readUInt32LE(4),1)
assert.equal(hairData.readUInt32LE(8),meshes[0].n)
const hairCount=hairData.readUInt32LE(12)
assert(hairCount>0&&hairCount<=100000)
assert.equal(hairData.length,16+94*hairCount)
try{
  const page=await browser.newPage()
  await page.routeWebSocket('**/*',()=>{})
  await page.route('**/*',route=>{
    const u=new URL(route.request().url())
    if(u.origin!==origin)return route.abort()
    if(u.pathname==='/__check_hairs__.bin')return route.fulfill({contentType:'application/octet-stream',body:hairData})
    return u.pathname==='/__check__.html'?route.fulfill({contentType:'text/html',body:'<!doctype html>'}):route.continue()
  })
  await page.goto(origin+'/__check__.html')
  proof=await page.evaluate(async()=>{
    const {makeHummer}=await import('/src/hummer.js')
    const {CAT_SCALE}=await import('/src/scale.js')
    const {SPRINT,TROT,createGround,motor}=await import('/src/physics.js')
    const {readingLedge}=await import('/src/layout.js')
    let cat,detail,t=0
    const feet=[0,0,0,0]
    const tick=(action,age,dt=1/120,speed=0,turn=0,pose={},air=false)=>
      cat.update(t+=dt,dt,speed,air,action,age,turn,{feet,...pose})
    async function reset(){
      cat=await makeHummer()
      cat.setFur(1);cat.scarf(true);cat.washSide(1,0)
      cat.root.scale.setScalar(CAT_SCALE)
      detail=cat.body.parent
      t=0
    }
    const warm=()=>{for(let i=0;i<120;i++)tick('',0)}
    await reset()
    // Decode the compact Unity asset the same way the runtime does. Compare
    // every reconstructed vertex, compressed normal, colour, root binding
    // and pressed offset to independently generated browser geometry.
    const {guardGeometry}=await import('/src/guard-hair.js')
    const hairs=new DataView(await (await fetch('/__check_hairs__.bin')).arrayBuffer())
    const roots=[],model=cat.body.geometry
    const g=guardGeometry(model,k=>roots.push(k))
    const a=g.attributes,drift=g.morphAttributes.position[0]
    const hair={count:roots.length,position:0,normal:0,pressed:0}
    if(hair.count!==hairs.getUint32(12,true))throw Error('Extra or missing hairs')
    for(let k=0;k<hair.count;k++){
      const j=16+94*k,r=hairs.getUint32(j,true)
      if(r!==roots[k])throw Error('Wrong root for guard hair '+k)
      for(let e=0;e<5;e++){
        const i=5*k+e,base=j+4+18*e
        for(let d=0;d<3;d++){
          const dir=d===0?-1:1
          const p=model.attributes.position.getComponent(r,d)+dir*hairs.getInt16(base+2*d,true)/80000
          const q=p+dir*hairs.getInt16(base+6+2*d,true)/80000
          const n=dir*hairs.getInt8(base+12+d)/127
          const b=a.position.getComponent(i,d)
          hair.position=Math.max(hair.position,Math.abs(p-b))
          hair.pressed=Math.max(hair.pressed,Math.abs(q-b-drift.getComponent(i,d)))
          hair.normal=Math.max(hair.normal,Math.abs(n-a.normal.getComponent(i,d)))
          if(hairs.getUint8(base+15+d)!==a.color.array[4*i+d])throw Error('Hair pigment changed at '+i)
        }
        for(const key of ['skinIndex','skinWeight'])for(let c=0;c<4;c++)
          if(a[key].array[4*i+c]!==model.attributes[key].array[4*r+c])throw Error('Loose strand '+i)
      }
    }
    g.dispose()
    const joints=detail.skeleton.bones
    const skeleton=joints.map(b=>[b.name,joints.indexOf(b.parent)])
    const first=detail.userData.parts.find(p=>p.name==='scarf')
    const attrs=[],indices=[],binds=[]
    const digest=async a=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a)),x=>x.toString(16).padStart(2,'0')).join('')
    const sh=mesh=>{
      const out={vertexShader:'',fragmentShader:'',uniforms:{}}
      mesh.material.onBeforeCompile(out)
      return out.uniforms
    }
    const maps=await Promise.all([sh(cat.body).fibreMap,sh(detail).coatGrain].map(a=>digest(a.value.image.data)))
    for(const [mesh,start,end,from,to] of [
      [cat.body,0,cat.body.geometry.attributes.position.count,0,cat.body.geometry.index.count],
      [detail,0,first.vertexStart,0,first.start],
      [detail,first.vertexStart,detail.geometry.attributes.position.count,first.start,detail.geometry.index.count]
    ]){
      const g=mesh.geometry,result={}
      for(const [key,a] of Object.entries(g.attributes)){
        if(start>0&&['plumeHair','pilo'].includes(key))continue
        result[key]=await digest(a.array.subarray(start*a.itemSize,end*a.itemSize))
      }
      result.indices=await digest(Uint32Array.from(g.index.array.subarray(from,to),i=>i-start))
      attrs.push(result)
      binds.push(mesh.skeleton.boneInverses.map(m=>m.elements))
      const ids=new Set([start,end-1])
      for(let i=start;i<end;i+=Math.ceil((end-start)/281))ids.add(i)
      if(mesh===detail)for(const p of detail.userData.parts)if(p.vertexStart>=start&&p.vertexStart<end)
        for(let i=0;i<p.vertexCount;i+=Math.ceil(p.vertexCount/9))ids.add(p.vertexStart+i)
      indices.push([...ids].map(i=>i-start))
    }
    const dry=detail.geometry.attributes.position.array.slice()
    cat.setFur(0)
    const flat=detail.geometry.attributes.position.array
    const shift=Float32Array.from(flat,(p,i)=>p-dry[i]||0)
    const pressed=await Promise.all([
      digest(Float32Array.from(cat.body.geometry.morphAttributes.position[0].array,x=>x||0)),
      digest(shift.subarray(0,first.vertexStart*3)),digest(shift.subarray(first.vertexStart*3))
    ])
    cat.setFur(1)
    const samples=[]
    function sample(name,frame,fullness=1){
      cat.setFur(fullness)
      cat.root.updateMatrixWorld(true)
      const inverse=cat.root.matrixWorld.clone().invert(),v=cat.root.position.clone()
      const points=indices.map((ids,j)=>{
        const mesh=j?detail:cat.body,matrix=inverse.clone().multiply(mesh.matrixWorld)
        return ids.map(i=>{
          mesh.getVertexPosition(i+(j===2?first.vertexStart:0),v)
          v.applyMatrix4(matrix)
          return [-v.x*CAT_SCALE,v.y*CAT_SCALE,v.z*CAT_SCALE]
        })
      })
      const face=sh(detail)
      const controls=[...face.felineGaze.value.toArray(),...face.whiskerFloor.value.toArray(),face.alertCoat.value]
      if(Math.abs(face.plumeLift.value-fullness*fullness)>1e-6)throw Error('Coat response')
      samples.push({name,frame,points,controls,fullness})
      cat.setFur(1)
    }
    await reset();warm()
    for(let i=0;i<360;i++)tick('sit',i/120)
    sample('standFromSit',0)
    for(let i=1;i<=120;i++){
      tick('',(i-1)/120)
      if([6,18,32,46,64,84,112,120].includes(i))sample('standFromSit',i/2)
    }
    for(const [key,angle,strength,run] of [
      ['Trot',0,1],['Run',0,1,true],['Walk',0,.58],['Slow',0,.21],
      ['Left45',45,1],['Left90',90,1],['Left165',165,1],
      ['Right45',-45,1],['Right90',-90,1],['Right165',-165,1],
      ['RunLeft45',45,1,true],['RunLeft90',90,1,true],['RunLeft165',165,1,true],
      ['RunRight45',-45,1,true],['RunRight90',-90,1,true],['RunRight165',-165,1,true]]){
      await reset()
      const sim=motor(cat.root,createGround(true))
      sim.reset(16,-35,0)
      const a=angle*Math.PI/180
      for(let i=0;i<60;i++)tick('',0,1/60)
      for(let i=0;i<180;i++)tick('sit',i/60,1/60)
      for(let i=1;i<=32;i++){
        const s=sim.frame(1/60,Math.sin(a)*strength,Math.cos(a)*strength,!!run)
        tick('',(i-1)/60,1/60,s.speed,s.turn,{turnAim:a-cat.root.rotation.y,jump:s.jump})
        if([1,6,12,19,32].includes(i))sample('leave'+key,i)
      }
    }
    // Independently orient a cat at each actual class-shot camera. Decode
    // the held exposure just as we check moving bones and skinned vertices.
    for(const [name,yaw,d,h] of [['soloPhoto',-.21,1.46,.343],['smallPhoto',-.49,1.72,.278],['classPhoto',-.49,1.95,.312]]){
      await reset()
      cat.root.rotation.y=yaw+.41
      const lens=cat.root.position.clone().set(Math.sin(yaw)*d,h,Math.cos(yaw)*d)
      const aim=cat.root.worldToLocal(lens)
      for(let i=0;i<40;i++)cat.update(3.8,1/30,0,false,'sit',2.32,0,{feet,aim})
      sample(name,0)
    }
    for(const [name,times,hz] of [
      ['idle',[1.5,4.5],30],['sit',[1.2,3.8],30],['loaf',[1.2,3.8],30],['nap',[1.2,3.8],30],
      ['meow',[.35,.65],60],['purr',[1.2,3.1],60],['roll',[1.4,2.4,4.3],60],
      ['stretch',[1.5,4.5,6.6],60],['groom',[.75,2.233,4.75],60],
      ['fullGroom',[.75,2.233,7.65,9.25,15.5,19.417,23.75,25.4,29.5,33.5,35.5],60]
    ]){
      await reset();warm()
      const off=name==='idle'?120:0,targets=times.map(s=>Math.round(s*hz)*120/hz+off)
      if(name==='meow')cat.react(0)
      for(let i=0;i<=targets.at(-1);i++){
        tick(name==='idle'?'':name==='fullGroom'?'groom':name,i/120,1/120,0,0,{fullWash:name==='fullGroom'})
        if(targets.includes(i)){
          sample(name,(i-off)*hz/120)
          if(i===targets[0])for(const amount of [0,.37,.75])sample(name,(i-off)*hz/120,amount)
        }
      }
    }
    for(const [name,speed,rate] of [['walk',.096,1.193+5.085*.096-.415*(1-(52/73)**2*(3-2*52/73))],
      ['trot',TROT/SPRINT,1.193+5.085*TROT/SPRINT],['run',1,1.193+5.085*.39+1.54*.61]]){
      for(const [suffix,yaw] of [['',0],['L',3.2],['R',-3.2]]){
        await reset();warm()
        const cadence=name==='walk'&&yaw?Math.abs(yaw)*.79*(1-(18/115)**2*(3-2*18/115)):rate
        const period=Math.ceil(60/cadence),dt=1/(2*cadence*period)
        const stride=()=>{
          const root=cat.root
          root.rotation.y+=yaw*dt
          root.position.x+=Math.sin(root.rotation.y)*speed*SPRINT*dt
          root.position.z+=Math.cos(root.rotation.y)*speed*SPRINT*dt
          tick('',0,dt,speed,yaw/10.65,{turnAim:yaw*.12})
        }
        for(let i=0;i<Math.ceil(2/dt);i++)stride()
        for(let i=0;i<4*period;i++){
          const above=cat.feet[0].y>1e-6
          stride()
          if(above&&cat.feet[0].y<=1e-6)break
        }
        for(let i=0;i<2*period;i++){
          if(i===period||i===period+6)sample(name+suffix,i-period)
          stride();stride()
        }
      }
    }
    for(const type of ['jump','ledge','slip','pounce']){
      await reset()
      const ground=createGround(),sim=motor(cat.root,ground),{x,z,d,w,h,reach}=readingLedge
      ground.solid(x,z,w,d,h).readingLedge=true
      if(type==='ledge'||type==='slip')sim.reset(x,z+d/2+reach,Math.PI)
      else sim.reset(16,-35,0)
      warm()
      if(type==='pounce')sim.pounce()
      else sim.jump(true)
      const counts={}
      let hold=0
      for(let i=0;i<400;i++){
        const away=type==='slip'&&sim.state.jump?.phase==='hang'&&hold>.35
        const m=sim.frame(1/120,0,away?1:0)
        const phase=m.jump?.phase==='land'&&m.jumping?'crest':m.jump?.phase
        if(phase==='hang'&&(hold+=1/120)>1.6&&type==='ledge')sim.releaseJump()
        tick(type==='pounce'&&i<=67?'pounce':'',i/120,1/120,m.speed,m.turn,{jump:m.jump},m.jumping)
        const key=type==='pounce'&&i<68?'pounce':phase
        const timing={gather:6,rise:32,fall:30,land:10,reach:8,hang:60,pull:14,crest:10,slip:12,pounce:21}
        const f=counts[key]??0
        if(f===timing[key]&&({jump:['gather','rise','fall','land'],ledge:['reach','hang','pull','crest'],slip:['slip'],pounce:['pounce']})[type].includes(key))
          sample(key,f)
        counts[key]=f+1
      }
    }
    return {skeleton,attrs,maps,indices,binds,samples,pressed,hair}
  })
}finally{await browser.close()}
assert.deepEqual(proof.skeleton,bones)
assert.equal(proof.hair.count,hairCount)
assert(proof.hair.position<=.5/80000&&proof.hair.pressed<=1/80000&&proof.hair.normal<=.5/127,
  'Wrong strand scale, handedness or pressed shape '+JSON.stringify(proof.hair))
console.log('Verified guard hairs',proof.hair)
assert.deepEqual(proof.maps,maps)
for(let m=0;m<3;m++){
  assert.deepEqual(meshes[m].attrs,proof.attrs[m])
  assert.equal(hash(meshes[m].shift),proof.pressed[m])
  for(let i=0;i<count;i++)for(let k=0;k<16;k++){
    const sign=((k%4===0)!==(k<4))?-1:1
    assert(Math.abs(meshes[m].binds[i].elements[k]-sign*proof.binds[m][i][k])<1e-7)
  }
}
const tested=new Set()
let peak=0,controls=0,samples=0
for(const {name,frame,points,controls:target,fullness} of proof.samples){
  const row=clips[name].rows[frame],world=[]
  for(let j=0;j<=count;j++){
    const k=10*j
    const M=new Matrix4().compose(new Vector3().fromArray(row,k),new Quaternion().fromArray(row,k+3).normalize(),new Vector3().fromArray(row,k+7))
    if(hinges.has(j-1)){
      const {basis,inverse}=hinges.get(j-1)
      M.makeTranslation(row[k],row[k+1],row[k+2]).multiply(basis)
        .multiply(new Matrix4().makeScale(row[k+7],row[k+8],row[k+9])).multiply(inverse)
    }
    if(j)M.premultiply(world[1+bones[j-1][1]])
    world.push(M)
  }
  let worst=0
  for(let m=0;m<3;m++){
    const mesh=meshes[m],skin=mesh.binds.map((b,i)=>world[i+1].clone().multiply(b))
    for(const [index,id] of proof.indices[m].entries()){
      const value=new Vector3(),shift=new Vector3().fromArray(mesh.shift,3*id)
      shift.x*=-1
      const p=mesh.points[id].clone().addScaledVector(shift,1-fullness)
      for(let k=4*id;k<4*id+4;k++)if(mesh.weights[k])
        value.addScaledVector(p.clone().applyMatrix4(skin[mesh.ids[k]]),mesh.weights[k]/255)
      worst=Math.max(worst,value.multiplyScalar(scale).distanceTo(new Vector3().fromArray(points[m][index])))
      samples++
    }
  }
  for(let i=0;i<8;i++)controls=Math.max(controls,Math.abs(row[width-8+i]-target[i]))
  console.log(name,frame,fullness,worst)
  assert(worst<.00016,name+' skin error '+worst)
  tested.add(name)
  peak=Math.max(peak,worst)
}
assert(controls<.00012)
assert.equal(tested.size,takeCount)
console.log({bytes:archive.length,decodedBytes:data.length,vertices:meshes.reduce((n,m)=>n+m.n,0),bones:count,takes:takeCount,poses:proof.samples.length,samples,peak,controls,wrapError})
