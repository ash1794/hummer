import {icon} from './icons.js'
import {actions,cats,flutterSpots,clamp} from './layout.js'
import {resolve} from './progress.js'
import {metres} from './scale.js'

const symbols={cat:'cat',butterfly:'butterfly',stage:'sunset',perch:'flag',room:'door'}
const text=(element,value)=>{if(element.textContent!==value)element.textContent=value}

export function createHud(){
  const $=selector=>document.querySelector(selector)
  const hud=$('#hud'),quest=$('#quest'),area=$('#here'),task=$('#task'),score=$('#score')
  const butterflies=$('#butterflies'),found=butterflies.querySelector('b')
  const tracker=$('#tracker'),label=tracker.querySelector('.tracker-body span')
  const distance=tracker.querySelector('b'),art=tracker.querySelector('i')
  const prompt=$('#near'),announcement=$('#announcement'),notice=$('#notice')
  const door=$('#door'),roam=$('#roam'),explore=$('.explore')
  const moves=new Map([...hud.querySelectorAll('[data-action]')].map(el=>[el.dataset.action,el]))
  const lowerControls=[$('#pad'),$('#leap'),$('.bottom-bar'),prompt]
  let location='',areaTimer,previousPrompt='',destination='',markerName='',symbol=''
  let roaming,inside,entry='',suggested,revealed,revealTimer,points
  let width=0,height=0,top=0,bottom=0,half=0,left=0,right=0

  // Read layout only after a resize or when the label changes. The tracker
  // can then follow each frame using just a translation and an angle.
  function measure(){
    if(hud.hidden)return
    width=hud.clientWidth
    height=hud.clientHeight
    if(!points){
      points=$('#scoreHud')
      if(points)watcher.observe(points)
    }
    const bounds=quest.parentElement.getBoundingClientRect()
    // Keep the marker tappable even during a reward, with room for both
    // the arrow and the thumbs on short landscape screens.
    top=Math.max(bounds.bottom,explore.getBoundingClientRect().bottom,
      points?.getBoundingClientRect().bottom||0,notice.hidden?0:notice.getBoundingClientRect().bottom)+30
    bottom=height-30
    for(const control of lowerControls){
      if(!control.offsetHeight)continue
      const r=control.getBoundingClientRect()
      if(control===prompt&&r.top<height/2)top=Math.max(top,r.bottom+30)
      else bottom=Math.min(bottom,r.top-30)
    }
    bottom=Math.max(top,bottom)
    half=Math.max(43,tracker.offsetWidth/2)
    left=half+bounds.left+2
    right=width-left
  }
  const watcher=new ResizeObserver(measure)
  for(const node of [hud,quest.parentElement,tracker,notice,explore,...lowerControls])watcher.observe(node)

  function reveal(name,hint=false){
    clearTimeout(revealTimer)
    revealed?.classList.remove('revealed','hint')
    revealed=moves.get(name)
    if(!revealed)return
    revealed.classList.add('revealed')
    if(hint){
      revealed.classList.add('hint')
      const {label,key}=actions[name]
      announcement.textContent=document.body.dataset.touch==='true'?'Try '+label:label+'. Press '+key
    }
    revealTimer=setTimeout(()=>reveal(),hint?3100:1450)
  }

  function setRoaming(free,indoors){
    const initial=roaming===undefined
    if(!initial&&free!==roaming)announcement.textContent=free?'Free roam on. Mission paused.':'Adventure resumed.'
    roaming=free
    inside=indoors
    roam.setAttribute('aria-pressed',String(free))
    roam.title=free?'Resume adventure (O)':'Free roam (O)'
    butterflies.hidden=free||inside
  }

  function showDoor(place){
    const label=place?.label||''
    if(label===entry)return
    entry=label
    door.hidden=!label
    if(!label)return
    text(door.querySelector('span'),label)
    door.querySelector('i').innerHTML=icon(place.inside?'back':'door')
    door.setAttribute('aria-label',label)
    door.title=label+' (B)'
  }

  function pin(mark,near){
    if(!mark||(near&&(metres(mark.distance)<1.6||near.text.includes(mark.name)||mark.type==='stage'&&near.action==='nap'))){
      if(!tracker.hidden)tracker.hidden=true
      return
    }
    const meters=Math.max(0,Math.round(metres(mark.distance)))+' m'
    const key=mark.type+mark.name
    const changed=tracker.hidden||key!==markerName
    if(changed){
      markerName=key
      tracker.hidden=false
      tracker.dataset.target=mark.type
      art.innerHTML=icon(symbols[mark.type])
      label.textContent=mark.name
      tracker.title='Face '+mark.name+' (X)'
    }
    if(changed||distance.textContent!==meters){
      distance.textContent=meters
      tracker.setAttribute('aria-label','Face '+mark.name+' · '+meters)
    }
    if(changed)measure()
    let x=mark.x*width,y=mark.y*height-36
    if(mark.offscreen){
      const dx=Math.cos(mark.angle),dy=Math.sin(mark.angle)
      const r=Math.min((width*.5-left)/(Math.abs(dx)||.001),(bottom-top)*.5/(Math.abs(dy)||.001))
      x=width*.5+r*dx
      y=(bottom+top)*.5+r*dy
      // Wide room signs can reach back into the middle of a phone display.
      if(height>width&&Math.abs(dx)>.45&&Math.abs(x-width*.5)<half+width*.13)y=Math.min(y,height*.31)
    }else{
      // Leave Hummer's head and ears clear, especially on a narrow phone.
      const side=Math.max(0,Math.abs(x-width*.5)-half-height*.11)
      y=Math.min(y,height*.31+side*2)
    }
    const clipped=x<left||x>right||y<top||y>bottom
    x=clamp(x,left,right)
    y=clamp(y,top,bottom)
    const angle=mark.offscreen||clipped?mark.angle:Math.PI/2
    tracker.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0) translate(-50%,-50%)'
    // Stop at the edge of the pill even when the arrow is almost horizontal.
    const radius=Math.min(half/Math.max(.001,Math.abs(Math.cos(angle))),17/Math.max(.001,Math.abs(Math.sin(angle))))
    tracker.style.setProperty('--pointer','rotate('+angle+'rad) translateX('+(radius+4)+'px)')
  }

  function showArea(name){
    location=name
    text(area.querySelector('span'),name)
    area.classList.toggle('visible',!!name)
    clearTimeout(areaTimer)
    areaTimer=setTimeout(()=>area.classList.remove('visible'),3900)
  }
  function update({state,area:name,marker,place:entryPoint},free,near){
    const indoors=!!entryPoint?.inside
    const type=state.target?.type,place=resolve(state)
    const room=type==='room'
    const atEntrance=room&&entryPoint?.slug===place.slug
    if(roaming!==free||inside!==indoors)setRoaming(free,indoors)
    showDoor(entryPoint)
    // At the right door the entry button takes the place of both labels.
    // Free roam can show a single requested visit while the quest is paused.
    const hidden=inside||atEntrance||(free&&!room)
    if(quest.hidden!==hidden)quest.hidden=hidden
    if(hidden)marker=null
    if((name||'')!==location)showArea(name||'')
    const perch=type==='perch'
    const complete=perch?state.climbs.length:state.friends.length
    const count=perch?state.perches.length:cats.length
    const progress=complete+'/'+count
    const progressChanged=score.textContent!==progress
    text(score,progress)
    const total=state.found.length+'/'+flutterSpots.length
    if(found.textContent!==total||!butterflies.hasAttribute('aria-label')){
      text(found,total)
      butterflies.setAttribute('aria-label','Butterflies found · '+total+'. Open field journal')
    }
    const mission=type==='cat'||room?'Find '+place.name:type==='stage'?'Amphitheatre':
      type==='perch'||type==='butterfly'?place.name:state.finished?'Explore campus':'Find your friends'
    if(mission!==destination||progressChanged){
      score.hidden=type==='butterfly'||room
      const status=complete+' of '+count+(perch?' perches climbed.':' friends invited.')
      quest.setAttribute('aria-label','Field journal. '+mission+(room?'':'. '+status))
      quest.dataset.target=type||''
      destination=mission
      text(task,mission)
      const subtitle=room?'Campus visit':type==='perch'?'Climb a perch':type==='butterfly'?'Chase a butterfly':
        state.finished?'Catnap complete':'Sunset catnap'
      text($('#objective'),subtitle)
      const badge=symbols[type]||'paw'
      if(badge!==symbol){
        symbol=badge
        quest.querySelector('.badge').innerHTML=icon(symbol)
      }
    }
    const cue=near?.text||''
    if(cue!==previousPrompt){
      previousPrompt=cue
      prompt.hidden=!cue
      prompt.classList.toggle('optional',!!near?.optional)
      prompt.replaceChildren()
      suggested?.classList.remove('suggested')
      suggested=moves.get(near?.action)
      suggested?.classList.add('suggested')
      if(near)reveal()
      if(!free)announcement.textContent=''
      if(near){
        prompt.insertAdjacentHTML('afterbegin',icon(near.action))
        prompt.append(cue)
        const key=actions[near.action]?.key
        if(key){
          prompt.setAttribute('aria-keyshortcuts',key)
          const kbd=document.createElement('kbd')
          kbd.textContent=key
          prompt.append(kbd)
        }
        announcement.textContent=cue+(key&&document.body.dataset.touch!=='true'?'. Press '+key:'')
      }
    }
    pin(marker,near)
  }
  function reset(){
    showArea('')
    reveal()
    suggested?.classList.remove('suggested')
    tracker.hidden=prompt.hidden=door.hidden=true
    previousPrompt=markerName=destination=entry=''
    roaming=undefined
    announcement.textContent=''
  }
  return {update,reset,reveal}
}
