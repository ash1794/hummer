import {clamp} from './layout.js'

// Keep the same physical drag response on small and large phone layouts.
// The inner range belongs to measured steps. A long push blends continuously
// from trot to sprint. Unlike a hard threshold, it can be feathered on turns.
export function stickPace(distance,width){
  const travel=clamp(width*.54,60,74)
  const trot=clamp(width*.30,27,42)
  const push=trot+5
  const walk=clamp((distance-4)/(trot-4),0,1)
  const outer=clamp((distance-push)/(travel-push),0,1)
  return {stride:walk*(.28+.72*walk*walk),run:outer*outer*(3-2*outer)}
}

// A pointer can disappear while the browser is delivering pointerdown.
// Only claim it after capture succeeds.
function capture(element,id){
  try{element.setPointerCapture(id);return true}
  catch{return false}
}

// Start the gather on contact, including on the context-sensitive buttons.
// Keep ownership until release even if the same button now offers a pose.
export function bindLeap(button,canJump,game){
  let owner=null,consume=false
  button.addEventListener('pointerdown',e=>{
    if(owner!==null||e.button!==0)return
    consume=false
    if(!canJump())return
    e.preventDefault()
    consume=true
    if(!capture(button,e.pointerId))return
    owner=e.pointerId
    game()?.jump(true)
  })
  function end(e){
    if(e.pointerId!==owner)return
    owner=null
    game()?.releaseJump()
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,end)
  button.addEventListener('click',e=>{
    if(consume&&e.detail!==0){
      consume=false
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  },true)
  // Still suppress the original click if it arrives after a pause.
  return ()=>{owner=null}
}

// Camera fingers belong to the canvas. A second thumb can stay on the
// stick or press jump without becoming part of an orbit or pinch.
export function createControls({canvas,pad,leap,active,playing}){
  const stick=pad.querySelector('div')
  const held=new Set(), pointers=new Map()
  const moveKeys=['KeyW','KeyA','KeyS','KeyD','ArrowRight','ArrowLeft','ArrowUp','ArrowDown','ShiftLeft','ShiftRight']
  const orbitKeys=['KeyU','KeyH','KeyJ','KeyK']
  const down=key=>held.has(key)
  let right=0,forward=0,running=false
  let pointer=null,baseX=0,baseY=0,radius=0
  let padX=0,padY=0,boost=0,diameter=0
  let looking=0,previous=0

  function move(){
    const game=active()
    if(!game||!playing())return
    const x=padX+(down('KeyD')||down('ArrowRight'))-(down('KeyA')||down('ArrowLeft'))
    const y=padY+(down('KeyW')||down('ArrowUp'))-(down('KeyS')||down('ArrowDown'))
    const length=Math.max(1,Math.hypot(x,y))
    const run=down('ShiftLeft')||down('ShiftRight')?true:pointer!==null?boost:false
    if(x/length===right&&y/length===forward&&running===run)return
    right=x/length
    forward=y/length
    running=run
    game.input(right,forward,running)
  }

  function orbit(t){
    const game=active()
    looking=0
    if(!game||!orbitKeys.some(down))return
    const dt=clamp(t-previous,0,45)
    previous=t
    game.drag((down('KeyK')-down('KeyH'))*dt*.335,(down('KeyJ')-down('KeyU'))*dt*.31)
    looking=requestAnimationFrame(orbit)
  }
  function key(code,repeat){
    const arrows=!playing()&&code.startsWith('Arrow')
    const direction=arrows?{ArrowLeft:'KeyH',ArrowRight:'KeyK',ArrowUp:'KeyU',ArrowDown:'KeyJ'}[code]:code
    if(orbitKeys.includes(direction)){
      if(repeat)return true
      held.add(direction)
      if(!looking){
        previous=performance.now()-12
        orbit(previous+12)
      }
    }else if(playing()&&moveKeys.includes(code)){
      // Only a new press can resume motion after a prompt or pause.
      if(repeat)return true
      held.add(code)
      move()
    }else return false
    return true
  }
  window.addEventListener('keyup',event=>{
    const code=event.code
    if(code==='Space')active()?.releaseJump()
    if(!playing()&&code.startsWith('Arrow')){
      held.delete({ArrowLeft:'KeyH',ArrowRight:'KeyK',ArrowUp:'KeyU',ArrowDown:'KeyJ'}[code])
    }
    if(held.delete(code))move()
  })

  function padDrag(event){
    if(event.pointerId!==pointer)return
    const dx=event.clientX-baseX,dy=event.clientY-baseY
    const distance=Math.hypot(dx,dy)
    const {stride,run}=stickPace(distance,diameter)
    padX=stride*dx/(distance||1)
    padY=-stride*dy/(distance||1)
    boost=run
    pad.classList.toggle('sprint',run>.12)
    const offset=Math.min(1,radius*(.82+.18*run)/(distance||1))
    stick.style.transform='translate('+dx*offset+'px,'+dy*offset+'px)'
    move()
  }
  function releasePad(){
    pointer=null
    padX=padY=0
    boost=0
    pad.classList.remove('sprint','held')
    stick.style.transform=''
    move()
  }
  pad.addEventListener('pointerdown',event=>{
    if(!active()||!playing()||pointer!==null||event.button!==0)return
    event.preventDefault()
    const box=pad.getBoundingClientRect()
    if(!capture(pad,event.pointerId))return
    pointer=event.pointerId
    diameter=box.width
    const cx=box.x+diameter*.5,cy=box.y+diameter*.5
    // A thumb rarely lands on the exact centre. Let a press within the
    // knob settle before moving, while keeping the outer arrows tappable.
    const slip=Math.min(diameter*.18,18)
    baseX=cx+clamp(event.clientX-cx,-slip,slip)
    baseY=cy+clamp(event.clientY-cy,-slip,slip)
    radius=diameter*.36
    pad.classList.add('held')
    padDrag(event)
  })
  pad.addEventListener('pointermove',padDrag)
  const jumpResets=[]
  function bindJump(button,canJump){
    jumpResets.push(bindLeap(button,()=>!!active()&&canJump(),active))
  }
  bindJump(leap,playing)
  leap.addEventListener('click',event=>{
    if(playing()&&event.detail===0)active()?.jump(false)
  })

  function span(){
    const [a,b]=pointers.values()
    return Math.hypot(a.x-b.x,a.y-b.y)
  }
  canvas.addEventListener('pointerdown',event=>{
    if(!active()||event.button!==0||pointers.size>=2)return
    event.preventDefault()
    canvas.focus({preventScroll:true})
    if(!capture(canvas,event.pointerId))return
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY})
  })
  canvas.addEventListener('pointermove',event=>{
    const p=pointers.get(event.pointerId),game=active()
    if(!p||!game)return
    const size=pointers.size===2?span():0
    const dx=event.clientX-p.x,dy=event.clientY-p.y
    p.x=event.clientX
    p.y=event.clientY
    if(pointers.size===1)game.drag(dx,dy)
    else if(size>14)game.zoom(clamp(span()/size,.75,1.33))
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    pad.addEventListener(type,e=>{if(e.pointerId===pointer)releasePad()})
    canvas.addEventListener(type,e=>pointers.delete(e.pointerId))
  }
  canvas.addEventListener('wheel',event=>{
    const game=active()
    if(!game)return
    event.preventDefault()
    const dy=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?innerHeight:1)
    game.zoom(Math.exp(-clamp(dy,-240,240)*.00165))
  },{passive:false})
  for(const element of [canvas,pad,leap])element.addEventListener('contextmenu',e=>e.preventDefault())

  function clear(){
    held.clear()
    for(const reset of jumpResets)reset()
    active()?.releaseJump()
    cancelAnimationFrame(looking)
    looking=0
    pointers.clear()
    releasePad()
  }
  return {key,clear,bindJump,moving:()=>pointer!==null||Math.hypot(right,forward)>.055}
}
