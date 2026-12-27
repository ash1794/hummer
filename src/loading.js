import {coatBytes} from './coat-cache.js'
import './loading.css'

export function showLoading(root,next,resuming,target,late=false,explore=false){
  const studio=next==='studio',controller=new AbortController(),{signal}=controller
  const stage=root.querySelector('#load-stage'),note=root.querySelector('small')
  const bar=root.querySelector('progress'),percent=root.querySelector('b'),back=root.querySelector('button')
  root.querySelector('h2').textContent=studio?'Meet Hummer':late?'Late to class':target?'Beat '+target+' pts':explore?'Free roam':resuming?'Welcome back':'Adventure'
  let delay
  function stalled(){
    note.textContent=navigator.onLine?'Still waiting for game files. You can go back and try again.':
      'You’re offline. Check your connection.'
  }
  function advance(){
    clearTimeout(delay)
    note.textContent=''
    if(!back.disabled)delay=setTimeout(stalled,6500)
  }
  function preparing(label){
    stage.textContent=label
    bar.removeAttribute('value')
    percent.textContent=''
    advance()
  }
  function progress(fraction){
    if(signal.aborted||!fraction)return
    if(fraction>=1)return preparing('Getting Hummer ready')
    const n=Math.floor(fraction*100)
    if(!bar.hasAttribute('value'))stage.textContent='Loading Hummer’s coat'
    if(percent.textContent===n+'%')return
    bar.value=n
    percent.textContent=n+'%'
    advance()
  }
  back.disabled=false
  preparing('Opening game files')
  root.hidden=false
  root.focus({preventScroll:true})
  const cancel=()=>controller.abort()
  back.addEventListener('click',cancel,{signal})
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!back.disabled)cancel()
    if(event.key==='Tab'){event.preventDefault();back.focus()}
  },{signal})
  window.addEventListener('offline',stalled,{signal})
  window.addEventListener('online',advance,{signal})

  async function prepare(first){
    const cancelled=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
    const bytes=first?coatBytes(progress,signal):null
    const modules=import('./game.js').then(async module=>{
      if(signal.aborted)throw signal.reason
      await module.prepareScene(next,bytes,progress,late)
      return module.createGame
    })
    const [createGame]=await Promise.race([Promise.all([modules,bytes]),cancelled])
    if(signal.aborted)throw signal.reason
    back.disabled=true
    preparing(studio?'Setting up the portrait room':target?'Preparing Mess Lawns':
      resuming?'Restoring your walk':'Preparing campus')
    // Let the browser paint the stage label before building the 3D scene.
    if(first&&!document.hidden)await new Promise(done=>{
      requestAnimationFrame(()=>setTimeout(done,0))
      setTimeout(done,64)
    })
    return createGame
  }
  return {prepare,get cancelled(){return signal.aborted},
    close(){clearTimeout(delay);controller.abort();root.hidden=true}}
}
