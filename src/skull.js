import {Vector3,Color} from 'three'

// Hummer. Head space, +Z toward the nose, Y up. The distance between
// eye centres is the common unit across the drawing and the photographs.
// The outer contours of the pinnae / ruff are separate from this skull.
const {abs,max,min,sin,cos,sqrt,exp,hypot}=Math
const clamp=t=>Math.min(1,Math.max(0,t))
const ease=t=>(t=clamp(t),t*t*(3-2*t))
const sq=t=>t*t
const soft=(a,b,t)=>a+(b-a)*clamp(t)
const softMax=(a,b,r)=>{
  const f=clamp(.5+.5*(b-a)/r)
  return soft(a,b,f)+r*f*(1-f)
}
export const landmarks={
  leftEye:[.113,.021,.222],rightEye:[-.113,.021,.222],
  eyeRadius:.077,eyeHalfWidth:.048,
  nose:[0,-.121,.366],septum:[0,-.15,.357],
  lip:[0,-.176,.321],chin:[0,-.228,.272],
  pads:[.061,-.136,.276],zygoma:[.226,-.046,.059],
  crown:[0,.271,-.019],earRoot:[.165,.134,.026]
}

// Each row describes the frontal contour and the lateral cranium, without
// the projected bridge, orbits, cheeks, whisker pads, or lower jaw.
// y, half breadth, front, sagittal plane of maximum width, back.
const cranium=[
  [-.253,.001,.227,.225,.223],
  [-.248,.040,.256,.207,.164],
  [-.235,.074,.273,.19,.099],
  [-.217,.106,.284,.163,.023],
  [-.188,.148,.282,.094,-.078],
  [-.158,.183,.272,.056,-.145],
  [-.129,.222,.266,.023,-.196],
  [-.084,.256,.232,.001,-.230],
  [-.045,.269,.214,-.009,-.255],
  [.001,.271,.210,-.022,-.274],
  [.024,.268,.211,-.027,-.28],
  [.063,.261,.216,-.034,-.284],
  [.105,.252,.218,-.036,-.28],
  [.147,.237,.195,-.037,-.267],
  [.183,.214,.158,-.038,-.244],
  [.215,.181,.118,-.042,-.208],
  [.245,.138,.082,-.041,-.165],
  [.263,.079,.034,-.036,-.111],
  [.271,.002,-.016,-.019,-.023]
]
function plane(y){
  let i=0
  while(i<cranium.length-2&&cranium[i+1][0]<y)i++
  const a=cranium[max(0,i-1)],b=cranium[i],c=cranium[i+1],d=cranium[min(cranium.length-1,i+2)]
  const h=c[0]-b[0],t=clamp((y-b[0])/h)
  // Chordal Hermite interpolation prevents a ridge at irregularly spaced cuts.
  return b.map((v,k)=>{
    const p=h*(c[k]-a[k])/(c[0]-a[0]),q=h*(d[k]-v)/(d[0]-b[0])
    return v+t*(p+t*(3*(c[k]-v)-2*p-q+t*(2*(v-c[k])+p+q)))
  })
}
function prominence(x,y,z,c){
  const u=abs(x)
  // The upper frame of each socket is recessed at its inner corner.
  // A forward-tilted globe determines the height of both eyelid rims.
  const orbitalX=u-.113,orbitalY=y-.021
  const orbit=hypot(orbitalX/.078,(orbitalY-.185*orbitalX)/.071)
  const cheek=exp(-sq((u-.179)/.084)-sq((y+.051)/.062))
  const malar=exp(-sq((u-.156)/.087)-sq((y+.025-.17*orbitalX)/.028))
  const brow=exp(-sq((u-.121)/.094)-sq((y-.084-.18*orbitalX)/.045))
  const angle=.017*exp(-sq((y+.135)/.067))
  // Zygomatic shelf above the masseter and a smaller planar brow.
  let front=z+.041*cheek+.008*malar+.022*brow
  const socket=.214-.345*orbitalX-.166*orbitalY
     -.008*exp(-sq(orbit/.51))+.0065*exp(-sq((orbit-.78)/.263))
  front=soft(front,socket,1-ease((orbit-.56)/.61))
  // Shallow break between brow and nasal bones. The transverse section
  // narrows below the tear ducts, then opens across the maxilla.
  const planeHeight=clamp((.034-y)/.151)
  const length=.217+.128*planeHeight*(.72+.28*planeHeight)
  const nasal=length-.045*sq(u/(.059+angle))
  const upper=ease((.106-y)/.094)*ease((y+.187)/.057)
  front=softMax(front,soft(front-.061,nasal,upper),.025)
  // Feline pads form a pair of independent convex lobes either side
  // of the philtrum. The mandible ends behind the upper lip.
  const lobe=sq((u-.048)/.118)+sq((y+.135)/.096)
  const maxilla=.341-.071*lobe-.029*lobe*lobe
  const pad=.348-.057*sq(u/.112)-.060*sq((y+.125)/.079)
  front=softMax(front,softMax(maxilla,pad,.015),.038)
  const ph=.008*exp(-sq(u/.011)-sq((y+.159)/.023))
  const crease=.010*exp(-sq((y+.174+.008*sin(min(1,u/.077)*2.79)+.003*u/.077)/.009)-sq(u/.077))
  // The cartilage lies against the dorsal bridge. Behind the wings is
  // space for the open nostril and its inner wall on either side.
  const airway=.024*exp(-sq((u-.026)/.015)-sq((y+.119)/.0105))
  const groove=.004*exp(-sq((u-.043)/.009)-sq((y+.111)/.012))
  front-=ph+crease+airway+groove
  // A low chin rolls into a narrowing ramus. No prominence can continue
  // across the side plane, even on a profile shot with a long lens.
  const jaw=sq(u/.107)+sq((y+.208)/.047)
  const chin=.305-.043*jaw-.013*jaw*jaw
  front=softMax(front,chin,.014)
  const m=ease(c/.48)*ease((y+.246)/.033)*ease((.208-y)/.074)
  return soft(z,front,m)
}
export function socketDepth(x,y){
  const [,w,front,mid]=plane(y)
  const c=sqrt(max(0,1-sq(x/w)))
  return prominence(x,y,soft(mid,front,c),c)
}
export function facePoint(a,t){
  const y=-.253+.524*ease(t)
  const [,w,front,mid,rear]=plane(y),c=cos(a)
  const x=w*sin(a)
  let z=mid+(c<0?mid-rear:front-mid)*c
  if(c>0)z=prominence(x,y,z,c)
  return new Vector3(x,y,z)
}
// Campus cats use this aperture. The fitted player uses sculptEye below.
// Local coordinates of the aperture. Radius is evaluated on the outside
// of the cornea, with a slight lateral angle at the outer canthus.
export function opening(u,v){
  const f=max(0,1-u*u)
  // A tear duct drops toward the bridge. The higher outside corner
  // and a flatter upper lid remain distinct as the eyelids narrow.
  const centre=.0133*u-.0012-.008*sq(min(0,u))+.0022*u**5
  const upper=(.026-.009*u)*f**.67
  const lower=(.031+.008*u)*f**.609
  return centre+v*(v>0?upper:lower)
}
export function cornea(u,v){
  const x=u*landmarks.eyeHalfWidth,y=opening(u,v),r=landmarks.eyeRadius
  const sphere=sqrt(max(.0001,r*r-x*x-y*y))
  const z=.151+sphere-.326*x-.131*y
  const near=socketDepth(.113+x,.021+y)+.002
  return soft(near,max(z,near),ease((1-u*u)*(1-v*v)*1.62))
}

// The sculpted face has a higher bridge than the procedural campus cats.
// Follow that rise into the inner canthus, then roll back into the cheek.
const halfWidth=landmarks.eyeHalfWidth+.0005,corner=.0214,tilt=.17,drop=.003,base=.212
const socket=(x,y)=>socketDepth(landmarks.leftEye[0]+x,landmarks.leftEye[1]+y-drop)+.0013+
  .014*max(0,-x/.05)**1.55-.004*ease((-y-.014)/.032)*ease((x+.026)/.056)
function globe(x,y){
  return .2248-.5*x+.94*x*x-tilt*y
}
function border(u,top){
  const f=max(0,1-u*u)
  return (top?.0264-.0147*u:-.0325-.0138*u)*f**.525
}

// The two joints already share a local origin. The Lid joint has scale
// .001 in the authoring pose. Compensate for that scale after quantising
// the two skin weights, so every ring starts on the same ocular surface.
const folded=.001
export function sculptEye({part,vert,bridge,ribbon},eye,sign,iris){
  const steps=48,rows=18
  let previous
  part('iris')
  for(let i=0;i<=rows;i++){
    const v=i*2/rows-1,row=[]
    for(let j=0;j<=steps;j++){
      const u=-cos(Math.PI*j/steps)
      const x=halfWidth*u,y=corner*u+abs(v)*border(u,v>0)
      const z=globe(x,y)+.0036*(1-v*v)*(1-u*u)
      const normal=new Vector3(sign*(.394+.64*u),.091+.52*v*sqrt(1-u*u),1).normalize()
      // Occlusion belongs to the aperture, not the moving pupil. The
      // upper lid shelters more of the iris than the lower one.
      const shadow=(1-.55*ease((v-.40)/.6))*(1-.28*ease((-v-.68)/.32))
      const pigment=new Color(iris).multiplyScalar((.876-.17*v)*shadow)
      row.push(vert(eye,new Vector3(sign*x,y,z-base),normal,pigment,sign>0?-3:-4))
    }
    if(previous)bridge(previous,row,false)
    previous=row
  }
  // The first ring duplicates the fixed iris boundary. The next turns
  // underneath the moving wet edge. The last sinks back into the cheek.
  part('lid')
  const bands=[
    // radial scale, relief, fraction of blink, upper and lower pigment
    [1,0,0,0x211919,0x38251e],
    [1,-.0028,1,0x181419,0x231a18],
    [.971,.0005,1,0x15131a,0x241d21],
    [.99,.0019,1,0x191519,0x33232b],
    [1.025,.0024,.997,0x291e1b,0x4f3731],
    [1.058,.0031,.985,0x463531,0x674b3c],
    [1.08,.0034,.935,0x8c7b6b,0xa18b77],
    [1.095,.00325,.783],
    [1.11,.0029,.63],
    [1.125,.00247,.475],
    [1.14,.0019,.32],
    [1.155,.00125,.16],
    [1.17,.0006,0],
    [1.24,-.006,0]
  ]
  function margin(u,top,r,relief,travel,back=false){
    const f=max(0,1-u*u),height=border(u,top)
    const span=1+(r-1)*(.31+.36*f),radius=1+(r-1)*.76
    const x=halfWidth*u*span,y=corner*u*span+height*radius
    const z=(back?socket(x,y):globe(x,y))+relief
    // A shallow curve below the centre with a small overlap at closure.
    const seam=-.009*f+(top?-.00055:.00055)*sqrt(f)
    const reach=height?1-seam/height:1
    const amount=reach*travel/radius
    // For local scale s, weight w drives w / (1 - w + s*w)
    // of the distance to the canthus line. Solve for w before packing.
    const w=Math.round(255*amount/(1+(1-folded)*amount))/255
    const p=new Vector3(sign*x,y,z-base).divideScalar(1-(1-folded)*w)
    return {p,bone:eye.index+w}
  }
  // Blend into the actual coat colours at the socket. On his left
  // the buff brow reaches further across the lid than the other side.
  function lidCoat(u,top){
    const temple=ease((u+.09)/1.09)
    if(!top)return new Color(0xded7d0).lerp(new Color(0xbcaa9d),ease((-u-.37)/.51))
      .lerp(new Color(0x84786b),temple)
    const rim=new Color(0xd8d5ce).lerp(new Color(sign<0?0xbab2a7:0xaa9989),ease((u+.92)/.913))
    return rim.lerp(new Color(sign<0?0x665445:0x5d4b40),temple)
  }
  previous=null
  for(const band of bands){
    const [r,lift,travel,upper,lower]=band,back=band===bands.at(-1)
    const row=[]
    for(let j=0;j<2*steps;j++){
      const u=cos(Math.PI*j/steps),top=j<steps
      const f=max(0,1-u*u)
      const tuft=ease((r-1.11)/.13)*(.14*sin(87.45*j)+.08*sin(51.71*j))
      const {p,bone}=margin(u,top,r+tuft*(r-1),lift,travel,back)
      // Round the light over the rolled lid margin and back into the
      // socket. The crease stays dark under the lashes as he squints.
      const roll=.63*ease((r-.988)/.148)-.38
      const normal=new Vector3(sign*(.47+.26*u+roll*u),.102+(top?.60*roll:-.64*roll)*f,1).normalize()
      const fur=lidCoat(u,top)
      const brow=exp(-sq((u+.45)/.19))+.84*exp(-sq((u-.25)/.17))
      if(top)fur.multiplyScalar(1.159-.046*brow)
      const colour=upper?new Color(top?upper:lower).lerp(fur,ease((r-1.057)/.051)):fur
      const fibre=1.005+.106*sin(49.25*j+304*r)+.18*cos(87.46*j+192*r)
      colour.multiplyScalar(soft(1,fibre,ease((r-1.07)/.045)*.63))
      const shadow=exp(-sq((r-1.066)/.068))*(top?.37:.2)
      colour.multiplyScalar(1-shadow*(1-.4*f))
      const frame=ease((r-1.1)/.069)
      colour.multiplyScalar(1-frame*(top?.076-.04*f:.039*abs(u)))
      const tear=ease((-u-.94)/.06)
      colour.lerp(new Color(r<1.04?0x351d1b:0x885d50),back?0:tear)
      colour.lerp(new Color(top?0x433632:0x674c40),back?0:ease((u-.835)/.163)*ease((r-.99)/.06))
      colour.multiplyScalar(1-.27*ease((r-1.07)/.09)*tear)
      // Reserve the narrow dry-skin band for the short eyelid nap.
      row.push(vert(bone,p,normal,colour,r<1?-.83:r>=1.058?.033:0))
    }
    if(previous)bridge(previous,row)
    previous=row
  }
  // Keep these short hairs independent of the rest of the coat seed.
  let seed=16521+sign
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
  for(let i=0;i<178;i++){
    const a=Math.PI*2*rand(),top=sin(a)>0
    const u=.997*cos(a),f=sqrt(1-u*u),s=rand()
    const x=halfWidth*u*(1.079+.069*s),y=corner*u+border(u,top)*(1.091+.06*s)
    const dx=(.004+.009*rand())*(.94*f+.76*u+.38*rand())
    const dy=(.002+.011*rand())*(top?1:-1)*(.84*f-.39*u+.41*rand())
    const p=new Vector3(sign*x,y,globe(x,y)-base+.002)
    const q=new Vector3(sign*(x+dx),y+dy,socket(x+dx,y+dy)-base+.001)
    const n=new Vector3(sign*(.42+.23*u),top?.22:-.04,1).normalize()
    const colour=lidCoat(u,top).multiplyScalar((.72+.49*rand())*(.78+.22*f))
    ribbon(eye,p,n,q,n,colour,(.00059+.00104*rand())*f,eye,.0024+.004*rand())
  }
  // Skin fibres separate as the upper lid unrolls toward the lower one.
  const lock=(u,t,top)=>margin(u,top,1.076+.094*t,.00423-.0017*t*t,.94*(1-t))
  for(let i=0;i<636;i++){
    const u=1.948*rand()-.974,top=rand()<.628,t=rand()*.868
    const a=lock(u,t,top)
    const b=lock(u+(.03+.084*rand())*sqrt(1-u*u),min(1,t+.173+.313*rand()),top)
    const n=new Vector3(sign*(.43+.23*u),top?.233:-.09,1).normalize()
    const c=lidCoat(u,top)
    c.multiplyScalar((.574+.682*rand())*(.68+.35*ease(t/.36)))
    ribbon(a.bone,a.p,n,b.p,n,c,.00044+.00073*rand(),b.bone)
  }
}

// Close toward the sloping line between the two canthi. A shear in Y
// leaves both corners anchored. Its matching Z component follows the
// corneal tilt, with a little extra clearance over the central bulge.
export function closeEye(eye,lid,sign,t){
  const x=sign*landmarks.leftEye[0],y=landmarks.leftEye[1]-drop
  eye.position.set(x,y,base)
  const slope=sign*corner/halfWidth*t
  const lift=t*(.008+.02*(1-t))
  lid.matrixAutoUpdate=false
  lid.matrix.set(folded,0,0,x,
    slope,folded-t,0,y,
    -tilt*slope,tilt*t,folded,base+lift,
    0,0,0,1)
  lid.matrixWorldNeedsUpdate=true
}
