// Recreate the link preview with the same local type and painting used by the game.
import {chromium} from 'playwright'
import {writeFileSync,existsSync} from 'node:fs'
import sharp from 'sharp'

const url=new URL(process.argv[2]||'http://127.0.0.1:5283/')
if(url.protocol!=='http:'||url.username||url.password||!['127.0.0.1','localhost','[::1]'].includes(url.hostname))
  throw Error('Run against a local HTTP game server without credentials')
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:['--disable-background-networking','--no-proxy-server']})
try{
  const page=await browser.newPage({reducedMotion:'reduce',serviceWorkers:'block'})
  await page.context().routeWebSocket('**/*',socket=>socket.close())
  await page.context().route('**/*',async route=>{
    const request=route.request(),target=new URL(request.url())
    if(target.protocol!=='http:'||target.origin!==url.origin||target.username||target.password||
      !['GET','HEAD'].includes(request.method()))
      return route.abort()
    // Chromium can follow a redirect without running the route again.
    try{
      const response=await route.fetch({maxRedirects:0,timeout:15000})
      if(response.status()>=300&&response.status()<400)return await route.abort()
      await route.fulfill({response})
    }catch{await route.abort().catch(()=>{})}
  })
  await page.goto(url.href)
  await page.waitForSelector('.flourish path',{state:'attached'})
  const image=await page.evaluate(async()=>{
    const art=new Image()
    art.src='/tea.webp'
    await Promise.all([art.decode(),document.fonts.load('570 130px Newsreader'),
      document.fonts.load('italic 480 70px Newsreader'),document.fonts.load('580 34px Atkinson')])
    const canvas=document.createElement('canvas')
    canvas.width=1200
    canvas.height=630
    const ctx=canvas.getContext('2d',{alpha:false})
    ctx.drawImage(art,0,0,1200,1200*art.height/art.width)
    const shade=ctx.createLinearGradient(0,0,620,0)
    shade.addColorStop(0,'rgba(3,23,30,.59)')
    shade.addColorStop(.57,'rgba(3,23,30,.35)')
    shade.addColorStop(1,'rgba(3,23,30,0)')
    ctx.fillStyle=shade
    ctx.fillRect(0,0,1200,630)
    const cream='#fff6df',gold='#ffda7f'
    function text(value,x,y,font,width,spacing,color=cream){
      ctx.fillStyle=color
      ctx.font=font
      ctx.letterSpacing=spacing+'px'
      ctx.fillText(value,x,y,width)
    }
    text('Hummer',63,241,'570 137px Newsreader',538,-6)
    text('on',69,335,'italic 480 74px Newsreader',95,-2,gold)
    text('Campus',165,335,'530 107px Newsreader',410,-4)
    ctx.save()
    ctx.translate(167,336)
    ctx.scale(1.04,.71)
    ctx.fillStyle=gold
    for(const path of document.querySelectorAll('.flourish path')){
      ctx.globalAlpha=Number(path.getAttribute('opacity')||'1')
      ctx.fill(new Path2D(path.getAttribute('d')))
    }
    ctx.restore()
    text('Game by Ashwin',72,428,'560 32px Atkinson',366,0)
    text('ash1794',72,466,'520 30px Atkinson',366,.5,gold)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  writeFileSync('public/postcard.jpg',await sharp(Buffer.from(image,'base64')).jpeg({quality:93,mozjpeg:true,chromaSubsampling:'4:4:4'}).toBuffer())
}finally{await browser.close()}
