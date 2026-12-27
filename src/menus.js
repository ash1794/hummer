import {icon} from './icons.js'
import {actions} from './actions.js'
import {cats} from './layout.js'
import {sharingOption} from './sharing.js'
import {lineName} from './combos.js'
import {outfit,scarves,starter} from './wardrobe.js'

const button=(command,label,art,style='paper-button')=>
  `<button class="${style}" data-command="${command}">${art?icon(art):''}${label}</button>`
const main=(command,label,art)=>button(command,label,art,'gold')
const quiet=(command,label,art)=>button(command,label,art,'link-button')
const title=(heading,kicker='Hummer on Campus')=>
  `<span class="kicker">${kicker}</span><h2 id="panel-name">${heading}</h2>`
const option=(name,label,description,checked)=>
  `<label class="option"><span>${label}<small>${description}</small></span>
   <input type="checkbox" role="switch" data-setting="${name}" ${checked?'checked':''}></label>`
const close=button('close','<span class="sr-only">Close</span>','close','circle close-btn')

export function moveButtons(inGame=false){
  return Object.entries(actions).map(([id,{label,key}])=>
    `<button data-action="${id}" ${inGame?'id="'+id+'"':'title="'+label+' ('+key+')"'}
       aria-label="${label}" aria-pressed="false" aria-keyshortcuts="${key}">
       ${icon(id)}<span>${label}</span><kbd>${key}</kbd></button>`).join('')
}

function controls(touch){
  const leap='Tap to hop. Hold to leap farther and hang. Release to climb.'
  const rows=touch?[
    ['Walk / run','Push farther to run.'],
    ['Look','Drag. Pinch to zoom.'],
    ['Jump',leap],
    ['Face goal','Tap the marker.'],
    ['Rooms','Pick Rooms on the map. Tap Enter at the door.'],
    ['Cat moves','Tap All for every move.'],
    ['Switch mode','Tap the compass.'],
    ['Photo','Camera, then shutter.']
  ]:[
    ['Move','<kbd>WASD</kbd> or arrows'],
    ['Run / Jump','<kbd>Shift</kbd> / <kbd>Space</kbd>'],
    ['Ledges',leap],
    ['Look','Drag or <kbd>U H J K</kbd>'],
    ['Zoom','Scroll or <kbd>−</kbd> <kbd>+</kbd>'],
    ['Face goal','<kbd>X</kbd>']
  ]
  const shortcuts=touch?[]:[['Map / journal','M'],['Room door','B'],['All moves','Q'],['Switch mode','O'],['Photo mode','V'],['Pause / back','Esc']]
  return `<div data-sheet="${touch?'touch':'keys'}" aria-hidden="true" class="key-grid${touch?' finger-grid':''}">
    ${rows.map(([a,b])=>'<div>'+a+'</div><div class="explain">'+b+'</div>').join('')}
    ${shortcuts.map(([a,key])=>'<div>'+a+'</div><div><kbd>'+key+'</kbd></div>').join('')}
  </div>`
}

function guide(){
  const move=id=>`<span>${actions[id].label}<kbd>${actions[id].key}</kbd></span>`
  return title('How to play')+
    `<div class="segments" role="group" aria-label="How to play">
        <button data-guide="modes" aria-pressed="true">Modes</button>
        <button data-guide="keys" aria-pressed="false">Keyboard</button>
        <button data-guide="touch" aria-pressed="false">Touch</button>
      </div>
      <div id="guide-rows">
        <p class="guide-modes" data-sheet="modes" aria-hidden="false">
          <span><strong>Late to class</strong> Stop 8 students in 45 seconds. Jump near the first pair, then sit for a photo. Follow the gold prompts.</span>
          <span><strong>Adventure</strong> Follow paw prints. Use gold moves to invite 5 cats to a sunset nap.</span>
          <span><strong>Free roam</strong> No timer. Find butterflies and visit rooms to earn coins for bandanas.</span>
        </p>
        ${controls(false)}${controls(true)}
      </div>
      <div class="guide-note">${icon('scarf')}<span><strong>Try a combo.</strong> ${move('roll')}, then ${move('stretch')} when the bar fills. Finish with ${move('loaf')} or ${move('nap')}. Meowcoins unlock bandanas in Pause.</span></div>`+
    main('close','Got it','check')
}

export function switchGuide(panel,choice){
  for(const el of panel.querySelectorAll('[data-guide]'))el.setAttribute('aria-pressed',el===choice)
  for(const sheet of panel.querySelectorAll('[data-sheet]'))sheet.setAttribute('aria-hidden',sheet.dataset.sheet!==choice.dataset.guide)
}

function settings({enabled,motion,touch,hints,saved,inGame}){
  return title('Settings')+
    `<div class="options">
      ${option('sound','Sound','Campus sounds and cat calls',enabled)}
      ${sharingOption()}
      ${option('motion','Reduce motion','Soften camera moves and transitions',!motion)}
      ${option('touch','Touch controls','Show the stick and jump button',touch)}
      ${option('hints','Move hints','Suggest new cat moves as you explore',hints)}
     </div>`+
    (saved&&!inGame?quiet('restart','Start a new game','replay'):'')+
    main('close','Done','check')
}

// Keep earned indices stable. The free Sky fitting has its own save field.
const swatches=[starter,...scarves]

// Update only the selection. Keyboard focus stays on the same swatch.
export function updateBandanas(panel,purse){
  for(const button of panel.querySelectorAll('[data-bandana]')){
    button.setAttribute('aria-pressed',swatches[Number(button.dataset.bandana)+1]===outfit(purse))
  }
  const status=panel.querySelector('.scarf-status')
  if(status)status.textContent=bandanaStatus(purse,status.hasAttribute('data-roaming'))
}

function bandanaStatus(purse,roaming){
  const {coins}=purse
  if(outfit(purse))return 'Select again to remove'
  if(roaming&&coins<scarves[0].cost)return 'New room or perch +15 · Butterfly +5'
  if(coins<scarves[0].cost)return scarves[0].cost-coins+' more for '+scarves[0].name
  return 'Choose one to wear'
}

function bandanas(purse,roaming){
  const choices=swatches.map((item,i)=>{
    const {name,cost=0,color}=item
    const locked=cost>purse.coins
    const label=name+' bandana'+(locked?' unlocks at '+cost+' Meowcoins':'')
    return `<button data-command="bandana" data-bandana="${i-1}" aria-pressed="${outfit(purse)===item}"
      style="--cloth:#${color.toString(16).padStart(6,'0')}" aria-label="${label}" title="${label}" ${locked?'disabled':''}>
      ${icon('scarf')}<span>${locked?icon('lock')+cost:name}</span>${icon('check')}</button>`
  }).join('')
  return `<div class="bandanas" role="group" aria-label="Bandanas">
    <div class="scarf-heading"><b>Bandanas</b><span class="scarf-status" role="status" ${roaming?'data-roaming':''}>${bandanaStatus(purse,roaming)}</span></div>
    <div class="swatches">${choices}</div></div>`
}

const compact=new Intl.NumberFormat('en',{notation:'compact',maximumSignificantDigits:3})
function earnings({coins,best,longest,combos}){
  const stat=(label,n,description=label)=>`<div title="${description} · ${n}"><span class="sr-only">${description} · ${n}</span>
    <b aria-hidden="true">${n>=10000?compact.format(n):n}</b><small aria-hidden="true">${label}</small></div>`
  return `<div class="earnings" role="group" aria-label="Your records">
    ${stat('Meowcoins',coins)}
    ${stat('Best chain',best,'Best chain in Meowcoins')}
    ${stat('Most moves',longest,'Most moves in one chain')}
    ${stat('Combos',combos,'Banked chains of 2 or more moves')}
  </div>`
}

function cardLinks(end=false){
  return `<div class="card-links">
    <button class="link-button" data-command="card" aria-haspopup="dialog">${icon('share')}<span>${end?'Share your run':'My card'}</span></button>
    ${quiet('home','Back to title','home')}
  </div>`
}

function pause({purse,roaming}){
  return title('Paused')+
    main('close','Resume','play')+
    (purse?earnings(purse)+bandanas(purse,roaming):'')+
    `<div class="stack">${button('journal','Field journal','book')}${button('how','How to play','controller')}${button('settings','Settings','settings')}${button('reset','Reset position','pin')}</div>`+
    cardLinks()
}

function finish(state,purse=state.purse){
  const line=lineName(purse?.bestLine)
  const best=purse?.best
  return `<div class="center">
    <header>${title('Sunset catnap','Adventure complete')}</header>
    <figure>
      <i class="sun-medal">${icon('sunset')}</i>
      <figcaption>Six cats, one last patch of sun.</figcaption>
    </figure>
    <div class="highlights">
      <div class="tally">
        <span>${icon('cat')}<b>${state.friends.length}/${cats.length}</b> Friends</span>
        ${best?`<span title="Best chain · ${best}"><b>${best>=10000?compact.format(best):best}</b> Best chain</span>`:''}
      </div>
      ${line?'<p class="best-line"><strong>Best line</strong> '+line+'</p>':''}
      ${main('close','Keep exploring','paw')}
      ${cardLinks(true)}
    </div>
    <span class="end-credit"></span>
  </div>`
}

export function menu(name,options){
  const screens={
    card:()=>{
      const combos=options.purse?.combos
      const label=combos===1?'Combo':'Combos'
      const count=combos?' <small>'+(combos>=10000?compact.format(combos):Number(combos))+' '+label+'</small>':''
      return title('Your run'+count)+'<div id="scorecard" aria-busy="true"></div>'
    },
    coffee:()=>title('Buy me a coffee','Optional support')+
      `<div class="upi-address">
        <label for="upi">UPI ID</label>
        <input id="upi" readonly autocomplete="off" spellcheck="false">
      </div>`+
      main('copy-upi','Copy UPI ID','link')+
      '<p class="copy-status" role="status"></p>',
    how:guide,
    settings:()=>settings(options),
    pause:()=>pause(options),
    finish:()=>finish(options.state,options.purse),
    restart:()=>title('Start over?')+
      (options.damaged?'<p>This browser has a game we can’t read. Starting over replaces that save and the progress in this tab.</p>':
        '<p>A new game clears your progress on this device, including friends, room visits, butterflies, perches, Meowcoins, combo records and bandanas.</p>')+
      main('new','Start over','replay')+quiet('close','Keep my game'),
    error:()=>title('Couldn’t load the scene')+
      (options.offline?'<p>You’re offline. Reconnect and try again.</p>':
        '<p>Check your connection and try again. This adventure needs a browser with WebGL 2 and hardware acceleration.</p>')+
      main('retry','Try again','replay')+quiet('close','Back to title')
  }
  return close+screens[name]()
}
