import * as T from 'three'
import {blocks, streets, randomSeed, clamp} from './layout.js'
import {building,gate} from './architecture.js'
import {placeProps} from './props.js'
import {createTrees} from './trees.js'
import {createLife} from './life.js'
import {skyLight,petals} from './atmosphere.js'
import {createGround,navigatorFor} from './physics.js'

const pi=Math.PI, tau=pi*2
const {cos,sin,floor,abs}=Math
function drawGround(scene,terrain,low){
  const density=low?8:12,cv=document.createElement('canvas')
  cv.width=160*density;cv.height=240*density
  const g=cv.getContext('2d'),random=randomSeed()
  g.scale(density,density);g.translate(80,125)
  g.fillStyle='#98b44d';g.fillRect(-80,-125,160,240)
  for(let i=0;i<3200;i++){
    g.fillStyle=['#b5c85033','#51864a26','#ded14624','#44794c19'][i%4]
    g.beginPath()
    g.ellipse(random()*160-80,random()*240-125,random()*3+1,random()*5+1,random()*pi,0,tau)
    g.fill()
  }
  // The field slopes down in the geometry as well as on the illustrated campus plan.
  g.save();g.translate(-46,0);g.scale(1,17/18)
  const grad=g.createRadialGradient(0,0,0,0,0,18)
  grad.addColorStop(0,'#8db448');grad.addColorStop(.8,'#82aa40')
  grad.addColorStop(.86,'#6d9544');grad.addColorStop(1,'#92b149')
  g.fillStyle=grad;g.beginPath();g.arc(0,0,18,0,tau);g.fill()
  g.beginPath();g.arc(0,0,13.5,0,tau)
  g.strokeStyle='#f0ebb7';g.lineWidth=.14;g.stroke()
  g.fillStyle='#d4ae63';g.fillRect(-1.4,-7,2.8,14)
  g.fillStyle='#fff9db'
  for(const z of [-5.9,5.9])g.fillRect(-1.36,z,2.72,.16)
  g.restore()
  // Hand-set paving bands. Draw all borders before the stones, so crossings meet.
  for(const [x1,z1,x2,z2,w] of streets) {
    g.beginPath();g.moveTo(x1,z1);g.lineTo(x2,z2)
    g.strokeStyle='#bb7653';g.lineWidth=w+.46;g.lineCap='square';g.stroke()
  }
  for(const [x1,z1,x2,z2,w] of streets){
    const length=Math.hypot(x2-x1,z2-z1)
    const road=w>=6
    g.save();g.translate(x1,z1);g.rotate(Math.atan2(z2-z1,x2-x1))
    g.fillStyle=road?'#ab8c79':'#c19176'
    g.fillRect(-.05,-w/2,length+.1,w)
    if(road){
      g.fillStyle='#e8cf9d'
      for(let x=.5;x<length-1;x+=4.6)g.fillRect(x,-.06,2.1,.12)
    }else{
      const rows=Math.round(w/.61),step=w/rows
      const palette=['#ecc39a','#edc69d','#ebbb8f','#e6b68a','#f1cca0','#ecbf95']
      for(let j=0;j<rows;j++){
        const edge=rows>5&&(j===0||j===rows-1)
        let x=0
        while(x<length){
          const s=Math.min(length-x,(x===0&&j%2)?step:step*1.86)
          g.fillStyle=edge?'#d9906a':palette[floor(random()*palette.length)]
          g.fillRect(x,-w/2+j*step,Math.max(0,s-.026),step-.024)
          x+=s
        }
      }
    }
    g.restore()
  }
  for(let i=0;i<70000;i++){
    const x=random()*160-80,z=random()*240-125
    g.fillStyle=i%2?'rgba(66,46,24,.10)':'rgba(255,250,187,.18)'
    g.fillRect(x,z,.09+random()*.26,.085)
  }
  // Ambient contact at the base of walls, trees, benches and low foliage.
  function ao(x,z,xr,zr,alpha=.45){
    g.save();g.translate(x,z);g.scale(xr,zr);g.globalAlpha=alpha
    const shadow=g.createRadialGradient(0,0,0,0,0,1)
    shadow.addColorStop(0,'#351b28');shadow.addColorStop(.53,'rgba(42,48,39,.47)');shadow.addColorStop(1,'rgba(67,67,37,0)')
    g.fillStyle=shadow;g.fillRect(-1,-1,2,2);g.restore()
  }
  for(const [,x,z,w,d,,angle] of blocks){
    const width=angle%2?d:w,depth=angle%2?w:d
    g.fillStyle='rgba(79,41,29,.055)'
    for(let i=0;i<11;i++)g.fillRect(x-width/2-i*.29,z-depth/2-i*.29,width+.58*i,depth+.58*i)
    g.fillStyle='#d79775';g.fillRect(x-width/2-.56,z-depth/2-.56,width+1.12,depth+1.12)
  }
  const tex=new T.CanvasTexture(cv)
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8
  const geo=new T.PlaneGeometry(160,240,160,240).rotateX(-pi/2).translate(0,0,-5)
  const pts=geo.getAttribute('position')
  for(let i=0;i<pts.count;i++){
    const x=pts.getX(i),z=pts.getZ(i)
    if(abs(x+46)<=18&&abs(z)<=17)pts.setY(i,terrain.base(x,z))
  }
  geo.computeVertexNormals()
  const grass=new T.Mesh(geo,new T.MeshLambertMaterial({map:tex}))
  grass.receiveShadow=true;scene.add(grass)
  const beyond=new T.Mesh(new T.PlaneGeometry(500,500).rotateX(-pi/2),new T.MeshLambertMaterial({color:0x7f9d47}))
  beyond.position.y=-1.5;scene.add(beyond)
  return ao
}

function instancer(scene,geometry,cast=true,material=null){
  const data=[]
  function add(c,x,y,z,w,h,d,ry=0,rx=0,rz=0){data.push([c,x,y,z,w,h,d,ry,rx,rz])}
  add.finish=()=>{
    if(!data.length)return
    const obj=new T.Object3D(),color=new T.Color()
    const batch=new T.InstancedMesh(geometry,material||new T.MeshLambertMaterial({flatShading:true}),data.length)
    data.forEach(([c,x,y,z,w,h,d,ry,rx,rz],i)=>{
      obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.rotation.set(rx,ry,rz,'YXZ');obj.updateMatrix()
      batch.setMatrixAt(i,obj.matrix);batch.setColorAt(i,color.setHex(c))
    })
    batch.castShadow=cast;batch.receiveShadow=true
    scene.add(batch);data.length=0
    return batch
  }
  return add
}

function streetscape(scene,terrain,ao,low){
  const rng=randomSeed(73),pick=a=>a[floor(rng()*a.length)]
  const inch=instancer(scene,new T.BoxGeometry()),rod=instancer(scene,new T.CylinderGeometry(.92,1,1,7))
  const sprig=instancer(scene,new T.IcosahedronGeometry(1,0),false)
  const lamps=instancer(scene,new T.IcosahedronGeometry(1,1),false,new T.MeshBasicMaterial())
  const stones=instancer(scene,new T.DodecahedronGeometry(1,0),true)
  const green=[0x3a824a,0x578a32,0x92b739,0x69a13d,0x437840]
  const flower=[0xffc24a,0xf46130,0xff8964,0xec497f,0xfff0ca]
  const solid=terrain.solid
  function bush(x,z,r=.76,bloom=false){
    ao(x,z,r*1.6,r*1.5,.54)
    const h=.65*r
    stones(pick(green),x,h*.71,z,r,h,r*.85,rng()*pi)
    const n=low?5:10
    for(let j=0;j<n;j++){
      const a=tau*j/n,s=.19+rng()*.36
      const q=x+r*cos(a)*.81,b=z+r*sin(a)*.75
      sprig(pick(green),q,h*(1.04+rng()*.35),b,r*s,.62*s*r,.78*s*r,a)
      if(bloom&&j%2===0){
        const tone=pick(flower)
        for(let i=0;i<(low?1:3);i++)
          sprig(tone,q+rng()*.26-.12,h*(1.44+rng()*.27),b+rng()*.3-.18,.103,.098,.125,a)
      }
    }
  }
  function garden(x1,z1,x2,z2,scale=1){
    const n=Math.ceil(Math.hypot(x1-x2,z1-z2)/1.15)
    for(let i=0;i<=n;i++)bush(x1+(x2-x1)*i/n,z1+(z2-z1)*i/n,(.67+rng()*.34)*scale,i%4!==2)
  }
  function bench(x,z,a=0){
    const place=(c,xx,y,zz,w,h,d)=>inch(c,x+cos(a)*xx+sin(a)*zz,y,z+cos(a)*zz-sin(a)*xx,w,h,d,a)
    for(const side of [-1,1]){
      place(0x4b3d33,side*1.29,.312,0,.16,.64,1.05)
      place(0x3c3e38,side*1.29,.84,-.453,.133,1.14,.13)
      place(0x504238,side*1.61,.87,.16,.085,.43,.085)
      place(0x534539,side*1.61,1.065,-.06,.12,.082,.78)
    }
    for(let j=0;j<4;j++)place(j%2?0xb45c32:0xe88c48,0,.69,-.357+j*.246,3.56,.102,.219)
    for(let j=0;j<2;j++)place(j?0xe48545:0xd77238,0,1.04+j*.244,-.456,3.55,.203,.114)
    const rev=abs(sin(a))>.5
    ao(x,z,rev?1.18:2.46,rev?2.46:1.18,.57)
    solid(x,z,rev?1:3.5,rev?3.5:1,.742)
    solid(x-sin(a)*.47,z-cos(a)*.47,rev?.14:3.4,rev?3.4:.14,1.395)
  }
  function lamp(x,z){
    const dark=0x264346
    rod(dark,x,2.21,z,.075,4.42,.075)
    rod(dark,x,.45,z,.173,.9,.173)
    rod(0xb68445,x,.82,z,.189,.12,.189)
    rod(dark,x,4.28,z,.34,.093,.34)
    lamps(0xffe7a0,x,4.61,z,.294,.4,.294)
    rod(dark,x,4.92,z,.4,.104,.4)
    rod(0xb48143,x,5.02,z,.181,.103,.181)
    solid(x,z,.25,.25,5);ao(x,z,.65,.65)
  }
  const trees=[]
  function tree(x,z,kind='green',size=8.5){
    trees.push([x,z,size,kind])
    solid(x,z,.48,.48,10);ao(x,z,size*.55,size*.46,.43);ao(x,z,1.26,1.26,.75)
    for(let j=0;j<22;j++){
      const a=tau*rng(),r=.7+rng()*2.8
      sprig(kind==='orange'?0xe87131:kind==='pink'?0xea86a5:pick([0xc5ac40,0xd5be63,0xab9a36]),x+r*cos(a),.026,z+r*sin(a),.082,.013,.042,a)
    }
  }
  for(const [x,z,k,s] of [
    [-19,65,'orange',10],[0,64,'orange',9],[-28,67,'green',9],[11,65,'green',10],[-35,67,'pink',9],[-54,67,'orange',9],
    [-15.5,53,'green',8.8],[-4,54,'pink',8],[-21,49,'orange',9],[1,46,'green',8.8],[-20,36,'green',8.7],[-1,35,'orange',9.6],
    [-17,23,'pink',8],[-4,23,'green',9],[-28,14,'green',9.4],[2,11,'orange',8.5],[-24,-14,'orange',9],[3,-14,'pink',8.6],
    [-16,-23,'green',8.7],[-5,-24,'orange',10],[-18,-34,'palm',10],[0,-34,'palm',10],
    [-53,19,'pink',9.4],[-58,12,'green',7.4],[-62,-12,'orange',10],[-33,-15,'green',8],
    [-66,21,'green',8.7],[-65,56,'orange',9.5],[-47,56,'green',9],[-30,54,'green',8.4],
    [-29,-48,'green',8.4],[-29,-26,'pink',7.7],[-61,-42,'orange',10],[11,-63,'green',8.7],[-18,-63,'orange',9.3],
    [10,55,'orange',9.8],[22,56,'pink',9],[42,64,'orange',10],[55,66,'green',9.6],[-23,76,'palm',12],[8,76,'palm',12],
    [-49,77,'palm',10],[-19,97,'green',9],[-3,97,'orange',9.4],[33,97,'green',10],[51,96,'pink',10],
    [-20,-75,'green',10.5],[0,-74,'orange',10],[14,-78,'palm',10],[-56,-116,'green',8],[-38,-116,'green',8],
    [23,-111,'palm',10],[31,-111,'palm',11]
  ])tree(x,z,k,s)
  for(const z of [48,34,19,6,-8,-22,-36,-52,-64,-82,-101]){
    tree(39,z,pick(['green','orange','pink','green']),8.2+rng()*2.7)
    if(z>0||z<-10)tree(28,z+2,pick(['palm','green','green']),7.8+rng()*2.8)
  }
  for(let z=-111;z<101;z+=14)tree(64,z, pick(['green','palm','orange']),9.4+rng()*2)
  for(let i=-121;i<=112;i+=12)for(const s of [-1,1])trees.push([s*(80+rng()*6),i,10+rng()*6,'green',true])
  for(let i=-70;i<73;i+=13)for(const z of [-129,118])trees.push([i,z,12+rng()*5,'green',true])
  for(const [x,z,a] of [[-15,58,pi/2],[-5,47,-pi/2],[-14,38,pi/2],[-5,29,-pi/2],[-14,17,pi],
    [-19,69,pi],[-1,69,pi],[-23,5,pi/2],[-23,-5,pi/2],[-29,-9,-pi/2],[-35,17.3,0],[-56,57,pi],
    [-19,-27,0],[-5,-34,pi],[10,-33,0],[24,-73,pi],[38,-12,-pi/2],[38,5,-pi/2],[30,17,pi/2],
    [42,58,pi],[40,-62,-pi/2],[27,-46,pi/2],[-64,59,pi],[-25,-76,pi/2]])bench(x,z,a)
  for(const x of [-14, -6])for(const z of [20,39,56,66])lamp(x,z)
  for(const z of [14,29,49,-5,-22,-38])lamp(7.6,z)
  for(let z=-102;z<60;z+=17)lamp(36.7,z)
  for(const x of [-65,-54,-38,-27,-17,1,14,27,48,61]){lamp(x,63.6);lamp(x,-64.6)}
  for(const [x,z,u,v,s] of [
    [-24,78,-15,78],[-1,78,11,78],[-57,78,-36,78],[-20,67,-16,67],[0,66,12,66],
    [-18,64,-14,64],[-5,64,-1,64],[-15.8,50,-15.8,55,.85],[-3.5,48,-3.5,54,.82],
    [-22,52,-22,56],[-16,25,-16,32],[-4,20,-4,26],[8,28,8,47],[8,5,8,17],[8,-23,8,-6],
    [-23,-41,-12,-41],[3,-41,13,-41],[-22,-33,-18,-33],[-26,14,-35,14],[-28,-35,-28,-22],
    [41,2,41,20],[41,35,41,50],[41,-32,41,-15],[41,-61,41,-46],[41,-100,41,-81],
    [-66,-54,-66,20],[-54,64,-34,64],[25,63,29,63],[41,68,58,68],[25,72,36,72],
    [-17,-79,-8,-79],[5,-79,14,-79],[-20,14,-17,14],[-4,14,0,14]
  ])garden(x,z,u,v,s)
  // Brick walls, sandstone caps, and a few climbing spots.
  function wall(x,z,w,d,h){
    inch(0xbb5437,x,h/2,z,w,h,d)
    inch(0xf3c29f,x,h,z,w+.075,.14,d+.075)
    solid(x,z,w,d,h+.07)
    const n=Math.ceil(Math.max(w,d)/3.6)
    for(let i=0;i<=n;i++){
      const a=x+(w>d?(i/n-.5)*w:0),b=z+(w>d?0:(i/n-.5)*d)
      inch(0xa94631,a,h*.56,b,.57,h*1.12,.57)
      inch(0xffdcac,a,h*1.12,b,.64,.115,.64)
    }
  }
  for(let x=-75;x<74;x+=14.9){wall(x+7.45,-121,14.9,.42,2.65);wall(x+7.45,111,14.9,.42,2.65)}
  wall(-75,-5,.42,232,2.65);wall(74,-4,.42,196,2.65)
  wall(-23,38,.47,16,1.09);wall(-28,2,.56,14,1.03);wall(-22,64,9,.45,.87)
  wall(3,64,14,.45,.87);wall(-60,64,7,.45,.95);wall(-25,-50,.5,11,.94)
  wall(39,44,.5,9,1.2);wall(-18,-25,7,.4,1.05)
  // Wickets stand at both ends of the cricket strip.
  for(const z of [-5.7,5.7]){
    for(let s=-1;s<=1;s++)rod(0xf7dfad,-46+.15*s,-.76,z,.036,.86,.036)
    inch(0xf3bc66,-46,-.306,z,.4,.052,.084)
  }
  inch.finish();rod.finish();sprig.finish();stones.finish();lamps.finish()
  return createTrees(scene,trees)
}

export function createWorld(low){
  const scene=new T.Scene(),terrain=createGround()
  const lights=skyLight(scene,low)
  const ao=drawGround(scene,terrain,low)
  for(const [kind,x,z,w,d,h,turn,name] of blocks){
    const block=building(kind,w,d,h,name)
    block.name=name;block.rotation.y=turn*pi/2;block.position.set(x,0,z)
    scene.add(block)
    if(kind==='academic'){
      for(const sign of [-1,1]) terrain.solid(x+sign*(w+7)/4,z,(w-7)/2,d,h)
    }else terrain.solid(x,z,turn%2?d:w,turn%2?w:d,h)
  }
  for(const z of [102,-112]){
    const entry=gate(17.4)
    entry.position.set(73.2,0,z);entry.rotation.y=-pi/2
    scene.add(entry)
    for(const s of [-1,1])terrain.solid(73.2,z+s*6.346,2.82,4.7,3.8)
  }
  placeProps(scene,terrain.solid)
  const woods=streetscape(scene,terrain,ao,low)
  const life=createLife(scene),drift=petals(scene,low)
  const route=navigatorFor(terrain)
  function update(t,dt,camera,player,action,age,dusk){
    lights.update(t,camera,player,dusk)
    woods.update(t,dt,player,camera.position)
    life.update(t,dt,player,action,age);drift(t,player)
  }
  return {scene,terrain,lights,route,update}
}
