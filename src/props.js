import * as T from 'three'

const { sin, cos, PI, abs, hypot } = Math
const tau = PI * 2
const ivory = 0xffefd0, chalk = 0xfff8df, ink = 0x303748, steel = 0xb9d7cf
const amber = 0xf99b39, rust = 0xaa4632, scarlet = 0xed573f, jade = 0x158e88
const bamboo = 0xce853b, cane = 0xebbd6a, wood = 0x734129
const clay = 0xc26346, sandstone = 0xe4a77c, biscuit = 0xfac896
const round = (x,y,z,r,a) => [x + r*cos(a), y, z + r*sin(a)]

// One static mesh per landmark, plus illuminated bulbs and painted shop signs.
// Coordinates in each mesh are relative to the local field or plaza center.
function painter(parent, name, ox, oz, solid) {
  const group = new T.Group()
  group.position.set(ox, 0, oz)
  group.name = name
  parent.add(group)
  const rgb = new T.Color()
  const layers = [{p:[], c:[], i:[]}, {p:[], c:[], i:[]}]
  const v = new T.Vector3(), n = new T.Vector3(), b = new T.Vector3()

  function patch(color, a, l, r, d = null, lit = false) {
    const {p,c,i} = layers[+lit], start = p.length / 3
    rgb.setHex(color)
    for (const point of d ? [a,l,r,d] : [a,l,r]) {
      p.push(...point)
      c.push(rgb.r, rgb.g, rgb.b)
    }
    i.push(start,start+1,start+2)
    if (d) i.push(start,start+2,start+3)
  }
  function box(color,x,y,z,w,h,d) {
    const x1=x-w/2, x2=x+w/2, z1=z-d/2, z2=z+d/2, t=y+h/2, m=y-h/2
    const a=[x1,t,z1], b=[x1,t,z2], c=[x2,t,z2], e=[x2,t,z1]
    const A=[x1,m,z1], B=[x1,m,z2], C=[x2,m,z2], E=[x2,m,z1]
    patch(color,a,b,c,e)
    if (h===0) return
    patch(color,A,B,b,a)
    patch(color,B,C,c,b)
    patch(color,C,E,e,c)
    patch(color,E,A,a,e)
    if (m>.01) patch(color,E,C,B,A)
  }
  function disk(color,x,y,z,r,height=.0,sides=16,lit=false) {
    const mid = [x,y,z]
    let a = round(x,y,z,r,0)
    for(let k=1;k<=sides;k++) {
      const b = round(x,y,z,r,tau*k/sides)
      patch(color,mid,b,a,null,lit)
      if(height) {
        const A = [a[0],y-height,a[2]], B = [b[0],y-height,b[2]]
        patch(color,a,b,B,A,lit)
        if(y-height>.015) patch(color,[x,y-height,z],A,B,null,lit)
      }
      a=b
    }
  }
  function band(color,x,y,z,r,width,s=0,e=tau,count=48) {
    for(let k=0;k<count;k++) {
      const a=s+(e-s)*k/count, b=s+(e-s)*(k+1)/count
      patch(color,round(x,y,z,r-width/2,a),round(x,y,z,r-width/2,b),
        round(x,y,z,r+width/2,b),round(x,y,z,r+width/2,a))
    }
  }
  function pole(color,start,end,radius=.04,sides=5) {
    v.set(end[0]-start[0],end[1]-start[1],end[2]-start[2]).normalize()
    if (abs(v.y)>.96) n.set(1,0,0)
    else n.set(0,1,0)
    n.cross(v).normalize()
    b.crossVectors(v,n)
    const edge = (p,a) => {
      const u=radius*cos(a), w=radius*sin(a)
      return [p[0]+n.x*u+b.x*w,p[1]+n.y*u+b.y*w,p[2]+n.z*u+b.z*w]
    }
    let A=edge(start,0), B=edge(end,0)
    for(let j=1;j<=sides;j++) {
      const a=tau*j/sides, C=edge(start,a), D=edge(end,a)
      patch(color,A,C,D,B)
      A=C; B=D
    }
  }
  function collision(x,z,w,d,h) { solid(ox+x,oz+z,w,d,h) }
  function finish() {
    for (const [j,{p,c,i}] of layers.entries()) {
      if (!i.length) continue
      const geo = new T.BufferGeometry()
      geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
      geo.setAttribute('color',new T.Float32BufferAttribute(c,3))
      geo.setIndex(i)
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
      const params = {vertexColors:true,side:T.DoubleSide}
      const mesh = new T.Mesh(geo, j ? new T.MeshBasicMaterial(params) : new T.MeshLambertMaterial(params))
      mesh.castShadow=mesh.receiveShadow=!j
      mesh.name = name + (j ? ' • lights' : '')
      group.add(mesh)
    }
  }
  return {box,patch,disk,pole,band,collision,group,finish}
}

function basketball(p) {
  const {box,band,pole,disk,collision} = p
  const y=.063
  box(0xd58456,0,.019,0,15,.05,27)
  box(0x298084,0,.049,0,13.8,0,25.6)
  collision(0,0,15,27,.05)
  for (const s of [-1,1]) {
    box(chalk,s*6.91,y,0,.095,0,25.67)
    box(chalk,0,y,s*12.8,13.91,0,.095)
    const key=s*7.4, basket=s*11.43
    box(0xdf764a,0,.054,s*10.1,4.65,0,5.4)
    for (const k of [-1,1]) {
      box(chalk,2.32*k,y,s*10.1,.085,0,5.4)
      box(chalk,6.12*k,y,s*12.13,.09,0,1.36)
    }
    box(chalk,0,y,key,4.72,0,.09)
    band(chalk,0,y,key,1.57,.085)
    band(chalk,0,y,basket,6.12,.09,0,-s*PI)
    band(chalk,0,y,basket,1.1,.075,0,-s*PI,20)

    const z=s*13.12
    box(ink,0,.13,z,1.15,.25,.75)
    box(ink,0,1.64,z,.18,3.25,.18)
    box(0x237a8a,0,.82,z,.38,1.4,.36)
    pole(ink,[0,2.42,z],[0,3.32,s*11.87],.086)
    box(ink,0,3.35,s*12.52,.13,.14,1.42)
    box(chalk,0,3.39,s*11.87,1.93,1.12,.095)
    box(0x336379,0,3.4,s*11.815,1.81,1.0,.034)
    box(0xb5e1d9,0,3.4,s*11.79,1.73,.91,.018)
    box(chalk,0,3.29,s*11.767,.7,.51,.04)
    box(0x478697,0,3.29,s*11.73,.59,.39,.04)
    box(scarlet,0,3.03,s*11.74,.22,.11,.19)
    band(scarlet,0,3.07,basket,.288,.064,0,tau,20)
    band(scarlet,0,3.042,basket,.288,.064,0,tau,20)
    for(let k=0;k<10;k++) {
      const angle=k*tau/10
      for (const dir of [-1,1]) pole(chalk,round(0,3.07,basket,.275,angle),
        round(0,2.68,basket,.17,angle+.36*dir),.008,3)
    }
    collision(0,z,.48,.46,3.3)
  }
  box(chalk,0,y,0,13.8,0,.085)
  disk(0xdf764a,0,.055,0,1.65,0,48)
  band(chalk,0,y,0,1.65,.098)
}

function football(p) {
  const {box,band,pole,disk,collision} = p
  const y=.055
  collision(0,0,38,52,.032)
  for(let i=0;i<12;i++) box(i%2?0x719e42:0x80ac4b,0,.032,(i-5.5)*52/12,38,0,52/12)
  box(chalk,0,y,0,36.1,0,.135)
  band(chalk,0,y,0,5.5,.14)
  disk(chalk,0,y,0,.19)
  for(const s of [-1,1]) {
    box(chalk,18*s,y,0,.135,0,48.1)
    box(chalk,0,y,s*24,36,0,.135)
    box(chalk,0,y,s*15.5,18,0,.135)
    box(chalk,0,y,s*20.4,9.2,0,.135)
    disk(chalk,0,y,s*18.7,.17)
    const spread = Math.acos(3.2/4.75)
    band(chalk,0,y,s*18.7,4.75,.135,-s*PI/2-spread,-s*PI/2+spread,20)
    for(const k of [-1,1]) {
      box(chalk,k*9,y,s*19.75,.135,0,8.55)
      box(chalk,k*4.6,y,s*22.2,.135,0,3.65)
      box(chalk,k*3,1.15,s*24,.155,2.3,.155)
      pole(steel,[k*3,0,s*25.7],[k*3,2.3,s*24],.059)
      for(let i=1;i<6;i++) pole(ivory,[k*3,.06,s*(24+i*.28)],[k*3,2.3-.375*i,s*(24+i*.28)],.014,3)
      collision(k*3,s*24,.19,.19,2.33)
      pole(chalk,[k*18,.03,s*24],[k*18,1.63,s*24],.038)
      p.patch(scarlet,[k*18,1.64,s*24],[k*18,1.16,s*24],[k*18-.65,1.49,s*24.2])
    }
    box(chalk,0,2.28,s*24,6.17,.155,.155)
    for(let i=-9;i<=9;i++) pole(ivory,[i/3,.02,s*25.7],[i/3,2.28,s*24],.012,3)
    for(let i=0;i<9;i++) {
      const z=s*(25.7-1.7*i/9), h=.03+2.25*i/9
      pole(ivory,[-3,h,z],[3,h,z],.012,3)
    }
  }
}

function pool(p) {
  const {box,patch,pole,collision}=p
  box(0xe2a468,0,.024,0,13,.048,29)
  box(0x25728c,0,.058,0,11.6,0,26.7)
  collision(0,0,13,29,.048)
  collision(0,0,11,26,.08)
  const hues=[0x22c3d1,0x47d1d5,0x22bdc7,0x38c9cd,0x32d1db,0x37bfce]
  // A slightly ridged, faceted surface with highlights across wave crests.
  const surface=(x,z)=>[x,.078+.007*sin(2*x+1.3*z),z]
  for(let i=0;i<11;i++) for(let j=0;j<26;j++) {
    const x=i-5.5, z=j-13, k=i*17+j*29+j*i
    patch(hues[k%6],surface(x,z),surface(x,z+1),surface(x+1,z+1))
    patch(hues[(k+1)%6],surface(x,z),surface(x+1,z+1),surface(x+1,z))
    if(k%3===0) patch(0xacffec,[x,.096,z+.35],[x+.72,.096,z+.3],[x+.5,.096,z+.42])
  }
  for(const s of [-1,1]) {
    box(ivory,s*5.83,.09,0,.64,.18,27)
    box(ivory,0,.09,s*13.45,11.1,.18,.90)
    collision(s*5.83,0,.64,27,.18)
    collision(0,s*13.45,11.1,.9,.18)
    for (const x of [-5.94,-5.37]) {
      const path=[[x,.15,s*9.45],[x,.82,s*9.45],[x,1,s*9.23],[x,1,s*8.63],[x,.86,s*8.45],[x,.08,s*8.45]]
      path.slice(1).forEach((v,i)=>pole(steel,path[i],v,.048))
    }
  }
  for(let i=-2;i<=2;i++) {
    const x=2.2*i
    box(0x20869d,x,.09,0,.12,0,23.2)
    for(const s of [-1,1]) box(0x20869d,x,.09,s*11.6,.72,0,.13)
    box(steel,x,.42,13.38,.4,.49,.54)
    box(ivory,x,.674,13.38,.78,.12,.8)
    box(0x306595,x,.75,13.38,.72,.04,.74)
    collision(x,13.38,.78,.8,.77)
    if (i===2) continue
    for(let j=0;j<52;j++) {
      const c=j%2 ? ivory : (j<7||j>44 ? scarlet : 0x205998)
      box(c,x+1.1,.125,j*.5-12.75,.117,.11,.5)
    }
  }
}

const stageX = -10, stageRadius = 5.85, stageHeight = .08
const tierDepth = 1.7, rise = .35, tiers = 4
const outerRadius = stageRadius + tiers * tierDepth
const stepAngle = tau / 64, halfSpan = 12 * stepAngle
const tolerance = 1e-7

// Project the point onto the normal of its nearest chord. The steps and
// stage use the same 64-sided polygon, including at the four aisle corners.
export function amphitheatreHeight(x,z) {
  const dx = abs(x-stageX), dz = abs(z)
  if (dx>outerRadius+tolerance || dz>outerRadius+tolerance) return 0
  const angle = Math.atan2(dz,dx)
  const offset = angle % stepAngle - stepAngle/2
  const r = hypot(dx,dz) * cos(offset) / cos(stepAngle/2) - tolerance
  if (r<=stageRadius) return stageHeight
  if (angle>halfSpan+tolerance || r>outerRadius) return 0
  return rise * Math.ceil((r-stageRadius)/tierDepth)
}

function amphitheatre({patch}) {
  const point = (i,r,h=stageHeight) => round(0,h,0,r,i*stepAngle)
  const ring = (i,r1,r2,color,h=stageHeight) =>
    patch(color,point(i,r1,h),point(i+1,r1,h),point(i+1,r2,h),point(i,r2,h))
  const face = (i,r,lo,hi,color) =>
    patch(color,point(i,r,hi),point(i+1,r,hi),point(i+1,r,lo),point(i,r,lo))

  // The inlaid border is flush with the playing surface. Sixteen sandstone
  // petals echo the perforated screens on the academic buildings.
  for (let i=0;i<64;i++) {
    const inner = i%4===0 ? 3.88 : 4.46
    const next = (i+1)%4===0 ? 3.88 : 4.46
    const a = point(i,inner), b = point(i+1,next)
    patch(0xf2bb83,[0,stageHeight,0],b,a)
    patch(i%4<2 ? 0xdf8550 : 0xcf6744,a,b,point(i+1,4.55),point(i,4.55))
    ring(i,4.55,4.63,ivory)
    ring(i,4.63,4.82,rust)
    ring(i,4.82,5.68,i%2 ? sandstone : 0xebb385)
    ring(i,5.68,stageRadius,biscuit)
    face(i,stageRadius,0,stageHeight,clay)
  }

  for (const center of [0,32]) {
    for (let row=0;row<tiers;row++) {
      const r = stageRadius + row*tierDepth, end = r+tierDepth
      const h = (row+1)*rise, base = row ? row*rise : stageHeight
      for (let i=center-12;i<center+12;i++) {
        face(i,r,h-.1,base,clay)
        face(i,r,h-.065,h-.1,rust)
        face(i,r,h,h-.065,biscuit)
        ring(i,r,r+.22,0xffdaaa,h)
        ring(i,r+.22,end-.1,(i+row)%2 ? 0xe19b72 : 0xe9a97a,h)
        ring(i,end-.1,end,0xb45a3b,h)
        if (row===tiers-1) face(i,end,0,h,clay)
      }
      for (const edge of [center-12,center+12]) {
        const [a,b] = edge<center ? [end,r] : [r,end]
        patch(clay,point(edge,a,0),point(edge,b,0),point(edge,b,h-.065),point(edge,a,h-.065))
        patch(biscuit,point(edge,a,h-.065),point(edge,b,h-.065),point(edge,b,h),point(edge,a,h))
      }
    }
  }
}

const eaves = 5.4

function canopy({patch,pole,disk,collision}) {
  // Each pleat reverses slope at the ridge. The fan of narrow strips gives
  // the underside of the roof a woven texture even from the cat's viewpoint.
  const straw = [0xedb359,0xf5c56f,0xe2a14d,0xf6ca7b,0xedaf57,0xf4bb65]
  function fan(a,b,tip) {
    let start = a
    straw.forEach((color,j)=>{
      const end = a.map((v,k)=>v+(b[k]-v)*(j+1)/straw.length)
      patch(color,start,end,tip)
      start=end
    })
  }
  const seam = i => {
    const z = (i-4)*3.45, peak = i%2
    return [[-7.8,4.85-.98*peak,z],[-3.85,5.55+.82*peak,z],[1.4+.64*peak,eaves+2.02*peak,z]]
  }
  for (let i=0;i<=8;i++) {
    const a = seam(i), b = seam(i+1)
    for (let k=0;k<2;k++) {
      pole(cane,a[k],a[k+1],.096,7)
      if (i===8) continue
      fan(a[k],b[k],a[k+1])
      fan(b[k+1],a[k+1],b[k])
      pole(bamboo,a[k+1],b[k],.06)
      pole(k===0 ? wood : bamboo,a[k],b[k],.092)
    }
    if (i!==8) {
      pole(wood,a[2],b[2],.117,7)
      pole(cane,[a[2][0]+.1,a[2][1],a[2][2]],[b[2][0]+.1,b[2][1],b[2][2]],.055)
    }
  }
  for (const i of [0,4,8]) {
    const z = seam(i)[0][2]
    for (const x of [-7.35,.45]) {
      const socket = [x,1.16,z]
      disk(rust,x,.31,z,.29,.31,8)
      disk(sandstone,x,.38,z,.325,.09,8)
      pole(bamboo,[x,.32,z],socket,.16,8)
      const side = x<0 ? 0 : 2
      pole(cane,socket,seam(i)[side],.129,7)
      pole(bamboo,socket,seam(i)[1],.102,7)
      for (const k of [-1,1]) {
        if (i+k<0 || i+k>8) continue
        pole(cane,socket,seam(i+k)[side],.11,7)
        pole(bamboo,socket,seam(i+k)[1],.071)
        pole(wood,seam(i)[side],seam(i+k*2)[side],.087,6)
      }
      for (const y of [.98,1.12,1.26]) disk(wood,x,y,z,.2,.055,8)
      collision(x,z,.4,.4,eaves)
    }
  }
}

function festoon({pole,disk,collision}) {
  const bulbs = [0xfff1ad,0xffab49,0xfff8d2,0xff7752]
  function strand(x,z,X,Z,count) {
    function cord(t) {
      return [x+(X-x)*t,eaves-2.15*t*(1-t),z+(Z-z)*t]
    }
    let last=cord(0)
    for(let i=1;i<=count;i++) {
      const next = cord(i/count)
      pole(ink,last,next,.02,4)
      last=next
      if(i===count) continue
      const [u,h,v]=next
      disk(ink,u,h,v,.046,.103,5)
      disk(bulbs[i%4],u,h-.092,v,.095,.156,6,true)
    }
  }
  for(const z of [-13.8,0,13.8]) {
    disk(wood,7.37,eaves+.21,z,.095,eaves+.18,7)
    disk(amber,7.37,eaves+.26,z,.131,.105,7)
    disk(bamboo,7.37,.32,z,.185,.32,7)
    collision(7.37,z,.23,.23,eaves+.26)
    strand(1.4,z,7.37,z,7)
    if (z===13.8) continue
    strand(7.37,z,7.37,z+13.8,15)
    strand(1.4,z,1.4,z+13.8,15)
  }
}

function sign(group,title,z,paint) {
  if (typeof document==='undefined') return
  const canvas=document.createElement('canvas')
  canvas.width=1024
  canvas.height=224
  const c=canvas.getContext('2d')
  c.fillStyle='#'+paint.toString(16).padStart(6,'0')
  c.fillRect(0,0,1024,224)
  c.strokeStyle='#ffcf75'
  c.lineWidth=6
  c.strokeRect(10,10,1004,204)
  for(const x of [142,882]) {
    c.save()
    c.translate(x,112)
    for (let i=0;i<8;i++) {
      c.fillStyle=i%2?'#ffb945':'#fff1c6'
      c.beginPath()
      c.moveTo(0,-15)
      c.lineTo(12,-37)
      c.lineTo(0,-67)
      c.lineTo(-12,-37)
      c.fill()
      c.rotate(PI/4)
    }
    c.restore()
  }
  c.font='italic bold 186px Georgia, serif'
  c.textAlign='center'
  c.fillStyle='#642e23'
  c.fillText(title,515,177,584)
  c.fillStyle='#fff3c4'
  c.fillText(title,511,169,584)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const mesh=new T.Mesh(new T.PlaneGeometry(5.5,1.2),new T.MeshBasicMaterial({map}))
  mesh.rotation.y=PI/2
  mesh.position.set(-3.08,3.17,z)
  mesh.name=title
  group.add(mesh)
}

function stall(p,z,title,paint,trim) {
  const {box,patch,pole,disk,collision,group}=p
  const shadow=0x482934
  box(paint,-5.6,1.8,z,3.16,3.58,9.3)
  box(wood,-5.55,3.66,z,3.55,.21,9.48)
  box(shadow,-3.96,1.76,z,.17,1.94,8.48)
  box(wood,-3.7,.52,z,.69,.92,8.5)
  box(trim,-3.32,.55,z,.09,.73,8.5)
  for(let i=-15;i<=15;i++) box(paint,-3.26,.55,z+i*.27,.06,.69,.22)
  box(wood,-3.47,1,z,1.03,.14,8.84)
  box(biscuit,-3.47,1.097,z,1.08,.067,8.88)
  collision(-5.52,z,3.32,9.3,3.76)
  collision(-3.41,z,.96,8.84,1.13)
  for(const s of [-1,1]) {
    box(wood,-3.73,1.81,z+s*4.39,.66,3.52,.36)
    box(amber,-3.378,1.82,z+s*4.39,.08,3.46,.19)
    collision(-3.66,z+s*4.39,.5,.36,3.57)
    // Hanging enamel pendant lamps.
    const v=z+s*2.28
    pole(ink,[-3.47,2.64,v],[-3.47,2.27,v],.021)
    disk(0xffdb74,-3.47,2.24,v,.123,.19,7,true)
    disk(trim,-3.47,2.3,v,.25,.098,8)
  }
  // A narrow, striped canvas awning with a scalloped valance.
  for(let j=0;j<21;j++) {
    const a=z+(j-10.5)*.444, b=a+.444, tone=j%2?ivory:trim
    patch(tone,[-4,2.8,a],[-4,2.8,b],[-2.64,2.52,b],[-2.64,2.52,a])
    patch(tone,[-2.64,2.52,a],[-2.64,2.52,b],[-2.64,2.38,b],[-2.64,2.38,a])
    patch(tone,[-2.64,2.38,a],[-2.64,2.38,b],[-2.64,2.28,a+.222])
  }
  box(wood,-3.24,3.17,z,.28,1.36,5.68)
  for(const s of [-1,1]) pole(bamboo,[-3.3,3.1,z+2.5*s],[-4,3.65,z+2.5*s],.055)
  sign(group,title,z,paint)

  // Drinks on a shelf, a painted menu, dishes of chutney and a stack of
  // steel plates. Leave most of the serving ledge clear for a jumping cat.
  box(bamboo,-3.69,1.52,z+2.27,.46,.08,2.4)
  for(let i=0;i<8;i++) {
    const v=z+1.32+i*.27, color=[0xd4512b,0x91b953,amber,jade][i%4]
    disk(color,-3.64,1.86,v,.089,.3,6)
    disk(color,-3.64,1.98,v,.052,.12,6)
    disk(ivory,-3.64,2,v,.056,.044,6)
  }
  box(cane,-3.83,1.81,z-1.02,.11,1.18,1.66)
  box(0x174444,-3.75,1.81,z-1.02,.07,1.05,1.54)
  for(let j=0;j<5;j++) {
    box(j===0?amber:ivory,-3.702,2.15-.175*j,z-.77,.033,.052,.84-.08*(j%3))
    box(ivory,-3.702,2.15-.175*j,z-1.55,.033,.052,.21)
  }
  for(let i=0;i<3;i++) {
    const v=z-3.56+i*.45
    disk(steel,-3.29,1.29,v,.19,.16,8)
    disk([amber,0xa2c344,scarlet][i],-3.29,1.298,v,.15,0,8)
    disk(i%2?steel:ivory,-3.35,1.2+i*.07,z+3.66,.23,.068,9)
  }
}

function cafeTable(p,x,z,color,umbrella,angle) {
  const {disk,pole,patch,collision}=p
  disk(ink,x,.1,z,.386,.07,8)
  disk(wood,x,.77,z,.112,.68,6)
  disk(wood,x,.79,z,.743,.085,12)
  disk(biscuit,x,.85,z,.786,.066,12)
  collision(x,z,1.39,1.39,.85)
  for (let i=0;i<4;i++) {
    const [u,,v]=round(x,0,z,1.237,angle+i*PI/2)
    disk(ink,u,.11,v,.208,.079,6)
    disk(wood,u,.452,v,.087,.35,6)
    disk(color,u,.52,v,.292,.106,8)
    collision(u,v,.5,.5,.52)
  }
  if (!umbrella) {
    disk(ivory,x+.32,.88,z+.28,.2,.036,9)
    disk(clay,x+.32,1.055,z+.28,.091,.18,7)
    disk(wood,x+.32,1.062,z+.28,.074,0,7)
    return
  }
  disk(wood,x,3.09,z,.055,2.25,7)
  disk(cane,x,3.15,z,.131,.13,8)
  collision(x,z,.11,.11,3.15)
  for (let i=0;i<12;i++) {
    const a = (i+.5)*tau/12, b=a+tau/12
    const u=round(x,2.48,z,1.82,a), v=round(x,2.48,z,1.82,b)
    const A=round(x,2.36,z,1.82,a), B=round(x,2.36,z,1.82,b)
    const shade = i%2 ? ivory : color
    patch(shade,[x,3.04,z],v,u)
    patch(shade,u,v,B,A)
    patch(shade,A,B,round(x,2.25,z,1.76,(a+b)/2))
    if (i%2===0) pole(cane,[x,2.44,z],u,.022,4)
  }
}

function foodCourt(p) {
  const {box,collision}=p
  box(clay,0,.012,0,16,.024,31)
  collision(0,0,16,31,.032)
  for (let i=0;i<10;i++) for (let j=0;j<20;j++) {
    const color = [0xf1af7b,0xe9a673,0xe7a06e,0xf0ad78][(i*7+j*13+i*j)%4]
    box(color,(i-4.5)*1.56,.032,(j-9.5)*1.528,1.54,0,1.51)
  }
  canopy(p)
  festoon(p)
  stall(p,-6.9,'Dhaba',0xb13023,scarlet)
  stall(p, 6.9,'Dosai',0x126464,jade)
  for (const z of [-10.8,-4.1,4.1,10.8]) {
    cafeTable(p,.22,z,z<0?scarlet:jade,false,PI/4)
  }
  cafeTable(p,4.7,-10.2,jade,true,0)
  cafeTable(p,4.3,-2.6,amber,false,.4)
  cafeTable(p,4.86,3.7,scarlet,true,PI/4)
  cafeTable(p,4.68,10.66,amber,true,.2)
}

export function placeProps(scene,solid) {
  const landmarks = [
    ['Food court',-58,38.5,foodCourt],
    ['Basketball court',-34,37,basketball],
    ['Football pitch',-47,-87,football],
    ['Swimming pool',29,-92,pool],
    ['Amphitheatre',stageX,0,amphitheatre]
  ]
  for (const [name,x,z,draw] of landmarks) {
    const p=painter(scene,name,x,z,solid)
    draw(p)
    p.finish()
  }
}
