import * as T from 'three'
import { blocks, streets, limit, surfaces, centre, randomSeed } from './layout.js'
import { CAT_SCALE, PLAN } from './scale.js'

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
  wash('#98a397','#d8e5df','#f6f8e9')
  for(const s of [-1,1]) {
    for(let j=0;j<7;j++){
      const y=251-j*34
      stroke('#304f4843',3,128,y,128+s*67,y-20,128+s*142,y-89)
      stroke('#fffbd574',2,128,y-3,128+s*62,y-23,128+s*142,y-93)
      for(let k=0;k<7;k++){
        const x=128+s*(20+13*k)
        stroke('#fffcda3a',1.3,x,y-7-k*7,x+s*5,y-k*7-22,x+s*21,y-k*7-45)
      }
    }
    stroke('#ffffbbaa',7,128+s*123,260,128+s*119,90,128+s*127,7)
  }
  stroke('#fffacd',6,128,265,127,126,127,-4)
  for(let i=0;i<1120;i++){
    c.fillStyle=i%3?'#32452919':'#fff9d343'
    c.fillRect(rng()*256,rng()*256,1+rng()*3,1+rng()*2)
  }
  c.save()
  c.translate(256,0)
  wash('#983636','#f3aa98','#ffe8da','#fffdf2')
  for(let i=0;i<39;i++) {
    const x=rng()*256
    stroke(i%3?'#ffffff62':'#b23c4e40',1+4*rng(),128+(x-128)*.22,253,x+rng()*42-21,168,x,rng()*74)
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
  // A small strip above the unpainted stem swatch gives the terracotta
  // garden edging a fired surface and a softened lip at cat height.
  c.save()
  c.translate(256,256)
  c.fillStyle='#e7dcd0'
  c.fillRect(0,0,256,112)
  for(let i=0;i<2500;i++){
    c.fillStyle=i%3?'#6e483527':'#fff5d969'
    c.fillRect(rng()*256,rng()*108,1+3*rng(),1+2*rng())
  }
  c.strokeStyle='#97604294'
  c.lineWidth=4
  c.strokeRect(2,2,252,108)
  c.strokeStyle='#fff4da'
  c.lineWidth=3
  c.strokeRect(6,6,244,100)
  c.restore()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  return map
}

function edging(){
  const box=new T.BoxGeometry()
  const {position,uv}=box.attributes,light=[]
  for(let i=0;i<position.count;i++){
    uv.setXY(i,(257+254*uv.getX(i))/512,(145+110*uv.getY(i))/512)
    const shade=position.getY(i)>0?1.21:.47
    light.push(shade,shade,shade)
  }
  box.setAttribute('color',new T.Float32BufferAttribute(light,3))
  return box
}

function shapes(tintLeaves=false){
  const positions=[], colors=[], normals=[], uv=[], detail=[], anchors=[], index=[]
  const shade = new T.Color()
  // Each shoot leans as a unit. A flower shares the joint at its base, so
  // its pollen column and lobes keep their shape even on a yielding stem.
  let anchorX=0,anchorZ=0,jointY
  function stalk(point){
    anchorX=point.x
    anchorZ=point.z
  }
  function joint(height){
    jointY=height
  }
  function vertex(p,normal,hex,light,cell=3,u=.5,v=.5,tint=0) {
    positions.push(p.x,p.y,p.z)
    normals.push(normal.x,normal.y,normal.z)
    shade.setHex(hex).multiplyScalar(light)
    colors.push(shade.r,shade.g,shade.b)
    uv.push(((cell%2)+.02+u*.96)*.5,(1-floor(cell/2)+.02+v*.96)*.5)
    detail.push(tintLeaves&&cell===0?1:tint,cell===1?1:0)
    anchors.push(anchorX,jointY??p.y,anchorZ)
    return positions.length/3-1
  }
  function quad(a,b,c,d){
    index.push(a,b,c,a,c,d)
  }
  function finish(){
    const geo=new T.BufferGeometry()
    for(const [name,data,size] of [['position',positions,3],['normal',normals,3],
      ['color',colors,3],['uv',uv,2],['gardenDetail',detail,2],['gardenStalk',anchors,3]]) {
      geo.setAttribute(name,new T.Float32BufferAttribute(data,size))
    }
    geo.setIndex(index)
    geo.computeBoundingSphere()
    return geo
  }
  return { vertex, quad, index, finish, stalk, joint }
}

function shrub(form,simple){
  const random=randomSeed(8123+form*53083)
  const signed=()=>random()*2-1
  const {vertex,quad,index,finish,stalk,joint}=shapes(form===0)
  const broad=form===1, flowering=form!==0
  const palette=[
    [0x325233,0x457e46,0x67944c,0x8bb34d,0xb8d263],
    [0x273f31,0x305735,0x386c36,0x547f37,0x779648],
    [0x375b37,0x507740,0x60813b,0x7a9340,0x94a751]
  ][form]

  function stem(base,tip,r){
    if(simple)return
    joint()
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
    joint()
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
    let prev=b
    for(const t of [.16,.38,.64,.843]){
      const p=offset(base,a,len*t,rise*t+sin(t*PI)*arch)
      const width=w*sin(PI*t)**.71*(1.14-.35*t)
      for(let s=-1;s<=1;s++){
        const q=p.clone().addScaledVector(across,s*width)
        q.y-=abs(s)*width*(.32+.18*cos(a*2.9+t*5))
        const n=normal.clone().addScaledVector(across,s*.48).addScaledVector(up,.38-t*.61).normalize()
        vertex(q,n,tone,light*(s===0?1.07:s===1?.94:.79)*(.62+t*.69),0,.5+.49*s*width/w,t)
      }
      const next=prev===b?b+1:prev+3
      if(prev===b)index.push(b,next,next+1,b,next+1,next+2)
      else{
        quad(prev,next,next+1,prev+1)
        quad(prev+1,next+1,next+2,prev+2)
      }
      prev=next
    }
    const end=vertex(tip,normal,tone,1.29*light,0,.5,1)
    index.push(prev,end,prev+1,prev+1,end,prev+2)
  }

  function flower(base,angle,radius,tilt,brightness){
    joint(base.y)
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
      if(broad){
        // The outer edge of a hibiscus petal curls independently of the
        // funnel near its base. Vary the lobes around the corolla.
        let prev=root
        for(const t of [.34,.73,1.03]){
          const first=prev===root?root+1:prev+7
          for(let k=-3;k<=3;k++){
            const s=k/3,ang=a+w*s*(1.04-.18*t)-.087*t
            const edge=sin(ang*19+phase)*t*t
            const len=t*(1-.213*s*s+.025*edge)
            const curl=.09*s*s*t+.04*edge+.046*s*sin(a)
            const height=h*(.16+t*.9)+curl-.16*sin(t*PI)
            const N=n.clone().addScaledVector(u,s*.12).addScaledVector(v,.26*curl).normalize()
            const next=petal(point(ang,len,height),N,.88+.26*t+.109*edge,.5+s*.48,t*.95,.99-.076*t)
            if(k===-3)continue
            if(prev===root)index.push(root,next-1,next)
            else quad(next-8,next-1,next,next-7)
          }
          prev=first
        }
        continue
      }
      const l=petal(point(a-w,.68,h*.8),n,.84,0,.55)
      const r=petal(point(a+w,.73,h*.62),n,1,.99,.58)
      const m=petal(point(a,.59,h*.3),n,1.14,.5,.5)
      const L=petal(point(a-w*.58,.934,h),normal,1.25,.17,.91,.88)
      const R=petal(point(a+w*.54,.96,h+.05),normal,1.15,.83,.93,.92)
      const tip=petal(point(a-.02,1.066,h+.057),normal,1.36,.5,.99,.86)
      index.push(root,l,m,root,m,r,l,L,m,m,L,R,m,R,r)
      index.push(L,tip,R)
    }
    const center=vertex(point(0,0,broad?.18:.31),normal,broad?0xf94b30:0xffda42,1.4)
    const ring=[]
    for(let j=0;j<7;j++){
      const color=broad?0x962336:j%2?0xffb01e:0xfb7e17
      ring.push(vertex(point(j*tau/7,broad?.2:.27,.072),normal,color,1.1))
    }
    for(let j=0;j<7;j++)index.push(center,ring[j],ring[(j+1)%7])
    if(broad){
      // The projecting column and pollen tips distinguish hibiscus even
      // when one of the broad petals is seen edge-on.
      const tip=vertex(point(phase,.122,.63),normal,0xff8d36,1.32)
      for(let j=0;j<4;j++){
        const a=phase+j*PI/2
        const left=vertex(point(a,.112,.44),normal,0xf77424,1.04)
        const right=vertex(point(a+1.6,.125,.5),normal,0xffe55a,1.5)
        index.push(center,left,right,left,tip,right)
      }
    }
  }

  // The clipped foliage has broader leaves on fewer shoots.
  const stalks=form===0?14:22
  for(let i=0;i<stalks;i++){
    const f=(i+.5)/stalks,a=i*goldenAngle+signed()*.24
    const r=.72*Math.sqrt(f)+.032*signed()
    const h=.88-.39*f+.11*signed()
    const root=radial(a,r*.57,.007)
    const tip=radial(a,r,h)
    stalk(root.clone().lerp(tip,.58))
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
      const width=length*(broad?.353:form===0?.326:.292)
      const arch=.092+.052*random()
      const color=palette[min(4,floor(t*2.2+2.51*random()))]
      const brightness=.63+.37*t+.18*signed()
      const lean=signed()*.64
      if(simple&&j!==1&&j!==4)continue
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
function groundCover(simple=false) {
  const {vertex,quad,index,finish,stalk,joint}=shapes()
  const rand=randomSeed(2581)
  for(let i=0;i<19;i++){
    const a=i*goldenAngle, r=.39+rand()*.62, h=1.08-.74*r+rand()*.19
    const tip=radial(a,r,h),mid=radial(a,r*.49,h*.8+.17)
    const side=radial(a+PI/2,(.038+rand()*.059)*(simple?1.6:1))
    const n=radial(a,.6,.8)
    const tone=[0x3a6438,0x5f8237,0x889f47,0x496d34][i%4]
    if(simple&&i%3===0)continue
    stalk(mid)
    const b=vertex(radial(a,r*.2,.015),n,tone,.43,0,.5,0)
    const l=vertex(mid.clone().sub(side),n,tone,.86,0,0,.5)
    if(simple){
      const t=vertex(tip,n,tone,1.23,0,.5,1)
      const r=vertex(mid.clone().add(side),n,tone,.97,0,1,.5)
      quad(b,l,t,r)
      continue
    }
    const c=vertex(mid.clone().addScaledVector(up,.031),n,tone,1.25,0,.5,.5)
    const f=vertex(mid.clone().add(side),n,tone,1,0,1,.5)
    const end=mid.clone().lerp(tip,.57).addScaledVector(up,.047)
    const L=vertex(end.clone().addScaledVector(side,-.66),n,tone,.98,0,0,.82)
    const R=vertex(end.clone().addScaledVector(side,.66),n,tone,1.06,0,1,.82)
    const t=vertex(tip,n,tone,1.38,0,.5,1)
    index.push(b,l,c,b,c,f,l,L,c,c,R,f,c,L,R,L,t,R)
  }
  for(let j=0;j<5;j++){
    const a=j*goldenAngle,r=.18+.39*rand()
    const top=radial(a,r,.67+rand()*.31)
    stalk(top)
    joint()
    const n=radial(a,.72,.69)
    const x=radial(a+PI/2,1),y=n.clone().cross(x)
    const pt=(ang,r,h)=>top.clone().addScaledVector(x,r*cos(ang))
      .addScaledVector(y,r*sin(ang)).addScaledVector(n,h)
    if(simple){
      const center=vertex(top,n,0xffd991,1.1,1,.5,.61)
      for(let i=0;i<7;i++){
        const p=vertex(pt(i*tau/6,.183,.057),n,0xffffff,1.19,1,.5,.83,1)
        if(i)index.push(center,p-1,p)
      }
      continue
    }
    const base=radial(a,.18,.08)
    const s=vertex(base,n,0x46742f,.7)
    vertex(base.clone().addScaledVector(x,.04),n,0x56893a,.8)
    vertex(top,n,0x67973f,1)
    vertex(top.clone().addScaledVector(x,-.021),n,0x59883e,1)
    quad(s,s+1,s+2,s+3)
    joint(top.y)
    const center=vertex(pt(0,0,.059),n,0xf0c450,1.28,1,.5,.85)
    for(let i=0;i<5;i++){
      const u=i*tau/5+j*.51,lip=.07+.024*sin(3*u)
      const p=vertex(pt(u-PI/5,.042,.012),n,0xffaa27,1.04,1,.4,.37)
      vertex(pt(u-.54,.113,.039),n,0xffffff,.91,1,.02,.51,1)
      vertex(pt(u-.29,.164,lip+.01),n,0xffffff,1.12,1,.24,.93,.93)
      vertex(pt(u+.19,.172,lip),n,0xffffff,1.2,1,.69,.98,.95)
      vertex(pt(u+.51,.123,.048),n,0xffffff,1.09,1,.98,.57,1)
      vertex(pt(u+PI/5,.042,.012),n,0xffcb31,1.1,1,.6,.37)
      const m=vertex(pt(u,.109,.017),n,0xffffff,.87,1,.51,.59,1)
      const tip=vertex(pt(u+.019,.181,lip+.012),n,0xffffff,1.22,1,.53,.94,.93)
      index.push(p,p+1,m,m,p+1,p+2,m,p+2,tip,m,tip,p+3,m,p+3,p+4,m,p+4,p+5,p,m,p+5,p,center,p+5)
    }
  }
  return finish()
}

function blades(level) {
  const {vertex,quad,index,finish}=shapes()
  const random=randomSeed([42879,16163,30427][level])
  const count=[9,21,77][level]
  const fine=level===2,dense=level===1
  const colors=[0x8a9b4f,0x99a64d,0x7d9945,0xadb359,0x7e9c42,0x749143,0xbdb16d]
  for(let i=0;i<count;i++){
    const tall=i<8,angle=i*goldenAngle
    const base=radial(angle,Math.sqrt(random())*(fine?.244:.21),-.003)
    const heading=angle+random()*1.62-.81
    const width=(.0034+random()*.0068)*(fine?.72:dense?.85:1.)
    const across=radial(heading+PI/2,width)
    const h=(.046+.081*random())*(fine?.55:tall?1:.68)
    const length=h*(.23+random()*.73)
    const n=radial(heading,.59,.81)
    const tone=colors[i%colors.length]
    const b=vertex(base.clone().sub(across),n,0x4e6b35,.8,2,0,0,1)
    vertex(base.clone().add(across),n,0x6a8238,.91,2,1,0,1)
    if((dense||fine)&&tall){
      const m=offset(base,heading,length*.26,h*.68)
      vertex(m.clone().addScaledVector(across,.68),n,tone,1.12,2,1,.6,1)
      vertex(m.clone().addScaledVector(across,-.68),n,tone,1.02,2,0,.6,1)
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

function materials(map,time,player,ray,range=0){
  const paint=new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide})
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide})
  function animate(shader){
    shader.uniforms.gardenTime=time
    shader.uniforms.gardenPlayer=player
    shader.uniforms.gardenRay=ray
    shader.uniforms.grassRange={value:range}
    shader.vertexShader=`
      attribute vec2 gardenDetail;
      attribute vec3 gardenStalk;
      uniform float gardenTime, grassRange;
      uniform vec3 gardenPlayer,gardenRay;
      varying float vPetal;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 worldPlant=(instanceMatrix*vec4(position,1.)).xyz;
      vec2 axis=normalize(vec2(instanceMatrix[0].x,instanceMatrix[2].x));
      vec2 toCat=worldPlant.xz-gardenPlayer.xz;
      float wave=sin(gardenTime*1.12+dot(worldPlant.xz,vec2(.25,.14)));
      wave+=.51*sin(gardenTime*2.18+dot(worldPlant.xz,vec2(1.53,-.81)));
      wave+=.28*sin(gardenTime*4.19+dot(worldPlant.xz,vec2(6.42,2.21)));
      float h=max(0.,position.y);
      if(grassRange>0.){
        float d=distance(cameraPosition,worldPlant);
        transformed.y=mix(transformed.y,-.018,smoothstep(grassRange*.68,grassRange,d));
        transformed.xz+=axis*(wave*.169*h);
        float brush=1.-smoothstep(.026,.256,length(toCat)+max(0.,gardenPlayer.y-worldPlant.y));
        transformed.xz+=vec2(dot(vec2(axis.x,-axis.y),toCat),dot(axis.yx,toCat))*brush*h;
        transformed.y*=1.-.50*brush;
      }else{
        transformed.xz+=axis*(wave*.036*h*h);
        if(dot(toCat,toCat)<2.*dot(gardenRay,gardenRay)+8.){
          // A soft passage from Hummer to the lens. Short plants pass
          // underneath as the camera rises. Roots remain in the soil.
          vec2 stem=(instanceMatrix*vec4(gardenStalk,1.)).xz-gardenPlayer.xz;
          float u=clamp(dot(stem,gardenRay.xz)/max(.04,dot(gardenRay.xz,gardenRay.xz)),0.,1.);
          vec2 gap=stem-gardenRay.xz*u;
          float size=instanceMatrix[1].y;
          float lift=gardenPlayer.y+gardenRay.y*u-.38*${CAT_SCALE};
          float press=(1.-smoothstep(.115,${CAT_SCALE}+.54*size,length(gap)))*
            (1.-smoothstep(.43*size,1.21*size,lift));
          vec2 away=gap*inversesqrt(dot(gap,gap)+.064);
          float hinge=mix(h,gardenStalk.y,.62);
          float bend=press*min(.89,hinge*1.12)*smoothstep(.02,.44,hinge);
          transformed.xz+=vec2(dot(vec2(axis.x,-axis.y),away),dot(axis.yx,away))*bend;
          // Compressed leaves settle on the soil rather than sinking through it.
          transformed.y=max(min(h,.024+.062*h),h-press*(.93-.37*dot(away,away))*hinge);
        }
      }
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
  for(const s of Object.values(surfaces))if(s!==surfaces.cricket)rectangle(s.x,s.z,s.w,s.d)
  function distance(m,x,z) {
    const dx=x-m.x,dz=z-m.z
    return max(abs(dx*m.ux+dz*m.uz)-m.rx,abs(dz*m.ux-dx*m.uz)-m.rz)
  }
  function room(x,z,local=masks) {
    const field=surfaces.cricket
    let free=min(limit.east-x,x-limit.west,limit.south-z,z-limit.north,
      hypot(x-centre.x,z-centre.z)-12.81*PLAN,
      hypot(x-field.x,(z-field.z)*field.w/field.d)-field.w*.5-.19)
    for(const m of local){
      free=min(free,distance(m,x,z))
      if(free<=0)break
    }
    return free
  }
  return {room,near:(x,z,r)=>masks.filter(m=>distance(m,x,z)<r)}
}

const blooms=[0xe44c34,0xe27258,0xedb453,0xf5eed9,0xd35a71,0xe29788,0xf6e7c9,0xe59d32]

function planting(beds,room,terrain,ao){
  const plants=[],edges=[],random=randomSeed(7807)
  const tint=new T.Color()
  function plant(x,z,r,form,flower,height=1){
    const size=r*height*(.87+.28*random())
    if(form!==3)ao?.(x,z,r*1.6,r*1.5,.54)
    plants.push({x,z,r,form,flower,matrix:new T.Matrix4().makeRotationY(tau*random())
      .scale(new V(r,size,r)).setPosition(x,0,z)})
  }
  function brick(x,z,a,len,w,h,tone){
    const radius=hypot(len,w)*.5
    if(room(x,z)<radius)return
    const matrix=new T.Matrix4().makeRotationY(-a).scale(new V(len,h,w)).setPosition(x,h*.5,z)
    edges.push({x,z,radius,matrix,tone:tint.setHex(tone).clone()})
  }
  // The taller flowers occupy the inside of each crescent. Smaller,
  // paler blooms trail away from them, leaving stretches of plain grass.
  function drift(x,z,a,count,tone,accent){
    const span=count*.092,width=.19+span*.37,phase=random()*tau
    if(count>=12&&room(x,z)>.78&&terrain.floor(x,z,Infinity,.62)<.08){
      plant(x,z,.48+.13*random(),count%2?1:2,tone)
    }
    for(let i=0;i<count;i++){
      const q=Math.sqrt((i+.35)/count),t=i*goldenAngle+phase+.38*random()
      const u=q*cos(t),v=q*sin(t)+.61*u*u
      const X=x+cos(a)*span*u-sin(a)*width*v,Z=z+sin(a)*span*u+cos(a)*width*v
      const r=(.33+.093*random()-.15*q)*(count<7?.79:1)
      if(room(X,Z)<r+.07||terrain.floor(X,Z,Infinity,r)>.08)continue
      plant(X,Z,r,3,q>.71&&random()<.53?accent:tone)
    }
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
    if(clear<.26||terrain.floor(x,z,Infinity,.1)>.08)continue
    const size=min(r,clear*.87)
    const color=floor(i/4+abs(x)*.12+abs(z)*.19)%blooms.length
    const form=bloom?(color===2||color===3||color>5?2:1):0
    plant(x,z,size,form,form===0?0xdaebd3:blooms[color])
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
      if(bloom&&random()<.1){
        const u=side*(radius+.08)
        drift(x-sin(a)*u,z+cos(a)*u,a,4,blooms[color],blooms[(color+1)%blooms.length])
      }
    }
  }
  // Central Pathway, Mess Lawns, the court trees and the Library benches.
  // Stagger these groups across the walk. Keep the crossing students,
  // bench approaches and the seated pair's patch of lawn in the clear.
  for(const [x,z,a,n,tone,accent] of [
    [-14.6,54.76,.32,16,4,5],[-6.42,52.68,-1,14,2,3],[-14.3,50.15,-.94,14,1,5],
    [-5.43,45.91,-.56,10,0,1],[-14.11,36.8,.23,15,2,6],[-14.03,33.41,1,12,0,1],
    [-5.12,30.16,-.43,11,4,6],[-16.36,23.11,1.63,13,5,6],[-4.59,22.72,-1.26,12,2,3],
    [-15.2,14.52,-.78,13,4,5],[-16.68,69.14,.94,14,2,6],[-.76,69.13,1.29,12,0,5],
    [-18.37,65.23,-.59,17,0,1],[-4.8,-23.28,.21,13,4,5],[-3.12,-26.92,1.21,14,1,6],
    [-.61,-31.65,.8,11,2,3],[7.41,-32.88,1.59,12,5,6],
    [39.5,49.31,.67,15,1,5],[34.97,50.1,1.16,8,2,6],[38.6,6.55,-.68,12,5,6],
    [37.52,-20.35,-.71,13,4,6],[37.57,-51.4,-.75,14,5,6],[36.07,-58.1,.3,11,2,6],
    [40.48,-76.38,1.5,12,4,5],[40.8,-103.35,-.43,13,0,2]
  ])drift(x*PLAN,z*PLAN,a,n,blooms[tone],blooms[accent])

  // Ashoka Farm Fresh tends vegetable plots on the lawns of RH 1–3.
  // Reuse broad green foliage in short, uneven rows over furrows of soil.
  for(const [x,z,count] of [[36.7,42.8,7],[37.5,8.2,6],[35.6,-28,8]]){
    const X=x*PLAN,Z=z*PLAN
    for(let row=-1;row<=1;row++){
      const zz=Z+row*.87,span=count*.84
      brick(X,zz,0,span,.87,.019,0x543725)
      brick(X,zz,0,span-.08,.66,.048,0x805635)
      const color=[0xbdf2ed,0xe1a8b0,0xf6ffbe][row+1]
      for(let i=0;i<count;i++){
        const xx=X+(i-(count-1)/2)*.84
        const r=.31+random()*.11
        plant(xx+random()*.11-.055,zz+random()*.14-.07,r,0,color,.73+row*.2)
        // Loose mulch breaks up the ridges at paw height.
        for(const side of [-1,1]){
          brick(xx+side*.32,zz+random()*.48-.24,tau*random(),.06+.09*random(),.034,.058,
            random()<.75?0x5f3928:0xb58150)
        }
      }
    }
  }
  return {plants,edges}
}

// A regular spatial grid with jittered clumps. Generate each patch once,
// and only when the camera first approaches it. Blade heights fade from
// the tips down before a patch leaves the active set.
function lawn(terrain,mask,low,plants){
  const cache=new Map(), step=4, limit=low?256:512
  const beds=new Map()
  for(const p of plants){
    if(p.form===3)continue
    for(let i=floor((p.x-1)/step);i<=floor((p.x+1)/step);i++){
      for(let j=floor((p.z-1)/step);j<=floor((p.z+1)/step);j++){
        const key=i+256*j
        if(!beds.has(key))beds.set(key,[])
        beds.get(key).push(p)
      }
    }
  }
  function patch(i,j){
    const key=i+256*j
    if(cache.has(key))return cache.get(key)
    const x0=i*step,z0=j*step
    const local=mask.near(x0+step*.5,z0+step*.5,4)
    const adjacent=beds.get(key)
    const rng=randomSeed(2112310+key*19)
    const lists=[[],[],[],[]]
    const cells=low?10:14
    for(let u=0;u<cells;u++)for(let v=0;v<cells;v++){
      const x=x0+(u+rng())*step/cells,z=z0+(v+rng())*step/cells
      const border=mask.room(x,z,local)
      if(border<.072||terrain.floor(x,z,Infinity,.05)>.13)continue
      if(adjacent?.some(p=>(x-p.x)**2+(z-p.z)**2<.78*.78))continue
      const y=terrain.base(x,z)
      const hue=sin(x*.85+cos(z*.41))*.44+cos(1.9*z+.73*x)*.22+rng()*.47
      const r=min(border*2.3,.68+rng()*.56+hue*.18)
      const scale=r*(.78+rng()*.46)
      const a=rng()*tau
      const kind=rng()<.235?0:1
      const red=.86+hue*.23,green=.92+hue*.14,blue=.91-.18*hue
      lists[kind].push(x,y,z,cos(a)*r,sin(a)*r,scale,red,green,blue)
      // A continuous, shorter underlayer fills the gaps between the clumps.
      // It only renders within a few strides of the cat.
      const width=min(border*2.61,low?1.24:1)
      lists[3].push(x,y,z,-sin(a)*width,cos(a)*width,.68+.37*scale,red,green,blue)
      if(rng()<.024&&border>.26&&hue>.31){
        const size=.075+.077*rng()
        lists[2].push(x,y,z,cos(a)*size,sin(a)*size,size,1,.69+.31*rng(),rng()<.5?.23:.8)
      }
    }
    const result=lists.map(data=>new Float32Array(data))
    // Keep a local working set even after walking all the way between gates.
    if(cache.size>=limit)cache.delete(cache.keys().next().value)
    cache.set(key,result)
    return result
  }
  return {patch,step}
}

export function createGarden(scene,beds,terrain,low=false,ao){
  const garden=new T.Group()
  garden.name='Campus gardens'
  scene.add(garden)
  const map=gardenMap(), time={value:0}, player={value:new V()}
  const mask=clearances(), {plants,edges}=planting(beds,mask.room,terrain,ao)
  const grass=lawn(terrain,mask,low,plants)
  const ray={value:new V()},leaves=materials(map,time,player,ray)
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
  const spray=groundCover(),shortSpray=groundCover(true)
  const cover=instances('Flower borders',spray,leaves,plants.length)
  const distantCover=instances('Flower borders · distant',shortSpray,leaves,plants.length)
  const curb=instances('Garden edging',edging(),{paint:new T.MeshLambertMaterial({map,vertexColors:true})},edges.length)
  const radii=low?[15,7.1,8,3.9]:[20,8.6,10,5.4]
  const tufts=[blades(0),blades(1),shortSpray,blades(2)].map((shape,i)=>
    instances(['Meadow','Grass blades','Clover','Fine grass'][i],shape,
      materials(map,time,player,ray,radii[i]),[3800,3200,290,1150][i]))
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
    // Shadow passes use the sun as their camera. Give both materials the
    // player's sightline, including on frames when visibility is cached.
    ray.value.subVectors(eye,player.value)
    camera.getWorldDirection(heading)
    if(eye.distanceToSquared(lastPos)<.016 && heading.dot(lastDir)>.99988 &&
      lastProjection.equals(camera.projectionMatrix))return
    lastPos.copy(eye)
    lastDir.copy(heading)
    lastProjection.copy(camera.projectionMatrix)
    proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    clip.setFromProjectionMatrix(proj)
    const inView=(x,z,r,y=.42)=>{
      sphere.center.set(x,y,z)
      sphere.radius=r
      return clip.intersectsSphere(sphere)
    }
    for(const m of all)m.count=0
    for(const p of plants){
      const d2=(p.x-eye.x)**2+(p.z-eye.z)**2+eye.y**2
      const smallCover=p.form===3
      if(d2>(smallCover?(low?18*18:24*24):92*92))continue
      if(!inView(p.x,p.z,p.r*1.34+.27+Math.sqrt(d2)*.018,p.r*.47))continue
      const close=(smallCover?(low?5.7:8.6):(low?7.1:9.25))+(p.near?1.25:0)
      p.near=d2<close*close
      const m=smallCover?(p.near?cover:distantCover):p.near?large[p.form]:small[p.form]
      m.setMatrixAt(m.count,p.matrix)
      m.setColorAt(m.count++,tint.setHex(p.flower))
    }
    for(const e of edges){
      if((e.x-eye.x)**2+(e.z-eye.z)**2>55*55||!inView(e.x,e.z,max(1.4,e.radius+.3)))continue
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
        for(let k=0;k<tufts.length;k++){
          const mesh=tufts[k],values=data[k],reach=radii[k]+.24
          if(dist>reach+3)continue
          for(let q=0;q<values.length && mesh.count<mesh.instanceMatrix.count;q+=9){
            const x=values[q],y=values[q+1],z=values[q+2]
            if((x-eye.x)**2+(z-eye.z)**2+(y-eye.y)**2>reach*reach)continue
            // Patches straddle the frustum. Leave enough margin for the
            // bending tips and for camera motion between visibility updates.
            if(!inView(x,z,.55+.016*reach,y+.08))continue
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
