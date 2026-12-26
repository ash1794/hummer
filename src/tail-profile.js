// Distances in rig coordinates. Back height is about 1.1 and Hummer's
// cheek width about .41. Colour never enters a radius calculation.
const {min,max,sqrt}=Math
const smooth=x=>(x=max(0,min(1,x)),x*x*(3-2*x))
const cap=s=>sqrt(max(.0001,1-smooth((s-.934)/.066)**1.6))
export const wetRadius=s=>(.048-.023*s)*cap(s)
export const restingRadius=s=>(.071+.004*smooth(s*4.1)-.022*smooth((s-.5)/.49))*cap(s)
export const tipSweep=s=>cap(s-.022)
export const liftAt=s=>(.39+.59*smooth(s*3.75))*(1-.21*smooth((s-.76)*4.25))
// Stiff undercoat moves together at the roots. Longer, loose awns unfurl
// once the guard hairs rise, drawing their ends back along the tail.
export const hairLift=(s,part)=>liftAt(s)*(.046+.042*part)*cap(s-.017)
export function supportRadius(s,dry,alert){
  const pressed=wetRadius(s)
  const normal=(.089+.008*smooth(s*3.8)-.02*smooth((s-.56)/.45))*cap(s-.032)
  return pressed+dry*(normal-pressed)+alert*hairLift(s,.9)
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
