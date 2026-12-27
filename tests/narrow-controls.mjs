// At a narrow keyboard width Map must not push Butterflies under Free roam.
// Trigger real taps with and without the on-screen stick.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {spawn} from '../src/layout.js'

const url=new URL(process.argv[2]||'http://127.0.0.1:5283/')
assert(['localhost','127.0.0.1','[::1]'].includes(url.hostname))
const out='checks/narrow'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:process.platform==='darwin'?['--use-angle=metal']:[]})
const issues=[]
try{
  for(const [touch,count] of [[false,0],[false,29],[true,0],[true,30]]){
    const page=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true})
    await page.routeWebSocket(url=>url.pathname==='/',()=>{})
    page.on('pageerror',error=>issues.push(error.message))
    await page.addInitScript(({touch,count,spawn})=>{
      localStorage.setItem('hummer.controls.v1',JSON.stringify({touch,motion:false}))
      localStorage.setItem('hummer.campus.v1',JSON.stringify({
        version:1,physical:true,player:spawn,target:{type:'cat',index:0},
        friends:[],found:Array.from({length:count},(_,i)=>i),climbs:[]
      }))
    },{touch,count,spawn})
    await page.goto(url.href)
    await page.tap('#play')
    await page.waitForSelector('#butterflies')
    await page.evaluate(()=>document.fonts.ready)
    assert.equal(await page.getAttribute('body','data-touch'),String(touch))
    assert.equal(await page.innerText('#butterflies b'),count+'/30')
    for(const width of [414,390,381,380,370,360,350,340,330,320]){
      await page.setViewportSize({width,height:568})
      await page.waitForTimeout(105)
      const bounds=await page.evaluate(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect()
        const {right,y,height}=rect('#butterflies'),gap=rect('#roam').left-right
        return {gap,x:right-7,y:y+height/2}
      })
      if(bounds.gap<2)issues.push({width,touch,count,gap:bounds.gap})
      if(width===320){
        await page.screenshot({path:out+'/'+touch+'-'+count+'.png'})
        await page.touchscreen.tap(bounds.x,bounds.y)
        await page.waitForTimeout(250)
        if(!await page.locator('.journal [data-show=butterfly][aria-selected=true]').isVisible())
          issues.push({width,touch,count,reason:'missed butterfly list'})
        assert.equal(await page.locator('#roam').getAttribute('aria-pressed'),'false',JSON.stringify(issues))
      }
    }
    await page.close()
  }
}finally{await browser.close()}
assert.deepEqual(issues,[])
console.log('40 narrow viewports and four edge taps went to Butterflies with Free roam unchanged.')
