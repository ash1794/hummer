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
    await page.addInitScript(({x,z,touch})=>{
      const key='hummer.campus.v1'
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({
        version:1,physical:true,player:{x,z:z+.32,angle:Math.PI},finished:false,
        target:{type:'stage',index:0},friends:[0,1,2,3,4],found:touch?[]:[9,23],climbs:[],
        purse:touch?{coins:89,best:44,longest:2,bestLine:['climb','nap']}:undefined
      }))
    },{...centre,touch})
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
      // Follow the actual canvas into both exports, without encoding or
      // persisting an image when the player opens the keepsake.
      await page.evaluate(()=>{
        const draw=CanvasRenderingContext2D.prototype.drawImage
        const trace=window.sunsetTest={sizes:[]}
        CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
          if(source===document.querySelector('#world'))trace.still=this.canvas
          if(source===trace.still)trace.sizes.push([this.canvas.width,this.canvas.height])
          return draw.call(this,source,...args)
        }
      })
      await activate('#your-run')
      await el('#panel.finish').waitFor()
      const still=el('.finish canvas[role=img]')
      assert.match(await still.getAttribute('aria-label'),/Hummer and all five friends/)
      assert(await still.evaluate(n=>n===window.sunsetTest.still))
      assert.deepEqual(await el('.tally b').allTextContents(),['5/5','44'])
      assert.equal(await el('.best-line').textContent(),'Best line Ledge catch → Nap')
      const trimmed=async()=>{
        assert.doesNotMatch(await el('#panel').innerText(),/\b0\b|Butterflies|Perches|Combos/)
        assert.doesNotMatch(await el('#panel').ariaSnapshot(),/\b0\b|Butterflies|Perches|Combos/)
      }
      await trimmed()
      for(const [width,height] of sizes){
        await page.setViewportSize({width,height})
        await page.waitForTimeout(80)
        const fit=await el('#panel').evaluate(n=>n.scrollHeight<=n.clientHeight&&n.scrollWidth<=n.clientWidth&&
          [...n.querySelectorAll('button')].every(b=>{
            const r=b.getBoundingClientRect()
            return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
          }))
        assert(fit,'Finish controls clipped or covered at '+width+'×'+height)
      }
      await page.setViewportSize(viewport)
      await page.screenshot({path:out+'/keepsake.png'})
      await activate('.finish [data-command=card]')
      for(const [name,height] of [['post',1350],['story',1920]]){
        if(name==='story')await activate('[data-size=story]')
        const art=el('#scorecard[aria-busy=false] canvas[height="'+height+'"]')
        await art.waitFor()
        const alt=await art.getAttribute('aria-label')
        assert.match(alt,/5\/5 Friends, 44 Best chain/)
        assert.match(alt,/Ledge catch → Nap/)
        assert.match(alt,/Hummer and all five friends/)
        await trimmed()
        await page.screenshot({path:out+'/'+name+'.png'})
      }
      assert.deepEqual(await page.evaluate(()=>window.sunsetTest.sizes),[[1080,1350],[1080,1920]])
      await activate('.card .close-btn')
      assert(await still.evaluate(n=>n===window.sunsetTest.still))
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.command),'card')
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
    if(touch){
      await activate('#pause')
      assert.deepEqual(await el('.pause .earnings b').allTextContents(),[
        String(data.purse.coins),'44','2','0'
      ])
      await activate('.pause [data-command=card]')
      const art=el('#scorecard[aria-busy=false] canvas[height="1350"]')
      await art.waitFor()
      const alt=await art.getAttribute('aria-label')
      assert.match(alt,/5\/5 Friends, 44 Best chain/)
      assert.doesNotMatch(alt,/\b0\b|Butterflies|Perches|Combos|asleep at the amphitheatre/)
      assert(await el('[data-export=save]').isEnabled())
      await activate('.card .close-btn')
      await el('#panel.pause').waitFor()
    }
    assert.deepEqual(errors,[])
    console.log(profile,sizes.length,'layouts, group photo',info.width,info.height,'and completed save verified')
    await context.close()
  }
}finally{await browser.close()}
