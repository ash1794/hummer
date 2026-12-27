// Distances in rig coordinates. Back height is about 1.1 and Hummer's
// cheek width about .41. Colour never enters a radius calculation.
const {min,max,sqrt}=Math
const smooth=x=>(x=max(0,min(1,x)),x*x*(3-2*x))
const cap=s=>sqrt(max(.0001,1-smooth((s-.934)/.066)**1.6))
export const wetRadius=s=>(.048-.023*s)*cap(s)
// Start broad under the haunch, then narrow gradually. The silver rings
// cross one uninterrupted taper. Outer hairs extend past the last joint.
const shaft=s=>.094-.013*smooth(s/.22)-.003*smooth((s-.21)/.40)-.0218*smooth((s-.683)/.271)
// The longer underside guard hairs hang down from the round tail core.
export const drapeAt=s=>smooth(s/.36)*(1-smooth((s-.715)/.185))
export const restingRadius=s=>shaft(s)*cap(s)
export const tipSweep=s=>sqrt(max(0,1-max(0,(s-.951)/.087)**2))
// The same field groups the resting hair and assigns spring response.
export const plumeTuft=(s,a)=>Math.sin(19*a-23*s)+.59*Math.cos(31*a+18*s)
export const liftAt=s=>(.39+.59*smooth(s*3.75))*(1-.21*smooth((s-.76)*4.25))
// Stiff undercoat moves together at the roots. Longer, loose awns unfurl
// once the guard hairs rise, drawing their ends back along the tail.
export const hairLift=(s,part)=>liftAt(s)*(.046+.042*part)*cap(s-.017)
export function supportRadius(s,dry,alert){
  const pressed=wetRadius(s)
  // Cover the outside of a hanging tuft, including the flare of guard
  // hairs during a roll. The roots have already started to diverge here.
  const normal=(shaft(s)+.014+.011*smooth(s*4.7)+.014*drapeAt(s))*tipSweep(s)
  // A raised lock rooted in the first bend sweeps beneath the next
  // joint as the hindquarters settle. Reserve its arc near the rump.
  const underSweep=.012*(1-smooth(s/.48))
  return pressed+dry*(normal-pressed)+alert*(hairLift(s,1)+underSweep)
}

// Piloerection is a transient event. Tail carriage, gesture and moisture
// are independent. No random puffing while sprinting or sniffing.
export function startle(){
  let lift=0,hang=0
  return function step(dt,alarmed){
    if(!(dt>0))return lift
    if(alarmed)hang=.51
    else hang=max(0,hang-dt)
    const target=hang>0?1:0
    lift+=(target-lift)*(1-Math.exp(-dt*(target?6.9:1.09)))
    if(lift<.0005)lift=0
    return lift
  }
}
