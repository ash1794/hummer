import './style.css'
import './play.css'
import {icon,drawIcons} from './icons.js'
import {actions,randomSeed} from './layout.js'
import {readProgress} from './progress.js'
import {showJournal} from './journal.js'
import {createAudio} from './audio.js'
import {menu,moveButtons,switchGuide} from './menus.js'
import {createControls} from './controls.js'
import {createHud} from './hud.js'

const $=selector=>document.querySelector(selector)
const body=document.body,canvas=$('#world'),panel=$('#panel'),shade=$('#shade')
const loader=$('#loading'),toast=$('#notice'),coat=$('#coat'),scarf=$('#scarf')
const angles=[...document.querySelectorAll('#angles button')]
const keys=new Map(Object.entries(actions).map(([name,{key}])=>['Key'+key,name]))
const audio=createAudio()
const hud=createHud()
const rng=randomSeed()
drawIcons()
for(let i=0;i<24;i++){
  const glint=document.createElement('i')
  glint.style.cssText='--r:'+(1.5+rng()*4)+'px;--duration:'+(6+rng()*11)+'s;--delay:'+(-rng()*9)+'s;--x:'+(rng()*100-8)+'%;--y:'+(rng()*110)+'%'
  $('.pollen').append(glint)
}
$('#moods').innerHTML=moveButtons()
const moods=[...document.querySelectorAll('#moods button')]

let game,mode='home',dialog='',returnTo,stack=[],lastStart
let loading=false,ending=false,capturing=false,paused=false,sunset=false
let near=null,action='',toastTimer
const active=()=>!dialog&&!loading&&!ending&&mode!=='home'?game:null
const controls=createControls({canvas,pad:$('#pad'),leap:$('#leap'),active,playing:()=>mode==='game'})
const pressed=(node,on)=>node.setAttribute('aria-pressed',String(on))
const onClick=(selector,callback)=>$(selector).addEventListener('click',callback)
const focus=node=>node?.focus({preventScroll:true})
const touchMedia=matchMedia('(pointer: coarse)')
const motionMedia=matchMedia('(prefers-reduced-motion: reduce)')
const preference='hummer.controls.v1'
let prefs={}
try{
  const record=JSON.parse(localStorage.getItem(preference))
  if(record&&typeof record==='object')prefs=record
}catch{}
const touch=()=>prefs.touch??touchMedia.matches
const motion=()=>prefs.motion??!motionMedia.matches
const enabled=()=>prefs.sound!==false
function setPreference(key,value){
  prefs[key]=value
  try{localStorage.setItem(preference,JSON.stringify(prefs))}catch{}
  applyPreferences()
}
function applyPreferences(){
  body.dataset.motion=motion()?'on':'off'
  body.dataset.touch=String(touch())
  audio.setEnabled(enabled())
  game?.motion(motion())
  const speaker=$('#audio')
  speaker.innerHTML=icon(enabled()?'sound':'muted')
  speaker.title=enabled()?'Mute audio':'Turn on audio'
  speaker.setAttribute('aria-label',speaker.title)
}
applyPreferences()
motionMedia.addEventListener('change',applyPreferences)
touchMedia.addEventListener('change',applyPreferences)
function unlock(){
  audio.unlock()
  window.removeEventListener('pointerdown',unlock,true)
  window.removeEventListener('keydown',unlock,true)
  window.removeEventListener('click',unlock,true)
}
for(const type of ['pointerdown','keydown','click'])window.addEventListener(type,unlock,true)
onClick('#audio',()=>setPreference('sound',!enabled()))
document.addEventListener('click',event=>{
  if(event.target.closest('button')&&!event.target.closest('#audio'))audio.effect('confirm')
},true)
// After a pointer press, Space should still jump or take a picture. Native
// keyboard focus on a button remains available for Enter and Space.
document.addEventListener('click',event=>{
  if(event.detail>0&&active()&&mode!=='studio'&&event.target.closest('button'))focus(canvas)
})
document.addEventListener('pointerover',event=>{
  const button=event.target.closest('button')
  if(mode==='home'&&!dialog&&event.pointerType==='mouse'&&button&&!button.contains(event.relatedTarget))audio.effect('hover')
})

function fullscreen(){
  const allowed=document.fullscreenEnabled||document.webkitFullscreenEnabled
  const expanded=document.fullscreenElement||document.webkitFullscreenElement
  const button=$('#expand')
  button.hidden=!allowed
  button.innerHTML=icon(expanded?'reduce':'expand')
  button.title=expanded?'Exit full screen':'Full screen'
  button.setAttribute('aria-label',button.title)
}
fullscreen()
for(const type of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(type,fullscreen)
onClick('#expand',async()=>{
  const root=document.documentElement
  try{
    if(document.fullscreenElement||document.webkitFullscreenElement){
      await (document.exitFullscreen||document.webkitExitFullscreen).call(document)
    }else await (root.requestFullscreen||root.webkitRequestFullscreen).call(root)
  }catch{notify('Full screen is unavailable here.')}
})

function notify(message){
  clearTimeout(toastTimer)
  toast.textContent=message
  toast.hidden=!message
  if(message)toastTimer=setTimeout(()=>{toast.hidden=true},Math.min(5500,Math.max(2450,message.length*76)))
}

function setEnding(next){
  if(ending===next)return
  controls.clear()
  ending=next
  body.classList.toggle('ending',next)
  if(next)notify('')
}
function setAction(next){
  if(next===action)return
  action=next
  if(mode==='studio'){
    for(const button of moods)pressed(button,button.dataset.action===action)
  }
}
function draw(frame){
  if(loading||dialog)return
  setAction(frame.action||'')
  if(mode!=='game')return
  setEnding(!!frame.ending)
  if(ending)return
  near=frame.near
  hud.update(frame)
}
function win(state){
  setEnding(false)
  notify('')
  openPanel('finish',{state})
}

function updateHome(){
  $('#play span').textContent=readProgress()?'Continue':'Play'
}
updateHome()
function lockBackground(){
  const inert=loading||!!dialog
  for(const element of document.querySelectorAll('#home,.tools,#hud,#photo,#studio,#world'))element.inert=inert
  body.classList.toggle('overlay',!!dialog)
}
function changeMode(next){
  controls.clear()
  mode=body.dataset.mode=next
  audio.setScene(mode)
  $('#hud').hidden=next!=='game'
  $('#studio').hidden=next!=='studio'
  $('#photo').hidden=next!=='photo'
  canvas.setAttribute('aria-label',next==='studio'?'Hummer in the portrait room':next==='photo'?'Photo view':'Hummer’s 3D adventure')
  if(next==='home')updateHome()
  hud.reset()
  near=null
  action=''
  setEnding(false)
  focus(next==='home'?$('#play'):canvas)
}

async function begin(next,fresh=false){
  if(loading)return
  if(dialog)dismiss(false)
  controls.clear()
  loading=true
  lastStart={next,fresh}
  notify('')
  loader.querySelector('span').textContent=next==='studio'?'Brushing Hummer…':'Waking Hummer…'
  loader.hidden=false
  lockBackground()
  try{
    if(!game){
      const {createGame}=await import('./game.js')
      game=await createGame({canvas,audio,notify,win,draw})
    }
    game.motion(motion())
    if(next==='studio'){
      await game.studio()
      pressed(scarf,false)
      selectView('full')
      coat.value=100
      updateCoat()
      for(const button of moods)pressed(button,false)
    }else{
      await game.start(fresh)
      sunset=false
    }
    loading=false
    loader.hidden=true
    lockBackground()
    changeMode(next)
    if(document.hidden&&next==='game')openPanel('pause')
  }catch(error){
    console.error('Unable to load Hummer',error)
    loading=false
    loader.hidden=true
    game?.home()
    lockBackground()
    changeMode('home')
    openPanel('error')
  }
}
function home(){
  if(dialog)dismiss(false)
  notify('')
  game?.home()
  changeMode('home')
}
onClick('#play',()=>begin('game'))
onClick('#meet',()=>begin('studio'))
onClick('#leave-studio',home)

// One modal surface handles the map, move picker and pause screens. Keep
// the simulation stopped between nested screens and restore focus on exit.
function openPanel(name,options={}){
  if(loading||ending)return
  notify('')
  controls.clear()
  if(!dialog)returnTo=document.activeElement
  else stack.push({name:dialog,trigger:document.activeElement?.dataset.command})
  dialog=name
  if(!paused&&mode==='game'){
    paused=true
    game.pause(true)
    audio.setPaused(true)
  }
  lockBackground()
  panel.className='panel '+name
  panel.replaceChildren()
  if(name==='journal'){
    showJournal(panel,game.snapshot(),target=>{
      dismiss(false)
      game.track(target)
      focus(canvas)
    },back)
    if(options.butterflies)panel.querySelector('[data-show=butterfly]').click()
  }else{
    panel.innerHTML=menu(name,{enabled:enabled(),motion:motion(),touch:touch(),saved:!!readProgress(),inGame:mode==='game',...options})
    if(name==='moves'){
      for(const button of panel.querySelectorAll('[data-action]'))pressed(button,button.dataset.action===action)
    }
  }
  shade.hidden=false
  panel.scrollTop=0
  focus(options.trigger?panel.querySelector('[data-command="'+options.trigger+'"]'):panel)
}
function dismiss(restore=true){
  stack=[]
  dialog=''
  shade.hidden=true
  panel.replaceChildren()
  lockBackground()
  if(paused){
    paused=false
    audio.setPaused(false)
    game.pause(false)
  }
  if(restore)focus(returnTo?.isConnected&&returnTo!==body?returnTo:mode==='home'?$('#play'):canvas)
}
function back(){
  const previous=stack.pop()
  if(!previous)return dismiss()
  dialog=''
  const origin=returnTo
  openPanel(previous.name,previous)
  returnTo=origin
}
function act(name){
  if(dialog==='moves')dismiss(false)
  active()?.act(name)
  if(mode==='game')focus(canvas)
}
onClick('#shade',event=>{if(event.target===shade)back()})
onClick('#panel',event=>{
  const button=event.target.closest('button')
  if(!button)return
  const {command,action,guide}=button.dataset
  if(guide)return switchGuide(panel,button)
  if(action)return act(action)
  if(!command)return
  if(command==='close')back()
  else if(command==='home')home()
  else if(command==='new')begin('game',true)
  else if(command==='retry')begin(lastStart.next,lastStart.fresh)
  else if(command==='reset'){
    dismiss(false)
    game.resetPosition()
    focus(canvas)
  }else openPanel(command)
})
panel.addEventListener('change',event=>{
  const {setting}=event.target.dataset
  if(setting)setPreference(setting,setting==='motion'?!event.target.checked:event.target.checked)
})
for(const [selector,name] of [['#how','how'],['#settings','settings'],['#pause','pause'],['#quest','journal'],
  ['#mapBtn','journal'],['#moves','how'],['#acts','moves']])onClick(selector,()=>openPanel(name))
onClick('#butterflies',()=>openPanel('journal',{butterflies:true}))
onClick('#tracker',()=>{active()?.face();focus(canvas)})
onClick('#meow',()=>act('meow'))
onClick('#near',()=>{if(near)act(near.action)})

function selectView(name){
  game.view(name)
  for(const node of angles)pressed(node,node.dataset.angle===name)
}
function updateCoat(){
  game.fur(coat.valueAsNumber/100)
  coat.style.setProperty('--coat',coat.value+'%')
  coat.setAttribute('aria-valuetext',coat.value+'% fluffy')
}
coat.addEventListener('input',updateCoat)
for(const button of document.querySelectorAll('[data-fullness]')){
  button.addEventListener('click',()=>{
    coat.value=button.dataset.fullness
    updateCoat()
  })
}
for(const node of angles)node.addEventListener('click',()=>selectView(node.dataset.angle))
onClick('#scarf',()=>{
  const on=scarf.getAttribute('aria-pressed')!=='true'
  pressed(scarf,on)
  game.scarf(on)
})
for(const button of moods)button.addEventListener('click',()=>act(button.dataset.action))

function photo(on){
  controls.clear()
  game.setPhoto(on)
  changeMode(on?'photo':'game')
  pressed($('#selfie'),false)
  pressed($('#light'),sunset)
  notify('')
}
async function capture(){
  if(capturing||mode!=='photo')return
  capturing=true
  $('#capture').setAttribute('aria-busy','true')
  try{
    await game.capture()
    notify('Photo saved')
  }catch(error){
    console.error(error)
    notify('Couldn’t save the photo. Try again.')
  }finally{
    capturing=false
    $('#capture').removeAttribute('aria-busy')
  }
}
onClick('#view',()=>photo(true))
onClick('#back-photo',()=>photo(false))
onClick('#capture',capture)
onClick('#selfie',()=>{
  game.portrait()
  pressed($('#selfie'),$('#selfie').getAttribute('aria-pressed')!=='true')
})
onClick('#light',()=>{
  sunset=game.light()
  pressed($('#light'),sunset)
})

function trap(event){
  const nodes=[...panel.querySelectorAll('button:not([disabled]),input,a[href]')].filter(el=>el.tabIndex>=0&&el.getClientRects().length)
  if(!nodes.length)return
  const current=nodes.indexOf(document.activeElement)
  if(current<0||current===(event.shiftKey?0:nodes.length-1)){
    event.preventDefault()
    focus(event.shiftKey?nodes.at(-1):nodes[0])
  }
}
window.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.isComposing||ending||loading)return
  const {code}=event
  const action=keys.get(code)
  if(dialog){
    if(code==='Tab')return trap(event)
    if(event.repeat)return
    if(code==='Escape'||(dialog==='journal'&&code==='KeyM')||(dialog==='moves'&&code==='KeyQ')){
      event.preventDefault()
      back()
    }else if(dialog==='moves'&&action){
      event.preventDefault()
      act(action)
    }
    return
  }
  if(mode==='home')return
  if(event.target===coat&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(code))return
  if(code==='Space'&&event.target.closest('button,input')&&event.target.matches(':focus-visible'))return
  if(controls.key(code)){
    if(code.startsWith('Shift'))return // Preserve reverse tab navigation.
    event.preventDefault()
    if(mode==='game'&&event.target!==canvas)focus(canvas)
    return
  }
  if(['Equal','NumpadAdd','Minus','NumpadSubtract'].includes(code)){
    event.preventDefault()
    game.zoom(code==='Minus'||code==='NumpadSubtract'?.9:1/.9)
    return
  }
  if(event.repeat)return
  if(code==='Escape'){
    if(mode==='game')openPanel('pause')
    else if(mode==='photo')photo(false)
    else home()
  }else if(mode==='photo'){
    if(code==='KeyV')photo(false)
    else if(code==='Digit1')$('#selfie').click()
    else if(code==='Digit2')$('#light').click()
    else if(code==='Space')capture()
    else return
  }else if(action)act(action)
  else if(mode==='game'){
    if(code==='Space')game.jump(true)
    else if(code==='KeyQ')openPanel('moves')
    else if(code==='KeyM')openPanel('journal')
    else if(code==='KeyV')photo(true)
    else if(code==='KeyX')game.face()
    else return
  }else if(mode==='studio'&&['Digit1','Digit2','Digit3'].includes(code))angles[Number(code.at(-1))-1].click()
  else return
  event.preventDefault()
})

window.addEventListener('blur',controls.clear)
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)return
  controls.clear()
  if(mode==='game'&&!dialog)openPanel('pause')
})
