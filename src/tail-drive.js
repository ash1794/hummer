import {CatmullRomCurve3,Vector3 as V,Matrix4} from 'three'
import {loosePlume} from './plume.js'
import {tailContact} from './tail-contact.js'
import {sitDirection} from './sit.js'
import {startle,supportRadius} from './tail-profile.js'

const {min,max,abs,sin,cos,sqrt,exp}=Math
const clamp=x=>max(0,min(1,x))
const smooth=x=>(x=clamp(x),x*x*(3-2*x))
const limit=(x,n)=>max(-n,min(n,x))
const up=new V(0,1,0)

// The body supplies the pose and the load on the pelvis. Every cat owns
// its own chain, spring history, obstacle probe and patch of loose hair.
export function tailDrive({hero,root,mesh,tail,length,perch,dryRadius}){
  const count=tail.length-1,end=new V(),collision=tailContact(length,count)
  const lift=startle(),plume=hero?loosePlume(mesh,tail,length):null
  let initialized=false,impact=3,previous=''
  // Desired tangent directions are sampled at equal arc length. A separate
  // spring drives each link and responds more slowly near the plume's end.
  const path=points=>{
    const samples=new CatmullRomCurve3(points.map(p=>new V(...p))).getSpacedPoints(count)
    return samples.slice(1).map((p,i)=>p.clone().sub(samples[i]).normalize())
  }
  const upright=path([[0,0,0],[.12,.012,-.229],[.38,.127,-.527],[.54,.424,-.68],[.613,.711,-.692],[.787,.848,-.66],[1.026,.796,-.54]])
  const lowPlume=path([[0,0,0],[.036,-.116,-.186],[.139,-.342,-.372],[.303,-.518,-.567],[.547,-.61,-.775],[.821,-.606,-.976]])
  const sweepAside=path([[0,0,0],[-.013,-.094,-.244],[-.044,-.337,-.384],[-.219,-.569,-.526],[-.534,-.643,-.658],[-.836,-.629,-.743]])
  const lazy=path([[0,0,0],[.211,-.053,-.232],[.424,-.279,-.471],[.704,-.475,-.655],[1.03,-.536,-.763],[1.238,-.417,-.835]])
  const tall=path([[0,0,0],[.213,.121,-.173],[.47,.502,-.197],[.573,.843,-.204],[.785,1.16,-.19],[1.034,1.223,-.052],[1.157,1.074,.012]])
  const balance=path([[0,0,0],[-.077,-.172,-.235],[-.053,-.473,-.451],[.095,-.781,-.566],[.304,-1.12,-.631],[.47,-1.24,-.575]])
  const trail=path([[0,0,0],[.03,-.123,-.328],[.141,-.294,-.69],[.334,-.313,-1.178],[.523,-.108,-1.473]])
  const curl=path([[0,0,0],[.24,-.138,-.171],[.486,-.176,-.057],[.538,-.17,.356],[.496,-.17,.743],[.309,-.166,1.078]])
  const wrapped=path([[0,0,0],[.17,-.082,-.27],[.482,-.115,-.232],[.579,-.12,.097],[.492,-.12,.452],[.346,-.114,.661]])
  const reclined=path([[0,0,0],[.09,-.078,-.19],[.338,-.143,-.289],[.704,-.17,-.323],[.984,-.141,-.125],[1.087,-.142,.213]])
  const rest=path([[0,0,0],[.287,-.125,-.163],[.525,-.159,.077],[.491,-.166,.449],[.512,-.163,.91],[.446,-.163,1.216]])
  const stretch=path([[0,0,0],[.07,-.048,-.232],[.16,-.33,-.548],[.37,-.528,-.88],[.48,-.61,-1.173],[.42,-.575,-1.42]])
  const velocity=upright.map(()=>new V()), tangents=upright.map(p=>p.clone())
  const axis=new V(), radial=new V(), other=new V(), goal=new V(), matrix=new Matrix4()

  function orient(i){
    if(i>0&&i<count)axis.add(end.subVectors(tail[i].position,tail[i-1].position).normalize()).normalize()
    if(abs(radial.dot(axis))>.998) radial.set(1,0,0)
    radial.addScaledVector(axis,-radial.dot(axis)).normalize()
    other.crossVectors(radial,axis).normalize()
    tail[i].quaternion.setFromRotationMatrix(matrix.makeBasis(other,radial,axis))
  }

  // In profile the low plume meets a flat floor as the haunches drop.
  // Spread that corner over the three links a guard hair can span on
  // either side. Retain each bearing and length, lifting only above the
  // supported curve with a little room for the tips as the coat turns.
  const heights=hero?new Float64Array(count+1):null
  function roundContact(amount){
    for(let i=0;i<=count;i++)heights[i]=tail[i].position.y
    const step=length/count
    radial.copy(up)
    goal.copy(tail[0].position)
    for(let j=1;j<=count;j++){
      const start=tail[j-1].position,tip=tail[j].position
      let y=heights[j]
      if(j>=3&&j<=count-3){
        let sum=0
        for(let d=-3;d<=3;d++)sum+=heights[j+d]*(4-abs(d))
        y+=amount*max(0,sum/16+.001-y)
      }
      const rise=limit(y-start.y,step)
      axis.subVectors(tip,goal).setY(0).setLength(sqrt(step*step-rise*rise))
      axis.y=rise
      goal.copy(tip)
      tip.copy(start).add(axis)
      axis.normalize()
      orient(j-1)
    }
    orient(count)
  }

  function update({t,dt,pose,hip,torso,curve,lastTurn,bearing,yawSpeed,running,crouch,jump,flying,roll,
    airborneWeight,stalk,curiosity,tracking,call,purr,protest,refuse,replyAge,fitting,u,sitCue,
    idle,floor,reach,press,vy,mode,sit,nap,loaf,recline,wading,suspension,gait,beat,
    perched,swimming,theta,fur,uncurl}){
    const steps=max(1,Math.ceil(dt*80)), springDt=dt/steps
    const yaw=lastTurn*.69+.212*curve
    const trailYaw=bearing*limit(yawSpeed,11)*dt
    const studioRest=clamp(pose?.profileTail||0),seating=fitting&&studioRest
    // Release the rear view's sideways pose before curling around the flank.
    const aside=clamp(pose?.restAside||0)*(seating?1-smooth(sit/.42):1)
    const arc=seating?smooth((sit-.39)/.33):0
    const trailAmount=max(smooth(running*1.59),.91*crouch,jump,flying,roll,airborneWeight,stalk?.trail||0)
    const perky=clamp(.24*curiosity+.51*tracking+.43*call+.52*purr)
    const calm=1-max(tracking,purr,call,running,protest)
    const lounge=hero?(.77+.22*cos(.521*t+.69*sin(.719*t)))*clamp(calm):
      (.17+.83*max(0,cos(t*.431-1.49))**4)*(1-tracking)*(1-purr)
    const tipFlick=max(0,cos(t*2.813-.69+.86*sin(.78*t)))**12
    const tailStudy=fitting?smooth(u/.32)*(1-sitCue.wrap)*idle*floor*(1-roll)*(1-studioRest):0
    const stretchLift=reach*(.34+.66*press)
    const flyingLift=airborneWeight*limit(-vy*.077,.61)
    const inFlight=airborneWeight&&mode!=='gather'&&mode!=='land'
    const alert=hero?lift(dt,protest>.09||mode==='slip'):0
    // The first link is buried in the saddle. Ease out of the pelvis
    // tangent before the flexible half of the tail changes direction.
    const standing=hero?1-max(sit,nap,loaf,recline,roll):0
    tail[0].position.set(0,.066+.048*standing,-(.223-.038*standing)*torso.scale.z)
      .applyQuaternion(torso.quaternion).add(hip)
    // A single overshoot on impact travels down the chain. The crest
    // transition and a steady walk must never retrigger it.
    if(mode==='land'&&previous!=='land'&&previous!=='crest'&&previous)impact=0
    impact=min(3,impact+dt)
    // The flank stays settled while the side wash trades a sit for a loaf.
    const settled=max(.82*sit+.98*nap+.91*loaf,.86*recline)
    const floorRest=hero?(1-recline)*(1-perched):0,fold=sit+nap+loaf
    const resting=floorRest*smooth((fold-.21)/.78)
    const drape=resting*(.03+.11*fur)*(1-alert)*(1-tailStudy)
    // A pressed hair can carry its root radius three links down the taper.
    // Reserve that half millimetre as the tail sweeps across the floor.
    const margin=(.005+.012*(1-fur))*roll+.0025*floorRest*smooth(fold*4)
    const avoid=!wading&&collision.begin(pose?.terrain,root,mesh,settled,dt)
    // Unwind the curl from the saddle outwards. Reversing all the
    // links at once whips the black tip past the shoulder.
    const unwrap=uncurl?1-smooth((uncurl-.32)/.36):0
    let touched=false
    radial.copy(up)
    for (let i=0;i<=count;i++) {
      if (i<count) {
        const s=(i+.5)/count
        const target=goal.copy(upright[i]).lerp(tall[i],perky).lerp(lazy[i],lounge)
          .lerp(lowPlume[i],studioRest).lerp(sweepAside[i],aside).lerp(trail[i],trailAmount).lerp(balance[i],suspension)
          .lerp(curl[i],sit).lerp(rest[i],nap).lerp(wrapped[i],loaf).lerp(stretch[i],reach)
        if(recline)target.lerp(reclined[i],smooth(recline*1.78))
        const swish=(.29*purr+.172*tracking+.17*reach+.52*suspension)*sin(4.47*t-4.18*s)
        // While the tail curls along his flank, let a swat carry it
        // outwards and the springs bring it back clear of his ribs.
        const lash=sin(11.63*replyAge-3.02*s)
        target.x+=swish+.56*tipFlick*s**4*sin(t*16-6*s)
          +(protest*1.56+refuse*.97)*(lash-resting*min(0,lash))*s**1.4
        target.y+=protest*(.74-.32*s)+.34*stretchLift*s+.187*purr*sin(t*3.93-6*s)+flyingLift*s
        target.z+=purr*.17*sin(t*2.7-4*s)+.22*tracking*s**4*cos(t*6.1)
        target.x+=gait*((.123+.146*s)*sin(t*2.32-3.8*s)+.058*sin(t*4.59-1.43*s)+yaw*s)+.341*curve*(1-s)
          +(nap+sit+loaf)*.24*sin(t*3.31-5*s)*s**5
        target.y+=gait*(.065*cos(t*2.193-4*s)+.094*sin(beat-3*s)*running+.188*jump-.077*flying)
        target.z+=.154*gait*sin(t*2.216-2*s)*(1-trailAmount)
        target.lerp(lowPlume[i],studioRest*(1-aside)*.85*gait*(1-trailAmount)).lerp(sweepAside[i],aside*.85*gait*(1-trailAmount))
        // The plume follows his hips onto the grass. Leave just the
        // taper free to drift, with the black tip arriving last.
        if(roll){
          target.lerp(trail[i],roll)
          target.y+=roll*(.055*sin(t*2.3-4*s)*s**5-.084-.428*smooth((s-.628)/.295))
        }
        if(perched)perch.plume(target,s)
        // As the tip turns forward, keep a flick from folding it back
        // through the plume. Let the settled tip move freely again.
        if(arc&&s>.46&&sit<.9)
          target.x+=arc*smooth((.9-sit)/.18)*max(0,.27-1.25*abs(target.z)-target.x)
        if(tailStudy>0){
          sitDirection(sitCue,s,end)
          if(arc){
            // The recorded sweep and the studio curl can point in opposite
            // directions. Travel around the outside of the haunch on a
            // continuous bearing, keeping the measured rise and fall.
            const x=target.x,z=target.z
            const curlAngle=Math.atan2(z,x),back=Math.atan2(min(end.z,-.66),end.x)
            const angle=curlAngle+tailStudy*(2-tailStudy)*(back-curlAngle)
            const span=Math.hypot(x,z)*(1-tailStudy)+Math.hypot(end.x,end.z)*tailStudy
            target.lerp(end,tailStudy)
            target.x+=arc*(span*cos(angle)-target.x)
            target.z+=arc*(span*sin(angle)-target.z)
          }else target.lerp(end,tailStudy)
        }
        if(hero){
          const offAxis=standing*gait*(1-airborneWeight)*(1-studioRest)*(1-aside)*running
          const seconds=impact-.19*s
          const recoil=seconds>0?sin(9.33*seconds)*exp(-3.4*seconds):0
          target.x+=offAxis*(.132*sin(1.75*t-3.1*s)+.088*cos(3.27*t-s))*s
          target.y+=offAxis*(.082+.34*smooth((s-.706)*3.39)*cos(2.29*t-.52*s))+.64*standing*s*recoil
          target.z-=(.26+.29*running)*standing*(1-smooth(s*4.7))
        }
        // Gravity loads the first few joints when he lies down. The
        // curve can still flick sideways and the tip follows a ledge.
        target.y-=resting*(.18+.12*(1-fur))*(1-smooth(s*2.5))
        // Follow the thinning coat down after the seated sweep. Ease the
        // bend out before the last joints so the black tip can still flick.
        target.y-=drape*smooth((s-.5)/.23)*(1-smooth((s-.81)/.15))
        target.normalize()
        const radius=hero?supportRadius(s,fur,alert*fur*fur)+plume.clearance(i,dt)+margin:dryRadius(s)
        if(swimming){
          target.lerp(end.set(.135*sin(2.89*t-5*s),.044-.162*s,-1).normalize(),swimming)
        }
        if(avoid)collision.prepare(tail[i].position,target,radius)
        const link=tangents[i],vel=velocity[i]
        if(!initialized) link.copy(target)
        else {
          // Retain more of the old world heading towards the lighter tip.
          // The base follows the pelvis and the existing spring brings the
          // rest of the plume around after the hind feet catch up.
          if(trailYaw){
            const angle=-trailYaw*(.21+.52*s)
            link.applyAxisAngle(up,angle)
            vel.applyAxisAngle(up,angle)
          }
          const freq=(34-22*s)*(1-unwrap*(.4+.18*s))
          for(let step=0;step<steps;step++) {
            vel.addScaledVector(axis.subVectors(target,link),freq*freq*springDt)
            vel.multiplyScalar(1/(1+1.52*freq*springDt))
            link.addScaledVector(vel,springDt).normalize()
          }
        }
        const start=tail[i].position,tip=tail[i+1].position
        tip.copy(start).addScaledVector(link,length/count)
        const floorDelta=radius-(start.x*sin(theta)+start.y*cos(theta)+mesh.position.y)
        const vertical=link.x*sin(theta)+link.y*cos(theta)
        if(avoid)collision.fit(start,axis.copy(link),tip,radius)
        else if(!wading && !inFlight && floorDelta>vertical*length/count) {
          touched=true
          // Preserve link length on contact, even while the body rolls.
          const rise=min(1,floorDelta*count/length)
          const slide=sqrt(max(0,1-rise*rise)/max(1e-6,1-vertical*vertical))
          axis.copy(link).multiplyScalar(slide)
          axis.x+=(rise-slide*vertical)*sin(theta)
          axis.y+=(rise-slide*vertical)*cos(theta)
          tip.copy(start).addScaledVector(axis,length/count)
        }
        axis.subVectors(tip,start).normalize()
      }
      orient(i)
    }
    plume?.update(root,dt,alert)
    // Let the springs read the original support so this adjustment
    // cannot propagate into the wash or a subsequent rise.
    if(touched&&studioRest&&fitting&&!roll&&sit<.99&&sitCue.wrap<1)
      roundContact(studioRest*(1-sitCue.wrap)*smooth((.99-sit)/.06))
    previous=mode
    initialized=true
  }
  return {update,setFur:f=>plume?.setFur(f)}
}
