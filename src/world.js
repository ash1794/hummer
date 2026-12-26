import * as T from 'three'
import {blocks, planStreets,randomSeed} from './layout.js'
import {PLAN} from './scale.js'
import {building,gate,backdrop} from './architecture.js'
import {placeProps} from './props.js'
import {createPerches} from './perches.js'
import {createTrees} from './trees.js'
import {createGarden} from './garden.js'
import {createLife} from './life.js'
import {lawnSpot} from './lawn.js'
import {pavedGround,paving} from './paving.js'
import {skyLight,petals} from './atmosphere.js'
import {createGround,navigatorFor} from './physics.js'

const pi=Math.PI, tau=pi*2
const {cos,sin,floor,abs}=Math
function drawGround(scene,terrain,low){
  const density=low?8:16,cv=document.createElement('canvas')
  cv.width=160*density;cv.height=240*density
  const g=cv.getContext('2d'),random=randomSeed()
  g.scale(density,density);g.translate(80,125)
  g.fillStyle='#879652';g.fillRect(-80,-125,160,240)
  for(let i=0;i<3200;i++){
    g.fillStyle=['#b5c85033','#51864a26','#ded14624','#44794c19'][i%4]
    g.beginPath()
    g.ellipse(random()*160-80,random()*240-125,random()*3+1,random()*5+1,random()*pi,0,tau)
    g.fill()
  }
  // The field slopes down in the geometry as well as on the illustrated campus plan.
  g.save();g.translate(-46,0);g.scale(1,17/18)
  const grad=g.createRadialGradient(0,0,0,0,0,18)
  grad.addColorStop(0,'#869d4f');grad.addColorStop(.8,'#77954b')
  grad.addColorStop(.86,'#6f884b');grad.addColorStop(1,'#92a154')
  g.fillStyle=grad;g.beginPath();g.arc(0,0,18,0,tau);g.fill()
  g.beginPath();g.arc(0,0,13.5,0,tau)
  g.strokeStyle='#f0ebb7';g.lineWidth=.14;g.stroke()
  g.fillStyle='#d4ae63';g.fillRect(-1.4,-7,2.8,14)
  g.fillStyle='#fff9db'
  for(const z of [-5.9,5.9])g.fillRect(-1.36,z,2.72,.16)
  g.restore()
  // Hand-set paving bands. Draw all borders before the stones, so crossings meet.
  for(const [x1,z1,x2,z2,w] of planStreets) {
    g.beginPath();g.moveTo(x1,z1);g.lineTo(x2,z2)
    g.strokeStyle='#966c53';g.lineWidth=w+.46/PLAN;g.lineCap='square';g.stroke()
  }
  for(const [x1,z1,x2,z2,w] of planStreets){
    const length=Math.hypot(x2-x1,z2-z1)
    const road=w*PLAN>=10
    g.save();g.translate(x1,z1);g.rotate(Math.atan2(z2-z1,x2-x1))
    g.fillStyle=road?'#887f77':'#ba9c81'
    g.fillRect(-.05,-w/2,length+.1,w)
    if(road){
      g.fillStyle='#d7c9ac'
      for(let x=.5;x<length-1;x+=4.6)g.fillRect(x,-.06,2.1,.12)
    }else{
      const rows=Math.round(w*PLAN/.61),step=w/rows
      const palette=['#c3ad93','#c5a995','#bfa38c','#b7a28e','#cdb499','#c3a68e']
      for(let j=0;j<rows;j++){
        const edge=rows>5&&(j===0||j===rows-1)
        let x=0
        while(x<length){
          const s=Math.min(length-x,(x===0&&j%2)?step:step*1.86)
          g.fillStyle=edge?'#9f694f':palette[floor(random()*palette.length)]
          g.fillRect(x,-w/2+j*step,s+.01,step+.01)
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
  // Draw local occlusion at simulation scale on the same plan texture.
  g.scale(1/PLAN,1/PLAN)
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
  const grass=new T.Mesh(pavedGround(terrain),paving(tex))
  grass.receiveShadow=true;scene.add(grass)
  const beyond=new T.Mesh(new T.PlaneGeometry(1130,1130).rotateX(-pi/2),new T.MeshLambertMaterial({color:0x809b56}))
  beyond.position.y=-2.5;scene.add(beyond)
  return ao
}

function instancer(scene,geometry,cast=true,material=null){
  const data=[]
  function add(c,x,y,z,w,h,d,ry=0,rx=0,rz=0){data.push([c,x,y,z,w,h,d,ry,rx,rz])}
  add.finish=()=>{
    if(!data.length)return
    const obj=new T.Object3D(),color=new T.Color()
    const batch=new T.InstancedMesh(geometry,material||new T.MeshStandardMaterial({roughness:.78}),data.length)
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
  const inch=instancer(scene,new T.BoxGeometry()),rod=instancer(scene,new T.CylinderGeometry(.92,1,1,14))
  const sprig=instancer(scene,new T.IcosahedronGeometry(1,0),false)
  const lamps=instancer(scene,new T.IcosahedronGeometry(1,2),false,new T.MeshStandardMaterial({emissive:0xe29556,emissiveIntensity:.14,roughness:.46}))
  const beds=[]
  const solid=terrain.solid
  function bush(x,z,r=.76,bloom=false){
    ao(x,z,r*1.6,r*1.5,.54)
    beds.push([x,z,r,bloom])
  }
  function garden(x1,z1,x2,z2,scale=1,onPlan=true){
    if(onPlan){x1*=PLAN;z1*=PLAN;x2*=PLAN;z2*=PLAN}
    const n=Math.ceil(Math.hypot(x1-x2,z1-z2)/1.15)
    for(let i=0;i<=n;i++)bush(x1+(x2-x1)*i/n,z1+(z2-z1)*i/n,(.67+rng()*.34)*scale,i%4!==2)
  }
  function bench(x,z,a=0){
    const place=(c,xx,y,zz,w,h,d)=>inch(c,x+cos(a)*xx+sin(a)*zz,y,z+cos(a)*zz-sin(a)*xx,w,h,d,a)
    for(const side of [-1,1]){
      place(0x463e38,side*1.29,.312,0,.16,.64,1.05)
      place(0x3c3e38,side*1.29,.84,-.453,.133,1.14,.13)
      place(0x504238,side*1.61,.87,.16,.085,.43,.085)
      place(0x534539,side*1.61,1.065,-.06,.12,.082,.78)
    }
    for(let j=0;j<4;j++)place(j%2?0x885538:0x995f3c,0,.69,-.357+j*.246,3.56,.102,.219)
    for(let j=0;j<2;j++)place(j?0x966141:0x80543c,0,1.04+j*.244,-.456,3.55,.203,.114)
    const rev=abs(sin(a))>.5
    ao(x,z,rev?1.18:2.46,rev?2.46:1.18,.57)
    terrain.bench(x,z,a)
  }
  function hoopSeats(x,z){
    // Pairs of curved steel frames join the facing seats on Central Pathway.
    const green=0x285748,radius=2.54,arc=1.995,count=22
    inch(0xaa6644,x,.013,z,4.3,.026,5.32)
    for(let j=0;j<8;j++)inch(j%2?0xc37d57:0xd38759,x,.026,z+(j-3.5)*.649,4.16,.024,.631)
    for(const side of [-1,1]){
      bench(x,z+side*1.89,side===1?pi:0)
      const u=x+side*1.61
      for(let i=0;i<count;i++){
        const a=arc*((i+.5)*2/count-1)
        inch(green,u,1.93+radius*cos(a),z+radius*sin(a),.105,.125,2*radius*sin(arc/count)+.015,0,a)
      }
      for(const end of [-1,1]){
        inch(green,u,.375,z+end*2.09,.14,.75,.29)
        inch(green,u,.215,z+end*1.96,.15,.1,.68)
      }
    }
    for(const a of [-.52,0,.52])inch(green,x,1.93+radius*cos(a),z+radius*sin(a),3.25,.081,.097,0,a)
  }
  function lamp(x,z){
    x*=PLAN;z*=PLAN
    const dark=0x34403e
    rod(dark,x,2.21,z,.075,4.42,.075)
    rod(dark,x,.45,z,.173,.9,.173)
    rod(0xb68445,x,.82,z,.189,.12,.189)
    rod(dark,x,4.28,z,.34,.093,.34)
    lamps(0xe3d4b4,x,4.61,z,.294,.4,.294)
    rod(dark,x,4.92,z,.4,.104,.4)
    rod(0xb48143,x,5.02,z,.181,.103,.181)
    solid(x,z,.25,.25,5);ao(x,z,.65,.65)
  }
  const trees=[]
  function tree(x,z,kind='green',size=8.5){
    x*=PLAN;z*=PLAN;size*=1.54
    trees.push([x,z,size,kind])
    const trunk=(kind==='palm'?.05:.075)*size
    solid(x,z,trunk,trunk,size);ao(x,z,size*.55,size*.46,.41);ao(x,z,2.12,2.12,.74)
  }
  for(const [x,z,k,s] of [
    [-19,65,'orange',10],[-.9,62.87,'orange',9],[-28,67,'green',9],[1,71,'green',10],[-35,67,'pink',9],[-54,67,'gold',9],
    [-14.8,50,'green',7.6],[-4,54,'pink',8],[-14.65,33.84,'orange',8.5],[1,46,'green',8.8],[-22.23,47.35,'green',8.7],[-1,35,'gold',9.6],
    [-17,23,'pink',8],[-4,23,'green',9],[-28,14,'green',9.4],[2,11,'orange',8.5],[-24,-14,'gold',9],[3,-14,'pink',8.6],
    [8.4,-20,'green',8.7],[-5,-24,'orange',10],[-7.1,-33,'palm',10],[1.55,-34,'palm',10],
    [-53,19,'pink',9.4],[-58,12,'green',7.4],[-62,-12,'orange',10],[-33,-15,'green',8],
    [-66,21,'green',8.7],[-66.5,54,'orange',9.5],[-47,56,'green',9],[-30,54,'green',8.4],
    [-29,-48,'green',8.4],[-29,-26,'pink',7.7],[-63,-43,'orange',10],[11,-63,'green',8.7],[-18,-63,'orange',9.3],
    [10,55,'orange',9.8],[22,56,'pink',9],[40,49,'orange',10],[57,65,'green',9.6],[-22,72,'palm',12],[8,72,'palm',12],
    [-49,72,'palm',10],[-19,99,'green',9],[-1,99,'orange',8],[32,99,'green',10],[51,99,'pink',10],
    [-20,-75,'green',10.5],[0,-74,'orange',10],[14,-78,'palm',10],[-56,-112.8,'green',8],[-38,-112.8,'green',8],
    [23,-111,'palm',10],[31,-111,'palm',11]
  ])tree(x,z,k,s)
  for(const [x,z] of [
    [40,39],[40,31],[40,19],[39,7],[39,-9],[38,-20],[38,-30],[39,-41],
    [38,-51],[38,-61],[41,-76],[41,-104],[28,45],[28,10],[27,-64],[27,-51]
  ])tree(x,z,pick(['green','orange','pink','green','palm']),8.2+rng()*2.7)
  // Kachnar line the entry road. Some trees have just begun flowering.
  for(let z=-111;z<101;z+=14)tree(64,z,pick(['kachnar','kachnar','pink']),9.4+rng()*2)
  for(let i=-121;i<=112;i+=12)for(const s of [-1,1])if(s<0||Math.min(abs(i-102),abs(i+112))>10)trees.push([s*(80+rng()*6)*PLAN,i*PLAN,16+rng()*9,'green',true])
  for(let i=-70;i<73;i+=13)for(const z of [-129,118])trees.push([i*PLAN,z*PLAN,18+rng()*8,'green',true])
  for(const [x,z,a] of [
    [-15,56,pi/2],[-5,47,-pi/2],[-14,38,pi/2],[-5,29,-pi/2],[-14,14.7,pi],
    [-18,69,pi],[-2,69,pi],[-22.5,10.5,pi/2],[-22.5,-10.5,pi/2],[-29,-9,-pi/2],[-35,19.6,0],[-56,56,pi],
    [-2,-27,0],[-1.8,-31.5,pi],[8.5,-33,0],[24,-74,pi],[37,-10.7,-pi/2],[36,7,-pi/2],[28,15,pi/2],
    [36,49.4,-pi/2],[36,-59.3,pi/2],[27,-46,pi/2],[-64,56,pi],[-22,-76,pi/2]
  ])bench(x*PLAN,z*PLAN,a)
  hoopSeats(-5*PLAN,38.5*PLAN)
  for(const x of [-14,-6])for(const z of [20,43.4,53,66])lamp(x,z)
  for(const z of [14,31,49,-8,-24,-39])lamp(7.6,z)
  for(const z of [-102,-80,-67,-41,-18,-8,8,42,51])lamp(z===-67||z===-18?33.15:33.9,z)
  for(const x of [-65,-54,-38,-27,-17,1,14,27,48,61]){
    if(x!==48)lamp(x,x===1?66.7:x>7&&x<56?56.1:63.6)
    lamp(x,-68.6)
  }
  for(const [x,z,u,v,s] of [
    [-24,79,-15,79],[-1,79,11,79],[-55,79,-45,79],[-39,79,-31,79],
    [14,79,15,79],[27,79,33,79],[39,79,44,79],[50,79,55,79],
    [-20,67,-16,67],[0,66,3,66],[-18,64,-14,64],[-5,64,-1,64],
    [-15.8,50,-15.8,53,.85],[-3.5,49,-3.5,54,.82],[-22.9,52,-22.9,56],
    [-15.1,29,-15.1,32],[-4,20,-4,26],[8,30,8,36],[8,41,8,47],[8,5,8,15],[14.3,-33,14.3,-26],[14.3,-20,14.3,-10],
    [-26,14,-35,14],[-28,-35,-28,-23],
    [-66,-54,-66,20],[-54,64,-34,64],[12,55,24,55],[44,73,54,73],[10,73,29,73],
    [-17,-79,-8,-79],[5,-79,14,-79],[-20,14,-17,14],[-4,14,0,14]
  ])garden(x,z,u,v,s)
  // Keep the paths through the residence courtyards and across every door clear.
  for(const [kind,x,z,w,d,,,name] of blocks){
    if(kind!=='residence'||!name.startsWith('RH'))continue
    for(const side of [-1,1])garden(x-d/2-1.35,z+3*side,x-d/2-1.35,z+side*(w/2-1.2),.76,false)
  }
  // Low planters frame the bottom tread. They also keep through traffic
  // on the crosswalk instead of taking a shortcut over the stairs.
  const [,lx,lz,,ld]=blocks.find(b=>b[0]==='library')
  for(const x of [lx-4.92,lx+4.92]){
    const z=lz+ld/2+.96
    inch(0xa55036,x,.35,z,1.04,.7,1.52)
    inch(0xf1ca93,x,.74,z,1.16,.10,1.62)
    inch(0x51382b,x,.8,z,.92,.04,1.39)
    for(let i=0;i<7;i++){
      const t=i*2.4
      sprig(i%2?0x7fa436:0x568339,x+.27*sin(t),.89+.04*i,z+.46*cos(t),.38,.34,.37,t)
      sprig(i%2?0xf4ae32:0xe74c36,x+.34*sin(t),1.21+.04*i,z+.48*cos(t),.09,.066,.09,t)
    }
    solid(x,z,1.16,1.62,.8)
  }
  // Brick walls, sandstone caps, and a few climbing spots.
  function wall(x,z,w,d,h){
    x*=PLAN;z*=PLAN
    if(w>d)w*=PLAN
    else d*=PLAN
    inch(0x995840,x,h/2,z,w,h,d)
    inch(0xd5b596,x,h,z,w+.075,.14,d+.075)
    solid(x,z,w,d,h+.07)
    const n=Math.ceil(Math.max(w,d)/3.6)
    for(let i=0;i<=n;i++){
      const a=x+(w>d?(i/n-.5)*w:0),b=z+(w>d?0:(i/n-.5)*d)
      inch(0x8a4d39,a,h*.56,b,.57,h*1.12,.57)
      inch(0xe6cfb0,a,h*1.12,b,.64,.115,.64)
    }
  }
  for(let x=-75;x<74;x+=14.9){wall(x+7.45,-121,14.9,.42,2.65);wall(x+7.45,111,14.9,.42,2.65)}
  wall(-75,-5,.42,232,2.65);wall(74,-4,.42,196,2.65)
  wall(-23,38,.47,16,1.09);wall(-28,2,.56,14,1.03);wall(-21,64,6,.45,.87)
  wall(-.5,64,6,.45,.87);wall(-60,64,7,.45,.95);wall(-27,-50,.5,11,.94)
  wall(40,34,.5,4,1.2);wall(-2,-21,7,.4,1.05)
  // Wickets stand at both ends of the cricket strip.
  for(const z of [-5.7*PLAN,5.7*PLAN]){
    const h=terrain.base(-46*PLAN,z)
    for(let s=-1;s<=1;s++)rod(0xe7d6a2,-46*PLAN+.15*s,h+.61,z,.036,1.22,.036)
    inch(0xe1b571,-46*PLAN,h+1.228,z,.4,.052,.084)
  }
  inch.finish();rod.finish();sprig.finish();lamps.finish()
  return {woods:createTrees(scene,trees,low,terrain),garden:createGarden(scene,beds,terrain,low)}
}

export function createWorld(low){
  const scene=new T.Scene(),terrain=createGround()
  const lights=skyLight(scene,low)
  const ao=drawGround(scene,terrain,low)
  for(const [kind,x,z,w,d,h,turn,name] of blocks){
    const block=building(kind,w,d,h,name)
    block.name=name||kind;block.rotation.y=turn*pi/2;block.position.set(x,0,z)
    scene.add(block)
    // Keep gameplay, routing and the camera on the same recessed wall layout.
    // The building describes its footprint in local coordinates, including piers.
    if(block.userData.solids){
      const nx=Math.round(sin(turn*pi/2)),nz=Math.round(cos(turn*pi/2))
      for(const [u,v,width,depth,top] of block.userData.solids){
        terrain.solid(x+nz*u+nx*v,z-nx*u+nz*v,turn%2?depth:width,turn%2?width:depth,top)
      }
    }else if(kind==='academic'){
      for(const sign of [-1,1]) terrain.solid(x+sign*(w+7*PLAN)/4,z,(w-7*PLAN)/2,d,h)
    }else terrain.solid(x,z,turn%2?d:w,turn%2?w:d,h)
    if(kind==='library'){
      const front=z+d/2,back=front-2.36,span=8.6
      for(const side of [-1,1])terrain.solid(x+side*3.835,back+.49,.58,.58,1.6)
      for(let i=0;i<7;i++){
        const edge=front+1.2-.37*i
        terrain.solid(x,(edge+back)/2,span,edge-back,.14*(i+1))
      }
    }
  }
  for(const z of [102,-112]){
    const entry=gate(17.4,z===102?1:2)
    entry.position.set(73.2*PLAN,0,z*PLAN);entry.rotation.y=-pi/2
    scene.add(entry)
    for(const s of [-1,1])terrain.solid(73.2*PLAN,z*PLAN+s*6.346,2.82,4.7,3.8)
  }
  backdrop(scene)
  const details=placeProps(scene,terrain.solid)
  const climbs=createPerches(scene,terrain,low)
  const {woods,garden}=streetscape(scene,terrain,ao,low)
  const life=createLife(scene,terrain),drift=petals(scene,low)
  const route=navigatorFor(terrain)
  function update(t,dt,camera,player,action,age,dusk,motion){
    lights.update(t,camera,player,dusk)
    details?.update?.(t,dusk,player,camera,motion)
    woods.update(t,dt,player,camera.position,camera)
    garden.update(t,camera,player)
    climbs.update(t,camera,player)
    life.update(t,dt,player,action,age);drift(t,player)
  }
  return {scene,terrain,lights,route,update,lawnSpot,perches:climbs.perches,listeners:life.listeners}
}
