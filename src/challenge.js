import {icon} from './icons.js'
import {actions} from './actions.js'
import {lineName} from './combos.js'

// A link is a target for comparison only. No player identity or saved game
// is in the fragment, and the scorer never receives it.
export function readChallenge(hash){
  return typeof hash==='string'&&hash.length<=10&&/^#beat=[1-9][0-9]{0,3}$/.test(hash)?Number(hash.slice(6)):0
}
export function challengeLink(score){
  const url=new URL(document.querySelector('link[rel=canonical]').href)
  url.search=''
  url.hash=Number.isInteger(score)&&readChallenge('#beat='+score)?'beat='+score:''
  return url
}

export function invite(firstMode,start){
  const button=document.createElement('button')
  button.id='beat'
  button.className='mode menu-button'
  button.innerHTML=icon('paw')+'<b>Beat <span></span> pts</b><small>From a friend</small><em>Chain moves. Nap to finish.</em>'
  let target
  function update(){
    target=readChallenge(location.hash)
    if(!target){button.remove();return}
    button.querySelector('span').textContent=target
    firstMode.before(button)
  }
  update()
  window.addEventListener('hashchange',update)
  button.addEventListener('click',()=>{if(target)start(target)})
}

const prompts=[
  {action:'meow',text:'Meow hello'},
  {action:'sit',text:'Sit for a photo'},
  ...['purr','roll','stretch','groom'].map(action=>({action,text:actions[action].label}))
]
const finish={action:'nap',text:'Nap to finish'}

export function attempt(target){
  const used=new Set()
  const card=document.querySelector('#lineTarget')
  card.querySelector('b').textContent=target
  const hint=card.querySelector('small')
  hint.textContent='Try the gold move'
  return {target,prompt(frame){
    if(frame.move&&!used.has(frame.move)){
      if(!used.size)hint.textContent='Nap to finish'
      used.add(frame.move)
    }
    if(used.size>=3&&frame.total>target)return finish
    return prompts.find(item=>!used.has(item.action))||finish
  }}
}

export function showAttempt(panel,target,result,line){
  const score=result?.amount
  const title=!result?'Challenge paused':score>target?'You beat it!':score===target?'A tie!':'Another go?'
  const detail=!result?'Try a different move before the bar runs out. Nap to finish.':
    result.kind==='miss'?'Missed landing. You kept the base points.':lineName(line)
  panel.innerHTML=`
    <span class="kicker">Mess Lawns · One line</span>
    <h2 id="panel-name">${title}</h2>
    <div class="line-score">${result?'You <strong>'+score+'</strong> <span>·</span> Friend ':'Beat '}<b>${target}</b></div>
    <p>${detail}</p>
    <div class="line-choices">
      ${!result?'<button class="gold" data-command="close">'+icon('play')+'Resume</button>':''}
      <button class="${result?'gold':'paper-button'}" data-command="retry">${icon('replay')}Try again</button>
      ${result?`<button class="paper-button" id="passLine">${navigator.share?icon('share')+'Share line':icon('link')+'Copy link'}</button>`:''}
    </div>
    <small role="status">Your save and record stay intact.</small>
    <div class="line-links">
      <button class="link-button" data-command="home">${icon('home')}Title menu</button>
      ${result&&navigator.share?'<button class="link-button" id="copyLine">'+icon('link')+'Copy link</button>':''}
    </div>`
  if(!result)return
  const button=panel.querySelector('#passLine'),status=panel.querySelector('[role=status]')
  const url=challengeLink(score).href
  const text='Can you beat my '+score+'-point line on Mess Lawns?'
  async function copy(){
    try{
      await navigator.clipboard.writeText(text+' '+url)
      status.textContent='Challenge and link copied.'
    }catch{
      if(!status.isConnected)return
      status.textContent=text+' '+url
      window.getSelection()?.selectAllChildren(status)
    }
  }
  if(!navigator.share){button.onclick=copy;return}
  panel.querySelector('#copyLine').onclick=copy
  button.onclick=async()=>{
    button.disabled=true
    try{
      await navigator.share({title:'Hummer on Campus',text,url})
      status.textContent='Challenge handed to your share sheet.'
    }catch(error){
      status.textContent=error.name==='AbortError'?'Sharing cancelled.':'Sharing unavailable. Try Copy link.'
    }finally{button.disabled=false}
  }
}
