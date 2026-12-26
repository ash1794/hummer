// Run against a local dev or preview server with node tests/player.mjs [url].
// Uses only the visible HUD, real browser input and the public Continue flow.
import assert from 'node:assert/strict'
import {existsSync, mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {cats,spawn} from '../src/layout.js'
import {metres} from '../src/scale.js'

const url=process.argv[2]||'http://127.0.0.1:5282/'
const browser=await chromium.launch({
  channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]
})
mkdirSync('checks',{recursive:true})
console.log('Chrome',browser.version(),url)

async function exercise(touch){
  const name=touch?'touch':'desktop'
  const viewport=touch?{width:320,height:568}:{width:1366,height:768}
  const page=await browser.newPage({viewport,isMobile:touch,hasTouch:touch})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  // Keep live edits on a shared dev server from reloading a run mid-jump.
  await page.routeWebSocket('**/*',()=>{})
  const keys=page.keyboard
  const cdp=await page.context().newCDPSession(page)
  const wait=ms=>page.waitForTimeout(ms)
  const el=selector=>page.locator(selector)
  const activate=selector=>touch?el(selector).tap():el(selector).click()
  const shot=label=>page.screenshot({path:'checks/player-'+name+'-'+label+'.png'})
  async function position(selector){
    const {x,y,width,height}=await el(selector).boundingBox()
    return {x:x+width/2,y:y+height/2}
  }
  const fingers=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  async function run(side=false){
    if(touch){
      const point=await position('#pad')
      await fingers('touchStart',[point])
      await fingers('touchMove',[side?{...point,x:point.x+64}:{...point,y:point.y-64}])
    }else{
      await keys.down('Shift')
      await keys.down(side?'d':'w')
    }
  }
  async function rest(){
    if(touch)await fingers('touchEnd')
    else{
      await keys.up('w')
      await keys.up('d')
      await keys.up('Shift')
    }
  }
  async function checkHud(){
    const problems=await page.evaluate(()=>{
      const issues=[]
      const hitboxes=[]
      for(const b of document.querySelectorAll('.tools button, #hud button, #pad, #notice, #scoreHud')){
        if(!b.checkVisibility())continue
        const {x,y,right,bottom}=b.getBoundingClientRect()
        if(x<0||y<0||right>innerWidth+1||bottom>innerHeight+1)issues.push('off screen '+b.id)
        for(const o of hitboxes){
          if(Math.min(right,o.right)-Math.max(x,o.x)>1&&Math.min(bottom,o.bottom)-Math.max(y,o.y)>1)
            issues.push(o.id+' overlaps '+b.id)
        }
        hitboxes.push({id:b.id,x,y,right,bottom})
      }
      for(const b of document.querySelectorAll('#task, .tracker-body span')){
        if(b.scrollWidth>b.clientWidth+1)issues.push('truncated '+b.textContent)
      }
      return issues
    })
    assert.deepEqual(problems,[])
  }
  const near=()=>el('#near').isVisible()
  const distance=async()=>parseInt(await el('#tracker b').textContent())
  async function face(){
    if(touch){
      const {x,y}=await position('#tracker')
      await page.touchscreen.tap(x,y)
    }else await keys.press('x')
    await wait(900)
  }
  // Reorient when a building has redirected Hummer. Read the same
  // rounded metres and gold invitation that a player sees.
  async function approach(){
    for(let attempt=0;attempt<24;attempt++){
      if(await near())return
      await face()
      let previous=await distance()
      const start=previous
      await run()
      for(let step=0;step<4;step++){
        await page.waitForFunction(()=>!document.getElementById('near').hidden,null,{timeout:700})
          .catch(e=>{if(e.name!=='TimeoutError')throw e})
        if(await near())return
        const next=await distance()
        if(next>=previous-1)break
        previous=next
      }
      await rest()
      await wait(300)
      if(await near())return
      const remaining=await distance()
      console.log(name,'facing',await el('#task').innerText(),start,'to',remaining,'m')
      if(start-remaining>2)continue
      if(attempt>=5&&attempt%3===1){
        // The last bend past AC 04 and other solid walls need a side step.
        await run(true)
        await wait(830)
        await rest()
        await wait(230)
      }else if(attempt>=5&&attempt%3===2){
        if(touch)await activate('#leap')
        else await keys.press('Space')
        await run()
        await wait(580)
        await rest()
        await wait(620)
      }
    }
    throw Error('Could not reach '+await el('#task').innerText())
  }
  try{
    await page.goto(url)
    await page.evaluate(()=>document.fonts.ready)
    await activate('#how')
    await activate('[data-guide="keys"]')
    await wait(320)
    await shot('guide')
    await activate('.close-btn')
    await activate('#play')
    await el('#hud').waitFor()
    await wait(610)
    await checkHud()
    await shot('opening')
    assert.equal(await el('#score').innerText(),'0/5')
    assert.equal(await page.getByRole('button',{name:'Meow',exact:true}).count(),1)
    if(touch){
      const pad=await position('#pad')
      const jump=await position('#leap')
      await fingers('touchStart',[{...pad,id:1},{...jump,id:2}])
      await fingers('touchMove',[{...pad,y:pad.y-60,id:1},{...jump,id:2}])
      await wait(410)
      await shot('jump')
      await rest()
    }else{
      await page.mouse.move(710,285)
      await page.mouse.down()
      await page.mouse.move(566,331,{steps:8})
      await page.mouse.up()
      await keys.press('Space')
      await wait(420)
      await shot('jump')
    }
    await wait(700)
    await activate('#pause')
    await activate('[data-command=how]')
    await keys.press('Escape')
    assert.equal(await el('#panel.pause').isVisible(),true)
    await activate('[data-command=reset]')
    await wait(330)
    await checkHud()
    assert.equal(await distance(),Math.round(metres(Math.hypot(cats[0].x-spawn.x,cats[0].z-spawn.z))))
    for(const [i,key] of ['e','p','f','z','r','z'].entries()){
      if(touch){
        const [width,height]=[[320,568],[568,320],[390,844],[320,568],[844,390],[320,568]][i]
        await page.setViewportSize({width,height})
        await wait(330)
      }
      const task=await el('#task').innerText()
      await checkHud()
      await approach()
      if(touch){
        await rest()
        await wait(330)
        await checkHud()
        await shot('prompt-'+i)
        await activate('#near')
      }else{
        await keys.press(key)
        // Repeat from a held direction must not cancel a requested purr or nap.
        await keys.down('w')
        await wait(200)
        await rest()
      }
      if(i===5)break
      await page.waitForFunction(count=>document.querySelector('#score').innerText===count+'/5',i+1,{timeout:4500})
      await wait(130)
      await checkHud()
      assert.equal(await el('#tracker').isVisible(),true)
      await shot('reward-'+i)
      console.log(name,task,await el('#score').innerText())
      if(i===1){
        await page.reload()
        await el('#play').filter({hasText:'Continue'}).waitFor()
        await activate('#play')
        await el('#hud').waitFor()
        await wait(480)
        assert.equal(await el('#score').innerText(),'2/5')
      }
      await wait(420)
    }
    await page.locator('body.ending').waitFor({timeout:4000})
    await wait(2880)
    await shot('catnap')
    await el('#panel.finish').waitFor({timeout:15000})
    await wait(340)
    await shot('finished')
    assert.equal(await el('.tally b').first().innerText(),'5/5')
    const records=await el('.finish .earnings b').allTextContents()
    assert.equal(records.length,4)
    assert.ok(Number(records[0])>0&&Number(records[1])>0&&Number(records[2])>0)
    assert.equal(await el('#panel').evaluate(node=>node.scrollHeight-node.clientHeight),0)
    console.log(name,'Meowcoins, best chain, most moves, combos',records.join(', '))
    await activate('.finish .gold')
    await page.reload()
    await activate('#play')
    await el('#hud').waitFor()
    await wait(440)
    assert.equal(await el('#objective').textContent(),'Catnap complete')
    assert.equal(await el('#task').innerText(),'Explore campus')
    assert.equal(await el('#score').innerText(),'5/5')
    await shot('resume')
    await activate('#pause')
    assert.deepEqual(await el('.pause .earnings b').allTextContents(),records)
    assert.deepEqual(errors,[])
    console.log(name,'sunset and saved free roam passed')
  }catch(error){
    await shot('failure')
    console.error(name,await el('#task').textContent(),await distance(),errors)
    throw error
  }finally{
    await page.close()
  }
}
try{
  for(const mode of process.argv.slice(3).length?process.argv.slice(3):['touch','desktop'])await exercise(mode==='touch')
}finally{
  await browser.close()
}
