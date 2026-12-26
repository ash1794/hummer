// One request can get a call, an ear turned back, or a short protest.
// The greeting used to make a friend always takes precedence.
export const callReply=Object.freeze({cooldown:-2,ignored:-1,protest:9})
export function temperament(random=Math.random) {
  let bag=[],last=-1,askedAt=-100,requests=0,reliefUntil=-1,ignored=false
  function refill(){
    bag=[2,3,4,5,6,7,8]
    for(let i=bag.length-1;i>0;i--){
      let j=Math.floor(random()*(i+1))
      ;[bag[i],bag[j]]=[bag[j],bag[i]]
    }
    if(bag.at(-1)===last)bag.unshift(bag.pop())
  }
  return function answer(now,greeting=false,sleepy=false){
    const gap=now-askedAt
    if(gap<.32&&!greeting)return callReply.cooldown
    requests=gap>3.1?1:requests+1
    askedAt=now
    if(!greeting&&now>reliefUntil&&!ignored){
      if(requests>5 || (requests>=4&&random()<.35)){
        reliefUntil=now+5
        requests=0
        return callReply.protest
      }
      if(requests>1&&random()<(sleepy?.47:.13)){
        ignored=true
        return callReply.ignored
      }
    }
    ignored=false
    if(!bag.length)refill()
    if(greeting&&bag.at(-1)===8)bag.unshift(bag.pop())
    last=bag.pop()
    return last
  }
}

const lengths=[.9,1,.585,.625,.954,.65,.906,1.083,.97,.648]
const softness=[.86,1,.85,.88,1,.73,.74,.94,.095,1]
const ramp=t=>(t=Math.min(1,Math.max(0,t)),t*t*(3-2*t))
export function articulationAt(sample,age) {
  const i=sample??0
  const call=ramp(age/(i===callReply.protest?.093:.119))*ramp((lengths[i]-age)/.207)
  const pause=i===6?ramp((age-.415)/.115)*(1-ramp((age-.631)/.109)):0
  return softness[i]*call*(1-.986*pause)
}
