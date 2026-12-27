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
  // Skin, top, accents, trousers, bag, shoes, hair, dress, scale, stride
  [0xc37b52,0xf2a429,0x117276,0xffe5b3,0x93412e,0xa95033,'braid','kurta',.966,1.94],
  [0x9c5b40,0x446492,0xffebc9,0xb78055,0x354c44,0x304450,'waves','shirt',1.054,2.07],
  [0xd38a60,0xc24f54,0xffedcd,0x355876,0,0xf3dbb8,'curls','books',1.006,1.96],
  [0xb06b4c,0x228c7f,0xfee6aa,0x31374b,0xae6031,0xf8e8ba,'crop','cycle',1.03,2],
  [0x995739,0xac8cce,0xffe8e0,0x413851,0x43577b,0xf2e4bf,'bun','hoodie',.944,1.89],
  [0xe3a578,0xcf5935,0x263a55,0xd7b280,0xe7c490,0x923e33,'part','rugby',1.016,2.13],
  [0x9f6343,0x812f46,0xf4bd5a,0x42475c,0,0x48332d,'wrap','books',1.057,1.99],
  [0xd9906a,0x18847e,0xffb332,0xffdeb5,0x7c3241,0x834037,'pony','kurta',.95,1.985]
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

function portrait(g,p,id){
  const {near,shape,oval,tube,panel}=g
  const [skin,,trim,,,,style]=cast[id]
  const {body,head,eyes}=p
  const specs=id===1||id===2||id===6
  const beard=id===1||id===5||id===6
  const jaw=beard?.107:.089
  const lips=shade(skin,.57),hair=style==='curls'?0x432228:0x251c26
  const neck=beard?.089:.074
  shape(body,shade(skin,.84),[[.784,.116,.102],[.901,neck,neck,.005],[1.058,neck,.085,.027]])
  shape(head,skin,[
    [-.208,0,0,.091,lips],[-.195,.054,.071,.073,shade(skin,.91)],
    [-.154,jaw,.129,.03],[-.087,.139,.162,.007],[-.053,.149,.169,0],
    [.015,.148,.166,-.002],[.08,.153,.168,-.002],[.145,.135,.15,-.007],
    [.203,.095,.102,-.011],[.223,0,0]
  ],near?20:9,.925)
  for(const s of sides){
    oval(head,skin,.147*s,-.042,-.004,.034,.053,.028)
    if(near){
      oval(head,shade(skin,.73),.162*s,-.043,.017,.014,.027,.009,7,4)
      if(!beard&&id!==3){
        oval(head,gold,.161*s,-.086,.009,.013,.015,.011,7,4)
        if(id===0||id===7){
          tube(head,gold,[[.161*s,-.085,.009],[.163*s,-.13,.009]],.004,4)
          oval(head,gold,.163*s,-.127,.009,.019,.018,.016)
          oval(head,trim,.163*s,-.148,.009,.011,.012,.009)
        }
      }
    }
  }
  if(beard){
    const row=g.loft()
    const thick=id===6?.043:id===1?.019:.008
    for(const [w,d,y,z,curve] of [[0,0,-.212-thick,.089,0],[.077,.101,-.191-thick,.067,0],
      [.124,.143,-.155,.028,.006],[.144,.161,-.117,.014,.037],[.156,.167,-.056,.008,.089]]){
      row(head,hair,ring(near?24:10,a=>{
        const line=curve*max(0,cos(a))**3
        return [w*sin(a),y-line,z+d*cos(a)]
      }))
    }
    if(near)for(const s of sides)tube(head,hair,[[0,-.103,.169,.008],[.029*s,-.105,.168,.012],
      [.055*s,-.119,.159,.009],[.067*s,-.139,.149,.001]],.007)
  }
  if(!near){
    for(const s of sides)oval(eyes,ink,s*.061,.002,.159,.021,.016,.011,5)
    tube(head,lips,[[-.034,-.121,.166],[.034,-.121,.166]],.005,3)
    return
  }
  // The eye accents follow the curve of the cheek instead of sitting
  // on a flat card. The whole eye closes around the eyelid pivot.
  for(const s of sides){
    const arc=(u,y,h=0)=>[s*(.062+u),y+.064*u,.1585-.405*u-3.94*u*u+h]
    panel(eyes,0xffdfbc,[
      [arc(-.038,.001),arc(-.038,.001)],
      [arc(-.021,-.009),arc(-.021,.011)],
      [arc(.0,-.012),arc(.0,.015)],
      [arc(.023,-.009),arc(.023,.012)],
      [arc(.04,.003),arc(.04,.003)]
    ])
    oval(eyes,0x351d20,s*.061,.001,.158,.017,.019,.009,9)
    oval(eyes,0x1d1520,s*.060,.003,.163,.012,.015,.007,8,4)
    oval(eyes,paper,s*.055,.009,.169,.0044,.0045,.0038,6,4)
    tube(eyes,ink,[[...arc(-.037,.001,.002),.002],[...arc(-.023,.012,.004),.004],
      [...arc(.002,.017,.003),.0055],[...arc(.023,.013,.003),.005],[...arc(.044,.004,.001),.0005]],.004,5)
    tube(head,hair,curved([[.023*s,.044,.167,.003],[.048*s,.049,.164,beard?.009:.006],
      [.08*s,.049,.15,.006],[.11*s,.039,.123,.001]]),.006)
    if(specs){
      const loop=ring(20,a=>[s*(.066+.058*cos(a)),.047*sin(a)-.001,.193-.012*cos(a)])
      tube(head,id===1?0x352829:0x704531,[...loop,loop[0]],.005,5)
      tube(head,ink,[[.124*s,.012,.181],[.152*s,.019,.033],[.159*s,.012,-.024]],.005,4)
      tube(head,0xc59767,loop.slice(1,5),.0052,5)
    }
  }
  if(specs)tube(head,ink,[[-.014,.009,.207],[.014,.009,.207]],.005)
  shape(head,skin,[[-.083,.014,.015,.168,lips],[-.069,.027,.021,.177],[-.056,.022,.026,.18],
    [-.008,.014,.013,.164],[.035,.009,.009,.16]],9)
  tube(head,beard?0x5a2c2d:0x923d3e,[[-.054,-.113,.155,.002],[-.033,-.12,.167,.004],
    [0,-.122,.169,.005],[.029,-.119,.166,.004],[.052,-.111,.156,.001]],.004,5)
  if(!beard)oval(head,0xc46055,0,-.128,.165,.027,.006,.005,8,4)
  if(id===0||id===7)oval(head,0xa42628,0,.066,.167,.008,.008,.004,7,4)
}

function hairstyle(g,p,id){
  const {near,shape,oval,tube,loft}=g
  const {head,plait}=p
  const [,,trim,,,,style]=cast[id]
  const hair=[0x291d27,0x201c28,0x42212a,0x271e22,0x2d1c29,0x39232a,0x241b27,0x301e2b][id]
  const light=id===2?0x603039:0x46303a
  const tied=style==='braid'||style==='bun'||style==='pony'
  const row=loft()
  for(const [w,y,d,v] of [[.13,-.016,.143,1],[.16,.006,.18,1],[.17,.085,.189,.6],
    [.155,.152,.173,.31],[.113,.208,.13,.1],[.037,.237,.045,0],[0,.239,0,0]]){
    row(head,hair,ring(near?22:10,a=>{
      const fr=max(0,cos(a))
      const hairline=.124*fr**1.8-.127*max(0,-cos(a))-.022*abs(sin(a))+.014*sin(4*a)
      return [w*sin(a),y+v*hairline,d*cos(a)-.007]
    }))
  }
  if(style==='wrap'){
    const blue=0x294564
    shape(head,blue,[[.065,.153,.171],[.131,.194,.211],[.236,.176,.196],[.281,.121,.136],[.29,0]],14)
    for(let i=0;i<(near?6:3);i++){
      const sign=i%2?-1:1
      const q=[]
      for(let j=0;j<=14;j++){
        const a=(j/14-.14)*PI
        q.push([sign*(.186-i*.002)*sin(a),.109+i*.021+.049*sin(a),(.199-i*.002)*cos(a),.03-.001*i])
      }
      tube(head,i%2?blue:0x34587b,q,.031)
    }
    return
  }
  if(style==='crop'&&p.frame){
    shape(head,0x3a4254,[[.026,.178,.204,-.021],[.089,.193,.233,-.015],
      [.19,.163,.218,-.019],[.244,.114,.149,-.012],[.26,0]],14)
    shape(head,trim,[[.05,.187,.222,-.016],[.076,.195,.233,-.015]],14)
    if(near)for(const s of sides){
      tube(head,ink,[[.175*s,.071,.063],[.164*s,-.061,.034],[.089*s,-.179,.018],[0,-.203,.01]],.01)
      for(let i=0;i<2;i++)tube(head,ink,[[s*(.054+i*.071),.175-i*.027,.173],
        [s*(.069+i*.072),.224-i*.054,.113],[s*(.073+i*.081),.251-i*.078,-.015],
        [s*(.069+i*.072),.206-i*.054,-.161]],.014,5)
    }
    return
  }
  if(style==='curls'){
    oval(head,hair,0,-.12,-.119,.213,.284,.139,12,7)
    for(let i=0;i<(near?16:8);i++){
      const a=tau*i/(near?16:8)
      const long=.21-.2*cos(a)
      const top=.115+.112*cos(a)+.025*sin(5*a)
      const lock=[]
      for(let j=0;j<=(near?10:4);j++){
        const u=j/(near?10:4),wobble=u*13+a*3
        lock.push([(.142+.057*u)*sin(a)+.023*cos(wobble),top-u*long,
          (.158-.063*u)*cos(a)+.027*sin(wobble)-.019,.064-.034*u])
      }
      tube(head,i%3?hair:0x51272e,lock,.054,near?6:4)
      oval(head,hair,.138*sin(a),top,.136*cos(a),.065,.065,.063,7,4)
    }
    return
  }
  if(!tied){
    const part=style==='part',s=part?-1:1
    // The fringe peels back in unequal curved locks, with a fine highlight.
    for(let i=0;i<(near?7:4);i++){
      const k=(near?i:i*1.8)*.015
      const path=[[-s*.114,.123,.088,.027],[-s*.097,.162+k,.126-k,.055],
        [-s*.051,.174+k,.172-k*1.4,.054],[s*.021,.162+k,.167-k*1.52,.056],
        [s*.093,.118+k,.141-k*1.55,.05],[s*.153,.075+k,.064-k*1.6,.025],
        [s*.151,.018+k,.038-k*1.5,.001]]
      for(let j=0;j<path.length;j++){
        path[j][1]-=.18*k
        if(!part)path[j][1]+=.014*sin(j*2.62+i*.38)
      }
      tube(head,i%2?hair:0x30222b,near?curved(path):path,.054,near?8:5)
      if(near&&i%2)tube(head,light,curved(path.map(([x,y,z,r])=>[x,y+r*.695,z+r*.69])),.0024,4)
    }
    if(near)for(const s of sides){
      tube(head,hair,[[.13*s,.151,.052,.043],[.151*s,.068,.039,.029],[.147*s,-.035,.046,.01]],.024)
    }
    return
  }
  for(const s of sides){
    const path=[[.008*s,.19,.119,.038],[.067*s,.174,.139,.05],[.122*s,.137,.105,.05],
      [.152*s,.089,.059,.041],[.155*s,.066,-.043,.041],[.127*s,.022,-.11,.05],[.025*s,-.02,-.175,.069]]
    tube(head,hair,near?curved(path):path,.038,near?9:5)
    if(near){
      tube(head,light,path.map(([x,y,z,r])=>[x+s*r*.6,y+r*.6,z+r*.53]),.0024,4)
      tube(head,hair,[[.133*s,.132,.103,.022],[.158*s,.061,.062,.013],
        [.148*s,.005,.068,.008],[.151*s,-.069,.089,.003],[.135*s,-.114,.073,.0003]],.013)
    }
  }
  if(style==='bun'){
    oval(head,0xa64a45,0,.183,-.147,.107,.064,.074)
    oval(head,hair,0,.233,-.162,.107,.099,.108,12,7)
    if(near)for(let i=0;i<4;i++){
      const q=ring(14,a=>[.096*cos(a),.226+.08*sin(a),-.117-.03*i+.019*cos(a)])
      tube(head,i%2?hair:light,[...q,q[0]],.016)
    }
  }else{
    oval(head,hair,0,-.065,-.13,.141,.114,.091)
    oval(plait,trim,0,-.021,-.055,.069,.025,.062)
    if(style==='braid'){
      for(let i=0;i<3;i++){
        const path=[]
        for(let j=0;j<=(near?22:11);j++){
          const f=j/(near?22:11),a=f*15+tau*i/3
          path.push([.034*cos(a)*(1-.43*f),-.05-.586*f,-.074-.081*f+.024*sin(a),.042-.018*f])
        }
        tube(plait,i%2?hair:0x3e2830,path,.035)
      }
      oval(plait,0xb04435,0,-.634,-.151,.053,.02,.043)
      tube(plait,hair,[[0,-.64,-.15,.026],[.011,-.703,-.16,.042],[.02,-.75,-.155,.003]],.03)
    }else{
      tube(plait,hair,[[0,-.026,-.057,.061],[0,-.122,-.116,.098],[.012,-.287,-.111,.088],
        [.041,-.429,-.11,.071],[.019,-.546,-.14,.009]],.094,near?11:6)
    }
  }
}

function clothes(g,p,id,shoulder){
  const {shape,loft,near,oval,tube,panel,block}=g
  const {body,hem}=p
  const [,shirt,trim,pants,bag,,,look]=cast[id]
  const kurta=look==='kurta',hood=look==='hoodie',layers=look==='books'||look==='shirt'
  const broad=shoulder>.26
  const waist=kurta?.19:hood?.246:broad?.23:.207
  const chest=broad?.26:.242
  const bottom=kurta?-.292:look==='cycle'?.036:hood?-.066:-.078
  const rim=kurta?.315:.266
  const trimShade=shade(shirt,.81),shadecloth=shade(shirt,.94)
  shape(body,pants,[[-.154,.097,.113,.001],[-.096,.208,.154,-.012],
    [.057,.244,.174,-.012],[.142,.196,.131]],14)
  // A bound hem follows the hips while the shoulder yoke counter-rotates.
  const row=loft()
  const flutes=near?24:10
  function cut(b,y,w,d,z,c,depth=0){
    row(b,c,ring(flutes,(a,i)=>{
      const fold=1+depth*(sin(8*a-.28*y)+.48*sin(5*a+y*4))
      const seam=near&&depth>.013&&i%3===1?shade(c,.956):c
      const profile=x=>b===hem?Math.sign(x)*abs(x)**.77:x
      return [profile(sin(a))*w*fold,y+.022*depth*12*cos(4*a+y*4),z+profile(cos(a))*d*fold,seam]
    }))
  }
  cut(hem,bottom+.011,rim-.015,kurta?.293:.184,0,shade(shirt,.52))
  cut(hem,bottom,rim,kurta?.305:.209,0,kurta?trim:trimShade,.034)
  cut(hem,bottom+.027,rim-.001,kurta?.303:.208,0,kurta?trim:shirt,.034)
  if(kurta)cut(hem,bottom+.049,rim-.003,.298,0,shirt,.034)
  cut(body,.104,.259,.194,0,shirt,.026)
  if(near)cut(body,.151,.246,.182,0,shadecloth,.037)
  cut(body,.328,waist,.146,0,shirt,.017)
  if(look==='rugby'||look==='cycle'){
    const stripe=look==='rugby'?trim:0x23716a
    for(const [dy,c] of [[.431,shirt],[.439,trim],[.47,trim],[.484,paper],[.573,paper],[.59,stripe],[.69,stripe],[.708,shirt]]){
      cut(body,dy,mix(waist,chest,ease((dy-.32)*3)),.16,.012,c)
    }
  }else{
    cut(body,.548,chest,.176,.015,shirt,.008)
    cut(body,.701,chest,.158,.009,shirt)
  }
  cut(body,.758,shoulder+.009,.134,0,shirt)
  cut(body,.802,shoulder-.001,.122,0,shirt)
  cut(body,.865,.153,.113,0,shirt)
  cut(body,.912,.09,.089,0,trimShade)
  if(kurta){
    // Two woven selvedges follow the fabric over the shoulder. The loose
    // end follows the hem, separate from the fixed cowl at the neck.
    const drape=loft()
    const stripe=shade(trim,.78)
    for(const path of [
      [-.138,.706,-.163],[-.152,.873,-.06],[-.154,.898,.045],[-.146,.799,.129],
      [-.101,.686,.182],[-.029,.648,.203],[.084,.677,.187],[.143,.773,.135],
      [.161,.897,.05],[.148,.873,-.08],[.126,.633,-.18]
    ]){
      const [x,y,z]=path
      drape(body,trim,ring(near?12:7,(a,i)=>[x+.049*sin(a),y+.065*sin(a)*cos(x*8),
        z+.037*cos(a),i%4?trim:stripe]))
    }
    const loose=loft()
    for(const [x,y,z,b] of [[-.163,-.388,.281,hem],[-.158,-.331,.283,hem],
      [-.166,-.307,.277,hem],[-.152,.134,.189,hem],[-.128,.34,.143,body],
      [-.152,.544,.171,body],[-.153,.773,.12,body],[-.145,.891,.038,body]]){
      const edge=abs(y+.331)<.001
      loose(b,trim,ring(near?14:8,(a,i)=>[x+.069*sin(a),y,z+.029*cos(a)+.009*cos(a*4),
        edge||i===3||i===10?gold:i%3?trim:stripe]))
    }
    if(near){
      for(let i=0;i<5;i++){
        const x=-.216+i*.026
        tube(hem,trim,[[x,-.374,.28],[x-.007,-.44+.011*sin(i),.294,.002]],.005,4)
      }
      for(let j=0;j<5;j++)oval(body,gold,.002,.582-.046*j,.196-.007*j,.009,.009,.007,6,3)
      for(const s of sides)for(let i=0;i<7;i++){
        const a=s*(.089+i*.208)
        const x=.311*sin(a),z=.316*cos(a)
        panel(hem,shade(shirt,.82),[[[x,-.244,z],[x,-.244,z]],
          [[x-.013,-.224,z],[x+.013,-.224,z]],[[x,-.201,z],[x,-.201,z]]])
      }
    }
  }else if(layers){
    // Contrasting tee and turned-back collar beneath an open overshirt.
    const front=loft()
    const opening=[[bottom+.011,.083,.232],[.154,.072,.207],[.323,.073,.164],[.552,.08,.211],
      [.701,.092,.193],[.805,.111,.168],[.894,.104,.133]]
    for(const [y,w,z] of opening)front(y<0?hem:body,paper,[[-w,y,z-.008],[0,y,z],[w,y,z-.008]],false)
    for(const s of sides){
      tube(body,trimShade,opening.slice(1).map(([y,w,z])=>[s*w,y,z-.007]),.013,5)
      panel(body,shadecloth,[[[s*.11,.607,.207],[s*.111,.607,.208]],
        [[s*.149,.764,.177],[s*.067,.743,.199]],[[s*.125,.888,.121],[s*.078,.905,.123]]])
      if(near)tube(body,shirt,[[s*.103,.618,.196],[s*.154,.765,.151],[s*.121,.896,.08]],.005,4)
    }
    if(near)for(const [y,w,z] of opening.slice(1,5)){
      oval(body,0xd8a470,w,y,z+.004,.01,.01,.006,6,3)
    }
  }else if(hood){
    shape(body,shadecloth,[[.623,.098,.058,-.156],[.801,.226,.14,-.146],
      [.912,.211,.136,-.115],[.97,.13,.08,-.068],[.957,.053,.059,-.043]],14)
    shape(body,trimShade,[[.854,.156,.139],[.914,.154,.129],[.936,.107,.107]],12)
    for(const s of sides){
      tube(body,paper,[[.07*s,.904,.114],[.076*s,.811,.145],[.052*s,.603+.033*s,.202]],.005,4)
      oval(body,ink,.052*s,.602+.033*s,.203,.008,.017,.008,6,3)
    }
    panel(body,shadecloth,[[[-.17,.139,.112],[0,.138,.202],[.17,.139,.112]],
      [[-.096,.333,.147],[0,.333,.16],[.096,.333,.147]]])
    if(near)for(const s of sides)tube(body,trimShade,[[.17*s,.139,.114],[.096*s,.333,.149]],.006,4)
  }else{
    shape(body,look==='cycle'?trim:paper,[[.857,.151,.136],[.912,.114,.114],[.922,.093,.102]],12)
    if(look==='rugby')for(const s of sides){
      panel(body,paper,[[[s*.099,.752,.177],[s*.1,.752,.177]],[[s*.148,.872,.133],[s*.018,.874,.153]]])
    }
  }
  if(id===1||id===4){
    const strap=id===1?0xaa3635:0x333749
    for(const s of sides){
      tube(body,strap,[[.091*s,.905,-.039],[.108*s,.91,.121],[.098*s,.788,.191],
        [.068*s,.653,.221],[0,.453,.217]],.011,4)
    }
    block(body,ink,0,.439,.219,.039,.034,.016)
    block(body,paper,0,.363,.209,.114,.144,.012)
    block(body,strap,0,.417,.217,.114,.037,.009)
    if(near){
      block(body,0x6486a3,-.028,.366,.217,.036,.043,.009)
      block(body,ink,0,.327,.217,.071,.009,.008)
      block(body,0x735944,.021,.378,.217,.037,.006,.008)
      block(body,0x735944,.021,.36,.217,.037,.006,.008)
    }
  }
  if(look==='books'){
    for(let i=0;i<2;i++){
      const x=-.062+.031*i,y=.405-.013*i,z=.219+.043*i
      const cover=i?0x24656c:0xbb4229
      block(body,paper,x,y,z,.312,.412,.042)
      for(const s of sides)block(body,cover,x,y,z+.022*s,.322,.422,.006)
      block(body,cover,x-.157,y,z,.014,.421,.046)
      if(i&&near){
        block(body,trim,x,.525,z+.027,.202,.018,.003)
        block(body,trim,x,.494,z+.027,.131,.011,.003)
        block(body,0xd69630,.065,.592,z+.004,.026,.09,.008)
      }
    }
  }
  if(!bag)return
  if(kurta){
    const strap=[[.238,.203,-.069],[.164,.63,-.159],[.161,.873,-.081],[.171,.876,.06],
      [.196,.676,.127],[.215,.39,.114],[.249,.217,.042]]
    tube(body,bag,strap,.019,5)
    shape(body,bag,[[-.092,.067,.027,0,bag,.264],[-.067,.081,.154,0,bag,.273],
      [.176,.08,.155,0,bag,.268],[.211,.064,.118,0,bag,.266],[.231,0,0,0,bag,.264]],10,.51)
    if(near){
      tube(body,shade(bag,.7),[[.32,.18,.138],[.349,.058,.122],[.357,.026,0],[.349,.058,-.122],[.32,.18,-.138]],.008)
      oval(body,gold,.357,.052,0,.006,.018,.021)
    }
    return
  }
  const trimBag=shade(bag,.77)
  for(const s of sides){
    tube(body,bag,[[s*.154,.731,-.197],[s*.162,.853,-.123],[s*.16,.888,.005],
      [s*.163,.835,.119],[s*.17,.705,.158],[s*.184,.547,.162],[s*.204,.337,.123],
      [s*.252,.16,-.019],[s*.181,.156,-.207]],.027)
    if(near)block(body,ink,.184*s,.547,.183,.066,.043,.013)
  }
  shape(body,bag,[[.094,.133,.084,-.255,trimBag],[.124,.221,.125,-.253],
    [.176,.226,.131,-.263],[.624,.226,.128,-.258],[.737,.202,.11,-.236],
    [.794,.157,.075,-.207],[.826,0,0,-.186]],14,.59)
  shape(body,bag,[[.149,.112,.03,-.383,trimBag],[.169,.182,.057,-.377],
    [.373,.181,.057,-.379],[.404,.167,.047,-.379,trimBag],[.417,.135,.025,-.379]],12,.56)
  block(body,0xde9b56,0,.567,-.391,.088,.074,.013)
  if(near){
    block(body,ink,0,.568,-.399,.037,.009,.005)
    tube(body,trimBag,[[-.066,.78,-.231],[-.061,.847,-.214],[0,.858,-.214],
      [.061,.847,-.214],[.066,.78,-.231]],.013,5)
    tube(body,ink,[[-.177,.37,-.387],[-.145,.376,-.425],[0,.376,-.436],
      [.145,.376,-.425],[.177,.37,-.387]],.005,4)
    block(body,gold,.098,.355,-.438,.012,.047,.015)
    shape(body,0x78a19d,[[.165,.045,.053,-.256,undefined,.235],[.438,.05,.05,-.256,undefined,.235],
      [.479,.042,.041,-.256,undefined,.235],[.49,.033,.031,-.256,ink,.235],
      [.535,.029,.03,-.256,ink,.235],[.536,0,0,-.256,ink,.235]],8)
    shape(body,trimBag,[[.151,.04,.035,-.25,undefined,.233],[.192,.057,.072,-.25,undefined,.233],
      [.294,.061,.069,-.25,undefined,.233]],9)
  }
}

function limbs(g,p,id,reading,lawn){
  const {near,shape,tube,block,oval,panel}=g
  const [skin,shirt,trim,pants,,sole,,look]=cast[id]
  const kurta=look==='kurta',hood=look==='hoodie',bike=!!p.frame
  const rolled=look==='shirt'||look==='books'
  const width=id===2||id===5?1.12:kurta?.93:1
  const cuff=shade(pants,.85)
  for(const s of sides){
    const thigh=p['thigh'+s],calf=p['calf'+s],foot=p['shoe'+s]
    const arm=p['arm'+s],elbow=p['elbow'+s],hand=p['hand'+s]
    const trouser=[
      [-.577,.09*width,.094,0,cuff,0,calf],[-.553,.09*width,.094,0,cuff,0,calf],
      [-.535,.087*width,.091,0,pants,0,calf],[-.505,.091*width,.096,0,pants,0,calf],
      [-.42,.081*width,.088,-.005,pants,0,calf],[-.236,.097*width,.102,-.022,pants,0,calf],
      [-.119,.094*width,.107,-.011,pants,0,calf],[-.061,.096*width,.098,.002,pants,0,calf],
      [.007,.094*width,.106,.004,pants,0,calf],
      [-.58,.096*width,.112,.002],[-.434,.113*width,.132,.01],[-.229,.122,.139,.004],
      [-.107,.123,.137,-.009],[.027,.111,.115,-.014],[.067,.052,.079,-.006]
    ]
    if(kurta){
      // Taper the cloth under the tunic, where the two layers overlap.
      for(let i=11;i<trouser.length;i++){
        trouser[i][1]*=.72
        trouser[i][2]*=.52
      }
      trouser.splice(11,0,[-.316,.104,.118,.001])
    }
    shape(thigh,pants,near?trouser:trouser.filter((_,i)=>[0,5,8,9,11,13].includes(i)),12)
    const shoe=[[-.087,0,0,.081],[-.086,.079,.213,.08,paper],
      [-.076,.085,.223,.081,paper],[-.045,.086,.223,.081,paper],
      [-.04,.086,.222,.082,sole],[-.009,.087,.212,.073],[.013,.084,.179,.048],
      [.048,.078,.11,-.011],[.072,.067,.085,-.015],[.076,.051,.066,-.019]]
    shape(foot,sole,near?shoe:shoe.filter((_,i)=>[0,1,3,5,7].includes(i)),14,.8)
    if(lawn)shape(calf,paper,[[-.688,.05,.049],[-.624,.059,.063],[-.55,.058,.058]],9)
    else shape(foot,kurta?skin:paper,[[.018,.064,.072,-.013],[.093,.059,.063,0],
      [.126,.057,.062,.001]],9)
    if(near){
      for(let i=0;i<3;i++){
        const y=.052-i*.009,z=.069+i*.026
        tube(foot,paper,[[-.044,y-.01,z],[0,y,z],[.044,y-.01,z]],.004,4)
      }
      tube(foot,kurta?gold:shade(sole,.67),[[.081*s,-.002,-.054],[.087*s,-.018,.055],
        [.082*s,-.01,.119]],.007,5)
      tube(foot,shade(sole,.64),[[.059*s,.042,-.078],[.073*s,.004,-.086],
        [.078*s,-.04,-.087]],.012,5)
      if(!kurta){
        tube(calf,cuff,[[.091*s*width,-.535,-.003],[.09*s*width,-.496,-.005],
          [.082*s*width,-.421,-.01],[.099*s*width,-.234,-.027],[.097*s*width,-.11,-.012]],.0035,4)
        tube(thigh,cuff,[[.095*s*width,-.565,.009],[.112*s*width,-.44,.014],
          [.122*s,-.242,.016],[.121*s,-.124,.016]],.0035,4)
      }
    }
    const long=kurta||hood||rolled
    const cut=hood?-.36:kurta?-.207:-.133
    const armcloth=long?shirt:skin
    const sleeve=[
      [-.412,.038,.047,0,skin,0,elbow],[-.363,.042,.049,0,skin,0,elbow],
      [-.277,.048,.057,0,skin,0,elbow],[-.172,.061,.069,0,skin,0,elbow],
      [-.108,.065,.075,-.007,skin,0,elbow],
      [-.031,.06,.063,-.007,skin,0,elbow],[.008,.062,.065,-.006,skin,0,elbow],
      [-.397,.062,.069,0,skin],[-.289,.077,.088,-.004,skin],
      [-.265,.079,.084,-.004,skin]
    ]
    if(long){
      sleeve.splice(hood?2:kurta?3:4,12,
        [cut,.079,.081,0,kurta?trim:shade(shirt,.8),0,elbow],
        [cut+.021,.083,.086,-.002,kurta?trim:shade(shirt,.8),0,elbow],
        [cut+.047,.085,.086,-.003,rolled?shade(shirt,.88):shirt,0,elbow],
        [-.041,.085,.087,-.011,shirt,0,elbow],[.013,.08,.082,-.015,shirt,0,elbow],
        [-.39,.081,.084],[-.282,.085,.089])
    }
    sleeve.push([-.259,.085,.092,.001,armcloth],[-.252,.096,.108,0,shirt],
      [-.227,.096,.105,0,bike||look==='rugby'?trim:shirt],
      [-.116,.091,.105],[-.036,.096,.109],[.029,.093,.097,0,shirt,-s*.009],
      [.061,.059,.079,0,shirt,-s*.031],[.074,.002,.01,0,shirt,-s*.057])
    shape(arm,shirt,near?sleeve:sleeve.filter((_,i)=>i%2===0||i===sleeve.length-1),10)
    if(near&&s===1&&!hood){
      shape(elbow,kurta?gold:ink,[[-.363,.05,.054],[-.334,.05,.057]],9)
      if(!kurta)oval(elbow,0x9fbcc1,.05,-.348,0,.009,.032,.033,9)
      else shape(elbow,trim,[[-.323,.05,.058],[-.309,.051,.058]],9)
    }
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
  const shoulder=widths[id],hip=cast[id][7]==='kurta'?.125:.119
  const reading=pose==='read',lawn=pose==='lawn'||pose==='phone'
  // The teal-shirted student also walks to class, without helmet or bike.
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
    clothes(g,part,id,shoulder)
    limbs(g,part,id,reading,lawn)
    if(pose==='phone')handset(g,part.hand1)
    if(bike)bicycle(g,part)
    return g.finish()
  }
  // Swapping only the geometry avoids an extra skeleton, draw or animation
  // for the distant silhouette. Hysteresis keeps the threshold quiet.
  const variant=onFoot?4:pose==='phone'?3:lawn?2:reading?1:0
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
  const bike=look==='cycle',books=look==='books',kurta=look==='kurta'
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
    p.hem.rotation.set(-tilt-(kurta?.575:0)*crouch,-shoulderTurn*1.33,.63*sway)
    p.hem.position.set(0,(kurta?.105:.127)*crouch,(kurta?.043:.01)*travel-(kurta?.145:0)*crouch)
    p.hem.scale.set(1+.121*crouch,1,1+(kurta?.165:.046)*travel*(.5+.5*abs(cos(gait)))+.43*crouch)
    const lookDown=atan2(hipY+1.135-(player.y||0)-CAT_SCALE*1.08,max(.51,range))
    const nod=.041*sin(2.3*time)+.052*reply*sin(time*5.8)
    p.head.position.y=1.163+breathe*.76
    p.head.rotation.set(-tilt*.935+attention*clamp(lookDown,-.32,.824)+nod+.021,
      mix(.115*sin(time*.77)+glance*.592,lookAt,attention)-.69*shoulderTurn,
      .031*sin(time*1.49)+.12*attention+.05*reply,'YXZ')
    p.eyes.scale.y=1-.961*max(0,sin(time*1.78))**263
    if(kurta){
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
  let attention=0,gesture=0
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
    p.eyes.scale.y=1-.932*max(0,sin(t*1.624))**238
    p.plait.rotation.x=.162-.1*attention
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
  return {mesh,update,get attention(){return attention}}
}
