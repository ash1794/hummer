// Bind-space corrections for the sole, knuckles and carpus. Work in the
// frame of each paw, with positive x towards its outer edge and z forward.
import assert from 'node:assert/strict'
import {Matrix3,Matrix4,Vector3} from 'three'
import {smooth,bell} from './coat-file.mjs'

// Inner to outer. The centre pair lead and their cleft runs a little higher.
const pads=[[-.048,.084],[-.016,.101],[.017,.098],[.049,.079]]
const clefts=[[-.035,.0095,.0085,.056],[.001,.0067,.0085,.063],[.036,.009,.0085,.052]]

function shape(p,{side,front}){
  const x=side*p.x,y=p.y,z=p.z
  const wrist=bell(y-.134,.052)*smooth(.091,.041,z)
  const heel=bell(y-.065,.039)*smooth(.064,.017,z)
  const toe=smooth(.055,.107,z)*smooth(.124,.081,y)
  const low=smooth(.088,.027,y),slope=smooth(.031,.089,y)
  // A broad, flattened rim bears the weight. The digital and palmar
  // cushions sit in shallow depressions inside it, clear of the profile.
  const palm=(x/.0343)**4+((z-.034)/.027)**4
  let seat=.0115*bell(palm,1.17)
  for(const [u,v] of pads)seat+=.0095*bell(x-u,.015)*bell(z-v,.019)
  const bearing=smooth(.051,.010,y)*smooth(-.036,.009,z)
  let dy=bearing*(seat-.846*y-.0007)
  let dx=x*(.026*heel-.086*wrist+toe*(front?.058:-.016))
  let dz=-.0046*heel-.085*wrist*(z+(front?.005:.62*y-.034))
  // The wrist narrows into a rounded heel. Sweep the shorter outer toes
  // back and leave a shallow flexion crease behind each lateral knuckle.
  const arch=bell(x+.005,.047)
  dz+=toe*(.008*arch-.006-.003*x/.07)
  dy+=toe*slope*(.009*arch-.010)+.004*bell(z-.102,.025)*bell(y-.083,.025)*arch
  const outer=bell(Math.abs(x)-.064,.019)
  const fold=bell(z-.046-.23*(y-.039),.024)*outer*bell(y-.039,.043)
  dx-=.092*x*fold
  dy+=.007*fold
  // Turn the furrows across the ends of the toes, fading onto a single
  // soft crown. Carry a little occlusion into the roots of the white fur.
  const tilt=smooth(.005,.078,y),curl=bell(y-.026,.041)
  let shade=.14*fold+.77*seat/.011*smooth(.027,.007,y)
  for(const [centre,depth,width,height] of clefts){
    const drift=.00185*Math.sin(62*y+27*z+centre*97+side*.73)
    const axis=centre*(1-.17*slope)+drift+.021*tilt-.004+.001*side*low
    const d=x-axis
    const split=toe*smooth(height+.018,height-.020,y)
    const draw=split*bell(d,width)
    dx-=.216*d*bell(d,.011)*split
    dz-=depth*draw*curl
    dy+=draw*(.0033*low-.004*slope)
    shade+=draw*(.197+.36*low)*bell(d,.009)
  }
  p.x+=side*dx
  p.y+=dy
  p.z+=dz
  return Math.min(.9,shade)
}

export function paws({doc,a,pos,nor,wet,array}){
  const skin=doc.skins[0],inverse=array(skin.inverseBindMatrices)
  const color=array(a.COLOR_0),surface=array(a._SURFACE)
  const feet=skin.joints.flatMap((j,i)=>{
    const node=doc.nodes[j]
    if(!/^Paw_/.test(node.name))return []
    // The export already sized each foot. Undo only its translation and yaw.
    const {scale,translation:[x,,z]}=node
    const frame=new Matrix4().makeScale(...scale).multiply(new Matrix4().fromArray(inverse,i*16))
    return [{frame,world:frame.clone().invert(),side:Math.sign(x),front:z>0}]
  })
  assert(feet.length===4&&doc.accessors[a.COLOR_0].normalized)
  const origin=new Vector3()
  function fit(v,foot){
    origin.copy(v)
    // Remove the body-aligned toe ripple from skin.py before sculpting.
    // Invert its small, height-dependent displacement by fixed point.
    const {y}=v,x=Math.abs(v.x)
    const ripple=.005*smooth(.085,.123,x)*Math.cos((x-.149)*Math.PI*2/.029)
    for(let k=0;k<4;k++)v.y=y+ripple*bell(v.y-.049,.04)
    v.applyMatrix4(foot.frame)
    // Leave the two highly mobile joins of the rear heel in the source pose.
    const bend=foot.front?0:Math.max(
      smooth(.014,-.019,v.z)*smooth(.061,.021,y),
      smooth(.064,.037,v.z)*smooth(.061,.092,y)*smooth(.157,.125,y))
    // shoulders.mjs samples the forearm from .14 up to assign weights.
    // Finish before its first row so those samples stay byte-identical.
    const amount=foot.front?smooth(.14,.104,y):(1-bend)*smooth(.23,.177,y)
    const shade=shape(v,foot)
    v.applyMatrix4(foot.world).lerp(origin,1-amount)
    return shade*amount
  }
  const p=new Vector3(),after=new Vector3(),edge=new Vector3(),pressed=new Vector3()
  const jacobian=new Matrix3()
  for(let i=0;i<surface.length;i++){
    const j=3*i
    const top=pos[j+2]>0?.14:.23
    if(pos[j+1]>=top&&pos[j+1]+wet[j+1]>=top)continue
    p.fromArray(pos,j)
    const foot=feet.find(f=>f.side===(p.x>0?1:-1)&&f.front===(p.z>0))
    assert(foot,'Missing paw frame for vertex '+i)
    const shade=fit(after.copy(p),foot)
    fit(pressed.fromArray(wet,j).add(p),foot)
    // Preserve the groom's smoothed normals across hair ribbons. Both
    // the dry and the pressed endpoints follow the same local sculpt.
    for(let k=0;k<3;k++){
      edge.copy(p).setComponent(k,p.getComponent(k)+.00001)
      fit(edge,foot)
      edge.sub(after).multiplyScalar(1e5).toArray(jacobian.elements,k*3)
    }
    assert(jacobian.determinant()>.04,'Folded paw near vertex '+i)
    edge.fromArray(nor,j).applyMatrix3(jacobian.invert().transpose()).normalize().toArray(nor,j)
    // Comb the dry tips down over the digits, clear of the floor.
    const tip=smooth(1,1.32,surface[i])*smooth(top,.102,p.y)*smooth(.01,.033,p.y)
    if(tip){
      const lift=.00085+.00026*Math.sin(337*p.x+261*p.z)
      after.addScaledVector(edge,lift*tip)
      after.x-=foot.side*.00074*tip
      after.y-=.0014*tip
      after.z+=.001*tip
    }
    after.toArray(pos,j)
    pressed.sub(after.fromArray(pos,j)).toArray(wet,j)
    for(let c=0;c<3;c++)color[4*i+c]=Math.round(color[4*i+c]*(1-shade))
  }
}
