// Hummer's side wash. Anonymous 2D landmarks and the fit are in
// model/fit-side-wash.py. Each pair is [frame, value] at 30 Hz.
// BEGIN FIT
const curves = {
  noseX: [0,614,4,625,11,614,16,610,19,613,23,634,30,665,38,629,44,619,54,655,63,602,71,579,
    79,554,89,564,98,561,100,575,103,601,106,627,109,633,113,619,116,619,123,646,133,665,153,665,
    158,616,160,594,164,572,168,585,173,592,175,603,178,636,184,677,191,643,198,621,213,624,220,616,
    239,618],
  noseY: [0,349,5,344,9,358,11,359,18,333,21,343,26,348,33,369,38,344,40,330,41,325,43,326,
    45,338,48,352,51,352,56,366,60,369,63,376,68,407,71,429,73,434,76,433,78,436,81,451,
    83,467,88,492,93,501,99,518,105,548,109,563,116,546,120,527,128,505,131,499,153,497,159,519,
    169,536,174,540,181,563,184,558,188,550,190,541,194,514,201,488,208,482,218,488,239,486],
  shoulderX: [0,760,3,764,8,766,20,762,33,769,44,764,54,768,59,766,70,741,84,720,93,695,103,689,
    109,690,114,696,120,698,136,708,158,709,166,704,173,710,181,713,189,725,196,722,210,724,220,720,
    239,723],
  backY: [0,416,16,416,31,413,46,414,63,412,73,415,84,415,93,416,108,409,131,406,141,404,170,405,
    185,402,211,406,219,408,233,407,239,405],
  whiteY: [0,550,1,560,3,577,8,596,15,573,18,562,20,564,24,599,26,618,28,630,30,633,36,629,
    39,619,44,584,46,589,48,606,51,628,55,635,61,636,65,640,81,634,90,641,99,642,106,645,
    141,643,161,645,239,644],
  stripedX: [0,714,1,718,4,727,8,734,18,721,23,725,31,752,40,744,45,736,49,746,58,758,68,744,
    70,761,71,785,73,823,74,827,79,819,83,822,90,817,103,816,153,819,239,816],
  stripedY: [0,454,1,459,3,468,8,480,16,466,18,462,21,465,26,488,31,518,35,513,46,503,49,513,
    56,535,61,533,65,525,68,526,71,515,76,528,99,541,239,539],
  tongue: [0,5,3,13,4,14,6,18,8,5,10,0,11,0,14,11,18,23,20,17,21,13,23,12,
    25,16,29,22,31,2,33,0,36,0,38,13,41,27,44,24,45,20,48,13,50,17,54,21,
    55,9,56,1,58,0,61,0,63,10,65,16,66,16,68,8,70,0,73,0,76,4,78,3,
    79,0,84,0,86,6,88,0,90,0,105,0,163,0,164,0,178,0,179,3,184,12,185,15,
    186,8,188,0,239,0],
  jaw: [0,0,191,0,196,5,198,9,204,13,211,8,218,0,239,0],
  lid: [0,10,11,9,19,10,23,4,29,1,36,5,41,10,45,9,48,5,53,4,59,5,65,5,
    70,8,85,7,89,9,116,9,126,4,153,4,163,9,179,9,185,6,194,4,199,2,231,2,
    236,3,239,6],
}
// END FIT

export {sideWashDuration} from './actions.js'

const clamp = x => Math.max(0, Math.min(1, x))
function ramp(x, a, b) {
  const u = clamp((x-a)/(b-a))
  return u*u*(3-2*u)
}

function slope(keys, i) {
  if (i === 0 || i+2 >= keys.length) return 0
  const a = (keys[i+1]-keys[i-1])/(keys[i]-keys[i-2])
  const b = (keys[i+3]-keys[i+1])/(keys[i+2]-keys[i])
  return a*b > 0 ? 2*a*b/(a+b) : 0
}

function value(keys, f) {
  let low = 0, high = keys.length/2-1
  while (high-low > 1) {
    const mid = (low+high) >> 1
    if (keys[2*mid] < f) low = mid
    else high = mid
  }
  const i = low*2, h = keys[i+2]-keys[i], u = clamp((f-keys[i])/h)
  return keys[i+1]+(keys[i+3]-keys[i+1])*u*u*(3-2*u)
    + h*u*(1-u)*((1-u)*slope(keys,i)-u*slope(keys,i+2))
}

// Each pull develops along the fur. Don't invent a repeating lick under
// the muzzle where the recording doesn't show whether contact continues.
const pulls = []
for (let i = 0, start = 0; i < curves.tongue.length; i += 2) {
  if (curves.tongue[i+1] !== 0) continue
  if (i && curves.tongue[i-1] > 0) pulls.push(start,curves.tongue[i])
  start = curves.tongue[i]
}

// Seconds in, unit weights out. The caller controls the blend into and
// out of the recline, and mirrors the pose for the other side. At t=0
// Hummer is already washing. At the end he holds the two-paw brace.
export function sideWashAt(t, out = {}) {
  const f = Math.max(0,Math.min(239,t*30))
  const x = value(curves.noseX,f), y = value(curves.noseY,f)
  const shoulder = value(curves.shoulderX,f)
  out.plant = clamp((value(curves.whiteY,f)-549)/96)
  out.brace = clamp((value(curves.stripedX,f)-714)/105)
  out.sleeve = clamp((value(curves.stripedY,f)-454)/88)
  out.shoulder = clamp((768-shoulder)/80)
  const lift = clamp((416-value(curves.backY,f))/12)
  out.recline = 1-.51*out.shoulder-.28*lift-.21*ramp(out.brace,.53,.98)

  out.tongue = clamp(value(curves.tongue,f)/27)
  out.jaw = Math.max(out.tongue,clamp(value(curves.jaw,f)/27))
  out.blink = clamp(value(curves.lid,f)/10)
  out.stroke = 0
  for (let i = 0; i < pulls.length; i += 2) {
    const start = pulls[i], end = pulls[i+1]
    if (f >= start && f <= end) {
      out.stroke = out.tongue*ramp(f,start,end-1)
      break
    }
  }
  out.nod = .34*out.tongue+.66*out.stroke

  // Retargeting weights are animation choices. Relative nose travel
  // includes the shoulder transfer and the final turn toward the viewer.
  // Subtract both before adding short, independent lick nods in the rig.
  const transfer = ramp(f,60,111), look = ramp(f,185,199)
  out.flank = clamp((shoulder-x-40-65*look)/134)
  out.bow = clamp((y-324-143*transfer)/99-.19*out.nod)
  return out
}
