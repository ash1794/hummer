import './sharing.css'

const preference='hummer.sharing.v1'
const details='Other players see your cat move and hear its calls. No mic or chat.'
let choice=null
const allowed=()=>choice==='allow'

export function sharingOption(){
  return `<label class="option"><span><span id="sharingLabel">See other cats online</span><small id="sharingInfo">Join automatically while you play. ${details}</small></span>
    <input id="shareCampus" type="checkbox" role="switch" aria-labelledby="sharingLabel" aria-describedby="sharingInfo" ${allowed()?'checked':''}></label>`
}

export function setupSharing(onChange){
  document.querySelector('#home .home-foot').insertAdjacentHTML('beforebegin',`    <div id="sharingAsk" role="group" aria-labelledby="sharingTitle" aria-describedby="sharingNote" hidden>
      <div><strong id="sharingTitle">See other cats online?</strong><p id="sharingNote"></p></div>
      <div class="sharing-choices">
        <button type="button" id="sharingAllow">Allow</button>
        <button type="button" id="sharingSolo">Solo</button>
      </div>
    </div>
`)
  const ask=document.getElementById('sharingAsk')
  document.getElementById('sharingNote').textContent='If you allow, you’ll join automatically when you play. '+details
  function show(value){
    const fromTitle=ask.contains(document.activeElement)
    choice=value==='allow'||value==='solo'?value:null
    ask.hidden=choice!==null
    const toggle=document.getElementById('shareCampus')
    if(toggle)toggle.checked=allowed()
    if(fromTitle&&ask.hidden)document.getElementById('play').focus({preventScroll:true})
  }
  let store,saved
  try{store=window.localStorage;saved=store.getItem(preference)}catch{}
  show(saved)

  function choose(next){
    if(choice===next)return
    show(next)
    try{store?.setItem(preference,choice)}catch{
      // Keep this session’s choice even if storage is full. Drop any stale permission.
      try{store.removeItem(preference)}catch{}
    }
    onChange(allowed())
  }

  // Revoking or clearing permission applies immediately across tabs. Starting
  // to share in an already open tab always takes an explicit choice there.
  window.addEventListener('storage',event=>{
    if(event.storageArea!==store||(event.key!==null&&event.key!==preference)||event.newValue==='allow')return
    const wasSharing=allowed()
    show(event.newValue)
    if(wasSharing)onChange(false)
  })

  document.getElementById('sharingAllow').addEventListener('click',()=>choose('allow'))
  document.getElementById('sharingSolo').addEventListener('click',()=>choose('solo'))
  document.getElementById('panel').addEventListener('change',event=>{
    if(event.target.id==='shareCampus')choose(event.target.checked?'allow':'solo')
  })
  return {allowed}
}
