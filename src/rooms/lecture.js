import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {paint,plane,batch} from './kit.js'

export const lectureStyle={floor:0x4c6277,wall:0xeee6d9,ceiling:0x56463b}

const {PI,abs,sin,cos,hypot,max,exp}=Math
const {lerp,smoothstep}=T.MathUtils
const coal=0x28282c,gunmetal=0x464750,steel=0x969da0,ivory=0xf6f4ef
const maple=0xc5884b,oak=0x9c622f,walnut=0x694432,brass=0xd9a462
const sides=[-1,1],tau=2*PI
const rows=6,rise=.205,pitch=2.56,front=-5.35,rear=front+rows*pitch
const seats=6,gap=1.43,first=2.69,deskSpan=gap*seats,centre=first+(deskSpan-gap)/2
const deskOffset=.67,chairOffset=1.77,seatHeight=.746

// Broadloom panels have matching grain across the landings. Each tread
// shares its plan and height with its solid, including the steps to the exit.
function terraces({box,solid,group,random}){
  const carpet=paint(384,384,g=>{
    const pixels=g.createImageData(384,384)
    const data=pixels.data
    for(let y=0,i=0;y<384;y++)for(let x=0;x<384;x++){
      const k=29*(random()-.5)+9*(random()-.5)+4*cos(.312*x)+3*sin(.29*y)
      const n=(y%3===0?-3:0)+(x%5===0?5:0)+(random()<.049?29:0)
      data[i++]=84+k+n
      data[i++]=104+k+n
      data[i++]=126+k+n
      data[i++]=255
    }
    g.putImageData(pixels,0,0)
    g.fillStyle='#27384e29'
    g.fillRect(0,0,192,192);g.fillRect(192,192,192,192)
    g.fillStyle='#a6bbd51c'
    g.fillRect(0,0,384,1);g.fillRect(0,192,384,1)
  },true)
  const mat=new T.MeshStandardMaterial({map:carpet,roughness:1})
  const geo=new T.BufferGeometry(),xyz=[],uv=[],idx=[]
  function surface(a,b,y){
    const n=xyz.length/3
    for(const z of [a,b])for(const x of [-13,13]){
      xyz.push(x,y+.004,z)
      uv.push(x/3.71,z/3.71)
    }
    idx.push(n,n+2,n+1,n+1,n+2,n+3)
  }
  function tread(a,b,y,edge){
    const z=(a+b)/2
    box(0x354457,0,y/2,z,26,y,b-a)
    solid(0,z,26,b-a,y)
    surface(a,b,y)
    const lip=edge<0?a:b
    box(0x88919a,0,y-.018,lip,25.94,.039,.035)
    box(0x313c49,0,y+.006,lip-edge*.043,25.95,.012,.072)
    for(const x of [-11.84,-1.51,1.51,11.84]){
      box(0xbd8f5e,x,y-.091,lip+edge*.006,.327,.087,.033)
      box(0xffe5b7,x,y-.091,lip+edge*.016,.23,.045,.03)
    }
  }
  surface(-14,front,0)
  for(let i=0;i<rows;i++)tread(front+i*pitch,front+(i+1)*pitch,(i+1)*rise,-1)
  const step=.563
  for(let i=0;i<rows-1;i++)tread(rear+i*step,rear+(i+1)*step,(rows-1-i)*rise,1)
  surface(rear+(rows-1)*step,14,0)
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,mat)
  mesh.name='Blue loop pile · stepped aisles'
  mesh.receiveShadow=true
  group.add(mesh)
}

// The chair back is an upholstered arch. Form its shoulders separately
// from the near-square seat pad to leave the red arc visible from the aisle.
function chairBack(low){
  const shape=new T.Shape()
  shape.moveTo(-.331,0)
  shape.quadraticCurveTo(-.416,0,-.429,.136)
  shape.lineTo(-.438,.539)
  shape.bezierCurveTo(-.443,.812,-.267,.968,0,.968)
  shape.bezierCurveTo(.267,.968,.443,.812,.438,.539)
  shape.lineTo(.429,.136)
  shape.quadraticCurveTo(.416,0,.331,0)
  shape.closePath()
  const back=new T.ExtrudeGeometry(shape,{depth:.073,steps:1,bevelSegments:low?1:2,curveSegments:low?3:4,bevelThickness:.036,bevelSize:.033})
  back.translate(0,0,-.0365)
  return back
}

function desk(r,x,y,z){
  const {box,solid,shadow}=r
  const edge=deskSpan/2,top=y+1.239
  solid(x,z,deskSpan,.901,top)
  for(let i=0;i<=seats;i+=2){
    const u=x-edge+.059+(deskSpan-.118)*i/seats
    box(0xe2dbd0,u,y+.588,z,.076,1.164,.754)
    box(0xbeb6ad,u,y+.038,z,.088,.076,.759)
    shadow(u,z,.539,1.28,.56,y)
    if(i===seats)break
    const a=x-edge+(i+1)*gap
    box(0xeee9e0,a,y+.742,z-.264,gap*2-.077,.778,.074)
    box(0xd9d3c8,a,y+1.127,z-.227,gap*2-.08,.081,.096)
    box(0xd8cbb4,a,top-.064,z,gap*2-.009,.047,.896)
    box(ivory,a,top-.026,z,gap*2-.009,.052,.901)
    // Flush cable grommets and modesty-panel trim.
    box(0xc0b8ad,a,top+.006,z-.238,.27,.012,.124)
    box(0x77726b,a,top+.013,z-.238,.207,.008,.038)
    shadow(a,z-.136,3.33,1.47,.38,y)
  }
  return top
}

function notes({box,rod},x,y,z,c,a){
  box(c,x,y+.023,z,.519,.044,.407,a)
  box(0xfff9e6,x,y+.057,z,.503,.027,.392,a)
  for(let j=0;j<4;j++)box(0x9caeb5,x-.04+j*.049,y+.072,z,.007,.004,.292,a)
  rod(0x2a5459,x-.272,y+.026,z-.049,.017,.32,0,1.57,-.19)
}

function laptop({box},x,y,z){
  box(steel,x,y+.025,z,.648,.05,.414)
  box(coal,x,y+.054,z-.056,.551,.012,.209)
  box(0xc2c9c9,x,y+.054,z+.129,.214,.012,.117)
  box(gunmetal,x,y+.232,z-.234,.65,.399,.039,0,-.153)
  box(0x557887,x,y+.232,z-.212,.598,.343,.007,0,-.153)
  box(0xc6d7de,x,y+.214,z-.214,.489,.248,.009,0,-.153)
  for(let i=0;i<4;i++)box(0x4d6170,x-.091+i*.017,y+.301-.04*i,z-.217+i*.006,.247,.013,.005,0,-.153)
}

function benches(r){
  const {box,rod,group,random,actor,solid,shadow,spot,low}=r
  const mat=new T.MeshStandardMaterial({roughness:.82})
  const pads=batch(group,'Crimson seat pads',new RoundedBoxGeometry(1,1,1,1,.194),mat,true)
  const backs=batch(group,'Curved red upholstery',chairBack(low),mat,true)
  const guests=[]
  const classList=new Map([
    ['0/1/2',0],['1/-1/0',4],['1/1/4',7],['2/-1/2',2],
    ['3/1/1',5],['4/-1/4',6],['5/1/3',1]
  ])
  for(let i=0;i<rows;i++){
    const y=rise*(i+1),z=front+i*pitch
    for(const sign of sides){
      const top=desk(r,sign*centre,y,z+deskOffset)
      for(let j=0;j<seats;j++){
        const x=sign*(first+gap*j),u=z+chairOffset
        const student=classList.get(i+'/'+sign+'/'+j)
        const occupied=student!==undefined
        const reserved=!i&&sign===-1&&!j
        const v=u+(occupied?-.038:reserved?.026:(random()-.47)*.132)
        const a=occupied||reserved?0:(random()-.5)*.17
        const red=[0xd93534,0xe23b34,0xd73132,0xd12d31][Math.floor(random()*4)]
        shadow(x,v,1.562,1.289,.55,y)
        for(let k=0;k<5;k++){
          const t=tau*k/5+a
          box(coal,x+.18*sin(t),y+.113,v+.18*cos(t),.068,.064,.392,t)
          if(!low)box(0x35343b,x+.333*sin(t),y+.057,v+.333*cos(t),.089,.114,.109,t)
        }
        rod(gunmetal,x,y+.346,v,.077,.506)
        box(0x312f32,x,y+.57,v,.692,.098,.586,a)
        box(gunmetal,x+.335*sin(a),y+.675,v+.335*cos(a),.23,.309,.086,a)
        pads(red,x,y+.669,v,.94,.154,.847,a)
        backs(red,x+.387*sin(a),y+.767,v+.387*cos(a),1,1,1,a,.093)
        solid(x,v,.94,.847,y+seatHeight)
        solid(x,v+.435,.91,.145,y+1.743)
        if(occupied){
          const person=actor(x,v-.052,PI-.046*sign,student,'sit',y)
          guests.push(person)
          solid(x,v-.064,.644,.559,y+2.245)
          if(student===4||student===7)laptop(r,x,top,z+deskOffset+.043)
          else notes(r,x,top,z+deskOffset,[0xa9493e,0x49695e,0x6572a3][i%3],.12*sign)
        }else if(!i&&sign===1&&j===1){
          notes(r,x,top,z+deskOffset,0xc85c25,.11)
          rod(0x287883,x+.49,top+.177,z+deskOffset-.123,.096,.354)
          rod(steel,x+.49,top+.363,z+deskOffset-.123,.078,.052)
        }
        if(reserved)spot(x,v,'sit','Sit in the front row',y+seatHeight,.765)
      }
    }
  }
  pads.finish();backs.finish()
  return guests
}

function ceiling({box,rod,group,random}){
  const map=paint(384,384,g=>{
    g.fillStyle='#bbb1a8';g.fillRect(0,0,384,384)
    g.fillStyle='#d7cec1';g.fillRect(1,1,382,382)
    for(let i=0;i<12000;i++){
      g.fillStyle=i%2?'#fffdec21':'#564d4712'
      g.fillRect(random()*384,random()*384,1.14,1.19)
    }
    for(const s of sides)for(const u of sides){
      const x=192+s*108,y=192+u*118
      const pool=g.createRadialGradient(x,y,2,x,y,104)
      for(const [d,c] of [[0,'#fff4dfee'],[.178,'#ffebcf74'],[.52,'#fff0d61e'],[1,'#fff3dc00']])pool.addColorStop(d,c)
      g.fillStyle=pool;g.fillRect(x-108,y-108,216,216)
      g.fillStyle='#b8a690';g.beginPath();g.arc(x,y,15,0,tau);g.fill()
      g.fillStyle='#fffff8';g.beginPath();g.arc(x,y,13.3,0,tau);g.fill()
    }
  })
  const tiles=batch(group,'Acoustic rafts',new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map}))
  const blade=new T.BoxGeometry(1,1,1)
  const motors=[]
  for(let i=0;i<5;i++){
    for(let j=0;j<5;j++){
      const x=(i-2)*5.2,z=(j-2)*5.6
      box(0x624936,x,6.515,z,5.047,.18,5.425)
      tiles(ivory,x,6.419,z,5.053,5.431,1,0,PI/2)
      if(i===1||i===3){
        rod(ivory,x,6.365,z,.159,.118)
        rod(0xc1b6a4,x,6.026,z,.035,.592)
        rod(ivory,x,5.716,z,.274,.151)
        rod(0xd4c8b7,x,5.664,z,.209,.096)
        motors.push([x,z])
      }else if(j%2===1&&i!==2){
        box(0xbdb2a7,x,6.408,z,1.186,.044,1.186)
        box(0x685f57,x,6.391,z,1.042,.023,1.042)
        for(let k=0;k<10;k++)box(0xd8d0c6,x+(k-4.5)*.104,6.373,z,.041,.025,1.013)
      }
    }
  }
  tiles.finish()
  const rotors=new T.InstancedMesh(blade,new T.MeshStandardMaterial({color:0xf9f7eb}),motors.length*3)
  rotors.name='Ceiling fan blades'
  rotors.frustumCulled=false
  group.add(rotors)
  // Ceiling projector, lens housing, and two compact loudspeakers.
  rod(steel,0,6.047,-4.02,.058,.728)
  box(gunmetal,0,5.763,-4.02,.434,.161,.368)
  box(ivory,0,5.619,-4.02,1.202,.284,.928)
  for(let i=0;i<8;i++)box(gunmetal,-.238+.066*i,5.626,-3.551,.03,.157,.01)
  rod(coal,-.28,5.611,-4.492,.119,.104,0,PI/2)
  lens(group,-.28,5.611,-4.55)
  for(const s of sides){
    box(coal,s*6.476,5.023,-13.557,.744,1.18,.547,-.183*s,.12)
    box(gunmetal,s*6.424,4.984,-13.286,.62,1.051,.027,-.183*s,.12)
    for(const y of [4.821,5.261])rod(0x282a2d,s*6.424,y,-13.244-(5-y)*.122,y<5?.232:.149,.044,-.183*s,PI/2+.122)
  }
  const dummy=new T.Object3D()
  dummy.scale.set(.194,.036,1.14)
  return t=>{
    let index=0
    for(const [x,z] of motors){
      for(let j=0;j<3;j++){
        const a=t*(2.27+.31*sin(x+z))+z+tau*j/3
        dummy.position.set(x+.781*sin(a),5.681,z+.781*cos(a))
        dummy.rotation.set(0,a,.117,'YXZ')
        dummy.updateMatrix()
        rotors.setMatrixAt(index++,dummy.matrix)
      }
    }
    rotors.instanceMatrix.needsUpdate=true
  }
}

function lens(group,x,y,z){
  const bulb=new T.Mesh(new T.CircleGeometry(.084,12),new T.MeshBasicMaterial({color:0xecffff}))
  bulb.rotation.y=PI
  bulb.position.set(x,y,z)
  bulb.name='Projector lens'
  group.add(bulb)
}

// Quarter-cut veneer with darker pore lines. Reuse the same panel stock
// round the podium end of the room, with a separate reveal at each joint.
function lining({box,rod,group,random,solid}){
  const grain=paint(768,512,g=>{
    g.fillStyle='#c2854a';g.fillRect(0,0,768,512)
    for(let j=0;j<3850;j++){
      const x=random()*768,y=random()*660-158
      g.strokeStyle=j%2?'#713b1919':'#ffdaa826'
      g.lineWidth=.28+random()*1.187
      g.beginPath();g.moveTo(x,y)
      g.bezierCurveTo(x+6,y+66,x-9,y+119,x+1,y+197)
      g.stroke()
    }
    for(let i=0;i<6;i++){
      const x=i*128
      g.fillStyle=i%3?'#4e341a0b':'#ffcc8b11'
      g.fillRect(x,0,128,512)
      g.fillStyle='#734121';g.fillRect(x,0,1.28,512)
      g.fillStyle='#e5b77f';g.fillRect(x+1.42,0,1,512)
    }
    const shade=g.createLinearGradient(0,0,0,512)
    for(const [u,c] of [[0,'#44251072'],[.22,'#b48c4110'],[.72,'#813c0011'],[1,'#422c1f5c']])shade.addColorStop(u,c)
    g.fillStyle=shade;g.fillRect(0,0,768,512)
    for(const x of [192,576]){
      const light=g.createRadialGradient(x,62,0,x,84,156)
      light.addColorStop(0,'#ffe2ab51');light.addColorStop(1,'#ffda9900')
      g.fillStyle=light;g.fillRect(x-160,0,320,252)
    }
  },true)
  const veneer=new T.MeshStandardMaterial({map:grain,roughness:.68})
  function panel(x,z,w,a){
    const wall=plane(group,'Veneered acoustic panel',veneer,x,3.262,z,w,6.418,a)
    wall.receiveShadow=true
    const uv=wall.geometry.getAttribute('uv')
    for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*w/11.7)
  }
  panel(0,-13.974,26,0)
  box(walnut,0,.151,-13.922,25.92,.302,.139)
  for(const s of sides){
    panel(s*12.976,-7.086,13.82,-s*PI/2)
    box(walnut,s*12.921,.146,-7.023,.144,.292,13.948)
    box(walnut,s*12.94,3.193,-.18,.089,6.322,.08)
    box(0x8e7960,s*12.94,4.061,6.898,.085,4.128,9.66)
    // Partly drawn solar blinds, with light between the rolls.
    for(let i=0;i<4;i++){
      const z=3.29+2.406*i,h=[3.26,3.27,3.64,2.802][(i+(s===1?1:0))%4]
      box(0xb4d2d9,s*12.878,4.094,z,.093,3.876,2.283)
      box(0xdde5dc,s*12.823,3.995,z,.038,3.61,2.197)
      box(0xafa786,s*12.754,6.093-h*.5,z,.052,h,2.312)
      box(0x998b66,s*12.759,6.093-h,z,.088,.064,2.325)
      box(0xb4a88f,s*12.747,6.091,z,.19,.152,2.367)
    }
    box(0xddd5c4,s*12.741,2.014,6.892,.494,.176,9.871)
    solid(s*12.741,6.892,.494,9.871,2.102)
    box(0xb4aa98,s*12.967,1.527,6.85,.046,.208,13.821)
    for(const z of [-1.352,-8.112,1.182]){
      box(0xe1d8c9,s*12.922,1.033,z,.139,.23,.457)
      for(const dx of [-.11,.11])rod(0x56535c,s*12.831,1.059,z+dx,.033,.073,0,0,PI/2)
    }
    box(0x876947,s*8.256,3.353,13.89,7.03,2.45,.194)
    box(0x657b77,s*8.256,3.353,13.784,6.861,2.224,.054)
    // Pinned snippets of field notes on the way back out.
    for(let j=0;j<8;j++){
      const x=s*8.256+(.771*j-2.7),y=3.487+random()*.37
      const a=(random()-.5)*.129
      box([0xd7dacd,0xf4dfb5,0xf8f7f3,0xcbdbda][j%4],x,y,13.723,.637,.898,.021,0,0,a)
      box([0x557773,0x7d90a3,0xcb7f57][j%3],x,y+.097,13.705,.459,.37,.013,0,0,a)
      for(let k=0;k<2;k++)box(0x8f8d88,x,y-.191-k*.069,13.703,.411,.029,.017,0,0,a)
      rod(0xab3d2b,x,y+.386,13.687,.033,.067,0,PI/2)
    }
  }
  for(const s of sides)box(0xa58c70,s*7.435,.129,13.94,11.09,.258,.104)
  rod(0x614b42,0,5.124,13.894,.492,.147,0,PI/2)
  rod(ivory,0,5.124,13.824,.433,.049,0,PI/2)
  for(let i=0;i<12;i++){
    const a=i*PI/6
    box(coal,.361*sin(a),5.124+.361*cos(a),13.79,.021,.069,.019,0,0,-a)
  }
  for(const [a,h] of [[-.81,.29],[1.345,.227]])box(coal,h*.5*sin(a),5.124+h*.5*cos(a),13.773,.033,h,.029,0,0,-a)
}

function fieldBoard({box,rod,group,shadow,solid}){
  const x=-12.536,z=-9.413
  for(const s of sides){
    const u=z+s*1.794
    box(steel,x,1.999,u,.087,3.683,.093)
    box(steel,x,.178,u,.696,.079,.124)
    for(const k of sides)rod(coal,x+.255*k,.082,u,.078,.075,0,PI/2)
    shadow(x,u,1.048,.583,.57)
  }
  box(steel,x,2.551,z,.129,2.721,3.821)
  box(0x204357,x+.072,2.551,z,.051,2.579,3.643)
  solid(x,z,.714,3.807,3.912)
  const cards=paint(640,430,g=>{
    g.fillStyle='#efedda';g.fillRect(0,0,640,430)
    g.fillStyle='#253e49';g.font='600 35px Georgia'
    g.fillText('Where we listened',33,54)
    g.fillStyle='#b44a38';g.fillRect(32,77,578,4)
    g.font='600 16px system-ui'
    const data=[
      ['Gate','Bell','Wind'],['Tea stall','Kettle','Stories'],['Steps','Footfall','Rain'],
      ['Library','Pages','Sparrows'],['Courtyard','Tyres','A bicycle'],['AC 02','Voices','Hummer']
    ]
    for(let i=0;i<6;i++){
      const col=i%3,row=i<3?0:1,cx=33+col*197,cy=102+row*154
      const ink=['#447169','#a75339','#535e76'][i%3]
      g.fillStyle=ink;g.fillRect(cx,cy,178,34)
      g.fillStyle='#fff4d8';g.fillText(data[i][0],cx+12,cy+23)
      g.fillStyle='#d9d7c4';g.fillRect(cx,cy+34,178,97)
      g.fillStyle='#2b4647'
      g.fillText(data[i][1],cx+12,cy+64)
      g.fillText(data[i][2],cx+12,cy+88)
      for(let j=0;j<24;j++){
        const h=6+14*abs(sin(j*4.17+i*3.181))*cos(.117*j)**2
        g.fillStyle=ink;g.fillRect(cx+9+j*6.814,cy+109-h*.5,3,h)
      }
    }
  })
  plane(group,'Fieldwork pinboard',new T.MeshBasicMaterial({map:cards}),x+.109,2.551,z,3.39,2.277,PI/2)
}

const mic={x:0,z:-9.485,y:0,radius:1.643}
const atMic=p=>abs(p.y-mic.y)<.16&&hypot(p.x-mic.x,p.z-mic.z)<mic.radius

function lectern(r){
  const {box,rod,ball,shadow,spot,solid,actor}=r
  const x=-5.861,z=-10.68
  box(walnut,x,.08,z,2.11,.16,1.147)
  box(oak,x,.907,z,1.876,1.563,1.003)
  box(maple,x,.921,z+.516,1.75,1.449,.057)
  for(let i=0;i<17;i++)box(0xac6f36,x+(i-8)*.097,.911,z+.545,.028,1.348,.033)
  box(walnut,x,1.704,z,2.166,.143,1.243)
  box(brass,x,1.774,z+.583,2.047,.108,.056)
  solid(x,z,2.166,1.243,1.7755)
  shadow(x,z,3.142,2.313,.6)
  laptop(r,x+.179,1.7755,z+.09)
  notes(r,x-.532,1.7755,z-.164,0xdd953f,.198)
  rod(coal,x+.887,1.801,z+.338,.107,.062)
  rod(gunmetal,x+.887,2.055,z+.337,.019,.487)
  rod(gunmetal,x+.848,2.326,z+.222,.019,.253,.292,1.332)
  ball(coal,x+.804,2.366,z+.096,.083,.074,.167,.292,.27)
  const professor=actor(-4.133,-10.726,.961,1,'stand')
  // A low field recorder and a loop of wire connect the slide's invitation
  // to an actual location on the floor, visible at a cat's eye level.
  const mx=.88,mz=-10.703
  box(gunmetal,mx,.08,mz,.415,.16,.319)
  box(coal,mx,.159,mz,.406,.066,.316)
  box(0x89bed0,mx,.196,mz,.208,.018,.129)
  rod(0x9b3840,mx+.15,.195,mz,.031,.037)
  rod(steel,mx,.297,mz-.073,.039,.246)
  for(const s of sides){
    rod(0x3b3938,mx+s*.071,.433,mz-.073,.062,.186,0,0,-s*.507)
    ball(gunmetal,mx+s*.117,.512,mz-.073,.141,.152,.132)
  }
  solid(mx,mz,.415,.319,.196)
  shadow(mx,mz,.931,.591,.63)
  const cable=new T.CatmullRomCurve3([
    [mx,.075,mz],[mx-.46,.025,mz-.171],[-.893,.028,-10.88],[-1.812,.028,-11.367],
    [-1.69,.028,-11.637],[-1.375,.028,-11.474],[-1.716,.028,-11.201],[-3.687,.028,-11.357],[x,.035,z-.598]
  ].map(p=>new T.Vector3(...p)))
  const wire=new T.Mesh(new T.TubeGeometry(cable,31,.019,5,false),new T.MeshStandardMaterial({color:coal}))
  wire.name='Field recorder lead'
  r.group.add(wire)
  spot(mic.x,mic.z,'meow','Meow for the soundwalk',mic.y,mic.radius)
  return professor
}

// Original fieldwork slide. Each student sketched the rhythm of a place.
// Hummer's row is drawn in response to a meow, without recording audio.
function fieldNotes(answer){
  return paint(1536,672,g=>{
    const ink='#183943',rust='#bc5136',teal='#237470'
    function text(str,x,y,size,color=ink,weight=600){
      g.font=weight+' '+size+'px system-ui'
      g.fillStyle=color;g.fillText(str,x,y)
    }
    function line(x1,y1,x2,y2,width=2,color=ink){
      g.strokeStyle=color;g.lineWidth=width
      g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke()
    }
    g.fillStyle='#f5f0dc';g.fillRect(0,0,1536,672)
    g.fillStyle=ink;g.fillRect(0,0,22,672)
    g.fillStyle=rust;g.fillRect(0,0,22,187)
    text('FIELD NOTES    /    SONIPAT',85,67,25,teal,700)
    text('SOUNDWALK    03',1209,67,25,teal,700)
    g.font='600 86px Georgia, serif';g.fillStyle=ink
    g.fillText('What does home sound like?',81,164,1380)
    line(86,212,1454,212,3,'#d6d2be')
    const names=['A kettle','A bicycle',answer?'Hummer':'Your turn']
    for(let i=0;i<3;i++){
      const y=293+i*134,col=i===2?rust:teal
      text('0'+(1+i),93,y+9,32,col,700)
      text(names[i],282,y+14,42,ink)
      line(565,y,1453,y,3,'#cdd1c3')
      if(i<2)line(86,y+64,1454,y+64,2,'#d7d7ca')
      // Kettle, bicycle and cat are all single-colour pen sketches.
      g.lineWidth=5;g.strokeStyle=col;g.fillStyle=col;g.lineCap='round'
      if(!i){
        g.beginPath();g.moveTo(183,y+24);g.lineTo(239,y+24)
        g.quadraticCurveTo(232,y-58,183,y-28)
        g.quadraticCurveTo(164,y-20,184,y+4);g.lineTo(194,y-16)
        g.lineTo(220,y-16);g.lineTo(232,y+1);g.lineTo(245,y-15);g.stroke()
        line(183,y+24,184,y+4,5,col)
        line(202,y-21,214,y-21,5,col)
      }else if(i===1){
        for(const x of [186,234]){
          g.beginPath();g.arc(x,y+9,16,0,tau);g.stroke()
          line(x,y+9,222,y-14,4,col)
        }
        line(196,y-18,208,y+9,4,col);line(186,y+9,208,y+9,4,col)
        line(208,y+9,222,y-14,4,col);line(220,y-24,229,y-25,4,col)
        line(190,y-18,203,y-18,4,col)
      }else if(answer){
        g.beginPath();g.moveTo(182,y-5);g.lineTo(185,y-29)
        g.lineTo(198,y-15);g.lineTo(221,y-15);g.lineTo(235,y-29)
        g.lineTo(238,y-5);g.quadraticCurveTo(244,y+24,210,y+26)
        g.quadraticCurveTo(176,y+24,182,y-5);g.stroke()
        for(const x of [198,222]){g.beginPath();g.arc(x,y,3.7,0,tau);g.fill()}
        line(208,y+9,212,y+9,5,col)
      }else{
        g.beginPath();g.roundRect(200,y-26,20,35,10);g.stroke()
        g.beginPath();g.arc(210,y-1,21,0,PI);g.stroke()
        line(210,y+19,210,y+26,5,col);line(196,y+26,224,y+26,5,col)
      }
      if(i===2)continue
      for(let j=0;j<101;j++){
        const u=j/100,x=571+8.73*j
        const env=i?exp(-13*abs(u-.19))+exp(-10*abs(u-.67)):sin(PI*u)**2
        const h=3+41*env*(.39+.61*abs(cos(11.1*j+5.3*sin(j))))
        line(x,y-h,x,y+h,5,col)
      }
    }
  })
}

function soundwalk({box,group}){
  const w=10.49,h=w*672/1536,y=3.512,z=-13.433
  box(coal,0,y,z-.094,w+.189,h+.207,.112)
  box(0xede9de,0,y+h/2+.174,z-.113,w+.288,.233,.327)
  box(gunmetal,0,y-h/2-.083,z-.119,w+.22,.139,.146)
  const slides=[fieldNotes(false),fieldNotes(true)]
  const paper=new T.MeshBasicMaterial({map:slides[0]})
  plane(group,'What does home sound like?',paper,0,y,z,w,h)
  const bars=103
  const wave=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
    new T.MeshBasicMaterial({color:0xbc5136}),bars)
  wave.name='Hummer · sketched meow'
  wave.frustumCulled=false
  group.add(wave)
  const guide=new T.Object3D()
  let called=false,elapsed=Infinity,wasCalling=false
  return (time,dt,player,action,age)=>{
    const call=action==='meow'&&atMic(player)
    if(call&&(!wasCalling||age<dt)){
      called=true
      elapsed=0
      paper.map=slides[1]
    }
    wasCalling=call
    elapsed+=dt
    if(elapsed<1.72||!called){
      for(let i=0;i<bars;i++){
        const u=i/(bars-1),a=elapsed-u*.855
        const decay=1-smoothstep(a,.07,.689)
        const env=sin(PI*u)**2
        const pitch=.67+.33*cos(tau*(22.76*u+2.78*sin(u*5.84)))
        const level=.021+.37*env*pitch
        const echo=.037*exp(-24*abs(u-.813))
        const size=!called?.014+.035*exp(-23*abs(u-(time*.37%1))):
          a<0?.008:.017+echo+level*(1+.46*decay*sin(a*23.45))
        guide.position.set((571+8.55*i-768)*w/1536,y+(336-561)*h/672,z+.012)
        guide.scale.set(.031,size*1.47,.016)
        guide.updateMatrix()
        wave.setMatrixAt(i,guide.matrix)
      }
      wave.instanceMatrix.needsUpdate=true
    }
    return elapsed
  }
}

export function buildLecture(r){
  terraces(r)
  lining(r)
  fieldBoard(r)
  const guests=benches(r)
  const fans=ceiling(r)
  const professor=lectern(r)
  const slide=soundwalk(r)
  // Follow a front-row sit from the open aisle. A wider view lets a
  // player see the recorder, the response and the professor together.
  r.shot((p,action,age,aspect)=>{
    const narrow=1-smoothstep(aspect,.52,1.36)
    if(action==='meow'&&atMic(p)){
      const z=max(-6.516,p.z+2.276)
      const eye=[lerp(.72,.058,narrow)+p.x*.41,lerp(.727,.976,narrow),lerp(z,-3.712,narrow)]
      const wideEnough=2*Math.atan(5.52/((13.433+eye[2])*aspect))*180/PI
      return {eye,aim:[lerp(-.872,-.147,narrow)+p.x*.213,1.763,-12.751],
        fov:Math.min(106,max(lerp(73,94,narrow),wideEnough)),aperture:.085,hideHint:true,linger:1.32}
    }
    if(action!=='sit'||abs(p.x+first)>.67||abs(p.z-front-chairOffset)>.406||
      abs(p.y-seatHeight-rise)>.081)return
    return {eye:[-1.15,1.906,-3.969],aim:[p.x-.147,1.32,p.z+.082],
      fov:lerp(53,63,narrow),aperture:.18,hideHint:true}
  })
  return (time,dt,player,dusk,action,age)=>{
    fans(time)
    const elapsed=slide(time,dt,player,action,age)
    const react=smoothstep(elapsed,.083,.463)*(1-smoothstep(elapsed,1.37,2.534))
    const explain=.16+.097*cos(time*.957)+.093*sin(time*2.273)
    professor.userData.gesture(explain+react*.791)
    for(let i=0;i<guests.length;i++){
      const v=elapsed-i*.126
      guests[i].userData.gesture(.57*smoothstep(v,.267,.733)*(1-smoothstep(v,.93,1.589)))
    }
  }
}
