import './score-hud.css'

// The stamp uses two impressions, a low highlight and the recessed line.
const coin=`<svg class="whisker-coin" viewBox="0 0 40 42" aria-hidden="true" fill="none">
  <defs>
    <linearGradient id="whisker-gold" x1="0" y1="0" x2=".32" y2="1">
      <stop stop-color="#ffefae"/><stop offset=".49" stop-color="#ffd16c"/><stop offset="1" stop-color="#e7a53a"/>
    </linearGradient>
    <path id="whisker-stamp" d="M9 16.2l5.3 1.4M8.5 21l5.6-.5M31 16.2l-5.3 1.4M31.5 21l-5.6-.5M14.3 24.8Q17.4 28.2 20 23q2.6 5.2 5.7 1.8M20 23v-3M17.5 17q2.5-.6 5 0L20 20Z"/>
  </defs>
  <circle cx="20" cy="22" r="18.7" fill="#ac6226" stroke="#713d21" stroke-width="1.4"/>
  <circle cx="20" cy="19.8" r="18.3" fill="url(#whisker-gold)" stroke="#ffeaac" stroke-width="1.6"/>
  <circle cx="20" cy="19.8" r="14.7" stroke="#ae6428" stroke-width="1.6"/>
  <path d="M8.1 12a14.8 14.8 0 0 1 19.1-5" stroke="#fff6cf" stroke-width="2.4" stroke-linecap="round"/>
  <g stroke-width="2.55" stroke-linejoin="round" stroke-linecap="round">
    <use href="#whisker-stamp" stroke="#ffe597" transform="translate(0 1.35)"/>
    <use href="#whisker-stamp" stroke="#7e431f" fill="#7e431f"/>
  </g>
</svg>`

const compact=new Intl.NumberFormat('en',{notation:'compact',maximumSignificantDigits:3})
const number=n=>n>=10000?compact.format(n):String(n)
const text=(el,value)=>{if(el.textContent!==value)el.textContent=value}
const shown=(el,visible)=>{if(el.hidden===visible)el.hidden=!visible}

export function scoreHud(host){
  const root=document.createElement('div')
  root.id='scoreHud'
  root.hidden=true
  root.setAttribute('role','group')
  root.innerHTML=`
    <div class="coin-row" aria-hidden="true">
      <span class="coin-wallet">${coin}<b></b></span>
      <span class="chain-sum" hidden>
        <span class="chain-base"></span><b class="chain-factor"></b><span class="chain-equals">=</span><strong></strong>
      </span>
      <span class="coin-credit" hidden></span>
    </div>
    <div class="chain-clock" role="progressbar" aria-label="Time to add another move" hidden><i></i></div>
    <div class="chain-detail" aria-hidden="true" hidden>
      <div class="chain-link"></div>
      <div class="chain-trail"><span></span><span></span><span></span></div>
    </div>
    <p class="coin-caption" aria-hidden="true" hidden><span class="coin-closer" hidden></span><span class="coin-note"></span><span class="coin-unlock" hidden><span> bandana</span> unlocked<small>Wear in Pause</small></span></p>
    <p class="chain-hint" aria-hidden="true" hidden><kbd></kbd><span></span></p>
    <span class="sr-only" role="status" aria-live="polite" aria-atomic="true"></span>`
  const anchor=host.querySelector('.explore')||host
  anchor.append(root)
  const $=selector=>root.querySelector(selector)
  const wallet=$('.coin-wallet b'),sum=$('.chain-sum'),credit=$('.coin-credit')
  const base=$('.chain-base'),factor=$('.chain-factor'),total=$('strong')
  const clock=$('.chain-clock'),fill=$('.chain-clock i'),detail=$('.chain-detail')
  const link=$('.chain-link'),trail=$('.chain-trail'),labels=[...trail.children]
  const hint=$('.chain-hint'),key=$('kbd'),caption=$('.coin-caption'),live=$('[role=status]')
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  let lastEvent,receipt=false,lastTime=-1,lastHint,lastWallet,lastBest,lastActive,lastHold

  function reset(){
    lastEvent=lastHint=lastWallet=lastBest=lastActive=lastHold=undefined
    lastTime=-1
    settle()
    root.hidden=true
  }
  function showHint(s){
    const match=/^([A-Z])\s*·\s*(.*)$/.exec(s)
    text(key,match?.[1]||'')
    shown(key,!!match)
    text(hint.lastElementChild,match?.[2]||s)
  }
  function spokenHint(){
    return document.body.dataset.touch==='true'?hint.lastElementChild.textContent:lastHint
  }
  function settle(){
    receipt=false
    text(live,'')
    shown(credit,false)
    shown(caption,false)
    shown(hint,!!lastHint)
    root.removeAttribute('data-award')
  }
  function pulse(el){
    if(document.body.dataset.motion==='off'||reduce.matches)return
    el.animate?.([{transform:'scale(1)'},{transform:'scale(1.13)',offset:.35},{transform:'scale(1)'}],
      {duration:295,easing:'ease-out'})
  }
  function update(frame){
    if(frame.hidden){
      if(!root.hidden)reset()
      lastEvent=frame.event
      return
    }
    const {coins,best,active,kind,event,amount,holding,remaining,unlock,newBest}=frame
    const changed=event!==lastEvent
    const entering=active!==lastActive
    const cue=frame.hint||''
    const combo=frame.link||''
    if(root.hidden)root.hidden=false
    // The game clock also pauses when a journal or a menu is open.
    if(receipt&&(!kind||changed||active))settle()
    const balanceChanged=coins!==lastWallet
    if(balanceChanged||best!==lastBest){
      text(wallet,number(coins))
      root.setAttribute('aria-label',coins+' coins. Best chain '+best+'.')
      lastWallet=coins
      lastBest=best
    }
    if(cue!==lastHint){
      lastHint=cue
      showHint(cue)
      shown(hint,!!cue&&!receipt)
      if(!active&&!receipt)text(live,spokenHint())
    }
    if(changed||entering){
      lastEvent=event
      lastActive=active
      root.classList.toggle('chaining',active)
      shown(sum,active)
      shown(clock,active)
      shown(detail,active)
      if(active){
        text(base,number(frame.base))
        text(factor,'×'+frame.multiplier)
        text(total,number(frame.total))
        text(link,combo)
        shown(link,!!combo)
        // Lay out most recent first. The trail wraps away older whole
        // words as it narrows, without measuring text during animation.
        const moves=frame.labels.slice(-3).reverse()
        for(let i=0;i<labels.length;i++){
          const name=moves[i]||''
          shown(labels[i],!!name)
          text(labels[i],name)
        }
        shown(trail,!!moves.length)
        const count=frame.count+' move'+(frame.count===1?'':'s')
        text(live,[moves[0],combo,count,frame.base+' times '+frame.multiplier+' equals '+frame.total,spokenHint()].filter(Boolean).join('. '))
        if(changed)pulse(total)
      }else if(changed&&['bank','miss','unlock'].includes(kind)){
        receipt=true
        root.dataset.award=kind
        const verb=kind==='miss'?' kept':' banked'
        const note=unlock?unlock+' unlocked':newBest?'New best chain':kind==='bank'?combo:''
        text(credit,'+'+number(amount)+verb)
        const closer=frame.closer||''
        text(caption.firstElementChild,closer)
        shown(caption.firstElementChild,!!closer)
        text(caption.querySelector('.coin-note'),unlock?unlock.replace(/ bandana$/,''):note)
        shown(caption.lastElementChild,!!unlock)
        shown(credit,true)
        shown(caption,!!note||!!closer)
        shown(hint,false)
        text(live,(closer?closer+'. ':'')+amount+' coins'+verb+'. '+note+(unlock?'. Wear it in the Pause menu.':''))
        pulse($('.whisker-coin'))
      }
    }
    if(!active)return
    // A discovery can change the width of the wallet mid-chain.
    if(changed||entering||balanceChanged){
      const digits=wallet.textContent.length+base.textContent.length+total.textContent.length
      root.classList.toggle('long-sum',digits>8)
      root.classList.toggle('large-values',digits>12)
      root.classList.toggle('short-sum',digits<=7&&frame.multiplier<10)
    }
    const time=Math.round(Math.min(1,Math.max(0,remaining))*300)
    if(time!==lastTime){
      fill.style.transform='scaleX('+time/300+')'
      if(Math.ceil(time/15)!==Math.ceil(lastTime/15)||lastTime<0)clock.setAttribute('aria-valuenow',String(Math.ceil(time/15)*5))
      lastTime=time
    }
    if(holding!==lastHold){
      root.classList.toggle('holding',holding)
      clock.setAttribute('aria-label',holding?'Move timer paused':'Time to add another move')
      lastHold=holding
    }
    root.classList.toggle('running-out',!holding&&time<66)
  }
  return {update,reset}
}
