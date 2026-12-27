import {icon} from './icons.js'
import {actions,quietMoves} from './actions.js'
import {cats,flutterSpots,clamp} from './layout.js'
import {explorationTarget,resolve} from './progress.js'
import {metres} from './scale.js'

const symbols={cat:'cat',butterfly:'butterfly',stage:'sunset',perch:'flag',room:'door'}
const text=(element,value)=>{if(element.textContent!==value)element.textContent=value}

// One bit per action keeps this comparison cheap on the animation loop.
// These are shortcuts on the bar. The keyboard and All moves always work.
const names=Object.keys(actions)
const bits=Object.fromEntries(names.map((name,i)=>[name,1<<i]))
const allMoves=(1<<names.length)-1
const firstMoves=bits.meow|bits.purr
function discoveries(state,free,tried){
  if(free||state.finished)return allMoves
  let visible=firstMoves
  const friends=state.friends.length
  for(const i of state.friends)visible|=bits[cats[i].action]
  for(let i=0;i<friends&&i<quietMoves.length;i++)visible|=bits[quietMoves[i]]
  if(state.visits.length)visible|=bits.sit
  if(state.climbs.length)visible|=bits.stretch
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
  let available=0,shown=0,current=null,request=0,combo=0
  let compact=false,showAll=false
  const upper=[],lower=[],columns=[]
  let shift=0,previousX=0,edge=0

  toggle.innerHTML=icon('paw')+'<span>All<span> moves</span></span><kbd>Q</kbd>'
  toggle.setAttribute('aria-label','All moves')
  toggle.title='All moves (Q)'
  function setMoves(all=showAll){
    showAll=all
    const touch=document.body.dataset.touch==='true'
    // A score challenge has no All button. Keep every move labelled there.
    const expanded=all||touch&&document.body.hasAttribute('data-line')
    compact=touch&&!expanded
    toggle.setAttribute('aria-pressed',String(expanded))
    bar.classList.toggle('named',expanded)
    showMoves()
  }
  function showMoves(){
    const recent=bits[revealed?.dataset.action]
    let next=bar.classList.contains('named')?allMoves:firstMoves|available|request|combo|recent
    if(compact){
      // Keep Meow and Purr under the same fingers. A nearby invitation
      // takes the third spot ahead of a quiet hint, combo or resting pose.
      const extras=next&~firstMoves
      // The lowest set bit is the first remaining move in menu order.
      const third=request||(recent&extras)||combo||(bits[current?.action]&extras)||
        (extras&bits.sit)||(extras&-extras)
      next=firstMoves|third
    }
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
    upper.length=lower.length=0
    upper.push(bounds,explore.getBoundingClientRect())
    if(!notice.hidden)upper.push(notice.getBoundingClientRect())
    const underQuest=Math.max(...upper.map(r=>r.bottom))+30
    if(wallet?.width)upper.push(wallet)
    top=Math.max(underQuest,(wallet?.bottom||0)+30)
    bottom=height-30
    for(const control of lowerControls){
      if(!control.offsetHeight)continue
      const r=control.getBoundingClientRect()
      if(control===prompt&&r.top<height/2){
        upper.push(r)
        top=Math.max(top,r.bottom+30)
      }else{
        lower.push(r)
        bottom=Math.min(bottom,r.top-30)
      }
    }
    // On short screens the expanded move list and a nearby invitation
    // can leave no room for a second destination. Keep Jump tappable.
    const crowded=bottom<top&&!prompt.hidden
    bottom=Math.max(top,bottom)
    half=Math.max(43,tracker.offsetWidth/2)
    // The cutout can switch sides in landscape. Reserve the arrow tip
    // as well as the label at both ends of the bearing line.
    const inset=getComputedStyle(hud)
    const safe=Math.max(parseFloat(inset.paddingLeft),parseFloat(inset.paddingRight))
    left=half+Math.max(bounds.left+2,safe+16)
    right=width-left
    // In a tight landscape layout the only gap can be beside a control.
    edge=tracker.offsetWidth/2+11
    columns.length=0
    columns.push(left,right)
    for(const r of [...upper,...lower]){
      const a=r.left-edge-1,b=r.right+edge+1
      if(a>left&&a<right)columns.push(a)
      if(b>left&&b<right)columns.push(b)
    }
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
    if(!initial&&free!==roaming)announcement.textContent=free?'Free roam. Find butterflies, climb perches and visit rooms for Meowcoins.':'Adventure resumed.'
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

  // Keep the normal bearing whenever it fits. Only reserve controls in
  // the pill's own column, so a right-hand receipt cannot block the left.
  function clearHeight(subject,x,y){
    let lo=54,hi=height-31
    for(const r of upper)if(x+edge>r.left&&x-edge<r.right)lo=Math.max(lo,r.bottom+30)
    for(const r of lower)if(x+edge>r.left&&x-edge<r.right)hi=Math.min(hi,r.top-30)
    if(lo>hi)return null
    let above=Infinity,below=-Infinity
    for(const joint of subject){
      const radius=joint.radius*height+7
      const dx=Math.max(0,Math.abs(x-joint.x*width)-edge)
      if(dx>=radius)continue
      const reach=Math.sqrt(radius*radius-dx*dx)+24
      above=Math.min(above,height*joint.y-reach)
      below=Math.max(below,height*joint.y+reach)
    }
    const normal=clamp(y,lo,hi)
    if(normal<=above||normal>=below)return normal
    // Spend the extra padding before switching sides at the top of a jump.
    if(above+6>=lo)return Math.max(lo,above)
    if(below<=hi)return below
    return null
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
      const r=Math.min((width*.5-left)/(Math.abs(dx)||.001),Math.max(height*.18,(bottom-top)*.5)/(Math.abs(dy)||.001))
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
    // Clear the ears immediately. Ease the correction away as Hummer
    // turns, without carrying that offset across a change of screen edge.
    const natural=y
    if(changed||mark.resting||Math.abs(x-previousX)>width*.35)shift=0
    previousX=x
    const eased=y+shift*Math.exp(-9*mark.dt)
    let safe=clearHeight(mark.subject,x,eased)
    // Try the nearest gap before dropping a full button height below him.
    if(safe==null||safe-eased>48){
      let closest=safe==null?Infinity:(safe-eased)**2
      const desired=x
      for(const column of columns){
        const row=clearHeight(mark.subject,column,eased)
        if(row==null)continue
        const cost=(column-desired)**2+(row-eased)**2
        if(cost<closest){closest=cost;x=column;safe=row}
      }
    }
    y=safe??natural
    shift=y-natural
    const angle=mark.resting||mark.offscreen||clipped||x!==previousX||Math.abs(shift)>1?mark.angle:Math.PI/2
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
    request=bits[near?.action]&~firstMoves
    combo=hints&&!result?.hidden?bits[result?.hintAction]&~firstMoves:0
    const learned=discoveries(state,free,tried)
    const added=learned&~available
    // A new discovery can teach a shortcut even after Sit fills the row.
    const teach=compact&&hints&&available&&added&&!near&&!free&&!state.finished&&!revealed
    available=learned
    if(teach)reveal(names.find(name=>bits[name]&added))
    else showMoves()
    showDoor(entryPoint)
    // At the right door the entry button takes the place of both labels.
    // Show an explorer's own destination while invitations stay paused.
    const hidden=inside||atEntrance||(free&&!explorationTarget(state.target))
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
      quest.setAttribute('aria-label','Field journal. '+mission+(room||type==='butterfly'?'':'. '+status))
      quest.dataset.target=type||''
      destination=mission
      text(task,mission)
      const subtitle=room?'Campus visit':type==='perch'?'Climb a perch':type==='butterfly'?'Chase a butterfly':
        state.finished?'Catnap complete':type==='cat'?'Invite 5 cats':'Sunset catnap'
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
      prompt.setAttribute('aria-label',cue||'Nearby action')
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
    available=request=combo=0
    setMoves()
    reveal()
    suggested?.classList.remove('suggested')
    leap.removeAttribute('aria-describedby')
    prompt.removeAttribute('aria-keyshortcuts')
    tracker.hidden=prompt.hidden=door.hidden=true
    previousPrompt=markerName=destination=entry=''
    roaming=undefined
    announcement.textContent=''
  }
  return {update,reset,reveal,changeRoam,setMoves}
}
