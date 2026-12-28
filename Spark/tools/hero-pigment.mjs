// Offline rest-space equivalent of the silhouette pass in HummerShape.cs.
// The glTF runtime has no dependency on URP or the original HLSL shaders.
import {Vector3} from 'three'
import sharp from 'sharp'
const {abs,sin,cos,hypot,min,max}=Math
const sat=x=>Math.min(1,Math.max(0,x))
const ease=(a,b,v)=>{const t=sat((v-a)/(b-a));return t*t*(3-2*t)}
const mix=(a,b,t)=>a+(b-a)*t
function face({x,y,z}){
  const m=abs(x),side=Math.sign(x),rx=m-.113,ry=y-.018
  const a=11.6*Math.PI/180*ease(.127,.057,hypot(rx,ry))*ease(.095,.181,z)
  const p=new Vector3(side*(.113+rx*cos(a)+ry*sin(a)),.018+ry*cos(a)-rx*sin(a),z)
  const pads=ease(.169,.292,z)*ease(-.042,-.115,y)*ease(.21,.12,m)
  p.z-=.024*ease(.221,.348,z)*ease(-.022,-.106,y)
  p.x+=.013*side*pads*ease(.026,.08,m)
  p.z+=.009*pads*ease(.012,.063,m)*ease(-.208,-.144,y)
  p.y-=.006*pads*ease(.028,.094,m)*ease(-.10,-.156,y)+.011*ease(-.142,-.226,y)*ease(.04,.206,z)
  const cheek=ease(.151,.302,m)*ease(.098,-.034,y)*ease(-.30,-.14,y)
  p.x-=side*.018*cheek;p.y-=.029*cheek
  return p
}
export function detail(p,bone,other,w) {
  const jaw=bone===3?w:other===3?1-w:0
  if(jaw>0){
    const size=new Vector3(1-.12*jaw,1-.985*jaw,1-.06*jaw)
    const rest=p.clone().multiply(size).addScaledVector(new Vector3(0,-.175,.266),jaw)
    const d=face(rest).sub(rest);d.z-=.003
    return p.add(d.divide(size))
  }
  return bone===2||bone>=110?face(p):p
}
export function shape(p,head,inverse){
  if(p.z>.38&&p.y>.92){
    const local=p.clone().applyMatrix4(head)
    const d=face(local).sub(local).applyMatrix3(inverse)
    p.addScaledVector(d,ease(.38,.59,p.z)*ease(.925,1.062,p.y))
  }
  const {y,z}=p
  const flank=ease(-.62,-.27,z)*ease(.29,.034,z),haunch=ease(-.893,-.638,z)*ease(-.12,-.48,z)
  p.z-=.018*ease(-.39,-.73,z)*ease(.54,.895,y)
  const crest=ease(1.303,1.449,y)*ease(.37,.61,p.z)*ease(.93,.77,p.z)
  p.y-=.008*crest;p.z-=.022*crest
  p.y-=.034*haunch*ease(.844,1.079,p.y)
  p.y-=.026*flank*ease(.418,.536,p.y)*ease(.86,.63,p.y)
  return p
}
const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4
export async function paint(archive){
  const {data,info:{width,height}}=await sharp(archive.pigment).removeAlpha().raw().toBuffer({resolveWithObject:true})
  const {w,h,pixels}=archive.maps[0]
  function noise(u,v){
    return pixels[Math.floor((v-Math.floor(v))*h)*w+Math.floor((u-Math.floor(u))*w)]/255
  }
  return function coat(p,base,u,v,ink){
    const x=-p.x,{y,z}=p
    const idx=3*(min(width-1,Math.floor(sat(u)*width))+width*min(height-1,Math.floor(sat(1-v)*height)))
    const ax=hypot(.01975,x)
    const f=y-.46*z+.49*ax+.009*sin(34*x+18*y-11*z)+.006*sin(21*y+27*z),g=.2*z+.12*ax
    const fibres=noise(f*1.91,g*1.91),under=noise(f*.66,g*.66),tufts=noise(f*.197,g*.197)
    const response=.747+.247*fibres+.165*under+.097*tufts
    let color=base.map((b,k)=>mix(b,max(.007,sat((linear(data[idx+k]/255)*[1,1.06,1.09][k]-.019)*1.014)),.776*sat(ink)))
    if(z<-.33&&y<.64){
      const sock=(1-ease(.27,.51,y+.039*(fibres-.5)+.037*sin(11*z+14*ax)))*ease(.31,.46,-z)
      color=color.map((b,k)=>mix(b,[.79,.748,.68][k],sock*(.89-.72*ease(.117,.217,y)*ease(.07,.13,-x))))
    }
    if(z<.277&&z>-.535&&y>.576&&y<1.18){
      const arc=z+.42*ax+.047*tufts+.032*under+.046*fibres
      const bands=sin(68*arc+.96*sin(49*x-18*z+17*y))
      const mul=1+.43*bands*(1-ease(.19,.52,color[0]))
      const feather=.029*(tufts-.5)+.022*(fibres-.5)+.016*(under-.5)
      const tips=ease(-.38,-.26,z)*(1-ease(.234,.28,z))*max(.46*(1-ease(.807,.982,y+feather)),.32*(1-ease(-.23,-.016,z+feather)))*(1-ease(.296,.567,color[0]*mul))
      color=color.map((b,k)=>mix(b*mul,[.83,.78,.70][k],tips))
    }
    if(x>.06&&y<.47&&z>.274){
      const fleck=.037*(tufts-.5)+.026*(fibres-.5)+.014*(under-.5),edge=y+fleck+.009*sin(41*z+19*x)
      const fore=ease(.08,.139,x)*ease(.115,.204,edge)*(1-ease(.377,.466,edge))*ease(.315,.39,z)
      const spot=((z-.468-.23*(edge-.297)+.46*fleck)/.068)**2+((edge-.296+.22*(x-.184))/.111)**2
      const patch=(1-ease(.42,1.47,spot))*ease(.131,.196,x+.57*fleck+.21*(z-.45))
      const bar=.65+.81*(.5+.5*sin(132*edge-46*z+2.6*under))
      color=color.map((b,k)=>mix(b,mix([.84,.79,.725][k],[.156,.098,.066][k]*bar,patch),fore))
    }
    return color.map(v=>v*response)
  }
}
// Bake a front-gaze catchlight and radiating iris fibres. Keep the moving
// eyelids separate so blinks and grooming still cover the cornea correctly.
export async function iris(){
  const w=256,out=Buffer.alloc(w*w*3)
  for(let j=0;j<w;j++)for(let i=0;i<w;i++){
    const x=((i+.5)/w-.5)*.15,y=(.5-(j+.5)/w)*.15+.003
    const r=hypot(x*21.1,y*22.75),ang=Math.atan2(y,x)
    const pupil=hypot(x/.017,(y+.001)/.032)
    const ray=.08*sin(ang*88+sin(ang*13)*4+r*4)+.1*sin(ang*123+r*7)
    const caustic=.72+ray-.43*ease(-.001,.038,y)+.14*ease(.005,.033,-y)
    const glint=Math.exp(-(((x+.006)/.004)**2+((y-.017)/.006)**2))
    const field=[.54,.56,.264]
    for(let k=0;k<3;k++){
      let v=field[k]*caustic
      v=mix(.003,v,ease(.95,1.055,pupil))
      v=mix(v,.009,ease(.72,.95,r))
      out[3*(j*w+i)+k]=Math.round(255*sat(1.055*(v+glint)**(1/2.4)-.055))
    }
  }
  return sharp(out,{raw:{width:w,height:w,channels:3}}).png().toBuffer()
}
