// Exercise the ordinary player with real browser touch events. No review API,
// keyboard or debug state. Check the visible response at each named target.
import {chromium,devices} from 'playwright'
import {join} from 'node:path'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {controls} from './studio/touch-layout.mjs'
import {serveSite} from './unity-host.mjs'

const [site,tag]=process.argv.slice(2)
assert(site&&tag&&/^[a-z0-9-]+$/i.test(tag))
const out=join('checks/engine',tag)
mkdirSync(out,{recursive:true})
const host=await serveSite(site)
let browser
try{
  browser=await chromium.launch({channel:(process.env.CHROME_CHANNEL??'chrome')||undefined,args:['--mute-audio']})
  let viewport={width:390,height:756}
  const page=await browser.newPage({...devices['Pixel 7'],viewport,screen:viewport,deviceScaleFactor:2.75})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(/Exception:|invalid shader/i.test(m.text()))errors.push(m.text().slice(0,125))})
  await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
  const wait=ms=>page.waitForTimeout(ms)
  const shot=name=>page.screenshot({path:join(out,name+'.png'),scale:'css'})
  let w,h
  const screen=async()=>{
    const [bx,by]=await page.locator('#unity-canvas').evaluate(e=>[e.width,e.height])
    const scale=Math.max(.54,Math.min(Math.max(1,by/878),bx/356,by/508))
    w=bx/scale;h=by/scale
    return controls(w,h)
  }
  const pixel=(x,y)=>[Math.round(x*viewport.width/w),Math.round(y*viewport.height/h)]
  const tap=(x,y)=>page.touchscreen.tap(...pixel(x,y))
  async function lit(pos,png){
    const [cx,cy]=pixel(...pos)
    const {data}=await sharp(png).extract({left:cx-17,top:cy-11,width:34,height:22}).removeAlpha().raw().toBuffer({resolveWithObject:true})
    let count=0
    for(let i=0;i<data.length;i+=3)if(data[i]>220 && data[i+1]>155 && data[i+2]<164)count++
    return count>315
  }
  await page.goto(host.url,{waitUntil:'domcontentloaded'})
  await page.locator('#unity-loading-container').waitFor({state:'hidden',timeout:95000})
  await wait(1000);await screen()
  await tap(w*.44,h*.62)
  await wait(2070)
  for(const [width,height,all] of [[390,756,true],[844,390,true],[667,375,false],[360,640,false],[320,550,false],[768,1024,false],[390,756,false]]){
    viewport={width,height}
    await page.setViewportSize(viewport)
    await wait(810)
    const {action}=await screen()
    const size=width+'x'+height
    await shot(size)
    const order=all?['sit','loaf','nap','stretch','groom','roll','purr','meow','pounce']:['loaf','sit']
    for(const id of order){
      await tap(...action[id])
      await wait(186)
      const frame=await shot(size+'-'+id)
      assert(await lit(action[id],frame),size+' had no visible response to '+id)
      if(id==='pounce')await wait(675)
    }
    console.log(size,order.length,'touch actions')
  }
  // Rotate with Pause open. A scorecard should still save the 4:5 image,
  // with none of the column of controls baked into the download.
  await tap(w-55,38);await wait(330)
  viewport={width:844,height:390}
  await page.setViewportSize(viewport)
  await wait(850);await screen()
  const pause=await shot('landscape-pause')
  const card=[w/2+80,h/2+191]
  assert(await lit(card,pause),'Missing second column in landscape pause')
  await tap(...card);await wait(760);await shot('landscape-card')
  const [file]=await Promise.all([page.waitForEvent('download',{timeout:9000}),tap(w/2+196,h/2)])
  const path=join(out,'my-card.png')
  await file.saveAs(path)
  const saved=await sharp(path).metadata()
  assert(saved.format==='png' && saved.width>=240 && Math.abs(saved.width/saved.height-.8)<.006,
    'Scorecard crop lost its portrait ratio on rotation')
  await tap(w/2+196,h/2-68);await wait(360)
  await tap(w/2-230,h/2-81);await wait(410)
  const friends=[w/2-102,110],places=[w/2+422,110]
  assert(await lit(friends,await shot('journal-friends')),'Pause no longer opens the field journal')
  for(const [label,point] of [['places',places],['friends',friends]]){
    await tap(point[0],129);await wait(290)
    assert(await lit(point,await shot('edge-'+label)),'Failed bottom-edge tap on '+label)
  }
  assert.deepEqual(errors,[])
  console.log('All nine direct actions, small screens and rotation passed',host.id)
}finally{await browser?.close();host.close()}
