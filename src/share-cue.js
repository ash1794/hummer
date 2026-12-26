// An invitation only. Creating a card, opening a share sheet and writing
// to the clipboard each require their own explicit player action.
export function shareCue(cue,panel,canIdle){
  const delay=30000
  let timer,screen='',lastInput=0
  function clear(){
    clearTimeout(timer)
    timer=0
    cue.hidden=true
  }
  function check(){
    timer=0
    if(document.hidden)return
    const remaining=delay-(performance.now()-lastInput)
    if(remaining>0){timer=setTimeout(check,remaining+1);return}
    if(screen==='pause'){
      const button=panel.querySelector('[data-command=card]')
      if(button){
        button.querySelector('span').textContent='Share your run'
        button.classList.add('prompted')
      }
    }else if(screen==='game'){
      if(canIdle())cue.hidden=false
      else timer=setTimeout(check,900)
    }
  }
  function reset(next){
    clear()
    screen=next
    if(!document.hidden&&(screen==='game'||screen==='pause')){
      lastInput=performance.now()
      timer=setTimeout(check,delay+1)
    }
  }
  function activity(event){
    if(screen!=='game'||event.key==='Tab'||event.key==='Shift'||event.type==='pointermove'&&!event.buttons)return
    // Keep the button present through activation. Movement keys still
    // dismiss it immediately when it has keyboard focus.
    const activate=event.key==='Enter'||event.key===' '||event.type.startsWith('pointer')
    if(activate&&event.target instanceof Node&&cue.contains(event.target))return
    // Holding a key or stick does not start a fresh timer every frame.
    lastInput=performance.now()
    if(!timer)reset(screen)
  }
  for(const name of ['keydown','keyup','pointerdown','pointerup','pointermove','wheel'])
    window.addEventListener(name,activity,{capture:true,passive:true})
  document.addEventListener('visibilitychange',()=>reset(screen))
  return reset
}
