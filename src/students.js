import * as T from 'three'
import {CAT_SCALE} from './scale.js'

const {PI,cos,sin,exp,atan2,hypot,abs,min,max}=Math
const tau=PI*2
const sides=[-1,1]
const V=T.Vector3
const clamp=(a,l=0,h=1)=>max(l,min(h,a))
const ease=x=>(x=clamp(x),x*x*(3-2*x))
const mix=(a,b,t)=>a+(b-a)*t
const turn=(a,b,t)=>a+t*atan2(sin(b-a),cos(b-a))
function curved(path){
  const result=[]
  for(let i=0;i<path.length-1;i++){
    const a=path[max(0,i-1)],b=path[i],c=path[i+1],d=path[min(path.length-1,i+2)]
    result.push(b,b.map((v,j)=>(9*(v+c[j])-a[j]-d[j])/16))
  }
  return [...result,path[path.length-1]]
}
const ring=(n,f)=>Array.from({length:n},(_,i)=>f(i*tau/n,i))
const ink=0x241d28,paper=0xfff3d7,gold=0xf5b852
const fabric=new T.MeshStandardMaterial({vertexColors:true,roughness:.89,side:T.DoubleSide})
const shade=(c,f)=>((c>>16)*f<<16)|(((c>>8)&255)*f<<8)|((c&255)*f|0)

// Height, gait length and palette belong to the walker, not the route.
const cast=[
  // Skin, outer layer, lining, trousers, bag, shoes, hair, cut, scale, stride
  [0xc37b52,0xdf9e51,0xf4d5a2,0x415e79,0x624033,0xe4dfd3,'braid','tunic',.966,1.94],
  [0x9c5b40,0x384d61,0xf4f0e7,0xb4a389,0x373f42,0x374249,'waves','shirt',1.054,2.07],
  [0xd38a60,0x393d50,0xede8df,0x829eb5,0,0xe8e1ce,'curls','books',1.006,1.96],
  [0xb06b4c,0x659387,0x264c49,0x393e47,0x323b40,0xbbbeb6,'crop','cycle',1.03,2],
  [0x995739,0xd9989f,0x383440,0x58748f,0,0x3e393f,'bun','hoodie',.944,1.89],
  [0xe3a578,0x954348,0xa95354,0x333c49,0xd5ccae,0xd7d6cf,'part','tee',1.016,2.13],
  [0x9f6343,0x9ebbc7,0xdce4df,0x514e4d,0,0x6d4f3f,'wrap','books',1.057,1.99],
  [0xd9906a,0x486c90,0xf4ead8,0x90937d,0,0xeee7dd,'pony','denim',.95,1.985]
]
export const studentCount=cast.length

// Both levels of detail use one bind pose. The geometry is authored relative
// to the joints, then brought into this pose before computing smooth normals.
function skeleton(shoulder,hip){
  const joints=[],part={}
  function bone(name,parent,x=0,y=0,z=0) {
    const b=new T.Bone()
    b.name=name
    b.position.set(x,y,z)
    parent?.add(b)
    b.index=joints.push(b)-1
    b.bindPos=b.position.clone()
    if(parent)b.bindPos.add(parent.bindPos)
    part[name]=b
    return b
  }
  const body=bone('body',null,0,1.414)
  bone('hem',body)
  const head=bone('head',body,0,1.163,.021)
  bone('eyes',head)
  bone('plait',head,0,-.103,-.165)
  for(const s of sides){
    const arm=bone('arm'+s,body,s*shoulder,.774)
    const lower=bone('elbow'+s,arm,0,-.447)
    bone('hand'+s,lower,0,-.385)
    bone('thigh'+s,null,s*hip,1.414)
    bone('calf'+s,null,s*hip,.75)
    bone('shoe'+s,null,s*hip,.086)
  }
  return {joints,part,bone}
}

// A small lofting tool for the clothes and the figure. A row can change
// joints part way through a surface so the knee and cuffs stay continuous.
function pattern(near){
  const xyz=[],rgb=[],index=[],joint=[],weight=[]
  const tint=new T.Color()
  function point(b,c,[x,y,z]){
    xyz.push(x+b.bindPos.x,y+b.bindPos.y,z+b.bindPos.z)
    tint.setHex(c)
    rgb.push(tint.r,tint.g,tint.b)
    joint.push(b.index,0,0,0)
    weight.push(255,0,0,0)
  }
  function loft(){
    let prev
    return function row(b,c,line,closed=true){
      const start=xyz.length/3
      for(const p of line)point(b,p[3]??c,p)
      if(prev!==undefined){
        const n=line.length
        for(let i=0;i<(closed?n:n-1);i++){
          const j=(i+1)%n
          index.push(prev+i,prev+j,start+i,prev+j,start+j,start+i)
        }
      }
      prev=start
    }
  }
  // A section specifies y, half width / depth, forward offset, dye,
  // lateral offset and joint. A low exponent gives a boxier sewed edge.
  function shape(b,c,rows,n=12,power=1){
    const curve=x=>power===1?x:Math.sign(x)*abs(x)**power
    const row=loft()
    for(const [y,w,d=w,z=0,col=c,x=0,bone=b] of rows){
      row(bone,col,ring(near?n:min(n,7),a=>[x+w*curve(sin(a)),y,z+d*curve(cos(a))]))
    }
  }
  function oval(b,c,x,y,z,w,h,d,n=9,count=5) {
    const rows=[]
    if(!near)count=3
    for(let i=0;i<=count;i++){
      const a=PI*(i/count-.5)
      rows.push([y+h*sin(a),w*cos(a),d*cos(a),z,c,x])
    }
    shape(b,c,rows,n)
  }
  function tube(b,c,path,r,n=6){
    const row=loft(),axis=new V(),u=new V(),v=new V(),from=new V()
    if(!near)n=min(4,n)
    for(let i=0;i<path.length;i++){
      const [x,y,z,radius=r]=path[i]
      axis.fromArray(path[min(path.length-1,i+1)]).sub(from.fromArray(path[max(0,i-1)])).normalize()
      if(!i||abs(v.dot(axis))>.99)v.set(0,abs(axis.y)>.92?0:1,abs(axis.y)>.92?1:0)
      u.crossVectors(v,axis).normalize()
      v.crossVectors(axis,u)
      row(b,c,ring(n,a=>{
        const h=radius*cos(a),k=radius*sin(a)
        return [x+u.x*h+v.x*k,y+u.y*h+v.y*k,z+u.z*h+v.z*k]
      }))
    }
  }
  function panel(b,c,path) {
    const row=loft()
    for(const pair of path)row(b,c,pair,false)
  }
  function block(b,c,x,y,z,w,h,d){
    const cap=Y=>[[x-w/2,Y,z-d/2],[x-w/2,Y,z+d/2],[x+w/2,Y,z+d/2],[x+w/2,Y,z-d/2]]
    const a=cap(y-h/2),f=cap(y+h/2),row=loft()
    row(b,c,a);row(b,c,f)
    panel(b,c,[[a[3],a[2]],[a[0],a[1]]])
    panel(b,c,[[f[0],f[1]],[f[3],f[2]]])
  }
  function finish(){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    geo.setAttribute('skinWeight',new T.Uint8BufferAttribute(weight,4,true))
    geo.setAttribute('skinIndex',new T.Uint8BufferAttribute(joint,4))
    geo.setIndex(index)
    geo.computeVertexNormals()
    return geo
  }
  return {near,loft,shape,oval,tube,panel,block,finish}
}

// Head measurements are in thousandths of a simulation unit, with the eyes
// at the blink pivot. Keep each feature on the cheek surface as it changes.
const faces=[
  // Width, length, jaw, chin, cheek, nostril, bridge,
  // eye spacing, lid, brow, brow slope, lip height, mouth width, smile.
  [ .98,1.01,-1, 4, 2,21, .96,54, 9, 7, -.04,-116,41,10],
  [1.03,   1, 6, 9,-1,22,1.11,52, 8, 9, -.02,-123,43, 9],
  [1.02, .94, 4, 5, 5,23, .86,55, 9, 6, .024,-112,45,10],
  [1.01, .99, 8, 8, 1,24, .98,52, 8, 9, -.04,-115,43, 5],
  [   1,.955,-3, 6, 2,21, .93,51,10, 8,-.044,-113,40, 7],
  [   1,1.04, 5, 5,-2,20,1.08,54, 8,10,-.045,-119,46, 9],
  [1.045,  1, 5,17, 1,23,1.04,52, 9, 9, -.01,-117,43,10],
  [ .95,   1,-2, 5, 1,22,1.04,51, 8, 7, .016,-115,44,12]
]
const haircuts=[
  // Colour, part offset, height, half width, hairline.
  [0x291f20,-.11,216,142,104],[0x211e20, .38,225,143,94],
  [0x412b28, .17,232,153,111],[0x272324,   0,206,136,86],
  [0x211d21,-.06,219,141,110],[0x342521,-.56,213,141,78],
  [0x211e21,   0,195,137, 90],[0x302221, .47,211,142,91]
]
function pigment(a,b,t){
  const channel=k=>Math.round(mix((a>>k)&255,(b>>k)&255,t))<<k
  return channel(16)|channel(8)|channel(0)
}

// Joint 4 drives long hair for the braid and ponytail. The other cuts
// leave it free to lift the brow and mouth corners, even mid-blink.
const hasHairMotion=id=>id===0||id===7
export function studentExpression(p,id,blink,joy){
  p.eyes.scale.y=blink*(1-.235*joy)
  if(hasHairMotion(id))return
  p.plait.position.y=-.103+(id===1||id===6?.004:.008)*joy
  p.plait.scale.set(1+.026*joy,1-.024*joy,1)
}

function portrait(g,p,id){
  const {near,shape,loft,oval,tube,panel}=g
  const [skin]=cast[id],[hair]=haircuts[id]
  const {body,head,eyes,plait}=p
  const lift=hasHairMotion(id)?head:plait
  const local=([x,y,z,c])=>lift===head?[x,y,z,c]:[x,y-plait.position.y,z-plait.position.z,c]
  const [sx,sy,jaw,chin,cheek,nostril,bridge,spacing,lid,brow,slope,mouthY,mouth,smile]=faces[id]
  const beard=id===6?.99:id===1?.74:id===5?.21:0
  const neck=id===6||id===1||id===3||id===5?.09:.078
  // The throat recedes under a nod. The collar remains on the torso, but
  // the upper ring tucks inside the jaw and rotates with it.
  shape(body,skin,[[.783,.119,.103,-.005,shade(skin,.83)],[.852,neck+.012,neck,-.022,shade(skin,.95)],
    [-.118,neck-.005,.056,-.022,shade(skin,.79),0,head]])
  const point=(x,y,z,c)=>[x*sx*.001,(y-chin*ease((-y-133)/60))*sy*.001,z*.001,c]
  const bell=x=>exp(-x*x)
  // The jaw narrows in front of the neck. Denser horizontal sections
  // through the nose and orbits leave only a handful around the occiput.
  // Height, half width, profile, temple depth, back, bridge, spread, wing.
  const sections=[
    [-193,  1,128,127,126],[-188,31,149,113, 76],[-178,48,157, 93, 25],
    [-161,67,159, 74,-25],[-144,84,155, 54,-60],[-131,94,158, 39,-77],
    [-115,103,160,27,-91],[-100,110,161,20,-106],[-88,115,161,14,-118],
    [-78,118,160, 9,-123, 5,11],[-72,120,158, 8,-127,18,12, 7],
    [-66,122,157, 6,-131,33,16,14],[-58,123,156, 4,-135,39,17,15],
    [-49,124,155, 3,-139,34,16, 6],[-36,126,154, 2,-145,26,15],
    [-22,128,153, 1,-151,18,14],[-11,127,152, 0,-153,13,14],
    [  0,126,152, 0,-155,10,15],[ 13,125,154, 0,-155, 8,18],
    [ 25,125,159, 0,-155, 6,20],[ 39,126,164, 0,-154, 2,23],
    [ 60,127,165,-1,-152],[ 89,125,158,-2,-146],[117,105,132,-2,-124],
    [151,0,4,4,4]
  ]
  const row=loft()
  const half=near?[0,.062,.12,.174,.222,.318,.419,.546,.687,.798,.897,.968,1]:[0,.25,.54,.84,1]
  const n=near?6:4
  const distant=[-193,-161,-115,-78,-58,-22,0,39,89,151]
  const surface=[]
  for(const [y,w,front,temple,back,ridge=0,span=1,wing=0] of sections){
    if(!near&&!distant.includes(y))continue
    const lower=ease((-y-78)/65),width=w+jaw*lower*min(1,w/56)
    const line=half.map(u=>{
      const x=u*width,edge=Math.sqrt(1-u*u)
      const socket=bell((x-spacing)/34)*bell(y/19)
      const flush=bell((x-72)/33)*bell((y+55)/32)
      const nose=ridge*bell(x/(span*nostril/22))+wing*bell((x-nostril)/8)
      const z=temple+(front-temple)*edge*(1+(.21-.2*lower)*u*u)
        +nose*bridge+flush*(5+cheek)-socket*8+6*bell((x-54)/39)*bell((y-26)/14)
        +2.2*bell((x-39)/16)*bell((y+107)/15)-2*bell((x-48)/22)*bell((y+137)/25)
      const warmth=pigment(skin,0xb9534b,flush*.265)
      const under=bell((y+73)/6)*bell((x-14)/17)
      let c=shade(warmth,1-.125*socket-.17*under-.12*ease((-y-171)/22)-.08*bell((x-87)/24)*bell((y+98)/24))
      if(beard){
        const boundary=(id===6?-133:-147)+98*ease((x-20)/111)
        const upperLip=bell((y+101+.004*x*x)/11)*bell((x-18)/28)
        const stubble=max(ease((boundary-y+23)/41),upperLip*.43)
        c=pigment(c,hair,beard*stubble)
      }
      return [x,z,c]
    })
    surface.push([y,line])
    const face=line.map(([x,z,c])=>point(x,y,z,c))
    const rear=Array.from({length:n-1},(_,i)=>{
      const a=(i+1)*PI/n
      return point(width*cos(a),y,temple+(back-temple)*sin(a),line.at(-1)[2])
    })
    row(head,skin,[...face,...rear,...face.slice(1).reverse().map(([x,y,z,c])=>[-x,y,z,c])])
  }
  // Interpolate the same rows for lids, brows and lips. This keeps their
  // contours flush even with a narrower jaw or a wider set of cheekbones.
  function feature(x,y,h=0,c){
    const i=surface.findIndex(([v])=>v>=y)
    function depth([,line]){
      const j=line.findIndex(([u],j)=>j>0&&u>=abs(x))
      const [u,a]=line[j-1],[v,b]=line[j]
      return mix(a,b,(abs(x)-u)/(v-u))
    }
    const a=surface[i-1],b=surface[i]
    return point(x,y,mix(depth(a),depth(b),(y-a[0])/(b[0]-a[0]))+h,c)
  }
  const lip=pigment(skin,0x8b3740,beard?.28:.46),crease=pigment(skin,0x46222a,.81)
  const specs=id===1||id===2||id===6
  if(!near){
    for(const s of sides){
      panel(head,skin,[[-68,133],[-34,144],[6,144]].map(([y,x])=>
        [point(109*s,y,8),point(x*s,y,12)]))
      panel(eyes,hair,[-25,-19,-9,9,19,25].map(u=>{
        const h=8-7*(u/25)**2,c=abs(u)<14?hair:pigment(skin,paper,.55)
        return [feature(s*(spacing+u),-h,4,c),feature(s*(spacing+u),h,4,c)]
      }))
      panel(head,hair,[-27,-10,8,22,35].map(u=>
        [feature(s*(spacing+u),28,5),feature(s*(spacing+u),36-u*u*.005,5)]))
      if(specs){
        const frame=loft()
        for(let i=0;i<=10;i++){
          const a=i*tau/10
          const edge=k=>point(s*(56+(44+k)*cos(a)),(31+k)*sin(a),178-10*cos(a))
          frame(head,0x392c28,[edge(-2.9),edge(2.9)],false)
        }
      }
    }
    if(specs)panel(head,hair,[[point(-15,3,188),point(-15,9,188)],[point(15,3,188),point(15,9,188)]])
    panel(head,crease,[-1,-.57,0,.57,1].map(t=>{
      const y=mouthY+smile*t*t,h=3.5-2*t*t
      return [feature(t*mouth,y-h,6),feature(t*mouth,y+h,6)]
    }))
    return
  }
  for(const s of sides){
    // Fold the rim of the ear around a recessed inner cup.
    const ear=loft()
    for(const [r,x,c] of [[0,116,skin],[1,130,skin],[.87,144,skin],[.65,141,shade(skin,.92)],[.31,135,shade(skin,.74)],[0,135,skin]]){
      ear(head,c,ring(9,a=>point(s*(x+7*r*cos(a)+5*r*sin(a)), -32+43*r*cos(a),5-10*r*cos(a)-21*r*sin(a))))
    }
    if(id===0){
      const hoop=ring(9,a=>point(136*s+4*sin(a),-74+12*cos(a),18+10*sin(a)))
      tube(head,0xd6a765,[...hoop,hoop[0]],.0022,4)
    }else if(id===2||id===7)oval(head,id===2?paper:0xd9b477,.139*s*sx,-.065*sy,.016,.006,.006,.005,6,3)
    // An almond opening clips both the iris and highlight to the animated
    // eyelid. The eye bone compresses the entire opening about y = 0.
    const eye=(u,y,h=0,c)=>feature(s*(spacing+u),y+u*(.045+.025*(id%3)),2+2.4*bell(u/17)+h,c)
    const white=pigment(skin,0xf9f5e9,.79)
    const lidLine=[],fold=[],shut=[]
    const eyeRow=loft()
    for(const u of [-26,-21,-14,-8,0,8,15,22,27]){
      const f=max(.04,1-(u/(u<0?26:27))**2)
      const upper=lid*f*(1-.009*u),lower=-lid*(.72+.06*(id%3))*f
      eyeRow(eyes,white,[eye(u,lower,0,shade(white,.9)),eye(u,0),eye(u,upper,0,shade(white,.77))],false)
      lidLine.push([eye(u,upper-1.3,1.1),eye(u,upper+2.1*f+.9,1.1)])
      const top=upper+4+1.8*f+.04*u
      fold.push([feature(s*(spacing+u),top,1.5),feature(s*(spacing+u),top+1.6*f,1.5)])
      shut.push([feature(s*(spacing+u),-1.7*f,1.5),feature(s*(spacing+u),1.7*f,1.5)])
    }
    const iris=loft()
    for(const u of [-10,-8,-5,0,5,8,10]){
      const h=Math.sqrt(100-u*u)
      iris(eyes,0x362422,[eye(u,-min(h,lid*.75),1),eye(u,0,1.5,0x1c1820),eye(u,min(h,lid*.98),1)],false)
    }
    const glint=(x,y)=>eye(x-3*s,y+3,2.1)
    panel(eyes,paper,[[glint(-1.5,-1.4),glint(-1.5,1.5)],[glint(1.5,-1.4),glint(1.5,1.5)]])
    panel(eyes,hair,lidLine)
    panel(head,shade(skin,.71),fold)
    panel(head,shade(skin,.49),shut)
    const arch=33+id%3*2+s*(id%2?1:-1)
    panel(lift,pigment(hair,skin,.16),[[-32,0,.52],[-26,1,.87],[-9,4,1],[9,6,.89],[21,5,.65],[35,-2,.09]].map(([u,v,f])=>
      [feature(s*(spacing+u),arch+v+slope*u-f*brow*.56,2.7),feature(s*(spacing+u),arch+v+slope*u+f*brow*.56,2.7)].map(local)))
    panel(head,shade(skin,.54),[[8,-71,1],[13,-69,3],[18,-68,2],[22,-69,0]].map(([u,y,h])=>
      [feature(s*u*nostril/22,y-1,1.5),feature(s*u*nostril/22,y+h,1.5)]))
    if(id===1||id===6){
      const shadow=loft()
      for(const [x,h] of [[0,3],[9,5],[20,6],[31,5],[42,3],[49,0]]){
        const y=mouthY+18-.0018*x*x,u=s*x
        shadow(head,hair,[feature(u,y-h,1.6,pigment(skin,hair,beard*.44)),
          feature(u,y,2,pigment(skin,hair,beard*.94)),feature(u,y+h,1.6,pigment(skin,hair,beard*.38))],false)
      }
    }
    if(specs){
      const frame=id===2?0x774c36:0x352a2a
      const loop=ring(18,a=>{
        const cx=cos(a),cy=sin(a),exponent=id===1?.68:id===2?.94:.79
        const edge=v=>Math.sign(v)*abs(v)**exponent
        return point(s*(56+44*edge(cx)),(id===2?34:30)*edge(cy)-1,178-10*cx)
      })
      tube(head,frame,[...loop,loop[0]],id===2?.0024:.0034,4)
      tube(head,frame,[point(s*99,9,169),point(s*121,12,136),point(s*134,14,8),point(s*129,-5,-13)],.0032,4)
    }
  }
  if(specs)tube(head,ink,[point(-14,5,188),point(0,8,188),point(14,5,188)],.0028,4)
  // A shallow bow and a fuller lower lip, with one corner slightly raised.
  const lips=loft(),parted=id===2||id===7,opening=parted?3:0
  const grin=id===4||id===5,upper=loft(),lowerEdge=[],upperEdge=[]
  // The tea drinker's lower lip meets the cup rim at (0, -.13, .169).
  const fullness=id===1?.875:beard?.84:id===4?1:.94
  for(const t of [-1,-.84,-.37,0,.37,.84,1]){
    const x=t*mouth,f=1-t*t,y=mouthY+smile*t*t+t*(id%2?-1.4:1.2)
    const at=(dy,h,c)=>feature(x,y+dy*f*fullness,1.7+h*f,c)
    const corner=abs(t)>.6,teeth=corner?crease:0xe8cdb6
    const lower=[at(-13-opening,1,skin),at(-8-opening,id===1?9.2:8,pigment(lip,skin,.37)),at(-1.3-opening,6,crease)]
    const top=[at(1.3+opening,6,crease),at(5.5+opening,7,lip),at(8+opening+3*bell((abs(t)-.28)/.19),1,pigment(lip,skin,.7))]
    if(grin){
      // The lawn pair open their smiles as the phone rises. A narrow band
      // spans the two lip edges, disappearing when the upper lip settles.
      if(abs(t)<1){
        upperEdge.push(local(at(.4,6,teeth)))
        if(!corner)lowerEdge.push(at(-.4,6,teeth))
      }
      upper(lift,lip,[at(.4,6,crease),...top].map(local),false)
      lower.push(at(-.4,6,crease))
    }else{
      if(parted)lower.push(at(-opening,6,teeth),at(opening,6,teeth))
      lower.push(...top)
    }
    if(corner)lips(lift,lip,lower.map(local),false)
    else lips(head,lip,lower,false)
  }
  if(grin){
    const gap=loft()
    gap(head,crease,[lowerEdge[0],...lowerEdge,lowerEdge.at(-1)],false)
    gap(lift,crease,upperEdge,false)
  }
}

function hairstyle(g,p,id){
  const {near,shape,oval,tube,loft}=g
  const {head,plait}=p
  const [skin,,trim,,,,style]=cast[id]
  const [sx,sy]=faces[id],[hair,side,high,width,hairline]=haircuts[id]
  const crop=style==='crop',waves=style==='waves',curls=style==='curls'
  const part=style==='part',braid=style==='braid',pony=style==='pony'
  const point=(x,y,z,c)=>[x*sx*.001,y*sy*.001,z*.001,c]
  const colour=t=>pigment(hair,0x8b6253,t)
  // A continuous cap follows the temples and nape. Vary the hairline
  // independently of volume, so a short cut lies close to the skull.
  const scalp=loft(),steps=near?32:18
  for(const t of near?[-.04,0,.12,.31,.52,.72,.89,.971,1]:[-.04,0,.38,.74,.94,1]){
    scalp(head,hair,ring(steps,a=>{
      const x=sin(a),z=cos(a),front=max(0,z),back=max(0,-z)
      const fringe=hairline+6*sin(a*5+id)+(crop?6*sin(a*12):0)
      const base=8+fringe*front**1.33-back*114-34*exp(-((z-.28)**2)/.013)
      const f=max(0,t)
      const y=mix(base,high,f)
      const radius=y>56?Math.sqrt(max(0,1-((y-56)/(high-56))**2)):1-.18*((56-y)/162)**2
      const ripple=sin(a*11+f*1.3+id)+.4*sin(a*6-3*f)
      const crown=style==='wrap'?1-.2*back*ease((y-42)/64):1
      const r=radius*crown*(t<0?.69:1+(curls?.039:waves?.024:.012)*ripple)
      const dye=crop?pigment(hair,skin,.34*(1-ease((y-8)/104))):colour(.056+.047*ripple)
      return point(x*r*width-side*22*f,y+(t<0?-4:0),z*r*((front?180:174)+14*x*x+(curls?11:0)-27*ease((-y-21)/92)),dye)
    }))
  }
  // Swept locks have their own taper and lift, with the loose ends fine
  // enough to break the silhouette without hiding the brow or spectacles.
  function lock(path,dye=hair,n=5){
    const samples=near?curved(path):path
    tube(head,dye,samples.map(([x,y,z,r])=>point(x,y,z,max(.2,r)*.001)),0,n)
  }
  if(crop&&p.frame){
    shape(head,0x3a4254,[[.023,.146,.175,-.005],[.065,.167,.199],
      [.157,.151,.186],[.215,.096,.132],[.232,0]],16)
    shape(head,trim,[[.044,.161,.192],[.064,.169,.201]],16)
    if(near)for(const s of sides){
      tube(head,ink,[[.153*s,.067,.053],[.134*s,-.064,.035],[.08*s,-.159,.043],[0,-.194,.077]],.007)
      for(let i=0;i<2;i++)tube(head,ink,[[s*(.05+i*.06),.16-i*.029,.178],
        [s*(.052+i*.06),.209-i*.036,.103],[s*(.059+i*.06),.226-i*.035,-.014],
        [s*(.053+i*.06),.183-i*.034,-.135]],.012,5)
    }
    return
  }
  if(crop||waves||part){
    if(!near)return
    if(crop){
      for(let i=-3;i<=3;i++){
        const x=i*26,z=163-4*i*i
        lock([[x-26,157-2*i*i,z-88,6],[x-12,144-2*i*i,z-31,19],
          [x+8,119-3*i*i,z-8,16],[x+19,101-3*i*i+6*sin(i*2),z+1,1]],colour(.06+.029*sin(i*2)),5)
      }
    }else if(waves){
      lock([[56,143,53,9],[98,148,71,19],[119,122,28,21],[128,94,-26,16],[125,39,-60,1]],colour(.064))
      lock([[42,162,95,18],[-7,172,129,36],[-64,131,140,33],[-106,91,111,23],[-114,52,89,3]])
      lock([[62,183,73,16],[26,161,140,29],[-15,140,165,23],[-38,92,166,15],[-72,72,143,2]],colour(.09))
      lock([[5,180,92,22],[44,153,130,32],[89,125,134,26],[115,111,82,28],[135,47,50,1]],colour(.06))
      lock([[38,149,136,13],[27,117,165,16],[34,82,175,9],[48,68,162,1]],colour(.11))
      lock([[-5,188,62,19],[-75,168,84,28],[-118,128,76,26],[-144,55,47,1]],hair)
      lock([[79,136,119,14],[103,99,126,17],[126,80,92,12],[109,47,97,1]],hair)
    }else{
      lock([[-88,111,87,9],[-65,130,139,19],[-12,125,158,26],
        [53,98,152,21],[106,76,109,13],[132,39,47,1]],colour(.044))
      lock([[-90,138,62,9],[-59,162,109,20],[8,142,140,27],
        [72,119,131,25],[115,103,85,15],[134,50,36,1]],colour(.071))
      lock([[-75,132,125,5],[-45,114,160,8],[-3,96,174,6],
        [42,79,167,4],[87,76,140,1]],colour(.124),4)
      lock([[-52,173,78,13],[-8,181,103,21],[68,145,117,23],[112,119,87,15],[132,61,49,1]],colour(.102))
      lock([[-77,133,108,10],[-109,115,96,18],[-134,80,58,15],[-134,5,41,1]],colour(.08))
    }
    return
  }
  if(style==='wrap'){
    // The front folds rise over the temples, turning around the crown in
    // one continuous surface. Darker fabric sits inside each pleat.
    const cloth=loft(),blue=0x31496a
    const folds=[[0,121,131,.75],[0,143,176,.91],[7,149,183,1],[22,151,186,1.05],
      [26,148,183,.78],[32,153,188,1.03],[45,154,189,1.08],[48,150,185,.79],
      [55,154,189,1.06],[68,154,188,1.04],[72,150,184,.82],[79,153,187,1.04],
      [101,151,181,1],[135,139,164,1],[168,116,136,1],[194,84,101,1],[213,49,57,1],[222,0,0,1]]
    for(const [y,w,d,k] of folds){
      if(!near&&![0,32,68,101,168,213,222].includes(y))continue
      cloth(head,blue,ring(near?28:14,a=>{
        const z=cos(a),x=sin(a),f=max(0,z),b=max(0,-z)
        const front=(75+63*abs(x+.04)+15*x+7*x*sin(y*.052))*f
        const lift=(front+16*abs(x)-82*b)*(1-y/222)
        const radius=1-b*.19*ease((50-y)/60)
        return point(w*x*radius,y+lift,d*z*radius,shade(blue,k))
      }))
    }
    return
  }
  if(curls){
    // A loose wavy curtain behind the ears with tapered curls at the sides.
    const fall=loft()
    for(const [y,w,z,d] of [[-312,118,-129,1],[-280,165,-119,71],[-199,188,-104,86],
      [-110,182,-98,91],[-15,176,-91,98],[83,161,-80,99],[152,128,-63,72],[197,49,-30,42]]){
      fall(head,hair,ring(near?24:10,a=>{
        const wave=sin(8*a+y*.035)+.53*cos(5*a-y*.023)
        return point((w+11*wave)*sin(a),y+18*sin(5*a+y*.011),z+(d+9*wave)*cos(a),colour(.038+.035*wave))
      }))
    }
    for(const s of sides){
      lock([[5,182,82,26],[43*s,174,132,34],[101*s,138,137,33],[124*s,88,113,28],
        [149*s,52,87,22],[142*s,9,86,17],[149*s,-30,76,12],[175*s,-63,53,8],[180*s,-116,38,1]],colour(.1),6)
      if(near)lock([[16,174,121,14],[67*s,148,152,19],[91*s,103,149,17],
        [124*s,82,131,10],[136*s,46,115,6],[125*s,-9,109,1]],colour(.18))
      for(let i=0;i<(near?5:2);i++){
        const k=i*(near?42:93),path=[],segments=near?14:6
        for(let j=0;j<=segments;j++){
          const t=j/segments,a=t*(12+i*.78)+i*1.23+s*.85
          path.push(point(s*(95+76*ease(t*3)+15*sin(a)),153-(407+21*sin(i*3+s))*t,
            (54-k)*(.58+.42*ease(t*5))+18*cos(a)-58*t,(.036-.021*t)*min(1,(1-t)*5,.18+t*6)))
        }
        tube(head,colour(.074+.048*sin(i*3+s)),path,.02,6)
      }
    }
    return
  }
  if(near)for(const s of sides){
    if(pony){
      if(s<0)lock([[53,136,121,13],[33,118,146,18],[-17,95,173,21],[-78,83,149,17],
        [-115,71,116,12],[-137,31,79,7],[-122,-81,85,1]],colour(.08),6)
      else lock([[49,129,139,11],[94,114,121,18],[129,72,82,12],[133,25,50,1]],colour(.04))
    }else if(braid){
      lock([[-11,148,124,8],[-6+54*s,136,143,17],[105*s,107,118,19],
        [134*s,75,71,16],[137*s,34,12,12],[121*s,11,-77,16],[68*s,-30,-143,5]],colour(s>0?.05:.02))
    }else{
      lock([[36*s,126,141,12],[82*s,121,133,14],[123*s,92,81,11],
        [133*s,90,6,10],[108*s,124,-75,13],[42*s,161,-114,1]],colour(.048))
    }
    if(braid||pony)lock([[16*s,154,125,1],[73*s,124,142,4],[111*s,86,116,3],
      [133*s,61,84,2],[139*s,35,43,.2]],colour(.15),4)
    const length=braid?37:pony&&s<0?92:62
    lock([[112*s,107,96,7],[127*s,54,73,7],[133*s,12,51,6],[127*s,-19,68,3],[131*s,-length,67,0]],colour(.11),4)
  }
  if(style==='bun'){
    oval(head,0x784039,-.013,.152,-.119,.078,.049,.065,8,4)
    const knot=loft(),bands=near?9:5
    for(let i=0;i<=bands;i++){
      const h=(i/bands-.5)*PI
      knot(head,hair,ring(near?18:9,a=>{
        const fold=cos(5*a+3*h),r=cos(h)*(1+.1*fold)
        return point(-17+85*r*cos(a),206+77*sin(h)+6*r*sin(2*a),-137+86*r*sin(a),colour(.061+.058*fold))
      }))
    }
    if(near)lock([[-64,198,-139,10],[-39,247,-164,14],[12,259,-156,11],[54,239,-151,6],[61,190,-161,1]],colour(.094))
  }else{
    oval(head,hair,0,-.066,-.128,.097,.084,.076,10,5)
    oval(plait,pigment(hair,trim,.35),0,-.009,-.016,.053,.018,.05,8,3)
    if(braid){
      for(let i=0;i<(near?3:2);i++){
        const path=[],segments=near?19:10
        for(let j=0;j<=segments;j++){
          const f=j/segments,a=19*f+tau*i/3
          path.push([.024*cos(a)*(1-.5*f),-.006-.551*f,-.014-.095*f+.017*sin(2*a),.031-.016*f])
        }
        tube(plait,i===1?hair:colour(.09),path,.029,5)
      }
      oval(plait,0x9b4436,0,-.552,-.109,.033,.012,.029,6,3)
      tube(plait,hair,[[0,-.555,-.11,.022],[.009,-.597,-.119,.026],[.02,-.643,-.117,.001]],.024)
    }else{
      const path=[[0,-.002,-.015,.045],[-.004,-.087,-.077,.068],[.018,-.203,-.097,.069],
        [.008,-.334,-.103,.049],[.023,-.487,-.133,.001]]
      tube(plait,hair,near?curved(path):path,.058,near?9:6)
      if(near)for(const s of sides)tube(plait,colour(.086),curved([[0,-.018,-.05,.012],[.034*s,-.126,-.112,.033],
        [.059*s,-.235,-.113,.028],[.039*s,-.368,-.101,.011],[.02*s,-.452,-.136,.0004]]),.018,5)
    }
  }
}

// Different cuts share the same shoulder, hip and wrist targets. The opening
// of a jacket and the tee underneath are sewn to the same cross sections.
function clothes(g,p,id,shoulder,seated){
  const {shape,loft,near,oval,tube,panel,block}=g
  const {body,hem}=p
  const [,shirt,trim,,bag,,,look]=cast[id]
  const tunic=look==='tunic',denim=look==='denim',hood=look==='hoodie'
  const striped=id===2,collar=id===1||denim||id===6,open=id===1||denim||hood
  // Hem height and half-girth, then waist, chest and front-to-back depth.
  const [bottom,rim,waist,chest,depth]=[
    [seated?.015:-.146,.295,.207,.251,.173],[-.041,.269,.241,.28,.176],
    [.087,.262,.26,.274,.189],[.049,.242,.218,.267,.166],
    [.021,.264,.278,.291,.198],[-.055,.279,.263,.299,.183],
    [.176,.234,.231,.279,.18],[.122,.267,.227,.263,.176]
  ][id]
  const band=hood||denim||striped
  const shadow=shade(shirt,.79),edge=shade(shirt,.9)
  if(id===6){
    shape(body,0x533b30,[[.115,.246,.177,-.002],[.177,.237,.164,-.001]],14,.88)
    if(near)block(body,0xb5aba0,0,.148,.178,.059,.037,.01)
  }
  const cloth=loft(),inner=loft(),lapel=sides.map(()=>loft())
  const seams=[],n=near?20:10
  function cut(y,w,d,z,c=shirt,fold=.005,dip=0,b=body){
    const gap=!open?0:hood?.012+.73*ease((y-.37)*2.05)
      :(denim?.36:.291)+.31*ease((y-.56)*3)
    const sample=a=>{
      const fr=cos(a)
      const curve=x=>Math.sign(x)*abs(x)**.86
      const tuck=sin(5*a+y*9+id)+.43*sin(8*a-y*4)
      const nape=.021*max(0,-fr)**2*ease((y-.735)/.093)
      const drop=(y<.23?.013:fold)*(.5*cos(3*a+id)+.33*sin(5*a-y*4))
      return [w*curve(sin(a))*(1+fold*tuck),y+drop-dip*max(0,fr)**3,z+d*curve(fr)+fold*tuck-nape,
        near?shade(c,.981+.019*fr-.051*abs(sin(a))+min(.025,fold*3*tuck)):c]
    }
    cloth(b,c,Array.from({length:open?n+1:n},(_,i)=>sample(gap+(tau-2*gap)*i/n)),!open)
    if(!open)return
    const [left,right]=[-gap,gap].map(sample),[x,h,v]=right
    const dye=hood?0xc7b8b3:shadow
    inner(b,trim,[[left[0],left[1],left[2]-.006],[0,y-dip,z+d-.012],[x,h,v-.006]],false)
    for(const [i,point] of [left,right].entries()){
      const [px,py,pz]=point,s=sides[i]
      lapel[i](b,dye,[[px+s*.012,py,pz-.006],[px,py,pz+.008],[px-s*.004,py,pz-.014]],false)
    }
    seams.push([x,h,v])
  }
  // The tunic has a short, curved tail. On the other cuts the ribbing or
  // shirt hem stops at the waistband and travels with the spine.
  const anchor=tunic&&!seated?hem:body
  const lower=tunic?.228:band?.209:.212
  if(near)cut(bottom+.012,rim-.037,lower-.036,0,shadow,.004,0,anchor)
  cut(bottom,rim,lower,0,band?edge:shadow,.008,0,anchor)
  cut(bottom+(band?.055:.021),rim+.003,lower+.002,0,band?edge:shirt,.009,0,anchor)
  if(near&&band)cut(bottom+.066,rim+.011,lower-.003,.004,shirt,.009)
  if(near&&bottom<0)cut(.057,rim+.003,.208,.001,shirt,.012)
  if(bottom<.065)cut(.155,.263+(hood||id===5?.024:0),.2,0,shirt,.012)
  if(near&&bottom<.15)cut(.232,(waist+.256)*.5+.013,.179,.002,shirt,.014)
  cut(.314,waist,depth-.025,.003,shirt,.009)
  if(striped){
    for(const [y,c] of [[.331,trim],[.428,trim],[.434,shirt],[.54,shirt],[.547,trim],[.643,trim],[.649,shirt]]){
      cut(y,mix(waist,chest,ease((y-.31)*3.1)),.167+.018*sin((y-.31)*7),.01,c)
    }
  }else{
    cut(.456,mix(waist,chest,.48),depth-.011,.009,shirt,.008)
    cut(.577,chest,depth,.014,shirt,.004)
  }
  cut(.698,chest,.16,.007)
  if(near)cut(.757,shoulder+.02,.142,.001)
  cut(.824,shoulder+.006,.122,0,shirt,.002,.012)
  cut(.861,shoulder-.056,.113,.003,shirt,.001,.028)
  if(near&&(id===3||id===5||striped))cut(.876,.14,.116,.003,shirt,0,.047)
  cut(.895,.121,.111,.002,id===3?trim:edge,0,tunic?.079:.046)
  cut(.902,.083,.081,.004,id===3?trim:shadow,0,tunic?.079:.047)
  if(collar){
    for(const s of sides){
      const tip=denim?.132:id===1?.134:.087
      const x=id===6?.021:.073
      panel(body,edge,[[[s*tip,.731,.16],[s*tip,.731,.16]],
        [[s*.167,.812,.137],[s*x,.788,.155]],
        [[s*.123,.891,.054],[s*(x-.008),.886,.116]],
        [[s*.112,.886,-.07],[s*.085,.892,-.057]]])
      if(near&&denim){
        tube(body,0x93a4af,[[s*.132,.736,.163],[s*.161,.81,.142],[s*.12,.89,.064]],.003,4)
        tube(body,0x7391a7,[[s*.123,.237,.173],[s*.118,.321,.143],
          [s*.129,.457,.169],[s*.136,.584,.177],[s*.137,.673,.159]],.0035,4)
        panel(body,edge,[[[s*.147,.481,.157],[s*.205,.5,.129]],
          [[s*.141,.596,.176],[s*.217,.596,.135]],[[s*.142,.621,.175],[s*.216,.621,.133]]])
        tube(body,0x829aab,[[s*.142,.609,.177],[s*.18,.576,.157],[s*.218,.609,.132]],.0035,4)
        oval(body,0xbe9666,.18*s,.595,.163,.008,.009,.006,5,3)
      }
    }
    if(id===6){
      panel(body,edge,[
        [[-.013,.448,.183],[.013,.448,.183]],[[-.013,.582,.2],[.013,.582,.2]],
        [[-.013,.693,.17],[.013,.693,.17]],[[-.017,.804,.13],[.017,.804,.13]]])
      if(near)for(const [y,z] of [[.728,.164],[.633,.191]])oval(body,trim,0,y,z,.008,.008,.006,5,3)
    }else if(near)for(const [x,y,z] of seams.filter((_,i)=>i>1&&i%2&&i<seams.length-3))
      oval(body,denim?0xc29a67:0x9b9b90,x+.009,y,z+.008,.009,.009,.005,5,3)
  }else if(hood){
    shape(body,edge,[[.586,.082,.033,-.192],[.643,.149,.097,-.17],[.789,.23,.136,-.161],
      [.865,.233,.142,-.122],[.941,.163,.106,-.083],[.96,.101,.084,-.071],[.938,.056,.053,-.044]],14)
    for(const s of sides){
      tube(body,shirt,[[s*.091,.892,-.14,.047],[s*.153,.873,-.041,.084],
        [s*.139,.852,.07,.067],[s*.111,.777,.141,.046],[s*.085,.693,.175,.011]],.05,8)
      if(near){
        tube(body,0xe1d6ce,[[s*.086,.797,.171],[s*.096,.682,.193],[s*.076,.532+.021*s,.234]],.005,4)
        tube(body,shadow,[[s*.076,.544+.021*s,.234],[s*.075,.509+.021*s,.235]],.007,4)
        panel(body,edge,[[[s*.017,.117,.228],[s*.171,.128,.198]],
          [[s*.016,.224,.217],[s*.124,.224,.205]],[[s*.016,.313,.195],[s*.102,.313,.177]]])
      }
    }
    if(near)block(body,0xb7aea3,0,.417,.208,.018,.046,.012)
  }else if(tunic){
    // A notched cotton neck and shallow gathers over the yoke.
    panel(body,edge,[[[0,.581,.194],[0,.581,.194]],
      [[-.018,.654,.183],[.018,.654,.183]],[[-.023,.78,.144],[.023,.78,.144]]])
    if(near){
      for(const [y,z] of [[.687,.178],[.63,.196],[.578,.202]])
        oval(body,trim,0,y,z,.009,.009,.007,6,3)
      for(const s of sides)tube(body,trim,[[s*.12,.858,.048],[s*.082,.795,.116],
        [s*.028,.766,.144],[0,.717,.167]],.004,4)
    }
  }else if(id===5){
    panel(body,trim,[[[.081,.489,.193],[.172,.489,.168]],
      [[.078,.578,.201],[.179,.578,.182]],[[.076,.649,.186],[.179,.649,.164]]])
    if(near)tube(body,edge,[[.076,.641,.191],[.179,.641,.167]],.004,4)
  }
  if(id===1){
    for(const s of sides)tube(body,0x8b403c,[[s*.114,.861,.056],[s*.09,.781,.16],
      [s*.056,.586,.214],[0,.424,.203]],.007,4)
    block(body,0xebebdd,0,.376,.205,.084,.114,.009)
    block(body,0x6b7e87,0,.414,.211,.084,.025,.005)
    if(near)block(body,ink,0,.351,.211,.054,.008,.004)
  }
  if(look==='books'&&!seated){
    // The existing grip holds both spines in place. The notebook and
    // clothbound volume are different sizes and sit a little out of line.
    for(let i=0;i<2;i++){
      const w=(id===2?.306:.337)-i*.041,h=(id===2?.438:.398)-i*.064
      const x=-.066+.024*i,y=.405-i*.025,z=.218+.044*i
      const cover=id===2?(i?0xae5846:0x587968):(i?0x3b4b60:0x83483e)
      block(body,0xe6decb,x,y,z,w,h,.042)
      for(const s of sides)block(body,cover,x,y,z+.022*s,w+.009,h+.01,.006)
      block(body,cover,x-w*.5,y,z,.014,h+.009,.046)
      if(i&&near){
        block(body,id===2?0xe4bf95:0xad9473,x+w*.33,y,z+.028,.012,h,.004)
        block(body,0xe9d9bb,x-.038,y+.092,z+.028,.111,.042,.004)
      }
    }
  }
  if(bag&&!seated)carry(g,body,id,bag)
}

function carry(g,body,id,bag){
  const {shape,tube,block,loft,near}=g
  const seam=shade(bag,.72)
  // Flat webbing, with an edge in the darker weave.
  function strap(path,w){
    const row=loft()
    for(const [x,y,z,r=w] of path)row(body,bag,[[x-r,y,z,seam],[x,y,z],[x+r,y,z]],false)
  }
  if(id===0||id===5){
    const tote=id===5
    const side=tote?-1:1
    const x=side*(tote?.294:.269),z=tote?-.131:-.105
    const low=tote?-.12:.041,top=tote?.247:.284
    if(tote)strap([[-.278,.201,-.268],[-.212,.39,-.159],[-.194,.653,-.163],
      [-.181,.786,-.135],[-.187,.871,-.047],[-.191,.871,.071],[-.189,.782,.135],
      [-.188,.687,.156],[-.221,.512,.158],[-.239,.334,.129],[-.28,.208,.061]],.023)
    else strap([[.256,.253,-.192],[.117,.41,-.157],[-.018,.59,-.172],[-.13,.74,-.143],
      [-.14,.822,-.123],[-.155,.889,-.044],[-.153,.893,.047],[-.126,.781,.147],
      [-.027,.6,.201],[.106,.424,.17],[.205,.324,.114],[.271,.251,.027]],.021)
    const width=tote?.192:.139
    shape(body,bag,[[low,.018,width*.82,z,seam,x],[low+.022,.067,width,z,bag,x],
      [top-.041,.066,width,z,bag,x-.006*side],[top,.05,width*.96,z,seam,x],[top+.001,0,0,z,seam,x]],10,.52)
    if(near){
      const a=x+side*.067
      tube(body,seam,[[a,top-.059,z-width*.89],[a,top-.083,z],[a,top-.063,z+width*.89]],.005,4)
      if(!tote)block(body,0xc19d65,a,top-.084,z,.012,.046,.028)
    }
    return
  }
  const pack=id===1
  const width=pack?.225:.192,low=pack?.091:.18
  for(const s of sides){
    strap([[s*.137,.718,-.192],[s*.169,.847,-.113],[s*.173,.881,.008],
      [s*.175,.834,.117],[s*.175,.681,.151],[s*.184,.53,.159],
      [s*.205,.367,.12],[s*.227,.281,.086,.018],[s*.24,.255,-.078,.012],[s*.168,.223,-.199,.009]],pack?.035:.029)
    if(near)block(body,ink,s*.184,.527,.158,.061,.031,.014)
  }
  shape(body,bag,[[low,.131,.079,-.24,seam],[low+.043,width-.009,.114,-.254],
    [low+.124,width,.123,-.264],[.562,width,.114,-.247],[.711,width-.02,.096,-.237],
    [.776,.128,.061,-.218],[.793,0,0,-.212]],12,.61)
  if(pack)shape(body,bag,[[.148,.124,.028,-.372,seam],[.172,.186,.061,-.36],
    [.358,.183,.056,-.364],[.383,.16,.04,-.361,seam],[.391,.132,.019,-.358]],10,.62)
  if(near){
    tube(body,seam,[[-.058,.754,-.221],[-.055,.814,-.215],[.017,.821,-.219],
      [.057,.804,-.221],[.066,.746,-.231]],.011,4)
    tube(body,seam,[[-.158,.593,-.326],[-.116,.69,-.326],[0,.708,-.339],
      [.126,.673,-.324],[.181,.584,-.318]],.005,4)
    if(pack){
      tube(body,seam,[[-.167,.342,-.397],[0,.344,-.424],[.168,.342,-.397]],.006,4)
      block(body,0xb48e6d,.096,.327,-.423,.013,.043,.014)
    }else shape(body,0x90acae,[[.226,.049,.049,-.251,bag,.194],[.354,.057,.057,-.251,bag,.194],
      [.364,.048,.048,-.251,undefined,.194],[.514,.047,.046,-.251,undefined,.194],
      [.534,.034,.034,-.251,ink,.194],[.565,.033,.033,-.251,ink,.194],[.566,0,0,-.251,ink,.194]],8)
  }
}

// Each trouser leg opens into half of the waistband. Both halves meet at
// the fly, seat and inseam. There is no separate hip shell to cut through
// the moving thighs when the student sits, pedals or kneels.
function trousers(g,p,id,s,pants){
  const {near,loft,tube}=g
  const {body}=p,thigh=p['thigh'+s],calf=p['calf'+s]
  // Trouser half-widths at ankle, knee and upper leg, then the cuff height.
  const [ankle,knee,leg,cuff]=[
    [.113,.114,.13,-.548],[.081,.097,.124,-.574],[.119,.121,.142,-.581],
    [.074,.099,.128,-.532],[.092,.105,.132,-.555],[.109,.115,.136,-.602],
    [.086,.103,.126,-.574],[.11,.118,.142,-.513]
  ][id]
  const jog=id===3,turnup=id===0||id===4||id===7
  const wash=shade(pants,turnup?1.16:.85),seam=shade(pants,.85)
  const n=near?12:8,hip=(id===2||id===7)?.266:.252
  const row=loft()
  // Each loop starts and ends at the inside of the leg. The rise has a
  // closing vertex underneath the seat, then continues as an open arc.
  const around=fn=>ring(n,(_,j)=>fn(s*(j+1-n/4)*tau/n,j))
  function section(b,y,w,d,z,c=pants,ripple=0){
    row(b,c,around(a=>{
      const fold=ripple*(sin(a*3+y*28)+.27*cos(a*5-y*42))
      const front=cos(a),side=s*sin(a)
      const dye=near?shade(c,.94+.07*max(0,front)-.045*abs(side)+3*fold):c
      return [(w+fold)*sin(a),y+ripple*(.9*cos(a*2)+side),z+(d+fold)*front,dye]
    }))
  }
  if(near)section(calf,cuff+.012,ankle-.023,ankle-.023,0,seam)
  section(calf,cuff,ankle,ankle+.007,0,wash)
  if(near){
    section(calf,cuff+(jog?.061:.037),ankle+.002,ankle+.006,0,wash)
    section(calf,cuff+(jog?.065:.043),ankle-.003,ankle,0,seam,.002)
    section(calf,cuff+(jog?.083:.071),ankle+(jog?.018:.006),ankle+.013,-.005,pants,.007)
    section(calf,-.41,(knee+ankle)*.48,knee-.005,-.009,pants,.005)
  }
  section(calf,-.25,knee+.006,knee+.014,-.022)
  if(near){
    section(calf,-.149,knee+.003,knee+.011,-.012,pants,.005)
    section(calf,-.092,knee,knee+.008,-.004,pants,.008)
  }
  section(calf,-.029,knee-.003,knee+.007,.001)
  section(thigh,-.615,knee,knee+.013,.004)
  if(near){
    section(thigh,-.564,knee+.006,knee+.014,.012,pants,.006)
    section(thigh,-.515,knee+.003,knee+.013,.009,pants,.005)
  }
  section(thigh,-.38,(leg+knee)*.51,leg+.016,.014)
  section(thigh,-.248,leg,leg+.013,.002)
  if(near)row(thigh,pants,around(a=>[min(.13,leg)*sin(a),-.159+.073*max(0,-cos(a)),
    .138*cos(a),shade(pants,.93+.04*cos(a))]))
  const opening=n-2
  function rise(y,w,d,z,c,join=false){
    const line=around((_,j)=>{
      if(j>opening)return [0,y-.073,z]
      const angle=j/opening*PI
      const curve=k=>Math.sign(k)*abs(k)**.85
      const seat=join?max(0,-cos(angle)):0,front=join?max(0,cos(angle)):0
      return [s*w*curve(sin(angle)),y-.051*seat+.041*front,z+(d-.036*seat+.008*front)*curve(cos(angle))]
    })
    if(!join)line.pop()
    row(body,c,line,join)
  }
  rise(-.041,hip-.005,.169,-.007,shade(pants,.94),true)
  rise(.044,hip,.184,-.008,pants)
  rise(.147,hip-.02,.164,0,pants)
  if(near)rise(.212,.191,.123,0,seam)
  if(near&&(id===2||id===6||id===7)){
    tube(body,seam,[[s*(hip-.062),.1,.118],[s*(hip-.028),.041,.086],
      [s*(hip-.009),-.022,.048]],.003,4)
    if(s>0)tube(body,seam,[[.021,.134,.166],[.021,.015,.178],[.007,-.046,.168]],.003,4)
  }
}

function footwear(g,p,id,s,colour){
  const {near,shape,panel,tube}=g
  const foot=p['shoe'+s],calf=p['calf'+s]
  const runner=id===3||id===5,leather=id===6,canvas=id===4||id===1
  const sole=leather?0x382f2d:id===0?0xc4a37d:0xe4e0d6
  const lining=shade(colour,.72),trim=runner?0x677379:canvas?0xd8d3c8:lining
  const rim=runner?-.032:leather?-.061:-.046
  const shoe=[[-.087,0,0,.08,sole],[-.086,.082,.214,.08,sole],
    [-.077,.087,.223,.081,sole],[rim,.087,.223,.081,sole],
    [rim+.004,.085,.222,.082,lining],[-.01,.085,.208,.075,colour],
    [.006,.083,.19,.061,canvas?sole:colour],[.024,.079,.146,.021,colour],
    [.054,.072,.101,-.008],[.078,.07,.088,-.014],[.083,.051,.064,-.015,lining]]
  shape(foot,colour,near?shoe:shoe.filter((_,i)=>[0,1,3,5,8,10].includes(i)),12,.72)
  const sock=id===6||id===1?0x393a42:0xe9e6df
  shape(foot,sock,[[.015,.054,.059,-.012],[.067,.056,.057,-.005],
    [-.579,.055,.056,0,sock,0,calf],[-.474,.052,.054,0,sock,0,calf]],7)
  if(!near)return
  const laces=leather?lining:canvas?sole:0xf1e9dc
  // A tongue standing proud of the vamp and an inset on each quarter.
  panel(foot,runner?trim:colour,[[[-.037,.025,.164],[.037,.025,.164]],
    [[-.04,.058,.095],[.04,.058,.095]],[[-.036,.097,.062],[.036,.097,.062]]])
  for(let j=0;j<3;j++){
    const z=.083+j*.029,y=.081-j*.017
    tube(foot,laces,[[-.044,y-.016,z],[0,y,z+.005],[.044,y-.014,z]],.004,4)
  }
  for(const dir of sides){
    panel(foot,trim,[[[dir*.078,rim+.003,-.087],[dir*.089,rim+.003,.074]],
      [[dir*.082,.003,-.073],[dir*.087,.004,.052]],[[dir*.074,.053,-.052],[dir*.075,.053,-.024]]])
  }
  if(runner||id===7)tube(foot,trim,[[0,.083,-.103],[0,.102,-.121],[0,.059,-.107]],.008,4)
}

function sleeves(g,p,id,s,skin,shirt,trim){
  const {near,shape,oval}=g
  const arm=p['arm'+s],elbow=p['elbow'+s]
  const short=id===3||id===5,striped=id===2,hood=id===4,denim=id===7
  const rolled=id===1||id===6||denim
  const outer=id===3?trim:shirt
  const edge=shade(outer,.86)
  const cuff=rolled?shade(outer,1.09):edge
  const length=[-.204,-.142,-.233,0,-.345,0,-.152,-.26][id]
  const width=[.083,.09,.099,.085,.106,.108,.088,.088][id]
  const sleeve=[]
  const lower=(y,w,d,c,z=0)=>sleeve.push([y,w,d,z,c,0,elbow])
  lower(-.415,.038,.046,skin)
  if(near)lower(-.369,.041,.048,skin)
  if(short){
    lower(-.278,.048,.056,skin)
    lower(-.123,.063,.074,skin,-.008)
    lower(-.031,.055,.062,skin,-.008)
    if(near){
      // Keep a rounded elbow in profile when the forearm folds for a wave.
      sleeve.push([-.413,.058,.063,-.008,skin],[-.362,.066,.071,-.004,skin])
    }else sleeve.push([-.413,.061,.066,-.004,skin])
    const y=id===5?-.313:-.224
    if(near&&id===3)sleeve.push([-.283,.077,.083,-.004,skin])
    sleeve.push([y-.004,.076,.082,0,skin],[y,width,width+.011,0,edge],
      [y+.023,width,width+.011,0,outer])
  }else{
    const w=hood||striped?.063:width-.003
    if(near&&length>-.25)lower(-.279,.049,.055,skin)
    lower(length-.005,hood?.041:.058,hood?.049:.066,skin)
    lower(length,w,w+.004,cuff)
    lower(length+.048,w+.004,w+.009,cuff)
    if(near)lower(length+.055,w+.002,w+.005,edge)
    lower(length+.076,width+.003,width+.006,outer,-.004)
    if(striped){
      lower(-.133,width,width+.008,trim,-.006)
      lower(-.047,width-.002,width+.005,trim,-.008)
    }
    lower(-.038,width-.009,width-.007,outer,-.008)
    sleeve.push([-.405,width-.009,width-.007,-.007,outer])
    if(striped)sleeve.push([-.351,width,width+.004,0,outer],[-.344,width,width+.004,0,trim],
      [-.242,width,width+.008,0,trim],[-.236,width,width+.008,0,outer])
    if(near&&!striped)sleeve.push([-.358,width,width+.009,-.005,edge],
      [-.323,width+.004,width+.012,-.006,outer])
  }
  sleeve.push([-.142,width+.003,width+.013,-.002,outer],[-.064,width+.009,width+.018,0,outer],
    [.006,width+.008,width+.013,0,outer,-s*.006],[.055,width*.84,width,0,outer,-s*.019],
    [.082,width*.55,width*.68,0,outer,-s*.039],[.094,.004,.008,0,outer,-s*.066])
  shape(arm,outer,near?sleeve:sleeve.filter((_,i)=>i!==sleeve.length-5&&i!==sleeve.length-3),near?11:6)
  if(near&&s>0&&(id===2||id===3)){
    shape(elbow,ink,[[-.363,.048,.054],[-.336,.049,.057]],9)
    if(id===2)oval(elbow,0x99adae,.048,-.348,0,.009,.029,.031,8,4)
  }
}

function limbs(g,p,id,reading){
  const {near,shape,tube}=g
  const [skin,shirt,trim,pants,,shoe,,look]=cast[id]
  const bike=!!p.frame
  for(const s of sides){
    const hand=p['hand'+s]
    trousers(g,p,id,s,pants)
    footwear(g,p,id,s,shoe)
    sleeves(g,p,id,s,skin,shirt,trim)
    // The palm faces inward. Four staggered knuckles curl against the
    // palm, with the thumb opening towards the direction of travel.
    const hold=bike||look==='books'&&s<0||id===1&&s>0
    shape(hand,skin,[[-.155,.022,.051,.007,skin,-.009*s],[-.128,.032,.071,.005],
      [-.077,.037,.07,.006],[-.011,.039,.05,0],[.024,.035,.043,0]],9,.78)
    if(reading){
      // The desk supports the pads. Open the curl and lay the four
      // fingers on a common plane, retaining their staggered lengths.
      for(let j=0;j<4;j++){
        const z=(j-1.55)*.032,reach=[.216,.239,.254,.245][j]
        const pad=.06823-.12*reach
        tube(hand,skin,[[0,-.116,z,.017],[-.007*s,-.159,z*1.04,.016],
          [-.024*s,.043-reach,z*1.09,.014],[-pad*s,.019-reach,z*1.11,.013],
          [-pad*s,-reach,z*1.13,.012],[-pad*s,-reach-.007,z*1.14,.008],
          [-pad*s,-reach-.01,z*1.14,0]],.016)
      }
      tube(hand,skin,[[-.009*s,-.044,.03,.033],[-.029*s,-.079,.061,.024],
        [-.046*s,-.12,.081,.018],[-.0504*s,-.146,.084,.014],
        [-.05*s,-.154,.084,.009],[-.05*s,-.159,.084,0]],.023)
      continue
    }
    if(near){
      for(let j=0;j<4;j++){
        const reach=[.085,.115,.128,.119][j]
        const z=-.045+.032*j
        const r=j===0?.014:.016
        const curl=hold?.086:.037+.008*sin(j*2)
        tube(hand,skin,[[.006*s,-.118,z,r],[.002*s,-.166,z*1.11,r],
          [-s*curl*.41,-.149-.67*reach,z*1.19,r*.91],
          [-s*curl,-.129-reach+(hold?.061:0),z*1.18,r*.79],
          [-s*(curl+.009),-.137-reach+(hold?.061:0),z*1.16,.002]],r,6)
      }
    }else{
      tube(hand,skin,[[0,-.122,.002,.049],[-.019*s,-.194,.005,.039],[-.054*s,-.239,.007,.008]],.036)
    }
    tube(hand,skin,[[-.009*s,-.044,.03,.033],[-.029*s,-.079,.061,.024],
      [-.054*s,-.119,.079,.019],[-.066*s,-.151,.073,.005]],.023)
    if(id===1&&s>0){
      // A kulhad resting in the crook of the fingers.
      const cup=g.loft()
      for(const [z,r,c] of [[-.107,0,0x92442d],[-.104,.047,0xb95a36],[-.074,.061,0xb95732],
        [.046,.069,0xc65a32],[.056,.073,0xe48850],[.067,.077,0xcf6939],
        [.068,.069,0xf2a369],[.054,.067,0x9c3e25],[.051,.067,0x80351a],[.051,0,0x8c421e]]){
        cup(hand,c,ring(near?12:7,a=>[-.073+r*cos(a),-.143+r*sin(a),z]))
      }
    }
  }
}

function bicycle(g,p) {
  const {near,oval,tube,block}=g
  const {frame,crank}=p
  const red = 0xe84f32, steel = 0xcbdbce, tyre = 0x282839
  for (const s of sides) {
    const wheel=p['wheel'+s]
    for (const [r,w,c] of [[.464,.046,tyre],[.426,.018,steel]]) {
      if(!near&&r<.46)continue
      const loop = ring(near?28:16,a=>[0,cos(a)*r,sin(a)*r])
      tube(wheel,c,[...loop,loop[0]],w,6)
    }
    for (let i=0; i<(near?12:6); i++) {
      const angle = i*tau/(near?12:6)
      tube(wheel,steel,[[.041*cos(PI*i),0,0],[0,.432*cos(angle),.432*sin(angle)]],.006,3)
    }
    tube(wheel,tyre,[[-.093,0,0],[.093,0,0]],.045)
    block(wheel,gold,0,.352,0,.028,.092,.05)
    tube(frame,red,[[.073*s,.51,.86],[.056*s,1.067,.669],[.01*s,1.364,.621]],.032)
    tube(frame,red,[[.071*s,.516,-.86],[.042*s,1.102,-.248]],.026)
    tube(frame,red,[[.073*s,.51,-.86],[.044*s,.514,-.116]],.026)
    tube(frame,ink,[[.27*s,1.7,.488],[.44*s,1.7,.488]],.038)
    tube(crank,steel,[[.097*s,0,0],[.097*s,.246*s,0],[.22*s,.246*s,0]],.023)
    block(crank,ink,.178*s,.246*s,0,.131,.036,.045)
    tube(frame,ink,[[.108,.526+.124*s,-.107],[.108,.505+.058*s,-.856]],.011)
  }
  tube(frame,red,[[0,1.188,-.272],[0,.512,-.122],[0,1.161,.654]],.048)
  tube(frame,red,[[0,1.113,-.244],[0,1.294,.628]],.039)
  tube(frame,steel,[[0,1.14,-.263],[0,1.302,-.317]],.039)
  tube(frame,steel,[[0,1.275,.621],[0,1.593,.568],[0,1.654,.54]],.035)
  tube(frame,steel,[[-.4,1.7,.488],[-.146,1.697,.51],[0,1.656,.537],[.146,1.697,.51],[.4,1.7,.488]],.025)
  oval(frame,ink,0,1.30,-.322,.151,.064,.233)
  oval(frame,paper,0,1.337,.696,.083,.085,.064)
  oval(frame,red,0,1.093,-.33,.049,.042,.05)
  tube(crank,ink,[[-.115,0,0],[.115,0,0]],.114,14)
  tube(crank,steel,[[.111,0,0],[.123,0,0]],.087,14)
}

// A blank, unbranded phone. It shares the student's draw call and wrist.
function handset(g,hand){
  const x=-.09,y=-.17,z=-.026
  const rows=[[-.135,.054,.009],[-.131,.061,.014],[-.12,.065,.014],
    [.12,.065,.014],[.131,.061,.014],[.135,.054,.009],[.135,0,0]]
  g.shape(hand,0x17424b,rows.map(([v,w,d])=>[y+v,w,d,z,undefined,x]),10,.2)
  g.block(hand,0x23313e,x,y,z+.014,.113,.244,.002)
  if(g.near){
    for(const v of [-.106,-.072]){
      g.oval(hand,ink,x-.035,y+v,z-.015,.016,.016,.006,9,4)
      g.oval(hand,0x689599,x-.038,y+v+.003,z-.02,.007,.007,.002,7,4)
    }
  }
}

// Visitors and walkers with the same outfit have the same bind pose.
// Only the bones and their motion belong to an individual student.
// Solve the wrist in a seated guest’s frame with the elbow pointing out.
const down=new V(0,-1,0)
export function guideHand(body,arm,elbow,hand){
  const delta=new V(),upper=new V(),lower=new V()
  const qa=new T.Quaternion(),qb=new T.Quaternion()
  const a=-elbow.position.y,b=-hand.position.y,side=Math.sign(arm.position.x)
  return (wrist,rotation)=>{
    delta.copy(arm.position).applyQuaternion(body.quaternion).add(body.position)
    delta.subVectors(wrist,delta)
    const d=clamp(delta.length(),.0001,a+b-.0001),l=(a*a-b*b+d*d)/(2*d)
    delta.normalize()
    upper.set(.43*side,-1,-.23)
    upper.addScaledVector(delta,-upper.dot(delta)).setLength(Math.sqrt(max(0,a*a-l*l))).addScaledVector(delta,l)
    lower.copy(delta).multiplyScalar(d).sub(upper)
    qa.setFromUnitVectors(down,upper.normalize())
    qb.setFromUnitVectors(down,lower.normalize())
    arm.quaternion.copy(body.quaternion).invert().multiply(qa)
    elbow.quaternion.copy(qa).invert().multiply(qb)
    hand.quaternion.copy(qb).invert().multiply(rotation)
  }
}

const widths=[.238,.283,.25,.277,.249,.277,.287,.236]
const outfits=[]
export function studentFigure(id,pose){
  const shoulder=widths[id],hip=(id===0||id===7)?.125:.119
  const reading=pose==='read',seated=reading||pose==='sit'||pose==='lawn'
  // The cyclist also walks to class, without helmet or bike.
  const onFoot=id===3&&pose==='pedestrian'
  const bike=id===3&&!onFoot
  const {joints,part,bone}=skeleton(shoulder,hip)
  if(bike){
    bone('frame')
    bone('crank')
    for(const s of sides)bone('wheel'+s)
  }
  function build(near){
    const g=pattern(near)
    portrait(g,part,id)
    hairstyle(g,part,id)
    clothes(g,part,id,shoulder,seated)
    limbs(g,part,id,reading)
    if(pose==='phone')handset(g,part.hand1)
    if(bike)bicycle(g,part)
    return g.finish()
  }
  // Swapping only the geometry avoids an extra skeleton, draw or animation
  // for the distant silhouette. Hysteresis keeps the threshold quiet.
  // Seated guests leave their bags and textbooks out of the way of the chair.
  const needsSeat=seated&&(cast[id][4]!==0||cast[id][7]==='books')
  const variant=onFoot?4:pose==='phone'?3:reading?1:needsSeat?2:0
  const {near,far}=outfits[id+variant*cast.length]??={near:build(true),far:build(false)}
  const mesh=new T.SkinnedMesh(far,fabric)
  for(const b of joints)if(!b.parent)mesh.add(b)
  mesh.name='Student '+(id+1)
  mesh.bind(new T.Skeleton(joints))
  mesh.boundingSphere=new T.Sphere(new V(0,1.41,0),bike?2.01:1.76)
  mesh.receiveShadow=true
  return {part,mesh,near,far,hip,scale:cast[id][8],stride:cast[id][9]}
}

export function student(parent,id,lane,paired,listener={}){
  const [,,,,,,,look,scale,stride]=cast[id]
  const bike=look==='cycle',books=look==='books'
  // Keep the two long-hair rigs in step with the class cast and Unity.
  const secondary=hasHairMotion(id)
  const {mesh,part:p,near,far,hip}=studentFigure(id)
  mesh.scale.setScalar(scale)
  parent.add(mesh)
  let heading,avoid=0,attention=0,crouch=0,watchTime=0,pivot=0
  const side=Math.sign(lane)
  return function update(t,dt,player,route,shadows){
    const {x,z,ux,uz,yaw,distance,speed,watch}=route
    if(route.reset){
      heading=undefined
      avoid=attention=crouch=watchTime=pivot=0
    }
    const lateral=(player.x-x)*uz-(player.z-z)*ux
    const forward=(player.x-x)*ux+(player.z-z)*uz
    const otherSide=-side*cos(yaw-atan2(ux,uz))
    const yieldSpace=ease((4.9-abs(forward))*.41)*ease((1.62-abs(lateral-lane))*1.1)
    const target=bike?0:side*yieldSpace*(paired?.33:.72)
    avoid=mix(avoid,target,1-exp(-dt*4.1))
    const time=t+1.76*id
    const offset=lane+avoid+.084*sin(t*.78+id)
    const stagger=paired?side*(.185+.128*sin(t*.39+id)):.0
    const pos=mesh.position
    pos.set(x+uz*offset+ux*stagger,.009,z-ux*offset+uz*stagger)
    // Gameplay follows the same feet as the rendered pedestrian, including
    // the spacing between companions and sideways steps around the cat.
    listener.x=pos.x
    listener.y=pos.y
    listener.z=pos.z
    const dx=player.x-pos.x,dz=player.z-pos.z,range=hypot(dx,dz)
    mesh.visible=range<89
    if(!mesh.visible){
      heading=undefined
      listener.attention=attention=crouch=watchTime=pivot=0
      return
    }
    mesh.castShadow=range<30
    if(range<18)mesh.geometry=near
    else if(range>21)mesh.geometry=far
    const focus=atan2(dx,dz)
    const catNearby=watch*ease((10-range)/3)
    attention=mix(attention,catNearby,1-exp(-dt*5.6))
    listener.attention=attention
    watchTime=attention>.1?watchTime+dt:0
    const greet=bike||id===1||id===5?0:attention*ease((5.85-range)*.54)*(books?.46:1)
    crouch=mix(crouch,greet,1-exp(-dt*4.5))
    const facing=turn(yaw+.42*otherSide*(route.chat||0),focus,bike?0:attention*.93)
    const previous=heading??yaw
    heading=turn(previous,facing,1-exp(-dt*8))
    const rotation=abs(heading-previous)
    if(!bike)pivot+=rotation
    const turning=bike?0:ease(rotation/max(.001,dt)*.53)*(1-speed)
    mesh.rotation.y=heading
    const lookAt=clamp(turn(heading,focus,1)-heading,-.96,.96)
    // A question and a reply. The speaker turns first, the listener
    // follows, and only one of the pair gestures at any one time.
    const talk=paired?ease((sin(.94*t+id*.18)+.32)*1.54)*(1-attention):0
    const reply=paired?ease((side*cos(.94*t+.62)+.06)*2.8)*talk:0
    const glance=paired?otherSide*talk:0
    const cycle=distance/(scale*stride)+id*.413
    const gait=tau*cycle
    const travel=bike?0:speed
    const pedalling=distance/scale*1.46
    const breathe=.005*sin(time*2.87)
    const sway=.031*travel*sin(gait+.07)+breathe
    const tilt=bike?.505:.049+.016*travel*sin(2*gait)+.51*crouch+.088*attention
    const hipY=bike?1.445:1.406-.041*travel*(1+cos(2*gait-.49))-.708*crouch
    const hipZ=bike?-.322:-.298*crouch
    const shoulderTurn=bike?0:.097*travel*cos(gait-.15)+.132*glance
    p.body.position.set(sway,hipY,hipZ)
    p.body.rotation.set(tilt,shoulderTurn,-sway*.81+.017*glance,'YXZ')
    p.hem.rotation.set(-tilt-(secondary?.575:0)*crouch,-shoulderTurn*1.33,.63*sway)
    p.hem.position.set(0,(secondary?.105:.127)*crouch,(secondary?.043:.01)*travel-(secondary?.145:0)*crouch)
    p.hem.scale.set(1+.121*crouch,1,1+(secondary?.165:.046)*travel*(.5+.5*abs(cos(gait)))+.43*crouch)
    const lookDown=atan2(hipY+1.135-(player.y||0)-CAT_SCALE*1.08,max(.51,range))
    const nod=.041*sin(2.3*time)+.052*reply*sin(time*5.8)
    p.head.position.y=1.163+breathe*.76
    p.head.rotation.set(-tilt*.935+attention*clamp(lookDown,-.32,.824)+nod+.021,
      mix(.115*sin(time*.77)+glance*.592,lookAt,attention)-.69*shoulderTurn,
      .031*sin(time*1.49)+.12*attention+.05*reply,'YXZ')
    studentExpression(p,id,1-.961*max(0,sin(time*1.78))**263,.68*attention)
    if(secondary){
      p.plait.rotation.set(.126+.095*travel*sin(2*gait)+.177*crouch,
        -.61*p.head.rotation.y,.19*sin(gait-.45)*travel+.092*sin(time))
    }
    if(bike){
      p.crank.position.set(0,.514,-.116)
      p.crank.rotation.x=pedalling
    }
    for(const s of sides){
      const leg=p['thigh'+s],calf=p['calf'+s],foot=p['shoe'+s]
      const upper=p['arm'+s],lower=p['elbow'+s],hand=p['hand'+s]
      const step=(cycle+(s===1?0:.5))%1
      // The sole stays planted through 58% of a cycle. Continue the
      // ground velocity through toe-off and heel strike, with the knee
      // leading the airborne shoe. Raise the ankle around each pivot.
      const swing=clamp((step-.58)/.42)
      const heel=1-ease(step/.135)
      const toe=ease((step-.425)/.21)*(1-ease((step-.65)/.283))
      const toeAngle=travel*(.49*toe-.195*heel-.196*ease((step-.89)/.11))
      const reach=stride*(.265-step+ease(swing))
      const pivotStep=.118*turning*max(0,s*sin(pivot*3.2))
      const lift=travel*(.131*toe+.023*heel+.155*sin(PI*swing)**2+.025*ease((step-.89)/.11))+pivotStep
      const az=bike?-.205+s*.246*sin(pedalling):travel*reach+.183*s*crouch
      const ay=bike?.619+s*.246*cos(pedalling):.087+lift
      const ax=s*(bike?.173:hip+.067*crouch)
      const hx=s*(bike?.173:hip)+sway
      const hz=hipZ+.032*s*travel*cos(gait)
      const dy=hipY-ay,forwardStep=az-hz
      const angle=atan2(forwardStep,dy)
      const flex=Math.acos(clamp(hypot(dy,forwardStep)/1.33))
      const roll=(ax-hx)*.76
      leg.position.set(hx,hipY,hz)
      leg.rotation.set(-angle-flex,0,roll,'ZXY')
      calf.position.set(mix(ax,hx,.5),hipY-.665*cos(angle+flex),hz+.665*sin(angle+flex))
      calf.rotation.set(flex-angle,0,roll,'ZXY')
      foot.position.set(ax,ay,az)
      foot.rotation.set(toeAngle,bike?0:s*(.08+.19*crouch),0)
      const book=books&&s<0,cup=id===1&&s>0
      const beat=s*travel*cos(gait-.216)
      const wave=s===Math.sign(otherSide)?reply:0
      const reaching=crouch*(s===1?.445:.095)
      const pat=sin(watchTime*5.5)*reaching
      let arm=.302*beat+.114-.68*crouch-.375*wave
      let elbow=-.328+.111*beat-.092*crouch-reaching+.226*pat-.72*wave
      let spread=s*(.139+.025*sin(time*2.31)+.172*wave+.126*crouch)
      let cross=-s*(.121+wave*.465)
      let wrist=-.012-.092*beat-.237*wave+.43*reaching
      if(book){
        arm=-.523;elbow=-.092;spread=-.095;cross=1.029;wrist=.33
      }else if(cup){
        arm=-.079+.027*beat;elbow=-1.384-.042*beat;spread=.149;cross=-.16
        wrist=-PI*.5-arm-elbow-tilt
      }else if((id===1||id===5)&&s<0){
        // The standing companion gives a short wave with the free hand.
        const hello=attention*ease((watchTime-.24)*3.6)*(1-ease((watchTime-1.28)*2.41))
        arm=mix(arm,-.749,hello)
        elbow=mix(elbow,-1.85,hello)
        spread=mix(spread,-.54,hello)
        cross=mix(cross,-.29+.32*sin(watchTime*9),hello)
        wrist-=.31*hello
      }else if(bike){
        arm=-.289;elbow=-1.735;spread=s*.13;cross=s*.016;wrist=-.112
        p['wheel'+s].position.set(0,.51,s*.86)
        p['wheel'+s].rotation.x=distance/scale/.51
      }
      upper.rotation.set(arm,0,spread)
      lower.rotation.set(elbow,0,cross)
      hand.rotation.set(wrist,book?.43:s*(.094+.376*wave),-.065*s)
      if(range<13&&!bike&&lift<.063){
        const fx=ax*scale,fz=(az+.071)*scale
        shadows.add(pos.x+cos(heading)*fx+sin(heading)*fz,.016,
          pos.z-sin(heading)*fx+cos(heading)*fz,heading+foot.rotation.y,.135,.314)
      }
    }
    if(range<47)shadows.add(pos.x,.013,pos.z,heading,(bike?.392:.497)*scale,(bike?1.51:.627)*scale)
  }
}

// Interior guests reuse the street cast. Hips move independently of feet
// so sitting, leaning to see a cat and shifting in a chair can overlap.
export function indoorGuest(parent,x,z,yaw,variant,pose,y){
  const id=variant===3?7:variant%cast.length
  const {mesh,part:p,near,far,hip}=studentFigure(id,pose)
  const seated=pose!=='stand'
  const scale=cast[id][8]
  const phase=(x*3.3+z*1.5+id)%tau
  const legY=seated?.746/scale:1.41,bend=seated?-1.56:0
  mesh.position.set(x,y,z)
  mesh.scale.setScalar(scale)
  mesh.rotation.y=yaw
  mesh.castShadow=true
  mesh.name=(seated?'Seated reader ':'Guest ')+(id+1)
  parent.add(mesh)
  let attention=0,gesture=0,last=0,lift=0,carry=0
  const reply={glance:-2,blink:-2,trust:-2}
  function replyToCat(id){
    if(id==='glance')carry=lift
    reply[id]=last
  }
  mesh.userData.gesture=v=>gesture=clamp(v)
  function update(time,dt,cat,camera){
    const t=time+phase
    const dx=cat.x-x,dz=cat.z-z,d=hypot(dx,dz)
    const angle=turn(yaw,atan2(dx,dz),1)-yaw
    const notice=ease((4.9-d)/2.75)*ease((1.98-abs(angle))/.63)
    attention=mix(attention,notice,1-exp(-dt*3.76))
    mesh.geometry=d<12?near:far
    const breath=.009*sin(t*2.37)
    const sway=seated?.025*cos(t*.51):.042*cos(t*.57)
    const tilt=(seated?.124:.03)+breath+.091*attention+.084*gesture
    p.body.position.set(sway,legY+breath,seated?-.069:0)
    p.body.rotation.set(tilt,.13*angle*attention+.024*sin(.9*t),-.64*sway,'YXZ')
    p.hem.rotation.set(-tilt-(seated?.82:0),0,.32*sway)
    p.hem.position.set(0,seated?.122:0,seated?-.157:0)
    p.hem.scale.z=seated?1.47:1
    p.head.rotation.set(-tilt+.105+(seated?.133:0)+.062*sin(t*.96)+attention*(.31+(seated?0:.137)),
      .11*sin(.763*t)+attention*clamp(angle*.69,-.842,.842),.024*sin(t*1.45)-.12*attention,'YXZ')
    studentExpression(p,id,1-.932*max(0,sin(t*1.624))**238,.6*attention)
    if(hasHairMotion(id))p.plait.rotation.x=.162-.1*attention
    // Layer the acknowledgement over the existing gaze. Desk hands stay
    // planted and each room keeps control of its own arm gestures.
    if(time<last)reply.glance=reply.blink=reply.trust=-2
    last=time
    const a=time-reply.glance,b=time-reply.blink,c=time-reply.trust
    lift=mix(carry,1,ease(a/.17))*ease((1.21-a)/.8)
    if(lift||b<1.24||c<1.64){
      const nod=ease(b/.48)*ease((1.24-b)/.61)
      const tilt=ease(c/.4)*ease((1.64-c)/.72)
      p.head.rotateY((1-attention)*clamp(angle,-.83,.83)*lift)
      p.head.rotateX((seated?-.47:.27)*lift+.16*nod+.102*tilt)
      p.head.rotateZ(.155*lift+.205*tilt)
      const shut=ease((b-.13)/.32)*ease((1.15-b)/.46)
      p.eyes.scale.y=mix(p.eyes.scale.y,.98,lift)*(1-.94*shut)*(1-.42*tilt)
    }
    for(const s of sides){
      const ax=hip*s,lean=seated?.096*s:0
      const thigh=p['thigh'+s],calf=p['calf'+s],foot=p['shoe'+s]
      thigh.position.set(ax+sway,legY,seated?-.064:0)
      thigh.rotation.set(bend,0,lean,'ZXY')
      calf.position.set(ax+lean,seated?.735:.75,seated?.584:0)
      calf.rotation.set(seated?-.068*s:0,0,.034*s)
      foot.position.set(ax+lean,.087,seated?.584+s*.046:0)
      foot.rotation.y=s*.104
      const arm=p['arm'+s],elbow=p['elbow'+s],hand=p['hand'+s]
      const part=s<0?gesture:0
      arm.rotation.set((seated?-.875:.12)-part*.19,.072*s,s*(.132+.022*sin(.65*t)+part*.6))
      elbow.rotation.set((seated?-1.252:-.286)+breath+.031*cos(t*1.1)+part*.116,0,-s*(.137+.18*attention))
      hand.rotation.set(-.061,.12*s,.04*sin(t*.46))
      if(id===1&&s>0){
        arm.rotation.x=-.093;elbow.rotation.x=-1.286
        hand.rotation.x=-PI*.5-arm.rotation.x-elbow.rotation.x-tilt
      }
    }
    if(camera){
      const cx=camera.position.x-x,cz=camera.position.z-z
      mesh.visible=hypot(cx,cz)>.55||camera.position.y>y+2.85
    }
  }
  update(0,0,{x:100,z:100})
  return {mesh,update,replyToCat,get attention(){return attention}}
}
