// Bind-pose fit for Hummer's limbs and hindquarters. Do this before any animated
// groom data is derived. The source skeleton, inverse binds and strides
// stay as authored. Coordinates here are in the exported cat's space.
import assert from 'node:assert/strict'
import {Matrix3,Vector3} from 'three'
import {smooth,bell} from './coat-file.mjs'

function shape(p){
  const {x,y,z}=p,side=Math.abs(x)
  // The upper line rises at the croup and falls at the withers. The
  // ventral skirt hangs from the ribs. Keep the leg columns, neck and
  // tail socket outside the displaced region in both coat shapes.
  if(z>-.84&&z<.52&&y>.338){
    const mid=smooth(-.805,-.54,z)*smooth(.5,.294,z)
    const back=smooth(.76,1.065,y)*smooth(1.218,1.143,y)
    const ribs=bell(z+.108,.289)*bell(y-.576,.183)
    const skirt=ribs*smooth(.338,.496,y)*smooth(.236,.123,side)
    p.y+=mid*(back*(.017*bell(z+.54,.18)-.019*bell(z-.18,.242))-.014*skirt)
    // Taper the waist behind the last rib. The coat stays full over
    // the hind leg and the front of the chest.
    p.x*=1-.057*mid*bell(z+.240,.155)*bell(y-.734,.193)
  }
  // The radius runs nearly straight along the front of the leg.
  // The flexors fill out the back beneath the elbow, then taper
  // into the little bony shelf just above the wrist. Measure from
  // each staggered leg in bind space, clear of the planted feet.
  if(y>.108&&y<.667&&z>.171){
    const center=x<0?.375:.458-.082*y
    const across=side-.148,along=z-center
    const mask=smooth(.108,.148,y)*smooth(.667,.516,y)
      *smooth(.184,.095,Math.abs(along))*smooth(.035,.082,side)
    const flexor=bell(y-.408,.128),carpus=bell(y-.185,.047)
    const tendon=bell(y-.259,.082),ulna=bell(y-.494,.076)
    const back=smooth(.032,-.059,along)
    p.z+=mask*((.112*flexor+.051*carpus-.035*tendon)*along
      -back*(.008*ulna+.0038*carpus+.005*flexor)+.002*tendon-.0016*carpus)
    p.x+=mask*((.085*flexor+.066*carpus-.074*tendon)*across+
      Math.sign(x)*(.004*ulna-.005*tendon))
  }
  const w=smooth(.29,.458,y)*smooth(1.053,.844,y)*smooth(-.22,-.416,z)
  if(!w)return p
  // Lift the underside, narrow the hip and taper off at the tail socket.
  const core=smooth(.177,.065,side)*smooth(.59,.842,y)*smooth(-.635,-.745,z)
  const seat=smooth(-.53,-.854,z)*bell(y-.671,.188)*(1-core)
  // One foot leads in the source bind. Carry a little of the lost
  // volume down the back of each thigh, stopping above the hocks.
  const leg=bell(y-.562,.114)*smooth(.012,.115,side)*smooth(-.37,-.535,z+.22*smooth(-.045,.045,x))
  p.z+=w*(.07*seat-.038*leg)
  p.y+=w*.027*seat
  p.x*=1-.104*w*bell(z+.581,.281)*bell(y-.691,.198)*(1-core)
  return p
}

function soften({pos,doc,prim,a,array,joints,weights}){
  const surface=array(a._SURFACE),indices=array(prim.indices)
  const names=doc.skins[0].joints.map(j=>doc.nodes[j].name.split('_')[0])
  const lumbar=names.indexOf('Lumbar'),spine=names.indexOf('Spine')
  const limbs=names.flatMap((name,i)=>name==='Thigh'?[i]:[])
  assert(lumbar>=0&&spine>=0&&limbs.length===2&&limbs.every(i=>names[i+4]==='Stifle'&&names[i+8]==='Hock'))

  // Preserve the total leg influence and its centre along the joint
  // chain. Averaging four individual slots would mix unrelated bones
  // when a neighbouring vertex has a different dominant joint.
  function sample(i){
    const x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2],offset=limbs[x>0?1:0]
    let axial=0,mass=0,travel=0
    for(let k=i*4;k<i*4+4;k++){
      const id=joints[k],w=weights[k]
      if(!w||id===spine)continue
      if(id===lumbar)axial+=w
      else if(id>=offset&&id<=offset+9){mass+=w;travel+=w*(id-offset)}
      // A small contribution from the opposite thigh near the midline
      // goes to the pelvis. Leave any other anatomy alone.
      else if(!limbs.some(start=>id>=start&&id<=start+9))return null
    }
    return {x,y,z,offset,mass,travel,axial}
  }
  const samples=[]
  for(let i=0;i<surface.length;i++){
    if(surface[i]>.95||pos[3*i+2]>-.08||pos[3*i+1]<.2||pos[3*i+1]>1.04)continue
    const point=sample(i)
    if(point)samples.push(point)
  }
  function fit(x,y,z,ids){
    const side=Math.abs(x)
    const socket=smooth(.161,.081,side)*smooth(.623,.745,y)*smooth(-.656,-.75,z)
    const strength=smooth(.292,.422,y)*smooth(.882,.675,y)*smooth(-.23,-.317,z)*smooth(-.916,-.769,z)*(1-socket)
    if(!strength)return
    const from=sample(ids[0])
    if(!from)return
    let sum=0,mass=0,travel=0,axial=0
    for(const p of samples){
      if(p.offset!==from.offset)continue
      const dd=(x-p.x)**2+1.1*(y-p.y)**2+.65*(z-p.z)**2
      if(dd>.29**2)continue
      const w=Math.exp(-dd/.093**2)
      sum+=w;mass+=w*p.mass;travel+=w*p.travel;axial+=w*p.axial
    }
    if(!sum)return
    const blend=(a,b)=>a+(b/sum-a)*strength
    mass=blend(from.mass,mass)
    if(mass<.5)return
    axial=blend(from.axial,axial)
    let u=blend(from.travel,travel)/mass
    // Support the seat on the pelvis. Let the lower fringe follow the
    // stifle a fraction sooner so the inside bend keeps its width.
    mass*=1-strength*.57*smooth(.129,.002,side)*smooth(.482,.59,y)
    const seat=strength*smooth(0,.11,side)*smooth(-.36,-.68,z)*bell(y-.612,.125)
    mass-=.75*seat*mass*(1-mass/(255-axial))
    u+=.56*strength*bell(y-.58,.16)*Math.min(u,1)
    const j=Math.floor(u),l=mass*(u-j)
    assert(j>=0&&j<9)
    const result=[[spine,255-mass-axial],[lumbar,axial],[from.offset+j,mass-l],[from.offset+j+1,l]]
    result.sort((a,b)=>b[1]-a[1])
    // Round the dominant slot last, keeping the packed sum exactly 255.
    let total=255
    for(let i=3;i>=0;i--){
      const value=i===0?total:Math.round(result[i][1])
      total-=value
      for(const id of ids){
        joints[4*id+i]=value?result[i][0]:0
        weights[4*id+i]=value
      }
    }
  }
  for(let i=0;i<surface.length;i++)if(surface[i]<.95)fit(pos[3*i],pos[3*i+1],pos[3*i+2],[i])
  // A lock follows a single frame sampled at its root. Do not pin its
  // tip to a different bone, even when it drapes over another muscle.
  for(let j=0;j<indices.length;j+=3){
    const a=indices[j]
    if(surface[a]<.95)continue
    const b=indices[j+1],m=indices[j+2],bent=surface[m]<1.28
    const ids=bent?[a,b,m,indices[j+4],indices[j+8]]:[a,b,m]
    assert(surface[a]===1&&surface[b]===1&&surface[ids.at(-1)]>1.28)
    const at=k=>.5*(pos[3*a+k]+pos[3*b+k])
    fit(at(0),at(1),at(2),ids)
    if(bent)j+=6
  }
}

export function haunches(coat){
  const {pos,nor,wet}=coat
  soften(coat)
  // Match the face sculpt's treatment of pressed endpoints and normals.
  const p=new Vector3(),after=new Vector3(),edge=new Vector3(),jacobian=new Matrix3()
  for(let j=0;j<pos.length;j+=3){
    p.fromArray(pos,j)
    shape(after.copy(p))
    if(p.equals(after))continue
    shape(edge.fromArray(wet,j).add(p)).sub(after).toArray(wet,j)
    for(let k=0;k<3;k++){
      edge.copy(p).setComponent(k,p.getComponent(k)+.00001)
      shape(edge).sub(after).multiplyScalar(1e5).toArray(jacobian.elements,k*3)
    }
    assert(jacobian.determinant()>.08,'Folded haunch at '+j/3)
    edge.fromArray(nor,j).applyMatrix3(jacobian.invert().transpose()).normalize().toArray(nor,j)
    after.toArray(pos,j)
  }
}
