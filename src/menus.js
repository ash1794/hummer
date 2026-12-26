import {icon} from './icons.js'
import {actions,cats,flutterSpots} from './layout.js'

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

export function moveButtons(keys=false){
  return Object.entries(actions).map(([id,{label,key}])=>
    `<button data-action="${id}" title="${label} (${key})" aria-keyshortcuts="${key}">
       ${icon(id)}<span>${label}</span>${keys?'<kbd>'+key+'</kbd>':''}</button>`).join('')
}

function controls(touch){
  const rows=touch?[
    ['Walk or run','Push the stick to its edge to run.'],
    ['Look around','Drag the scene. Pinch to zoom.'],
    ['Jump','Hold the up arrow to hang. Release to climb.'],
    ['Find a friend','Tap the marker to face your goal.'],
    ['Cat moves','Tap the paw or gold prompt.'],
    ['Take a photo','Tap the camera, then the shutter.']
  ]:[
    ['Move','<kbd>WASD</kbd> or arrow keys'],
    ['Run / Jump','<kbd>Shift</kbd> / <kbd>Space</kbd>'],
    ['On a ledge','Hold Space to hang. Release to climb or pull back to drop.'],
    ['Look around','Drag or <kbd>U H J K</kbd>'],
    ['Zoom','Scroll or <kbd>−</kbd> <kbd>+</kbd>'],
    ['Face marker','<kbd>X</kbd>'],
    ['Map and journal','<kbd>M</kbd>'],
    ['Meow / Cat moves','<kbd>E</kbd> / <kbd>Q</kbd>'],
    ['Photo mode','<kbd>V</kbd>'],
    ['Pause or back','<kbd>Esc</kbd>']
  ]
  return `<div class="key-grid${touch?' finger-grid':''}">${rows.map(([a,b])=>'<div>'+a+'</div><div>'+b+'</div>').join('')}</div>`
}

function guide(touch){
  return title('How to play')+
    `<p><strong>Gather five friends for a sunset catnap.</strong> Follow each marker and try the move on the gold button. Meet at the amphitheatre.</p>
      <div class="guide-note">${icon('map')}<span>Use the map to find friends, butterflies and high perches.</span></div>
      <div class="segments" role="group" aria-label="Control guide">
        <button data-guide="keys" aria-pressed="${!touch}">Keyboard</button>
        <button data-guide="touch" aria-pressed="${touch}">Touch</button>
      </div>
      <div id="guide-rows">${controls(touch)}</div>`+
    main('close','Got it','check')
}

export function switchGuide(panel,choice){
  for(const el of panel.querySelectorAll('[data-guide]'))el.setAttribute('aria-pressed',el===choice)
  panel.querySelector('#guide-rows').innerHTML=controls(choice.dataset.guide==='touch')
}

function settings({enabled,motion,touch,saved,inGame}){
  return title('Settings')+
    `<div class="options">
      ${option('sound','Sound','Campus sounds and cat calls',enabled)}
      ${option('motion','Reduce motion','Soften camera moves and transitions',!motion)}
      ${option('touch','Touch controls','Show the stick and jump button',touch)}
     </div>`+
    (saved&&!inGame?quiet('restart','Start a new game','replay'):'')+
    main('close','Done','check')
}

function pause(){
  return title('Paused')+
    main('close','Resume','play')+
    `<div class="stack">${button('journal','Field journal','book')}${button('how','How to play','controller')}${button('settings','Settings','settings')}${button('reset','Return to start point','pin')}</div>`+
    quiet('home','Back to title','home')
}

function finish(state){
  const stat=(art,label,score,total)=>
    `<div>${icon(art)}<b>${score}/${total}</b><small>${label}</small></div>`
  return `<div class="center"><i class="sun-medal">${icon('sunset')}</i>
    ${title('Sunset catnap','All five friends invited')}
    <p>Six cats, one last patch of sun. There’s always room on the steps for Hummer.</p>
    <div class="tally">
      ${stat('cat','Friends',state.friends.length,cats.length)}
      ${stat('butterfly','Butterflies',state.found.length,flutterSpots.length)}
      ${stat('flag','Perches',state.climbs.length,state.perches.length)}
    </div>
    ${main('close','Keep exploring','paw')}
    ${quiet('home','Back to title','home')}
  </div>`
}

export function menu(name,options){
  const screens={
    how:()=>guide(options.touch),
    settings:()=>settings(options),
    pause,
    moves:()=>title('Cat moves','Pick a move')+
      '<div class="move-grid">'+moveButtons(true)+'</div><p class="center">Move to wake up or stand up.</p>',
    finish:()=>finish(options.state),
    restart:()=>title('Start over?')+
      '<p>A new game will replace your saved position, friends, butterflies and perches on this device.</p>'+
      main('new','Start over','replay')+quiet('close','Keep my game'),
    error:()=>title('Couldn’t load the scene')+
      '<p>Check your connection and try again. This adventure needs a browser with WebGL 2 and hardware acceleration.</p>'+
      main('retry','Try again','replay')+quiet('close','Back to title')
  }
  return close+screens[name]()
}
