import {icon} from './icons.js'
import {actions,cats,flutterSpots,clamp} from './layout.js'
import {resolve} from './progress.js'

const symbols={cat:'cat',butterfly:'butterfly',stage:'sunset',perch:'flag'}
const text=(element,value)=>{if(element.textContent!==value)element.textContent=value}

export function createHud(){
  const $=selector=>document.querySelector(selector)
  const hud=$('#hud'),quest=$('#quest'),area=$('#here'),task=$('#task'),score=$('#score')
  const butterflies=$('#butterflies'),found=butterflies.querySelector('b')
  const tracker=$('#tracker'),label=tracker.querySelector('.tracker-body span')
  const distance=tracker.querySelector('b'),art=tracker.querySelector('i')
  const prompt=$('#near'),announcement=$('#announcement')
  let location='',areaTimer,previousPrompt='',destination='',markerName='',symbol=''
  let width=0,height=0,top=0,bottom=0,half=0,left=0,right=0

  // Read layout only after a resize or when the label changes. The tracker
  // can then follow each frame using just a translation and an angle.
  function measure(){
    if(hud.hidden)return
    width=hud.clientWidth
    height=hud.clientHeight
    const bounds=quest.parentElement.getBoundingClientRect()
    top=bounds.bottom+28
    bottom=height-Math.max(89,$('#pad').offsetHeight+43,prompt.offsetHeight+81)
    if(height<470){
      top=bounds.bottom+18
      bottom=Math.max(top+66,bottom+12)
    }
    half=Math.max(43,tracker.offsetWidth/2)
    left=half+bounds.left+2
    right=width-left
  }
  const watcher=new ResizeObserver(measure)
  for(const node of [hud,quest.parentElement,tracker,prompt,$('#pad')])watcher.observe(node)

  function pin(mark,near){
    if(!mark||(near&&(mark.distance<2.65||near.text.includes(mark.name)||mark.type==='stage'&&near.action==='nap'))){
      if(!tracker.hidden)tracker.hidden=true
      return
    }
    const meters=Math.max(0,Math.round(mark.distance))+' m'
    const key=mark.type+mark.name
    const changed=tracker.hidden||key!==markerName
    if(changed){
      markerName=key
      tracker.hidden=false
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
  function update({state,near,area:name,marker}){
    if((name||'')!==location)showArea(name||'')
    const type=state.target?.type,place=resolve(state)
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
    const mission=type==='cat'?'Find '+place.name:type==='stage'?'Amphitheatre':
      type==='perch'||type==='butterfly'?place.name:state.finished?'Free roam':'Find your friends'
    if(mission!==destination||progressChanged){
      score.hidden=type==='butterfly'
      const status=complete+' of '+count+(perch?' perches climbed.':' friends invited.')
      quest.setAttribute('aria-label','Field journal. '+mission+'. '+status)
      destination=mission
      text(task,mission)
      const subtitle=type==='perch'?'Climb a perch':type==='butterfly'?'Chase a butterfly':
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
      prompt.replaceChildren()
      announcement.textContent=''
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
        announcement.textContent=cue+(key?'. Press '+key:'')
      }
    }
    pin(marker,near)
  }
  function reset(){
    showArea('')
    tracker.hidden=prompt.hidden=true
    previousPrompt=markerName=destination=''
    announcement.textContent=''
  }
  return {update,reset}
}
