import * as T from 'three'
import {flutterSpots,randomSeed} from './layout.js'

const {PI,sin,cos,abs,hypot,min,max,floor,atan2}=Math
const tau=PI*2
function smooth(a,b,v){
  const k=max(0,min(1,(v-a)/(b-a)))
  return k*k*(3-2*k)
}

// Paint a single forewing and hindwing. Both sides of the insect share
// the same registration, including the tiny pale scales inside the border.
function paintWing(low){
  if(typeof document==='undefined')return null
  const c=document.createElement('canvas')
  c.width=c.height=low?256:512
  const g=c.getContext('2d')
  g.scale(c.width/160,c.height/192)
  g.lineCap=g.lineJoin='round'
  const ink='#432332',rim='#743025',cream='#fffacc'
  const far='#ffda34',near='#f66c16'
  const rng=randomSeed(3253)
  function oval(x,y,a,b,t,col){
    g.fillStyle=col
    g.beginPath();g.ellipse(x,y,a,b,t,0,tau);g.fill()
  }
  function stroke(x,y,u,v,r,s,w,col){
    g.lineWidth=w;g.strokeStyle=col
    g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(u,v,r,s);g.stroke()
  }
  function wash(x,y,r){
    const light=g.createRadialGradient(x,y,0,x,y,r)
    light.addColorStop(0,'#fff8ab')
    light.addColorStop(.34,far)
    light.addColorStop(.84,near)
    light.addColorStop(1,rim)
    g.fillStyle=light;g.fill()
  }
  // The hindwing has two scallops and a narrow swallowtail.
  g.beginPath()
  g.moveTo(3,101)
  g.bezierCurveTo(57,75,138,86,123,122)
  g.quadraticCurveTo(128,137,104,141)
  g.bezierCurveTo(103,148,100,150,89,154)
  g.bezierCurveTo(84,158,88,185,80,186)
  g.bezierCurveTo(75,185,75,166,68,158)
  g.quadraticCurveTo(58,166,48,161)
  g.bezierCurveTo(26,167,14,139,3,116)
  g.closePath()
  wash(46,118,88)
  g.strokeStyle=ink;g.lineWidth=7;g.stroke()
  g.save();g.clip()
  for(const [x,y] of [[116,128],[101,144],[82,161],[55,164],[30,162]]){
    stroke(7,107,(x+13)*.56,118,x,y,1.8,'#8f421fbf')
  }
  g.restore()
  for(const [x,y,r] of [[105,127,8],[84,143,11],[59,149,6],[40,148,4]]){
    oval(x,y,r,r*.94,.2,ink)
    oval(x,y,r*.64,r*.61,0,'#ff8e18')
    oval(x-1,y-1,r*.37,r*.36,0,cream)
  }
  // Long outer edge and warm translucent cells on the forewing.
  g.beginPath();g.moveTo(1,109)
  g.bezierCurveTo(28,66,93,5,146,6)
  g.bezierCurveTo(163,12,143,53,144,59)
  g.bezierCurveTo(144,67,140,71,133,77)
  g.quadraticCurveTo(132,86,122,90)
  g.quadraticCurveTo(118,101,102,104)
  g.bezierCurveTo(69,117,19,114,2,118)
  g.closePath()
  wash(74,72,91)
  g.strokeStyle=ink;g.lineWidth=7;g.stroke()
  g.save();g.clip()
  g.beginPath();g.moveTo(104,8)
  g.bezierCurveTo(135,32,127,65,95,101)
  g.lineTo(64,117);g.lineTo(166,120);g.lineTo(166,0);g.closePath()
  g.fillStyle=ink;g.fill()
  for(const [x,y,u,v] of [[90,16,37,68],[115,22,62,62],[134,38,72,60],[135,57,54,88],[122,79,78,81],[106,97,49,106]]){
    stroke(4,111,u,v,x,y,2.4,'#9b4524a6')
  }
  stroke(5,109,56,79,76,63,3,'#ad461d')
  stroke(5,108,48,48,113,24,5,cream)
  stroke(6,111,67,93,100,99,2,'#fff39e')
  for(let i=0;i<490;i++){
    const x=104*rng()+4,y=19+rng()*89
    oval(x,y,.22+rng()*.76,.6,-.4,i%2?'#f875244a':'#fffbc480')
  }
  g.restore()
  for(const [x,y,rx,ry,a] of [[132,21,8,5,-.59],[135,40,5.5,3.7,-.63],[131,57,5,3.2,-.82],[123,73,4.4,3,-.95],[110,88,5,2.6,-.67],[94,100,4,2,-.23]]){
    oval(x,y,rx,ry,a,cream)
  }
  const t=new T.CanvasTexture(c)
  t.colorSpace=T.SRGBColorSpace
  t.anisotropy=4
  return t
}

function insects(scene,capacity,low){
  const positions=[],uv=[],parts=[],idx=[]
  function vertex(x,y,z,u,v,part){
    positions.push(x,y,z);uv.push(u,v);parts.push(part)
  }
  // Spanwise subdivisions let the tips follow the shoulder on each stroke.
  const cols=low?5:9,rows=low?5:8
  for(const side of [-1,1]){
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const u=i/cols,v=j/rows
      const k=parts.length
      vertex(side*.5*u,.012,.38-.69*v,u,1-v,1)
      if(i<cols&&j<rows)idx.push(k,k+1,k+cols+1,k+1,k+cols+2,k+cols+1)
    }
  }
  function stem(points,sides){
    for(let j=0;j<points.length;j++){
      const [x,y,z,r,band]=points[j]
      const first=parts.length
      for(let i=0;i<sides;i++){
        const t=tau*i/sides
        vertex(x+r*cos(t),y+r*sin(t),z,0,0,band)
        if(j>0){
          const a=first+i,b=first+(i+1)%sides
          idx.push(a,b,a-sides,b,b-sides,a-sides)
        }
      }
    }
  }
  stem([[0,0,-.233,.003,0],[0,0,-.15,.015,0],[0,0,-.08,.021,2],
    [0,0,-.04,.024,0],[0,0,.03,.026,0],[0,.005,.052,.021,2],
    [0,.005,.089,.03,0],[0,.005,.121,.002,0]],low?4:7)
  for(const side of [-1,1]){
    stem([[0,.006,.092,.005,0],[side*.036,.044,.161,.004,0],
      [side*.077,.063,.192,.004,0],[side*.086,.064,.202,.009,0],[side*.091,.066,.213,.002,2]],3)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setAttribute('part',new T.Float32BufferAttribute(parts,1))
  geo.setIndex(idx)
  const beat=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('beat',beat)
  const mat=new T.ShaderMaterial({
    uniforms:{pattern:{value:paintWing(low)}},side:T.DoubleSide,
    vertexShader:`
      attribute vec3 beat;
      attribute float part;
      varying vec2 st;
      varying float shell,light;
      void main(){
        st=uv;shell=part;
        vec3 p=position;
        float span=abs(p.x)*2.;
        float phase=beat.x-.57*span+.91*p.z;
        float angle=.48+beat.y*(.77*sin(phase)+.054*sin(2.*phase));
        float flex=.16*span*span*cos(phase)*beat.y;
        if(part==1.){
          p.y+=abs(p.x)*sin(angle+flex)+.034*span*(1.-span);
          p.x*=cos(angle+flex);
          p.z+=.013*span*sin(phase+.79);
        }
        light=beat.z*(1.08+.25*span+.2*sin(phase+.43));
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      varying float shell,light;
      uniform sampler2D pattern;
      void main(){
        vec3 col=vec3(.045,.013,.017);
        if(shell>.5&&shell<1.5){
          vec4 cell=texture2D(pattern,st);
          if(cell.a<.38)discard;
          col=cell.rgb*light*vec3(1.06,1.02,.96);
        }else if(shell>1.5)col=vec3(1.,.54,.047);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.InstancedMesh(geo,mat,capacity)
  mesh.name='Sunwings'
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.count=0;scene.add(mesh)
  const obj=new T.Object3D()
  function add(x,y,z,scale,yaw,pitch,roll,phase,stroke,brightness){
    if(mesh.count===capacity||scale<.009)return
    const i=mesh.count++
    obj.position.set(x,y,z)
    obj.rotation.set(pitch,yaw,roll,'YXZ')
    obj.scale.setScalar(scale);obj.updateMatrix()
    mesh.setMatrixAt(i,obj.matrix)
    beat.setXYZ(i,phase,stroke,brightness)
  }
  function end(){
    mesh.visible=mesh.count>0
    if(mesh.visible)beat.needsUpdate=mesh.instanceMatrix.needsUpdate=true
  }
  return {add,end,begin(){mesh.count=0}}
}

// Each quad in this batch is aligned to the camera, with a world-space
// size. Solid objects hide the motes normally, even in the Atrium.
function cards(scene,name,capacity,vertexShader,fragmentShader){
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  geo.setIndex([0,1,2,2,3,0])
  const buffers=[]
  for(const key of ['center','shape','tint']){
    const attr=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage)
    geo.setAttribute(key,attr)
    buffers.push(attr)
  }
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`attribute vec4 center,shape,tint;varying vec2 q;varying vec4 ink;
      `+vertexShader,
    fragmentShader:`varying vec2 q;varying vec4 ink;
      `+fragmentShader
  })
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geo,mat)
  mesh.name=name
  mesh.frustumCulled=false
  mesh.visible=false
  geo.instanceCount=0
  scene.add(mesh)
  function begin(){geo.instanceCount=0}
  function end(){
    mesh.visible=geo.instanceCount>0
    if(mesh.visible)for(const attr of buffers){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,geo.instanceCount*4)
      attr.needsUpdate=true
    }
  }
  return {geo,buffers,begin,end}
}

const halo=0,spark=1,pollen=2,heart=3,petal=4,reflection=5
const honey=[2.38,1.29,.17],custard=[2.53,2.11,.86],amber=[2.18,.70,.064]
const coral=[1.46,.119,.18],rose=[1.72,.33,.31]
function motes(scene,capacity){
  const batch=cards(scene,'Fire gold and drifting pollen',capacity,`
    varying float type;
    void main(){
      q=position.xy;
      type=shape.x;
      ink=tint;
      vec4 p=modelViewMatrix*vec4(center.xyz,1.);
      vec2 xy=q*vec2(shape.w,1.)*center.w;
      if(type==3.){
        // Spread the three little hearts across the image at any orbit.
        p.x+=shape.w;
        xy=q*center.w;
      }
      if(type>4.5){
        p=modelViewMatrix*vec4(center.xyz+vec3(xy.x,0.,xy.y),1.);
      }else p.xy+=mat2(shape.y,shape.z,-shape.z,shape.y)*xy;
      gl_Position=projectionMatrix*p;
    }`,`
    varying float type;
    void main(){
      float d=dot(q,q),a=0.;
      vec3 col=ink.rgb;
      if(type<.5){
        a=pow(max(0.,1.-d),3.)/(1.+d*4.);
      }else if(type<1.5){
        vec2 k=sqrt(abs(q));
        float star=k.x+k.y;
        float soft=clamp(.5*fwidth(star),.012,.3);
        a=1.-smoothstep(.94-soft,.94+soft,star);
        a=max(a,.52*exp(-d*11.));
        col=mix(col,vec3(3.,2.7,1.4),a*a);
      }else if(type<2.5){
        a=1.-smoothstep(.02,.93,d);
        col+=.4*a;
      }else if(type<3.5){
        vec2 k=vec2(abs(q.x),q.y);
        float r=length(vec2(k.x,(k.y+.245-.73*sqrt(k.x))*.97));
        float edge=clamp(fwidth(r),.018,.15);
        a=1.-smoothstep(.77-edge,.77+edge,r);
        col=mix(col*1.11,col*.38,smoothstep(.54,.72,r));
        col+=vec3(1.6,.85,.55)*(1.-smoothstep(.03,.16,length(q-vec2(-.38,.53))));
      }else if(type>4.5){
        a=pow(max(0.,1.-d),3.);
      }else{
        float edge=clamp(fwidth(d),.02,.39);
        a=1.-smoothstep(.76-edge,.76+edge,d+q.x*q.y*.65);
        col*=1.05-.31*q.x;
      }
      gl_FragColor=vec4(col,ink.a*a);
      #include <colorspace_fragment>
    }`)
  const [at,form,col]=batch.buffers
  function add(type,x,y,z,radius,tone,opacity,angle=0,ratio=1){
    if(opacity<=.003||radius<.004||batch.geo.instanceCount>=capacity)return
    const i=batch.geo.instanceCount++
    at.setXYZW(i,x,y,z,radius)
    form.setXYZW(i,type,cos(angle),sin(angle),ratio)
    col.setXYZW(i,tone[0],tone[1],tone[2],opacity)
  }
  return {add,begin:batch.begin,end:batch.end}
}

// The grid path changes as Hummer walks. Space footprints from the far
// end so they stay still when the navigator removes a completed step.
function prints(scene,terrain,low){
  const capacity=low?10:14
  const batch=cards(scene,'Warm pawprints',capacity,`
    void main(){
      q=position.xy;
      ink=tint;
      vec2 plane=q*vec2(.124,.155)*center.w;
      vec2 offset=vec2(shape.y,-shape.x)*plane.x+shape.xy*plane.y;
      vec3 p=center.xyz+vec3(offset.x,dot(offset,shape.zw),offset.y);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,`
    float toe(vec2 v,vec2 center,vec2 extent,float angle){
      vec2 d=v-center;
      return length(vec2(d.x-angle*d.y,d.y+angle*d.x)/extent);
    }
    void main(){
      vec2 p=vec2(abs(q.x),q.y);
      float d=min(toe(p,vec2(.222,.585),vec2(.169,.225),.12),
                  toe(p,vec2(.612,.287),vec2(.147,.204),.37));
      float pad=min(toe(p,vec2(.273,-.406),vec2(.30,.291),-.1),
                    toe(p,vec2(.0,-.206),vec2(.401,.415),0.));
      d=min(d,pad);
      float aa=clamp(fwidth(d)*.52,.03,.42);
      float fill=1.-smoothstep(.84-aa,.84+aa,d);
      float edge=1.-smoothstep(1.22-aa,1.22+aa,d);
      vec3 c=mix(vec3(.39,.111,.024),ink.rgb,fill);
      gl_FragColor=vec4(c,ink.a*edge*(.76+.24*fill));
      #include <colorspace_fragment>
    }`)
  const [at,form,col]=batch.buffers
  const {base,floor:surface}=terrain
  let fade=0
  function update(time,dt,p,route){
    if(!route||route.length<2){
      const old=fade
      fade=max(0,fade-dt*5)
      if(fade===0)batch.begin()
      else for(let k=0;k<batch.geo.instanceCount;k++)col.setW(k,col.getW(k)*fade/old)
      batch.end()
      return
    }
    batch.begin()
    fade=min(1,fade+dt*5.5)
    let distance=0
    for(let i=1;i<route.length;i++){
      distance+=hypot(route[i].x-route[i-1].x,route[i].z-route[i-1].z)
    }
    const range=low?8:11,step=.81
    let k=floor((distance-.64)/step),s=distance-k*step-.64
    let progress=0
    for(let j=1;j<route.length&&s<distance-.49&&s<range;j++){
      const a=route[j-1],b=route[j]
      const dx=b.x-a.x,dz=b.z-a.z,d=hypot(dx,dz)
      if(d<.001)continue
      for(;s<=progress+d&&s<range&&s<distance-.49;s+=step,k--){
        if(batch.geo.instanceCount>=capacity)break
        const u=(s-progress)/d
        let fx=dx/d,fz=dz/d
        const other=u<.5?route[j-2]:route[j+1]
        if(other){
          const ox=u<.5?a.x-other.x:other.x-b.x
          const oz=u<.5?a.z-other.z:other.z-b.z
          const q=(.46-.41*sin(PI*u))/max(.001,hypot(ox,oz))
          fx+=q*ox;fz+=q*oz
          const inv=1/max(.001,hypot(fx,fz))
          fx*=inv;fz*=inv
        }
        const foot=k%2?.072:-.072
        const x=a.x+dx*u+fz*foot,z=a.z+dz*u-fx*foot
        const ahead=hypot(x-p.x,z-p.z)
        const pulse=(time*.44+(distance-s)*.085)%1
        const light=smooth(0,.15,pulse)*(1-smooth(.22,.67,pulse))
        const alpha=fade*smooth(.5,1.35,ahead)*(1-smooth(range*.66,range,s))*(.094+light*.51)
        if(alpha<=.01)continue
        const y=base(x,z)
        if(surface(x,z,Infinity,.155)>y+.235)continue
        const tiltX=(base(x+.33,z)-base(x-.33,z))/.66
        const tiltZ=(base(x,z+.33)-base(x,z-.33))/.66
        const n=batch.geo.instanceCount++
        at.setXYZW(n,x,y+.014+.052*(abs(tiltX)+abs(tiltZ)),z,1+.14*light)
        form.setXYZW(n,fx,fz,tiltX,tiltZ)
        col.setXYZW(n,1.35+.42*light,.78+.27*light,.21+.21*light,alpha)
      }
      progress+=d
    }
    batch.end()
  }
  return update
}

function source(terrain,x,z,index,rng){
  const y=terrain.floor(x,z)
  let height=.79
  // Clear low obstacles beside an otherwise open landing place.
  for(const b of terrain.near?.(x,z)||[]){
    if(b.h>y+1.6||b.h<=y)continue
    const d=hypot(max(0,x-b.right,b.left-x),max(0,z-b.back,b.front-z))
    if(d<.74)height=max(height,b.h-y+.57)
  }
  const flat=terrain.base(x+.9,z)===y&&terrain.base(x-.9,z)===y&&terrain.base(x,z+.9)===y&&terrain.base(x,z-.9)===y
  return {index,point:new T.Vector3(x,y,z),insect:new T.Vector3(),height,flat,offset:rng()*tau,speed:.97+.37*rng(),hue:rng()}
}

// A tilted orbit with an independent updraft. Fore and hind wing motion
// lags behind the body, and a few beats at a time open out into a glide.
function flight(spot,time,pos){
  const {point:p,offset,speed,height}=spot
  const t=time*speed+offset
  const a=2.23*t+offset,b=1.83*t-.46*offset
  pos.x=p.x+.361*sin(t)+.113*sin(a)
  pos.z=p.z+.317*cos(t)+.089*cos(b)
  pos.y=p.y+height+.22*sin(t*1.73)+.115*cos(2.88*t+offset)+.029*sin(9.41*t)
  return atan2(.361*cos(t)+.252*cos(a),-.317*sin(t)-.163*sin(b))
}

const duration={butterfly:1.39,heart:1.79,perch:1.14,finale:3.72}

export function createTrails(scene,terrain,low=false){
  const rng=randomSeed(7112)
  const spots=flutterSpots.map(([x,z],i)=>source(terrain,x,z,i,rng))
  const taken=new Uint8Array(spots.length)
  const winds=insects(scene,spots.length+22,low)
  const dust=motes(scene,low?200:452)
  const guide=prints(scene,terrain,low)
  const pos=new T.Vector3(),trail=new T.Vector3()
  const bursts=[]
  const flakes=Array.from({length:64},()=>[tau*rng(),rng(),rng(),rng()])
  function nearest(player){
    let best=null,distance=Infinity
    for(const s of spots){
      if(taken[s.index])continue
      const d=(s.point.x-player.x)**2+(s.point.z-player.z)**2
      if(d<distance){distance=d;best=s}
    }
    return best?{index:best.index,point:best.point.clone(),distance:Math.sqrt(distance)}:null
  }
  function burst(point,kind='butterfly',linger=0){
    if(!Object.hasOwn(duration,kind))return
    if(bursts.length>=6)bursts.shift()
    const spot=kind==='butterfly'?spots.find(s=>hypot(s.point.x-point.x,s.point.z-point.z)<.01):null
    const origin=new T.Vector3(point.x,point.y??terrain.floor(point.x,point.z),point.z)
    // A stationary cat watches for .83s before he swats. Let the butterfly
    // stay in reach until the paw starts up, even after crediting the find.
    bursts.push({point:origin,kind,age:spot?-linger:0,linger,phase:rng()*tau,spot})
  }
  // A collection continues the exact same wingbeat into a rising spiral.
  function wing(s,t,size,rise=0){
    const phase=t*s.speed+s.offset
    const beat=t*(27.1+4*s.hue)+s.offset+1.13*sin(3.17*phase)
    const glide=smooth(.68,.96,sin(phase*2.64))*(1-rise)
    const yaw=flight(s,t,pos)
    const spin=3.9*rise+s.offset
    pos.x+=.75*rise*sin(spin)
    pos.y+=1.85*rise
    pos.z+=.75*rise*cos(spin)
    s.insect.copy(pos)
    winds.add(pos.x,pos.y,pos.z,size,yaw+rise*3.2,-.43+.19*sin(phase*2.11)-.36*rise,
      .31*cos(phase*1.47)+.19*rise*sin(spin),beat+rise*4,1-.79*glide,1.08+.15*s.hue+.77*rise)
  }
  function hover(s,t,p,guide){
    const distance=hypot(s.point.x-p.x,s.point.z-p.z)
    const range=low?28:39
    if(distance>range)return
    const visibility=1-smooth(range*.79,range,distance)
    const phase=t*s.speed+s.offset
    const size=(.229+.041*smooth(5,24,distance))*visibility
    wing(s,t,size)
    if(!guide)return
    const {x,y,z}=pos
    dust.add(halo,x,y,z,.68*size,honey,.13*visibility)
    if(s.flat&&distance<12){
      const reflected=(1-smooth(8,12,distance))*.042/(y-s.point.y)
      dust.add(reflection,x,s.point.y+.01,z,.21,honey,reflected)
    }
    const glint=smooth(.24,.91,sin(phase*3.41))
    dust.add(spark,x+.36*size,y+.29*size,z-.12,.092*size*glint,custard,glint,phase*.47,.77)
    const n=low?4:7
    for(let j=0;j<n;j++){
      const u=(.95*t+j/n+s.hue)%1
      flight(s,t-u*.95,trail)
      const flicker=.5+.5*cos(u*13+j)
      const r=(.011+.009*flicker)*(1-.72*u)
      dust.add(j===0?spark:pollen,trail.x+.093*u*sin(4*u+j),trail.y-.45*u,
        trail.z+.092*u*cos(2*u+j),j===0?r*2:r,honey,visibility*(1-u*u),2*u)
    }
  }
  function celebrate(event,t){
    const {age,point,kind,phase,spot}=event
    if(age<0){
      wing(spot,t,.229)
      // Acknowledge the find on the chime, even during the watch before a swipe.
      const flash=1-smooth(.04,.26,age+event.linger)
      dust.add(spark,pos.x,pos.y,pos.z,.145*flash,custard,flash,phase)
      return
    }
    const u=age/duration[kind]
    const finale=kind==='finale',love=kind==='heart',stone=kind==='perch'
    if(spot)flight(spot,t-age,point)
    const x=point.x,y=point.y+(spot?0:love?.6:stone?.1:.71),z=point.z
    if(kind==='butterfly'){
      const rise=.28*smooth(0,.31,u)+.72*smooth(.12,.89,u)
      const size=(.23+.047*sin(PI*u))*(1-smooth(.47,.88,u))
      if(spot)wing(spot,t,size,rise)
      else{
        pos.set(x,y+1.85*rise,z)
        winds.add(x,pos.y,z,size,phase+rise*3.2,-.47-.36*rise,.32*sin(phase),t*33.5,1,1.22+.55*u)
      }
      dust.add(halo,pos.x,pos.y,pos.z,.57*size,honey,.36)
    }
    if(love){
      for(let i=0;i<3;i++){
        const r=(u-i*.088)/(1-i*.088)
        if(r<=0)continue
        const show=smooth(0,.092,r)*(1-smooth(.51,1,r))
        const toss=smooth(0,.37,r)
        const shift=(i===0?0:i===1?-1:1)*(.09+.09*toss)+.046*sin(r*7+i)
        const size=(i===0?.118:.073)*(.6+.4*show)
        const h=y+.11+.55*r+(i===0?.13:0)
        dust.add(heart,x,h,z,size,i?rose:coral,show,.14*sin(i*4+r*7),shift)
      }
    }
    if(finale){
      const n=low?5:7
      for(let i=0;i<n;i++){
        const [a,b,c]=flakes[i]
        const k=max(0,(u-b*.14)/(1-b*.14)),angle=tau*i/n+.13*phase+5.56*u+.12*cos(3.52*k+a)
        const h=(.98+1.22*c)*sin(k*2.3)
        const s=smooth(0,.14,k)*(1-smooth(.67,1,k))
        winds.add(x+h*sin(angle),y+3.25*k+.51*sin(7*k+a*2.86),z+h*cos(angle),
          .234*s,angle+PI/2,-.54,.33*sin(a+11*k),29*t+a,.92,1.24)
      }
    }
    const pop=1-smooth(0,.37,u)
    dust.add(halo,x,y,z,(1.03-pop*.73)*(stone?.63:1),love?rose:honey,.29*pop)
    const count=finale?36:stone?10:love?7:14
    for(let i=0;i<(low?count*.55:count);i++){
      const [a,b,c,d]=flakes[i]
      const delay=(spot?.06:.14)*b
      const v=(u-delay)/(1-delay)
      if(v<=0)continue
      const alpha=smooth(0,spot?.042:.084,v)*(1-smooth(.49+.25*b,1,v))
      const orbit=(1-(1-v)**3)*(.32+.82*c)*(finale?2.6:love?.63:1)
      const theta=i*2.39996+phase+.37*a+v*(finale?4.68:1.24)
      const rise=stone?sin(v*PI)*(.21+.45*d)
        :love?v*(.94+1.27*d)
        :finale?v*(2.55+d*2.63)
        :v*(1.71*d+.2)+sin(PI*v)*.57-.67*v*v
      const card=finale&&i%19===0?heart
        :i%3===0?spark:i%4===1?petal:pollen
      const size=(card===heart?.103:card===spark?.098:card===petal?.071:.045)*(.52+c)
      const tint=card===heart?coral:love?rose:i%3===1?amber:i%3===0?custard:honey
      const spin=card===heart?.27*sin(a+4*v):theta+v*3.42
      const r=card===heart?0:card===petal?.23+.34*d:1
      dust.add(card,x+orbit*sin(theta),y+rise,z+orbit*cos(theta),
        size*(.26+.24*alpha)*(love?.66:spot&&card===spark?1.42:1),tint,alpha,spin,r)
    }
  }
  function update(time,dt,player,found=[],route=[]){
    taken.fill(0)
    for(const index of found)taken[index]=1
    winds.begin()
    dust.begin()
    for(let i=bursts.length-1;i>=0;i--){
      const event=bursts[i]
      event.age+=dt
      if(event.age>=duration[event.kind])bursts.splice(i,1)
      else celebrate(event,time)
    }
    for(const s of spots)if(!taken[s.index])hover(s,time,player,route.length>0&&hypot(route.at(-1).x-s.point.x,route.at(-1).z-s.point.z)<.4)
    winds.end()
    dust.end()
    guide(time,dt,player,route)
  }
  // Keep the route and pickup anchored at the spot. Only the eyes and
  // paws follow the orbit, including the first beats after collection.
  function butterfly(aim){
    return spots.find(s=>s.point.x===aim.x&&s.point.z===aim.z)?.insect
  }
  return {update,burst,nearest,butterfly}
}
