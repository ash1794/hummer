import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

export const auditoriumStyle={floor:0xb1a49b,wall:0xb57848,ceiling:0xf1e6d1}
const {PI,sin,cos,abs,max,min,exp}=Math
const {smoothstep,lerp,clamp}=T.MathUtils
const charcoal=0x29252d,metal=0x303442,black=0x171925,oak=0xc98649,amber=0xffbc57
const deck=.84,step=.18
const signs=[-1,1]

// Upholstery, practical lights and illuminated aisle markers each need
// just one draw call. Keep the marker addresses to animate an audience wave.
function instances(group,name,geometry,material,cast=false){
  const items=[],object=new T.Object3D()
  function put(color,x,y,z,w,h,d,yaw=0,pitch=0,roll=0){
    object.position.set(x,y,z)
    object.scale.set(w,h,d)
    object.rotation.set(pitch,yaw,roll,'YXZ')
    object.updateMatrix()
    return items.push([object.matrix.clone(),new T.Color(color)])-1
  }
  put.finish=()=>{
    const mesh=new T.InstancedMesh(geometry,material,items.length)
    for(const [i,[m,c]] of items.entries()){
      mesh.setMatrixAt(i,m)
      mesh.setColorAt(i,c)
    }
    mesh.name=name
    mesh.castShadow=cast
    mesh.receiveShadow=cast
    group.add(mesh)
    return mesh
  }
  return put
}

function acousticShell({box,rod,random},lamp){
  const wood=[0xd3975a,0xd7a265,0xc38a51,0xe0ae72,0xce9459]
  for(const s of signs){
    // Timber slats and deep folded baffles on the lower side walls.
    for(let j=0;j<68;j++){
      const z=-13.795+j*.412
      box(wood[Math.floor(random()*wood.length)],s*12.963,3.31,z,.092,6.61,.401)
      if(z>-5&&z<9.5)box(j%2?0x865031:0xa6653e,s*12.863,2.17,z,.157,3.277,.291,s*.31)
    }
    box(0x5d3c32,s*12.783,.21,0,.25,.42,27.96)
    for(const h of [3.883,5.857])box(0x724029,s*12.746,h,1,.241,.097,23.7)
    for(let j=0;j<6;j++){
      const z=9.52-j*3.039
      box(0xe1b982,s*12.789,4.873,z,.217,1.84,2.956)
      box(0xaf7644,s*12.62,4.875,z-1.445,.333,1.91,.087)
      lamp(0xffe6b0,s*12.641,3.967,z,.089,.068,2.842)
      if(j%2===1){
        box(charcoal,s*12.599,3.643,z+.412,.401,.584,.556,0,0,-s*.183)
        box(black,s*12.37,3.66,z+.412,.063,.49,.453,0,0,-s*.183)
      }
    }
    for(let i=0;i<28;i++)box(wood[i%5],s*(2.133+i*.397),3.34,13.941,.38,6.66,.071)
    box(0x72462c,s*7.446,5.836,13.797,10.91,.137,.27)
    box(0xffdfae,s*7.446,5.925,13.782,10.91,.033,.307)
  }

  // Black acoustic tiles in a pale coffered ceiling, lit in staggered
  // pairs. The red steel bridges carry the stage lanterns.
  for(const x of [-8.74,0,8.74]){
    const span=x===0?6:5
    for(let i=0;i<span;i++)for(let j=0;j<23;j++){
      const u=x+(i-(span-1)*.5)*1.28,v=(j-11)*1.139
      if((j+2)%5===0&&(i===1||i===span-2))lamp(0xfff4d7,u,6.61,v,1.239,.118,1.094)
      else box(j%2?0x303042:0x323746,u,6.612,v,1.248,.108,1.108)
    }
  }
  for(const s of signs){
    box(0xf6e8ce,4.736*s,6.51,0,1.681,.331,26.64)
    for(let i=0;i<9;i++){
      const z=(i-4)*2.655
      rod(metal,s*4.583,6.241,z,.127,.241)
      lamp(0xffebbc,s*4.583,6.111,z,.238,.043,.244)
    }
  }
  for(const z of [-11.47,-5.39]){
    for(const h of [5.918,6.296])box(0x842833,0,h,z,20.89,.083,.094)
    for(let j=-17;j<=17;j++)box(0xb33436,j*.58,6.108,z,.058,.701,.072,0,0,j%2?.98:-.98)
    for(let j=-4;j<=4;j++){
      const x=j*2.384
      rod(charcoal,x,5.885,z,.084,.24)
      const pitch=z<-9?-.34:.564
      rod(black,x,5.699,z,.192,.433,0,pitch)
      rod(0x535160,x,5.53,z-.191*sin(pitch),.214,.066,0,pitch)
      lamp(j%2?0xffb455:0xffeed9,x,5.469,z-.243*sin(pitch),.285,.091,.293,0,pitch)
    }
  }
}

function stalls(r,soft,lamp,markers,people){
  const {box,solid,actor,low,random}=r
  const velvet=[0xc02338,0xc72133,0xcc263b,0xc01b35,0xb91e30]
  let variant=0
  function seat(x,y,z,occupied){
    const c=velvet[Math.floor(random()*velvet.length)]
    box(black,x,y+.268,z,.172,.516,.44)
    box(0x473134,x,y+.039,z,.45,.078,.649)
    box(0x6a1d30,x,y+.507,z,.954,.119,.845)
    soft(c,x,y+.634,z-.066,.996,.219,.859,0,.024)
    soft(0x8b1930,x,y+1.033,z+.377,1.063,.958,.239,0,.129)
    soft(c,x,y+1.114,z+.299,1.028,.955,.244,0,.129)
    box(0x752134,x,y+.81,z+.457,.841,.039,.018)
    for(const side of signs){
      box(0x982535,x+side*.512,y+.674,z,.098,.485,.743)
      soft(charcoal,x+side*.509,y+.933,z-.039,.119,.099,.764)
    }
    if(occupied){
      const viewer=actor(x,z-.037,PI+Math.atan2(x,z+10)*.62,variant++%8,'sit',y)
      people.push({viewer,delay:.064*(z+4.4)+.039*abs(x)})
      solid(x,z-.094,.741,1.03,y+2.326)
    }
  }
  // Every riser is below the motor's step height. A broad central
  // passage leads from the doors right up the stage steps.
  const audience=low?[2,16,25,40,55]:[2,7,16,25,33,40,48,55,64,70]
  for(let row=0;row<6;row++){
    const z=-3.384+row*2.34,y=(row+1)*step
    box(row%2?0xb9a89a:0xb3a497,0,y*.5,z,25.92,y,2.34)
    solid(0,z,26,2.34,y)
    box(0x817068,0,y-.068,z-1.17,25.87,.123,.023)
    box(0xc0b3a5,0,y+.004,z,3.469,.008,2.318)
    for(const s of signs){
      for(const d of [1.737,7.54,11.537]){
        const x=s*d
        box(0x725751,x,y+.009,z,.065,.014,2.283)
        lamp(0xffe0a5,x,y+.021,z-1.017,.083,.024,.263)
      }
      markers.push([lamp(amber,s*1.148,y-.057,z-1.193,1.087,.051,.023),row])
      for(const [index,d] of [2.481,3.699,4.917,6.135,8.959,10.177].entries()){
        seat(d*s,y,z,audience.includes(row*12+index+(s>0?6:0)))
      }
      for(const [d,w] of [[4.308,4.758],[9.568,2.31]]){
        solid(s*d,z-.061,w,.917,y+.753)
        solid(s*d,z+.368,w,.226,y+1.59)
      }
    }
  }
  // A rear landing at the same level as the top row, then six shallow
  // steps down to the entrance. The split upper gallery leaves the
  // sightline from the paired doors to the stage completely open.
  box(0xb5a69a,0,.54,10.066,25.96,1.08,1.16)
  solid(0,10.066,26,1.16,1.08)
  for(let j=0;j<5;j++){
    const y=(5-j)*step,z=10.958+j*.624
    box(0xb7a698,0,y*.5,z,5.526,y,.624)
    solid(0,z,5.53,.624,y)
    lamp(0xffdeb2,0,y-.074,z+.312,2.81,.033,.021)
  }
  for(const s of signs){
    const x=6.957*s,h=2.268
    box(0x673d30,x,h/2,12.248,8.386,h,3.204)
    solid(x,12.248,8.386,3.204,h)
    box(0xc6b19c,x,h-.058,12.248,8.412,.117,3.196)
    for(let i=0;i<42;i++)box(i%3?oak:0xdc9954,x+(i-20.5)*.197,1.707,10.571,.14,1.12,.167,-s*.26)
    lamp(0xffda8d,x,2.221,10.467,8.308,.051,.082)
    for(let j=0;j<7;j++)seat(x+(j-3)*1.177,h,13.135,false)
    solid(x,13.074,8.194,.916,h+.753)
    solid(x,13.503,8.194,.226,h+1.59)
    for(let j=0;j<6;j++){
      const level=1.08+(j+1)*(h-1.08)/6,z=10.194+j*.306
      box(0xb6a294,s*12.046,level/2,z,1.787,level,.306)
      solid(s*12.046,z,1.798,.306,level)
      lamp(0xffde96,s*12.046,level-.054,z-.156,.919,.05,.017)
    }
    box(0xb6a294,s*12.046,h/2,12.936,1.787,h,2.118)
    solid(s*12.046,12.936,1.798,2.118,h)
  }
}

// A projected programme drawn for the hall. It stays legible when seen
// across all six rows and carries the colours of the wood and velvet.
function projection({group,low}){
  if(typeof document==='undefined')return
  const cv=document.createElement('canvas')
  cv.width=low?896:1792
  cv.height=low?320:640
  let g=cv.getContext('2d')
  if(low)g.scale(.5,.5)
  const glow=g.createRadialGradient(896,494,76,896,391,1030)
  glow.addColorStop(0,'#284560')
  glow.addColorStop(.71,'#182745')
  glow.addColorStop(1,'#11192c')
  g.fillStyle=glow
  g.fillRect(0,0,1792,640)
  const gold='#ffcb76'
  function disk(x,y,r,c){
    g.beginPath()
    g.fillStyle=c
    g.arc(x,y,r,0,PI*2)
    g.fill()
  }
  for(const s of signs){
    g.save()
    g.translate(s<0?0:1792,0)
    g.scale(s<0?1:-1,1)
    // Repeated scalloped arches and the evening sky over the courtyard.
    for(let j=0;j<6;j++){
      const x=j*71-11,y=446+Math.sin(1.28*j)*19+j*18
      g.fillStyle=j%2?'#a13e39':'#c2553c'
      g.fillRect(x,y,72,238)
      g.fillStyle='#f0ae63'
      g.fillRect(x,y,72,5)
      disk(x+34,y+56,22,'#1b2840')
      g.fillStyle='#1b2840'
      g.fillRect(x+12,y+56,44,160)
      g.fillStyle='#e5a85e'
      g.fillRect(x+27,y+79,14,41)
    }
    for(let j=0;j<3;j++){
      g.beginPath()
      g.strokeStyle=['#cc613b','#f39843',gold][j]
      g.lineWidth=16-j*4
      g.arc(0,291,169+j*51,-1.44,1.44)
      g.stroke()
    }
    for(let j=0;j<=12;j++){
      const a=j*1.33/6-1.33
      const r=309+15*(j%3)
      disk(r*cos(a),291+r*sin(a),j%2?5:8,gold)
    }
    g.restore()
  }
  g.strokeStyle='#e19455';g.lineWidth=4
  g.strokeRect(17,17,1758,606)
  function project(name,canvas,depth,transparent=false){
    const map=new T.CanvasTexture(canvas)
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=4
    const screen=new T.Mesh(new T.PlaneGeometry(11.322,4.043),new T.MeshBasicMaterial({map,transparent}))
    screen.position.set(0,3.607,depth)
    screen.name='Auditorium · '+name
    group.add(screen)
    return screen
  }
  project('evening arches',cv,-13.431)
  // As the performer arrives at the microphone, the title descends to
  // meet the cat's sightline and leaves space for the live sound bars.
  const caption=document.createElement('canvas')
  caption.width=cv.width
  caption.height=cv.height
  g=caption.getContext('2d')
  if(low)g.scale(.5,.5)
  g.fillStyle=gold
  g.fillRect(494,128,288,4)
  g.fillRect(1010,128,288,4)
  // A gilded paw stamp in the middle of the title rule.
  for(const [x,y,r] of [[-42,0,12],[-16,-21,13],[16,-21,13],[42,0,12],[0,24,24],[-16,31,14],[16,31,14]])
    disk(896+x,119+y,r,gold)
  g.textAlign='center';g.textBaseline='middle'
  g.fillStyle='#fff3d5'
  g.font='900 163px Georgia, serif'
  g.fillText('OPEN MIC',896,310,920)
  g.fillStyle='#ffd38c'
  g.font='500 63px Georgia, serif'
  g.fillText('Dr Reddy’s Auditorium',896,470,1000)
  return project('open mic programme',caption,-13.421,true)
}

function stage(r,lamp,markers){
  const {box,rod,ball,solid,shadow,spot}=r
  // The nosing, platform and three stair flights meet exactly at z=-7.42.
  box(0x773e2a,0,.394,-10.605,25.92,.788,6.37)
  solid(0,-10.71,26,6.58,deck)
  for(let j=0;j<22;j++){
    const z=-7.566-j*.294
    for(let k=-2;k<=2;k++){
      const tone=[0xca884b,0xc58349,0xd59657,0xc28048,0xd79154][(j*2+k+2)%5]
      box(tone,k*5.192,.808,z,5.181,.064,.291)
    }
  }
  box(0xdfa560,0,deck-.035,-7.415,25.97,.071,.084)
  for(let i=-59;i<=59;i++){
    const x=i*.216
    box(i%2?0x9d5d32:0xa7683c,x,.384,-7.395,.186,.772,.088)
    if(abs(x)>2.97&&(abs(x)<8.63||abs(x)>11.42)&&i%2===0){
      markers.push([lamp(0xffce89,x,.666,-7.335,.241,.077,.033),abs(x)*.31])
    }
  }
  for(const x of [-10.03,0,10.03]){
    const width=x===0?5.39:2.413
    for(let j=0;j<3;j++){
      const h=deck*(j+1)/4,z=-5.895-j*.61
      box(0x915132,x,h*.5,z,width,h,.61)
      box(0xda9956,x,h-.025,z,width+.013,.05,.612)
      box(0x693b2e,x,h-.053,z+.305,width,.009,.022)
      lamp(0xffdc86,x,h-.088,z+.309,width*.58,.023,.025)
      solid(x,z,width,.61,h)
    }
    shadow(x,-5.683,width*1.36,1.52,.26)
  }

  // Tall folds are individual tapered strips, with a dark return at
  // each side of the screen and a copper pipe above the curtains.
  box(black,0,3.688,-13.731,25.88,5.704,.438)
  solid(0,-13.654,26,.66,6.7)
  box(0x593237,0,3.607,-13.487,11.91,4.411,.054)
  box(0xe1af73,0,3.607,-13.458,11.512,4.216,.029)
  const title=projection(r)
  for(const s of signs){
    const folds=[0x692136,0x902139,0xb8273d,0x841931]
    for(let j=0;j<39;j++){
      const u=j/38
      const x=s*(5.91+6.76*u)
      const z=-13.151+.114*sin(j*1.22)
      box(folds[j%4],x,3.473,z,.241,5.221,.239,s*.42*cos(j*1.22))
    }
    solid(s*9.302,-13.214,6.969,.659,6.7)
    const x=10.65*s,z=-9.95
    box(black,x,1.693,z,1.18,1.703,1.01)
    box(0x442f32,x,2.578,z,1.193,.07,1.029)
    solid(x,z,1.21,1.04,2.61)
    for(const [h,radius] of [[1.365,.396],[2.132,.221]]){
      rod(0x373344,x,h,z+.523,radius,.069,0,PI/2)
      rod(0x151725,x,h,z+.558,radius*.773,.044,0,PI/2)
      ball(0x3c3e45,x,h,z+.576,radius*.64,radius*.64,.083)
    }
    // Low footlights mark the proscenium outside the walking line.
    for(let j=0;j<4;j++){
      const px=(3.65+j*1.253)*s
      box(charcoal,px,.916,-7.849,.51,.148,.356)
      lamp(0xffdf94,px,1.009,-7.868,.33,.052,.187)
    }
  }
  rod(0xdf9f50,0,6.065,-12.943,.077,25.9,0,0,PI/2)

  // A short microphone at cat height. Keep the centre line open.
  rod(black,.574,deck+.027,-9.608,.157,.054)
  rod(metal,.574,deck+.278,-9.608,.021,.489)
  rod(amber,.574,deck+.479,-9.608,.031,.073)
  rod(charcoal,.425,deck+.501,-9.608,.038,.327,0,0,1.803)
  ball(0x766b6a,.247,deck+.464,-9.608,.11,.088,.094)
  solid(.574,-9.608,.122,.122,deck+.578)
  spot(0,-9.377,'meow','Meow into the mic')
  spot(-6.05,-9.6,'roll','Roll across the stage')
  return title
}

function performance({group,low},lamps,markers,people,title){
  const light=new T.SpotLight(0xffe1a2,28,15,.461,.612,1.66)
  light.name='Auditorium · follow spot'
  light.position.set(0,5.654,-5.53)
  const aim=light.target.position
  aim.set(0,deck,-9.34)
  group.add(light,light.target)
  const pool=new T.Mesh(new T.RingGeometry(1.333,1.354,64),
    new T.MeshBasicMaterial({color:0xffd270,transparent:true,opacity:.78,depthWrite:false}))
  pool.name='Auditorium · spotlight iris'
  pool.rotation.x=-PI/2
  group.add(pool)
  const fan=new T.CylinderGeometry(.141,1.419,1,low?18:34,9,true)
  const colors=[]
  const points=fan.attributes.position
  for(let i=0;i<points.count;i++){
    const intensity=.07+.72*(points.getY(i)+.5)**2
    colors.push(intensity,intensity*.73,intensity*.41)
  }
  fan.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const beam=new T.Mesh(fan,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,opacity:.097,depthWrite:false,blending:T.AdditiveBlending
  }))
  beam.material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      vec3 view=normalize((modelViewMatrix*vec4(position,1.)).xyz);
      vColor*=smoothstep(.0,.83,abs(dot(normalize(normalMatrix*normal),view)));
    `)
  }
  beam.name='Auditorium · beam'
  group.add(beam)
  const up=new T.Vector3(0,1,0),direction=new T.Vector3()

  // A meow sends a wave of raised hands and lights from the foot of the
  // stage to the back row. The audience answers in the same order.
  const base=new T.Color(0xffb146),gold=new T.Color(0xffefa6).multiplyScalar(2.4)
  const led=new T.Color()
  const echo=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),49)
  echo.name='Auditorium · projected echo'
  const matrix=new T.Matrix4()
  group.add(echo)
  let lastCall=-Infinity,following=0,called=false,settled=false
  return (time,dt,p,dusk,action,age)=>{
    const playing=p.z<-7.38&&p.y>deck-.08&&abs(p.x)<11.45
    const call=playing&&(action==='meow'||action==='roll')&&age>.081
    if(call&&!called){lastCall=time;settled=false}
    called=call
    const elapsed=time-lastCall
    const response=smoothstep(elapsed,0,.31)*(1-smoothstep(elapsed,1.42,2.28))
    const follow=1-exp(-dt*8.15)
    following=lerp(following,playing?1:0,follow)
    if(title){
      const factor=smoothstep(following,0,1)
      title.position.y=3.607-.769*factor
      title.scale.setScalar(1-.535*factor)
    }
    aim.x=lerp(aim.x,playing?clamp(p.x,-10.784,10.784):0,follow)
    aim.z=lerp(aim.z,playing?clamp(p.z,-11.36,-8.88):-9.34,follow)
    light.position.x=aim.x*.74
    light.intensity=24+14*following+15*response+11*dusk
    pool.position.copy(aim)
    pool.position.y+=.011
    pool.material.opacity=.43+.19*following+.34*response
    pool.scale.setScalar(1+.09*response*sin(elapsed<2.28?elapsed*10.71:0))
    beam.position.lerpVectors(aim,light.position,.5)
    beam.scale.y=direction.subVectors(light.position,aim).length()
    beam.quaternion.setFromUnitVectors(up,direction.normalize())
    beam.material.opacity=.087+following*.031+response*.092
    echo.position.y=-.155*following
    echo.scale.x=1-.487*following
    if(settled)return
    // The audience is behind the camera when the player walks up to
    // the microphone. Mirror their response on the projection screen.
    for(let i=0;i<echo.count;i++){
      const k=i-24,t=elapsed-abs(k)*.013
      const motion=smoothstep(t,0,.18)*(1-smoothstep(t,1.08,1.95))
      const amp=motion>0?motion*(.11+.28*cos(9.2*t-.53*k)**2+.128*sin(14*t+.19*k)**2):0
      echo.setMatrixAt(i,matrix.makeScale(.063,.031+amp,.018).setPosition(k*.112,2.11,-13.417))
      echo.setColorAt(i,led.setHex(k%3===0?0xff8537:0xffd074).multiplyScalar(.91+amp*2.87))
    }
    echo.instanceMatrix.needsUpdate=echo.instanceColor.needsUpdate=true
    for(const {viewer,delay} of people){
      const wave=elapsed-delay
      const lift=smoothstep(wave,0,.24)*(1-smoothstep(wave,.81,1.31))
      viewer.userData.gesture(lift)
    }
    for(const [id,row] of markers){
      const local=elapsed-row*.089
      const pulse=smoothstep(local,0,.133)*(1-smoothstep(local,.232,.482))+
        .74*smoothstep(local,.73,.875)*(1-smoothstep(local,.964,1.363))
      lamps.setColorAt(id,led.copy(base).lerp(gold,pulse))
    }
    lamps.instanceColor.needsUpdate=true
    settled=elapsed>2.84
  }
}

export function buildAuditorium(r){
  const markers=[],people=[]
  const lamp=instances(r.group,'Auditorium · work lights and aisle lights',
    new T.BoxGeometry(),new T.MeshBasicMaterial())
  const soft=instances(r.group,'Auditorium · velvet seats',new RoundedBoxGeometry(1,1,1,1,.147),
    new T.MeshStandardMaterial({roughness:.931}),true)
  acousticShell(r,lamp)
  stalls(r,soft,lamp,markers,people)
  const title=stage(r,lamp,markers)
  soft.finish()
  return performance(r,lamp.finish(),markers,people,title)
}
