// The local review page works offline with no external dependencies.
export function gallery(take,ref){
  const {shots,folder,film,route:{fps,frames}}=take
  const data=JSON.stringify({shots,latest:{folder,film},ref,fps,frames}).replaceAll('<','\\u003c')
  return `<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file: data:; media-src 'self' file:; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<link rel="icon" href="data:,">
<title>Hummer · Character proof</title>
<style>
:root{color-scheme:dark;--ink:#f6f1e3;--line:#394341;--muted:#b5beb9;--accent:#ffca85;--panel:#202827}
*{box-sizing:border-box}
body{background:#161d1c;margin:0;color:var(--ink);font:14px/1.45 system-ui,sans-serif}
main{margin:auto;max-width:1880px;padding:0 clamp(12px,3.2vw,58px) 22px}
button,a{font:inherit;color:inherit;background:none;border:none;text-decoration:none;cursor:pointer;white-space:nowrap}
button{border-radius:6px;padding:7px 12px;font-weight:520}
button:hover,a:hover{color:#fff}
button:focus-visible,a:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
button[aria-pressed=true]{background:#394441;color:var(--ink)}
[hidden]{display:none!important}
header,.row,.tools,.set,.brand,#playback,#info{display:flex;align-items:center;gap:10px}
header,.row,#info{justify-content:space-between}
header{height:68px;border-bottom:1px solid var(--line)}
h1,h2,h3{margin:0;font:normal 30px/1.14 Georgia,serif;letter-spacing:-.025em}
h1{font-style:italic}h2{font-size:25px}h3{font-size:22px}
.brand svg{width:34px;stroke:var(--accent);fill:none;stroke-width:1.85;stroke-linecap:round;stroke-linejoin:round}
.small,.tag,#facts,output{font:12px/1.35 ui-monospace,Menlo,monospace;color:var(--muted)}
.small,.tag{text-transform:uppercase;letter-spacing:.105em;font-size:11px}
.brand .small{border-left:1px solid var(--line);padding-left:16px;margin-left:8px}
#reveal{border:1px solid #78634b;color:var(--accent)}
#notes{color:var(--muted)}
.row{padding:12px 0;flex-wrap:wrap}
.set{padding:3px;gap:1px;border-radius:8px;background:#101615;color:var(--muted)}
#views{background:none;padding:0;gap:5px}
#views button[aria-pressed=true]{background:var(--accent);color:#22190f}
#screen{display:grid;gap:8px;grid-auto-columns:minmax(0,1fr);grid-auto-flow:column;grid-template-rows:100%;
  height:clamp(300px,calc(100dvh - 340px),1120px)}
.pane{border-radius:9px;position:relative;overflow:hidden;touch-action:none;background:#0d1312;
  background-image:radial-gradient(#27302f .7px,transparent .8px);background-size:14px 14px;user-select:none}
.pane img,.pane video{position:absolute;pointer-events:none;max-width:none;display:block}
#screen.movie{height:clamp(285px,calc(100dvh - 394px),1080px)}
#screen[data-zoom=true] .pane{cursor:grab}
#screen .pane:active{cursor:grabbing}
.tag,.open{position:absolute;top:12px;background:#101514df;color:white;padding:6px 10px;border-radius:5px}
.tag{left:12px;font-weight:bold}
.open{right:12px;font-size:16px;padding:3px 9px}
#info{padding:14px 0}
#caption{margin:5px 0 0;color:var(--muted);font-size:13px}
#facts{white-space:pre-line;text-align:right;min-width:max-content}
#strip{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(108px,1fr);gap:10px;overflow-x:auto;padding:4px 3px 10px}
#strip button{padding:0 0 6px;background:var(--panel);color:var(--muted);overflow:hidden;border:2px solid transparent}
#strip button[aria-pressed=true]{color:var(--accent);border-color:var(--accent)}
#strip img{display:block;width:100%;height:clamp(55px,8.3vh,105px);object-fit:cover;object-position:50% 58%;margin-bottom:6px}
#strip span{font-size:12px}
#playback{margin-top:10px}
#playback button{background:var(--panel)}
input{flex:1;min-width:35px;accent-color:var(--accent)}
dialog{max-width:min(490px,92%);background:#202827;color:var(--ink);border:1px solid var(--line);border-radius:15px;padding:26px}
dialog::backdrop{background:#000a}dialog p{color:#d3dbd8}dialog button{background:#3e4c48}
@media(max-width:800px){
 main{padding:0 12px 8px}header{height:56px}
 .row{gap:6px;padding:8px 0}.tools{gap:6px;flex-wrap:wrap}
 .brand .small{display:none}
 .brand svg{width:27px}h1{font-size:25px}h2{font-size:22px}
 button{font-size:13px;padding:7px 9px}
 #screen{height:clamp(310px,calc(100dvh - 344px),800px)}
 #screen.wide{grid-auto-flow:row;grid-template-rows:repeat(2,minmax(0,1fr));grid-template-columns:100%}
 .tag,.open{top:6px}.tag{left:6px}.open{right:6px}
 #info{padding:10px 0;align-items:start;position:relative}
 #caption{font-size:12px}#facts{font-size:10px}#strip{grid-auto-columns:103px;gap:7px}
 #strip img{height:60px}
}
@media(max-width:480px){.tools .set button{padding:7px 8px;font-size:12px}
 #info{display:block}#facts{margin-top:5px;white-space:normal;text-align:left}#notes{padding:7px}
 #views{width:100%;gap:2px}#views button{flex:1}}
</style>
</head>
<body>
<main>
<header>
 <div class="brand">
  <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M6 18L5 5Q10 6 15 12Q20 10 25 12Q30 6 35 5L34 18Q39 31 20 35Q1 31 6 18Z"/><path d="M12 21l3 1m10 0 3-1M18 26h4l-2 2zM2 25l8 1m20 0 8-1"/></svg>
  <h1>Hummer</h1><span class="small">Character proof</span>
 </div>
 <div class="tools"><button id="notes">Guide</button><button id="reveal" hidden>Reveal A/B</button></div>
</header>
<div class="row">
 <nav id="views" class="set" aria-label="View">
  <button value="portrait">Light study</button><button value="desktop">Desktop</button><button value="phone">Phone</button>
 </nav>
 <div class="tools">
  <div id="compare" class="set" aria-label="Compare" hidden>
   <button value="pair">Pair</button><button value="A">A</button><button value="B">B</button>
  </div>
  <div id="zoom" class="set" aria-label="Scale">
   <button value="fit">Fit</button><button value="detail">Detail</button><button value="one">1:1</button><button value="two">2×</button>
  </div>
 </div>
</div>
<div id="screen"></div>
<div id="playback" hidden>
 <button id="play">Play</button>
 <input id="scrub" type="range" min="0" step="1" value="0" aria-label="Film frame">
 <output id="clock"></output><button id="rate">1×</button>
</div>
<div id="info">
 <div aria-live="polite"><h2></h2><p id="caption"></p></div>
 <div id="facts"></div>
</div>
<nav id="strip" aria-label="Shots"></nav>
<dialog>
 <h3>Review the same moment</h3>
 <p>The studio and campus frames come from the game’s shaded canvas before menus and controls. Neutral views keep the hero rig and materials under white lights, with a fixed lens and no film treatment.</p>
 <p>Use the arrow keys to step between poses. Switch between Desktop and Phone to keep the same input frame. Detail centers the subject. At 1:1 each image pixel occupies one CSS pixel. Drag either image to pan both.</p>
 <p id="pairNote">A and B are randomized once per page load. Switch with A, B and P for the pair. Reveal the labels after judging the images.</p>
 <p id="soloNote">To compare two builds, run the capture tool again in this proof directory or give it an earlier proof with <code>--compare</code>.</p>
 <form method="dialog"><button>Close</button></form>
</dialog>
</main>
<script>(${review.toString()})(${data})</script>
</body>
</html>`
}

// Embedded verbatim in the offline proof, with only relative file names.
function review({shots,latest,ref,fps,frames}){
  const $=s=>document.querySelector(s)
  const screen=$('#screen'),strip=$('#strip'),slider=$('#scrub'),clock=$('#clock')
  const studio={
    profile:['Full coat','Follow the ear, shoulder, belly and plume in side light.'],
    opposite:['Other side','Check the opposite flank and foreleg markings.'],
    pressed:['Pressed coat','Same pose and lens as Full coat, with coat fullness set to zero.'],
    overhead:['Overhead','Check the crown, shoulder markings and white gap before the tail.'],
    front:['Front','Compare eye spacing, the bridge of the nose and the shape of the ruff.'],
    portrait:['Portrait','The game’s portrait camera and studio lighting.'],
    studio:['Studio profile','The game’s side camera, paper backdrop and contact shadows.']
  }
  const campus={
    profile:['Profile','Standing side-on before the first step.'],
    walk:['Walk','Look at the spacing of the paws and how the spine carries the stride.'],
    turn:['Turn','Check the head lead, planted paws and trailing plume.'],
    front:['Approach','Walking toward the gameplay camera.'],
    return:['Return','The reversed stride shows the other flank.'],
    jump:['Jump','Rising from the path, with the front legs reaching out.'],
    stop:['Stop','After the landing and before the chest lowers.'],
    rest:['Rest','Hummer settles on the path with his forepaws forward.'],
    film:['Film','One continuous nine-second route at 30 frames per second.']
  }
  const mixed=ref&&latest.film!==ref.film
  const takes=ref?[latest,ref]:[latest]
  if(ref&&crypto.getRandomValues(new Uint8Array(1))[0]%2)takes.reverse()
  let view='portrait',shot='profile',zoom='fit',mode='pair',revealed=false
  let page=[],media=[],pan=null,drag=null,raf=0
  $('#pairNote').hidden=!ref
  $('#soloNote').hidden=!!ref
  $('#reveal').hidden=$('#compare').hidden=!ref
  $('#notes').onclick=()=>$('dialog').showModal()
  const label=i=>mixed&&shot==='film'&&!revealed?'Unpaired':'AB'[i]+(!revealed?'':takes[i]===latest?' · Latest':' · Earlier')
  $('#reveal').onclick=()=>{
    revealed=!revealed
    $('#reveal').textContent=revealed?'Hide labels':'Reveal A/B'
    for(const x of media)if(x.label)x.label.textContent=label(x.index)
    thumbnails()
  }
  function select(id,value){
    for(const b of $(id).children)b.setAttribute('aria-pressed',b.value===value)
  }
  const isFilm=()=>shot==='film'
  const choices=()=>view==='portrait'?studio:campus
  const image=(take,name)=>take.folder+'/'+view+'-'+name+'.png'
  function thumbnails(){
    page=Object.keys(choices()).filter(name=>name!=='film'||takes.some(t=>t.film))
    strip.replaceChildren()
    for(const name of page){
      const b=document.createElement('button'),pic=document.createElement('img'),tag=document.createElement('span')
      b.value=name
      pic.alt=''
      pic.src=image(takes[mode==='B'?1:0],name==='film'?'jump':name)
      tag.textContent=(name==='film'?'▶  ':'')+choices()[name][0]
      b.append(pic,tag)
      strip.append(b)
    }
    select('#strip',shot)
  }
  function position(){
    const {width,height}=shots.find(x=>x.view===view&&x.name===(isFilm()?'profile':shot))
    for(const {pane,content} of media){
      const w=pane.clientWidth,h=pane.clientHeight
      const fit=Math.min(w/width,h/height)
      const detail=fit*(view==='desktop'?2.85:view==='phone'?1.18:1.85)
      const scale=isFilm()?fit:({fit,detail,one:1,two:2})[zoom]
      const place=(box,size,center)=>size<box?(box-size)/2:Math.max(box-size,Math.min(0,box/2-center*size))
      const iw=width*scale,ih=height*scale
      const cx=pan?.x??(shot==='jump'?.45:.5),cy=pan?.y??(view==='portrait'||shot==='jump'?.5:.62)
      Object.assign(content.style,{width:iw+'px',height:ih+'px',left:place(w,iw,cx)+'px',top:place(h,ih,cy)+'px'})
    }
    screen.dataset.zoom=String(!isFilm()&&zoom!=='fit')
    select('#zoom',zoom)
  }
  const resize=new ResizeObserver(position)
  screen.onpointerdown=e=>{
    if(screen.dataset.zoom!=='true'||e.target.closest('a')||!e.isPrimary)return
    const pane=e.target.closest('.pane')
    if(!pane)return
    const box=pane.getBoundingClientRect(),pic=pane.querySelector('img').getBoundingClientRect()
    drag={x:box.left+box.width/2-pic.left+e.clientX,y:box.top+box.height/2-pic.top+e.clientY,w:pic.width,h:pic.height}
    screen.setPointerCapture(e.pointerId)
  }
  screen.onpointermove=e=>{
    if(!drag||!e.isPrimary)return
    pan={x:(drag.x-e.clientX)/drag.w,y:(drag.y-e.clientY)/drag.h}
    position()
  }
  screen.onlostpointercapture=()=>{drag=null}
  function setScale(value){zoom=value;pan=null;position()}
  screen.ondblclick=()=>{if(!isFilm())setScale(zoom==='fit'?'detail':'fit')}

  function stop(){
    cancelAnimationFrame(raf)
    for(const {content} of media)content.pause?.()
    $('#play').textContent='Play'
  }
  function seek(frame){
    slider.value=frame
    clock.textContent=(+frame+1)+' / '+frames
    for(const {content} of media)content.currentTime=frame/fps
  }
  function follow(){
    const first=media[0].content,frame=Math.min(frames-1,Math.floor(first.currentTime*fps))
    slider.value=frame
    clock.textContent=(frame+1)+' / '+frames
    const next=media[1]?.content
    if(next&&Math.abs(next.currentTime-first.currentTime)>1.5/fps)next.currentTime=first.currentTime
    if(first.ended)stop()
    else raf=requestAnimationFrame(follow)
  }
  slider.max=frames-1
  slider.oninput=()=>{stop();seek(+slider.value)}
  $('#play').onclick=async()=>{
    if(!media[0].content.paused)return stop()
    if(+slider.value>=frames-1)seek(0)
    const start=media
    try{
      await Promise.all(media.map(x=>x.content.play()))
      if(start!==media)return
      $('#play').textContent='Pause'
      follow()
    }catch{
      if(start!==media)return
      stop()
      $('#caption').textContent='Open the original film with the arrow in its upper corner.'
    }
  }
  $('#rate').onclick=()=>{
    const speed=media[0].content.playbackRate===1?.5:1
    for(const {content} of media)content.playbackRate=speed
    $('#rate').textContent=speed+'×'
  }
  function draw(){
    stop()
    resize.disconnect()
    screen.replaceChildren()
    media=[]
    const movie=isFilm()
    const meta=shots.find(s=>s.view===view&&s.name===(movie?'profile':shot))
    const title=choices()[shot]
    $('h2').textContent=title[0]
    $('#caption').textContent=movie&&mixed?'Only one take includes a film. Reveal the labels to identify it.':title[1]
    const description=view==='portrait'?(shot==='studio'||shot==='portrait'?'Game studio':'Neutral light'):movie?'30 fps':'Frame '+meta.frame+' · '+(meta.frame/fps).toFixed(2)+' s'
    $('#facts').textContent=description+'\n'+(movie?'Silent MP4':meta.width+' × '+meta.height+' px')
    $('#playback').hidden=!movie
    $('#zoom').hidden=movie
    $('#compare').hidden=!ref||movie&&mixed
    screen.classList.toggle('movie',movie)
    screen.classList.toggle('wide',!!ref&&mode==='pair'&&view!=='phone'&&!(movie&&mixed))
    for(const [index,take] of takes.entries()){
      if(movie&&mixed?!take.film:mode!=='pair'&&mode!=='AB'[index])continue
      const pane=document.createElement('div'),content=document.createElement(movie?'video':'img')
      const src=movie?take.folder+'/'+view+'.mp4':image(take,shot)
      pane.className='pane'
      content.src=src
      if(movie){content.playsInline=true;content.muted=true;content.preload='auto'}
      else content.alt=title[0]+' · '+view
      pane.append(content)
      const item={pane,content,index}
      if(ref){
        item.label=document.createElement('span')
        item.label.className='tag'
        item.label.textContent=label(index)
        pane.append(item.label)
      }
      const open=document.createElement('a')
      open.className='open'
      open.href=src
      open.textContent='↗'
      open.target='_blank'
      open.rel='noopener'
      open.title='Open original '+(movie?'video':'image')
      pane.append(open)
      screen.append(pane)
      media.push(item)
      resize.observe(pane)
    }
    if(movie){$('#rate').textContent='1×';seek(0)}
    position()
    select('#views',view)
    select('#compare',mode)
    select('#strip',shot)
  }
  function choose(name){
    shot=name
    pan=null
    draw()
    const item=strip.children[page.indexOf(shot)].getBoundingClientRect(),box=strip.getBoundingClientRect()
    strip.scrollLeft+=Math.min(0,item.left-box.left)+Math.max(0,item.right-box.right)
  }
  function compare(value){
    if(!ref||mode===value||mixed&&isFilm())return
    const frame=+slider.value
    mode=value
    thumbnails()
    draw()
    if(isFilm())seek(frame)
  }
  function changeView(next){
    if(next===view)return
    const previous=view
    view=next
    if(view==='portrait'||previous==='portrait')shot='profile'
    pan=null
    thumbnails()
    choose(shot)
  }
  for(const [id,handler] of Object.entries({views:changeView,compare,zoom:setScale,strip:choose})){
    $('#'+id).onclick=e=>{
      const button=e.target.closest('button')
      if(button)handler(button.value)
    }
  }
  document.addEventListener('keydown',e=>{
    if($('dialog').open||e.target===slider||e.altKey||e.ctrlKey||e.metaKey)return
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault()
      choose(page[(page.indexOf(shot)+(e.key==='ArrowRight'?1:-1)+page.length)%page.length])
    }else if(['a','b','p'].includes(e.key))compare(e.key==='p'?'pair':e.key.toUpperCase())
  })
  thumbnails()
  draw()
}
