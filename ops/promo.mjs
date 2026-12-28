// Draw the live wordmark on two separate paintings. No dev server or network is needed.
// node ops/promo.mjs <landscape.png> <portrait.png> <output-directory>
import {readFileSync,existsSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'
import sharp from 'sharp'

const [wide,tall,out]=process.argv.slice(2)
if(!wide||!tall||!out)throw Error('Supply the two paintings and an output folder')
const fonts=['newsreader-latin-wght-normal','newsreader-latin-wght-italic','atkinson-hyperlegible-next-latin-wght-normal']
const shell=readFileSync(new URL('../Unity/Web/index.html',import.meta.url),'utf8')
const stroke=shell.match(/<svg class="flourish"[^>]*>[\s\S]*?<\/svg>/)?.[0]
if(!stroke)throw Error('Missing game title brushstroke')
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined})
try{
  const page=await browser.newPage({offline:true})
  await page.setContent(stroke)
  await page.evaluate(async sources=>{
    for(const [i,src] of sources.entries()){
      const f=new FontFace(i===2?'Atkinson':'Newsreader','url(data:font/woff2;base64,'+src+')',
        {style:i===1?'italic':'normal',weight:'200 800'})
      document.fonts.add(await f.load())
    }
  },fonts.map(name=>readFileSync(new URL('../node_modules/@fontsource-variable/'+name.split('-latin')[0]+'/files/'+name+'.woff2',import.meta.url)).toString('base64')))
  for(const [variant,w,h,painting] of [
    ['link',1200,630,wide],['landscape',1920,1080,wide],
    ['story',1080,1920,tall],['feed',1080,1350,tall]
  ]){
    const png=await page.evaluate(async ({src,variant,w,h})=>{
      const story=variant==='story',feed=variant==='feed',link=variant==='link'
      const art=new Image()
      art.src='data:image/png;base64,'+src
      await art.decode()
      const canvas=document.createElement('canvas')
      canvas.width=w*2
      canvas.height=h*2
      const ctx=canvas.getContext('2d',{alpha:false})
      ctx.scale(2,2)
      ctx.imageSmoothingQuality='high'
      const scale=Math.max(w/art.width,h/art.height)
      const dx=w-art.width*scale,dy=(h-art.height*scale)*(feed ? .727 : .5)
      ctx.drawImage(art,dx,dy,art.width*scale,art.height*scale)

      const cream='#fff5dd',gold='#ffcf69'
      function shade(x,y,x2,y2,alpha){
        const g=ctx.createLinearGradient(x,y,x2,y2)
        g.addColorStop(0,'rgba(1,19,23,'+alpha+')')
        g.addColorStop(1,'rgba(1,19,23,0)')
        ctx.fillStyle=g
        ctx.fillRect(0,0,w,h)
      }
      function label(str,x,y,size,style,space,color,center=false){
        ctx.font=style.replace('SIZE',size+'px')
        ctx.textAlign=center?'center':'left'
        ctx.letterSpacing=(size*space)+'px'
        ctx.fillStyle=color
        ctx.shadowColor='#091912bf'
        ctx.shadowBlur=.085*size*2
        ctx.shadowOffsetY=size*.042*2
        ctx.fillText(str,x,y)
        ctx.shadowColor='transparent'
        return ctx.measureText(str).width
      }
      function title(x,baseline,width){
        ctx.save()
        ctx.translate(x,baseline)
        ctx.scale(width/400,width/400)
        label('Hummer',-3,0,106,'570 SIZE Newsreader',-.048,cream)
        label('on',3,76,56,'italic 476 SIZE Newsreader',-.024,gold)
        ctx.save()
        ctx.translate(69,77)
        ctx.rotate(-.018)
        ctx.scale(.87,.62)
        ctx.fillStyle=gold
        for(const path of document.querySelectorAll('.flourish path')){
          ctx.globalAlpha=Number(path.getAttribute('opacity')||1)
          ctx.fill(new Path2D(path.getAttribute('d')))
        }
        ctx.restore()
        label('Campus',70,76,82,'540 SIZE Newsreader',-.041,cream)
        ctx.restore()
      }
      function credit(x,y,size,center=false){
        label('Game by ash1794',x,y,size,'560 SIZE Atkinson',.025,cream,center)
      }
      function url(x,y,size,center=false){
        label('hummer.ash1794.me',x,y,size,'645 SIZE Atkinson',.02,gold,center)
      }

      if(story){
        shade(0,460,0,742,.43)
        credit(w/2,283,37,true)
        title(232,439,646)
        url(w/2,666,45,true)
      }else if(feed){
        shade(0,0,0,280,.60)
        const y=108
        label('Hummer',137,y,106,'570 SIZE Newsreader',-.048,cream)
        label('on',541,y,64,'italic 476 SIZE Newsreader',-.024,gold)
        label('Campus',623,y,98,'540 SIZE Newsreader',-.041,cream)
        credit(w/2,169,32,true)
        shade(0,h,0,h-137,.89)
        url(w/2,h-39,41,true)
      }else{
        shade(0,0,w*.38,0,.25)
        const x=w*.049
        title(x,h*(link ? .442 : .406),w*(link ? .349 : .31))
        credit(x+w*.004,h*(link ? .733 : .653),w*(link ? .025 : .022))
        if(!link)url(x+w*.004,h*.77,w*.024)
      }
      return canvas.toDataURL('image/png').split(',')[1]
    },{src:readFileSync(painting).toString('base64'),variant,w,h})
    const path=join(out,'Hummer-'+variant+'.jpg')
    const result=await sharp(Buffer.from(png,'base64')).resize(w,h)
      .jpeg({quality:variant==='link'?93:95,chromaSubsampling:'4:4:4',progressive:false}).toFile(path)
    console.log(path,result.width,result.height,result.size)
  }
}finally{await browser.close()}
