import * as T from 'three'
import {randomSeed} from './layout.js'

const {sin,cos,PI,max,min,abs}=Math
const tau=PI*2, goldenAngle=2.39996323
const V=T.Vector3
const polar=(a,r,y)=>new V(r*cos(a),y,r*sin(a))
const clamp=x=>max(0,min(1,x))

// Each tile is a painted spray, from the petiole at the bottom to the youngest
// leaves at the top. The three flowering states occupy matching atlas columns.
function foliageMap(){
  if(typeof document==='undefined')return null
  const canvas=document.createElement('canvas'), tile=384
  canvas.width=canvas.height=tile*4
  const c=canvas.getContext('2d')
  const rand=randomSeed(15646)
  const pick=palette=>palette[Math.floor(rand()*palette.length)]
  function stroke(color,width,...coords){
    c.strokeStyle=color
    c.lineWidth=width
    c.beginPath()
    c.moveTo(coords[0],coords[1])
    for(let k=2;k<coords.length;k+=2)c.lineTo(coords[k],coords[k+1])
    c.stroke()
  }

  // Two planes of colour and a fine midrib keep the leaf shapes legible
  // against the sky. The kachnar has a characteristic split, rounded tip.
  const leaves=[
    ['#174644','#296048','#579238'],
    ['#235c43','#387c3f','#88b33e'],
    ['#316c3a','#559135','#a3c546'],
    ['#53862e','#78a935','#cbd94a'],
    ['#739c31','#9cba34','#f7da57']
  ]
  function leaf(x,y,angle,len,width,palette,shape=0){
    c.save()
    c.translate(x,y)
    c.rotate(angle)
    c.scale(width,len)
    const bend=(rand()-.5)*.24
    for(const sign of [-1,1]){
      c.beginPath()
      c.moveTo(0,0)
      if(shape===2){
        c.bezierCurveTo(.71*sign,-.09,.61*sign,-1.33,.14*sign,-.94)
        c.lineTo(0,-.75)
      }else if(shape===1){
        c.bezierCurveTo(sign*.52,-.1,sign*.66,-1.04,bend,-1)
      }else{
        c.bezierCurveTo(.48*sign,-.23,.61*sign,-.62,bend,-1)
      }
      c.quadraticCurveTo(bend*.4,-.44,0,0)
      c.fillStyle=palette[sign===1?0:1]
      c.fill()
    }
    c.fillStyle=palette[2]
    c.beginPath()
    c.moveTo(0,-.067)
    c.quadraticCurveTo(-.073,-.43,bend*(shape===2?.7:1),shape===2?-.72:-.99)
    c.quadraticCurveTo(.042,-.4,0,-.067)
    c.fill()
    if(shape!==1){
      c.beginPath()
      c.moveTo(-.28,-.35)
      c.quadraticCurveTo(-.33,-.6,bend-.08,-.8)
      c.quadraticCurveTo(-.39,-.63,-.28,-.35)
      c.fill()
    }
    c.restore()
  }

  const flame=[
    ['#be331c','#ff5612','#ffb424'],
    ['#de3914','#ff7615','#ffcc43'],
    ['#992522','#ec3915','#ff851c']
  ]
  const rose=[
    ['#ad4362','#ef8795','#ffd8c3'],
    ['#d66478','#ffbcb9','#fff4da'],
    ['#de7d89','#ffc6c1','#fff6e7']
  ]
  function bloom(x,y,r,pink){
    const [dark,light,edge]=pick(pink?rose:flame)
    c.save()
    c.translate(x,y)
    c.rotate(rand()*tau)
    c.scale(r,r*(.64+.39*rand()))
    for(let i=0;i<5;i++){
      c.rotate(tau/5)
      c.beginPath()
      c.moveTo(0,0)
      c.bezierCurveTo(-.16,-.31,-.58,-.76,-.13,-.96)
      c.bezierCurveTo(.17,-1.19,.62,-.88,.38,-.46)
      c.lineTo(0,0)
      c.fillStyle=light
      c.fill()
      c.beginPath()
      c.moveTo(0,0)
      c.quadraticCurveTo(.04,-.68,.32,-.88)
      c.quadraticCurveTo(.61,-.51,0,0)
      c.fillStyle=dark
      c.fill()
      c.beginPath()
      c.moveTo(-.23,-.51)
      c.quadraticCurveTo(-.42,-1,.13,-.99)
      c.quadraticCurveTo(-.22,-.86,-.23,-.51)
      c.fillStyle=edge
      c.fill()
    }
    c.fillStyle='#ffcd50'
    c.beginPath()
    c.arc(0,0,.155,0,tau)
    c.fill()
    c.restore()
  }

  function spray(species,index){
    const orange=species===1,pink=species===2
    const flowers=[]
    c.translate(0,95)
    c.scale(1,.81)
    const tilt=(index-1.5)*.068
    c.transform(1,0,tilt,1,-tilt*496,0)
    stroke('#543720',7,256,502,241,370,264,222,250,90)
    for(let i=0;i<11;i++){
      const side=i%2?-1:1
      const a=(1-i/11)*1.18*side+rand()*.29-.16
      const x=250+(rand()-.5)*35, y=405-i*28
      const length=100+rand()*56
      const v=sin(a),w=-cos(a)
      const X=x+length*v,Y=y+length*w
      stroke('#66642a',4,x,y,X,Y)
      const count=orange?8:5
      for(let j=0;j<count;j++){
        const t=.18+j*.8/count
        const shade=min(4,Math.floor(rand()*3+t+i*.078))
        for(const s of [-1,1]){
          const angle=a+s*(.75+.54*rand())
          const L=(orange?39:72)*(1+rand()*.48-t*.27)
          leaf(x+length*v*t,y+length*w*t,angle,L,L*(pink?.87:orange?.46:.58),leaves[shade],species)
        }
      }
      leaf(X-v*8,Y-w*8,a,orange?36:67,orange?19:40,leaves[2+Math.floor(rand()*3)],species)
      if(species && (i%3===0 || rand()<[.24,.47,.69,1][index])){
        flowers.push([X,Y,20+rand()*14])
      }
    }
    for(const [x,y,r] of flowers){
      const count=index>1?6:3
      for(let j=0;j<count;j++){
        const t=j*goldenAngle
        bloom(x+cos(t)*r,y+sin(t)*r,r*(rand()*.45+.81),pink)
      }
    }
  }

  function palm(index){
    // Long, paired pinnae with uneven, trailing ends.
    stroke('#bea852',10,256,518,256,20)
    for(let i=0;i<31;i++){
      const t=i/31
      for(const s of [-1,1]){
        const y=511-t*467
        const x=256+s*(211-100*t)*(.68+.45*sin(PI*t))*(.83+rand()*.25)
        const tip=y-42-66*t+rand()*50
        const [shadow,main,rim]=leaves[min(4,Math.floor(rand()*2.8+t+index*.46))]
        c.beginPath()
        c.moveTo(256,y)
        c.quadraticCurveTo(x-s*47,y+4,x,tip)
        c.quadraticCurveTo(x-s*36,y-25,256,y-19)
        c.fillStyle=main
        c.fill()
        c.beginPath()
        c.moveTo(256,y-9)
        c.quadraticCurveTo(x-s*41,y-14,x,tip)
        c.quadraticCurveTo(x-s*47,y,256,y)
        c.fillStyle=shadow
        c.fill()
        stroke(rim,1.75,256,y-16,x-s*64,y-25)
      }
    }
    stroke('#c3bc52',5,256,514,256,8)
  }

  function bark(palm){
    c.fillStyle=palm?'#a36b42':'#834933'
    c.fillRect(0,0,512,512)
    for(let i=0;i<230;i++){
      const x=rand()*512,y=rand()*550,w=rand()*17+2,h=rand()*93+16
      c.fillStyle=pick(['#4d252342','#e5995130','#301d2733','#ffca7d26'])
      c.beginPath()
      c.moveTo(x,y)
      c.lineTo(x+w,y-h*.27)
      c.lineTo(x+w*.65,y-h)
      c.lineTo(x-3,y-h*.59)
      c.fill()
    }
    if(palm)for(let i=0;i<25;i++){
      const h=i*21,dy=rand()*13
      stroke('#593530',4,0,h,210,h+dy,298,h+dy,512,h)
      stroke('#d3955b',2,0,h+4,215,h+dy+4,298,h+dy+4,512,h+4)
    }
  }
  for(let row=0;row<4;row++)for(let col=0;col<4;col++){
    c.save()
    c.translate(col*tile,row*tile)
    c.scale(tile/512,tile/512)
    c.beginPath()
    c.rect(0,0,512,512)
    c.clip()
    if(row<3)spray(row,col)
    else if(col<2)palm(col)
    else bark(col===3)
    c.restore()
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=2
  return map
}

// All trees start eight metres high. Geometry is generated once per growth
// habit, then shared by the trees of that habit across the whole campus.
function treeShape(form,far){
  const palm=form===3, rand=randomSeed(106937+form*4817)
  const pos=[], normals=[], color=[], uv=[], flex=[], indices=[]
  const signed=() => rand()*2-1
  function vertex(p,n,tint,cell,u,v,bend=0){
    pos.push(p.x,p.y,p.z)
    normals.push(n.x,n.y,n.z)
    color.push(...tint)
    const x=(cell%4+.034+u*.932)/4, y=(3-Math.floor(cell/4)+.034+v*.932)/4
    uv.push(x,y)
    flex.push(bend)
  }
  function join(i,stride){
    indices.push(i,i+1,i+stride,i+1,i+stride+1,i+stride)
  }

  // Carry a perpendicular frame along each limb to avoid twists in the bark.
  function limb(path,sides,depth=0){
    if(far)sides=max(3,Math.ceil(sides*.5))
    if(far&&depth>0)path=path.filter((_,j)=>j===0||j===path.length-1||(depth===1&&j===1))
    let right=new V(1,0,0)
    for(let j=0;j<path.length;j++){
      const [p,r]=path[j], t=j/(path.length-1)
      const axis=path[min(j+1,path.length-1)][0].clone()
        .sub(path[max(0,j-1)][0]).normalize()
      if(abs(axis.dot(right))>.98)right.set(0,0,1)
      right.addScaledVector(axis,-axis.dot(right)).normalize()
      const back=new V().crossVectors(axis,right)
      const light=(depth===0?.84:.78)+.2*sin(t*PI)-.24*clamp((p.y-3)/2)
      for(let i=0;i<=sides;i++){
        const a=i*tau/sides
        const n=right.clone().multiplyScalar(cos(a)).addScaledVector(back,sin(a))
        const scale=1+.083*sin(a*3+t*1.6)+.038*cos(a*5-t)
        const point=p.clone().addScaledVector(n,r*scale)
        const value=light+.085*cos(a*4.0)
        vertex(point,n,[value,value,value+.14],palm?15:14,i/sides,t)
        if(i>0&&j>0)join(flex.length-sides-3,sides+1)
      }
    }
  }

  function leaves(base,a,pitch,length,width,tile,under=false){
    const roll=(.3+.94*rand())*(signed()<0?-1:1)
    const forward=polar(a,cos(pitch),sin(pitch))
    const across=polar(a+PI/2,1,0).applyAxisAngle(forward,roll)
    const bend=new V().crossVectors(across,forward)
    const shade=.86+rand()*.25, bow=.15+rand()*.21, seg=far?1:2
    const ribs=under?1:seg
    for(let j=0;j<=seg;j++)for(let i=0;i<=ribs;i++){
      const t=j/seg,u=i/ribs
      const p=base.clone().addScaledVector(forward,length*t).addScaledVector(across,width*(u-.5))
      p.addScaledVector(bend,bow*(sin(PI*t)-abs(u-.5)*1.46*sin(PI*t*.8)))
      if(p.y<4.29)p.y=4.29-(4.29-p.y)*.227
      if(p.y>7.72)p.y=7.72+(p.y-7.72)*.47
      // Round the lighting across each bough, independent of the angle of
      // the individual sprays. Light filters down in softer, cooler layers.
      const n=new V(p.x*.24,p.y*.53-2.75,p.z*.24)
        .addScaledVector(forward,t*.67).addScaledVector(across,(u-.5)*1.42).normalize()
      const light=clamp((p.y-4.8)*.29+.19*t-(under?.19:0))
      const tint=[shade*(.14+1.25*light),shade*(.38+.85*light),shade*(1.05-.07*light)]
      vertex(p,n,tint,tile,u,t,(.03+.97*t)*(under?-1:1))
      if(i&&j)join(flex.length-ribs-3,ribs+1)
    }
  }

  function broadleaf(){
    const yaw=rand()*tau, width=[1.03,.89,1.1][form]
    const trunk=[
      [new V(0,-.095,0),.515],[polar(yaw,.023,.27),.358],
      [polar(yaw,.104,1.23),.279],[polar(yaw+.37,.157,2.16),.245],
      [polar(yaw+.86,.203,3.15),.195],[polar(yaw+1.67,.158,4.18),.14],
      [polar(yaw+2.3,.229,5.08),.089],[polar(yaw+2.8,.286,6.47),.025]
    ]
    limb(trunk,10)
    for(let i=0;i<7;i++){
      const a=i*tau/7+signed()*.27, r=.65+.32*rand()
      if(!far)limb([[polar(a,.09,.65),.13],[polar(a,.29,.2),.198],
        [polar(a+.12,r*.69,.077),.118],[polar(a+.21,r,-.08),.037]],5,1)
    }
    // The first scaffold branches fork at different heights. Each fork
    // supports its own tuft of outer, hanging, and inward-facing leaves.
    for(let i=0;i<8;i++){
      const t=i/7
      const a=yaw+i*goldenAngle+signed()*.17
      const r=(2.44+.22*signed()-.79*t*t)*width
      const y=5.02+t*1.38+signed()*.19
      const j=3+Math.floor(i/3)
      const start=trunk[j][0].clone().lerp(trunk[j+1][0],(i%3)/3)
      const elbow=polar(a+.24*signed(),r*.27,start.y+.68+.3*rand())
      const middle=polar(a+.12*signed(),r*.58,y-.94)
      const joint=polar(a,r*.74,y-.47)
      limb([[start,.16-.05*t],[elbow,.132-.04*t],[middle,.094-.02*t],[joint,.061]],6,1)
      for(const side of [-1,1]){
        leaves(joint,a+side*1.15,.18+.48*rand(),1.26,1.63,i%4,true)
      }
      for(let fork=-1;fork<=1;fork++){
        const theta=a+fork*(.41+.12*rand())
        const step=fork===0?joint:middle
        const tip=polar(theta,r+signed()*.19,y+signed()*.21+(fork?0:.28))
        const knuckle=step.clone().lerp(tip,.56).add(polar(theta+.86,.11,-.09))
        limb([[step,.064],[knuckle,.044],[tip,.012]],4,2)
        const fan=rand()*.26, size=1.49+rand()*.37
        for(let k=0;k<4;k++){
          const bearing=theta+[0,1.12,-1.07,PI][k]+signed()*.25
          const slope=[-.29,.51,1.09,.39][k]+fan+.15*signed()
          const cell=Math.floor(rand()*4)
          leaves(tip,bearing,slope,size,size*(1.12+rand()*.22),cell)
        }
        leaves(tip,theta+signed()*.68,-.32-.32*rand(),1.18,1.56,i%4,true)
      }
    }
    for(let i=0;i<10;i++){
      const a=i*goldenAngle+yaw
      leaves(trunk[7][0],a,.51+rand()*.98,1.61+rand()*.29,1.88,i%4)
    }
  }

  function datePalm(){
    const turn=rand()*tau, trunk=[]
    for(let i=0;i<=11;i++){
      const t=i/11
      const p=polar(turn,.89*t*t-.27*sin(t*PI),6.22*t-.055)
      const r=.192+.117*Math.exp(-t*12)+.018*cos(t*PI*4)+.077*t**8
      trunk.push([p,r])
    }
    limb(trunk,11)
    const hub=trunk.at(-1)[0]
    for(let k=0;k<22;k++){
      const t=k/21, a=k*goldenAngle+turn+signed()*.14
      const span=(2.61+.31*rand())*(1-.65*t**4)
      const long=far?3:7,wide=far?1:2
      const width=.65+rand()*.21
      for(let j=0;j<=long;j++)for(let i=0;i<=wide;i++){
        const v=j/long, u=i/wide
        const h=(1.18+.6*t)*sin(PI*v*.79)-(2.44-2.58*t)*v*v
        const p=hub.clone().add(polar(a,span*v,h))
          .add(polar(a+PI/2,(2*u-1)*width,-abs(u-.5)*.48))
        const n=polar(a+u-.5,v,.68+(t-v)*.45).normalize()
        const shade=.57+.37*t+.18*v
        vertex(p,n,[shade*.88,shade,shade+.1],12+k%2,u,v,.05+.95*v)
        if(i&&j)join(flex.length-wide-3,wide+1)
      }
    }
  }

  if(palm)datePalm()
  else broadleaf()
  let highest=0
  for(let i=1;i<pos.length;i+=3)highest=max(highest,pos[i])
  for(let i=1;i<pos.length;i+=3)if(pos[i]>4)pos[i]=4+4*(pos[i]-4)/(highest-4)
  const geometry=new T.BufferGeometry()
  for(const [key,data,size] of [['position',pos,3],['normal',normals,3],
    ['color',color,3],['uv',uv,2],['flex',flex,1]]){
    geometry.setAttribute(key,new T.Float32BufferAttribute(data,size))
  }
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

// Share the exact same deformation with the depth pass so each fluttering
// spray casts a matching, perforated shadow.
function treeMaterials(map,time,focus){
  const common={map,side:T.DoubleSide,alphaTest:.42}
  const paint=new T.MeshLambertMaterial({...common,vertexColors:true})
  const depth=new T.MeshDepthMaterial({...common,depthPacking:T.RGBADepthPacking})
  function wind(shader){
    shader.uniforms.treeTime=time
    shader.vertexShader=`
      uniform float treeTime;
      attribute float species;
      attribute float flex;
      varying float vFoliage;
    `+shader.vertexShader
      .replace('#include <uv_vertex>',`
        #include <uv_vertex>
        #ifdef USE_MAP
          if(uv.y>.75 && flex>0.) vMapUv.y-=.25*species;
        #endif
        vFoliage=step(.01,abs(flex));
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 site=(instanceMatrix*vec4(position,1.)).xyz;
        float phase=dot(site,vec3(.43,.21,.28));
        float gust=sin(1.28*treeTime+phase)+.52*sin(2.43*treeTime+.67*phase);
        float flutter=sin(3.13*treeTime+phase*4.0+2.1*position.y);
        vec2 windDir=normalize(vec2(instanceMatrix[0].x,instanceMatrix[2].x));
        transformed.xz+=windDir*(.052*gust*smoothstep(1.9,7.4,position.y)+.061*abs(flex)*flutter);
        transformed.y+=abs(flex)*(.036*gust+.023*flutter);
      `)
  }
  depth.onBeforeCompile=wind
  paint.onBeforeCompile=shader=>{
    wind(shader)
    shader.uniforms.treeFocus=focus
    shader.fragmentShader=`
      varying float vFoliage;
      uniform vec3 treeFocus;
    `+shader.fragmentShader
      .replace('#include <alphatest_fragment>',`
        #include <alphatest_fragment>
        // Dissolve only the portion directly between the cat and the lens.
        if(vViewPosition.z<18.){
          vec3 ray=(viewMatrix*vec4(treeFocus,1.)).xyz;
          float f=dot(-vViewPosition,ray)/max(.01,dot(ray,ray));
          if(f>0. && f<1.){
            float d=length(vViewPosition+ray*f);
            float coverage=smoothstep(.26+.27*f,.58+.58*f,d);
            if(vFoliage>.5)coverage*=smoothstep(.62,1.65,vViewPosition.z);
            float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
            if(coverage<noise) discard;
          }
        }
        diffuseColor.rgb/=max(.59,diffuseColor.a);
      `)
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        if(vFoliage>.5)normal=normalize(vNormal);
      `)
      .replace('#include <opaque_fragment>',`
        outgoingLight+=diffuseColor.rgb*vec3(.17,.195,.27)*vFoliage;
        #include <opaque_fragment>
      `)
  }
  return {paint,depth}
}

export function createTrees(scene,trees){
  const time={value:0},focus={value:new V()}
  const {paint,depth}=treeMaterials(foliageMap(),time,focus)
  const batches=new Map(),rand=randomSeed(921047)
  const grove=new T.Group()
  const view=new V()
  grove.name='Campus trees'
  scene.add(grove)

  function batch(form,level){
    const id=form+4*level
    if(!batches.has(id)){
      const geo=treeShape(form,level>0)
      const species=new T.InstancedBufferAttribute(new Float32Array(trees.length),1)
      geo.setAttribute('species',species)
      const mesh=new T.InstancedMesh(geo,paint,trees.length)
      mesh.name=(form===3?'Palm':'Broadleaf '+form)+['',' · middle',' · distant'][level]
      mesh.customDepthMaterial=depth
      mesh.castShadow=mesh.receiveShadow=level<2
      mesh.frustumCulled=false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.count=0
      grove.add(mesh)
      batches.set(id,{mesh,species,order:[],dirty:false})
    }
    return batches.get(id)
  }

  const instances=trees.map(([x,z,size,kind,backdrop=false])=>{
    const form=kind==='palm'?3:Math.floor(rand()*3)
    const s=size/8, breadth=s*(.9+rand()*.18)
    const matrix=new T.Matrix4().makeRotationY(rand()*tau)
    matrix.scale(new V(breadth,s,breadth)).setPosition(x,0,z)
    const tint=new T.Color().setRGB(.79+.29*rand(),.87+.19*rand(),.8+.32*rand())
    const species=kind==='orange'?1:kind==='pink'?2:0
    const close=backdrop?null:batch(form,0)
    const middle=backdrop?null:batch(form,1)
    return {x,z,size,matrix,tint,species,close,middle,distant:batch(form,2),near:false}
  })

  function update(t,dt,playerPos,cameraPos){
    time.value=t
    const target=focus.value
    target.set(playerPos?.x||0,(playerPos?.y||0)+.68,playerPos?.z||0)
    if(cameraPos)view.copy(target).sub(cameraPos).normalize()
    for(const b of batches.values())b.mesh.count=0
    for(const tree of instances){
      const x=tree.x-(cameraPos?.x||0),z=tree.z-(cameraPos?.z||0)
      const y=tree.size*.55-(cameraPos?.y||0),d2=x*x+y*y+z*z
      // Keep potential shadow casters behind the camera. Outside the local
      // shadow map a generous view cone and distance fog bound the work.
      if(cameraPos&&d2>46*46 && (d2>190*190 || x*view.x+y*view.y+z*view.z<.26*Math.sqrt(d2)-tree.size))continue
      // A small overlap prevents toggling detail while the camera bobs.
      tree.near=tree.close!==null&&d2<(tree.near?30*30:26*26)
      const b=tree.near?tree.close:(tree.middle&&d2<=46*46?tree.middle:tree.distant)
      const index=b.mesh.count++
      if(b.order[index]===tree)continue
      b.order[index]=tree
      b.mesh.setMatrixAt(index,tree.matrix)
      b.mesh.setColorAt(index,tree.tint)
      b.species.setX(index,tree.species)
      b.dirty=true
    }
    for(const b of batches.values()){
      b.mesh.visible=b.mesh.count!==0
      if(!b.dirty)continue
      b.mesh.instanceMatrix.needsUpdate=true
      b.mesh.instanceColor.needsUpdate=true
      b.species.needsUpdate=true
      b.dirty=false
    }
  }
  update(0,0)
  return {update}
}
