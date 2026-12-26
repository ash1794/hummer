import * as T from 'three'
import {randomSeed,streets} from './layout.js'
import {CAT_SCALE} from './scale.js'

const {sin,cos,PI,max,min,abs}=Math
const tau=PI*2, goldenAngle=2.39996323
const V=T.Vector3
const polar=(a,r,y)=>new V(r*cos(a),y,r*sin(a))
const clamp=x=>max(0,min(1,x))

// Each tile is a painted spray, from the petiole at the bottom to the youngest
// leaves at the top. Broadleaf species occupy matching atlas columns. The
// bottom row is reserved for palm pinnae and the two kinds of bark.
function foliageMap(){
  if(typeof document==='undefined')return null
  const canvas=document.createElement('canvas'), tile=384
  canvas.width=tile*4;canvas.height=tile*5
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
    ['#273f32','#415737','#63824b'],
    ['#305339','#4d713f','#819854'],
    ['#446439','#698546','#a2b168'],
    ['#678039','#859e48','#bdca72'],
    ['#7d913a','#9bab52','#dcc269']
  ]
  function leaf(x,y,angle,len,width,palette,shape=0){
    c.save()
    c.translate(x,y)
    c.rotate(angle)
    c.scale(width,len)
    const bend=(rand()-.5)*.36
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
      const lit=c.createLinearGradient(0,0,.15*sign,-1)
      lit.addColorStop(0,palette[0])
      lit.addColorStop(.74,palette[sign===1?0:1])
      lit.addColorStop(1,palette[sign===1?1:2])
      c.fillStyle=lit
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
    ['#a52f1d','#e55125','#f39541'],
    ['#bf3d21','#df642e','#ffc067'],
    ['#932326','#db3f24','#f97a36']
  ]
  const rose=[
    ['#94385b','#d06995','#f2afbf'],
    ['#bd5875','#dfa1a8','#f6eadc'],
    ['#bf6682','#edb4c3','#fbe9de']
  ]
  const golden=[
    ['#df8112','#ffc910','#fff3a4'],
    ['#eea31e','#ffe535','#fff9d0'],
    ['#dda41f','#ffce28','#fff399']
  ]
  function bloom(x,y,r,palette){
    const [dark,light,edge]=pick(palette)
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
    c.translate(15,106)
    c.scale(.94,.785)
    const tilt=(index-1.5)*.068
    c.transform(1,0,tilt,1,-tilt*496,0)
    stroke('#543720',7,256,502,241,370,264,222,250,90)
    for(let i=0;i<11;i++){
      const side=i%2?-1:1
      const a=(1-i/11)*1.18*side+rand()*.29-.16
      const x=250+(rand()-.5)*28, y=405-i*28+side*4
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
          const L=(orange?36:56)*(1+rand()*.54-t*.27)
          leaf(x+length*v*t,y+length*w*t,angle,L,L*(pink?.87:orange?.46:.58),leaves[shade],species)
        }
      }
      leaf(X-v*8,Y-w*8,a,orange?36:67,orange?19:40,leaves[2+Math.floor(rand()*3)],species)
      if(species && (i%3===0 || rand()<[.24,.47,.69,1][index])){
        flowers.push([X,Y,15+rand()*13])
      }
    }
    for(const [x,y,r] of flowers){
      const count=index>1?6:3
      for(let j=0;j<count;j++){
        const t=j*goldenAngle
        bloom(x+cos(t)*r,y+sin(t)*r,r*(rand()*.45+.81),pink?rose:flame)
      }
    }
  }

  // The hanging racemes of amaltas open from the stem down, with smaller
  // greenish buds remaining at the very tip of each pendant cluster.
  function amaltas(index){
    stroke('#76612c',6,256,500,247,422,203,351)
    for(let j=0;j<9;j++){
      const s=j%2?1:-1,angle=s*(.54+rand()*.95)
      for(let k=0;k<5;k++){
        const x=246+sin(angle)*k*33, y=438-cos(angle)*k*34
        stroke('#7c8826',4,x,y,x+sin(angle)*35,y-cos(angle)*36)
        for(const side of [-1,1])leaf(x,y,angle+side*1.16,70+rand()*25,47,pick(leaves),0)
      }
    }
    for(let k=0;k<5;k++){
      const x=93+k*80+rand()*17, y=336+61*rand()
      const bend=rand()*48-24, len=y-56-rand()*122-(index%2)*23
      stroke('#958d22',3,235,423,x,y,x+bend,y-len)
      for(let j=0;j<15;j++){
        const t=j/15, w=(1-t*.66)*(14+27*rand())
        const X=x+bend*t+w*(j%2?1:-1),Y=y-len*t
        stroke('#ddba2e',2,x+bend*t,Y+12,X,Y)
        if(t<.81)bloom(X,Y,(22+rand()*10)*(1-.49*t),golden)
        else leaf(X,Y+11,.24,16,12,leaves[4])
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
    c.fillStyle=palm?'#987a56':'#78604b'
    c.fillRect(0,0,512,512)
    c.lineCap='round'
    for(let i=0;i<660;i++){
      const x=rand()*512,y=rand()*560,w=rand()*21+2,h=rand()*48+5
      c.fillStyle=pick(['#381e1c46','#d6ac813e','#281e214e','#ffdb9636','#6b805947'])
      c.beginPath()
      c.moveTo(x,y)
      c.quadraticCurveTo(x+w*1.31,y-h*.13,x+w*.65,y-h)
      c.quadraticCurveTo(x-4,y-h*.77,x,y)
      c.fill()
    }
    // Raised strips of drying bark break into smaller, overlapping scales.
    if(!palm)for(let i=0;i<196;i++){
      let x=512*rand(),y=586*rand()
      const w=.66+rand()*4
      for(let j=0;j<7;j++){
        const X=x+rand()*7-3.5,Y=y-4-rand()*17
        stroke('#2d25245d',w,x,y,X,Y)
        stroke('#ffedc024',w*.85,x+w,y,X+w,Y)
        x=X;y=Y
      }
    }
    // Short forked fissures break the smooth silhouette in oblique light.
    for(let i=0;i<405;i++){
      const x=rand()*512,y=rand()*543,h=rand()*31+7,w=.84+2.8*rand()
      const a=x+rand()*10-5,b=x+rand()*13-6
      stroke('#3219178e',w,x,y,a,y-h*.32,b,y-h*.7,b-2,y-h)
      stroke('#ffdba962',w*.58,x+w,y-2,a+w,y-h*.32,b+w,y-h*.65)
      if(i%3===0)stroke('#35202283',1.2,b,y-h*.7,b+6,y-h*.85,b+8,y-h*1.28)
    }
    for(let i=0;i<54;i++){
      const x=rand()*512,y=rand()*525
      c.fillStyle=pick(['#cacc986e','#4c6d5245','#b8b28363'])
      for(let j=0;j<9;j++){
        c.beginPath()
        c.arc(x+rand()*14,y+rand()*14,rand()*4.5,0,tau)
        c.fill()
      }
    }
    if(palm)for(let i=0;i<25;i++){
      const h=i*21,dy=rand()*13
      stroke('#593530',4,0,h,210,h+dy,298,h+dy,512,h)
      stroke('#d3955b',2,0,h+4,215,h+dy+4,298,h+dy+4,512,h+4)
    }
  }
  for(let row=0;row<5;row++)for(let col=0;col<4;col++){
    c.save()
    c.translate(col*tile,row*tile)
    c.scale(tile/512,tile/512)
    c.beginPath()
    c.rect(0,0,512,512)
    c.clip()
    if(row<3)spray(row,col)
    else if(row===3)amaltas(col)
    else if(col<2)palm(col)
    else bark(col===3)
    c.restore()
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}

// A template spans eight local units. The same fork and tuft positions
// drive all levels, so a limb keeps its silhouette as detail drops away.
function treeShape(form,level){
  const far=level>0,distant=level===2
  const palm=form===3, rand=randomSeed(106937+form*4817)
  const pos=[], normals=[], color=[], uv=[], flex=[], indices=[]
  const signed=() => rand()*2-1
  function vertex(p,n,tint,cell,u,v,bend=0){
    pos.push(p.x,p.y,p.z)
    normals.push(n.x,n.y,n.z)
    color.push(...tint)
    const x=(cell%4+.034+u*.932)/4, y=(4-Math.floor(cell/4)+.034+v*.932)/5
    uv.push(x,y)
    flex.push(bend)
  }
  function join(i,stride){
    indices.push(i,i+1,i+stride,i+1,i+stride+1,i+stride)
  }

  // Carry a perpendicular frame along each limb to avoid twists in the bark.
  function limb(path,sides,depth=0){
    if(distant&&depth>1)return
    if(far)sides=max(3,Math.ceil(sides*.5))
    if(far&&depth>0)path=path.filter((_,j)=>j===0||j===path.length-1||(depth===1&&j===1))
    if(distant)path=path.filter((_,j)=>j===0||j===path.length-1||(!depth&&j===3))
    let right=new V(1,0,0)
    for(let j=0;j<path.length;j++){
      const [p,r]=path[j], t=j/(path.length-1)
      const axis=path[min(j+1,path.length-1)][0].clone()
        .sub(path[max(0,j-1)][0]).normalize()
      if(abs(axis.dot(right))>.98)right.set(0,0,1)
      right.addScaledVector(axis,-axis.dot(right)).normalize()
      const back=new V().crossVectors(axis,right)
      const light=(depth===0?.94:.86)+.2*sin(t*PI)-.22*clamp((p.y-3)/2)
      const height=!palm&&depth===0?1-(1-t)**2:t
      for(let i=0;i<=sides;i++){
        const a=i*tau/sides
        const n=right.clone().multiplyScalar(cos(a)).addScaledVector(back,sin(a))
        const scale=1+.083*sin(a*3+t*1.6)+.038*cos(a*5-t)
        const point=p.clone().addScaledVector(n,r*scale)
        const value=light+.085*cos(a*4.0)
        vertex(point,n,[value,value,value+.06],palm?19:18,i/sides,height)
        if(i>0&&j>0)join(flex.length-sides-3,sides+1)
      }
    }
  }

  function leaves(base,a,pitch,length,width,tile,under=false,thin=false){
    const roll=(.3+.94*rand())*(signed()<0?-1:1)
    const forward=polar(a,cos(pitch),sin(pitch))
    const across=polar(a+PI/2,1,0).applyAxisAngle(forward,roll)
    const bend=new V().crossVectors(across,forward)
    const shade=.86+rand()*.25, bow=length*(.077+rand()*.095), seg=far?1:2
    if(distant&&thin)return
    if(distant){length*=1.12;width*=1.26}
    const ribs=under?1:seg
    for(let j=0;j<=seg;j++)for(let i=0;i<=ribs;i++){
      const t=j/seg,u=i/ribs
      const spread=far||under?1:.78+.22*sin(PI*t)
      const p=base.clone().addScaledVector(forward,length*t).addScaledVector(across,width*(u-.5)*spread)
      p.addScaledVector(bend,bow*(sin(PI*t)-1.42*(u-.5)**2*(1+.65*t)))
      p.y-=length*(.103*t*t+.27*(u-.5)**2)
      if(p.y<4.29)p.y=4.29-(4.29-p.y)*(under?.69:.31)
      if(p.y>7.72)p.y=7.72+(p.y-7.72)*.47
      // Round the lighting across each bough, independent of the angle of
      // the individual sprays. Light filters down in softer, cooler layers.
      const n=new V(p.x*.24,p.y*.53-2.75,p.z*.24)
        .addScaledVector(forward,t*.67).addScaledVector(across,(u-.5)*1.42).normalize()
      const light=clamp((p.y-4.8)*.29+.19*t-(under?.19:0))
      const tint=[shade*(.43+.82*light),shade*(.54+.64*light),shade*(.76+.21*light)]
      vertex(p,n,tint,tile,u,t,(.03+.97*t)*(under?-1:1))
      if(i&&j)join(flex.length-ribs-3,ribs+1)
    }
  }

  function broadleaf(){
    const yaw=rand()*tau, width=[1.03,.89,1.1][form],twigs=[]
    const trunk=[
      [new V(0,-.095,0),.515],[polar(yaw,.023,.27),.358],
      [polar(yaw,.104,1.23),.279],[polar(yaw+.37,.157,2.16),.245],
      [polar(yaw+.86,.203,3.15),.195],[polar(yaw+1.67,.158,4.18),.14],
      [polar(yaw+2.3,.229,5.08),.089],[polar(yaw+2.8,.286,6.47),.025]
    ]
    limb(trunk,far?10:14)
    for(let i=0;i<7;i++){
      const a=i*tau/7+signed()*.27, r=.65+.32*rand()
      if(!far)limb([[polar(a,.09,.65),.13],[polar(a,.29,.2),.173],
        [polar(a+.12,r*.69,.056),.102],[polar(a+.21,r,-.08),.037]],7,1)
    }
    // The first scaffold branches fork at different heights. Each fork
    // supports its own tuft of outer, hanging, and inward-facing leaves.
    for(let i=0;i<8;i++){
      const t=i/7
      const a=yaw+i*goldenAngle+signed()*.17
      const r=(2.44+.39*signed()-.79*t*t)*width
      const y=4.83+t*1.53+signed()*.32
      const j=3+Math.floor(i/3)
      const start=trunk[j][0].clone().lerp(trunk[j+1][0],(i%3)/3)
      const elbow=polar(a+.24*signed(),r*.27,start.y+.68+.3*rand())
      const middle=polar(a+.12*signed(),r*.58,y-.94)
      const joint=polar(a,r*.74,y-.47)
      limb([[start,.16-.05*t],[elbow,.132-.04*t],[middle,.094-.02*t],[joint,.061]],6,1)
      for(const side of [-1,1]){
        leaves(joint,a+side*1.15,.18+.48*rand(),1.26,1.63,i%4,true,side===1)
      }
      for(let fork=-1;fork<=1;fork++){
        const theta=a+fork*(.41+.12*rand())
        const step=fork===0?joint:middle
        const tip=polar(theta,r+signed()*.19,y+signed()*.21+(fork?0:.28))
        const knuckle=step.clone().lerp(tip,.56).add(polar(theta+.86,.11,-.09))
        limb([[step,.064],[knuckle,.044],[tip,.012]],4,2)
        const fan=rand()*.31, size=1.32+rand()*.38
        for(let k=0;k<4;k++){
          const bearing=theta+[0,1.12,-1.07,PI][k]+signed()*.25
          const slope=[-.29,.44,.97,.31][k]+fan+.24*signed()
          const cell=Math.floor(rand()*4)
          leaves(tip,bearing,slope,size,size*(1.09+rand()*.24),cell,false,k===3||k===1)
        }
        leaves(tip,theta+signed()*.68,-.68-.5*rand(),1.21,1.24,i%4,true,fork!==0)
        if(!far)twigs.push([knuckle,theta,fork,tip])
      }
    }
    for(let i=0;i<10;i++){
      const a=i*goldenAngle+yaw
      leaves(trunk[7][0],a,.42+rand()*1.04,1.42+rand()*.31,1.58,i%4,false,i%2)
    }
    // Fine arching shoots reach beyond the edge of each main leaf mass.
    // Their smaller cards also break up the silhouette when seen from below.
    for(const [joint,a,fork,tip] of twigs){
      const b=a+(fork||signed())*(.7+rand()*.5)
      const knee=joint.clone().add(polar(b,.46,.13+rand()*.28))
      const twig=knee.clone().add(polar(b+signed()*.32,.32+rand()*.35,-.26+rand()*.38))
      limb([[joint,.032],[knee,.018],[twig,.008]],3,3)
      for(const s of [-1,1]){
        leaves(twig,b+s*(.49+rand()*.41),signed()*.84,.75+.42*rand(),.83+rand()*.34,
          Math.floor(rand()*4),s===1)
      }
      // A few younger shoots break through the larger sprays. The paired
      // sides meet at the branch, keeping fine gaps through the crown.
      const bearing=a+signed()*.63
      const young=tip.clone().add(polar(bearing,.48,.26+.37*rand()))
      limb([[tip,.017],[young,.009]],3,3)
      for(const s of [-1,1])leaves(young,bearing+s*.78,.23+signed()*.86,
        .84+rand()*.35,.76+.39*rand(),Math.floor(rand()*4),s<0)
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
      const long=distant?2:far?3:7,wide=far?1:2
      const width=.65+rand()*.21
      if(distant&&k%3===2)continue
      for(let j=0;j<=long;j++)for(let i=0;i<=wide;i++){
        const v=j/long, u=i/wide
        const h=(1.18+.6*t)*sin(PI*v*.79)-(2.44-2.58*t)*v*v
        const p=hub.clone().add(polar(a,span*v,h))
          .add(polar(a+PI/2,(2*u-1)*width,-abs(u-.5)*.48))
        const n=polar(a+u-.5,v,.68+(t-v)*.45).normalize()
        const shade=.57+.37*t+.18*v
        vertex(p,n,[shade*.88,shade,shade+.1],16+k%2,u,v,.05+.95*v)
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
      varying float vWash;
      varying vec3 vBark;
    `+shader.vertexShader
      .replace('#include <uv_vertex>',`
        #include <uv_vertex>
        #ifdef USE_MAP
          if(uv.y>.8){
            float row=flex>0.?species:0.;
            if(species==3.)row=flex<0.||uv.x<.25?3.:0.;
            if(species==4.)row=flex>0.&&uv.x<.5?2.:0.;
            vMapUv.y-=.2*row;
          }
        #endif
        vFoliage=step(.01,abs(flex));
        vBark=vec3(uv.x*12.,position.y*1.36,floor(uv.x*4.));
        // A weathered limewash stops just below the first fork.
        bool kachnar=species==2.||species==4.;
        vWash=kachnar?1.01-position.y*instanceMatrix[1].y:-1.;
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        // Gulmohar branches spread out in an umbrella above an open trunk.
        float crown=smoothstep(1.9,6.2,position.y);
        float habit=dot(instanceMatrix[3].xz,vec2(.0539,.0785));
        transformed.xz+=vec2(sin(habit),cos(habit*3.))*crown*.31;
        transformed.y+=dot(position.xz,vec2(cos(habit),sin(habit)))*crown*.17;
        if(species==1.){
          transformed.xz*=1.+.15*crown;
          transformed.y-=.14*max(0.,position.y-3.8);
        }
        if(species==2.||species==4.)transformed.xz*=1.-.084*crown;
        vec3 site=(instanceMatrix*vec4(position,1.)).xyz;
        float phase=dot(site,vec3(.25,.11,.14));
        float gust=sin(1.12*treeTime+phase)+.47*sin(2.18*treeTime+1.35*phase);
        float flutter=sin(3.13*treeTime+phase*7.0+2.1*position.y)
                     +.39*sin(6.05*treeTime-14.1*phase+uv.x*39.);
        vec2 windDir=normalize(vec2(instanceMatrix[0].x,instanceMatrix[2].x));
        transformed.xz+=windDir*(.058*gust*smoothstep(1.9,7.4,position.y)+.051*abs(flex)*flutter);
        transformed.y+=abs(flex)*(.025*gust+.038*flutter);
      `)
  }
  depth.onBeforeCompile=wind
  paint.onBeforeCompile=shader=>{
    wind(shader)
    shader.uniforms.treeFocus=focus
    shader.fragmentShader=`
      varying float vFoliage;
      varying float vWash;
      varying vec3 vBark;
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
            float coverage=smoothstep(.26+.27*f,.58+.58*f,d/${CAT_SCALE});
            if(vFoliage>.5)coverage*=smoothstep(.62,1.65,vViewPosition.z);
            float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
            if(coverage<noise) discard;
          }
        }
        diffuseColor.rgb/=max(.59,diffuseColor.a);
        // A second, denser layer of fissures preserves bark relief near the
        // roots. Explicit gradients avoid seams where a tile repeats.
        float ridge=0.;
        if(vFoliage<.5&&vViewPosition.z<16.){
          vec2 grain=vBark.xy;
          grain.x+=.029*sin(grain.y*5.3)+.012*sin(grain.y*12.);
          vec2 cell=vec2(.25,.2);
          vec2 sampleUv=(vec2(vBark.z,0.)+.034+.932*fract(grain))*cell;
          vec3 fibre=textureGrad(map,sampleUv,dFdx(grain)*cell,dFdy(grain)*cell).rgb;
          float detail=1.-smoothstep(6.,16.,vViewPosition.z);
          ridge=detail*(dot(fibre,vec3(.5,.35,.15))-.14);
          diffuseColor.rgb*=clamp(1.+2.59*ridge,.48,1.77);
        }
        if(vWash>-.088){
          float fibre=diffuseColor.r;
          float coverage=smoothstep(.012,.088,vWash+.33*fibre);
          float soil=smoothstep(.58,1.04,vWash);
          vec3 lime=vec3(.73,.66,.53)*(.58+1.33*fibre)*(1.-.56*soil);
          diffuseColor.rgb=mix(diffuseColor.rgb,lime,coverage*smoothstep(.02,.113,fibre));
        }
      `)
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        if(vFoliage>.5)normal=normalize(vNormal);
        else if(vViewPosition.z<16.){
          vec3 u=dFdx(-vViewPosition),v=dFdy(-vViewPosition);
          vec3 tangent=cross(v,normal),bitangent=cross(normal,u);
          float det=dot(u,tangent);
          vec3 bump=tangent*dFdx(ridge)+bitangent*dFdy(ridge);
          normal=normalize(normal-.0095*bump*sign(det)/max(.0000001,abs(det)));
        }
      `)
      .replace('#include <opaque_fragment>',`
        vec3 transmit=vec3(.17,.195,.215);
        #if NUM_DIR_LIGHTS > 0
          float through=dot(normalize(-vViewPosition),directionalLights[0].direction);
          transmit+=vec3(.139,.103,.038)*directionalLights[0].color*smoothstep(.61,.99,through);
        #endif
        outgoingLight+=diffuseColor.rgb*transmit*vFoliage;
        #include <opaque_fragment>
      `)
  }
  return {paint,depth}
}

// A curled lamina with a raised midrib and a short petiole. Narrow scales
// turn it into a fallen pinna, wider ones into the petals under the kachnar.
function fallenLeaf(){
  const p=[],uv=[],color=[],index=[]
  for(const [z,w,y,bend] of [
    [-.59,.012,.029,-.031],[-.39,.025,.049,0],[-.17,.41,.064,.06],
    [.11,.5,.025,.072],[.31,.31,.051,.046],[.5,.009,.145,-.036]
  ]){
    const i=p.length/3
    for(const side of [-1,0,1]){
      p.push(side*w+bend,side===0?y+.014:y+w*(side<0?-.05:.071),z)
      uv.push(.5+side*w,.59+z*.91)
      const light=side===0?1.23:side===1?.73:.92
      color.push(light,light*.94,light*.81)
    }
    if(i)for(const j of [i,i+1])index.push(j-3,j,j+1,j-3,j+1,j-2)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

function litterMap(shadow){
  if(typeof document==='undefined')return null
  const el=document.createElement('canvas')
  el.width=el.height=128
  const ctx=el.getContext('2d'),rng=randomSeed(13941)
  if(shadow){
    const shade=ctx.createRadialGradient(64,64,2,64,64,63)
    shade.addColorStop(0,'#181014a8')
    shade.addColorStop(.51,'#291c1952')
    shade.addColorStop(1,'#2f241d00')
    ctx.fillStyle=shade
    ctx.fillRect(0,0,128,128)
  }else{
    ctx.fillStyle='#f8f3ef'
    ctx.fillRect(0,0,128,128)
    for(let i=0;i<430;i++){
      ctx.fillStyle=i%3?'#83522f32':'#67503748'
      ctx.fillRect(128*rng(),128*rng(),.63+rng()*5,.7+rng()*2)
    }
    for(let y=112;y>13;y-=12)for(const s of [-1,1]){
      ctx.beginPath();ctx.moveTo(64,y)
      ctx.quadraticCurveTo(64+29*s,y-8,64+71*s,y-33)
      ctx.lineWidth=2;ctx.strokeStyle='#98664287';ctx.stroke()
    }
    ctx.fillStyle='#fffbda';ctx.fillRect(62,0,4,128)
  }
  const map=new T.CanvasTexture(el)
  map.colorSpace=T.SRGBColorSpace
  return map
}

function leafLitter(grove,trees,low,terrain,time,focus){
  const rng=randomSeed(84732),patches=new Map(),size=8,range=low?9.8:15
  const key=(x,z)=>Math.floor(x/size)+128*Math.floor(z/size)
  const dry=[0x97803f,0xb09442,0xa97138,0x7b743c,0x825536,0xc49855,0xd4b565]
  const petals={pink:0xd98892,kachnar:0xeda8ba,gold:0xf7c14d,orange:0xe46d31}
  const tint=new T.Color()
  function drop(x,z,kind){
    if(terrain&&abs(terrain.floor(x,z,Infinity,.015))>.008)return
    const petal=petals[kind]&&rng()<.44?petals[kind]:null
    const a=tau*rng(),r=petal?.066+rng()*.075:.112+rng()*.118
    const aspect=petal?.67+rng()*.28:kind==='palm'?.11:.29+.33*rng()
    const cell=key(x,z)
    if(!patches.has(cell))patches.set(cell,[])
    tint.setHex(petal||dry[Math.floor(rng()*dry.length)]).multiplyScalar(.77+rng()*.46)
    patches.get(cell).push(x,z,cos(a)*r,sin(a)*r,aspect,r*(.53+rng()*.72),tint.r,tint.g,tint.b)
  }
  for(const [x,z,height,kind,backdrop] of trees){
    if(backdrop)continue
    for(let i=0;i<(low?34:57);i++){
      const a=tau*rng(),r=1.04+height*.39*rng()**1.22
      const X=x+cos(a)*r,Z=z+sin(a)*r
      drop(X,Z,kind)
      if(rng()<.24)drop(X+rng()*.24,Z-rng()*.25,kind)
    }
  }
  // Short drifts collect against the clay coping. Sweeping leaves most
  // of the central strip clear, with an occasional leaf blown across it.
  for(const [x,z,X,Z,w] of streets){
    const length=Math.hypot(X-x,Z-z),c=(X-x)/length,s=(Z-z)/length
    for(let t=rng()*3;t<length;t+=2.5+rng()*4.7){
      const offset=(w*.5+.16-rng()**3*w*.51)*(rng()<.5?-1:1)
      const n=low?1:1+Math.floor(rng()*3)
      for(let j=0;j<n;j++)drop(x+c*t-s*offset+rng()*.45,z+s*t+c*offset+rng()*.45)
    }
  }

  const mat=new T.MeshLambertMaterial({map:litterMap(false),vertexColors:true,side:T.DoubleSide})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.leafTime=time
    shader.uniforms.leafCat=focus
    shader.vertexShader='uniform float leafTime; uniform vec3 leafCat;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 origin=instanceMatrix[3].xyz;
        float gust=sin(dot(origin.xz,vec2(.93,.51))+leafTime*2.2);
        float brush=1.-smoothstep(.16,.52,distance(leafCat,origin));
        transformed.y+=(.009*(1.+gust)+brush*.29)*(position.z+.59);
      `)
  }
  const litter=new T.InstancedMesh(fallenLeaf(),mat,low?176:474)
  litter.instanceMatrix.setUsage(T.DynamicDrawUsage)
  litter.name='Fallen leaves'
  litter.frustumCulled=false
  litter.receiveShadow=true
  const plane=new T.PlaneGeometry(1.58,1.36).rotateX(-PI/2)
  const shade=new T.InstancedMesh(plane,new T.MeshBasicMaterial({
    map:litterMap(true),transparent:true,depthWrite:false
  }),1)
  shade.name='Leaf shadows'
  shade.instanceMatrix=litter.instanceMatrix
  shade.frustumCulled=false
  shade.count=litter.count=0
  grove.add(litter,shade)
  const matrix=new T.Matrix4()
  const test=new T.Vector3(),previous=new V(Infinity,0,0),direction=new V()
  return (eye,view,frustum)=>{
    if(!eye||previous.distanceToSquared(eye)<.004&&direction.dot(view)>.99995)return
    previous.copy(eye)
    direction.copy(view)
    litter.count=0
    for(let x=eye.x-range;x<eye.x+range+size;x+=size)for(let z=eye.z-range;z<eye.z+range+size;z+=size){
      const data=patches.get(key(x,z))
      if(!data)continue
      for(let i=0;i<data.length&&litter.count<litter.instanceMatrix.count;i+=9){
        test.set(data[i],.002,data[i+1])
        const d=test.distanceToSquared(eye)
        if(d>=range*range||frustum&&!frustum.containsPoint(test))continue
        const f=min(1,(1-d/(range*range))*2.5),a=data[i+2]*f,b=data[i+3]*f,w=data[i+4]
        matrix.set(a*w,0,b,test.x,0,data[i+5]*f,0,test.y,-b*w,0,a,test.z,0,0,0,1)
        litter.setMatrixAt(litter.count,matrix)
        litter.setColorAt(litter.count++,tint.fromArray(data,i+6))
      }
    }
    shade.count=litter.count
    shade.visible=litter.visible=litter.count>0
    if(litter.count){
      for(const attr of [litter.instanceMatrix,litter.instanceColor]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,litter.count*attr.itemSize)
        attr.needsUpdate=true
      }
    }
  }
}

export function createTrees(scene,trees,low=false,terrain){
  const time={value:0},focus={value:new V()}
  const {paint,depth}=treeMaterials(foliageMap(),time,focus)
  const batches=new Map(),rand=randomSeed(921047)
  const grove=new T.Group()
  const view=new V(),frustum=new T.Frustum(),sphere=new T.Sphere(),proj=new T.Matrix4()
  const sun=scene.children.find(o=>o.isDirectionalLight&&o.castShadow)
  const shadowVolume=new T.Frustum()
  grove.name='Campus trees'
  scene.add(grove)
  const litter=leafLitter(grove,trees,low,terrain,time,focus)

  function batch(form,level){
    const id=form+4*level
    if(!batches.has(id)){
      const geo=treeShape(form,level)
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
    const y=backdrop?0:min(0,terrain?.base(x,z)||0)
    matrix.scale(new V(breadth,s,breadth)).setPosition(x,y,z)
    const tint=new T.Color().setRGB(.79+.29*rand(),.87+.19*rand(),.8+.32*rand())
    const species=kind==='orange'?1:kind==='pink'?2:kind==='gold'?3:kind==='kachnar'?4:0
    const close=backdrop?null:batch(form,0)
    const middle=backdrop?null:batch(form,1)
    const span=breadth*(form===3?5.75:species===1?9.6:8.3)
    const trunk=breadth*(form===3?.41:.57)
    return {x,y,z,size,span,trunk,matrix,tint,species,close,middle,distant:batch(form,2),level:2}
  })

  function update(t,dt,playerPos,cameraPos,camera){
    time.value=t
    const target=focus.value
    target.set(playerPos?.x||0,(playerPos?.y||0)+.68*CAT_SCALE,playerPos?.z||0)
    const focal=camera?.isCamera?camera.projectionMatrix.elements[5]*.5:1.12
    if(camera?.isCamera){
      camera.getWorldDirection(view)
      proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(proj)
    }else if(cameraPos)view.copy(target).sub(cameraPos).normalize()
    litter(cameraPos,view,camera?.isCamera?frustum:null)
    // The caster region follows the moving sun. Construct it from this
    // frame's light pose before Three updates the shadow camera at render.
    if(sun){
      proj.identity().lookAt(sun.position,sun.target.position,sun.up)
        .setPosition(sun.position).invert().premultiply(sun.shadow.camera.projectionMatrix)
      shadowVolume.setFromProjectionMatrix(proj)
    }
    for(const b of batches.values()){
      b.mesh.count=0
      b.mesh.castShadow=false
    }
    for(const tree of instances){
      const x=tree.x-(cameraPos?.x||0),z=tree.z-(cameraPos?.z||0)
      const centre=tree.y+tree.size*.55,y=centre-(cameraPos?.y||0),d2=x*x+y*y+z*z
      const depth=x*view.x+y*view.y+z*view.z
      if(cameraPos&&d2>(low?380*380:445*445))continue
      sphere.center.set(tree.x,centre,tree.z)
      sphere.radius=tree.size*.84
      const visible=camera?.isCamera?frustum.intersectsSphere(sphere):depth>.22*Math.sqrt(d2)-tree.size
      // Distant objects behind the camera cannot cast into the local shadow
      // map. Keep the potential casters at medium detail in the near field.
      const caster=tree.middle&&(sun?shadowVolume.intersectsSphere(sphere):d2<((low?26:36)+tree.size*2.34)**2)
      if(!visible&&!caster&&cameraPos)continue
      // The trunk and crown subtend different angles on a palm and a
      // gulmohar. Measure both as fractions of the viewport height.
      const projected=focal/max(1,depth)
      const crown=tree.span*projected,trunk=tree.trunk*projected
      const near=(low?.38:.29)*(tree.level===0?.83:1)
      const medium=(low?.126:.102)*(tree.level===1?.83:1)
      tree.level=visible&&tree.close&&(crown>near||trunk>near*.071)?0:
        tree.middle&&(!visible||crown>medium||trunk>medium*.071)?1:2
      const b=tree.level===0?tree.close:tree.level===1?tree.middle:tree.distant
      if(caster&&tree.level<2)b.mesh.castShadow=true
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
      for(const attr of [b.mesh.instanceMatrix,b.mesh.instanceColor,b.species]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,b.mesh.count*attr.itemSize)
        attr.needsUpdate=true
      }
      b.dirty=false
    }
  }
  update(0,0)
  return {update}
}
