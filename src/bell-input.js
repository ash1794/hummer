import {actions} from './actions.js'

// Pay attention once the move reads on screen. Starting and cancelling a pose,
// standing around, or walking off a kerb should never recruit a class.
export function bellMoves(){
  let last='',previous=0,seen=false,flight=''
  return function detect(dt,action,age,m){
    if(!(dt>0))return ''
    if(action!==last||age<previous)seen=false
    last=action
    previous=age
    if(m.swimPhase||m.events.includes('miss')){
      flight=''
      return ''
    }
    // A ground pounce takes off in the input handler, before frame() clears
    // the event list. A jump, on the other hand, has an explicit gather.
    if(action==='pounce'&&!seen&&m.jumping){
      flight='pounce'
      seen=true
    }else if(m.events.includes('takeoff'))flight='landing'
    if(m.events.includes('land')){
      const landed=flight
      flight=''
      if(landed)return landed
    }
    if(!m.jumping&&!m.jump)flight=''
    const at=action==='roll'?1.13:actions[action]?.scoreAt
    if(!seen&&age>=at){
      seen=true
      return action
    }
    return ''
  }
}
