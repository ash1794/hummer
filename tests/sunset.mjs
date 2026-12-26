// URL=http://127.0.0.1:5275/ node tests/sunset.mjs
// Seed only the saved stage visit. All actions below use public controls.
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {centre} from '../src/layout.js'

const url=new URL(process.env.URL||process.argv[2]||'http://127.0.0.1:5275/')
assert(['127.0.0.1','localhost','[::1]'].includes(url.hostname))
const out='checks/sunset'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:process.platform==='darwin'?['--use-angle=metal']:[]})
try{
  for(const touch of [false,true]){
    const profile=touch?'touch':'desktop'
    const viewport=touch?{width:320,height:568}:{width:1366,height:768}
    const context=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1})
    const page=await context.newPage(),errors=[]
    page.setDefaultTimeout(18000)
    page.on('pageerror',err=>errors.push(err.message))
    page.on('websocket',ws=>errors.push(ws.url()))
    const el=s=>page.locator(s)
    const activate=s=>touch?el(s).tap():el(s).click()
    await page.addInitScript(({x,z})=>{
      const key='hummer.campus.v1'
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({
        version:1,physical:true,player:{x,z:z+.32,angle:Math.PI},finished:false,
        target:{type:'stage',index:0},friends:[0,1,2,3,4],found:[9,23],climbs:[]
      }))
    },centre)
    await page.goto(url.href)
    await activate('#play')
    await el('#near').filter({hasText:'Nap with your friends'}).waitFor()
    if(touch)await activate('#near')
    else await page.keyboard.press('z')
    await el('body.ending').waitFor()
    assert(!await el('#reunion').isVisible())
    await el('#reunion').waitFor()
    await page.waitForTimeout(1550)
    assert(!await el('#panel').isVisible())
    assert(!await el('#hud').isVisible())
    const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('hummer.campus.v1')))
    assert.equal(data.finished,true)
    assert.equal(data.friends.length,5)
    await page.screenshot({path:out+'/'+profile+'.png'})
    const [download]=await Promise.all([page.waitForEvent('download'),activate('#save-sunset')])
    assert.match(download.suggestedFilename(),/Amphitheatre\.png$/)
    const photo=out+'/'+profile+'-photo.png'
    await download.saveAs(photo)
    const image=sharp(await readFile(photo)),info=await image.metadata()
    assert.equal(info.format,'png')
    assert(info.width>=viewport.width*.5&&info.height>=viewport.height*.5)
    assert(Math.abs(info.width/info.height-viewport.width/viewport.height)<.01)
    assert((await image.stats()).channels[0].stdev>12,'Group photo is blank')
    if(!touch)await page.mouse.move(8,8)
    const sizes=touch?[[320,568],[375,812],[390,844],[412,915],[568,320],[740,360],[844,390],[350,335]]:
      [[1280,720],[1920,804],[1024,1366],[680,490],[531,355],[1366,768]]
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height})
      // Rotating a phone can also end a hover transition (220 ms).
      await page.waitForTimeout(325)
      const buttons=await el('.last-choices button').evaluateAll(bs=>bs.map(b=>{
        const r=b.getBoundingClientRect()
        return {id:b.id,w:r.width,h:r.height,
          inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,
          active:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b}
      }))
      assert.equal(buttons.length,3)
      for(const b of buttons)assert(b.w>=44&&b.h>=44&&b.inside&&b.active,[width,height,JSON.stringify(b)].join(' '))
    }
    await page.setViewportSize(viewport)
    await page.waitForTimeout(240)
    if(touch){
      await activate('#your-run')
      await el('#panel.finish').waitFor()
      assert.equal(await el('.tally b').first().innerText(),'5/5')
      await activate('.finish .gold')
    }else await page.keyboard.press('Escape')
    await el('#hud').waitFor()
    await page.waitForTimeout(1050)
    assert.equal(await el('#task').innerText(),'Explore campus')
    assert(!await el('#reunion').isVisible())
    await page.reload()
    await activate('#play')
    await el('#hud').waitFor()
    await el('#task').filter({hasText:'Explore campus'}).waitFor()
    assert.equal(await el('#score').innerText(),'5/5')
    assert.deepEqual(errors,[])
    console.log(profile,sizes.length,'layouts, group photo',info.width,info.height,'and completed save verified')
    await context.close()
  }
}finally{await browser.close()}
