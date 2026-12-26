import {icon} from './icons.js'
import {actions,cats,flutterSpots,clamp} from './layout.js'
import {resolve} from './progress.js'
import {metres} from './scale.js'

const symbols={cat:'cat',butterfly:'butterfly',stage:'sunset',perch:'flag',room:'door'}
const text=(element,value)=>{if(element.textContent!==value)element.textContent=value}

// One bit per action keeps this comparison cheap on the animation loop.
// These are shortcuts on the bar. The keyboard and All moves always work.
const names=Object.keys(actions)
const bits=Object.fromEntries(names.map((name,i)=>[name,1<<i]))
const movesByKey=Object.fromEntries(names.map(name=>[actions[name].key,name]))
const allMoves=(1<<names.length)-1
const firstMoves=bits.meow|bits.purr
function discoveries(state,free,tried){
  if(free||state.finished)return allMoves
  let visible=firstMoves
  const friends=state.friends.length
  for(const i of state.friends)visible|=bits[cats[i].action]
  if(friends||state.visits.length)visible|=bits.sit
  if(friends>=2)visible|=bits.groom
  if(friends>=3||state.climbs.length)visible|=bits.stretch
  if(friends>=4)visible|=bits.loaf
  if(state.found.length)visible|=bits.pounce
  if(state.found.length>=3)visible|=bits.roll
  if(tried)for(const name of tried)visible|=bits[name]
  return visible
}

export function createHud(){
  const $=selector=>document.querySelector(selector)
  const hud=$('#hud'),quest=$('#quest'),area=$('#here'),task=$('#task'),score=$('#score')
  const butterflies=$('#butterflies'),found=butterflies.querySelector('b')
  const tracker=$('#tracker'),label=tracker.querySelector('.tracker-body span')
  const distance=tracker.querySelector('b'),art=tracker.querySelector('i')
  const prompt=$('#near'),announcement=$('#announcement'),notice=$('#notice')
  const door=$('#door'),roam=$('#roam'),explore=$('.explore')
  const bar=$('#actions'),toggle=$('#acts'),leap=$('#leap')
  const moves=new Map([...hud.querySelectorAll('[data-action]')].map(el=>[el.dataset.action,el]))
  const lowerControls=[$('#pad'),leap,$('.bottom-bar'),prompt]
  let location='',areaTimer,previousPrompt='',destination='',markerName='',symbol=''
  let roaming,inside,entry='',suggested,revealed,revealTimer,points
  let width=0,height=0,top=0,dock=0,bottom=0,half=0,left=0,right=0
  let available=firstMoves,shown=0,current=null

  toggle.innerHTML=icon('paw')+'<span>All<span> moves</span></span><kbd>Q</kbd>'
  toggle.setAttribute('aria-label','All moves')
  toggle.title='All moves (Q)'
  function showMoves(){
    const next=bar.classList.contains('named')?allMoves:available|bits[revealed?.dataset.action]
    if(shown===next)return
    shown=next
    let count=0
    for(const [name,button] of moves){
      const visible=!!(next&bits[name])
      if(visible)count++
      else if(button===document.activeElement)toggle.focus({preventScroll:true})
      if(button.hidden===visible)button.hidden=!visible
    }
    bar.style.setProperty('--move-count',count)
    bar.toggleAttribute('data-few',count<=4)
  }
  // The saved All moves setting can also change via Q while paused between frames.
  new MutationObserver(showMoves).observe(bar,{attributes:true,attributeFilter:['class']})
  showMoves()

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
    const wallet=points?.getBoundingClientRect()
    const underQuest=Math.max(bounds.bottom,explore.getBoundingClientRect().bottom,
      notice.hidden?0:notice.getBoundingClientRect().bottom)+30
    top=Math.max(underQuest,(wallet?.bottom||0)+30)
    bottom=height-30
    for(const control of lowerControls){
      if(!control.offsetHeight)continue
      const r=control.getBoundingClientRect()
      if(control===prompt&&r.top<height/2)top=Math.max(top,r.bottom+30)
      else bottom=Math.min(bottom,r.top-30)
    }
    // On short screens the expanded move list and a nearby invitation
    // can leave no room for a second destination. Keep Jump tappable.
    const crowded=bottom<top&&!prompt.hidden
    bottom=Math.max(top,bottom)
    half=Math.max(43,tracker.offsetWidth/2)
    left=half+bounds.left+2
    right=width-left
    // When the marker stays in the left column it can sit alongside the
    // combo receipt. Reserve space for the arrow as it turns.
    dock=height>width&&prompt.hidden&&left+half+17<(wallet?.left||0)?underQuest:top
    tracker.style.visibility=crowded?'hidden':''
  }
  const watcher=new ResizeObserver(measure)
  for(const node of [hud,quest.parentElement,tracker,notice,explore,...lowerControls])watcher.observe(node)

  function reveal(name,hint=false){
    clearTimeout(revealTimer)
    revealed?.classList.remove('revealed','hint')
    revealed=moves.get(name)
    showMoves()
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
    if(mark.resting){
      // Keep the next destination under the quest while Hummer rests.
      // The shelf invitation leaves him asleep until the player moves.
      x=left
      y=dock
    }else if(mark.offscreen){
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
    y=clamp(y,mark.resting?dock:top,bottom)
    const angle=mark.resting||mark.offscreen||clipped?mark.angle:Math.PI/2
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
  function update(frame,free,near,tried,hints=true){
    current=frame
    const {state,area:name,marker,place:entryPoint,result}=frame
    const indoors=!!entryPoint?.inside
    const type=state.target?.type,place=resolve(state)
    const room=type==='room'
    const atEntrance=room&&entryPoint?.slug===place.slug
    if(roaming!==free||inside!==indoors)setRoaming(free,indoors)
    // Mirror the next move from the chain hint and any nearby interaction.
    // Trying a shortcut keeps it on the bar after the suggestion ends.
    const hint=hints&&!result?.hidden&&movesByKey[result?.hint?.[0]]
    available=discoveries(state,free,tried)|bits[near?.action]|bits[hint]
    showMoves()
    showDoor(entryPoint)
    // At the right door the entry button takes the place of both labels.
    // Free roam can show a single requested visit while the quest is paused.
    const hidden=inside||atEntrance||(free&&!room)
    if(quest.hidden!==hidden)quest.hidden=hidden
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
      prompt.removeAttribute('aria-keyshortcuts')
      leap.removeAttribute('aria-describedby')
      suggested?.classList.remove('suggested')
      const jump=near?.action==='jump'
      suggested=jump?leap:moves.get(near?.action)
      if(jump)leap.setAttribute('aria-describedby','near')
      suggested?.classList.add('suggested')
      if(near)reveal()
      if(!free)announcement.textContent=''
      if(near){
        prompt.insertAdjacentHTML('afterbegin',icon(near.action))
        prompt.append(cue)
        const key=jump?'Space':actions[near.action]?.key
        if(key){
          prompt.setAttribute('aria-keyshortcuts',key)
          const kbd=document.createElement('kbd')
          kbd.textContent=key
          prompt.append(kbd)
        }
        const keyboard=key&&document.body.dataset.touch!=='true'
        announcement.textContent=keyboard&&near.holding?'Release Space to climb':cue+(keyboard?'. Press '+key:'')
      }
    }
    pin(hidden?null:marker,near)
  }
  function changeRoam(free,tried){
    // A second touch can arrive before the next world frame. Retire
    // the previous shortcuts and near action with the mode switch.
    if(current)update(current,free,null,tried,false)
    reveal()
  }
  function reset(){
    current=null
    showArea('')
    available=firstMoves
    reveal()
    suggested?.classList.remove('suggested')
    leap.removeAttribute('aria-describedby')
    prompt.removeAttribute('aria-keyshortcuts')
    tracker.hidden=prompt.hidden=door.hidden=true
    previousPrompt=markerName=destination=entry=''
    roaming=undefined
    announcement.textContent=''
  }
  return {update,reset,reveal,changeRoam}
}
