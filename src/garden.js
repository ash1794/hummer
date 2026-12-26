import * as T from 'three'
import { blocks, streets, randomSeed } from './layout.js'

const { sin, cos, PI, floor, abs, max, min, hypot } = Math
const tau = PI * 2, goldenAngle = PI * (3 - Math.sqrt(5))
const V = T.Vector3
const radial = (angle, distance, height = 0) => new V(cos(angle)*distance,height,sin(angle)*distance)
const offset = (base, angle, distance, height) => radial(angle,distance,height).add(base)
const up = new V(0,1,0)

// Painted surface details only. Every blade, folded leaf and flower petal
// has its own tapered silhouette and curvature in the geometry.
function gardenMap() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const c = canvas.getContext('2d'), rng = randomSeed(8637)
  c.fillStyle = '#ffffff'
  c.fillRect(0,0,512,512)
  const wash = (...stops) => {
    const gradient = c.createLinearGradient(0,256,0,0)
    stops.forEach((stop,i)=>gradient.addColorStop(i/(stops.length-1),stop))
    c.fillStyle = gradient
    c.fillRect(0,0,256,256)
  }
  function stroke(color,w,x,y,u,v,X,Y) {
    c.strokeStyle=color
    c.lineWidth=w
    c.beginPath()
    c.moveTo(x,y)
    c.quadraticCurveTo(u,v,X,Y)
    c.stroke()
  }
  wash('#99a6b3','#dfebea','#faffec')
  for(const s of [-1,1]) {
    for(let j=0;j<7;j++){
      const y=251-j*34
      stroke('#3c617234',3,128,y,128+s*67,y-20,128+s*142,y-89)
      stroke('#fffbd574',3,128,y-4,128+s*62,y-23,128+s*142,y-93)
    }
    stroke('#ffffbbaa',7,128+s*123,260,128+s*119,90,128+s*127,7)
  }
  stroke('#fffacd',6,128,265,127,126,127,-4)
  c.save()
  c.translate(256,0)
  wash('#c27869','#f9e1d2','#fff3e8','#fffdf2')
  for(let i=0;i<22;i++) {
    const x=rng()*256
    stroke(i%3?'#ffffff62':'#ab49511b',1+4*rng(),128+(x-128)*.38,253,x+rng()*42-21,168,x,rng()*74)
  }
  c.restore()
  c.save()
  c.translate(0,256)
  wash('#c1c9ac','#dfebc4','#f4fada','#fff9c2')
  for(let i=0;i<23;i++){
    const x=rng()*256
    stroke(i%2?'#ffffff80':'#61765552',1+8*rng(),x,256,x+4,140,x,19*rng())
  }
  c.restore()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  return map
}

function shapes(){
  const positions=[], colors=[], normals=[], uv=[], detail=[], index=[]
  const shade = new T.Color()
  function vertex(p,normal,hex,light,cell=3,u=.5,v=.5,tint=0) {
    positions.push(p.x,p.y,p.z)
    normals.push(normal.x,normal.y,normal.z)
    shade.setHex(hex).multiplyScalar(light)
    colors.push(shade.r,shade.g,shade.b)
    uv.push(((cell%2)+.02+u*.96)*.5,(1-floor(cell/2)+.02+v*.96)*.5)
    detail.push(tint,cell===1?1:0)
    return positions.length/3-1
  }
  function quad(a,b,c,d){
    index.push(a,b,c,a,c,d)
  }
  function finish(){
    const geo=new T.BufferGeometry()
    for(const [name,data,size] of [['position',positions,3],['normal',normals,3],
      ['color',colors,3],['uv',uv,2],['gardenDetail',detail,2]]) {
      geo.setAttribute(name,new T.Float32BufferAttribute(data,size))
    }
    geo.setIndex(index)
    geo.computeBoundingSphere()
    return geo
  }
  return { vertex, quad, index, finish }
}

function shrub(form,simple){
  const random=randomSeed(8123+form*53083)
  const signed=()=>random()*2-1
  const {vertex,quad,index,finish}=shapes()
  const broad=form===1, flowering=form!==0
  const palette=[
    [0x155347,0x297358,0x358441,0x639e3a,0x86ae42],
    [0x104b41,0x1b6848,0x317d3c,0x519338,0x72a431],
    [0x1d633d,0x3c823b,0x559237,0x71a534,0x91b83a]
  ][form]

  function stem(base,tip,r){
    if(simple)return
    const axis=tip.clone().sub(base).normalize()
    const u=new V(1,0,0).cross(axis).normalize(),v=axis.clone().cross(u)
    let start=0
    for(let i=0;i<3;i++){
      const n=u.clone().multiplyScalar(cos(i*tau/3)).addScaledVector(v,sin(i*tau/3))
      const a=vertex(base.clone().addScaledVector(n,r),n,0x395429,.72)
      if(i===0)start=a
      vertex(tip.clone().addScaledVector(n,.48*r),n,0x699839,1)
      if(i)quad(a-2,a,a+1,a-1)
    }
    quad(start+4,start,start+1,start+5)
  }

  // A raised spine, rolled shoulders, and translucent-looking young tips.
  function leaf(base,a,len,rise,w,arch,tone,light,lean){
    const tip=offset(base,a,len,rise)
    const across=radial(a+PI/2,1,lean)
    const normal=radial(a,.49,.86).normalize()
    const b=vertex(base,normal,tone,.39*light,0,.5,0)
    if(simple){
      const p=offset(base,a,len*.52,rise*.52+arch)
      const l=vertex(p.clone().addScaledVector(across,-w),normal,tone,.83*light,0,0,.52)
      const r=vertex(p.clone().addScaledVector(across,w),normal,tone,.95*light,0,1,.52)
      const t=vertex(tip,normal,tone,1.32*light,0,.5,1)
      quad(b,l,t,r)
      return
    }
    for(const t of [.33,.69]){
      const p=offset(base,a,len*t,rise*t+sin(t*PI)*arch)
      const width=w*(t<.5?1:.8)
      for(let s=-1;s<=1;s++){
        const q=p.clone().addScaledVector(across,s*width)
        q.y-=abs(s)*width*.37
        const n=normal.clone().addScaledVector(across,s*.57).normalize()
        vertex(q,n,tone,light*(s===0?1.14:s===1?.91:.72)*(.62+t*.69),0,(s+1)*.5,t)
      }
    }
    const end=vertex(tip,normal,tone,1.29*light,0,.5,1)
    index.push(b,b+1,b+2,b,b+2,b+3)
    quad(b+1,b+4,b+5,b+2)
    quad(b+2,b+5,b+6,b+3)
    index.push(b+4,end,b+5,b+5,end,b+6)
  }

  function flower(base,angle,radius,tilt,brightness){
    const normal=radial(angle,sin(tilt),cos(tilt))
    const u=radial(angle+PI/2,1)
    const v=normal.clone().cross(u)
    const point=(a,r,h)=>base.clone().addScaledVector(u,radius*r*cos(a))
      .addScaledVector(v,radius*r*sin(a)).addScaledVector(normal,radius*h)
    const count=broad?5:9
    const phase=angle*.87
    const petal=(p,n,light,x,y,tint=1)=>vertex(p,n,0xffffff,brightness*light,1,x,y,tint)
    if(simple){
      const middle=petal(base,normal,.46,.5,0)
      let last=petal(point(0,1,.18),normal,1.32,.5,.89)
      for(let i=1;i<=8;i++){
        const next=petal(point(i*PI/4,i%2?.75:1,.23),normal,1.31,.5,.86)
        index.push(middle,last,next)
        last=next
      }
      return
    }
    for(let j=0;j<count;j++){
      const a=j*tau/count+phase
      const w=(broad?.73:.32), h=(broad?.34:.18)+sin(3*a)*.12
      const dir=u.clone().multiplyScalar(cos(a)).addScaledVector(v,sin(a))
      const n=normal.clone().addScaledVector(dir,-.26).normalize()
      const root=petal(point(a,.08,-.07),n,.61,.5,0)
      const l=petal(point(a-w,.68,h*.8),n,.84,0,.55)
      const r=petal(point(a+w,.73,h*.62),n,1,.99,.58)
      const m=petal(point(a,.59,h*.3),n,1.14,.5,.5)
      const L=petal(point(a-w*.58,.934,h),normal,1.25,.17,.91,.88)
      const R=petal(point(a+w*.54,.96,h+.05),normal,1.15,.83,.93,.92)
      const tip=petal(point(a-.02,1.066,h+.057),normal,1.36,.5,.99,.86)
      index.push(root,l,m,root,m,r,l,L,m,m,L,R,m,R,r)
      index.push(L,tip,R)
    }
    const center=vertex(point(0,0,.31),normal,0xffda42,1.4)
    const ring=[]
    for(let j=0;j<7;j++){
      ring.push(vertex(point(j*tau/7,broad?.2:.27,.072),normal,j%2?0xffb01e:0xfb7e17,1.1))
    }
    for(let j=0;j<7;j++)index.push(center,ring[j],ring[(j+1)%7])
  }

  const stalks=22
  for(let i=0;i<stalks;i++){
    const f=(i+.5)/stalks,a=i*goldenAngle+signed()*.24
    const r=.72*Math.sqrt(f)+.032*signed()
    const h=.88-.39*f+.11*signed()
    const root=radial(a,r*.57,.007)
    const tip=radial(a,r,h)
    stem(root,tip,.016)
    if(simple){
      // Keep the shaded skirts attached to the planting bed as the finer
      // stems disappear. Two slanted leaves meet under each outer tuft.
      leaf(radial(a,.14,.012),a,.59,.51,.246,.062,palette[i%2],.72,.18)
      if(i%2)leaf(radial(a,.29,.026),a+.34,.57,.31,.214,.044,palette[1],.79,-.25)
    }
    for(let j=0;j<5;j++){
      const t=.24+.164*j
      const point=root.clone().lerp(tip,t)
      const b=a+(j%2?1:-1)*(.48+random()*1.11)
      const length=(broad?.43:.4)*(.84+.37*random())
      const lift=(.12+.12*signed())*t-.087*f
      const width=length*(broad?.353:form===0?.235:.292)
      const arch=.092+.052*random()
      const color=palette[min(4,floor(t*2.2+2.51*random()))]
      const brightness=.63+.37*t+.18*signed()
      const lean=signed()*.64
      if(simple&&j<3&&j!==1)continue
      leaf(point,b,length,lift,simple?width*1.95:width,arch,color,brightness,lean)
    }
    const blossom=flowering&&(i%3===1||i%5===0)
    if(blossom){
      const q=offset(tip,a,.086,.108+.1*random())
      const radius=(broad?.132:.106)*(.92+.35*random())
      const tilt=.43+.73*random(), light=.96+.3*random()
      stem(tip,q,.012)
      flower(q,a,radius,tilt,light)
      if(i%3===1){
        const second=offset(tip,a+1.21,.184,.11)
        stem(tip,second,.008)
        if(!simple)flower(second,a+1.21,radius*.62,tilt+.09,light)
      }
    }else{
      leaf(tip,a,.319,.14,.127,.082,palette[3+i%2],.96,.24)
    }
  }
  return finish()
}

// Narrow leaves at the garden edge, interspersed with smaller open flowers.
function groundCover() {
  const {vertex,quad,index,finish}=shapes()
  const rand=randomSeed(2581)
  for(let i=0;i<19;i++){
    const a=i*goldenAngle, r=.39+rand()*.62, h=1.08-.74*r+rand()*.19
    const tip=radial(a,r,h),mid=radial(a,r*.51,h*.8+.23)
    const side=radial(a+PI/2,.048+rand()*.071)
    const n=radial(a,.6,.8)
    const tone=[0x2f7542,0x589331,0x8fb637,0x457d36][i%4]
    const b=vertex(radial(a,r*.2,.015),n,tone,.43,0,.5,0)
    const l=vertex(mid.clone().sub(side),n,tone,.86,0,0,.5)
    const c=vertex(mid.clone().addScaledVector(up,.076),n,tone,1.27,0,.5,.5)
    const f=vertex(mid.clone().add(side),n,tone,1,0,1,.5)
    const end=mid.clone().lerp(tip,.6).addScaledVector(up,.068)
    const L=vertex(end.clone().addScaledVector(side,-.66),n,tone,.98,0,0,.82)
    const R=vertex(end.clone().addScaledVector(side,.66),n,tone,1.06,0,1,.82)
    const t=vertex(tip,n,tone,1.38,0,.5,1)
    index.push(b,l,c,b,c,f,l,L,c,c,R,f,c,L,R,L,t,R)
  }
  for(let j=0;j<5;j++){
    const a=j*goldenAngle,r=.18+.39*rand()
    const top=radial(a,r,.73+rand()*.32)
    const n=radial(a,.72,.69)
    const x=radial(a+PI/2,1),y=n.clone().cross(x)
    const pt=(ang,r,h)=>top.clone().addScaledVector(x,r*cos(ang))
      .addScaledVector(y,r*sin(ang)).addScaledVector(n,h)
    const base=radial(a,.18,.08)
    const s=vertex(base,n,0x46742f,.7)
    vertex(base.clone().addScaledVector(x,.04),n,0x56893a,.8)
    vertex(top,n,0x67973f,1)
    vertex(top.clone().addScaledVector(x,-.021),n,0x59883e,1)
    quad(s,s+1,s+2,s+3)
    const center=vertex(pt(0,0,.072),n,0xffbe28,1.5)
    for(let i=0;i<5;i++){
      const u=i*tau/5
      const p=vertex(pt(u-.58,.054,.02),n,0xffb927,1.04)
      vertex(pt(u-.49,.127,.045),n,0xffffff,.95,1,.02,.62,1)
      vertex(pt(u-.08,.179,.068),n,0xffffff,1.36,1,.45,.94,.94)
      vertex(pt(u+.42,.144,.06),n,0xffffff,1.18,1,.92,.79,1)
      vertex(pt(u+.65,.054,.02),n,0xffc842,1.1)
      index.push(p,p+1,p+2,p,p+2,p+4,p+2,p+3,p+4,p,center,p+4)
    }
  }
  return finish()
}

function blades(dense) {
  const {vertex,quad,index,finish}=shapes()
  const random=randomSeed(dense?16163:42879)
  const count=dense?24:10
  for(let i=0;i<count;i++){
    const tall=i<7
    const a=i*goldenAngle, base=radial(a,Math.sqrt(random())*.223,-.005)
    const heading=a+.76*random()-.38
    const across=radial(heading+PI/2,.005+random()*.009)
    const h=(.055+.116*random())*(tall?1:.61),length=.023+.069*random()
    const n=radial(heading,.58,.816)
    const tone=[0x96be41,0x9dbb47,0x79ae3e,0xb2c54c,0x83b63c][i%5]
    const b=vertex(base.clone().sub(across),n,0x59883b,.88,2,0,0,1)
    vertex(base.clone().add(across),n,0x7d9d36,.96,2,1,0,1)
    if(dense&&tall){
      const m=offset(base,heading,length*.27,h*.57)
      vertex(m.clone().addScaledVector(across,.54),n,tone,1.12,2,1,.6,1)
      vertex(m.clone().addScaledVector(across,-.54),n,tone,1.02,2,0,.6,1)
      quad(b,b+1,b+2,b+3)
    }
    const t=vertex(offset(base,heading,length,h),n,tone,1.22,2,.5,1,1)
    index.push(t-2,t-1,t)
  }
  return finish()
}

// Fine thatch and soft occlusion at the foot of each tuft. These use the
// same instance matrices as the nearest blades and fade out with them.
function thatch(near,range,flowers=false){
  let texture=null
  if(typeof document!=='undefined'){
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=192
    const ctx=canvas.getContext('2d'),rand=randomSeed(4128)
    const glow=ctx.createRadialGradient(96,96,0,96,96,94)
    glow.addColorStop(0,flowers?'rgba(21,43,29,.67)':'rgba(40,75,23,.23)')
    glow.addColorStop(.67,flowers?'rgba(31,64,33,.32)':'rgba(53,89,31,.16)')
    glow.addColorStop(1,'rgba(65,90,24,0)')
    ctx.fillStyle=glow
    ctx.fillRect(0,0,192,192)
    for(let i=0;i<185;i++){
      const a=rand()*tau,r=Math.sqrt(rand())*77,x=96+cos(a)*r,y=96+sin(a)*r
      ctx.fillStyle=['#2b572b52','#b6ca4638','#ffc92b2d','#446c2235'][i%4]
      ctx.beginPath()
      ctx.moveTo(x-6,y-1)
      ctx.lineTo(x+2,y+3)
      ctx.lineTo(x+8,y-5*rand())
      ctx.lineTo(x+1,y)
      ctx.fill()
    }
    texture=new T.CanvasTexture(canvas)
    texture.colorSpace=T.SRGBColorSpace
  }
  const span=flowers?2.06:.61
  const plane=new T.PlaneGeometry(span,span).rotateX(-PI/2).translate(0,flowers?.029:.008,0)
  const mat=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.range={value:range}
    shader.vertexShader='varying float vOpacity;uniform float range;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vOpacity=1.-smoothstep(.68*range,range,distance(cameraPosition,instanceMatrix[3].xyz));
      `)
    shader.fragmentShader='varying float vOpacity;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        diffuseColor.a*=vOpacity;
      `)
  }
  const ground=new T.InstancedMesh(plane,mat,1)
  ground.name=flowers?'Flower shade':'Grass roots'
  ground.instanceMatrix=near.instanceMatrix
  ground.count=0
  ground.frustumCulled=false
  return ground
}

function materials(map,time,player,range=0){
  const paint=new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide})
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide})
  function animate(shader){
    shader.uniforms.gardenTime=time
    shader.uniforms.gardenPlayer=player
    shader.uniforms.grassRange={value:range}
    shader.vertexShader=`
      attribute vec2 gardenDetail;
      uniform float gardenTime, grassRange;
      uniform vec3 gardenPlayer;
      varying float vPetal;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 worldPlant=(instanceMatrix*vec4(position,1.)).xyz;
      vec2 axis=normalize(vec2(instanceMatrix[0].x,instanceMatrix[2].x));
      vec2 toCat=worldPlant.xz-gardenPlayer.xz;
      float brush=1.-smoothstep(.03,.47,length(toCat)+max(0.,gardenPlayer.y-worldPlant.y));
      float wave=sin(gardenTime*1.73+dot(worldPlant.xz,vec2(.77,.56)));
      wave+=.48*sin(gardenTime*2.55+dot(worldPlant.xz,vec2(2.52,-1.43)));
      float h=max(0.,position.y);
      if(grassRange>0.){
        float d=distance(cameraPosition,worldPlant);
        transformed.y=mix(transformed.y,-.018,smoothstep(grassRange*.68,grassRange,d));
        transformed.xz+=axis*(wave*.182*h);
      }else{
        transformed.xz+=axis*(wave*.036*h*h);
      }
      transformed.xz+=vec2(dot(vec2(axis.x,-axis.y),toCat),dot(axis.yx,toCat))*brush*h;
      transformed.y*=1.-.50*brush;
      vPetal=gardenDetail.y;
    `)
  }
  depth.onBeforeCompile=animate
  paint.onBeforeCompile=shader=>{
    animate(shader)
    shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb=color.rgb*mix(vec3(1.),instanceColor,gardenDetail.x);
      #endif
    `)
    shader.fragmentShader='varying float vPetal;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        normal=normalize(vNormal);
      `)
      .replace('#include <opaque_fragment>',`
        outgoingLight+=diffuseColor.rgb*(vec3(.047,.089,.145)+vec3(.21,.12,.01)*vPetal);
        #include <opaque_fragment>
      `)
  }
  return {paint,depth}
}

// Square-capped strips, matching the paving in drawGround. The returned
// clearance is conservative around corners, including both diagonal walks.
function clearances(){
  const masks=[]
  function rectangle(x,z,w,d,ux=1,uz=0) {
    masks.push({x,z,ux,uz,rx:w*.5,rz:d*.5})
  }
  for(const [x1,z1,x2,z2,width] of streets){
    const dx=x2-x1,dz=z2-z1,length=hypot(dx,dz),span=width+.46
    rectangle((x1+x2)*.5,(z1+z2)*.5,length+span,span,dx/length,dz/length)
  }
  for(const [,x,z,w,d,,turn] of blocks) {
    rectangle(x,z,(turn%2?d:w)+1.16,(turn%2?w:d)+1.16)
  }
  rectangle(-58,38.5,16,31)
  rectangle(-34,37,15,27)
  rectangle(-47,-87,38,52)
  rectangle(29,-92,13,29)
  function distance(m,x,z) {
    const dx=x-m.x,dz=z-m.z
    return max(abs(dx*m.ux+dz*m.uz)-m.rx,abs(dz*m.ux-dx*m.uz)-m.rz)
  }
  function room(x,z,local=masks) {
    let free=min(73-x,x+74,110-z,z+120,hypot(x+10,z)-12.81,hypot(x+46,z*18/17)-18.28)
    for(const m of local){
      free=min(free,distance(m,x,z))
      if(free<=0)break
    }
    return free
  }
  return {room,near:(x,z,r)=>masks.filter(m=>distance(m,x,z)<r)}
}

const blooms=[0xff4d2c,0xff7452,0xffc149,0xfff3d8,0xf24973,0xff8681,0xffecc1,0xffab24]

function planting(beds,room){
  const plants=[],edges=[],random=randomSeed(7807)
  const tint=new T.Color()
  function plant(x,z,r,form,flower){
    const size=r*(.87+.28*random())
    plants.push({x,z,r,form,flower,matrix:new T.Matrix4().makeRotationY(tau*random())
      .scale(new V(r,size,r)).setPosition(x,0,z)})
  }
  function brick(x,z,a,len,w,h,tone){
    if(room(x,z)<hypot(len,w)*.5)return
    const matrix=new T.Matrix4().makeRotationY(-a).scale(new V(len,h,w)).setPosition(x,h*.5,z)
    edges.push({x,z,matrix,tone:tint.setHex(tone).clone()})
  }
  function nearby(b,x,z){
    return b&&hypot(b[0]-x,b[1]-z)<1.31
  }
  for(let i=0;i<beds.length;i++){
    const [bx,bz,r,bloom]=beds[i]
    const prev=nearby(beds[i-1],bx,bz)?beds[i-1]:null
    const next=nearby(beds[i+1],bx,bz)?beds[i+1]:null
    const from=prev||beds[i],to=next||beds[i]
    const a=Math.atan2(to[1]-from[1],to[0]-from[0])
    let x=bx,z=bz,clear=room(x,z)
    // Tight borders (notably the library facade) fit better when centred
    // in the open soil between the foundations and the walk.
    if(clear<.82){
      for(const shift of [-.38,.38,-.62,.62]){
        const X=bx-sin(a)*shift,Z=bz+cos(a)*shift,space=room(X,Z)
        if(space>clear+.07){ x=X; z=Z; clear=space }
      }
    }
    if(clear<.26)continue
    const size=min(r,clear*.87)
    const color=floor(i/4+abs(x)*.12+abs(z)*.19)%blooms.length
    const form=bloom?(color===2||color===3||color>5?2:1):0
    plant(x,z,size,form,blooms[color])
    const length=hypot(to[0]-from[0],to[1]-from[1])/(prev&&next?2:1)||1.08
    const radius=.72
    // Low fired-clay coping, with a darker loam strip under the leaves.
    brick(x,z,a,length-.004,1.41,.017,0x513c29)
    for(const side of [-1,1]){
      for(const step of [-1,1]){
        const dx=step*length*.25, dz=side*radius
        const X=x+cos(a)*dx-sin(a)*dz, Z=z+sin(a)*dx+cos(a)*dz
        brick(X,Z,a,length*.5-.014,.128,.095+random()*.023,
          [0xcc8350,0xcf8e62,0xd69969,0xe4ac80][floor(4*random())])
      }
      if((side<0&&!prev)||(side>0&&!next)){
        brick(x+cos(a)*length*.5*side,z+sin(a)*length*.5*side,a,.13,radius*2,.11,0xcd865e)
      }
      const u=side*(radius+.14*random()),v=(random()-.5)*.82
      const xx=x+cos(a)*v-sin(a)*u, zz=z+sin(a)*v+cos(a)*u
      if(room(xx,zz)>.32&&random()<.69){
        plant(xx,zz,.205+random()*.14,3,blooms[(color+2)%8])
      }
    }
  }
  // Pockets of low flowers spill along the two central lawns, interrupted
  // at every crossing and the gaps in front of the benches.
  for(const side of [-1,1])for(const start of [14,25,38,43,48,63,-26,-36]){
    for(let j=0;j<13;j++){
      const x=-10+side*(2.99+.4*random())
      const z=start+.37*j+.18*random()
      const r=.218+random()*.273
      if(room(x,z)<r+.03 || random()<.19)continue
      const color=(abs(start)+floor(j/5)+(side>0?3:0))%8
      plant(x,z,r,3,blooms[color])
      if(j===3||j===9){
        const xx=x+.5*side
        if(room(xx,z)>.51)plant(xx,z,.37,3,blooms[(color+1)%8])
      }
    }
  }
  // Dense patches of taller flowers punctuate the ribbon of small ones.
  // Leave the sides of the benches open and the two walks unobstructed.
  for(const [x,z,r,tone] of [
    [-13.93,45.42,.69,0xff4a20],[-6.18,45.06,.61,0xff693b],
    [-13.8,50.29,.56,0xffad34],[-6,51.85,.54,0xff7152],
    [-13.9,22.47,.6,0xf6401e],[-6.08,22.82,.59,0xff7a3c],
    [-13.87,-21.74,.55,0xe43756],[-6.24,-21.21,.59,0xf94c1e]
  ]){
    if(room(x,z)>r*1.17)plant(x,z,r,1,tone)
  }
  return {plants,edges}
}

// A regular spatial grid with jittered clumps. Generate each patch once,
// and only when the camera first approaches it. Blade heights fade from
// the tips down before a patch leaves the active set.
function lawn(terrain,mask,low,plants){
  const cache=new Map(), step=4
  const beds=plants.filter(p=>p.form<3)
  function patch(i,j){
    const key=i+128*j
    if(cache.has(key))return cache.get(key)
    const x0=i*step,z0=j*step
    const local=mask.near(x0+step*.5,z0+step*.5,4)
    const adjacent=beds.filter(p=>abs(p.x-x0-2)<3.2&&abs(p.z-z0-2)<3.2)
    const rng=randomSeed(211231+key*19)
    const lists=[[],[],[]]
    const cells=low?10:14
    for(let u=0;u<cells;u++)for(let v=0;v<cells;v++){
      const x=x0+(u+rng())*step/cells,z=z0+(v+rng())*step/cells
      const border=mask.room(x,z,local)
      if(border<.072||terrain.floor(x,z,Infinity,.05)>.13)continue
      if(adjacent.some(p=>(x-p.x)**2+(z-p.z)**2<.78*.78))continue
      const y=terrain.base(x,z)
      const hue=sin(x*.85+cos(z*.41))*.44+cos(1.9*z+.73*x)*.22+rng()*.47
      const r=min(border*2.3,.68+rng()*.56+hue*.18)
      const scale=r*(.78+rng()*.46)
      const a=rng()*tau
      const kind=rng()<.235?0:1
      lists[kind].push(x,y,z,cos(a)*r,sin(a)*r,scale,.79+hue*.29,.93+hue*.16,.83-.26*hue)
      if(rng()<.024&&border>.26&&hue>.31){
        const size=.075+.077*rng()
        lists[2].push(x,y,z,cos(a)*size,sin(a)*size,size,1,.69+.31*rng(),rng()<.5?.23:.8)
      }
    }
    const result=lists.map(data=>new Float32Array(data))
    cache.set(key,result)
    return result
  }
  return {patch,step}
}

export function createGarden(scene,beds,terrain,low=false){
  const garden=new T.Group()
  garden.name='Campus gardens'
  scene.add(garden)
  const map=gardenMap(), time={value:0}, player={value:new V()}
  const mask=clearances(), {plants,edges}=planting(beds,mask.room)
  const grass=lawn(terrain,mask,low,plants)
  const leaves=materials(map,time,player)
  const all=[]
  function instances(name,shape,material,count,cast=false){
    const mesh=new T.InstancedMesh(shape,material.paint,max(1,count))
    mesh.name=name
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count=0
    mesh.frustumCulled=false
    mesh.receiveShadow=true
    mesh.castShadow=cast
    if(cast)mesh.customDepthMaterial=material.depth
    garden.add(mesh)
    all.push(mesh)
    return mesh
  }
  const shrubNames=['Glossy foliage','Hibiscus','Daisies']
  const large=shrubNames.map((name,i)=>instances(name,shrub(i,false),leaves,plants.length,!low))
  const small=shrubNames.map((name,i)=>instances(name+' · distant',shrub(i,true),leaves,plants.length))
  const spray=groundCover()
  const cover=instances('Flower borders',spray,leaves,plants.length)
  const curb=instances('Garden edging',new T.BoxGeometry(),{paint:new T.MeshLambertMaterial()},edges.length)
  const radii=low?[17,7.4,9]:[23,10.7,13]
  const tufts=[blades(false),blades(true),spray].map((shape,i)=>
    instances(['Meadow','Grass blades','Clover'][i],shape,materials(map,time,player,radii[i]),i===2?480:7300))
  const roots=thatch(tufts[1],radii[1])
  const shade=thatch(cover,low?18:24,true)
  garden.add(roots,shade)
  const clip=new T.Frustum(),proj=new T.Matrix4(),sphere=new T.Sphere(),tint=new T.Color()
  const record=new T.Matrix4()
  const lastPos=new V(Infinity,0,0),lastDir=new V(),heading=new V(),lastProjection=new T.Matrix4()

  function update(t,camera,playerPos){
    time.value=t
    if(playerPos)player.value.copy(playerPos)
    if(!camera?.isCamera)return
    const eye=camera.position
    camera.getWorldDirection(heading)
    if(eye.distanceToSquared(lastPos)<.016 && heading.dot(lastDir)>.99988 &&
      lastProjection.equals(camera.projectionMatrix))return
    lastPos.copy(eye)
    lastDir.copy(heading)
    lastProjection.copy(camera.projectionMatrix)
    proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    clip.setFromProjectionMatrix(proj)
    const inView=(x,z,r)=>{
      sphere.center.set(x,.42,z)
      sphere.radius=r
      return clip.intersectsSphere(sphere)
    }
    for(const m of all)m.count=0
    for(const p of plants){
      const d2=(p.x-eye.x)**2+(p.z-eye.z)**2+eye.y**2
      if(d2>92*92||!inView(p.x,p.z,2.35))continue
      const close=(low?11.8:14)+(p.near?1.25:0)
      p.near=d2<close*close
      const m=p.form===3?cover:p.near?large[p.form]:small[p.form]
      if(p.form===3&&d2>(low?18*18:24*24))continue
      m.setMatrixAt(m.count,p.matrix)
      m.setColorAt(m.count++,tint.setHex(p.flower))
    }
    for(const e of edges){
      if((e.x-eye.x)**2+(e.z-eye.z)**2>55*55||!inView(e.x,e.z,1.4))continue
      curb.setMatrixAt(curb.count,e.matrix)
      curb.setColorAt(curb.count++,e.tone)
    }
    const {step,patch}=grass
    const radius=radii[0]+3
    for(let i=floor((eye.x-radius)/step);i<=floor((eye.x+radius)/step);i++){
      for(let j=floor((eye.z-radius)/step);j<=floor((eye.z+radius)/step);j++){
        const x=step*(i+.5), z=step*(j+.5)
        if(!inView(x,z,3.48))continue
        const dist=hypot(eye.x-x,eye.z-z,eye.y)
        if(dist>radius)continue
        const data=patch(i,j)
        for(let k=0;k<3;k++){
          const mesh=tufts[k],values=data[k],reach=radii[k]+.24
          if(dist>reach+3)continue
          for(let q=0;q<values.length && mesh.count<mesh.instanceMatrix.count;q+=9){
            const x=values[q],y=values[q+1],z=values[q+2]
            if((x-eye.x)**2+(z-eye.z)**2+(y-eye.y)**2>reach*reach)continue
            const a=values[q+3],b=values[q+4],h=values[q+5]
            record.set(a,0,b,x, 0,h,0,y, -b,0,a,z, 0,0,0,1)
            mesh.setMatrixAt(mesh.count,record)
            mesh.setColorAt(mesh.count++,tint.fromArray(values,q+6))
          }
        }
      }
    }
    roots.count=tufts[1].count
    roots.visible=roots.count!==0
    shade.count=cover.count
    shade.visible=shade.count!==0
    for(const m of all){
      m.visible=m.count!==0
      if(!m.visible)continue
      for(const attr of [m.instanceMatrix,m.instanceColor]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,m.count*attr.itemSize)
        attr.needsUpdate=true
      }
    }
  }
  return {update}
}
