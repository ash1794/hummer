import {classPhoto} from './class-photo.js'
import {classHash,goalText} from './class-score.js'
import {icon} from './icons.js'

export function intermission(panel,f){
  panel.innerHTML='<span class="kicker">Late to class</span><h2 id="panel-name">Time out</h2>'+
    '<p>'+f.count+' of 8 in the photo. '+Math.ceil(45-f.t)+' seconds left.</p>'+
    '<p>Jump near students and do the move they ask for. After the first photo, sprint past them at the top of a jump for an instant shot.</p>'+
    '<button class="gold" data-command="close">'+icon('play')+'Resume</button>'+
    '<div class="late-links"><button data-command="retry">'+icon('replay')+'Restart</button>'+
    '<button data-command="home">'+icon('home')+'Title menu</button></div>'
}

function caption(run){
  if(run.friend){
    if(run.outcome>0)return 'You beat your friend!'
    if(!run.outcome)return 'A tie. One more?'
    return goalText(run.friend)
  }
  if(run.count===8)return 'A full class in '+run.time.toFixed(1)+'s'
  if(run.count)return 'One cat. Zero remorse.'
  return 'Perfect attendance.'
}

export function results(panel,photo,run){
  const total=run.count
  const best=run.best===8?'8 in '+run.fastest.toFixed(1)+'s':run.best+'/8'
  const url=new URL(document.querySelector('link[rel=canonical]').href)
  url.search='';url.hash=classHash(run)
  const headline=total+' late to class.'
  const text=total===8?'Hummer made all eight late in '+run.time.toFixed(1)+'s. Can you do it faster?':
    total?'I made '+total+' students late to class as Hummer. How many can you get?':'No one was late. Hummer needs your help.'
  panel.innerHTML=`
    <div class="late-print">
      <div class="late-photo"></div>
      <div class="late-caption"><span>${run.time.toFixed(1)}s</span>
        <strong>${run.record?'New best':'Best'} · ${best}</strong></div>
    </div>
    <section>
      <span class="kicker">Central Pathway · 45s</span>
      <h2 id="panel-name">${headline}</h2>
      <p>${caption(run)}</p>
      <div class="late-options">
        <button class="gold" data-command="retry">${icon('replay')}Play again</button>
        <button class="paper-button" id="late-invite">${navigator.share?icon('share')+'Share':icon('link')+'Copy challenge'}</button>
      </div>
      <div class="late-sizes"><button data-export="post" disabled>${icon('download')}Post</button>
        <button data-export="story" disabled>${icon('download')}Story</button>
        ${navigator.share?'<button id="late-copy">'+icon('link')+'Link</button>':''}</div>
      <small role="status">${run.best&&!run.saved?'Best saved for this tab only.':!total?'Jump near the first pair, then sit for a photo.':total===8?'Send a friend your time to beat.':'Try a running jump after your first pose.'}</small>
      <div class="late-links"><button data-command="roam">${icon('compass')}Free roam</button>
        <button data-command="adventure">${icon('sunset')}Adventure</button>
        <button data-command="home">${icon('home')}Home</button></div>
    </section>`
  const $=s=>panel.querySelector(s)
  if(photo){
    photo.setAttribute('role','img')
    photo.setAttribute('aria-label','Hummer with '+total+' students on Central Pathway')
    $('.late-photo').append(photo)
  }else $('.late-photo').classList.add('missing')
  const message=$('[role=status]')
  const share=$('#late-invite')
  let hint=message.textContent
  async function copy(){
    try{await navigator.clipboard.writeText(url.href);message.textContent='Challenge link copied.'}
    catch{
      const field=document.createElement('input')
      field.setAttribute('aria-label','Challenge link')
      field.value=url.href;field.readOnly=true
      message.replaceChildren(field)
      field.focus();field.select()
    }
  }
  let post
  const save=blob=>{
    const a=document.createElement('a')
    a.download='Hummer-'+total+'-late.png'
    a.href=URL.createObjectURL(blob)
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  const prepare=async button=>{
    const format=button.dataset.export
    try{
      const blob=await classPhoto(photo,run,format)
      if(!button.isConnected)return
      if(format==='post')post=blob
      button.disabled=false
      button.addEventListener('click',()=>save(blob))
    }catch{
      button.hidden=true
      message.textContent=hint='Photo unavailable. The challenge link still works.'
    }
  }
  // Prepare before the share gesture. A native share sheet can reject calls
  // that wait for asynchronous canvas encoding after a tap.
  const buttons=[...panel.querySelectorAll('[data-export]')]
  // File-capable browsers must not silently lose the photo on a fast tap.
  // Copy Link remains available throughout. Failures still allow text sharing.
  share.disabled=!!(navigator.share&&navigator.canShare&&typeof File!=='undefined')
  prepare(buttons[0]).then(()=>{
    share.disabled=false
    if(buttons[1].isConnected)prepare(buttons[1])
  })
  $('#late-copy')?.addEventListener('click',copy)
  share.addEventListener('click',async()=>{
    if(!navigator.share)return copy()
    message.textContent=hint
    const payload={title:'Hummer on Campus',text,url:url.href}
    try{
      if(post&&navigator.canShare&&typeof File!=='undefined'){
        const files=[new File([post],'Hummer-'+total+'-late.png',{type:'image/png'})]
        if(navigator.canShare({...payload,files}))payload.files=files
      }
      await navigator.share(payload)
      message.textContent='Challenge shared.'
    }catch(e){
      if(e.name!=='AbortError')await copy()
    }
  })
}
