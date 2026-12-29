import {LuauState} from '/vm/index.js'
import {makeScene} from './scene.js'
const $=id=>document.getElementById(id)
const canvas=$('game'), modal=$('modal'), held=new Set(),storageKey='hummer.local.luau.1'
let sim,scene,map,s={mode:'home'},loaded=false,starting=false,pending={},touch=matchMedia('(pointer:coarse)').matches
let lastTime=0,savedAt=0,sceneKey='',frameURL='',moveId=null,lookId=null,padX=0,padZ=0,fromX=0,fromY=0,leapId=null
let pressedButton=null
let muted=false,photoCount=0,fatal=false,dialogKind='',soundUnlocked=false
const audio=new Map()
function sound(src,volume,loop=false){
  let node=audio.get(src)
  if(!node){
    node=new Audio('/assets/'+src)
    node.loop=loop
    audio.set(src,node)
  }
  node.muted=muted
  node.volume=volume
  if(!loop)node.currentTime=0
  if(node.paused)node.play().catch(()=>{})
  return node
}
function unlock(){
  if(!soundUnlocked) {
    soundUnlocked=true
    sound('garden.wav',.38,true)
  }
}
function cue(name){
  if(muted||!soundUnlocked)return
  if(name==='meow'||name==='invite')sound('mew'+Math.floor(Math.random()*9)+'.mp3',.65)
  if(name==='purr')sound('purr.wav',.55)
}
function clearInput(){
  held.clear();padX=padZ=0;moveId=lookId=leapId=null
  $('pad').firstElementChild.style.transform=''
}
function issue(fields){Object.assign(pending,fields)}
function fail(e){
  console.error(e);fatal=true;clearInput()
  $('loading').textContent='Preview stopped. '+e.message
  $('loading').hidden=false
}
async function enter(mode){
  if(!loaded||starting)return
  starting=true
  clearInput()
  if(modal.open)modal.close()
  dialogKind=''
  unlock()
  $('print').hidden=true
  $('moves').classList.remove('open')
  photoCount=0
  if(mode!=='home'){
    $('loading').hidden=false
    $('loading').textContent=mode==='studio'?'Getting Hummer ready…':'Opening campus…'
    try{await scene.ready(mode)}catch(e){fail(e);return}
  }
  $('loading').hidden=true
  pending={mode,save:true}
  sceneKey=''
  frameURL=''
  starting=false
  lastTime=performance.now()
}
function shutter(){
  return scene.photograph(s)
}
function act(cmd){
  if(cmd==='sound'){
    muted=!muted
    for(const a of audio.values())a.muted=muted
    for(const e of document.querySelectorAll('[data-cmd="sound"]'))e.textContent=muted?'Sound on':'Mute'
  }else if(cmd==='resume'){
    if(modal.open)modal.close()
    if(s.paused)issue({pause:true})
    dialogKind=''
    clearInput();lastTime=performance.now()
  }else if(cmd==='moves')$('moves').classList.toggle('open')
  else if(cmd==='save'){
    const a=document.createElement('a')
    a.href=frameURL;a.download='Hummer-'+Date.now()+'.jpg';a.click()
  }else if(cmd==='focus'||cmd==='door')issue({[cmd]:true})
  else if(cmd==='shot'){
    frameURL=shutter()
    showModal('shot')
  }else if(['pause','map','wardrobe','help'].includes(cmd))showModal(cmd)
}
const btn=(cmd,text,gold=false)=>'<button data-cmd="'+cmd+'" class="'+(gold?'gold':'')+'">'+text+'</button>'
function showModal(kind){
  clearInput()
  if(s.mode!=='home'&&!s.paused&&kind!=='finish')issue({pause:true,save:true})
  dialogKind=kind
  let title='',body='',tail=btn('resume',kind==='shot'?'Retake':'Back')
  if(kind==='pause'){
    title='Taking a break'
    body='<div class="buttons">'+btn('resume','Resume',true)+btn('sound',muted?'Sound on':'Mute')+btn('help','How to play')+
      (s.round?'<button data-mode="class">Restart round</button>':btn('wardrobe','Bandanas'))+'<button data-mode="home">Choose a mode</button></div>'
    tail=''
  }else if(kind==='help'){
    title='How to play'
    body='<p>Walk with WASD, hold Shift to run and drag to look. On touch screens, push the left stick further to run.</p><p>Tap Space or Jump for a hop. Hold, aim and release for a longer leap. Press X to face your next stop, B at a door or M to open the map.</p><p>In Adventure, walk up to each cat and use the move in gold. In Late to class, jump beside a pair and hold still in the requested pose.</p>'
  }else if(kind==='map'){
    title='Field journal'
    const st=s.story
    body='<p>'+st.friends+' / 5 friends · '+st.butterflies+' / 30 butterflies · '+st.perches+' / 6 perches</p><img src="/assets/Journal.png" alt="Map of campus"><div class="journal">'+
      [['cat',map.friends],['room',map.rooms],['perch',map.perches]].flatMap(([kind,list])=>list.map((m,i)=>'<button data-mark="'+kind+'" data-index="'+(i+1)+'">'+m.name+'</button>')).join('')+'</div>'
  }else if(kind==='wardrobe'){
    title='Bandanas'
    const coins=s.story?.coins??lastSave?.walk?.purse?.coins??0
    body='<p>'+coins+' Meowcoins</p><div class="buttons">'+['No bandana','Sky','Brick','Jamun','Peacock','Marigold'].map((name,i)=>{
      const price=[0,0,30,140,360,720][i]
      return '<button data-wear="'+(i-2)+'" '+(s.cloth===i-2?'class="gold" ':'')+(price>coins?'disabled':'')+'>'+name+(price>coins?' · '+price+' coins':'')+'</button>'
    }).join('')+'</div>'
  }else if(kind==='shot'){
    title='A moment on campus'
    body='<img alt="Photo preview" src="'+frameURL+'">'+btn('save','Save photo',true)
  }else if(kind==='finish'){
    frameURL=shutter()
    title=s.round?s.round.count+' / 8 · Late to class':'Sunset catnap'
    const result=s.round?'Best so far · '+s.round.best.count+' / 8 in '+(s.round.best.tenths/10).toFixed(1)+'s':'All five friends made it.'
    body='<p>'+result+'</p><img src="'+frameURL+'" alt="Group portrait"><div class="buttons">'+btn('save','Save photo')+'<button class="gold" data-mode="'+(s.round?'class':'roam')+'">'+(s.round?'Play again':'Keep exploring')+'</button><button data-mode="home">Choose a mode</button></div>'
    tail=''
  }
  modal.innerHTML='<h2>'+title+'</h2>'+body+tail
  if(!modal.open)modal.showModal()
}
modal.addEventListener('cancel',e=>{e.preventDefault();if(dialogKind!=='finish')act('resume')})
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||!loaded)return
  if(e.detail>0&&pressedButton===b){pressedButton=null;return}
  const d=b.dataset
  if(d.mode)enter(d.mode)
  else if(d.cmd)act(d.cmd)
  else if(d.move){
    issue(d.move==='jump'?{tap:true}:{action:d.move});$('moves').classList.remove('open')
  }else if(d.angle)issue({view:Number(d.angle)})
  else if(d.wear){issue({wear:Number(d.wear),save:true});act('resume')}
  else if(d.mark){issue({mark:d.mark,index:Number(d.index)});act('resume')}
})
const down=(...keys)=>keys.some(k=>held.has(k))
addEventListener('keydown',e=>{
  if(!loaded||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return
  const k=e.code
  if(modal.open){
    if(k==='Space'&&dialogKind==='shot'){e.preventDefault();act('save')}
    if(k==='Enter'&&dialogKind==='pause'){e.preventDefault();act('resume')}
    return
  }
  if(s.mode==='home'){
    const mode={Enter:'adventure',KeyA:'adventure',KeyT:'class',KeyO:'roam',KeyH:'studio',Space:'adventure'}[k]
    if(mode&&document.activeElement.tagName!=='BUTTON'){e.preventDefault();enter(mode)}
    if(k==='Slash')act('help')
    return
  }
  if(k==='Escape'||k==='Tab'){e.preventDefault();s.mode==='studio'?enter('home'):act('pause');return}
  if(e.target.tagName==='BUTTON'&&k==='Enter')return
  touch=false
  if(k==='Space'||k.startsWith('Arrow'))e.preventDefault()
  held.add(k)
  if(k==='Space')pending.tap=true
  else if(k==='KeyM'&&s.story)act('map')
  else if(k==='KeyB'||k==='Enter')act('door')
  else if(k==='KeyV')act('shot')
  else if(k==='KeyX')act('focus')
  else if(k==='KeyO'&&s.story)enter(s.mode==='roam'?'adventure':'roam')
  else if(k.startsWith('Digit')&&s.mode==='studio')issue({view:Math.min(2,Math.max(0,Number(k.at(-1))-1))})
  else{
    const m=map.moves.find(m=>'Key'+m.key===k)
    if(m)issue({action:m.id})
  }
})
addEventListener('keyup',e=>held.delete(e.code))
addEventListener('blur',()=>{if(!modal.open&&s.mode!=='home'&&!starting)act('pause');clearInput()})
document.addEventListener('visibilitychange',()=>{
  for(const a of audio.values())a.muted=muted||document.hidden
})
function stick(e){
  const r=$('pad').getBoundingClientRect()
  padX=(e.clientX-r.x-r.width/2)/(r.width*.32)
  padZ=-(e.clientY-r.y-r.height/2)/(r.height*.32)
  const n=Math.max(1,Math.hypot(padX,padZ))
  $('pad').firstElementChild.style.transform='translate('+padX/n*r.width*.28+'px,'+-padZ/n*r.height*.28+'px)'
}
document.addEventListener('pointerdown',e=>{
  pressedButton=null
  if(e.pointerType==='touch')touch=true
  if(s.mode==='home'||modal.open)return
  const b=e.target.closest('button')
  // Browsers only synthesize a click for the primary finger. A second
  // thumb can call to a friend or pose while steering with the first.
  if(b?.dataset.move && b.dataset.move!=='jump' && e.pointerType==='touch'){
    pressedButton=b
    issue({action:b.dataset.move})
    $('moves').classList.remove('open')
    return
  }
  if(e.target.closest('#pad')&&moveId===null){moveId=e.pointerId;stick(e)}
  else if((b===$('leap')||b===$('classAction')&&b.dataset.move==='jump')&&leapId===null){
    leapId=e.pointerId;pending.tap=true;pressedButton=b
  }else if(e.target===canvas&&lookId===null){lookId=e.pointerId;fromX=e.clientX;fromY=e.clientY}
  else return
  e.target.setPointerCapture(e.pointerId)
})
addEventListener('pointermove',e=>{
  if(e.pointerId===moveId)stick(e)
  if(e.pointerId===lookId){
    pending.yaw=(pending.yaw||0)-(e.clientX-fromX)*3.2/innerWidth
    pending.pitch=(pending.pitch||0)+(e.clientY-fromY)*1.35/innerHeight
    fromX=e.clientX;fromY=e.clientY
  }
})
function release(e) {
  if(e.pointerId===moveId){padX=padZ=0;moveId=null;$('pad').firstElementChild.style.transform=''}
  if(e.pointerId===lookId)lookId=null
  if(e.pointerId===leapId)leapId=null
}
addEventListener('pointerup',release)
addEventListener('pointercancel',e=>{if(e.pointerId===leapId&&!modal.open)act('pause');release(e)})
let lastSave={}
function hud(mark) {
  const r=s.round,st=s.story,m=s.mode,studio=m==='studio'
  $('play').classList.toggle('touch',touch)
  if(sceneKey!==m){
    $('home').hidden=m!=='home';$('play').hidden=m==='home'
    $('play').dataset.mode=m
    $('wallet').hidden=!st
    $('switch').hidden=studio
    $('switch').textContent=r?(muted?'Sound on':'Mute'):m==='roam'?'Adventure':'Free roam'
    if(r){$('switch').dataset.cmd='sound';delete $('switch').dataset.mode}
    else{$('switch').dataset.mode=m==='roam'?'adventure':'roam';delete $('switch').dataset.cmd}
    $('pause').textContent=studio?'Back':'Pause'
    if(studio)$('pause').dataset.mode='home'
    else delete $('pause').dataset.mode
    $('camera').hidden=!!r
    $('camera').dataset.cmd=studio?'wardrobe':'shot'
    $('camera').textContent=studio?'Bandana':'Photo'
    $('angles').hidden=!studio;$('moves').hidden=!st
    $('classControls').hidden=!r
    $('more').hidden=!st
    if(m!=='home')canvas.focus()
    sceneKey=m
  }
  if(m==='home')return
  const goal=$('goal')
  if(st){
    goal.innerHTML='<small>'+(st.room?'Indoors':m==='roam'?'Free roam':'Invite 5 cats · '+st.friends+' / 5')+'</small>'+(s.objective||st.room||'Sunset')
    $('coins').textContent=st.coins+' coins'
    const req=st.request
    for(const b of $('moves').children)b.classList.toggle('gold',b.dataset.move===req)
    $('door').hidden=!st.door
    $('door').textContent=st.room?'Leave room':'Enter '+st.door
  }else{
    $('door').hidden=true
    goal.textContent=r?r.count+' / 8    Late    0:'+String(Math.max(0,Math.ceil(45-r.elapsed))).padStart(2,'0'):'Meet Hummer'
  }
  if(r){
    const m=map.moves.find(m=>m.id===r.request)
    const btn=$('classAction')
    btn.textContent=m?(touch?'':m.key+'   ')+m.label:r.request==='jump'?(touch?'Jump here':'Space   Jump here'):'Move to the pair'
    btn.dataset.move=m?.id||r.request
    btn.disabled=!r.request
    $('classControls').lastElementChild.value=r.progress||0
  }
  if(studio)for(const b of $('angles').children)b.classList.toggle('gold',Number(b.dataset.angle)===s.view)
  $('note').textContent=s.message||(st?.combo>1?'×'+st.combo+'   '+st.link:st?.friends===0&&m==='adventure'?'Walk up to Chai. '+(touch?'Tap Meow.':'Press E to meow.'):'')
  $('note').hidden=!$('note').textContent
  const ptr=$('target')
  ptr.hidden=!mark
  if(mark){
    const side=mark.behind?(mark.left>0?-1:1):Math.max(-1,Math.min(1,mark.left))
    const ceiling=touch?140:100
    ptr.style.left=Math.max(78,Math.min(innerWidth-78,innerWidth*.5*(1+side)))+'px'
    ptr.style.top=Math.max(ceiling,Math.min(innerHeight*.64,innerHeight*(mark.behind?.58:(1-mark.top)*.5)))+'px'
    ptr.firstElementChild.textContent=(s.goal?.name||'')+'  '+mark.metres+' m'
  }
}
function printShot(){
  const paper=$('print'),c=paper.querySelector('canvas')
  c.width=360;c.height=264
  const ratio=c.width/c.height, w=Math.min(canvas.width,canvas.height*ratio), h=w/ratio
  c.getContext('2d').drawImage(canvas,(canvas.width-w)/2,(canvas.height-h)/2,w,h,0,0,c.width,c.height)
  paper.hidden=false
  paper.querySelector('b').textContent=s.round.count+' / 8'
  paper.animate([{transform:'rotate(-10deg) scale(.7)'},{transform:'rotate(-6deg)'}],{duration:250})
  $('flash').animate([{opacity:.94},{opacity:0}],{duration:240})
}
async function tick(now){
  if(starting||fatal)return
  if(!pending.mode&&!Object.keys(pending).length&&(s.mode==='home'||s.paused||dialogKind==='finish')){lastTime=now;return}
  const dt=Math.min(.10,Math.max(.001,(now-lastTime)*.001));lastTime=now
  const jump=down('Space')||leapId!==null
  const input={...pending,x:touch?padX:Number(down('KeyD','ArrowRight'))-Number(down('KeyA','ArrowLeft')),
    z:touch?padZ:Number(down('KeyW','ArrowUp'))-Number(down('KeyS','ArrowDown')),
    jump,run:down('ShiftLeft','ShiftRight'),aspect:innerWidth/innerHeight,touch,save:pending.save||now-savedAt>1500}
  if(jump)delete input.tap
  pending={}
  s=JSON.parse((await sim(dt,input))[0])
  if(s.saved){
    savedAt=now;lastSave=s.saved
    try{localStorage.setItem(storageKey,JSON.stringify(s.saved))}catch{}
  }
  if(s.story?.room)await scene.ensure('Room-'+s.story.room)
  const mark=s.mode==='home'?null:scene.draw(s,dt)
  hud(mark)
  for(const name of Object.values(s.events))cue(name)
  if(s.round&&s.round.count>photoCount){printShot();photoCount=s.round.count}
  if(!modal.open&&(s.round?.done||s.story?.ending&&s.story?.finished))showModal('finish')
}
async function loop(now){
  try{await tick(now)}catch(e){fail(e);return}
  requestAnimationFrame(loop)
}
async function boot(){
  const [vm,code,meta]=await Promise.all([LuauState.createAsync(),fetch('/Preview.luau').then(r=>r.text()),fetch('/map.json').then(r=>r.json())])
  const [init,step]=await vm.loadstring(code,'Hummer',true)()
  try{lastSave=JSON.parse(localStorage.getItem(storageKey))||{}}catch{}
  try{await init(lastSave)}catch{await init({})}
  sim=step
  map=meta
  $('moves').innerHTML=map.moves.map(m=>'<button data-move="'+m.id+'"><kbd>'+m.key+'</kbd>'+m.label+'</button>').join('')
  scene=makeScene(canvas,map)
  loaded=true
  $('loading').hidden=true
  document.body.dataset.ready='true'
  requestAnimationFrame(loop)
}
boot().catch(fail)
