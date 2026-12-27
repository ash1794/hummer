// node tests/class-share.mjs http://127.0.0.1:4173/
// One real-time mobile match on a built game. The share sheet and clipboard
// are isolated doubles. No gameplay hooks, imported levels or clock control.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'
import sharp from 'sharp'

const origin=new URL(process.argv[2]??'http://127.0.0.1:5283/')
assert(['http:','https:'].includes(origin.protocol)&&['localhost','127.0.0.1','[::1]'].includes(origin.hostname)&&
  origin.href===origin.origin+'/','Pass a bare loopback game URL')
const folder='checks/class-share'
mkdirSync(folder,{recursive:true})
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const save=JSON.stringify({version:1,physical:true,friends:[0,1],found:[4],climbs:[1],purse:{coins:37,best:83}})
const storageState={cookies:[],origins:[{origin:origin.origin,localStorage:[
  {name:'hummer.campus.v1',value:save},{name:'hummer.controls.v1',value:'{"sound":false}'}
]}]}

function observe(){
  const events={sheets:[],copies:[],checks:[],cards:[]}
  const options={outcome:'success',clipboard:true,files:true}
  const hex=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
    n=>n.toString(16).padStart(2,'0')).join('')
  const fileInfo=({name,type,size})=>({name,type,size})
  const share=async({title,text,url,files=[]})=>{
    const entry={title,text,url,active:navigator.userActivation.isActive,files:files.map(fileInfo)}
    events.sheets.push(entry)
    if(options.outcome!=='success')throw new DOMException('Sheet closed',options.outcome)
    if(files.length)entry.sha=await hex(await files[0].arrayBuffer())
  }
  Object.defineProperties(navigator,{
    share:{value:Object.assign(share,{events,options})},
    canShare:{value:({files})=>{events.checks.push(files.map(fileInfo));return options.files}},
    clipboard:{value:{async writeText(value){
      events.copies.push(value)
      if(!options.clipboard)throw new DOMException('Clipboard unavailable','NotAllowedError')
    }}}
  })

  // Observe the actual GPU readback and canvas handoff. Keep the game's
  // renderer, PNG encoding, download and all user interactions intact.
  const gl=WebGL2RenderingContext.prototype,read=gl.readPixels
  let frame
  gl.readPixels=function(x,y,w,h,format,type,pixels,...rest){
    const result=read.call(this,x,y,w,h,format,type,pixels,...rest)
    if(w>=1280&&w*9===h*16&&format===this.RGBA&&type===this.UNSIGNED_BYTE&&pixels instanceof Uint8Array)
      frame=pixels.slice()
    return result
  }
  const canvas=HTMLCanvasElement.prototype,encode=canvas.toBlob
  canvas.toBlob=function(callback,...args){
    if(this.width!==1080||this.height!==1350)return encode.call(this,callback,...args)
    return encode.call(this,blob=>{share.finishPost=()=>callback(blob)},...args)
  }
  const ctx=CanvasRenderingContext2D.prototype,draw=ctx.drawImage,print=ctx.fillText
  const cards=new Map()
  const isCard=c=>c.width===1080&&[1350,1920].includes(c.height)
  ctx.drawImage=function(src,...args){
    const result=draw.call(this,src,...args)
    if(isCard(this.canvas)&&src===document.querySelector('.late-photo canvas')){
      const [x,y,w,h]=args,m=this.getTransform()
      const corners=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([x,y])=>m.transformPoint(new DOMPoint(x,y)))
      const whole=args.length===4&&Math.abs(w/h-src.width/src.height)<1e-6&&
        corners.every(p=>p.x>=0&&p.x<this.canvas.width&&p.y>=0&&p.y<this.canvas.height)
      cards.set(this.canvas,{whole,source:src,text:[]})
    }
    return result
  }
  ctx.fillText=function(text,...args){
    cards.get(this.canvas)?.text.push(text)
    return print.call(this,text,...args)
  }
  share.verify=async canvas=>{
    const {width:w,height:h}=canvas
    const rgba=canvas.getContext('2d').getImageData(0,0,w,h).data
    if(!frame||frame.length!==rgba.length)throw Error('No full-size game frame')
    // WebGL rows run bottom up. Compare every RGB byte to the visible print.
    for(let y=0;y<h;y++)for(let col=0;col<w*4;col++)
      if(col%4!==3&&frame[(h-1-y)*w*4+col]!==rgba[y*w*4+col])throw Error('Frame mismatch at row '+y)
    for(const [output,meta] of cards){
      const {width,height}=output
      const data=output.getContext('2d').getImageData(0,0,width,height).data
      events.cards.push({height,whole:meta.whole&&meta.source===canvas,text:meta.text,sha:await hex(data)})
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }
}

const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:['--mute-audio','--disable-background-networking','--no-proxy-server',...(process.platform==='darwin'?['--use-angle=metal']:[])]})
try{
  const page=await browser.newPage({storageState,viewport:{width:390,height:844},deviceScaleFactor:2,
    isMobile:true,hasTouch:true,serviceWorkers:'block',acceptDownloads:true})
  const errors=[],downloads=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('popup',p=>{errors.push('Unexpected popup');void p.close()})
  page.on('download',d=>downloads.push(d.suggestedFilename()))
  await page.routeWebSocket('**/*',()=>{})
  await page.route('**/*',r=>{
    const req=r.request()
    if(new URL(req.url()).origin!==origin.origin||!['GET','HEAD'].includes(req.method())){
      errors.push('Unexpected outbound request')
      return r.abort()
    }
    return r.continue()
  })
  await page.addInitScript(observe)
  const q=s=>page.locator(s)
  const tap=s=>q(s).tap()
  const text=s=>q(s).innerText()
  const log=()=>page.evaluate(()=>navigator.share.events)
  const configure=opts=>page.evaluate(o=>Object.assign(navigator.share.options,o),opts)
  const storage=async best=>{
    const actual=await page.evaluate(()=>[localStorage.getItem('hummer.campus.v1'),JSON.parse(localStorage.getItem('hummer.late.v1'))])
    assert.deepEqual(actual,[save,best])
  }
  await page.goto(origin.href+'?test=private#late=4')
  await q('#late .record').filter({hasText:'Beat 4 of 8'}).waitFor({timeout:7000})
  await storage(null)
  await tap('#late')
  await q('#lateMove:visible').waitFor({timeout:30000})
  assert.equal(await text('.late-board time'),'0:45')
  assert.equal(await text('.late-board b'),'0/8')
  const start=Date.now()
  await tap('#lateMove')
  await q('#lateMove.asking').waitFor({timeout:8000})
  assert.match(await text('#lateMove'),/Sit/)
  await tap('#lateMove')
  await q('.late-board b').filter({hasText:'2/8'}).waitFor({timeout:8000})
  console.log('Touch jump and sit won both students. Waiting for the real bell.')
  await page.screenshot({path:folder+'/playing.png'})
  await q('#panel.classResult:visible').waitFor({timeout:100000})
  assert(Date.now()-start>=44000,'The partial run ended early')
  await page.waitForFunction(()=>navigator.share.finishPost!==undefined)
  assert(await q('#late-invite').isDisabled(),'A fast tap could share without its photo')
  assert(await q('#late-copy').isEnabled(),'Copy remains immediate during PNG encoding')
  await page.evaluate(()=>navigator.share.finishPost())
  await q('#late-invite:enabled').waitFor()
  await q('[data-export=story]:enabled').waitFor()
  assert.equal(await text('#panel-name'),'2 late to class.')
  assert.equal(await text('.late-caption span'),'45.0s')
  assert.match(await text('.late-caption strong'),/New best.*2\/8/)
  assert.match(await text('#panel p'),/Beat 4 of 8/)
  const best={count:2,ticks:450}
  await storage(best)
  await page.screenshot({path:folder+'/results.png'})
  const photo=q('.late-photo canvas[role=img]')
  assert.match(await photo.getAttribute('aria-label'),/2 students/)
  const raw=await photo.evaluate(c=>navigator.share.verify(c))
  const image=Buffer.from(raw,'base64')
  writeFileSync(folder+'/world.png',image)
  const pixels=await sharp(image).stats()
  assert(pixels.channels.slice(0,3).every(c=>c.stdev>12),'Empty game frame')
  const {cards,sheets,copies,checks}=await log()
  assert.deepEqual([sheets,copies,checks,downloads],[[],[],[],[]])
  assert.equal(cards.length,2)
  const fileName='Hummer-2-late.png'
  let post
  for(const [format,height] of [['post',1350],['story',1920]]){
    const card=cards.find(c=>c.height===height)
    assert(card?.whole,format+' cropped or replaced the live photo')
    assert(card.text.includes('2 late to class.')&&card.text.includes('hummer.ash1794.me/'))
    assert(card.text.some(t=>t.includes('45 seconds')&&t.includes('4 to beat')))
    assert.deepEqual(card.text.slice(-2),['Game by Ashwin','ash1794'])
    const pending=page.waitForEvent('download')
    await tap('[data-export='+format+']')
    const download=await pending
    assert.equal(download.suggestedFilename(),fileName)
    assert(download.url().startsWith('blob:'+origin.origin+'/'))
    const path=folder+'/'+format+'.png'
    await download.saveAs(path)
    const bytes=readFileSync(path)
    const image=sharp(bytes)
    const meta=await image.metadata()
    assert.deepEqual([meta.format,meta.width,meta.height],['png',1080,height])
    const decoded=await image.ensureAlpha().raw().toBuffer()
    assert.equal(digest(decoded),card.sha,format+' differs from the rendered card')
    if(format==='post')post=bytes
  }
  const before=await log()
  assert.deepEqual([before.sheets,before.copies,before.checks],[[],[],[]])
  const url='https://hummer.ash1794.me/#late=2'
  const file={name:fileName,type:'image/png',size:post.length}
  const status='#panel [role=status]'
  await tap('#late-invite')
  await q(status).filter({hasText:'Challenge shared.'}).waitFor()
  const first=await log()
  assert.equal(first.sheets.length,1)
  assert.equal(first.sheets[0].sha,digest(post),'Shared file differs from the downloaded post')
  assert.deepEqual(first.copies,[])
  await configure({outcome:'AbortError'})
  await tap('#late-invite')
  const canceled=await log()
  assert.equal(canceled.sheets.length,2)
  assert.doesNotMatch(await text(status),/shared|copied/i,'Previous success should disappear on cancel')
  assert.deepEqual(canceled.copies,[],'Cancellation must not copy a link')
  await configure({outcome:'NotAllowedError'})
  await tap('#late-invite')
  await q(status).filter({hasText:'Challenge link copied.'}).waitFor()
  assert.deepEqual((await log()).copies,[url])
  await configure({outcome:'success',files:false})
  await tap('#late-invite')
  await q(status).filter({hasText:'Challenge shared.'}).waitFor()
  await tap('#late-copy')
  await q(status).filter({hasText:'Challenge link copied.'}).waitFor()
  assert.deepEqual((await log()).copies,[url,url])
  await configure({clipboard:false,outcome:'NotAllowedError',files:true})
  await tap('#late-invite')
  const manual=q('#panel input[aria-label="Challenge link"]')
  await manual.waitFor()
  assert.equal(await manual.inputValue(),url)
  assert(await manual.evaluate(i=>i.readOnly&&i.selectionStart===0&&i.selectionEnd===i.value.length))
  const done=await log()
  assert.deepEqual(done.copies,[url,url,url])
  assert.equal(done.sheets.length,5)
  assert.equal(done.checks.length,5)
  for(const [i,s] of done.sheets.entries()){
    assert(s.active,'Native share needs a live user gesture')
    assert.equal(s.title,'Hummer on Campus')
    assert.equal(s.url,url)
    assert.match(s.text,/2 students late to class/)
    assert.deepEqual(s.files,i===3?[]:[file])
    assert.deepEqual(done.checks[i],[file])
  }
  await tap('#panel [data-command=retry]')
  await q('#lateMove:visible').waitFor()
  assert.equal(await text('.late-board b'),'0/8')
  assert.equal(await text('.late-board time'),'0:45')
  await storage(best)
  await tap('#pause')
  await tap('#panel.classPause [data-command=home]')
  await q('#late:visible').waitFor()
  assert.equal(await text('#late .record'),'Beat 4 of 8')
  assert.deepEqual(await log(),done,'Sharing repeated without a gesture')
  await page.goto(origin.href)
  await page.reload()
  await q('#late .record').filter({hasText:'Best 2/8'}).waitFor()
  await storage(best)
  assert.deepEqual(await log(),{sheets:[],copies:[],checks:[],cards:[]})
  assert.deepEqual(downloads,[fileName,fileName])
  assert.deepEqual(errors,[])
  console.log('Verified the live class photo, post and story pixels, sharing, cancellation, denial, copy, retry and saved best.')
}finally{await browser.close()}
