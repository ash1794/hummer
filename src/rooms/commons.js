import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

// Shanghvi common area. The two pale routes around the drum stay clear
// from the entrance to the reading chairs along the far window.
export const commonsStyle={floor:0xe7dbcc,wall:0xece9dc,ceiling:0xeeece5}

const {sin,cos,PI,abs}=Math
const tau=2*PI
const milk=0xfffae7, walnut=0x65362e, ebony=0x382e32, brass=0xc59152
const scarlet=0xc85235, ink=0x173e60, sea=0x25698b,sky=0x408ea9
const leaves=[0x518355,0x315d44,0x73914b,0x9dba55]

function paint(w,h,draw){
  if(typeof document==='undefined')return new T.Texture()
  const cv=document.createElement('canvas')
  cv.width=w;cv.height=h
  draw(cv.getContext('2d'))
  const map=new T.CanvasTexture(cv)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.anisotropy=4
  return map
}

// A single fine-grained timber veneer runs around the column and over
// the tables. The ring seams are modelled separately to catch the light.
function veneer(r) {
  const {random,group,shadow,solid}=r
  const map=paint(512,512,g=>{
    for(let y=0;y<512;y+=32){
      g.fillStyle=['#ad643e','#c4875b','#ad724c','#ba8258','#a96243','#cd9563'][Math.floor(random()*6)]
      g.fillRect(0,y,512,32)
      for(let j=0;j<72;j++){
        const y0=y+random()*31,w=15+random()*229,x=random()*512
        g.strokeStyle=j%2?'#40242139':'#f4e6b533'
        g.lineWidth=.42+random()*1.17
        g.beginPath()
        g.moveTo(x,y0);g.bezierCurveTo(x+w*.43,y0-3,x+w*.62,y0+1,x+w,y0);g.stroke()
      }
    }
  })
  const wood=new T.MeshStandardMaterial({map,roughness:.46})
  const column=new T.Mesh(new T.CylinderGeometry(1.02,1.02,6.46,48,1,true),wood)
  column.name='Walnut drum'
  column.position.set(0,3.35,-.47)
  column.rotation.y=PI
  column.castShadow=column.receiveShadow=true
  group.add(column)
  const rings=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,48),new T.MeshStandardMaterial({roughness:.42}),8)
  const m=new T.Matrix4()
  function band(i,c,y,k,h){
    rings.setMatrixAt(i,m.makeScale(k,h,k).setPosition(0,y,-.47))
    rings.setColorAt(i,new T.Color(c))
  }
  band(0,ebony,.081,1.03,.157)
  band(1,brass,.163,1.036,.043)
  band(2,walnut,6.578,1.056,.23)
  for(let j=1;j<6;j++)band(j+2,0x673d34,.145+j*1.065,1.024,.016)
  rings.name='Column joints'
  group.add(rings)
  // Three chords are a closer fit than a square collider on a cylinder.
  solid(0,-.47,1.48,1.48,6.7)
  solid(0,-.47,2.04,.92,6.7)
  solid(0,-.47,.92,2.04,6.7)
  shadow(0,-.47,4.15,4.15,.51)
  return wood
}

function lattice(g){
  g.clearRect(0,0,256,256)
  g.lineWidth=5.5
  g.lineJoin='round'
  g.strokeStyle='#fff8d4'
  for(let i=0;i<2;i++)for(let j=0;j<2;j++){
    g.save();g.translate(64+i*128,64+j*128)
    for(let q=0;q<4;q++){
      g.beginPath()
      g.moveTo(-64,-64);g.lineTo(64,-64)
      g.moveTo(0,0);g.lineTo(0,-64)
      g.moveTo(0,0);g.lineTo(26,-64)
      g.moveTo(0,0);g.lineTo(64,-26)
      g.moveTo(0,0);g.lineTo(45,-45)
      g.moveTo(26,-64);g.lineTo(64,-26)
      g.moveTo(26,-64);g.lineTo(26,-26);g.lineTo(64,-26)
      g.stroke();g.rotate(PI/2)
    }
    g.restore()
  }
}

// The actual screen is a cut surface. Its cast shadow and the colour of
// the planting beyond change independently when evening light arrives.
function glazing(r) {
  const {random,box,group,solid}=r
  const garden=paint(1536,384,g=>{
    const haze=g.createLinearGradient(0,0,0,384)
    haze.addColorStop(0,'#94cbe0');haze.addColorStop(.4,'#ffe7ba')
    haze.addColorStop(.68,'#ffcf9a');haze.addColorStop(1,'#918249')
    g.fillStyle=haze;g.fillRect(0,0,1536,384)
    for(let x=0;x<1536;x+=224){
      const height=130+random()*64
      g.fillStyle='#bd7157';g.fillRect(x+8,height,211,190)
      g.fillStyle='#f8d1aa';g.fillRect(x+2,height-3,221,6)
      for(let u=0;u<6;u++)for(let j=0;j<4;j++){
        g.fillStyle=random()>.76?'#ffdb87':'#586c78'
        g.fillRect(x+21+u*31,height+14+j*41,13,22)
      }
    }
    for(let i=0;i<33;i++){
      const x=random()*1536,y=75+random()*180
      g.fillStyle='#6f5548';g.fillRect(x-4,y,8,320-y)
      for(let j=0;j<75;j++){
        const dx=(random()-.5)*138,dy=(random()-.5)*87
        g.fillStyle=['#537857','#689354','#8eae58','#aecc57','#dbdb65'][T.MathUtils.clamp(Math.floor(1.4-dy*.048+random()),0,4)]
        g.beginPath()
        g.ellipse(x+dx,y+dy,4+random()*18,7+random()*10,random()*PI,0,tau);g.fill()
      }
    }
    g.fillStyle='#799449';g.fillRect(0,306,1536,78)
    g.fillStyle='#efc59a';g.fillRect(0,344,1536,25)
    g.fillStyle='#e8f9f436';g.fillRect(0,0,1536,384)
    g.transform(1,0,-.64,1,0,0)
    for(let i=0;i<10;i++){
      g.fillStyle='#fffadd20';g.fillRect(i*195,0,38,384);g.fillRect(i*195+51,0,10,384)
    }
  })
  const vista=new T.MeshBasicMaterial({map:garden})
  const fretwork=paint(256,256,lattice)
  const shade=new T.MeshLambertMaterial({map:fretwork,alphaTest:.49,emissive:0x806742,emissiveIntensity:.23})
  function sheet(mat,x,y,z,w,h,yaw,name){
    const geo=new T.PlaneGeometry(w,h)
    if(mat===shade) {
      const uv=geo.attributes.uv
      for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*Math.round(w/1.35),uv.getY(i)*Math.round(h/1.35))
    }
    const mesh=new T.Mesh(geo,mat)
    mesh.position.set(x,y,z);mesh.rotation.y=yaw
    mesh.name=name
    if(mat===shade) {
      mesh.castShadow=true
      mesh.customDepthMaterial=new T.MeshDepthMaterial({map:fretwork,alphaTest:.43,side:T.DoubleSide,depthPacking:T.RGBADepthPacking})
    }
    group.add(mesh)
  }
  sheet(vista,0,3.1,-13.937,25.88,5.44,0,'Garden beyond the screen')
  sheet(shade,0,3.07,-13.67,25.73,5.27,0,'Pierced stone screen')
  for(let i=-6;i<=6;i++){
    box(milk,i*2.115,3.14,-13.587,.081,5.64,.122)
    box(0xb3986e,i*2.115-.053,3.14,-13.601,.035,5.62,.078)
  }
  for(const y of [.42,5.74])box(walnut,0,y,-13.57,25.8,.142,.25)
  box(0x916048,0,.239,-13.661,25.97,.477,.571)
  solid(0,-13.7,26,.69,.48)
  for(const s of [-1,1]){
    const yaw=-s*PI/2
    sheet(vista,s*12.963,3.12,0,27.69,5.33,yaw,'Garden glazing')
    sheet(shade,s*12.73,3.1,-9.66,7.9,5.3,yaw,'Returning screen')
    for(let j=0;j<=12;j++){
      const z=-13.53+j*2.26
      box(0x796654,s*12.822,3.16,z,.138,5.65,.093)
      box(0xcccabd,s*12.741,3.16,z,.037,5.66,.059)
    }
    box(0x644a40,s*12.768,.236,0,.466,.474,27.41)
    box(0x996743,s*12.67,.478,0,.665,.089,27.45)
    box(0xd7c7a9,s*12.812,4.374,0,.155,.073,27.54)
    solid(s*12.68,0,.66,27.7,.523)
  }
  const day=new T.Color(1.49,1.36,1.14),late=new T.Color(.52,.46,.69)
  return dusk=>vista.color.copy(day).lerp(late,dusk)
}

function terrazzo(r) {
  const {group,random}=r
  const map=paint(1248,1344,g=>{
    g.setTransform(48,0,0,48,624,672)
    function slab(color,...pts){
      g.beginPath()
      for(let i=0;i<pts.length;i+=2)g.lineTo(pts[i],pts[i+1])
      g.closePath();g.fillStyle=color;g.fill()
    }
    g.fillStyle='#ebdfcf';g.fillRect(-13,-14,26,28)
    slab('#536260',-13,-14,13,-14,13,-7.4,-13,-7.4)
    slab('#3a4b4b',-2.3,-7.4,2.22,-7.4,2.22,1.27,-1.73,9.7,-1.73,14,-6.18,14,-6.18,9.7,-2.3,1.27)
    for(const s of [-1,1]){
      slab(s===1?'#c5856a':'#7b9586',s*6.32,-7.4,s*9.08,-7.4,s*9.08,4.62,s*12.92,8.25,s*12.92,14,s*11.45,14,s*6.32,7.79)
      slab('#465657',s*9.08,-7.4,s*12.95,-7.4,s*12.95,5.74,s*9.08,2.22)
    }
    for(let i=-10;i<10;i++)for(let j=-11;j<11;j++){
      const x=i*1.38,z=j*1.38
      g.fillStyle=random()<.6?'#fff8d50c':'#22192209'
      g.fillRect(x,z,1.38,1.38)
      g.strokeStyle='#35292732';g.lineWidth=.012
      g.strokeRect(x,z,1.38,1.38)
    }
    g.save()
    g.transform(1,-.43,0,1,0,5.37)
    for(let j=-11;j<11;j++){
      g.fillStyle='#ffe9a62e';g.fillRect(3.14,2.26*j,10.2,2.1)
      g.fillStyle='#ffdd8819';g.fillRect(-3.51,2.26*j,6.52,2.1)
    }
    g.restore()
    g.resetTransform()
    for(let i=0;i<61000;i++) {
      g.fillStyle=i%2?'#2f242523':'#fffde335'
      g.fillRect(random()*1248,random()*1344,random()*2+.45,random()*1.2+.28)
    }
  })
  const floor=new T.Mesh(new T.PlaneGeometry(26,28),new T.MeshStandardMaterial({map,roughness:.37}))
  floor.name='Terrazzo with stone inlay'
  floor.rotation.x=-PI/2;floor.position.y=.003;floor.receiveShadow=true
  group.add(floor)
}

// Soft piping on upholstered edges makes the backrests read from below the
// tables. All cushions and all veneer tops use one draw per material.
function furnishings(r,wood){
  const {box,rod,shadow,solid,group,actor,spot,low}=r
  const cushions=[],surfaces=[]
  function finishBatch(items,geometry,material,name) {
    const mesh=new T.InstancedMesh(geometry,material,items.length)
    const m=new T.Matrix4(),q=new T.Quaternion(),s=new T.Vector3(),v=new T.Vector3(),angle=new T.Euler()
    items.forEach(([c,x,y,z,w,h,d,yaw=0,pitch=0],i)=>{
      q.setFromEuler(angle.set(pitch,yaw,0,'YXZ'))
      mesh.setMatrixAt(i,m.compose(v.set(x,y,z),q,s.set(w,h,d)))
      if(c)mesh.setColorAt(i,new T.Color(c))
    })
    mesh.name=name;mesh.receiveShadow=mesh.castShadow=true
    group.add(mesh)
  }
  function chair(x,z,a,tint,armchair=false,student=-1){
    const s=sin(a),c=cos(a)
    function local(u,v,y){return [x+u*c+v*s,y,z-u*s+v*c]}
    function cushion(t,u,v,y,w,h,d,tilt=0){
      cushions.push([t,...local(u,v,y),w,h,d,a,tilt])
    }
    if(armchair){
      box(ink,x,.313,z,1.42,.247,1.29,a)
      cushion(tint,0,-.08,.487,1.51,.396,1.34)
      cushion(tint,0,.15,.645,1.23,.198,1.111)
      cushion(tint,0,-.565,1.033,1.5,1.173,.354,-.095)
      cushion(tint,0,-.351,1.177,1.142,.803,.266,-.136)
      for(const k of [-1,1]){
        cushion(tint,k*.677,.015,.745,.24,.632,1.34)
        solid(x+c*k*.677,z-s*k*.677,abs(c)*.23+abs(s)*1.29,abs(s)*.23+abs(c)*1.29,1.046)
        for(const v of [-.45,.44])rod(0x554139,...local(k*.553,v,.118),.074,.231)
      }
      solid(x,z,1.483,1.339,.743)
      solid(x-.585*s,z-.585*c,abs(c)*1.46+abs(s)*.33,abs(s)*1.46+abs(c)*.33,1.607)
      shadow(x,z,2.39,2.27,.46)
    }else {
      for(const k of [-1,1]){
        for(const v of [-.31,.31]){
          box(walnut,...local(k*.336,v,.324),.081,.657,.086,a)
          rod(ebony,...local(k*.336,v,.038),.051,.073)
        }
        box(walnut,...local(k*.348,-.389,1.099),.081,1.092,.097,a,-.107)
      }
      box(walnut,...local(0,0,.562),.768,.136,.759,a)
      box(walnut,...local(0,-.446,1.612),.779,.089,.108,a,-.107)
      cushion(tint,0,.054,.679,.791,.151,.765)
      cushion(tint,0,-.411,1.173,.645,.803,.127,-.107)
      solid(x,z,.793,.78,.754)
      solid(x-.402*s,z-.402*c,abs(c)*.76+abs(s)*.134,abs(s)*.76+abs(c)*.134,1.656)
      shadow(x,z,1.39,1.35,.44)
    }
    if(student>=0){
      const slide=armchair?.335:.021
      actor(x+slide*s,z+slide*c,a,student)
      solid(x+slide*s,z+slide*c,.63,.61,2.18)
      if(armchair){
        // A two-leaf paperback, tipped towards the reader. The book stays
        // between the hands as the reader turns to follow a passing cat.
        const pitch=-.63
        for(const k of [-1,1]){
          const rot=a+k*.177
          box(k===1?0xb55a3a:0xb84c35,...local(k*.173,1.12,1.287),.352,.452,.037,rot,pitch)
          box(milk,...local(k*.169,1.094,1.302),.331,.415,.045,rot,pitch)
        }
        box(0xd48a47,...local(0,1.147,1.283),.042,.45,.05,a,pitch)
        box(milk,...local(.187,1.158,1.36),.157,.084,.018,a+.177,pitch)
      }
    }
  }
  function round(x,z,radius,top){
    const k=radius
    rod(ebony,x,.069,z,k*.573,.11)
    rod(brass,x,.122,z,k*.524,.042)
    rod(0x513735,x,top*.48,z,.112,top-.155)
    rod(walnut,x,top-.132,z,k*.976,.125)
    surfaces.push([null,x,top-.053,z,k,.106,k])
    solid(x,z,k*1.8,k*1.12,top)
    solid(x,z,k*1.12,k*1.8,top)
    shadow(x,z,k*2.89,k*2.81,.34)
  }
  function laptop(x,z,a){
    const s=sin(a),c=cos(a)
    box(0x949698,x,1.259,z,.883,.036,.602,a)
    box(0x454348,x-.065*s,1.282,z-.065*c,.767,.013,.309,a)
    box(0x6c7072,x+.174*s,1.282,z+.174*c,.264,.012,.13,a)
    box(0x5a5d63,x-.367*s,1.532,z-.367*c,.879,.573,.041,a,-.23)
    box(0x9bcdd8,x-.342*s,1.535,z-.342*c,.810,.495,.017,a,-.23)
    for(let j=0;j<4;j++){
      const v=-.327+.019*j
      box(0xc2f3ec,x+v*s,1.671-j*.079,z+v*c,.601-.048*j,.023,.016,a,-.23)
    }
  }
  function stack(x,z,y) {
    for(let j=0;j<3;j++){
      const a=.127*j-.14
      box([0xb23f36,0x377776,0xe7a545][j],x,y+.054+j*.109,z,.635,.107,.795,a)
      box(milk,x+.02,y+.054+j*.109,z,.609,.074,.804,a)
    }
  }
  function mug(x,z,y,tint){
    rod(tint,x,y+.146,z,.133,.289)
    rod(milk,x,y+.288,z,.136,.016)
    rod(0x663f2d,x,y+.298,z,.117,.009)
    for(const dy of [.066,.226])box(tint,x+.173,y+dy,z,.16,.042,.046)
    box(tint,x+.233,y+.146,z,.044,.199,.047)
  }

  // Reading nooks. The two open ends of the centre banquette are
  // intentionally left free for an approach from the aisle.
  for(const s of [-1,1]){
    for(const i of [0,1]){
      const x=s*(5.28+i*1.57)
      chair(x,-11.56,0,i?sea:sky,true,s<0&&i===1?3:-1)
    }
    chair(s*9.32,-9.31,-s*PI/2,sea,true,s>0?4:-1)
    round(s*6.12,-9.27,.879,.779)
    stack(s*6.37,-9.38,.779)
    mug(s*5.79,-9.11,.779,0xd78747)
  }
  spot(5.28,-11.225,'loaf','Rest in a blue armchair')

  // Reading tables with terracotta and ivory chairs flank the main aisle.
  for(const [x,z,chairs,student] of [
    [-6.34,7.22,[0,1,2],-1],[6.6,7.67,[0,1,2,3],-1],
    [-8.79,1.37,[0,1,3],2],[8.67,1.94,[1,2,3],-1],
    [-4.31,-3.46,[0,1,2,3],-1],[4.94,-4.03,[0,2,3],1]
  ]){
    round(x,z,1.367,1.239)
    for(const k of chairs){
      const a=k*PI/2,l=1.91+(k===0?.18:0)
      chair(x+l*sin(a),z+l*cos(a),a+PI,k%3===2||k===3?milk:scarlet,false,k===chairs.at(-1)?student:-1)
    }
    if(student>=0)laptop(x-.801,z,-PI*.5)
    if(x*z>0)stack(x+.66,z+.48,1.239)
    else mug(x+.461,z-.638,1.239,0xae4732)
  }
  spot(3.04,6.45,'stretch','Stretch beside the study table')
  finishBatch(cushions,new RoundedBoxGeometry(1,1,1,1,.156),new T.MeshStandardMaterial({roughness:.94}),'Upholstered seating')
  finishBatch(surfaces,new T.CylinderGeometry(1,1,1,low?22:36),wood,'Walnut tabletops')
}

// Tall glazed cases at the transition from study tables to the soft seats.
// Shelf spines sit behind separate stiles and a faint grazing reflection.
function displays({box,rod,ball,solid,shadow,random,group}){
  const colors=[0x556575,0x6085a4,0x853932,0xb66440,0xdfb457,0x7e9673,0xb3825d,0x438896,0xd2c6a4]
  const pane=new T.MeshBasicMaterial({color:0x8ad9fd,transparent:true,opacity:.098,depthWrite:false})
  for(const s of [-1,1]){
    const x=s*11.436,z=-3.365,yaw=-s*PI/2
    box(milk,x+s*.104,1.912,z,1.316,3.824,3.627)
    box(0x36444a,x-s*.572,1.993,z,.101,3.332,3.376)
    box(0x4c3735,x-s*.054,.113,z,1.36,.195,3.48)
    for(let j=0;j<6;j++){
      const level=.39+.539*j
      box(0xb98c61,x-s*.759,level,z,.38,.055,3.356)
      for(let k=0;k<23;k++){
        const h=.308+random()*.149,zz=z+(k-11)*.139
        if(k===5||k===17||k===11)continue
        box(colors[Math.floor(random()*colors.length)],x-s*.768,level+.029+h/2,zz,.241,h,.108)
        if(k%3===0)box(milk,x-s*.896,level+h*.736,zz,.014,.027,.097)
      }
    }
    for(const i of [-1,0,1]){
      box(0xd2c5a8,x-s*.961,1.993,z+i*1.679,.114,3.387,.094)
      if(i!==0)rod(brass,x-s*1.089,1.746,z+i*.122,.032,.54)
    }
    for(const y of [.312,3.664])box(0xd2c5a8,x-s*.971,y,z,.146,.098,3.462)
    const glass=new T.Mesh(new T.PlaneGeometry(3.294,3.284),pane)
    glass.name='Glazed bookcase'
    glass.position.set(x-s*.934,1.989,z);glass.rotation.y=yaw
    group.add(glass)
    solid(x-s*.1,z,1.746,3.63,3.827)
    shadow(x,z,3.79,5.21,.52)
    for(const zz of [-12.18,11.66]){
      const xx=11.37*s
      rod(0x72503e,xx,.086,zz,.528,.164)
      rod(0xd2b992,xx,.488,zz,.558,.741)
      rod(0x62432e,xx,.848,zz,.51,.052)
      for(let i=0;i<16;i++){
        const a=i*2.4,k=.14+.47*(i/16),h=2.12-i*.069
        ball(leaves[i%4],xx+sin(a)*k*.72,.85+h*.48,zz+cos(a)*k*.72,.216,h,.142,a,k*.99)
      }
      shadow(xx,zz,1.96,1.87,.39);solid(xx,zz,1.069,1.069,.875)
    }
    // At the return wall a low sill and book rail flank the paired exit.
    const cx=s*7.23
    box(0x8a5f49,cx,1.887,13.876,9.62,3.774,.155)
    box(0x5c3f37,cx,1.926,13.76,8.91,3.093,.113)
    for(let i=-4;i<=4;i++){
      const xx=cx+i*.989
      box(0xd2b483,xx,1.965,13.631,.91,2.928,.193)
      for(let j=0;j<3;j++){
        const y=.98+j*.927
        box(0x543b33,xx,y,13.519,.803,.793,.049)
        box(colors[(i+j*3+11)%colors.length],xx,y,13.443,.57,.69,.147)
        box(milk,xx,y+.19,13.36,.459,.043,.039)
        box(brass,xx,y-.034,13.359,.265,.189,.04)
        box(0xbe9267,xx,y-.355,13.421,.848,.071,.402)
      }
    }
    box(milk,cx,3.766,13.689,9.631,.106,.502)
    solid(cx,13.576,9.69,.794,3.832)
  }
}

function ceiling({box,rod,group}){
  // Within the cove the grid and the off-white acoustic panels share a map.
  const grid=paint(256,256,g=>{
    g.fillStyle='#e4e1db';g.fillRect(0,0,256,256)
    g.fillStyle='#e9e8e1';g.fillRect(1,1,127,127)
    g.fillStyle='#d8d8d2';g.fillRect(129,129,127,127)
    for(let i=0;i<2;i++){
      g.fillStyle='#8d8782';g.fillRect(i*128,0,1.8,256);g.fillRect(0,i*128,256,1.8)
    }
  })
  grid.repeat.set(9,10)
  const panels=new T.Mesh(new T.PlaneGeometry(23.6,25.53),new T.MeshLambertMaterial({map:grid,emissive:0x383635}))
  panels.rotation.x=PI/2;panels.position.y=6.604;panels.name='Acoustic ceiling grid'
  group.add(panels)
  for(const s of [-1,1]){
    box(0x39383a,s*11.832,6.304,0,.311,.691,25.85)
    box(0x39383a,0,6.304,s*12.798,23.494,.691,.312)
    box(milk,s*12.317,5.829,0,1.381,.244,27.978)
    box(milk,0,5.829,s*13.224,23.236,.244,1.548)
    box(0xe9cfa8,s*11.629,5.957,0,.081,.061,25.807)
    box(0xe9cfa8,0,5.957,s*12.47,23.236,.061,.081)
  }
  const size=6,n=3*size
  const blades=new T.InstancedMesh(new T.BoxGeometry(1.157,.044,.171),new T.MeshStandardMaterial({color:milk}),n)
  const heads=[]
  const lights=new T.InstancedMesh(new T.BoxGeometry(.937,.049,.907),new T.MeshBasicMaterial({color:0xfff8db}),12)
  const m=new T.Matrix4()
  let k=0
  for(const x of [-8.51,-2.84,2.84,8.51])for(const z of [-9.63,0,9.63]){
    box(0xb3b4ac,x,6.563,z,1.09,.091,1.068)
    lights.setMatrixAt(k++,m.makeTranslation(x,6.503,z))
  }
  for(const x of [-7.55,0,7.55])for(const z of [-5.56,5.56]){
    const y=5.454
    rod(milk,x,6.421,z,.146,.328)
    rod(0xa2917f,x,5.96,z,.036,.928)
    rod(milk,x,y,z,.251,.224)
    rod(0x9b8974,x,y-.113,z,.204,.038)
    rod(milk,x,y-.171,z,.148,.078)
    heads.push([x,z])
  }
  blades.name='Ceiling fans'
  blades.frustumCulled=false
  lights.name='Recessed lights'
  group.add(blades,lights)
  function rotate(time){
    for(let i=0;i<size;i++)for(let j=0;j<3;j++){
      const a=time*(2.93+.08*i)+j*tau/3+i
      const [x,z]=heads[i]
      blades.setMatrixAt(i*3+j,m.makeRotationY(a).setPosition(x+cos(a)*.738,5.433,z-sin(a)*.738))
    }
    blades.instanceMatrix.needsUpdate=true
  }
  rotate(0)
  return rotate
}

export function buildCommons(r) {
  terrazzo(r)
  const wood=veneer(r)
  const light=glazing(r)
  furnishings(r,wood)
  displays(r)
  const animate=ceiling(r)
  return (time,dt,player,dusk)=>{
    animate(time)
    light(dusk)
  }
}
