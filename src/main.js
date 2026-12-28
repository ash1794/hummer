import './style.css'
import './cover.css'
import './play.css'
import {shareCue} from './share-cue.js'
import {showCard} from './scorecard.js'
import {attempt,invite,showAttempt} from './challenge.js'
import './challenge.css'
import {classHud} from './class-ui.js'
import {scarves} from './wardrobe.js'
import {intermission,results} from './class-panel.js'
import {recordRun} from './class-score.js'
import {icon,drawIcons} from './icons.js'
import {actions,actionForKey,quietMoves} from './actions.js'
import {cats,randomSeed} from './layout.js'
import {damagedSlot,distance,readProgress,sessionOnly} from './progress.js'
import {metres} from './scale.js'
import {scoreHud} from './score-hud.js'
import {showJournal} from './journal.js'
import {createAudio} from './audio.js'
import {setupSharing} from './sharing.js'
import {menu,moveButtons,switchGuide,updateBandanas} from './menus.js'
import {createControls} from './controls.js'
import {createHud} from './hud.js'
import {showLoading} from './loading.js'

const $=selector=>document.querySelector(selector)
const body=document.body,canvas=$('#world'),panel=$('#panel'),shade=$('#shade')
const loader=$('#loading'),toast=$('#notice'),coat=$('#coat'),scarf=$('#scarf')
const angles=[...document.querySelectorAll('#angles button')]
const hinted=new Set()
const audio=createAudio()
$('#actions').innerHTML=moveButtons(true)
$('#moods').innerHTML=moveButtons()
const moves=[...document.querySelectorAll('#actions button')]
const moods=[...document.querySelectorAll('#moods button')]
const hud=createHud()
const score=scoreHud($('#hud'))
const rng=randomSeed()
drawIcons()
for(let i=0;i<24;i++){
  const glint=document.createElement('i')
  glint.style.cssText='--r:'+(1.5+rng()*4)+'px;--duration:'+(6+rng()*11)+'s;--delay:'+(-rng()*9)+'s;--x:'+(rng()*100-8)+'%;--y:'+(rng()*110)+'%'
  $('.pollen').append(glint)
}
let game,mode='home',dialog='',returnTo,stack=[],lastStart,challenge,late
const sharing=setupSharing(allowed=>game?.share?.(allowed))
let loading=false,ending=false,capturing=false,paused=false,sunset=false
let near=null,action='',toastTimer,invited=-1,pendingHint,lastArea
const active=()=>!dialog&&!loading&&!ending&&mode!=='home'?game:null
const controls=createControls({canvas,pad:$('#pad'),leap:$('#leap'),active,playing:()=>mode==='game'})
const bellHud=classHud($('#hud'),friend=>begin('game',false,0,{friend}),trigger,()=>{
  active()?.face()
  focus(canvas)
},controls.bindJump)
const cueScreen=shareCue($('#idleCard'),panel,()=>!controls.moving()&&!ending&&!loading)
const pressed=(node,on)=>node.setAttribute('aria-pressed',String(on))
const onClick=(selector,callback)=>$(selector).addEventListener('click',callback)
// Let a scrollable dialog reveal the target on Tab wrap or when a
// nested panel closes. Returning to the canvas keeps the viewport still.
const focus=node=>node?.focus({preventScroll:!panel.contains(node)})
const touchMedia=matchMedia('(pointer: coarse)')
const motionMedia=matchMedia('(prefers-reduced-motion: reduce)')
const preference='hummer.controls.v1'
const prefs={},tried=new Set()
try{
  const record=JSON.parse(localStorage.getItem(preference))
  if(record&&typeof record==='object'&&!Array.isArray(record)){
    for(const key of ['touch','motion','sound','names','hints','starter'])
      if(typeof record[key]==='boolean')prefs[key]=record[key]
    if(Array.isArray(record.tried)){
      for(const name of record.tried)if(typeof name==='string'&&Object.hasOwn(actions,name))tried.add(name)
      prefs.tried=[...tried]
    }
  }
}catch{}
const touch=()=>prefs.touch??touchMedia.matches
const motion=()=>prefs.motion??!motionMedia.matches
const enabled=()=>prefs.sound!==false
function savePreferences(){
  try{localStorage.setItem(preference,JSON.stringify(prefs))}catch{}
}
function setPreference(key,value){
  prefs[key]=value
  savePreferences()
  applyPreferences()
}
function applyPreferences(){
  body.dataset.motion=motion()?'on':'off'
  body.dataset.touch=String(touch())
  hud.setMoves(!!prefs.names)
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
// WebKit may require the click after a touch, or another gesture after an
// interruption. unlock() resumes only an active, non-running context.
for(const type of ['pointerdown','touchend','keydown','click'])window.addEventListener(type,audio.unlock,true)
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
  if(next)cueScreen('ending')
  else{
    $('#reunion').hidden=true
    cueScreen(mode)
  }
  body.classList.toggle('ending',next)
  if(next)notify('')
}
function setAction(next){
  if(next===action)return
  action=next
  if(mode==='studio'||mode==='game'){
    for(const button of mode==='studio'?moods:moves)pressed(button,button.dataset.action===action)
  }
}
// The five invitations introduce social moves. Briefly light up one other
// move at a quiet stop. In free roam, let the player's surroundings lead.
function suggestMove({state,area,place},free){
  const count=state.friends.length
  if(invited>=0&&count>invited)pendingHint=quietMoves[count-1]
  invited=count
  const unseen=name=>!tried.has(name)&&!hinted.has(name)
  if(free&&lastArea&&area!==lastArea)pendingHint=quietMoves.find(unseen)
  lastArea=area
  if(prefs.hints===false||near||action||place||!toast.hidden||controls.moving())return
  if(free){
    const friend=cats.find((cat,i)=>!state.friends.includes(i)&&metres(distance(state.player,cat))<2)
    if(friend)pendingHint=friend.action
  }
  if(pendingHint&&unseen(pendingHint)){
    hinted.add(pendingHint)
    hud.reveal(pendingHint,true)
  }
  pendingHint=null
}
const storageNotice='Progress is temporary. Reloading will lose this run.'
let warned=false,openingFrame
function draw(frame){
  // present() finishes while the loader still owns focus. Publish that
  // frame after resetting the controls, before revealing a stale mission.
  if(loading){openingFrame=frame;return}
  if(dialog)return
  setAction(frame.action||'')
  if(mode!=='game')return
  if(late&&frame.round){
    const f=frame.round
    bellHud.update(f,late.friend)
    if(f.done&&!late.result){
      const session=late
      session.result=recordRun(f,session.friend)
      // Let the last game frame finish before moving the cast into the photo.
      queueMicrotask(()=>{if(late===session&&!dialog)openPanel('classResult')})
    }
    return
  }
  if(challenge){
    const result=frame.result
    if(!result.active&&result.amount>0)return openPanel('lineResult',{result})
    near=challenge.prompt(result)
    hud.update(frame,true,near,null,false)
    score.update({...result,hint:'',hintAction:''})
    return
  }
  if(!warned&&sessionOnly()&&!frame.ending){warned=true;notify(storageNotice)}
  setEnding(!!frame.ending)
  if(ending){score.reset();return}
  const free=game.roaming()
  near=frame.near
  if(near?.optional){
    if(prefs.hints===false||tried.has(near.action))near=null
  }else if(free||frame.place?.inside)near=null
  hud.update(frame,free,near,tried,prefs.hints!==false)
  if(frame.result)score.update(prefs.hints===false?{...frame.result,hint:'',hintAction:''}:frame.result)
  suggestMove(frame,free)
}
function win(){
  setEnding(true)
  const note=$('#reunion-warning')
  note.hidden=!sessionOnly()
  note.textContent=note.hidden?'':storageNotice
  $('#reunion').hidden=false
  $('#announcement').textContent='Sunset catnap complete. All five friends are here.'
  focus(canvas)
}
function leaveSunset(showRun){
  if(!ending)return
  const photo=showRun?game.sunsetPhoto():null
  if(!game.leaveSunset())return
  setEnding(false)
  focus(canvas)
  if(showRun)openPanel('finish',{photo})
}
onClick('#your-run',()=>leaveSunset(true))
onClick('#explore-again',()=>leaveSunset(false))
onClick('#save-sunset',()=>capture(true))

const adventureGoal=$('#play em').textContent
function updateHome(){
  bellHud.updateTitle()
  const save=readProgress()
  $('#play small').textContent=save?'Continue':'Story'
  const invitedAll=Array.isArray(save?.friends)&&cats.every((_,i)=>save.friends.includes(i))
  $('#play em').textContent=!invitedAll?adventureGoal:
    save.finished===true?'Sunset nap complete. Keep exploring.':'Nap together at the amphitheatre.'
}
updateHome()
function lockBackground(){
  const inert=loading||!!dialog
  for(const element of document.querySelectorAll('#home,.tools,#hud,#photo,#studio,#world,#reunion'))element.inert=inert
  body.classList.toggle('overlay',!!dialog)
}
function changeMode(next){
  controls.clear()
  mode=body.dataset.mode=next
  if(next!=='game'){challenge=null;late=null}
  body.toggleAttribute('data-late',!!late)
  body.toggleAttribute('data-line',!!challenge)
  cueScreen(challenge||late?'line':next)
  audio.setScene(mode)
  $('#hud').hidden=next!=='game'
  $('#studio').hidden=next!=='studio'
  $('#photo').hidden=next!=='photo'
  canvas.setAttribute('aria-label',next==='studio'?'Hummer in the portrait room':next==='photo'?'Photo view':'Hummer’s 3D adventure')
  if(next==='home')updateHome()
  hud.reset()
  score.reset()
  invited=-1
  lastArea=pendingHint=null
  near=null
  action=null
  setEnding(false)
  focus(next==='home'?($('#beat')||$('#late')):canvas)
}

async function begin(next,fresh=false,target=0,round=null,explore){
  if(loading)return
  if(dialog)dismiss(false)
  controls.clear()
  loading=true
  openingFrame=null
  lastStart={next,fresh,target,round,explore}
  notify('')
  lockBackground()
  // An immediate retry must clear the old attempt before the next frame.
  const launch=game?.hasScene(next,!!round)?null:
    showLoading(loader,next,next==='game'&&!round&&!target&&!fresh&&!!readProgress(),target,!!round,explore)
  try{
    if(launch){
      const createGame=await launch.prepare(!game)
      if(!game)game=await createGame({canvas,audio,notify,win,draw,sharing})
    }
    game.motion(motion())
    if(next==='studio'){
      const item=await game.studio(prefs.starter===true)
      pressed(scarf,!!item)
      selectView('full')
      coat.value=100
      updateCoat()
    }else{
      challenge=target?attempt(target):null
      late=round?{friend:round.friend}:null
      await game.start(fresh,!!challenge,prefs.starter===true,!!late,explore)
      if(fresh){
        delete prefs.starter
        hinted.clear()
        tried.clear()
        delete prefs.tried
        savePreferences()
      }
      sunset=false
    }
    loading=false
    launch?.close()
    lockBackground()
    changeMode(next)
    if(openingFrame)draw(openingFrame)
    else if(late)bellHud.update(game.classState,late.friend)
    openingFrame=null
    if(document.hidden&&next==='game')openPanel('pause')
    else if(explore&&prefs.hints!==false&&toast.hidden){
      const cost=scarves[0].cost
      notify(game.purse.coins<cost?'Find butterflies for coins. Your first bandana unlocks at '+cost+'.':
        'Choose a bandana in Pause. Explore new rooms for coins.')
    }
  }catch(error){
    openingFrame=null
    const cancelled=launch?.cancelled
    loading=false
    launch?.close()
    game?.home()
    lockBackground()
    changeMode('home')
    if(cancelled){
      const source=next==='studio'?$('#meet'):round?$('#late'):explore?$('#roamStart'):target&&$('#beat')||$('#play')
      focus(source?.getClientRects().length?source:$('#play'))
      return
    }
    console.error('Unable to load Hummer',error)
    openPanel('error',{offline:!navigator.onLine})
  }
}
function home(){
  if(dialog)dismiss(false)
  notify('')
  game?.home()
  changeMode('home')
}
const startWalk=(roaming,fresh=false)=>begin('game',fresh,0,null,roaming)
invite($('#late'),target=>begin('game',false,target))
$('#hud').insertAdjacentHTML('afterbegin','<div id="lineTarget">Beat <b></b> pts<small></small></div>')
onClick('#play',()=>startWalk(false))
onClick('#roamStart',()=>startWalk(true))
onClick('#meet',()=>begin('studio'))
onClick('#leave-studio',home)

// One modal surface handles the map and pause screens. Keep
// the simulation stopped between nested screens and restore focus on exit.
function openPanel(name,options={}){
  if(loading||ending)return
  if(challenge&&name!=='lineResult')name='linePause'
  if(late)name=late.result?'classResult':'classPause'
  notify('')
  controls.clear()
  const photo=dialog==='finish'?panel.querySelector('.sunset-photo'):options.photo
  if(!dialog)returnTo=document.activeElement
  else stack.push({name:dialog,trigger:document.activeElement?.dataset.command,photo})
  dialog=name
  cueScreen(name)
  if(!paused&&(mode==='game'||name==='photo-review')){
    paused=true
    game.pause(true)
    if(name==='classResult')audio.setScene('home')
    else audio.setPaused(true)
  }
  lockBackground()
  panel.className='panel '+name
  panel.replaceChildren()
  if(late){
    if(late.result)results(panel,game.groupPhoto(),late.result)
    else intermission(panel,game.classState)
  }else if(challenge)showAttempt(panel,challenge.target,options.result,game.purse.bestLine)
  else if(name==='photo-review'){
    panel.innerHTML=`<span class="sr-only" id="panel-name">Review photo</span>
      <img alt="Your captured photo of Hummer">
      <div><button id="retake" class="small-button" data-command="close">Retake</button>
        <button id="save-photo" class="gold">Save</button></div>`
    panel.querySelector('img').src=URL.createObjectURL(photo)
    onClick('#save-photo',()=>{
      savePhoto(photo)
      dismiss()
    })
  }else if(name==='journal'){
    showJournal(panel,game.snapshot(),target=>{
      dismiss(false)
      game.track(target)
      focus(canvas)
    },back)
    if(options.butterflies)panel.querySelector('[data-show=butterfly]').click()
  }else{
    panel.innerHTML=menu(name,{enabled:enabled(),motion:motion(),touch:touch(),hints:prefs.hints!==false,
      saved:mode==='home'&&(!!readProgress()||damagedSlot()),damaged:damagedSlot(),purse:game?.purse,roaming:game?.roaming(),inGame:mode==='game',state:name==='finish'?game.snapshot():null,...options})
  }
  if((name==='pause'||name==='finish')&&sessionOnly()){
    const note=document.createElement('small')
    note.className='storage-note'
    note.setAttribute('role','status')
    note.textContent=storageNotice
    panel.querySelector('h2').append(note)
  }
  if(name==='coffee')$('#upi').value=$('#coffee').dataset.upi
  if(name==='card')showCard($('#scorecard'),game.snapshot(),photo)
  if(name==='finish'){
    if(photo){
      photo.className='sunset-photo'
      photo.setAttribute('role','img')
      photo.setAttribute('aria-label','Hummer and all five friends asleep at the amphitheatre at sunset.')
      $('.sun-medal').replaceWith(photo)
    }
    $('.end-credit').append($('#home .maker').cloneNode(true))
  }
  shade.hidden=false
  panel.scrollTop=0
  focus(options.trigger?panel.querySelector('[data-command="'+options.trigger+'"]'):panel)
}
function dismiss(restore=true){
  if(dialog==='photo-review')URL.revokeObjectURL(panel.querySelector('img').src)
  stack=[]
  dialog=''
  cueScreen(challenge||late?'line':mode)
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
  if(dialog==='lineResult'||dialog==='classResult')return home()
  const previous=stack.pop()
  if(!previous)return dismiss()
  dialog=''
  const origin=returnTo
  openPanel(previous.name,previous)
  returnTo=origin
}
function trigger(name){
  if(!active()||!late)return
  if(name==='jump'){game.jump(false);focus(canvas)}
  else act(name)
}
function act(name){
  if(late&&action===name&&game.classState?.lead?.want===name)return
  if(challenge&&action===name&&near?.action===name)return
  if(!active()?.act(name)||mode!=='game')return
  // Stop for a stationary move or invitation even with a thumb still
  // on the stick. A plain meow or pounce can happen on the run.
  if(near?.action===name||!actions[name].mobile)controls.clear()
  if(late){focus(canvas);return}
  if(!challenge&&!tried.has(name)){
    tried.add(name)
    prefs.tried=[...tried]
    savePreferences()
  }
  hud.reveal(name)
  if(!document.activeElement?.matches('#actions button:focus-visible'))focus(canvas)
}
function toggleRoam(){
  if(!active())return
  game.roam(!game.roaming())
  near=null
  pendingHint=null
  hud.changeRoam(game.roaming(),tried)
  notify('')
  focus(canvas)
}
function useDoor(){
  if(!active()||$('#door').hidden)return
  controls.clear()
  notify('')
  game.door()
  focus(canvas)
}
onClick('#shade',event=>{if(event.target===shade)back()})
async function copyUpi(){
  const field=$('#upi'),message=$('.copy-status')
  try{
    await navigator.clipboard.writeText(field.value)
    message.textContent='UPI ID copied.'
  }catch{
    if(!field.isConnected)return
    field.focus()
    field.select()
    field.setSelectionRange(0,field.value.length)
    message.textContent='Select the ID above and copy it.'
  }
}
onClick('#panel',event=>{
  const button=event.target.closest('button')
  if(!button)return
  const {command,guide}=button.dataset
  if(guide)return switchGuide(panel,button)
  if(!command)return
  if(command==='close')back()
  else if(command==='copy-upi')copyUpi()
  else if(command==='home')home()
  else if(command==='bandana'){
    if(game?.cycleBandana(Number(button.dataset.bandana)))updateBandanas(panel,game.purse)
  }
  else if(command==='adventure'||command==='roam')startWalk(command==='roam')
  else if(command==='new')startWalk(false,true)
  else if(command==='retry')begin(lastStart.next,lastStart.fresh,lastStart.target,lastStart.round,lastStart.explore)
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
for(const [selector,name] of [['#how','how'],['#settings','settings'],['#coffee','coffee'],['#pause','pause'],['#quest','journal'],
  ['#mapBtn','journal'],['#moves','how']])onClick(selector,()=>openPanel(name))
onClick('#butterflies',()=>openPanel('journal',{butterflies:true}))
onClick('#idleCard',()=>{
  if(!active())return
  focus(canvas)
  openPanel('card')
})
onClick('#tracker',()=>{active()?.face();focus(canvas)})
onClick('#acts',()=>setPreference('names',!prefs.names))
onClick('#roam',toggleRoam)
onClick('#door',useDoor)
controls.bindJump($('#near'),()=>near?.action==='jump'&&!near.holding)
onClick('#near',()=>{
  if(!near)return
  if(near.action==='jump'){
    if(near.holding)game.releaseJump()
    else game.jump(false)
    return
  }
  act(near.action)
})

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
  const item=game.toggleCloth(on)
  pressed(scarf,!!item)
  if(!readProgress()){
    prefs.starter=!!item
    savePreferences()
  }
  notify(item?item.name+' bandana · Wearing it on campus':'Bandana off')
})
for(const button of [...moods,...moves])button.addEventListener('click',()=>act(button.dataset.action))

function photo(on){
  controls.clear()
  game.setPhoto(on)
  changeMode(on?'photo':'game')
  pressed($('#selfie'),false)
  pressed($('#light'),sunset)
  notify('')
}
function savePhoto(file){
  const a=document.createElement('a')
  const url=a.href=URL.createObjectURL(file)
  a.download=file.name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
  notify('Photo saved')
}
async function capture(group=false){
  if(capturing||dialog||(group?$('#reunion').hidden:mode!=='photo'))return
  const button=$(group?'#save-sunset':'#capture')
  capturing=true
  button.setAttribute('aria-busy','true')
  try{
    const photo=await game.capture()
    if(group)savePhoto(photo)
    else if(mode==='photo')openPanel('photo-review',{photo})
  }catch(error){
    console.error(error)
    notify('Couldn’t save the photo. Try again.')
  }finally{
    capturing=false
    button.removeAttribute('aria-busy')
  }
}
onClick('#view',()=>photo(true))
onClick('#back-photo',()=>photo(false))
onClick('#capture',()=>capture())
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
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.isComposing||loading)return
  const code=event.code||(/^[a-z]$/i.test(event.key)?'Key'+event.key.toUpperCase():event.key)
  if(ending){
    if(code==='Escape'&&!event.repeat&&!$('#reunion').hidden){
      event.preventDefault()
      leaveSunset(false)
    }
    return
  }
  const action=code.startsWith('Key')&&actionForKey(code.slice(3))
  if(dialog){
    if(code==='Tab')return trap(event)
    if(event.repeat)return
    if(code==='Escape'||(dialog==='journal'&&code==='KeyM')){
      event.preventDefault()
      back()
    }
    return
  }
  if(mode==='home')return
  if(event.target===coat&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(code))return
  if(code==='Space'&&event.target.closest('button,input')&&event.target.matches(':focus-visible'))return
  if(controls.key(code,event.repeat)){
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
    if(mode==='game'&&!late&&!challenge&&prefs.names){
      setPreference('names',false)
      focus(canvas)
    }else if(mode==='game')openPanel('pause')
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
    if((challenge||late&&code!=='KeyX')&&code!=='Space')return
    if(code==='Space')game.jump(true)
    else if(code==='KeyQ')$('#acts').click()
    else if(code==='KeyO')toggleRoam()
    else if(code==='KeyB')useDoor()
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
