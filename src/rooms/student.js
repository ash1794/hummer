import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

import {paint,plane,batch} from './kit.js'

export const studentStyle={floor:0xdacbb6,wall:0xf0e5d2,ceiling:0xf5f1ea}

const {PI,sin,cos,abs,atan2,sqrt,hypot,exp}=Math
const {lerp,smoothstep,clamp}=T.MathUtils
const tau=PI*2
const ink=0x302934,iron=0x34323a,coffee=0x643324,wood=0x9c5931,birch=0xdfb880
const cream=0xf4e7cf,steel=0x94a4ab,gold=0xe5a34a,coral=0xe9513d,scarlet=0xbc2735
const sides=[-1,1]
const screenZ=2.04,seatX=2.45
const atShow=p=>abs(p.y-.734)<.061&&abs(p.x-seatX-.132)<.733&&abs(p.z-screenZ-.13)<1.748

// A hone on the pale limestone blurs the source of each highlight. Project
// the grazing rays to the windows, ceiling lamps and warm panelling so the
// reflection moves with the viewer without drawing the room a second time.
function floor({group,random}) {
  const map=paint(768,768,g=>{
    for(let i=0;i<4;i++)for(let j=0;j<4;j++){
      const k=218+Math.floor(random()*9)
      g.fillStyle='rgb('+k+','+(k-10)+','+(k-23)+')'
      g.fillRect(i*192,j*192,192,192)
      g.fillStyle='#837971a4'
      g.fillRect(i*192,j*192,192,1)
      g.fillRect(i*192,j*192,1,192)
      g.fillStyle='#fffbf3b8'
      g.fillRect(i*192,j*192+1,192,1)
    }
    for(let i=0;i<520;i++){
      const x=900*random()-90,y=800*random()-61
      g.beginPath();g.moveTo(x,y)
      let u=x,v=y
      for(let k=0;k<19;k++){
        u+=3+random()*4;v+=random()*7-1.38
        g.lineTo(u,v)
      }
      g.strokeStyle=i%2?'#8b68470b':'#fff5ec15';g.lineWidth=random()*1.23+.37;g.stroke()
    }
    for(let k=0;k<31000;k++){
      g.fillStyle=k%2?'#f9f8fd32':'#836d5816'
      g.fillRect(random()*768,random()*768,1+random()*.94,random()*1.33)
    }
  },true)
  map.repeat.set(3.25,3.5)
  const mat=new T.MeshStandardMaterial({map,roughness:.384,metalness:.028})
  const evening={value:0}
  mat.onBeforeCompile=shader=>{
    shader.uniforms.evening=evening
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nvarying vec3 tile;').replace('#include <project_vertex>',
      '#include <project_vertex>\ntile=(modelMatrix*vec4(position,1.)).xyz;')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec3 tile;\nuniform float evening;')
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 ray=normalize(tile-cameraPosition);
        ray.y=abs(ray.y);
        vec3 travel=(vec3(12.91,6.68,13.67)-sign(ray)*tile)/max(vec3(.001),abs(ray));
        float dist=min(min(travel.x,travel.y),travel.z);
        vec3 hit=tile+ray*dist;
        float rough=.069+.034*dist;
        float graze=pow(1.-ray.y,3.);
        vec2 cell=abs(mod(hit.xz+vec2(2.67,2.31),vec2(5.34,4.62))-vec2(2.67,2.31));
        float lights=(1.-smoothstep(.45,.9+rough,max(cell.x,cell.y)))*smoothstep(5.88,6.68,hit.y);
        float panes=1.-smoothstep(-13.65,-12.85,hit.z);
        float crossBrace=abs(abs(mod(hit.x+3.2,6.4)-3.2)-abs(hit.y-3.28));
        float view=panes*(.56+.44*smoothstep(.1,.42+rough,crossBrace));
        float glassWall=1.-smoothstep(-12.65,-10.,hit.x);
        vec3 sheen=vec3(.27,.145,.073)*smoothstep(9.,12.3,hit.x);
        sheen+=vec3(.16,.221,.245)*glassWall;
        sheen+=mix(vec3(.74,.84,.9),vec3(.73,.299,.125),evening)*view;
        sheen+=vec3(.96,.91,.85)*lights;
        float power=(graze*.169+.053)*(.8+.2*smoothstep(.1,.9,hit.y));
        totalEmissiveRadiance+=sheen*power;
        diffuseColor.rgb*=1.-graze*.105;
      `)
  }
  mat.customProgramCacheKey=()=> 'student-honed-limestone'
  const marble=plane(group,'Honed limestone',mat,0,.006,0,26,28,0,-PI/2)
  marble.receiveShadow=true
  return dusk=>{evening.value=dusk}
}

function courtyard({group,box,random,solid}){
  const map=paint(1536,384,g=>{
    const sky=g.createLinearGradient(0,0,0,384)
    for(const [k,c] of [[0,'#9ac7da'],[.57,'#fbefce'],[1,'#d7d5bc']])sky.addColorStop(k,c)
    g.fillStyle=sky;g.fillRect(0,0,1536,384)
    for(const [x,y,w] of [[0,129,231],[226,152,203],[429,186,128],[762,202,281],[1043,152,372],[1415,126,173]]){
      g.fillStyle='#c48d71';g.fillRect(x,y,w,254)
      g.fillStyle='#b07e69';g.fillRect(x,y-4,w,4)
      for(let i=x+9;i<x+w-26;i+=42)for(let j=y+9;j<372;j+=41){
        g.fillStyle='#7c9393';g.fillRect(i,j,24,28)
        g.fillStyle='#eac8a2';g.fillRect(i-1,j,26,3)
      }
    }
    for(let k=0;k<28;k++){
      const x=random()*1536,y=118+random()*181,r=29+random()*82
      g.fillStyle='#827e5d';g.fillRect(x-5,y,9,384-y)
      for(let i=0;i<108;i++){
        const u=random()*tau,v=sqrt(random())*r
        g.fillStyle=['#73916d','#809b65','#9aaa66','#afbc7d','#c8c582'][Math.floor(random()*5)]
        g.beginPath();g.arc(x+v*cos(u),y+v*sin(u)*.66,7+random()*18,0,tau);g.fill()
      }
    }
    g.fillStyle='#fff1d938';g.fillRect(0,0,1536,384)
    const haze=g.createLinearGradient(0,200,0,384)
    haze.addColorStop(0,'#ffefd300');haze.addColorStop(1,'#f2f1dab0')
    g.fillStyle=haze;g.fillRect(0,0,1536,384)
  })
  const vista=new T.MeshBasicMaterial({map})
  plane(group,'Trees beyond the cross braces',vista,0,3.35,-13.961,26,6.7)
  const blind=paint(384,640,g=>{
    for(let i=0;i<640;i++){
      g.fillStyle=i%3?'#eceddec0':'#d9dfcda9'
      g.fillRect(0,i,384,1)
    }
    g.fillStyle='#afa89eaf';g.fillRect(0,624,384,9)
  })
  const woven=new T.MeshBasicMaterial({map:blind,opacity:.79,transparent:true,depthWrite:false})
  for(let j=-4;j<=4;j++){
    box(steel,j*3.2,3.34,-13.801,.082,6.62,.139)
    if(j<4){
      const h=[2.32,4.98,5.04,3.55,4.61,4.66,2.23,2.24][j+4]
      plane(group,'Solar shade',woven,(j+.5)*3.2,6.66-h/2,-13.716,3.135,h)
      box(0xa29c8d,(j+.5)*3.2,6.66-h,-13.683,3.139,.053,.052)
    }
  }
  for(const y of [.184,6.46])box(0xa29175,0,y,-13.537,25.9,.237,.545)
  for(const c of [-9.6,-3.2,3.2,9.6]){
    for(const s of sides){
      box(0xc1b79c,c,3.32,-13.495+s*.105,.341,8.79,.204,0,0,s*.782)
      box(0xe1dcca,c+s*.091,3.306,-13.395+s*.105,.081,8.74,.049,0,0,s*.782)
    }
  }
  solid(0,-13.598,26,.796,6.7)
  const day=new T.Color(0xfffdf2),dusk=new T.Color(0xbb8185)
  return k=>vista.color.copy(day).lerp(dusk,k)
}

function shell({group,box,rod,random,sign},light){
  // Long, fine grain follows the boards behind the display and the desk.
  const timber=paint(1024,512,g=>{
    const palette=['#d8b58c','#d6b890','#dfbe98','#d4b28e','#ddbd98','#d0b18c']
    for(let i=0;i<8;i++){
      const y=i*64
      g.fillStyle=palette[Math.floor(random()*palette.length)]
      g.fillRect(0,y,1024,64)
      for(let j=0;j<124;j++){
        const x=random()*1024,y0=y+random()*63,w=83+random()*308
        g.beginPath();g.moveTo(x,y0)
        g.bezierCurveTo(x+w*.36,y0+random()*3,x+w*.65,y0-random()*5,x+w,y0)
        g.strokeStyle=j%3?'#80553824':'#fff9dc58';g.lineWidth=.29+random()*.68;g.stroke()
      }
      g.fillStyle='#90684c';g.fillRect(0,y,1024,1.53)
      g.fillStyle='#faead5';g.fillRect(0,y+1.53,1024,1.2)
      for(let j=i%3*141;j<1024;j+=512){
        g.fillStyle='#77543d7a';g.fillRect(j,y,1.11,64)
      }
    }
  },true)
  timber.repeat.set(2.2,1.03)
  const panel=new T.MeshStandardMaterial({map:timber,roughness:.69})
  plane(group,'Oak wall',panel,12.962,3.35,0,28,6.7,-PI/2).receiveShadow=true
  plane(group,'Oak return',panel,0,3.35,13.975,26,6.7,PI).receiveShadow=true
  for(const s of sides){
    box(0x9c8972,s*12.927,.093,0,.141,.186,27.96)
    box(0xcbb699,s*12.907,6.591,0,.173,.207,27.96)
    box(0x9c8972,s*7.44,.095,13.898,11.09,.188,.156)
  }
  for(const x of [-10.68,-5.34,0,5.34,10.68]){
    for(let j=-2;j<=2;j++){
      const z=4.62*j
      box(0xd2cdc3,x,6.647,z,1.54,.098,1.488)
      light(0xfff6ec,x,6.585,z,1.427,.045,1.384)
      if(j%2===1||j===-1){
        box(0x777673,x+1.66,6.664,z,.477,.046,.622)
        for(let k=-3;k<=3;k++)box(cream,x+1.66,6.631,z+k*.072,.471,.022,.035)
      }
    }
  }
  for(const z of [-11.31,-6.93,-2.31,2.31,6.93,11.31]){
    rod(0xd4cec5,0,6.655,z,.123,.084)
    rod(0xa5a5a3,0,6.597,z,.073,.077)
  }
  sign('STUDENT COMMONS',-4.16,2.57,13.833,3.37,.58,PI,0x7a2e31)
}

// Supports are oriented with the long axis of each module. The top,
// armrests and back have separate collision surfaces for a four-paw landing.
function sofas(r,soft) {
  const {box,rod,actor,shadow,solid,spot}=r
  function sofa(x,z,a,n,cloth,arms=true) {
    const s=sin(a),c=cos(a),length=n*1.328
    const pos=(u,y,v)=>[x+u*c+v*s,y,z-u*s+v*c]
    const stop=(u,v,w,d,h)=>{
      const [px,,pz]=pos(u,0,v)
      solid(px,pz,abs(c)*w+abs(s)*d,abs(s)*w+abs(c)*d,h)
    }
    const bases=[scarlet,coral].includes(cloth)?0x843039:0x514246
    const w=length+(arms?.36:0)
    box(coffee,...pos(0,.24,0),w-.089,.146,1.255,a)
    for(const u of [-(w/2-.16),w/2-.16])for(const v of [-.48,.48]) {
      box(coffee,...pos(u,.107,v),.104,.209,.124,a)
      rod(0x4f4041,...pos(u,.029,v),.064,.046)
    }
    soft(bases,...pos(0,.392,-.02),w,.286,1.354,a)
    soft(bases,...pos(0,.981,-.576),w,1.223,.264,a,-.058)
    for(let i=0;i<n;i++){
      const u=(i-(n-1)/2)*1.328
      soft(cloth,...pos(u,.604,.152),1.32,.26,1.124,a)
      soft(cloth,...pos(u,1.115,-.432),1.32,.997,.309,a,-.147)
      soft(cloth,...pos(u,.548,.695),1.28,.056,.049,a)
    }
    if(arms)for(const k of sides){
      soft(cloth,...pos(k*(length/2+.079),.755,.015),.216,.962,1.381,a)
      stop(k*(length/2+.079),.014,.211,1.353,1.232)
    }
    stop(0,.132,length,1.161,.734)
    stop(0,-.507,w,.399,1.623)
    shadow(x,z,abs(c)*(w+1.52)+abs(s)*2.41,abs(s)*(w+1.52)+abs(c)*2.41,.48)
  }
  sofa(seatX,screenZ,PI/2,4,coral)
  sofa(-3.88,-11.31,0,3,scarlet)
  sofa(-7.25,-9.44,PI/2,2,scarlet,false)
  sofa(7.33,-11.34,0,3,scarlet)
  sofa(10.24,-9.36,-PI/2,2,scarlet,false)
  sofa(4.63,-7.41,PI,2,0x98585d,false)
  sofa(-6.62,5.81,PI/2,3,scarlet)
  const friend=actor(seatX+.238,screenZ-1.84,PI/2+.104,2)
  solid(seatX+.312,screenZ-1.82,.958,.764,2.095)
  spot(seatX+.32,screenZ+.13,'sit','Sit for the puppet show',.734)
  spot(-4.17,-11.22,'nap','Nap by the courtyard window',.734)
  const rear=actor(7.83,-11.156,-.049,4)
  solid(7.83,-11.057,.655,.833,2.176)
  return {friend,rear}
}

function plants({box,rod,ball,solid,shadow,random}){
  for(const [x,z,s] of [[11.64,8.26,1.22],[11.72,-5.983,.886],[-6.55,10.94,1],[-7.58,-1.91,.871],[-1.69,-12.25,.83]]){
    box(cream,x,.399*s,z,.877*s,.798*s,.886*s)
    box(0xd2be9e,x,.082*s,z,.801*s,.161*s,.83*s)
    box(0x654539,x,.808*s,z,.791*s,.024*s,.813*s)
    for(let j=0;j<16;j++){
      const a=2.4*j,w=.103+random()*.124,h=.29+random()*.96
      const l=.228+(.96-h)*.318
      const dx=sin(a),dz=cos(a)
      rod(0x4d7046,x+dx*l*s*.53,(.79+h*.397)*s,z+dz*l*s*.53,.017*s,hypot(h*.814,l)*s,a,atan2(l,h*.833))
      ball([0x305f39,0x5f8c42,0x859c40,0x527033][j%4],x+dx*l*s,(.83+.875*h)*s,z+dz*l*s,w*1.22*s,h*.73*s,.061*s,a,.35+l*1.04)
    }
    solid(x,z,.87*s,.875*s,.802*s)
    shadow(x,z,2.13*s,2.01*s,.48)
  }
}

function clubRoom(r,soft){
  const {group,box,rod,shadow,solid,actor,sign}=r
  // A frosted band across the clear glazing leaves the project team and
  // their furniture visible above and below its softly graded edge.
  const mist=paint(512,512,g=>{
    const glass=g.createLinearGradient(0,0,0,512)
    for(const [stop,c] of [[0,'#bde5db2f'],[.48,'#cfebea2b'],[.67,'#b0cccb8e'],[.71,'#c5d9d691'],[.89,'#a2c8c631'],[1,'#d3ffff55']])glass.addColorStop(stop,c)
    g.fillStyle=glass;g.fillRect(0,0,512,512)
    g.fillStyle='#daeeed87'
    for(const y of [318,322,326,379,384])g.fillRect(0,y,512,1.7)
    for(let i=0;i<9;i++){
      g.fillStyle=i%3?'#dafeff19':'#e9fffc37'
      g.beginPath();g.moveTo(i*73,0);g.lineTo(i*73+11,0);g.lineTo(i*73-16,124);g.lineTo(i*73-24,124);g.fill()
    }
  })
  const glass=new T.MeshStandardMaterial({map:mist,transparent:true,depthWrite:false,roughness:.192,metalness:.17})
  const edge=-8.29,front=13.86,rear=-5.78,w=front-rear,middle=(front+rear)/2
  solid(edge,middle,.145,w,6.7)
  solid(-10.61,rear,4.77,.127,6.7)
  plane(group,'Meeting room · frosted glass',glass,edge,3.353,middle,w,6.66,PI/2)
  plane(group,'Meeting room · return',glass,-10.614,3.353,rear,4.647,6.66,PI)
  box(0xaa9e8c,edge,6.547,middle,.144,.231,w)
  box(steel,edge,.105,middle,.111,.21,w)
  for(let j=0;j<=7;j++)box(0x8a928d,edge,3.348,rear+j*w/7,.071,6.61,.037)
  for(const y of [1.27,2.63])box(iron,edge+.087,y,8.58,.182,.071,.066)
  box(steel,edge+.196,1.956,8.58,.057,1.442,.067)
  box(wood,-10.69,1.192,3.76,1.629,.146,8.63)
  for(const z of [.25,3.9,7.29]){
    box(iron,-10.65,.605,z,1.342,1.112,.072)
    shadow(-10.65,z,3.395,2.154,.42)
  }
  for(const s of sides)for(let j=0;j<4;j++){
    const z=.635+j*2.13,x=-10.69+s*1.362
    soft(j===0?scarlet:0x3f4853,x,.641,z,.805,.178,.835)
    rod(iron,x,.329,z,.073,.641)
    box(iron,x,.103,z,.567,.111,.47)
    soft(0x313a42,x+s*.376,1.053,z,.141,.948,.823)
    if(j===1&&s<0)actor(x,z,PI/2,0)
    if(j===3&&s>0)actor(x,z,-PI/2,3)
  }
  box(0x4d5951,-12.875,2.475,3.61,.158,2.793,7.891)
  box(0xeee3cb,-12.783,2.475,3.61,.045,2.64,7.771)
  sign('STORYBOARDS',-12.735,3.332,3.64,3.143,.487,PI/2,0x374b4d)
  for(let i=0;i<6;i++){
    const z=.858+i*1.11
    box([0xdb7956,0xe3ac54,0x679792][i%3],-12.744,2.327,z,.041,.695,.933)
    for(let k=0;k<3;k++)box(0x534b4c,-12.714,1.827-k*.116,z,.028,.027,.764-k*.11)
  }
  for(const x of [-12.32,-9.1])box(0x866d59,x,.69,-3.24,.227,1.39,1.017)
  box(wood,-10.73,1.374,-3.24,3.592,.136,1.168)
}

function coffeeTables({box,rod,solid,shadow}){
  function table(x,z,w,d,y,withPapers){
    box(0x703c2c,x,y/2-.035,z,w-.1,y-.089,d-.098)
    box(wood,x,y-.049,z,w,.098,d)
    box(0x542e24,x,.034,z,w-.181,.068,d-.18)
    for(let i=0;i<3;i++)box(0x8c4d2d,x+(i-1)*w*.25,y+.002,z,.009,.004,d-.04)
    if(withPapers){
      for(let j=0;j<3;j++){
        const v=j*.044,x0=x+w*.106,z0=z-d*.145
        box([ink,0x728a76,0xdd903f][j],x0,y+.022+v,z0,.766,.044,.946,j*.134)
        box(cream,x0,y+.023+v,z0,.768,.024,.949,j*.134)
      }
      rod(0xe5dfce,x-w*.159,y+.136,z+d*.188,.122,.266)
      rod(coffee,x-w*.159,y+.274,z+d*.188,.103,.009)
    }
    solid(x,z,w,d,y)
    shadow(x,z,w+1.184,d+1.076,.58)
  }
  table(4.674,screenZ,1.33,4.127,.783,true)
  table(4.674,screenZ+3.111,1.33,1.198,.676,false)
  table(-4.153,-8.782,2.684,1.215,.619,false)
  table(-4.243,5.624,1.269,2.745,.616,true)
  table(7.317,-8.654,2.107,1.432,.725,true)
  table(11.927,11.974,1.186,3.344,.749,false)
}

function projectDesk(r,soft,light){
  const {box,rod,ball,solid,shadow,actor,group}=r
  // Two red swivel chairs flank the half-finished paper silhouettes.
  function chair(x,z,a){
    const s=sin(a),c=cos(a)
    const at=(u,y,v)=>[x+c*u+s*v,y,z-s*u+c*v]
    rod(iron,x,.394,z,.077,.558)
    for(let i=0;i<5;i++){
      const angle=a+i*tau/5,u=sin(angle),v=cos(angle)
      box(ink,x+u*.256,.168,z+v*.256,.067,.083,.543,angle)
      rod(iron,x+u*.503,.079,z+v*.503,.078,.077,angle,0,PI/2)
    }
    soft(ink,x,.594,z,.907,.176,.869,a)
    soft(scarlet,x,.676,z,.912,.128,.848,a)
    soft(ink,...at(0,1.163,-.44),.826,1.111,.159,a,-.147)
    soft(scarlet,...at(0,1.203,-.387),.796,1.024,.156,a,-.147)
    for(const k of sides){
      box(iron,...at(k*.441,.842,-.149),.062,.423,.063,a)
      soft(ink,...at(k*.441,1.064,-.081),.12,.089,.68,a)
    }
    solid(x,z,.943,.858,.741)
    solid(x-s*.441,z-c*.441,.837,.214,1.718)
    shadow(x,z,1.723,1.513,.4)
  }
  const x=10.459,z=screenZ
  for(const s of sides){
    const zz=z+2.484*s
    chair(x-.341,zz,s===-1?0:PI)
    for(const j of sides){
      rod(iron,x+.83*j,.586,z+s*1.596,.059,1.163)
      rod(ink,x+.83*j,.027,z+s*1.596,.068,.042)
    }
  }
  const student=actor(x-.376,z-2.482,0,5)
  solid(x-.376,z-2.516,.688,.867,2.127)
  box(0x67422c,x,1.137,z,2.023,.112,3.576)
  soft(wood,x,1.231,z,2.272,.116,3.802)
  for(let j=-6;j<=6;j++)box(0xb67141,x+j*.145,1.289,z,.012,.003,3.671)
  shadow(x,z,3.737,5.17,.51)
  solid(x,z,2.262,3.794,1.29)
  // A gridded cutting mat, pinned articulated model, flat card, tape
  // and drawing tools. The tabletop lantern projects warm light upward.
  box(0x286762,x-.192,1.303,z-.814,1.383,.021,1.463)
  for(let i=-6;i<=6;i++){
    box(0x629681,x-.192+.106*i,1.316,z-.814,.006,.004,1.382)
    box(0x629681,x-.192,1.316,z-.814+.106*i,1.32,.004,.006)
  }
  for(const s of sides){
    ball(ink,x-.177+s*.163,1.337,z-.836,.357,.036,.367)
    rod(gold,x-.174+s*.122,1.367,z-.88,.029,.017)
    box(ink,x-.143+s*.16,1.336,z-1.051,.143,.032,.189,s*.296)
    rod(birch,x-.185+s*.17,1.343,z-.532,.014,.529,0,PI/2)
  }
  for(let j=0;j<4;j++){
    box([0x954d39,0xf29947,0xd1d5ce,0xeadebb][j],x-.113,1.305+j*.022,z+.979,1.058,.019,1.174,j*.068)
  }
  for(let j=0;j<3;j++){
    rod([0xc43625,0x54717c,ink][j],x-.181+.089*j,1.409,z+.991,.032,.712,-.91,PI/2)
  }
  rod(cream,x+.753,1.368,z+.887,.17,.143)
  rod(0xa17758,x+.753,1.442,z+.887,.099,.023)
  rod(0xe2953b,x+.679,1.471,z-.681,.176,.362)
  for(let j=-2;j<=2;j++)rod(j%2?ink:cream,x+.679+j*.062,1.773,z-.676,.024,.721,0,.073,j*-.113)
  // Small working light faces across the project table.
  const lampX=x+.529,lampZ=z-1.51
  rod(iron,lampX,1.329,lampZ,.225,.079)
  rod(iron,lampX,1.721,lampZ,.032,.817)
  box(iron,lampX-.183,2.106,lampZ,.431,.051,.062)
  rod(0x86705b,lampX-.395,2.063,lampZ,.102,.213)
  light(0xffd984,lampX-.395,1.956,lampZ,.169,.038,.173)
  const pilot=new T.PointLight(0xffba53,1.46,2.71,1.72)
  pilot.name='Film club · desk lamp'
  pilot.position.set(lampX-.434,1.876,lampZ)
  group.add(pilot)
  return {pilot,student}
}

// Hand-cut paper layers on a luminous backing. The silhouette is built
// from articulated solid pieces in front of this stationary scenery.
function backcloth(r) {
  const {random,group,box,solid,sign}=r
  const art=paint(1280,720,g=>{
    function path(color,pts){
      g.fillStyle=color;g.beginPath()
      for(const [x,y] of pts)g.lineTo(x,y)
      g.closePath();g.fill()
    }
    function circle(x,y,r,c){
      g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,tau);g.fill()
    }
    const sky=g.createLinearGradient(0,0,0,720)
    for(const [k,c] of [[0,'#35284c'],[.26,'#975061'],[.54,'#eb8157'],[.8,'#ffd483'],[1,'#a75042']])sky.addColorStop(k,c)
    g.fillStyle=sky;g.fillRect(0,0,1280,720)
    for(let j=0;j<111;j++)circle(random()*1280,random()*434,random()*1.59+.5,'#ffeabaac')
    for(const [x,y] of [[114,153],[909,76],[675,199],[341,81],[824,267],[538,103]]){
      const r=7+8*random()
      path('#fff5c9',[[x,y-r],[x+2,y-2],[x+r*.7,y],[x+1.8,y+2],[x,y+r],[x-2,y+2],[x-r*.7,y],[x-2,y-2]])
    }
    for(const d of [161,146,129,113,106])circle(902,232,d,d===106?'#ffedb2':'#ffe7961f')
    for(let j=0;j<2;j++){
      const c=j?'#743644':'#9d4e4c'
      for(let x=-5;x<1280;){
        const w=34+random()*107,y=393+random()*101+j*48
        g.fillStyle=c;g.fillRect(x,y,w,206)
        g.fillRect(x-4,y-9,w+8,11)
        if(random()<.33)g.fillRect(x+w*.36,y-22,w*.39,17)
        for(let i=5;i<w-16;i+=14){
          g.fillStyle=random()<.44?'#ffcb6d':'#bd6751'
          g.fillRect(x+i,y+11,8,14)
        }
        x+=w+4
      }
    }
    for(const sign of [-1,1]){
      g.save()
      g.translate(sign<0?0:1280,0);g.scale(-sign,1)
      path('#40253a',[[0,64],[22,95],[42,289],[79,211],[144,157],[183,149],[140,172],[93,214],[67,346],[102,574],[0,585]])
      for(let k=0;k<46;k++)circle(random()*161,47+random()*109,random()*37+8,'#41283f')
      for(let k=0;k<58;k++){
        const x=random()*224,y=566-random()*109
        path('#3f2336',[[x-22,576],[x-17,y+46],[x-26,y],[x+4,y+43],[x+33,y+9],[x+24,y+64],[x+41,585]])
      }
      g.restore()
    }
    g.fillStyle='#241b31';g.fillRect(0,574,1280,146)
    g.fillStyle='#652c3c';g.fillRect(0,615,1280,11)
    g.fillRect(0,648,1280,3)
    for(let i=0;i<3700;i++)circle(random()*1280,random()*720,random()*1.15,'#ffcda027')
    g.strokeStyle='#ffc174';g.lineWidth=3;g.strokeRect(17,16,1246,688)
    g.lineWidth=1.2;g.strokeRect(24,23,1232,674)
  })
  box(ink,12.807,3.339,screenZ,.227,3.913,6.879)
  box(0x191823,12.672,3.339,screenZ,.116,3.824,6.793)
  box(0x38414b,12.606,1.425,screenZ,.021,.056,6.76)
  solid(12.764,screenZ,.458,6.882,5.291)
  const mat=new T.MeshBasicMaterial({map:art,color:0xffffff})
  plane(group,'Film club · paper skyline',mat,12.611,3.339,screenZ,6.611,3.719,-PI/2)
  box(0x453739,12.842,3.072,-3.748,.094,3.148,2.264)
  box(0xf3daac,12.774,3.072,-3.748,.069,3.004,2.12)
  const poster=paint(384,512,g=>{
    g.fillStyle='#27474f';g.fillRect(0,0,384,512)
    g.fillStyle='#ef9a4b';g.beginPath();g.arc(192,218,125,0,tau);g.fill()
    g.fillStyle='#ffe5bc';g.textAlign='center'
    g.font='bold 36px system-ui';g.fillText('FILM CLUB',192,56)
    g.fillStyle='#202630';g.beginPath()
    for(const [x,y] of [[130,340],[112,268],[128,229],[126,153],[181,193],[223,185],[275,148],[261,227],[268,264],[233,336]])g.lineTo(x,y)
    g.fill()
    for(const x of [166,229]){
      g.fillStyle='#ffde9d';g.beginPath();g.ellipse(x,250,19,9,.13,0,tau);g.fill()
      g.fillStyle='#273843';g.fillRect(x-3,239,6,26)
    }
    g.fillStyle='#ffdc96';g.font='700 39px system-ui';g.fillText('DUSK PAWS',192,407)
    g.font='500 22px system-ui';g.fillText('A shadow play',192,450)
  })
  plane(group,'A student production',new T.MeshBasicMaterial({map:poster}),12.731,3.073,-3.748,1.989,2.836,-PI/2)
  sign('FILM CLUB',12.872,4.147,8.11,2.281,.617,-PI/2,0x2e454f)
  return mat
}

// Dusk Paws. A little articulated cat leaps for a moth, misses and turns
// to follow it back. All the joints use a common low-poly solid, shallow
// enough to lie inside the bezel. There is no extra scene or video texture.
function show(r,cast,desk,screen){
  const {group,low}=r
  const screenPlane=new T.InstancedMesh(new T.SphereGeometry(.5,low?9:14,low?6:10),
    new T.MeshBasicMaterial(),64)
  screenPlane.name='Dusk Paws · puppet joints'
  screenPlane.position.set(12.588,2.235,screenZ)
  screenPlane.rotation.y=-PI/2
  screenPlane.frustumCulled=false
  group.add(screenPlane)
  const bulb=new T.PointLight(0xff924a,0,4.78,1.67)
  bulb.name='Dusk Paws · amber spill'
  bulb.position.set(7.561,2.247,screenZ)
  group.add(bulb)
  const m=new T.Matrix4(),color=new T.Color()
  const shade=0x201728,other=0x41233b,eye=0xffd666
  let index=0
  function oval(x,y,w,h,a=0,c=shade,z=.008){
    m.set(cos(a)*w,-sin(a)*h,0,x,sin(a)*w,cos(a)*h,0,y,0,0,.007,z,0,0,0,1)
    screenPlane.setMatrixAt(index,m)
    screenPlane.setColorAt(index,color.setHex(c))
    index++
  }
  function link(x,y,u,v,w,c=shade,z=.008){
    oval((x+u)*.5,(y+v)*.5,hypot(u-x,v-y)+w*.82,w,atan2(v-y,u-x),c,z)
  }
  function frame(time,playing){
    index=0
    const t=time%7.8,leg=t%3.9,dir=t<3.9?1:-1
    const advance=smoothstep(leg,.63,3.36)
    const stride=smoothstep(leg,.42,1.17)*(1-smoothstep(leg,2.74,3.29))
    const coil=smoothstep(leg,1.054,1.262)*(1-smoothstep(leg,1.26,1.452))
    const stretch=clamp((leg-1.338)/.916,0,1)
    const arc=4*stretch*(1-stretch)
    const turning=smoothstep(leg,3.51,3.88)
    const facing=dir*cos(PI*turning)
    const wag=.64*sin(time*3.04)+.13*sin(time*9.37)
    const x=dir*(-1.379+2.758*advance),heel=arc*.863
    const wave=leg*13.79,step=stride*(1-arc)
    const y=heel+.482-.136*coil+.04*cos(wave*2)*step
    // The butterfly flutters ahead and settles between the two ears.
    const flight=playing?1-smoothstep(leg,2.37,3.62):.64
    const flutter=playing?sin(31*time):sin(8*time)
    const u=x+facing*(.51+.58*flight)+.143*sin(time*5.17)*flight
    const v=y+.852+flight*(.171+.115*sin(time*4.148))-.271*arc
    for(const k of sides){
      const spread=.127+.048*flutter
      oval(u+spread*k*.631,v+.049,spread,.213,-k*.738,0xffc43e,.011)
      oval(u+spread*k*.584,v-.047,spread*.71,.157,k*.731,0xf3902e,.014)
      oval(u+spread*k*.623,v+.059,.036,.049,0,0xfff8b1,.021)
    }
    oval(u,v,.035,.182,-.134,other,.023)
    for(const s of sides){
      const angle=wave+(s<0?PI:0)
      const front=sin(angle)*.157*step
      for(const k of sides){
        const hip=x+facing*k*.269
        const lift=Math.max(0,cos(angle)*k)*step*.149
        const pawX=hip+facing*k*(front+arc*.294)-facing*coil*.04
        const pawY=heel+.032+lift+arc*.181
        const kneeX=(hip+pawX)*.5-facing*k*(.08-.059*arc)
        const kneeY=(y+pawY)*.5
        const tint=s<0?other:shade,depth=s<0?.003:.011
        link(hip,y,kneeX,kneeY,.141,tint,depth)
        link(kneeX,kneeY,pawX,pawY,.098,tint,depth)
        oval(pawX+facing*.037,pawY,.162,.075,0,tint,depth)
      }
    }
    let px=x-.312*facing,py=y+.068
    for(let j=1;j<=11;j++){
      const q=j/11,angle=.32+q*1.976+q*wag-.68*arc
      const nx=px-.102*facing*cos(angle),ny=py+.102*sin(angle)
      link(px,py,nx,ny,.124+.063*sin(q*PI),j%3===0?0x4e2d40:shade,.007)
      px=nx;py=ny
    }
    oval(x,y,.894-.423*turning*(1-turning),.422,dir*(arc*.079-.049))
    oval(x-facing*.31,y-.029,.37,.407)
    const headX=x+facing*.411,headY=y+.212+.036*sin(time*4.4)+.038*flight
    oval(headX,headY,.531,.447,0,shade,.014)
    for(const k of sides){
      const ear=headX+k*.156
      oval(ear,headY+.149,.196,.155,0,shade,.011)
      oval(ear+k*.021,headY+.208,.141,.157,-k*.241,shade,.013)
      oval(ear+k*.044,headY+.268,.072,.103,-k*.321,shade,.015)
    }
    oval(headX+.219*facing,headY-.039,.209,.161,0,shade,.014)
    const blink=1-.93*Math.max(0,sin(time*2.415))**139
    for(const k of sides){
      const bx=headX+facing*.133+k*.105*(1-abs(facing)),by=headY+.039
      oval(bx,by,.092,.075*blink,.128*k,eye,.02)
      oval(bx+.013*facing,by,.025,.071*blink,.171*k,shade,.024)
      for(let j=0;j<2;j++){
        const nose=headX+.25*facing,yy=headY-.034-j*.038
        link(nose,yy,nose+k*.193,yy-.017-j*.011,.012,shade,.019)
      }
    }
    screenPlane.count=index
    screenPlane.instanceMatrix.needsUpdate=true
    screenPlane.instanceColor.needsUpdate=true
  }
  frame(0,false)
  const dim=new T.Color(0xa49ab1),lit=new T.Color(0xfff3dc).multiplyScalar(1.31)
  let elapsed=0,glow=0
  return (time,dt,p,dusk,action)=>{
    const playing=atShow(p)&&action==='sit'
    glow=lerp(glow,playing?1:0,1-exp(-dt*5.84))
    if(playing||glow>.03){
      elapsed+=dt
      frame(elapsed,true)
    }else if(elapsed!==0){
      elapsed=0
      frame(0,false)
    }
    screen.color.copy(dim).lerp(lit,glow)
    cast.friend.userData.gesture(glow*(.73+.264*cos(5.182*time)))
    desk.student.userData.gesture(.15+.26*glow)
    desk.pilot.intensity=1.29+1.46*dusk+1.99*glow
    bulb.intensity=(3.1+1.38*sin(time*4.839))*glow
  }
}

export function buildStudent(r){
  const soft=batch(r.group,'Coral upholstery',new RoundedBoxGeometry(1,1,1,1,.139),
    new T.MeshStandardMaterial({roughness:.839}),true)
  const light=batch(r.group,'Ceiling panels',new T.BoxGeometry(),new T.MeshBasicMaterial())
  const marble=floor(r)
  const sunlight=courtyard(r)
  shell(r,light)
  clubRoom(r,soft)
  plants(r)
  coffeeTables(r)
  const cast=sofas(r,soft)
  const desk=projectDesk(r,soft,light)
  const screen=backcloth(r)
  const shadowPlay=show(r,cast,desk,screen)
  r.shot((p,action,_age,aspect)=>{
    if(action!=='sit'||!atShow(p))return null
    const narrow=1-smoothstep(aspect,.58,1.28)
    const side=lerp(.951,.078,narrow),fov=lerp(64,82,narrow)
    const x=clamp(p.x-.976,1.821,2.317),z=p.z+side,y=clamp(p.y+1.072,1.73,2.96)
    return {eye:[x,y,z],aim:[x+5.22,1.118,lerp(1.313,(screenZ+z)/2,narrow)],fov,aperture:.12,hideHint:true}
  })
  soft.finish()
  light.finish()
  return (time,dt,p,dusk,action)=>{
    marble(dusk)
    sunlight(dusk)
    shadowPlay(time,dt,p,dusk,action)
  }
}
