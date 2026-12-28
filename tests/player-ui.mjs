// node tests/player-ui.mjs [dev or preview URL]
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
const url=process.argv[2]||'http://127.0.0.1:5283/'
mkdirSync('checks',{recursive:true})
const errors=[]
async function check(touch){
  const page=await browser.newPage({viewport:{width:touch?320:1366,height:touch?568:768},isMobile:touch,hasTouch:touch})
  page.setDefaultTimeout(16000)
  await page.routeWebSocket(url=>url.pathname==='/',()=>{})
  page.on('websocket',ws=>{if(new URL(ws.url()).pathname==='/walk')errors.push('Unexpected multiplayer connection')})
  page.on('pageerror',e=>errors.push(e.message))
  const wait=ms=>page.waitForTimeout(ms)
  const el=selector=>page.locator(selector)
  const click=selector=>touch?el(selector).tap():el(selector).click()
  const press=key=>page.keyboard.press(key)
  const shot=id=>page.screenshot({path:'checks/player-'+(touch?'finger':'key')+'-'+id+'.png'})
  const session=touch?await page.context().newCDPSession(page):null
  const finger=async(selector,id)=>{
    const {x,y,width,height}=await el(selector).boundingBox()
    return {x:x+width/2,y:y+height/2,id}
  }
  const dispatchTouch=(type,touchPoints=[])=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  async function earlyMovement(){
    // Try moving during the opening portrait, before using the tracker.
    if(touch){
      const stick=await finger('#pad',1)
      await dispatchTouch('touchStart',[stick])
      await dispatchTouch('touchMove',[{...stick,y:stick.y-57}])
    }else await page.keyboard.down('w')
    try{
      await el('#near').filter({hasText:/Chai/}).waitFor({timeout:3500})
    }catch{
      errors.push((touch?'Joystick':'W')+' did not approach Chai during the opening portrait')
    }finally{
      if(touch)await dispatchTouch('touchEnd')
      else await page.keyboard.up('w')
    }
    await wait(250)
    await shot('early')
  }
  const layout=async(id,width,height)=>{
    await page.setViewportSize({width,height})
    await wait(200)
    const problems=await page.evaluate(()=>{
      const boxes=[],issues=[]
      for(const node of document.querySelectorAll('button,#pad,#notice,#scoreHud')){
        if(!node.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue
        const {x,y,right,bottom}=node.getBoundingClientRect()
        const id=node.id||node.innerText
        if(x<0||y<0||right>innerWidth+1||bottom>innerHeight+1)issues.push(id+' offscreen')
        if(node.parentElement.id==='actions'&&node.querySelector('span').getBoundingClientRect().width>node.clientWidth+2&&node.parentElement.classList.contains('named'))issues.push('label '+id)
        for(const b of boxes){
          const dx=Math.min(right,b.right)-Math.max(x,b.x),dy=Math.min(bottom,b.bottom)-Math.max(y,b.y)
          if(dx>1&&dy>1)issues.push(id+' overlaps '+b.id+' by '+Math.round(dx)+'x'+Math.round(dy))
        }
        boxes.push({id,x,y,right,bottom})
      }
      return issues
    })
    if(problems.length)errors.push({id,width,height,problems})
    if(problems.length||[320,568,390,1366].includes(width))await shot(id+'-'+width)
  }
  try{
    await page.goto(url)
    await page.evaluate(()=>document.fonts.ready)
    await click('#meet')
    await el('#studio').waitFor()
    await click('[data-action="groom"]:visible')
    await wait(720)
    await shot('groom')
    await click('#leave-studio')
    await click('#play')
    await el('#hud').waitFor()
    await el('#meow').waitFor()
    await wait(250)
    assert.equal(await el('#actions button').count(),9)
    await shot('opening')
    await earlyMovement()
    await click('#roam')
    await el('#roam[aria-pressed=true]').waitFor()
    await click('#acts')
    await el('#actions.named').waitFor()
    for(const action of ['meow','groom','loaf','stretch','sit','roll','purr','nap','pounce']){
      await click('#'+action)
      await el('#'+action+'[aria-pressed=true]').waitFor()
      assert.equal(await el('#panel').isVisible(),false)
      if(action==='groom'){
        await press('g')
        await el('#groom[aria-pressed=false]').waitFor()
      }
      if(action==='loaf')await shot('loaf')
    }
    await wait(650)
    await click('#acts')
    await el('#actions:not(.named)').waitFor()
    await page.reload()
    await click('#roamStart')
    await el('#roam[aria-pressed=true]').waitFor()
    await wait(500)
    for(const node of ['#quest','#tracker','#butterflies','#near'])assert.equal(await el(node).isVisible(),false)
    await shot('free')
    console.log(touch?'Touch':'Desktop','nine inline actions and free-roam reload passed')
    await press('o')
    await el('#roam[aria-pressed=false]').waitFor()
    await click('#pause')
    await click('[data-command=how]')
    await click('[data-guide="keys"]')
    await wait(330)
    await shot('guide')
    await press('Escape')
    await el('#panel.pause').waitFor()
    await click('[data-command="reset"]')
    await wait(260)
    if(!await el('#near').isVisible()){
      await press('x')
      await wait(600)
      await page.keyboard.down('w')
      try{await page.waitForFunction(()=>!document.getElementById('near').hidden,null,{timeout:18000})}finally{await page.keyboard.up('w')}
    }
    await wait(600)
    assert.equal(await el('#meow.suggested').count(),1)
    const sizes=touch?[[320,568],[360,720],[375,667],[390,844],[414,896],[430,932],[568,320],[667,375],[720,360],[740,415],[844,390],[932,430],[768,1024],[1024,768]]:[[1366,768],[1280,720],[1140,880],[1024,768],[960,680],[800,600],[360,720]]
    for(const [width,height] of sizes)await layout('near',width,height)
    await press('q')
    assert.equal(await el('#panel').isVisible(),false)
    assert.equal(await el('#actions.named').count(),1)
    for(const [width,height] of sizes)await layout('names',width,height)
    await press('Escape')
    assert.equal(await el('#actions.named').count(),0)
    assert.equal(await el('#panel').isVisible(),false)
    await press('m')
    await el('#panel.journal').waitFor()
    await el('#panel [data-show]').last().focus()
    await press('m')
    await el('#panel').waitFor({state:'hidden'})
    await click('#meow')
    await page.waitForFunction(()=>document.getElementById('score').innerText==='1/5')
    await wait(300)
    await click('#roam')
    await el('#roam[aria-pressed=true]').waitFor()
    await click('#roam')
    await el('#roam[aria-pressed=false]').waitFor()
    assert.equal(await el('#score').innerText(),'1/5')
    if(touch){
      const pad=await finger('#pad',1),leap=await finger('#leap',2)
      await dispatchTouch('touchStart',[pad,leap])
      await dispatchTouch('touchMove',[{...pad,y:pad.y-60},leap])
      await wait(400)
      await shot('jump')
      await dispatchTouch('touchEnd')
      await session.detach()
    }else{
      await page.mouse.move(235,330)
      await page.mouse.down()
      await page.mouse.move(133,381,{steps:8})
      await page.mouse.up()
      await press('Space')
      await wait(400)
      await shot('jump')
    }
    await wait(860)
    await click('#view')
    await el('#photo').waitFor()
    const downloads=[]
    page.on('download',file=>downloads.push(file))
    if(touch)await click('#capture')
    else await press('Space')
    await el('.photo-review img').evaluate(image=>image.decode())
    await click('#retake')
    await click('#capture')
    await el('.photo-review img').evaluate(image=>image.decode())
    assert.equal(downloads.length,0,'Taking or retaking a photo started a download')
    const [photo]=await Promise.all([page.waitForEvent('download'),click('#save-photo')])
    assert.equal(await photo.failure(),null)
    assert.match(photo.suggestedFilename(),/\.jpg$/)
    assert.equal(downloads.length,1)
    await click('#back-photo')
    await press('Escape')
    assert.equal(await el('#panel.pause').isVisible(),true)
    await click('[data-command=home]')
    await click('#settings')
    await click('[data-command=restart]')
    await click('.restart .link-button')
    assert.equal(await el('#panel.settings').isVisible(),true)
    await click('[data-command=restart]')
    await click('[data-command=new]')
    await el('#hud').waitFor()
    await wait(370)
    assert.equal(await el('#score').innerText(),'0/5')
    await click('#view')
    await el('#photo').waitFor()
    // A loss can precede the shutter or interrupt asynchronous encoding.
    const attempts=await page.evaluate(async before=>{
      const canvas=document.querySelector('#world'),button=document.querySelector('#capture')
      const gl=canvas.getContext('webgl2'),loss=gl.getExtension('WEBGL_lose_context')
      let encoded=0
      canvas.toBlob=callback=>{
        encoded++
        if(!before)loss.loseContext()
        callback(new Blob(['invalid frame'],{type:'image/jpeg'}))
      }
      if(before)loss.loseContext()
      button.click()
      await new Promise(resolve=>setTimeout(resolve,0))
      return {lost:gl.isContextLost(),encoded,busy:button.hasAttribute('aria-busy')}
    },touch)
    assert.deepEqual(attempts,{lost:true,encoded:touch?0:1,busy:false})
    assert.equal(await el('.photo-review').isVisible(),false)
    assert.match(await el('#notice').innerText(),/Try again/)
    assert.equal(downloads.length,1)
    console.log(touch?'Touch':'Desktop','inline labels, invitation, photo, return to title, new game passed')
  }catch(error){
    await shot('failure')
    throw error
  }finally{
    await page.close()
  }
}
try{
  await check(true)
  await check(false)
  console.log(JSON.stringify(errors))
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
}
