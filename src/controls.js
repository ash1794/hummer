import {clamp} from './layout.js'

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
  let padX=0,padY=0,sprint=false
  let looking=0,previous=0

  function move(){
    const game=active()
    if(!game||!playing())return
    const x=padX+(down('KeyD')||down('ArrowRight'))-(down('KeyA')||down('ArrowLeft'))
    const y=padY+(down('KeyW')||down('ArrowUp'))-(down('KeyS')||down('ArrowDown'))
    const length=Math.max(1,Math.hypot(x,y))
    const run=sprint||down('ShiftLeft')||down('ShiftRight')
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
    const force=clamp((distance/radius-.09)/.69,0,1)
    padX=force*dx/(distance||1)
    padY=-force*dy/(distance||1)
    sprint=distance/radius>(sprint?.85:.98)
    pad.classList.toggle('sprint',sprint)
    const offset=Math.min(1,radius/(distance||1))
    stick.style.transform='translate('+dx*offset+'px,'+dy*offset+'px)'
    move()
  }
  function releasePad(){
    pointer=null
    padX=padY=0
    sprint=false
    pad.classList.remove('sprint','held')
    stick.style.transform=''
    move()
  }
  pad.addEventListener('pointerdown',event=>{
    if(!active()||!playing()||pointer!==null||event.button!==0)return
    event.preventDefault()
    const box=pad.getBoundingClientRect()
    pointer=event.pointerId
    pad.setPointerCapture(pointer)
    baseX=box.x+box.width*.5
    baseY=box.y+box.height*.5
    radius=box.width*.36
    pad.classList.add('held')
    padDrag(event)
  })
  pad.addEventListener('pointermove',padDrag)
  leap.addEventListener('pointerdown',event=>{
    if(playing()&&event.button===0){
      event.preventDefault()
      leap.setPointerCapture(event.pointerId)
      active()?.jump(true)
    }
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    leap.addEventListener(type,()=>active()?.releaseJump())
  }
  leap.addEventListener('click',event=>{
    if(playing()&&event.detail===0)active()?.jump()
  })

  function span(){
    const [a,b]=pointers.values()
    return Math.hypot(a.x-b.x,a.y-b.y)
  }
  canvas.addEventListener('pointerdown',event=>{
    if(!active()||event.button!==0||pointers.size>=2)return
    event.preventDefault()
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(event.pointerId)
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
    active()?.releaseJump()
    cancelAnimationFrame(looking)
    looking=0
    pointers.clear()
    releasePad()
  }
  return {key,clear,moving:()=>Math.hypot(right,forward)>.055}
}
