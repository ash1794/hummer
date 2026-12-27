// Evaluated in a fresh Chromium page on the project's Vite origin. All pose
// samples, mesh attributes and textures come from the running character.
export async function captureHero(){
  const [{makeHummer},{CAT_SCALE},{actions,washPasses,sideWashDuration},{motor,createGround,SPRINT,TROT},{readingLedge}]=await Promise.all([
    import('/src/hummer.js'),import('/src/scale.js'),import('/src/actions.js'),import('/src/physics.js'),import('/src/layout.js')
  ])
  const check=(ok,label)=>{if(!ok)throw Error('Hummer export: '+label)}
  const bytes=[],encoder=new TextEncoder()
  const push=a=>bytes.push(new Uint8Array(a.buffer,a.byteOffset,a.byteLength))
  const int=(...x)=>push(Int32Array.from(x)),float=(...x)=>push(Float32Array.from(x))
  const blob=data=>{int(data.length);push(data)}
  const text=s=>blob(encoder.encode(s))
  const shader=mesh=>{
    const shader={vertexShader:'',fragmentShader:'',uniforms:{}}
    mesh.material.onBeforeCompile(shader)
    return shader.uniforms
  }
  let cat,detail,body,bones,uniforms,clock
  async function load(){
    cat=await makeHummer()
    cat.root.scale.setScalar(CAT_SCALE)
    cat.setFur(1)
    cat.scarf(true)
    cat.washSide(1,0)
    body=cat.body
    detail=body.parent
    bones=detail.skeleton.bones
    uniforms=shader(detail)
    clock=0
  }
  await load()
  const count=bones.length,tail=bones.findIndex(b=>b.name==='Tail 0')
  const report={bones:count,tailAnchors:bones.filter(b=>b.name.startsWith('Tail ')).length,meshes:[],clips:{}}
  check(body.skeleton.bones.every((b,i)=>b===bones[i]),'skeleton mismatch')
  check(report.tailAnchors===29&&bones[tail+28].name==='Tail 28','plume chain')
  check(CAT_SCALE===.37&&count<256&&new Uint8Array(new Uint16Array([1]).buffer)[0]===1,'format assumptions')
  int(0x524d5548,3,count,tail)
  float(CAT_SCALE)
  bones.forEach((bone,index)=>{
    const parent=bones.indexOf(bone.parent)
    check(parent<index&&(parent>=0||bone.parent===detail),'unexpected bone parent')
    text(bone.name);int(parent)
  })
  // The lids slide on an oblique axis. A TRS decomposition of this shear
  // discards the slope of both corners. Factor its fixed basis into two
  // rotations with an intervening scale. Only travel and origin animate.
  const {closeEye}=await import('/src/skull.js')
  const lids=bones.filter(b=>b.name==='Lid')
  check(lids.length===2,'expected paired lids')
  for(const [i,source] of lids.entries()){
    const probe={matrix:source.matrix.clone()}
    closeEye({position:source.position.clone()},probe,i===0?-1:1,1)
    const e=probe.matrix.elements,V=source.position.constructor
    // Reflected X for Unity. j is the closing direction and v is the
    // normal to the line joining the two corners. i lies on that line.
    const j=new V(0,1,-e[6]).normalize(),v=new V(e[1],1,0).normalize()
    const axis=j.clone().addScaledVector(v,-j.dot(v)).normalize()
    const k=axis.clone().cross(j).normalize()
    const sum=axis.clone().add(j),diff=j.clone().sub(axis)
    const scale=[sum.length()*Math.SQRT1_2,diff.length()*Math.SQRT1_2,1]
    const rotation=source.quaternion.clone().setFromRotationMatrix(
      probe.matrix.clone().identity().makeBasis(sum.normalize(),diff.normalize(),k))
    const basis=probe.matrix.clone().identity().makeBasis(axis,j,k)
    int(bones.indexOf(source))
    float(...rotation.toArray(),...scale)
    const d=probe.matrix.clone().makeScale(e[0],e[5],e[10])
    const closed=basis.clone().multiply(d).multiply(basis.clone().invert())
    for(const idx of [0,1,2,4,5,6,8,9,10])
      check(Math.abs(closed.elements[idx]-e[idx]*([1,2,4,8].includes(idx)?-1:1))<1e-6,'lid frame')
  }
  // One atlas with browser sRGB decoding, two unmodified linear R8 noise maps.
  const pelt=shader(body),ink=pelt.pigments.value.image
  const canvas=document.createElement('canvas')
  canvas.width=ink.width;canvas.height=ink.height
  canvas.getContext('2d').drawImage(ink,0,0)
  const png=atob(canvas.toDataURL().split(',')[1])
  blob(Uint8Array.from(png,c=>c.charCodeAt(0)))
  for(const {image} of [pelt.fibreMap.value,uniforms.coatGrain.value]){
    int(image.width,image.height)
    check(image.data.length===image.width*image.height,'grain format')
    push(image.data)
  }
  // Separate renderers keep both sets of inverse binds. Three uses an
  // identity bindMatrix on each and different boneInverses for the sculpt.
  const firstCloth=detail.userData.parts.find(p=>p.name==='scarf')
  const required=['iris','lid','ear','faceFur','mouth','tongue','jaw','nose','whiskers','tail','tailFur','pads','scarf']
  check(required.every(k=>detail.userData.parts.some(p=>p.name===k&&p.count>0)),'missing detail')
  function mesh(source,kind,start,end,first,last){
    const {geometry:g,skeleton}=source
    const {position:p,normal:n,color:c,skinIndex:j,skinWeight:w,_surface,surface,_pigment,earCup,plumeHair,pilo}=g.attributes
    const size=end-start,triangles=(last-first)/3
    check(source.bindMatrix.equals(source.bindMatrix.clone().identity()),'nonidentity bind matrix')
    int(kind,size,last-first)
    for(const inverse of skeleton.boneInverses){
      const a=inverse.elements.map((v,k)=>((k%4===0)!==(k<4))?-v:v)
      float(...a)
    }
    // Preserve float attributes bit for bit. Store the coat colour and
    // the signed feature normals in their original normalized byte form.
    const fields=kind?7:10,stride=kind===1?19:kind?12:11
    const values=new Float32Array(size*fields),tags=new Uint8Array(size*stride)
    const compact=kind?n:c,full=kind?c:n
    check(compact.normalized&&compact.array instanceof (kind?Int8Array:Uint8Array),'compact vertex channel')
    for(let i=start;i<end;i++){
      const b=(i-start)*stride,k=(i-start)*fields
      values[k]=-p.getX(i);values[k+1]=p.getY(i);values[k+2]=p.getZ(i)
      values[k+3]=(kind?1:-1)*full.getX(i);values[k+4]=full.getY(i);values[k+5]=full.getZ(i)
      values[k+6]=(_surface||surface).getX(i)
      if(kind)tags[b+11]=earCup.getX(i)
      else{
        values[k+7]=_pigment.getX(i);values[k+8]=_pigment.getY(i);values[k+9]=_pigment.getZ(i)
      }
      for(let l=0;l<3;l++)tags[b+l]=compact.array[i*compact.itemSize+l]
      let sum=0
      for(let l=0;l<4;l++){
        const id=j.getComponent(i,l),weight=Math.round(255*w.getComponent(i,l))
        check(id<count&&weight>=0&&weight<=255,'skin range')
        tags[b+3+l]=id;tags[b+7+l]=weight;sum+=weight
        if(kind===1)tags[b+12+l]=plumeHair.getComponent(i,l)
      }
      check(sum===255,'weight normalization')
      if(kind===1)for(let l=0;l<3;l++)tags[b+16+l]=pilo.getComponent(i,l)
    }
    // Separate the noisy mantissa bits from the smoother high bytes.
    // Each byte lane is a sequence of differences modulo 256.
    const raw=new Uint8Array(values.buffer),packed=new Uint8Array(raw.length)
    for(let lane=0;lane<4*fields;lane++){
      let prior=0
      for(let i=0,pos=lane;i<size;i++,pos+=4*fields){
        packed[lane*size+i]=raw[pos]-prior
        prior=raw[pos]
      }
    }
    push(packed);push(tags)
    // Reflect triangle winding once, then store signed index differences.
    const length=last-first,indices=new Uint8Array(3*length)
    let prior=0
    for(let i=0;i<length;i++){
      const id=g.index.getX(first+i+[0,1,-1][i%3])-start
      check(id>=0&&id<size&&size<=0x800000,'index crosses renderer')
      const delta=id-prior,code=(delta<<1)^(delta>>31)
      indices[i]=code;indices[i+length]=code>>>8;indices[i+2*length]=code>>>16
      prior=id
    }
    push(indices)
    report.meshes.push({name:['coat','details','scarf'][kind],vertices:size,triangles})
  }
  mesh(body,0,0,body.geometry.attributes.position.count,0,body.geometry.index.count)
  mesh(detail,1,0,firstCloth.vertexStart,0,firstCloth.start)
  mesh(detail,2,firstCloth.vertexStart,detail.geometry.attributes.position.count,firstCloth.start,detail.geometry.index.count)

  // The studio has both a sculpt morph and a procedural pressed groom.
  // Keep a sparse optional asset so normal gameplay never loads this shape.
  async function send(all,receive){
    for(let i=0;i<all.length;i+=393216){
      let encoded=''
      for(let k=i;k<Math.min(i+393216,all.length);k+=8192)encoded+=String.fromCharCode(...all.subarray(k,k+8192))
      await receive(btoa(encoded))
    }
  }
  const dry=detail.geometry.attributes.position.array.slice()
  const morph=body.geometry.morphAttributes.position[0]
  check(body.geometry.morphTargetsRelative&&morph.count===body.geometry.attributes.position.count,'pressed morph')
  cat.setFur(0)
  const flat=detail.geometry.attributes.position.array
  check(body.morphTargetInfluences[0]===1,'pressed coat weight')
  const blocks=[Int32Array.of(0x434d5548,1)]
  report.pressed=[]
  for(const [kind,model] of report.meshes.entries()){
    const n=model.vertices,start=kind===2?firstCloth.vertexStart:0
    const packed=new ArrayBuffer(n*16),value=new Float32Array(packed),index=new Uint32Array(packed)
    let changed=0
    for(let i=0;i<n;i++){
      const k=3*(i+start)
      const x=kind?flat[k]-dry[k]:morph.array[k]
      const y=kind?flat[k+1]-dry[k+1]:morph.array[k+1]
      const z=kind?flat[k+2]-dry[k+2]:morph.array[k+2]
      if(x===0&&y===0&&z===0)continue
      const j=4*changed++
      index[j]=i
      value[j+1]=-x;value[j+2]=y;value[j+3]=z
    }
    blocks.push(Int32Array.of(n,changed),new Uint8Array(packed,0,16*changed))
    report.pressed.push(changed)
  }
  cat.setFur(1)
  check(report.pressed[0]>1000&&report.pressed[1]>1000,'missing pressed hairs')
  for(const block of blocks)await send(new Uint8Array(block.buffer,0,block.byteLength),window.receiveCoatBytes)
  report.coatBytes=blocks.reduce((n,block)=>n+block.byteLength,0)

  // Optional close-focus hairs. Keep the same strand path in both
  // renderers. A hair inherits its root's bone influences. Its vertices
  // need only a small relative offset and the pressed displacement.
  {
    const {guardGeometry}=await import('/src/guard-hair.js')
    const roots=[],g=guardGeometry(body.geometry,k=>roots.push(k))
    const a=g.attributes,p=body.geometry.attributes.position
    const delta=g.morphAttributes.position[0]
    const n=roots.length
    check(n>0&&g.index.count===n*9&&a.position.count===n*5,'guard hair topology')
    const storage=new ArrayBuffer(16+n*94),raw=new Uint8Array(storage)
    const words=new DataView(storage)
    new Uint32Array(storage,0,4).set([0x52494148,1,p.count,n])
    let at=16
    const quantize=x=>{
      const v=Math.round(x*80000)
      check(Math.abs(v)<32768,'guard hair offset')
      words.setInt16(at,v,true);at+=2
    }
    for(const [strand,root] of roots.entries()){
      words.setUint32(at,root,true);at+=4
      for(let j=5*strand;j<5*strand+5;j++){
        for(let k=0;k<3;k++)quantize((k?1:-1)*(a.position.getComponent(j,k)-p.getComponent(root,k)))
        for(let k=0;k<3;k++)quantize((k?1:-1)*delta.getComponent(j,k))
        for(let k=0;k<3;k++)words.setInt8(at++,Math.round((k?127:-127)*a.normal.getComponent(j,k)))
        for(let k=0;k<3;k++)raw[at++]=a.color.array[4*j+k]
      }
    }
    check(at===storage.byteLength,'guard hair length')
    report.hairBytes=at
    report.hairs=n
    await send(raw,window.receiveHairBytes)
    g.dispose()
  }

  // Frame 0 is the animated mesh pivot. It is independent of world travel
  // and carries the original body roll and vertical offsets.
  const width=(count+1)*10+8,feet=[0,0,0,0]
  function pose(){
    const row=new Float32Array(width)
    let i=0
    for(const node of [detail,...bones]){
      if(!node.matrixAutoUpdate){
        check(node.name==='Lid','unhandled non-TRS joint')
        const e=node.matrix.elements
        row[i++]=-e[12];row[i++]=e[13];row[i++]=e[14]
        row[i++]=0;row[i++]=0;row[i++]=0;row[i++]=1
        row[i++]=e[0];row[i++]=e[5];row[i++]=e[10]
        continue
      }
      const {position:p,quaternion:q,scale:s}=node
      row[i++]=-p.x;row[i++]=p.y;row[i++]=p.z
      row[i++]=q.x;row[i++]=-q.y;row[i++]=-q.z;row[i++]=q.w
      row[i++]=s.x;row[i++]=s.y;row[i++]=s.z
    }
    uniforms.felineGaze.value.toArray(row,i)
    uniforms.whiskerFloor.value.toArray(row,i+4)
    row[i+7]=uniforms.alertCoat.value
    check(row.every(Number.isFinite),'non-finite pose')
    return row
  }
  const clips=[]
  function record(name,frames,duration,loop=-1){
    check(frames.length>1&&duration>0&&loop<duration,name)
    // Hemisphere continuity avoids quantizing false +/- jumps in a rotation.
    for(let i=1;i<frames.length;i++){
      const a=frames[i-1],b=frames[i]
      for(let k=3;k<width-8;k+=10){
        if(a[k]*b[k]+a[k+1]*b[k+1]+a[k+2]*b[k+2]+a[k+3]*b[k+3]<0)
          for(let j=k;j<k+4;j++)b[j]=-b[j]
      }
    }
    clips.push({name,frames,duration,loop})
    report.clips[name]=[frames.length,duration]
  }
  const step=(dt,age=0,action='',speed=0,turn=0,extra={},air=false)=>{
    cat.update(clock+=dt,dt,speed,air,action,age,turn,{feet,...extra})
  }
  const warm=()=>{for(let i=0;i<120;i++)step(1/120)}
  function closeLoop(frames,start,overlap){
    // Approach the beginning along its actual preceding samples. This
    // preserves paw phase and avoids a frozen pose at the wrap.
    const end=frames.length-1
    for(let i=0;i<=overlap;i++){
      const from=frames[end-i],to=frames[start-i]
      const u=1-i/overlap,f=u*u*(3-2*u)
      for(let j=0;j<width;j++){
        if(j<width-8&&j%10===3){
          const sign=from[j]*to[j]+from[j+1]*to[j+1]+from[j+2]*to[j+2]+from[j+3]*to[j+3]<0?-1:1
          let n=0
          for(let a=j;a<j+4;a++){from[a]+=(sign*to[a]-from[a])*f;n+=from[a]*from[a]}
          for(let a=j;a<j+4;a++)from[a]/=Math.sqrt(n)
          j+=3
        }else from[j]+=(to[j]-from[j])*f
      }
    }
  }
  async function action(name,seconds,hz,loop=-1){
    await load()
    warm()
    if(name==='meow')cat.react(0)
    const fullWash=name==='fullGroom',state=fullWash?'groom':name==='idle'?'':name
    const frames=[],offset=loop===0?1:0
    const ticks=Math.round(120*(seconds+offset)),stride=120/hz
    for(let i=0;i<=ticks;i++){
      step(1/120,i/120,state,0,0,{fullWash})
      if(i%stride===0)frames.push(pose())
    }
    if(loop>=0)closeLoop(frames,Math.round((loop+offset)*hz),Math.round(.55*hz))
    record(name,frames.slice(offset*hz),seconds,loop)
  }
  await action('idle',10,30,0)
  for(const name of ['sit','nap','loaf'])await action(name,9,30,3)
  // Release all four feet in their natural order. Crossfading from
  // sitting directly to idle slides the long hind step along the ground.
  await load()
  warm()
  for(let i=0;i<360;i++)step(1/120,i/120,'sit')
  const stand=[pose()]
  for(let i=0;i<120;i++){
    step(1/120,i/120)
    if(i%2)stand.push(pose())
  }
  record('standFromSit',stand,1)
  // The first step out of a crouch is not one cycle of steady walking.
  // Record the actual motor at the player's fixed tick. Each take starts
  // on the last seated sample and carries the early ground contacts.
  const starts=[['Slow',.21,0],['Walk',.58,0],['Trot',1,0],['Run',1,0,true]]
  for(const fast of [false,true])for(const sign of [-1,1])for(const angle of [45,90,165])
    starts.push([(fast?'Run':'')+(sign<0?'Right':'Left')+angle,1,angle*sign,fast])
  for(const [key,strength,degrees,sprint=false] of starts){
    await load()
    const ground=createGround(true),sim=motor(cat.root,ground)
    sim.reset(16,-35,0)
    const a=degrees*Math.PI/180
    for(let i=-240;i<0;i++)step(1/60,(i+180)/60,i>=-180?'sit':'')
    const frames=[pose()]
    for(let i=0;i<32;i++){
      const m=sim.frame(1/60,Math.sin(a)*strength,Math.cos(a)*strength,sprint)
      step(1/60,i/60,'',m.speed,m.turn,{turnAim:a-cat.root.rotation.y,jump:m.jump})
      frames.push(pose())
    }
    record('leave'+key,frames,32/60)
  }
  // The shutter in src/class-shot.js uses a fixed blink phase and a
  // look target in the cat's frame. A generic sitting clip looks away.
  for(const [name,d,h] of [['soloPhoto',1.46,.343],['smallPhoto',1.72,.278],['classPhoto',1.95,.312]]){
    await load()
    const aim=cat.root.position.clone().set(-Math.sin(.41)*d,h,Math.cos(.41)*d).divideScalar(CAT_SCALE)
    for(let i=0;i<40;i++)cat.update(3.8,1/30,0,false,'sit',2.32,0,{feet,aim})
    const hold=pose()
    record(name,[hold,hold.slice()],1)
  }
  for(const name of ['roll','meow','purr','stretch','groom'])await action(name,actions[name].duration,60)
  await action('fullGroom',actions.groom.duration*washPasses+sideWashDuration,60)

  // The game measures stride from root travel. A moving, rotating root
  // exercises foot plants, gaze lead, spinal bend and the inertial tail.
  const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}
  async function gait(name,speed,yaw,cycles){
    await load()
    warm()
    const pivot=smooth((Math.abs(yaw)-1.25)/4.3)
    const cadence=Math.max(1.193+5.085*Math.min(.39,speed)+1.54*Math.max(0,speed-.39)-.415*(1-smooth((speed-.044)/.073)),
      .778+3.46*pivot,(1-smooth((speed-.078)/.115))*Math.min(3.12,.79*Math.abs(yaw)))
    const perCycle=Math.ceil(60/cadence),dt=1/(2*cadence*perCycle),frames=[]
    function move(){
      const root=cat.root,a=root.rotation.y+=yaw*dt
      root.position.x+=Math.sin(a)*speed*SPRINT*dt
      root.position.z+=Math.cos(a)*speed*SPRINT*dt
      step(dt,0,'',speed,yaw/10.65,{turnAim:yaw*.12})
    }
    // Advance to the same forepaw contact on all three speed bands.
    for(let i=0;i<Math.ceil(2/dt);i++)move()
    // steps[] gives only the side, so a hind landing could put a turn
    // half a stride away from the forward take. Track the striped paw.
    let planted=false
    for(let i=0;i<4*perCycle;i++){
      const raised=cat.feet[0].y>1e-6
      move()
      if(raised&&cat.feet[0].y<=1e-6){planted=true;break}
    }
    check(planted,name+' has no forepaw landing')
    for(let i=0;i<=(cycles+1)*perCycle;i++){frames.push(pose());move();move()}
    closeLoop(frames,perCycle,Math.max(3,Math.round(.43*perCycle)))
    record(name,frames.slice(perCycle),cycles/cadence,0)
  }
  for(const [name,speed,cycles] of [['walk',.096,2],['trot',TROT/SPRINT,3],['run',1,4]]){
    for(const [suffix,yaw] of [['',0],['L',3.2],['R',-3.2]])await gait(name+suffix,speed,yaw,cycles)
  }
  // Capture real motor phases. No ballistic or ledge displacement is
  // included in local transforms. The Unity motor owns world motion.
  async function flight(type){
    await load()
    const terrain=createGround(),sim=motor(cat.root,terrain),dt=1/120
    const {x,z,d,reach}=readingLedge
    terrain.solid(x,z,readingLedge.w,d,readingLedge.h).readingLedge=true
    if(type==='ledge'||type==='slip')sim.reset(x,z+d/2+reach,Math.PI)
    else sim.reset(16,-35,0)
    warm()
    const rows={}
    if(type==='pounce')check(sim.pounce(),'pounce rejected')
    else sim.jump(true)
    let held=0,last=''
    // Include the entire crest after the charged crouch and 1.6 s hang.
    for(let i=0;i<400;i++){
      const slip=type==='slip'&&last==='hang'&&held>.35
      const m=sim.frame(dt,0,slip?1:0)
      const phase=m.jump?.phase==='land'&&m.jumping?'crest':m.jump?.phase||''
      if(phase==='hang'&&(held+=dt)>1.6&&type==='ledge')sim.releaseJump()
      const pounce=type==='pounce'&&i*dt<=actions.pounce.duration
      step(dt,i*dt,pounce?'pounce':'',m.speed,m.turn,{jump:m.jump},m.jumping)
      const frame=pose()
      if(pounce)(rows.pounce??=[]).push(frame)
      if(phase)(rows[phase]??=[]).push(frame)
      last=phase
    }
    const rise=Math.sqrt(2*1.14/9.81)
    const lengths={gather:.083,rise,fall:rise,land:.215,reach:.106,pull:.328,crest:.174,slip:.19,pounce:actions.pounce.duration}
    const keys={jump:['gather','rise','fall','land'],ledge:['reach','hang','pull','crest'],slip:['slip'],pounce:['pounce']}
    for(const key of keys[type]){
      const frames=rows[key]
      check(frames?.length>1,'missing motor phase '+key)
      if(key==='hang'){
        // A player can keep holding the edge beyond the initial catch.
        closeLoop(frames,60,34)
        record(key,frames,(frames.length-1)*dt,.5)
      }else record(key,frames,lengths[key])
    }
  }
  for(const name of ['jump','ledge','slip','pounce'])await flight(name)
  // Retain every frame. Bound the rounding error of a component to
  // 0.00002 in rig space unless the full 16-bit range is already needed.
  // Integer second differences keep still poses and smooth arcs compact
  // without accumulating any extra error during reconstruction.
  int(clips.length)
  let peak=0
  for(const {name,frames,duration,loop} of clips){
    text(name);float(duration,loop);int(frames.length)
    const range=new Float32Array(2*width),channels=[]
    for(let k=0;k<width;k++){
      let min=Infinity,max=-Infinity
      for(const f of frames){min=Math.min(min,f[k]);max=Math.max(max,f[k])}
      range[2*k]=min
      if(max-min>1e-7){range[2*k+1]=Math.max(.00004,(max-min)/65535);channels.push(k)}
    }
    push(range)
    const n=frames.length,packed=new Uint8Array(2*channels.length*n)
    let offset=0
    for(const k of channels){
      const low=range[2*k],step=range[2*k+1]
      let prev=0,velocity=0
      for(let i=0;i<n;i++){
        const original=frames[i][k],q=Math.round((original-low)/step)
        check(q>=0&&q<=65535,'motion range')
        const error=Math.abs(original-Math.fround(low+Math.fround(q*step)))
        check(error<=step*.5+1e-6,'motion precision')
        peak=Math.max(peak,error)
        const change=q-prev,d=(change-velocity)<<16>>16
        const code=(d<<1)^(d>>31)
        packed[offset+i]=code;packed[offset+n+i]=code>>>8
        prev=q;velocity=change
      }
      offset+=2*n
    }
    push(packed)
  }
  report.maxChannelError=peak
  int(0x21444e45)
  const all=new Uint8Array(bytes.reduce((n,a)=>n+a.length,0))
  let offset=0
  for(const a of bytes){all.set(a,offset);offset+=a.length}
  await send(all,window.receiveHeroBytes)
  return {...report,bytes:all.length}
}
