import {bindLeap} from './controls.js'
import {icon} from './icons.js'
import {actions} from './actions.js'
import {metres} from './scale.js'
import {readClass,goalText,bestRun} from './class-score.js'
import './class.css'

const label=(node,text)=>{if(node.textContent!==text)node.textContent=text}
export function classHud(hud,start,trigger,aim,game){
  const title=document.querySelector('#late')
  function updateTitle(){
    const friend=readClass(location.hash)
    const best=bestRun()
    const record=friend?goalText(friend):best?
      (best.count===8?('Best '+(best.ticks/10).toFixed(1)+'s'):'Best '+best.count+'/8'):''
    label(title.querySelector('.record'),record)
    title.title=friend?'Challenge from a friend · '+record:'Late to class'
  }
  title.addEventListener('click',()=>start(readClass(location.hash)))
  window.addEventListener('hashchange',updateTitle)
  updateTitle()
  const root=document.createElement('div')
  root.id='lateHud'
  root.innerHTML=`
    <div class="late-print" aria-hidden="true"></div>
    <div class="late-board">
      ${icon('camera')}<b>0/8</b><span>late</span><time>0:45</time>
      <i></i>
    </div>
    <div class="late-note" role="status"></div>
    <button type="button" id="latePin" aria-label="Face the next student" aria-keyshortcuts="X">
      <i></i><span></span>
    </button>
    <div class="late-guide">
      <div></div>
      <button type="button" class="gold" id="lateMove" hidden>Jump here</button>
      <small class="desktop"><kbd>WASD</kbd> Move · <kbd>Shift</kbd> Run · <kbd>Space</kbd> Jump</small>
    </div>`
  hud.append(root)
  const $=s=>root.querySelector(s)
  const shutter=$('.late-print')
  const total=$('b'),time=$('time'),meter=$('.late-board i'),note=$('.late-note'),button=$('#lateMove')
  const guide=$('.late-guide div'),pin=$('#latePin'),arrow=pin.firstElementChild
  const board=$('.late-board'),tools=document.querySelector('.tools')
  // Reserve the full button beside a cutout and below a wrapped cue.
  // Only remeasure when the HUD changes size, never on each camera frame.
  const bounds=new ResizeObserver(()=>{
    if(!pin.offsetHeight)return
    const header=Math.max(board.offsetHeight,tools.offsetHeight,note.offsetTop-board.offsetTop+note.offsetHeight)
    pin.style.setProperty('--gap',Math.max(43,Math.ceil(pin.offsetWidth/2)+9)+'px')
    pin.style.setProperty('--clear',header+Math.ceil(pin.offsetHeight/2)+8+'px')
  })
  for(const node of [root,board,tools,note,pin])bounds.observe(node)
  let token='',command='',which='',scored=0
  bindLeap(button,()=>command==='jump'&&!!game(),game)
  button.addEventListener('click',()=>{if(command)trigger(command)})
  pin.addEventListener('click',aim)
  function point(p){
    pin.hidden=!p||(!p.behind&&p.d<6.42&&Math.abs(p.x)<.85)
    if(pin.hidden)return
    const side=p.behind||Math.abs(p.x)>.88
    const code=side?'arrow':p.want||'camera'
    if(code!==which){arrow.innerHTML=icon(code);which=code}
    const h=innerHeight,w=innerWidth
    const px=side?(Math.sin(p.angle)>0?0:w):(.5+.5*p.x)*w
    const py=side?h*.42:h*(.5-.5*p.y)-16
    pin.style.setProperty('--x',Math.round(px)+'px')
    pin.style.setProperty('--y',Math.round(py)+'px')
    arrow.style.transform=side?'rotate('+(p.angle* -1-Math.PI/2)+'rad)':''
    pin.classList.toggle('aside',side)
    pin.classList.toggle('requested',!!p.want)
    label(pin.lastElementChild,p.d>7?Math.max(1,Math.round(metres(p.d)))+' m':'')
  }
  function update(f,friend){
    const seconds=Math.max(0,Math.ceil(45-f.t))
    label(total,f.count+'/8')
    label(time,'0:'+String(seconds).padStart(2,'0'))
    root.classList.toggle('urgent',seconds<=8)
    meter.style.transform='scaleX('+Math.max(0,1-f.t/45).toFixed(4)+')'
    if(f.count>scored&&document.body.dataset.motion!=='off'){
      total.animate([{transform:'scale(1.18)'},{transform:'none'}],{duration:270})
      // A quiet edge exposure marks the shutter without moving the view.
      shutter.getAnimations().forEach(a=>a.cancel())
      shutter.animate([{opacity:0},{opacity:1,offset:.16},{opacity:0}],{duration:310})
    }
    scored=f.count
    const touch=document.body.dataset.touch==='true'
    const turn=f.pin&&(f.pin.behind||Math.abs(f.pin.x)>.88)
    const aimCue=touch?'Tap the arrow to face the students.':'Press X to face the students.'
    const cue=!f.started?'Jump by the first pair, then sit for a photo.':
      f.t<f.notice?f.message:turn&&f.key==='jump'?aimCue:
      !f.count?'Jump near students. Follow the gold pose.':
      f.count<=2&&!f.pin?.want?'Or run and hold Jump for a flying shot.':
      friend?goalText(friend):''
    label(note,cue)
    note.hidden=!cue
    // Leave the face of the student who just reacted unobstructed.
    point(!f.pin?.want&&f.t-f.photoAt<.62?null:f.pin)
    const key=f.done?'':f.key
    command=key
    const hint=f.guide!=='aim'?f.hint:!touch?'Press X to aim, then run':
      turn?'Tap the arrow to aim':'Tap the marker to aim'
    const next=key+'|'+hint
    if(token!==next){
      token=next
      button.hidden=!key
      guide.hidden=!!key
      if(key){
        const shortcut=key==='jump'?'Space':actions[key]?.key
        button.innerHTML=icon(key)+'<span></span>'+(shortcut?'<kbd class="desktop">'+shortcut+'</kbd>':'')
        const span=button.querySelector('span')
        label(span,hint)
        const quick=document.createElement('span')
        quick.className='quick-key'
        quick.textContent=key!=='jump'?actions[key]?.label+' for photo':
          !f.started?'Jump here':'Jump then pose'
        button.insertBefore(quick,span.nextSibling)
        button.setAttribute('aria-keyshortcuts',shortcut||'')
      }else label(guide,hint)
      button.classList.toggle('asking',!!key&&key!=='jump')
    }
    const remain=f.pin?.until-f.t
    button.style.setProperty('--left',((remain>0?Math.min(remain/(key==='stretch'?7:5.5),1):0)*100).toFixed(1)+'%')
  }
  return {update,updateTitle}
}
