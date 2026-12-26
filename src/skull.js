import {Vector3} from 'three'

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
  crown:[0,.264,-.019],earRoot:[.165,.134,.026]
}

// Each row describes the frontal contour and the lateral cranium, without
// the projected bridge, orbits, cheeks, whisker pads, or lower jaw.
// y, half breadth, front, sagittal plane of maximum width, back.
const cranium=[
  [-.253,.001,.233,.23,.226],
  [-.248,.044,.265,.182,.115],
  [-.235,.092,.284,.144,.024],
  [-.217,.126,.291,.105,-.051],
  [-.188,.16,.292,.067,-.111],
  [-.158,.189,.281,.040,-.161],
  [-.129,.222,.266,.023,-.196],
  [-.084,.256,.232,.001,-.230],
  [-.045,.269,.214,-.009,-.255],
  [.001,.271,.210,-.022,-.274],
  [.024,.268,.211,-.027,-.28],
  [.063,.261,.216,-.034,-.284],
  [.105,.252,.226,-.036,-.28],
  [.147,.237,.207,-.037,-.267],
  [.183,.214,.172,-.038,-.244],
  [.215,.181,.128,-.042,-.208],
  [.238,.138,.089,-.041,-.165],
  [.256,.079,.04,-.036,-.111],
  [.264,.002,-.016,-.019,-.023]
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
  let front=z+.041*cheek+.008*malar+.016*brow
  const socket=.214-.345*orbitalX-.166*orbitalY
     -.013*exp(-sq(orbit/.56))+.006*exp(-sq((orbit-.76)/.24))
  front=soft(front,socket,1-ease((orbit-.56)/.61))
  // Shallow break between brow and nasal bones. The transverse section
  // narrows below the tear ducts, then opens across the maxilla.
  const planeHeight=clamp((.034-y)/.151)
  const length=.218+.127*planeHeight*(.81+.19*planeHeight)
  const nasal=length-.045*sq(u/(.059+angle))
  const upper=ease((.106-y)/.094)*ease((y+.187)/.057)
  front=softMax(front,soft(front-.061,nasal,upper),.025)
  // Feline pads form a pair of independent convex lobes either side
  // of the philtrum. The mandible ends behind the upper lip.
  const lobe=sq((u-.048)/.118)+sq((y+.135)/.096)
  const maxilla=.339-.078*lobe-.031*lobe*lobe
  const pad=.349-.061*sq(u/.112)-.061*sq((y+.126)/.082)
  front=softMax(front,softMax(maxilla,pad,.015),.038)
  const ph=.008*exp(-sq(u/.011)-sq((y+.159)/.023))
  const crease=.005*exp(-sq((y+.179+.007*sin(min(1,u/.061)*2.66))/.0065)-sq(u/.063))
  front-=ph+crease
  // A low chin rolls into a narrowing ramus. No prominence can continue
  // across the side plane, even on a profile shot with a long lens.
  const jaw=sq(u/.109)+sq((y+.208)/.049)
  const chin=.300-.034*jaw-.015*jaw*jaw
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
  const y=-.253+.517*ease(t)
  const [,w,front,mid,rear]=plane(y),c=cos(a)
  const x=w*sin(a)
  let z=mid+(c<0?mid-rear:front-mid)*c
  if(c>0)z=prominence(x,y,z,c)
  return new Vector3(x,y,z)
}
// Local coordinates of the aperture. Radius is evaluated on the outside
// of the cornea, with a slight lateral angle at the outer canthus.
export function opening(u,v){
  const f=max(0,1-u*u)
  // A tear duct drops toward the bridge. The higher outside corner
  // and a flatter upper lid remain distinct as the eyelids narrow.
  const centre=.021*u-.0028-.008*sq(min(0,u))
  const upper=(.027-.014*u)*f**.68
  const lower=(.035+.013*u)*f**.64
  return centre+v*(v>0?upper:lower)
}
export function cornea(u,v){
  const x=u*landmarks.eyeHalfWidth,y=opening(u,v),r=landmarks.eyeRadius
  const sphere=sqrt(max(.0001,r*r-x*x-y*y))
  const z=.166+sphere-.326*x-.131*y
  const near=socketDepth(.113+x,.021+y)+.002
  return soft(near,max(z,near),ease((1-u*u)*(1-v*v)*2.56))
}
