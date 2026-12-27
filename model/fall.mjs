// Final body groom in the bind pose. The skinned undercoat and each
// strip's two proximal corners stay fixed. No new geometry or draw calls.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {smooth} from './coat-file.mjs'

export function fall({doc,prim,a,pos,nor,wet,joints,weights,array}){
  const f=array(prim.indices),surface=array(a._SURFACE)
  const names=doc.skins[0].joints.map(i=>doc.nodes[i].name.split('_')[0])
  const legs=names.map(name=>/^(Thigh|Leg|Stifle|Shoulder|Elbow)$/.test(name))
  const protect=names.map(name=>/^(Head|Jaw|Ear|Eye|Lid|Tail)/.test(name))
  const at=(i,source=pos)=>new Vector3().fromArray(source,i*3)
  // Fit guard tips to the local planes of the underlying skin. Where
  // the body curves away, the root tangent alone produces flying ends.
  const skin=[]
  for(let i=0;i<surface.length;i++){
    if(surface[i]>.95||pos[i*3+1]<.12||pos[i*3+1]>1.15)continue
    skin.push({p:at(i),n:at(i,nor)})
  }
  const v=new Vector3(),pull=new Vector3()
  function wrap(root,n,goal,span,w,leg,wave){
    const tip=root.clone().add(goal)
    pull.set(0,0,0)
    const r2=(.116+.064*smooth(-.61,-.798,root.z))**2
    const target=(.004+.172*span)*(1-.17*leg+.267*wave)
    let sum=0
    for(const k of skin){
      const dd=k.p.distanceToSquared(tip)
      if(dd>r2)continue
      const t=(1-dd/r2)**4*smooth(.08,.66,n.dot(k.n))
      const gap=v.subVectors(tip,k.p).dot(k.n)
      const correction=Math.max(-.49*span,Math.min(.31*span,target-gap))
      pull.addScaledVector(k.n,t*correction)
      sum+=t
    }
    goal.addScaledVector(pull,w/(.002+sum))
  }
  // The original joint weights tell us how far down a limb a lock
  // follows. Its tip can lie above a different leg in this pose.
  let count=0
  for(let i=0;i<f.length;i+=3){
    const l=f[i],r=f[i+1],m=f[i+2]
    if(surface[l]<.95)continue
    const bent=surface[m]<1.28,c=f[i+4],t=bent?f[i+8]:m
    assert(surface[l]===1&&surface[r]===1&&surface[t]>1.28)
    if(bent)i+=6
    let limb=0
    for(let j=4*l;j<4*l+4;j++){
      if(!weights[j])continue
      if(protect[joints[j]]){limb=-1;break}
      if(legs[joints[j]])limb+=weights[j]/255
    }
    if(limb<0||/^(Ruff|Nape)$/.test(names[joints[l*4]]))continue
    const root=at(l).lerp(at(r),.5),{x,y,z}=root
    const side=Math.tanh(17*x),u=Math.abs(x)
    const socket=smooth(-.705,-.829,z)*smooth(.137,.05,u)*smooth(.766,.848,y)
    const w=smooth(.17,.335,y)*smooth(1.06,.897,y)*(1-socket)
    if(!w)continue
    const n=at(l,nor),d=at(t).sub(root),length=d.length()
    const rump=smooth(-.25,-.672,z)
    const bib=smooth(.357,.603,z)*smooth(.999,.797,y)
    const belly=smooth(.52,.736,y)*smooth(.22,-.44,n.y)
    const leg=limb*smooth(.744,.48,y)
    const skirt=smooth(.82,.58,y)
    const wave=.62*Math.sin(33*x+21*y-18*z)+.38*Math.cos(53*y+39*z-40*x)
    // Gather the finer fringe into small curls over elbows and stifles.
    // Only groom below the flank, clear of the paws and the tail socket.
    const edge=smooth(.399,.526,y)*smooth(.733,.649,y)*(smooth(.156,.321,z)+smooth(-.259,-.415,z))
    const elbow=edge*smooth(.215,.321,z)*smooth(.055,-.63,n.z)*smooth(.04,.133,u)
    const heel=edge*smooth(-.369,-.618,z)*smooth(-.21,-.74,n.z)*smooth(.01,.39,n.y)
    const fold=81*x+54*z+17*y+.76*wave
    const curl=Math.sin(fold),crest=Math.cos(fold)
    const sweep=new Vector3(.16*side+.17*side*bib,-.54-.53*skirt-.45*bib+.088*wave,
      -.96+.56*rump*skirt+.58*bib+.068*wave)
    // Turn under the rump. The positive X hind leg trails in the bind.
    sweep.z+=.71*smooth(-.642,-.813,z)*smooth(.837,.626,y)
    sweep.lerp(new Vector3(.014*side,-1,(z<0&&x>0?-.55:-.12)+.06*wave),leg)
    sweep.x+=edge*(.047*wave-.114*curl)
    sweep.z-=.243*elbow
    sweep.z+=edge*(.078*wave-.099*curl)
    sweep.addScaledVector(n,-n.dot(sweep)).normalize()
    const tangent=d.clone().addScaledVector(n,-n.dot(d)).normalize()

    // Follow the undercoat's side and bib grain, where the channels
    // naturally run along the body. Gather neighbouring tips gently.
    const chest=Math.tanh(7.4*x+.1)
    const swirl=.009*Math.sin(34*x+18*y-11*z)+.006*Math.sin(21*y+27*z)
    const flank=y-.46*z+.49*Math.hypot(.01975,x)+swirl
    const breast=x+.22*chest*(y-.8)+swirl+.005*Math.cos(39*y+52*x)
    const grain=new Vector3(.49*side,1,-.46).lerp(new Vector3(1,.22*chest,0),bib)
    grain.addScaledVector(n,-n.dot(grain)).normalize()
    const flow=grain.clone().cross(n)
    const follow=smooth(.25,.91,Math.abs(n.x))*(1-bib)+bib*smooth(.35,.92,n.z)
    if(flow.dot(sweep)<0)flow.negate()
    const gather=.192*((1-bib)*Math.sin(89*flank+wave)+bib*Math.sin(118*breast+wave))
    sweep.lerp(flow,.58*follow*(1-leg)*smooth(.45,.84,flow.dot(sweep)))
      .addScaledVector(grain,-gather).addScaledVector(tangent,.34).normalize()
    // At a tight turn the projected direction can point back into
    // the lock. Keep the original turn and still settle the outlier.
    sweep.lerp(tangent,1-smooth(.01,.56,sweep.dot(tangent))).normalize()
    const blend=w*(.75+.145*skirt)
    // Leave room for the soft inner coat and taper only the longest
    // fringe at the breast and thigh. Short shin hairs keep their length.
    const trim=.043+.127*rump+.202*bib+.038*skirt+.02*belly-.072*leg
    const max=.18-.03*rump-.054*bib-.032*skirt-.031*smooth(-.638,-.82,z)*skirt
    const raw=(1+.154*wave)*Math.min(length*(1-trim),max+.10*Math.max(0,length-max))
    const hem=edge*smooth(.044,.135,raw)
    const span=raw*(1-hem*((bent?.148:.259)-.057*crest))*(1-.263*heel+.158*elbow)
    const lift=Math.min(Math.max(.004,.205*span),.56*Math.max(.006,n.dot(d))+.041*span)
    const goal=sweep.multiplyScalar(span).addScaledVector(n,lift).lerp(d,1-blend)
    wrap(root,n,goal,span,w*(.41+.35*rump+.058*skirt),leg,wave)
    if(edge){
      const flat=goal.dot(n)
      const clearance=Math.min(.036,span*(.22+.036*crest)+.006)*(1-.47*heel)
      const gap=flat+edge*Math.min(0,clearance-flat)
      goal.addScaledVector(n,Math.max(.001*edge,gap)-flat)
    }
    const offset=goal.clone().sub(d)
    // Preserve each compressed endpoint and translate both corners
    // of a bend equally, retaining the existing strip taper.
    function move(id,delta,t){
      const p=at(id)
      p.clone().add(delta).toArray(pos,3*id)
      at(id,wet).add(p).sub(at(id)).toArray(wet,3*id)
      const normal=n.clone().addScaledVector(goal,.118*t/goal.length()).normalize()
      at(id,nor).lerp(normal,blend*.72).normalize().toArray(nor,3*id)
    }
    move(t,offset,1)
    if(bent){
      const arc=at(m).lerp(at(c),.5).sub(root).addScaledVector(d,-.47)
      const bend=offset.clone().multiplyScalar(.47).addScaledVector(arc,-.29*blend).addScaledVector(n,.022*span*blend)
      if(edge){
        // Ease the bend through a single arc. The narrow tip needs
        // a smaller lateral excursion than the broad root.
        const bow=arc.clone().multiplyScalar(.59).addScaledVector(n,.024*span)
          .addScaledVector(grain,.026*span*curl)
        const width=at(r).sub(at(l)).normalize().cross(goal).length()
        bow.clampLength(0,Math.min(.098*goal.length(),.119*width))
        bend.lerp(offset.multiplyScalar(.47).add(bow).sub(arc),edge)
      }
      move(m,bend,.5);move(c,bend,.5)
    }
    count++
  }
  console.log('settled',count,'body locks')
}
