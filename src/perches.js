import * as T from 'three'
import {onSite} from './campus-props.js'
import {randomSeed,readingLedge} from './layout.js'
import {mapPoint} from './scale.js'

const {sin,cos,PI,floor,min,max,abs}=Math
const tau=PI*2, V=T.Vector3
const up=new V(0,1,0)
const paint=new T.Color()

// Only the two garden anchors move with the plan. The stone seats are
// 45 cm high. Each open jump spans 90 cm and climbs 1.34 m to the coping.
const sun=mapPoint(-18.70,47.30),tea=mapPoint(-40.90,54.15)
const route=[
  // x, z, outer width, depth, landing height, name
  [sun.x,     sun.z,     1.30,2.70, .75,'Sun Bench'],
  [sun.x,     sun.z+2.65,1.78,2.30,1.55,'Sun Steps'],
  [sun.x,     sun.z+6.62,2.04,2.64,3.79,'Gulmohar Lookout'],
  [sun.x-2.28,sun.z+7.02,2.17,1.82,2.30,'Marigold Ledge'],
  [tea.x,     tea.z,     2.70,1.30, .75,'Tea Bench'],
  [tea.x+4.44,tea.z,     3.18,1.75,2.99,'Dhaba Wall']
]

function stoneMap() {
  if(typeof document==='undefined')return null
  const canvas=document.createElement('canvas')
  const size=512
  canvas.width=canvas.height=size
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const rng=randomSeed(5199)
  // Periodic pigment clouds, fine grit and small inclusions.
  const data=ctx.createImageData(size,size)
  const noise=new Float32Array(size*size)
  for(const k of [4,8,16,32,64,128,256]){
    const field=new Float32Array(k*k)
    for(let i=0;i<field.length;i++)field[i]=rng()-.5
    const amp=19-1.2*Math.log2(k)
    for(let y=0;y<size;y++){
      const yy=y*k/size, j=floor(yy), dy=yy-j
      const b=j*k,t=(j+1)%k*k
      for(let x=0;x<size;x++){
        const xx=x*k/size, l=floor(xx),r=(l+1)%k,dx=xx-l
        const p=field[b+l]*(1-dx)+field[b+r]*dx
        const q=field[t+l]*(1-dx)+field[t+r]*dx
        noise[x+y*size]+=(p*(1-dy)+q*dy)*amp
      }
    }
  }
  for(let n=0;n<noise.length;n++){
    const grain=(rng()-.5)*27+(rng()<.012?-58:0)
    const p=228+grain+noise[n]
    const i=4*n
    data.data[i]=p+8
    data.data[i+1]=p+3
    data.data[i+2]=p
    data.data[i+3]=255
  }
  ctx.putImageData(data,0,0)
  for(let i=0;i<520;i++){
    const x=rng()*size,y=rng()*size
    ctx.fillStyle=i%3?'rgba(103,63,47,.22)':'rgba(255,247,224,.29)'
    ctx.beginPath()
    ctx.ellipse(x,y,.5+rng()*2.2,.4+rng()*1.3,rng()*PI,0,tau)
    ctx.fill()
  }
  // Chalky veins cross the embedded grit and follow shallow chipped edges.
  for(let i=0;i<28;i++){
    let x=38+436*rng(),y=38+436*rng(),a=rng()*tau
    const len=4+floor(rng()*7)
    ctx.beginPath()
    ctx.moveTo(x,y)
    for(let j=0;j<len;j++){
      a+=rng()*1.38-.69
      x+=cos(a)*(1+rng()*8); y+=sin(a)*(1+rng()*8)
      ctx.lineTo(x,y)
    }
    ctx.lineWidth=1.4
    ctx.strokeStyle='rgba(88,46,39,.29)'
    ctx.stroke()
    ctx.save()
    ctx.translate(0,1.3)
    ctx.strokeStyle='rgba(255,248,213,.68)'
    ctx.stroke()
    ctx.restore()
  }
  const tex=new T.CanvasTexture(canvas)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  return tex
}

// The stone and vegetation use separate batches. Flat faces are useful
// on worn stone. Leaves instead share a gently folded surface normal.
function batch(organic=false,site=null) {
  const pos=[],rgb=[],uv=[],idx=[],bend=[]
  const cross=new V(),side=new V()
  function face(tone,points,light=1,motion=0) {
    const root=pos.length/3
    cross.subVectors(points[1],points[0]).cross(side.subVectors(points[2],points[0]))
    const top=abs(cross.y)>max(abs(cross.x),abs(cross.z))
    const across=abs(cross.x)>abs(cross.z)
    paint.setHex(tone)
    for(let i=0;i<points.length;i++){
      const {x,y,z}=points[i]
      if(site){
        const point=onSite(site,x-site.x,z-site.z)
        pos.push(point.x,y,point.z)
      }else pos.push(x,y,z)
      const k=typeof light==='number'?light:light[i]
      rgb.push(paint.r*k,paint.g*k,paint.b*k)
      if(organic)bend.push(typeof motion==='number'?motion:motion[i])
      else uv.push((top||!across?x:z)*.48,(top?z:y)*.48)
      if(i>1)idx.push(root,root+i-1,root+i)
    }
  }
  function finish(scene,name,mat){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    if(organic)geo.setAttribute('bend',new T.Float32BufferAttribute(bend,1))
    else geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    const mesh=new T.Mesh(geo,mat)
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    scene.add(mesh)
    return mesh
  }
  return {face,finish}
}

const blockColors=[0xb65a3d,0xb96946,0xa24e37,0xb05640,0xab5a43,0xc06944,0xba6248,0x9c4a38,0xac5340]
const capColors=[0xe6b98d,0xe2ae82,0xe9b989,0xd9a57b,0xe8bf96]
const seam=0x965742, copper=0xb46437, brass=0xe9a34b

function terrace(batch,plan,index,rng,low) {
  const [x,z,w,d,height]=plan
  const {face}=batch
  const cap=.15, top=height-cap
  const high=height>2.5
  const bed=high?.31:.18
  const pitch=.145
  const levels=Math.max(1,Math.round((top-bed-.094)/pitch))
  const rise=(top-bed-.094)/levels

  // Vertical returns use local coordinates along the wall and normal to it.
  for(let side=0;side<4;side++){
    const nx=[0,1,0,-1][side],nz=[1,0,-1,0][side]
    const length=nx?d:w
    const l=-length/2+.066,r=-l
    const point=(u,y,n=0)=>new V(x+nz*u+nx*(w/2+n),y,z-nx*u+nz*(d/2+n))
    function surface(tone,u1,u2,y1,y2,n1,n2,k=1){
      face(tone,[point(u1,y1,n1),point(u2,y1,n1),point(u2,y2,n2),point(u1,y2,n2)],k)
    }
    surface(seam,l,r,.002,top+.109,-.066,-.066,[.34,.34,.81,.81])
    surface(0x8b3f2f,l-.045,r+.045,.003,bed-.055,-.021,-.021,[.29,.29,.84,.84])
    surface(0xc1633f,l-.045,r+.045,bed-.055,bed,-.021,-.061,[.94,.94,.71,.71])
    surface(0x9f422f,l-.04,r+.04,top-.101,top-.04,-.028,-.028,.48)
    surface(copper,l-.04,r+.04,top-.04,top,-.028,-.007,.63)
    const count=max(2,Math.round((r-l)/.40))
    const span=(r-l)/count
    for(let j=0;j<levels;j++){
      const offset=(j%2)*span*.5
      const y=bed+j*rise
      for(let i=0;i<count+j%2;i++){
        const a=max(l,l+i*span-offset)+.006
        const b=min(r,l+(i+1)*span-offset)-.006
        const tone=blockColors[floor(rng()*blockColors.length)]
        const depth=-.036+rng()*.006
        const shade=(j===levels-1?.73:1)*(.95+rng()*.14)
        const bottom=y+.007,upper=y+rise-.011
        const A=point(a+.005,bottom,depth),B=point(b-.003,bottom+.003,depth)
        const C=point(b,upper,depth),D=point(a,upper-.002,depth)
        face(tone,[A,B,C,D],[shade*.88,shade*.93,shade*1.1,shade])
        if(!low||j===levels-1){
          face(tone,[D,C,point(b,y+rise-.002,-.062),point(a,y+rise-.003,-.062)],1.27*shade)
          face(tone,[point(a,y,-.065),point(b,y,-.065),B,A],.58*shade)
          face(tone,[point(a,y,-.065),A,D,point(a,upper,-.065)],.79*shade)
          face(tone,[B,point(b,y,-.065),point(b,upper,-.065),C],.77*shade)
        }
      }
    }
  }

  // Warm coping stones. Eight-corner outlines keep the worn edge irregular
  // while leaving the centre flat and aligned to the gameplay collider.
  const l=x-w/2,r=x+w/2,f=z+d/2,b=z-d/2
  face(0x73342a,[new V(l,top+.113,f),new V(r,top+.113,f),new V(r,top+.113,b),new V(l,top+.113,b)],.68)
  const across=Math.round(w/.76),along=Math.round(d/.77)
  for(let i=0;i<across;i++)for(let j=0;j<along;j++){
    const x0=l+w*i/across+.005,x1=l+w*(i+1)/across-.005
    const z0=b+d*j/along+.005,z1=b+d*(j+1)/along-.005
    const tone=capColors[floor(rng()*capColors.length)]
    const bite=Array.from({length:4},()=>.018+rng()*.03)
    function rim(y,bevel){
      const u=x0+bevel,v=x1-bevel,a=z0+bevel,c=z1-bevel
      return [
        new V(u+bite[0],y,c),new V(v-bite[1],y,c),new V(v,y,c-bite[1]),new V(v,y,a+bite[2]),
        new V(v-bite[2],y,a),new V(u+bite[3],y,a),new V(u,y,a+bite[3]),new V(u,y,c-bite[0])
      ]
    }
    const upper=rim(height,.017+rng()*.012),edge=rim(height-.031,0),base=rim(top,.003)
    face(tone,upper,[.96,1.07,1.07,1,1,.98,.98,.96])
    for(let k=0;k<8;k++){
      const n=(k+1)%8
      face(tone,[edge[k],edge[n],upper[n],upper[k]],[1,1,1.32,1.32])
      if(!low||k%2||k===0&&j===along-1||k===2&&i===across-1||k===4&&j===0||k===6&&i===0) {
        face(tone,[base[k],base[n],edge[n],edge[k]],[.67,.67,1,.96])
      }
    }
  }

  // Mitred corner bricks join the two walls, without sharp box edges.
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const p=(u,v,h)=>new V(x+sx*(w/2-u),h,z+sz*(d/2-v))
    for(let i=0;i<levels;i++){
      const y=bed+rise*i
      const points=[p(.065,.036,y),p(.036,.065,y),p(.036,.065,y+rise-.002),p(.065,.036,y+rise-.002)]
      face(i%2?0xbe593b:0xd26741,sx*sz>0?points:points.reverse(),.86)
    }
  }
  if(index===2||index===5)medallion(batch,x,z,w,d,height,index===5)
}

function medallion({face},x,z,w,d,h,small) {
  const n=small?0:1,m=1-n
  const y=h*(small?.56:.59), size=small?.69:.91
  function point(t,r,depth){
    const u=cos(t)*r*size
    return new V(x+m*u+n*(w/2+depth),y+sin(t)*r*size,z-n*u+m*(d/2+depth))
  }
  function band(r1,height1,r2,height2,tone){
    for(let k=0;k<48;k++){
      const a=k*tau/48,b=(k+1)*tau/48
      face(tone,[point(a,r2,height2),point(b,r2,height2),point(b,r1,height1),point(a,r1,height1)])
    }
  }
  // A cast sun on an old stone roundel, modelled in relief.
  const ochre=0xdb8852,stone=0xe7a667,seam=0x824129,patina=0x456455
  band(.96,.018,1.04,-.048,seam)
  band(.94,.044,.96,.018,stone)
  band(.84,.044,.94,.044,ochre)
  band(.79,.023,.84,.044,stone)
  band(.035,.026,.79,.023,small?0x87503c:patina)
  band(.23,.061,.29,.027,seam)
  band(.21,.074,.23,.061,brass)
  const petals=small?8:12
  for(let k=0;k<petals;k++){
    const center=k*tau/petals
    const width=tau/petals*.42
    const start=point(center,.25,.049),end=point(center,.74,.047)
    const one=point(center-width,.45,.039),two=point(center+width,.45,.039)
    const mid=point(center,.46,.081)
    face(ochre,[start,one,mid])
    face(stone,[mid,one,end])
    face(0xf5bd71,[end,two,mid])
    face(brass,[mid,two,start])
    face(0xffc77c,[point(center-.017,.845,.047),point(center-.017,.924,.047),point(center+.017,.924,.047),point(center+.017,.845,.047)])
  }
  const boss=point(0,0,.125)
  for(let i=0;i<48;i++){
    face(brass,[point(i*tau/48,.21,.074),point((i+1)*tau/48,.21,.074),boss])
  }
}

// A cast open book on each approach. The tiny tracks climb out of the
// pages, over the coping and onto the stone where Footnote sleeps.
function readingMarks({face},plan){
  const [x,z,w,d,h]=plan
  const gold=0xffc65e,edge=0xba7842,patina=0x276260,paper=0xffdaa1
  for(const [nx,nz] of [[0,1],[1,0],[0,-1],[-1,0]]){
    const length=nx?d:w
    const point=(u,v,n=0)=>new V(x+nz*u+nx*(w/2+n),v,z-nx*u+nz*(d/2+n))
    const rect=(a,b,c,e,n,color)=>face(color,[point(a,b,n),point(c,b,n),point(c,e,n),point(a,e,n)],1.12)
    const trim=length/2-.096
    for(const y of [.224,h-.274]){
      rect(-trim,y,trim,y+.034,-.016,edge)
      rect(-trim,y+.034,trim,y+.047,-.014,paper)
    }
    for(const sign of [-1,1]){
      const base=(u,y)=>point(sign*u,y,.016)
      const quad=(c,pts)=>face(c,sign===1?pts:pts.reverse(),1.12)
      quad(patina,[base(0,.431),base(.62,.548),base(.62,.968),base(0,.844)])
      for(let j=0;j<7;j++){
        const a=j/7,b=(j+1)/7
        const page=(u,v,depth)=>point(sign*(.008+.548*u),.547+.208*u-.122*u*u+v,depth)
        for(const [color,low,top,depth] of [[gold,-.058,.34,.021],[paper,0,.409,.027],
          [edge,.179,.203,.03],[edge,.251,.274,.03]]){
          if(color===edge&&(j===0||j===6))continue
          quad(color,[page(a,low,depth),page(b,low,depth),page(b,top,depth),page(a,top,depth)])
        }
      }
    }
    for(let i=0;i<6;i++){
      const sign=i%2?-1:1
      const offset=sign*(i<3?.122:.087)
      const level=1.181+.321*i,flat=i>=3
      const at=(u,v)=>flat?point(offset+u,h+.009,-.325-(i-3)*.285-v):
        point(offset+u,level+v,.007)
      function oval(cx,cy,a,b){
        const pts=[]
        for(let j=0;j<10;j++){
          const angle=j*tau/10
          pts.push(at(cx+a*cos(angle),cy+b*sin(angle)))
        }
        face(flat?0x9c5430:gold,pts,1.23)
      }
      oval(0,-.027,.076,.058)
      for(const side of [-1,1]){
        oval(.087*side,.031,.023,.036)
        oval(.034*side,.074,.024,.035)
      }
    }
  }
}

function ribbon(batch,points,tone,radius,steps=4) {
  let ring=null
  const normal=new V(0,0,1)
  for(let i=0;i<points.length;i++){
    const direction=points[min(points.length-1,i+1)].clone().sub(points[max(0,i-1)]).normalize()
    if(abs(direction.dot(normal))>.99)normal.set(1,0,0)
    const u=normal.clone().cross(direction).normalize()
    const v=direction.clone().cross(u).normalize()
    normal.copy(v)
    const r=radius*(1-.7*i/(points.length-1))
    const next=[]
    for(let j=0;j<steps;j++){
      const t=j*tau/steps
      next.push(points[i].clone().addScaledVector(u,r*cos(t)).addScaledVector(v,r*sin(t)))
    }
    if(ring){
      for(let j=0;j<steps;j++){
        const k=(j+1)%steps
        batch.face(tone,[ring[j],ring[k],next[k],next[j]])
      }
    }
    ring=next
  }
}

function leaf(batch,start,axis,facing,tone,len,lift,bend) {
  const sideways=new V().crossVectors(axis,facing).normalize()
  const p=(t,q,r)=>start.clone().addScaledVector(axis,len*t)
    .addScaledVector(sideways,len*q).addScaledVector(facing,len*r+lift*t*t)
  const ridge=p(.46,0,.17),tip=p(1,.033,0)
  const l=p(.29,.26,.043),l2=p(.64,.224,.114),r=p(.34,-.23,.088),r2=p(.66,-.18,.071)
  const l0=p(.118,.163,.014),r0=p(.11,-.11,.051)
  batch.face(tone,[start,ridge,l,l0],[.48,1.04,.61,.45],[0,bend*.38,bend*.32,bend*.13])
  batch.face(tone,[ridge,l2,l],[1.04,.84,.61],[bend*.38,bend*.67,bend*.32])
  batch.face(tone,[ridge,tip,l2],[1.04,1.18,.84],[bend*.38,bend,bend*.67])
  batch.face(tone,[start,r0,r,ridge],[.48,.63,.82,1.21],[0,bend*.12,bend*.37,bend*.38])
  batch.face(tone,[ridge,r,r2],[1.21,.82,1.03],[bend*.38,bend*.37,bend*.67])
  batch.face(tone,[ridge,r2,tip],[1.21,1.03,1.35],[bend*.38,bend*.67,bend])
}

function flowers(batch,p,normal,rng,tint) {
  const u=new V().crossVectors(normal,up).normalize()
  const v=new V().crossVectors(u,normal).normalize()
  const shade=tint?0xff7923:0xe53647
  for(let j=0;j<3;j++){
    const a=tau*j/3, size=.052+rng()*.032
    const base=p.clone().addScaledVector(u,cos(a)*.058).addScaledVector(v,sin(a)*.068)
    const center=base.clone().addScaledVector(normal,.026)
    for(let i=0;i<4;i++){
      const angle=a+tau*i/4
      const radial=u.clone().multiplyScalar(cos(angle)).addScaledVector(v,sin(angle))
      const sideways=u.clone().multiplyScalar(-sin(angle)).addScaledVector(v,cos(angle))
      const mid=base.clone().addScaledVector(radial,size*.65).addScaledVector(normal,.049)
      const left=mid.clone().addScaledVector(sideways,size*.49)
      const right=mid.clone().addScaledVector(sideways,-size*.49)
      const end=base.clone().addScaledVector(radial,size).addScaledVector(normal,.031)
      const n=mid.clone().addScaledVector(normal,.012)
      const tone=i===1?(tint?0xffbb2f:0xff5977):shade
      batch.face(tone,[center,left,n],[.57,.95,1.26],[.3,.56,.49])
      batch.face(tone,[center,n,right],[.6,1.19,.83],[.3,.51,.56])
      batch.face(tone,[n,left,end],[1.26,1.1,1.36],[.49,.56,.76])
      batch.face(tone,[n,end,right],[1.18,1.25,.83],[.51,.76,.56])
    }
    const eye=center.clone().addScaledVector(normal,.041)
    const tip=t=>eye.clone().addScaledVector(u,cos(t)*.021).addScaledVector(v,sin(t)*.021)
    batch.face(0xffed85,[tip(0),tip(1.57),tip(3.14),tip(4.71)],1.38,.4)
  }
}

function vines(batch,plan,index,rng,low) {
  const [x,z,w,d,h]=plan
  const high=h>2.5
  const greens=[0x39734c,0x286045,0x77953e,0x4c8a44,0x35794a,0x90b34a]
  const sides=high||index===6?[0,1,2,3]:index===1?[1,3]:[0,1]
  for(const side of sides){
    const nx=[0,1,0,-1][side],nz=[1,0,-1,0][side]
    const catchFace=index===6||index===2&&side===2||index===5&&side===3
    const normal=new V(nx,0,nz), tangent=new V(nz,0,-nx)
    const extent=(nx?d:w)/2
    const anchor=new V(x+nx*(w/2+.016),0,z+nz*(d/2+.016))
    const count=!low&&high&&side!==3?2:1
    for(let i=0;i<count;i++){
      const reach=h*(i===0?.93:.43+rng()*.35)
      const steps=max(4,Math.round(reach/(low?.215:.161)))
      const sign=((index+side+i)%2)?-1:1
      const sway=tau*rng()
      const path=[]
      const fromTop=i!==0||side===0
      const shift=(extent-.22)*sign
      for(let j=0;j<=steps;j++){
        const r=j/steps
        const along=shift+sin(r*5.91+sway)*.18-.13*sign*r
        const pos=anchor.clone().addScaledVector(tangent,along)
        pos.y=fromTop?h+.012-r*reach:-.019+r*reach
        pos.addScaledVector(normal,.036*cos(3.83*r+sway)+.035)
        // Hanging stems root in the coping, with a pair of leaves over
        // the lip. Rising stems start just below the turf.
        if(j===0&&fromTop){
          const root=pos.clone().addScaledVector(normal,-.18).addScaledVector(tangent,-sign*.054)
          root.y=h-.031
          const hook=pos.clone().addScaledVector(normal,-.085).addScaledVector(tangent,-sign*.035)
          hook.y=h+.032
          path.push(root,hook)
          const axis=tangent.clone().multiplyScalar(-sign).addScaledVector(normal,-.31).normalize()
          leaf(batch,hook,axis,up,greens[side],.21,-.012,.4)
          const second=axis.clone().multiplyScalar(-.39).addScaledVector(normal,-.87).normalize()
          leaf(batch,hook,second,up,greens[side+1],.144,-.014,.32)
        }
        path.push(pos)
        if(j===0)continue
        const tilt=(j%2?1:-1)
        const axis=tangent.clone().multiplyScalar(tilt*.7)
          .addScaledVector(up,(rng()-.71)*.97)
          .addScaledVector(normal,.18+rng()*.53).normalize()
        const len=.16+rng()*.095
        const color=greens[floor(rng()*greens.length)]
        leaf(batch,pos,axis,normal,color,len,-.041,.44+rng()*.59)
        if(!low||j%2===1){
          const secondary=axis.clone().multiplyScalar(-.69).addScaledVector(normal,.76)
          secondary.y-=.51
          leaf(batch,pos,secondary.normalize(),normal,greens[(j+3)%greens.length],len*.82,-.03,.84)
        }
        // Keep blooms below the forepaws in the side view of a catch.
        if((j%7===3||steps<7&&j===steps-1)&&(!catchFace||pos.y<h-.72)){
          const tip=pos.clone().addScaledVector(normal,.169)
          ribbon(batch,[pos,tip],0x694531,.014,3)
          flowers(batch,tip,normal,rng,(side+i+index)%2)
        }
      }
      ribbon(batch,path,0x5e5932,.022,3)
    }
  }
}

function scatter(batch,plan,index,rng,low) {
  const [x,z,w,d,h]=plan
  const palette=[0xed5c27,0xf6992f,0xffcb4f,0xeb4924,0xff8060,0xa99645]
  for(let i=0;i<(low?12:27);i++){
    const t=tau*rng()
    const onTop=i%3!==2
    const r=.33+rng()*.13
    const u=onTop?cos(t)*w*r:cos(t)*(w*.5+.44)
    const v=onTop?sin(t)*d*r:sin(t)*(d*.5+.41)
    const y=onTop?h+.009:.03
    const stem=new V(x+u,y,z+v),q=t+4*rng()
    const tip=new V(cos(q),0,sin(q)).normalize()
    leaf(batch,stem,tip,up,palette[floor(rng()*palette.length)],.078+rng()*.088,.015,.17)
  }
  if(index===2&& !low){
    // A short bronze spray droops down over one corner of the top step.
    const start=new V(x-w*.42,h+.034,z+d*.44)
    const normal=new V(-.61,.68,.47).normalize()
    flowers(batch,start,normal,rng,true)
  }
}

function pawprints(batch,plan,index) {
  const [x,z,,,h]=plan
  const dx=index>3?1:0,dz=1-dx
  const tone=0xc37a4a
  const start=new V(x,h+.003,z)
  const n=index===2?1:2
  for(let step=0;step<n;step++) {
    const run=step*.28-.15,across=step?.064:-.053
    const center=start.clone().add(new V(dx*run+dz*across,0,dz*run-dx*across))
    const angle=step?.16:-.11
    const forward=new V(dx*cos(angle)+dz*sin(angle),0,dz*cos(angle)-dx*sin(angle))
    const left=new V(forward.z,0,-forward.x)
    function oval(u,v,w,d){
      const points=[]
      for(let i=0;i<8;i++){
        const t=i*tau/8
        points.push(center.clone().addScaledVector(left,u+w*cos(t)).addScaledVector(forward,v-d*sin(t)))
      }
      batch.face(tone,points,1.19)
    }
    oval(0,0,.032,.024)
    for(const s of [-1,1]){
      oval(s*.036,.027,.010,.014)
      oval(s*.014,.043,.010,.016)
    }
  }
}

function baseShadows(scene,sites) {
  const pos=[],colors=[],index=[]
  for(const [x,z,w,d] of sites){
    const offset=pos.length/3
    for(const [r,alpha] of [[-.15,.54],[.10,.36],[.58,0]]){
      for(const [u,v] of [[-1,1],[1,1],[1,-1],[-1,-1]]){
        pos.push(x+u*(w/2+r),.012,z+v*(d/2+r))
        colors.push(.053,.034,.04,alpha)
      }
    }
    for(let i=0;i<8;i++){
      const l=offset+i,r=offset+(i%4===3?i-3:i+1)
      index.push(l,l+4,r+4,l,r+4,r)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  geo.setIndex(index)
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide})
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geo,mat)
  mesh.name='Garden walls · contact'
  scene.add(mesh)
}

function growingMaterial(){
  const clock={value:0},cat={value:new V(0,-10,0)}
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide})
  function patch(shader) {
    shader.uniforms.time=clock
    shader.uniforms.cat=cat
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',`#include <common>
        attribute float bend;
        uniform float time;
        uniform vec3 cat;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec3 p=position-cat;
        float breeze=sin(time*1.6+position.y*2.36+position.x);
        float twitch=sin(time*2.8+position.z*5.16+position.y);
        float brush=1.-smoothstep(.1,.53,length(p));
        transformed+=bend*(vec3(.021*breeze,.016*twitch,.014*breeze)+.078*brush*p);`)
  }
  mat.onBeforeCompile=depth.onBeforeCompile=patch
  mat.customProgramCacheKey=depth.customProgramCacheKey=()=> 'wall-vines-1'
  return {clock,cat,mat,depth}
}

export function createPerches(scene,terrain,low=false,shelf=readingLedge){
  const stone=new T.MeshLambertMaterial({vertexColors:true,map:stoneMap()})
  const wind=growingMaterial()
  const perches=[]
  const groups=[new T.Group(),new T.Group()]
  groups[0].name='Mess Lawns · sundial garden'
  groups[1].name='Dhaba · tea garden'
  for(let zone=0;zone<groups.length;zone++){
    const group=groups[zone],tiles=batch(),green=batch(true)
    scene.add(group)
    for(let index=0;index<route.length;index++){
      if((index>=4?1:0)!==zone)continue
      const plan=route[index]
      const [x,z,w,d,y,name]=plan
      terrain.solid(x,z,w,d,y)
      perches.push({x,z,y,name})
      terrace(tiles,plan,index,randomSeed(2819+index*3511),low)
      pawprints(tiles,plan,index)
      vines(green,plan,index,randomSeed(6493+index*9133),low)
      scatter(green,plan,index,randomSeed(3019+index*661),low)
    }
    tiles.finish(group,group.name+' · dressed brick',stone)
    const foliage=green.finish(group,group.name+' · climbers',wind.mat)
    foliage.customDepthMaterial=wind.depth
  }
  // The library shelf is part of Footnote's invitation. It never enters
  // the six optional garden discoveries, so their saved indices stay put.
  const {x,z,w,d,h,width,depth}=shelf
  const plan=[x,z,width,depth,h]
  const ledge=terrain.solid(x,z,w,d,h)
  ledge.readingLedge=shelf
  // Rotate both batches into world space before computing normals and
  // culling bounds. The wind shader samples the world-space positions.
  const site=shelf.yaw?shelf:null
  const group=new T.Group(),tiles=batch(false,site),green=batch(true,site)
  group.name='HDFC Library · Footnote’s reading ledge'
  groups.push(group)
  scene.add(group)
  terrace(tiles,plan,6,randomSeed(78219),low)
  readingMarks(tiles,plan)
  vines(green,plan,6,randomSeed(42117),low)
  scatter(green,plan,6,randomSeed(3678),low)
  tiles.finish(group,'Library · red brick and sandstone',stone)
  green.finish(group,'Library · trailing flowers',wind.mat).customDepthMaterial=wind.depth
  baseShadows(scene,[...route,[x,z,w,d]])
  function update(t,camera,player){
    wind.clock.value=t
    if(player)wind.cat.value.copy(player)
    if(!camera?.position)return
    for(const group of groups){
      const sphere=group.children[0].geometry.boundingSphere
      group.children[1].visible=sphere.center.distanceToSquared(camera.position)<(low?1225:3600)
    }
  }
  return {perches,update}
}
