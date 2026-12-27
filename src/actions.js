// Authored actions only. Jump, climb and swim are motor states. All times
// are seconds from the start of a pose. A score and a friend's response
// can happen on different frames. A pounce scores on landing.
export const washPasses=4, sideWashDuration=8
export const perchApproach=1.96, perchedDuration=12.87
export const perchDuration=perchApproach+perchedDuration
const washDuration=7.25, stretchDuration=8.8

// Menu order is independent of the numbers used by the room relay.
// A quiet hint is introduced after that many invitations. An idle entry
// is permission to use the action in Hummer's autonomous rest sequence.
export const actions=Object.freeze({
  meow:{wire:1,key:'E',label:'Meow',duration:1.2,scoreAt:.35,inviteAt:.55,
    mobile:true,greetingDelay:.58},
  purr:{wire:2,key:'P',label:'Purr',duration:4.3,scoreAt:1.02,inviteAt:1.12},
  pounce:{wire:3,key:'F',label:'Pounce',duration:.56,inviteAt:0,mobile:true},
  nap:{wire:4,key:'Z',label:'Nap',duration:Infinity,scoreAt:1.26,inviteAt:1.35,
    rest:true,idle:{after:23.9,next:'stretch'}},
  roll:{wire:5,key:'R',label:'Lounge',duration:5.4,scoreAt:2.13,inviteAt:1.06,keepOnRepeat:true},
  groom:{wire:6,key:'G',label:'Groom',toggle:true,duration:washDuration,scoreAt:2.01,hintAfter:2,
    idle:{after:washPasses*washDuration+sideWashDuration,next:'loaf'}},
  stretch:{wire:7,key:'T',label:'Stretch',duration:stretchDuration,scoreAt:3.25,hintAfter:3,
    idle:{after:stretchDuration,next:''}},
  sit:{wire:8,key:'C',label:'Sit',duration:Infinity,scoreAt:.79,hintAfter:1,
    idle:{after:4.33,next:'groom'}},
  loaf:{wire:9,key:'L',label:'Sphinx',duration:Infinity,scoreAt:1.12,hintAfter:4,
    rest:true,idle:{after:6.3,perched:perchDuration,next:'nap'}}
})

const byKey=new Map(),wire=[''],quiet=[]
for(const [id,move] of Object.entries(actions)){
  byKey.set(move.key,id)
  wire[move.wire]=id
  if(move.hintAfter)quiet[move.hintAfter-1]=id
  if(move.idle)Object.freeze(move.idle)
  Object.freeze(move)
}
export const wireActions=Object.freeze(wire)
export const quietMoves=Object.freeze(quiet)
export const actionForKey=key=>byKey.get(key)

// The shortcut bar uses the action ID even when a hint has a custom label.
export function actionHint(id,label=actions[id].label){
  return {hintAction:id,hint:actions[id].key+' · '+label}
}

// Only a carried invitation can override a repeat. A held pose toggles,
// a lounge finishes, and a greeting gets time to reach its response frame.
// Decide before changing the rig, spending a call or starting a score.
export function requestAction(current,next,age,{retry=false,blocked=false,greeting=false}={}){
  if(!Object.hasOwn(actions,next))return 'reject'
  const move=actions[next],repeat=current===next&&!retry
  if(repeat&&move.keepOnRepeat)return 'keep'
  if(repeat&&(move.toggle||move.duration===Infinity))return 'stop'
  if(blocked)return 'reject'
  if(repeat&&greeting&&age<move.greetingDelay)return 'keep'
  return 'start'
}

export function interrupted(action,moving,motor){
  return !!action&&(!!motor.swimPhase||((moving||!!motor.jumping)&&!actions[action].mobile))
}

// The empty action returns control to the ordinary idle scheduler.
export function advanceIdle(action,age,perched){
  const idle=actions[action]?.idle
  if(!idle)return ''
  const duration=perched&&idle.perched?idle.perched:idle.after
  return age>duration?idle.next:action
}
