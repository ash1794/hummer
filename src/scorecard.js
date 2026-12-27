import {icon} from './icons.js'
import {cats,flutterSpots} from './layout.js'
import {lineName} from './combos.js'
import {challengeLink} from './challenge.js'
import './scorecard.css'

// The export uses only game art, in-game stills, counters and a canonical
// public address. No URL parameters, position, session IDs or player profile.
const number=new Intl.NumberFormat('en-US')
function summary(state){
  const {coins,best,bestLine,longest,combos}=state.purse
  const friends=state.friends.length,found=state.found.length,perches=state.climbs.length
  const complete=state.finished
  const headline=complete?'Six cats. One sunset.':
    friends===cats.length?'Everyone’s invited.':
    found===flutterSpots.length?'Butterfly expert.':
    perches===state.perches.length?'Above it all.':
    best>=100?'A cat with a plan.':friends>0?'Making friends.':'Out on the lawns.'
  const subject=complete?'I got all six cats together for a sunset nap.':
    friends?'I found '+friends+' of '+cats.length+' friends.':'I’m exploring as Hummer.'
  const score=best>0?' Beat my '+number.format(best)+'-point line!':' Can you find all five friends?'
  const caption=subject+score
  const banked=[number.format(combos),combos===1?'Combo':'Combos']
  const stats=complete?[
    [friends+'/'+cats.length,'Friends'],...(best?[[number.format(best),'Best chain']]:[]),
    ...(combos?[banked]:[])
  ]:[
    [number.format(coins),'Meowcoins'],[number.format(best),'Best chain'],[number.format(longest),'Most moves'],banked,
    [friends+'/'+cats.length,'Friends'],[found+'/'+flutterSpots.length,'Butterflies'],[perches+'/'+state.perches.length,'Perches']
  ]
  const line=lineName(bestLine)
  return {complete,headline,stats,line,caption,
    alt:headline+' '+stats.map(([v,k])=>v+' '+k).join(', ')+(line?'. Best line, '+line:'')}
}

function image(url){
  const asset=new Image()
  asset.src=url
  return asset.decode().then(()=>asset)
}

async function render(canvas,record,url,story,photo){
  const [art,paper]=await Promise.all([
    photo||image('/tea.webp'),image('/paper.png').catch(()=>null),
    document.fonts.load('575 96px Newsreader'),document.fonts.load('italic 500 78px Newsreader'),
    document.fonts.load('670 42px Atkinson')
  ])
  const W=canvas.width=1080,H=canvas.height=story?1920:1350
  const ctx=canvas.getContext('2d',{alpha:false})
  const ink='#132f37',rust='#a13e20',cream='#fff6df',saffron='#ffda7f'
  const top=story?910:608
  ctx.fillStyle=cream
  ctx.fillRect(0,0,W,H)
  if(paper){
    ctx.fillStyle=ctx.createPattern(paper,'repeat')
    if(photo)ctx.fillRect(0,0,W,H)
    else ctx.fillRect(0,top-16,W,H-top+16)
  }
  function text(value,x,y,font,color=ink,alignment='left',width=940){
    ctx.font=font
    ctx.fillStyle=color
    ctx.textAlign=alignment
    ctx.fillText(value,x,y,width)
  }
  const lineY=story?1492:1112
  ctx.strokeStyle='#cab795'
  ctx.lineWidth=2
  function rule(x1,y1,x2,y2){
    ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()
  }
  if(photo){
    // A real still, with the same paper edge and tilted caption as the
    // ending. Keep text off the cats in both the post and the story.
    const h=Math.min(story?790:630,920*photo.height/photo.width)
    const w=h*photo.width/photo.height
    const y=Math.max(216,(story?790:515)-h/2)
    text('Hummer on Campus',540,y-137,'italic 520 50px Newsreader',rust,'center')
    ctx.letterSpacing='-3px'
    text(record.headline,540,y-47,'605 88px Newsreader',ink,'center')
    ctx.letterSpacing='0px'
    ctx.save()
    ctx.translate(540,y+h/2)
    ctx.rotate(-.022)
    ctx.fillStyle='#fffaf0'
    ctx.shadowColor='#632c1a40'
    ctx.shadowBlur=25
    ctx.shadowOffsetY=8
    ctx.fillRect(-w/2-18,-h/2-18,w+36,h+126)
    ctx.shadowColor='transparent'
    ctx.drawImage(photo,-w/2,-h/2,w,h)
    text('Same time tomorrow?',0,h/2+73,'italic 520 56px Newsreader',ink,'center')
    ctx.restore()
  }else{
    const artH=top+48,artW=artH*art.naturalWidth/art.naturalHeight
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(0,0);ctx.lineTo(W,0);ctx.lineTo(W,top-12)
    ctx.quadraticCurveTo(W*.39,top+32,0,top);ctx.closePath();ctx.clip()
    ctx.drawImage(art,(W-artW)*(story?.565:.5),0,artW,artH)
    const dark=ctx.createLinearGradient(0,0,story?625:640,0)
    dark.addColorStop(0,'rgba(6,29,40,.90)')
    dark.addColorStop(.55,'rgba(6,29,40,.45)')
    dark.addColorStop(1,'rgba(6,29,40,0)')
    ctx.fillStyle=dark
    ctx.fillRect(0,0,W,artH)
    ctx.restore()
    const stamp=story?326:226
    ctx.letterSpacing='-6px'
    text('Hummer',60,stamp,'570 116px Newsreader',cream,'left',471)
    ctx.letterSpacing='-2.4px'
    text('on',64,stamp+82,'italic 480 65px Newsreader',saffron)
    text('Campus',144,stamp+82,'530 91px Newsreader',cream,'left',355)
    ctx.letterSpacing='0px'
    const flourish=new Path2D(document.querySelector('.flourish path').getAttribute('d'))
    ctx.save()
    ctx.translate(143,stamp+78);ctx.scale(.92,.61)
    ctx.fillStyle=saffron
    ctx.fill(flourish)
    ctx.restore()
    // Leave the title and scores clear of the controls at the top and bottom
    // of a full-screen story. The post version uses the same centred safe area.
    const y=top+(story?144:121)
    ctx.letterSpacing='-3px'
    text(record.headline,record.complete?540:62,y,'605 82px Newsreader',ink,record.complete?'center':'left',952)
    ctx.letterSpacing='0px'
  }
  if(record.complete){
    const at=lineY-(story?116:99)
    if(!photo)text('Same time tomorrow?',540,at-145,'italic 520 56px Newsreader',ink,'center')
    text(record.stats.map(([v,k])=>v+' '+k).join('    ·    '),540,at,'680 47px Atkinson',rust,'center')
    if(record.line){
      ctx.font='540 38px Atkinson'
      if(ctx.measureText(record.line).width<=940){
        text('Best line',540,lineY-39,'660 32px Atkinson',ink,'center')
        text(record.line,540,lineY+10,'540 38px Atkinson',ink,'center')
      }else{
        const moves=record.line.split(' → '),mid=Math.ceil(moves.length/2)
        text('Best line',540,lineY-55,'660 30px Atkinson',ink,'center')
        text(moves.slice(0,mid).join(' → ')+' →',540,lineY-16,'540 33px Atkinson',ink,'center')
        text(moves.slice(mid).join(' → '),540,lineY+23,'540 33px Atkinson',ink,'center')
      }
    }
  }else{
    const grid=top+(story?286:243)
    for(let row=0;row<2;row++){
      const at=grid+row*(story?168:147)
      const cols=row?3:4,width=992/cols
      for(let col=0;col<cols;col++){
        const [value,label]=record.stats[row*4+col]
        const center=44+(col+.5)*width
        text(value,center,at,'710 64px Atkinson',row?ink:rust,'center',width-30)
        text(label,center,at+44,'510 34px Atkinson','#445555','center',width-24)
        if(col+1<cols)rule(center+width/2,at-49,center+width/2,at+44)
      }
    }
    const line=record.line||'Five friends to find before sunset'
    const title=record.line?'Best line':'The goal'
    text(title,65,lineY,'680 34px Atkinson',rust)
    text(line,245,lineY,'540 34px Atkinson',ink,'left',765)
  }
  rule(65,lineY+53,1015,lineY+53)
  text(url.host,64,lineY+121,'690 37px Atkinson',ink)
  text('Game by Ashwin',1016,lineY+104,'580 32px Atkinson',ink,'right')
  text('ash1794',1016,lineY+144,'560 31px Atkinson',rust,'right')
}

function encode(canvas,story){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if(blob)resolve(new File([blob],'hummer-'+(story?'story':'post')+'.png',{type:'image/png'}))
    else reject(new Error('No image data'))
  },'image/png'))
}

export function showCard(host,state,photo){
  const url=challengeLink(state.purse.best)
  const record=summary(state)
  host.innerHTML=`
    <div class="card-art">
      <div class="card-progress" aria-hidden="true">
        ${icon('cat')}<strong>${record.headline}</strong>
        <span>${state.friends.length}/${cats.length} Friends</span>
      </div>
    </div>
    <div class="card-actions">
      <div class="segments" role="group" aria-label="Image size">
        <button data-size="post" aria-pressed="true">Post <span>4∶5</span></button>
        <button data-size="story" aria-pressed="false">Story <span>9∶16</span></button>
      </div>
      <p class="challenge"></p>
      <div class="exports">
        <button class="gold" data-export="share" hidden>${icon('share')}Share card</button>
        <button class="paper-button" data-export="save" disabled>${icon('download')}Save image</button>
        <button class="paper-button" data-export="copy">${icon('link')}Copy challenge</button>
      </div>
      <small role="status">Making your card…</small>
    </div>`
  const one=q=>host.querySelector(q)
  const native=one('[data-export=share]'),save=one('[data-export=save]')
  const status=one('[role=status]')
  const caption=record.caption+' '+url.href
  one('.challenge').textContent=record.caption
  let file,revision=0,sharing=false
  async function compose(story){
    const version=++revision
    host.setAttribute('aria-busy','true')
    file=null
    save.disabled=native.disabled=true
    status.textContent='Making your card…'
    const canvas=document.createElement('canvas')
    canvas.setAttribute('role','img')
    const scene=photo?'. Hummer and all five friends asleep at the amphitheatre':''
    canvas.setAttribute('aria-label',record.alt+scene+(record.complete?'. Same time tomorrow?':''))
    try{
      await render(canvas,record,url,story,photo)
      if(!host.isConnected||version!==revision)return
      // The pixels are ready before PNG compression finishes. Keep exports
      // disabled until the file for this exact size is available.
      one('.card-art').replaceChildren(canvas)
      status.textContent='Preparing your image…'
      const result=await encode(canvas,story)
      if(!host.isConnected||version!==revision)return
      file=result
      let supported=false
      try{supported=!!(navigator.share&&navigator.canShare?.({files:[file]}))}catch{}
      native.hidden=!supported
      save.className=supported?'paper-button':'gold'
      save.disabled=native.disabled=false
      status.textContent='Nothing is posted automatically.'
    }catch{
      if(version!==revision)return
      status.textContent='The image could not load. You can still copy the challenge.'
      native.hidden=true
    }finally{
      if(version===revision)host.setAttribute('aria-busy','false')
    }
  }
  function download(){
    if(!file)return
    const a=document.createElement('a')
    const src=URL.createObjectURL(file)
    a.href=src
    a.download=file.name
    a.click()
    setTimeout(()=>URL.revokeObjectURL(src),30000)
    status.textContent='Image ready. Check your downloads.'
  }
  host.addEventListener('click',async event=>{
    const button=event.target.closest('button')
    if(!button||sharing)return
    const size=button.dataset.size
    if(size){
      for(const target of host.querySelectorAll('[data-size]'))target.setAttribute('aria-pressed',String(target===button))
      return compose(size==='story')
    }
    switch(button.dataset.export){
      case 'save':return download()
      case 'share':
        if(!file)return
        sharing=true
        native.disabled=true
        try{
          // Invoke directly in this user gesture. The file already exists.
          await navigator.share({files:[file],title:'Hummer on Campus',text:caption})
          status.textContent='Card handed to your share sheet.'
        }catch(error){
          status.textContent=error.name==='AbortError'?'Sharing cancelled.':'Sharing unavailable. You can save the image instead.'
        }finally{sharing=false;native.disabled=false}
        return
      case 'copy':
        try{
          await navigator.clipboard.writeText(caption)
          status.textContent='Challenge and link copied.'
        }catch{
          const p=one('.challenge')
          p.textContent=caption
          window.getSelection()?.selectAllChildren(p)
          status.textContent='Select the text above to copy it.'
        }
    }
  })
  compose(false)
}
