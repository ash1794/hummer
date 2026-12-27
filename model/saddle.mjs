// Hummer's right side has two rounded lobes above his white wrist.
// The left has one oval above his marked wrist and a fine streak
// trailing along the spine. Each pair is a bind-space [z,y] point
// on the lower edge of the coat marking, starting at the rump.
import {smooth} from './coat-file.mjs'

const right=[
  [-.326,1.16],[-.276,1.068],[-.232,.982],[-.187,.938],
  [-.122,.911],[-.075,.899],[-.021,.903],[.021,.915],
  [.05,.942],[.075,.942],[.106,.889],[.13,.817],
  [.155,.788],[.18,.776],[.216,.779],[.243,.79],
  [.27,.846],[.289,.944],[.302,1.14]
]
const left=[
  [-.375,1.145],[-.285,1.084],[-.219,1.062],[-.082,1.04],
  [-.019,1.017],[.008,.951],[.034,.834],[.074,.788],
  [.121,.767],[.162,.773],[.207,.805],[.244,.872],
  [.277,.983],[.295,1.13]
]

function level(outline,z){
  // Cubic interpolation with tangents measured in the axial direction.
  const i=outline.findIndex(v=>v[0]>=z)
  if(i<=0)return 1.16
  const [a,h]=outline[i-1], [b,k]=outline[i],t=(z-a)/(b-a)
  const [prev,y0]=outline[Math.max(0,i-2)], [next,y1]=outline[Math.min(outline.length-1,i+1)]
  return h+(k-h)*t*t*(3-2*t)+t*(1-t)*(b-a)*((1-t)*(k-y0)/(b-prev)-t*(y1-h)/(next-a))
}

export function saddle({prim,a,pos,array}){
  const surface=array(a._SURFACE),mark=array(a._PIGMENT),color=array(a.COLOR_0)
  const index=array(prim.indices)
  const mix=(x,y,t)=>x+(y-x)*t
  const {cos,sin,abs,max,min}=Math
  // The atlas and pelt shader agree on a .005 visibility threshold.
  // Keep the original UV islands while fading their influence on the dye.
  function fade(i,amount){
    const k=i*3+2
    mark[k]=max(min(.006,mark[k]),mark[k]*(1-amount))
  }
  function paint(x,y,z,ids){
    if(z<-.38&&y<1.17){
      const fringe=.008*sin(183*z+37*y)+.012*cos(84*y-63*x)+.006*sin(93*x+115*y)
      const side=smooth(.047,.115,x)
      // The white gap in the left hock rises at the inside edge. It
      // curves under the calf, breaking into small tufts at the ankle.
      const heel=y+.28*(z+.81)+.025*sin(43*x+19*z)+fringe
      const arc=smooth(.545,.26,y)
      const scallop=.014*cos(94*x-29*z)+.008*sin(47*y+38*z)
      // The cap continues into a dark stripe down the back of the
      // left thigh. A thin white break separates this from the sock.
      const cap=smooth(.773,.926,y)*smooth(-.634,-.776,z+fringe+.059*sin(15*x))
        *smooth(.229,.113,abs(x-.007)+.038*cos(24*z))
      const seat=smooth(.722,.82,y)*smooth(-.678,-.786,z+fringe)*smooth(.26,.095,abs(x))
      const thigh=smooth(-.606-.16*arc,-.726-.126*arc,z+fringe+.062*(x-.167)+scallop)
        *smooth(.347,.42,heel)*smooth(.88,.667,y)*smooth(.284,.205,x)
      const sock=smooth(.067,.129,y+fringe)*smooth(.299,.241,heel+scallop)*smooth(-.758,-.828,z+fringe+.11*(x-.184))
      const spot=smooth(.051,.090,y)*smooth(.239,.176,y)*smooth(-.293,-.409,z+fringe)*smooth(-.48,-.415,z)
        *smooth(-.049,-.141,x)*smooth(-.209,-.149,x)
      const amount=max(cap,seat,side*max(thigh,sock),spot*.77)
      if(amount>.001){
        const hair=ids.length===1?0:sin(1254*y-2794*x+298*z)
        const band=.5+.34*sin(52*y+26*z+39*x)+.16*sin(151*y+66*z)
        const shade=(.035+.056*band+.022*hair)*(1+.51*cap)
        const hue=[1.24+.15*cap,1.,.856-.124*cap]
        for(const i of ids){
          for(let k=0;k<3;k++)
            color[4*i+k]=Math.round(mix(color[4*i+k],255*shade*hue[k],amount))
          fade(i,amount)
        }
      }
      if(z<-.49)return
    }
    if(z>.382||y<.61||y>1.17)return
    const w=smooth(-.49,-.421,z)*smooth(.382,.298,z)*smooth(.61,.683,y)*smooth(1.17,1.125,y)
    const side=smooth(-.09,.075,x)
    const noise=sin(57*y-22*x+19*z)*.009+cos(137*z-43*x+17*y)*.004
    const s=z+.016*(y-.882)+.008*sin(29*x-17*z)+noise
    const outline=mix(level(right,s),level(left,s),side)
    // The trailing streak sits just left of the spine. Extending the
    // whole left outline here paints a second lobe on that flank.
    const crest=smooth(-.361,-.274,z)*smooth(-.12,-.249,z)
    const h=outline-.099*crest*smooth(.055,.022,abs(x-.045))
    const edge=y-h+noise+.009*cos(29*x+37*y-27*z)+.005*sin(259*x-119*y)
    const ink=smooth(-.034,.039,edge)
    // The colour bands break into ticking at the edges of the patch.
    const arc=abs(x)+.31*(1.07-y)
    const stripe=sin(49*s+9.4*arc+.86*sin(13*x+24*z)+.61*cos(33*x-21*z))
    const tick=sin(175*x+91*y+47*z)*cos(36*z-84*y)+.51*cos(413*z-74*x+47*y)
    const fleck=ids.length===1?0:sin(1157*y-2754*x+317*z)
    const pigment=max(.031,.111+.034*stripe+.027*tick+.061*arc+.049*fleck)
    const ivory=.807+.037*tick+.083*fleck
    const warm=.53+.28*sin(26*z+3.8*y)+.149*fleck
    const tabby=[pigment*(1+.35*warm),pigment*(.908-.042*warm),pigment*(.84-.284*warm)]
    const white=[ivory,ivory*.967,ivory*.926]
    // Fade the fine ends along the lower border, where longer locks
    // otherwise pull each rounded lobe into a dark spike.
    const feather=smooth(.13,.021,edge)*smooth(.985,.86,y)
    for(let j=0;j<ids.length;j++){
      const i=ids[j]
      const along=smooth(1,1.32,surface[i])
      const brightness=ids.length===1?.947:mix(.904,1.069,along)
      const dyed=ink*(1-.97*Math.sqrt(along)*feather)
      for(let k=0;k<3;k++){
        const v=255*brightness*mix(white[k],tabby[k],dyed)
        color[4*i+k]=min(255,Math.round(mix(color[4*i+k],v,w)))
      }
      fade(i,w*(.95*ink+.036))
    }
  }
  for(let i=0;i<surface.length;i++)
    if(surface[i]<.95)paint(pos[3*i],pos[3*i+1],pos[3*i+2],[i])
  // Anchor each lock to a single dye sample. Sampling its triangle
  // corners separately leaves white flecks when the shoulders roll.
  for(let k=0;k<index.length;k+=3){
    const l=index[k],r=index[k+1],m=index[k+2]
    if(surface[l]<.95)continue
    const curved=surface[m]<1.28,t=curved?index[k+8]:m
    const at=j=>.416*(pos[3*l+j]+pos[3*r+j])+.168*pos[3*t+j]
    paint(at(0),at(1),at(2),curved?[l,r,m,index[k+4],t]:[l,r,t])
    if(curved)k+=6
  }
}
