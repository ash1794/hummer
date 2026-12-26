// A 60 Hz display often alternates between 16.6 and 16.7 ms. Give that
// rounding a little room, then divide slower frames into equal slices.
// A faster display gets its actual interval, with no deferred input.
export const stepTime=1/60
const maxStep=.017,maxFrame=4*stepTime,sleep=.25

export function simulationClock(step,display,playing){
  let previous
  function reset(now){previous=now}

  function advance(seconds){
    if(!playing())return false
    const count=Math.ceil(seconds/maxStep)
    const dt=seconds/count
    let view
    for(let i=0;i<count;i++)view=step(dt)
    display(seconds,view)
    return true
  }

  function frame(now){
    if(!Number.isFinite(now)||now<=previous)return false
    const elapsed=(now-previous)/1000
    previous=now
    // Never catch up after sleep or carry a backlog out of a stall.
    return elapsed>0&&elapsed<=sleep&&advance(Math.min(elapsed,maxFrame))
  }

  function simulate(seconds,interval=stepTime){
    if(!Number.isFinite(seconds)||seconds<0||!Number.isFinite(interval)||interval<=0)
      throw new RangeError('Expected a finite duration and a positive frame interval')
    // A deliberate recording may span minutes. Bound each presentation
    // just like a live frame, and preserve the requested final fraction.
    interval=Math.min(interval,maxFrame)
    for(let i=0;i*interval<seconds;i++){
      const dt=Math.min(interval,seconds-i*interval)
      if((i&&dt<1e-12)||!advance(dt))break
    }
  }
  return {reset,frame,simulate}
}
