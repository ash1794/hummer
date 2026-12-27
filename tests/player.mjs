// Run against a local dev or preview server with node tests/player.mjs [url].
// Uses only the visible HUD, browser input and the public Continue flow.
// For a second engine use PLAYER_ENGINE=webkit or PLAYER_ENGINE=firefox.
// WebKit uses emulated taps with pointer drags. Firefox runs the desktop route.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {chromium,webkit,firefox} from 'playwright'
import {lineName} from '../src/combos.js'

const url=process.argv[2]||'http://127.0.0.1:5283/'
const engine=process.env.PLAYER_ENGINE||'chromium'
const engines={chromium,webkit,firefox}
assert(Object.hasOwn(engines,engine),'Expected chromium, webkit or firefox')
const runner=engines[engine]
const modes=process.argv.slice(3)
if(!modes.length)modes.push(...(engine==='firefox'?['desktop']:['touch','desktop']))
assert(modes.every(m=>m==='desktop'||m==='touch'&&engine!=='firefox'),'Expected touch or desktop. Use desktop with Firefox.')
const browser=await runner.launch(engine==='chromium'?{
  channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]
}:{})
mkdirSync('checks',{recursive:true})
console.log(engine,browser.version(),url)

async function exercise(touch){
  const name=(engine==='chromium'?'':engine+'-')+(touch?'touch':'desktop')
  const viewport=touch?{width:320,height:568}:{width:1366,height:768}
  const context=await browser.newContext({viewport,isMobile:touch,hasTouch:touch})
  const page=await context.newPage()
  page.setDefaultTimeout(15000)
  const errors=[],trail=[]
  page.on('console',m=>{if(m.type()==='error')console.warn(engine,m.text().slice(0,300))})
  page.on('pageerror',error=>errors.push(error.message))
  page.on('websocket',ws=>{if(new URL(ws.url()).pathname==='/walk')errors.push('Unexpected multiplayer connection')})
  // Keep live edits on a shared dev server from reloading a run mid-jump.
  await page.routeWebSocket(url=>url.pathname==='/',()=>{})
  const keys=page.keyboard
  const cdp=touch&&engine==='chromium'?await page.context().newCDPSession(page):null
  const wait=ms=>page.waitForTimeout(ms)
  const el=selector=>page.locator(selector)
  const activate=selector=>touch?el(selector).tap():el(selector).click()
  const shot=label=>page.screenshot({path:'checks/player-'+name+'-'+label+'.png'})
  let start=0
  async function record(label){
    const seconds=(performance.now()-start)/1000
    const view=await page.evaluate(()=>{
      const visible=node=>node&&node.checkVisibility({visibilityProperty:true,opacityProperty:true})
      const read=id=>{const node=document.querySelector(id);return visible(node)?node.innerText.replace(/\s+/g,' ').trim():''}
      return {task:read('#task'),distance:read('#tracker b'),cue:read('#near'),notice:read('#notice'),score:read('#score'),
        coins:read('#scoreHud .coin-wallet b'),moves:[...document.querySelectorAll('#actions [data-action]')].filter(visible).map(node=>node.id)}
    })
    trail.push({label,seconds:+seconds.toFixed(2),...view})
    console.log(name,seconds.toFixed(1)+'s',label,view.task,view.cue||view.distance)
    await shot(label)
    return view
  }
  async function position(selector){
    const {x,y,width,height}=await el(selector).boundingBox()
    return {x:x+width/2,y:y+height/2}
  }
  // Only Chromium exposes low-level touch drags. On WebKit use the real
  // pointer-driven stick and keep emulated touch taps for HUD actions.
  async function fingers(type,touchPoints=[]){
    if(cdp)return cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    if(type==='touchEnd')return page.mouse.up()
    const [{x,y}]=touchPoints
    await page.mouse.move(x,y)
    if(type==='touchStart')await page.mouse.down()
  }
  let moving=false
  async function run(side=false){
    moving=true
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
    if(!moving)return
    moving=false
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
        if(!b.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue
        const {x,y,right,bottom}=b.getBoundingClientRect()
        if(x<0||y<0||right>innerWidth+1||bottom>innerHeight+1)issues.push('off screen '+b.id)
        for(const o of hitboxes){
          if(Math.min(right,o.right)-Math.max(x,o.x)>1&&Math.min(bottom,o.bottom)-Math.max(y,o.y)>1)
            issues.push(o.id+' overlaps '+b.id)
        }
        hitboxes.push({id:b.id,x,y,right,bottom})
      }
      for(const b of document.querySelectorAll('#task, .tracker-body span, #near')){
        if(b.scrollWidth>b.clientWidth+1)issues.push('truncated '+b.textContent)
      }
      return issues
    })
    if(problems.length){
      errors.push(...problems)
      console.log(name,'layout',problems)
      await shot('collision-'+trail.length)
    }
  }
  const near=()=>el('#near').isVisible()
  const distance=async()=>parseInt(await el('#tracker b').textContent())
  async function face(){
    if(touch){
      await el('#tracker').waitFor()
      const {x,y}=await position('#tracker')
      await page.touchscreen.tap(x,y)
    }else await keys.press('x')
    await wait(900)
  }
  // Reorient when a building has redirected Hummer. Read the same
  // rounded metres and gold invitation that a player sees.
  async function approach(){
    const section=(await el('#task').innerText()).split(' ').at(-1)
    const stage=section==='Amphitheatre'
    for(let attempt=0;attempt<24;attempt++){
      if(await near())return
      await face()
      let previous=await distance()
      const start=previous
      if(stage&&start<=45)await record('stage-align-'+attempt)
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
      if(start-remaining<2)await record('turn-'+section+'-'+attempt)
      // At the amphitheatre the tracker should guide the entire trip to
      // the aisle. A player following it shouldn't need to jump the seats.
      if(stage||start-remaining>2)continue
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
  async function climb(){
    await rest()
    await wait(270)
    const prompt=await record('footnote-jump')
    assert.match(prompt.cue,/jump.*footnote/i)
    await checkHud()
    if(touch)await activate('#near')
    else await keys.down('Space')
    try{
      if(!touch){
        await el('#near').filter({hasText:/release/i}).waitFor({timeout:4000})
        await wait(200)
        await record('footnote-hold')
        await checkHud()
      }
    }finally{if(!touch)await keys.up('Space')}
    await el('#near').filter({hasText:/nap.*footnote/i}).waitFor({timeout:5000})
    await wait(180)
    await record('footnote-landing')
    await checkHud()
  }
  try{
    await page.goto(url)
    await page.evaluate(()=>document.fonts.ready)
    await el('#play').waitFor()
    await wait(630)
    await shot('title')
    start=performance.now()
    await activate('#play')
    await el('#hud').waitFor()
    await record('opening')
    await wait(800)
    await record('first-look')
    await wait(1600)
    const first=await record('first-actions')
    await checkHud()
    assert.equal(first.score,'0/5')
    assert.ok(first.moves.includes('meow')&&first.moves.includes('purr'))
    assert.ok(first.moves.length<=3,'First play starts with a small number of moves')
    assert.equal(await el('#panel').isVisible(),false)
    for(const [i,key] of ['e','p','f','z','r','z'].entries()){
      if(touch){
        const [width,height]=[[320,568],[568,320],[390,844],[320,568],[844,390],[320,568]][i]
        await page.setViewportSize({width,height})
        await wait(330)
      }
      const task=await el('#task').innerText()
      await checkHud()
      await approach()
      if(i===3)await climb()
      if(touch){
        await rest()
        await wait(330)
        await checkHud()
        await record('prompt-'+i)
        await activate('#near')
      }else{
        await keys.press(key)
        // Repeat from a held direction must not cancel a requested purr or nap.
        if(moving)await keys.down('w')
        await wait(200)
        await rest()
      }
      if(i===5)break
      await page.waitForFunction(count=>document.querySelector('#score').innerText===count+'/5',i+1,{timeout:4500})
      await wait(130)
      await checkHud()
      assert.equal(await el('#tracker').isVisible(),true)
      await record('reward-'+i)
      console.log(name,task,await el('#score').innerText())
      if(i===1){
        await page.reload()
        await el('#play').filter({hasText:'Continue'}).waitFor()
        await activate('#play')
        await el('#hud').waitFor()
        await wait(480)
        assert.equal(await el('#score').innerText(),'2/5')
        await record('continue')
      }
      await wait(420)
    }
    await page.locator('body.ending').waitFor({timeout:4000})
    await wait(2880)
    await record('catnap')
    await el('#reunion').waitFor({timeout:15000})
    assert.equal(await el('#panel.finish').isVisible(),false)
    await wait(1470)
    await record('reunion')
    await activate('#your-run')
    await el('#panel.finish').waitFor({timeout:4000})
    await wait(340)
    await record('finished')
    assert.equal(await el('.tally b').first().innerText(),'5/5')
    const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hummer.campus.v1')))
    const {finished,purse}=await saved()
    assert.equal(finished,true)
    const {coins,best,longest,combos,bestLine}=purse
    assert.ok(coins>0&&best>0&&longest>0)
    const compact=new Intl.NumberFormat('en',{notation:'compact',maximumSignificantDigits:3})
    const records=[coins,best,longest,combos].map(n=>n>=10000?compact.format(n):String(n))
    assert.deepEqual(await el('.finish .tally b').allTextContents(),['5/5',records[1]])
    assert.equal(await el('.finish .best-line').textContent(),'Best line '+lineName(bestLine))
    assert(await el('.finish .sunset-photo').isVisible())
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
    assert.deepEqual((await saved()).purse,purse)
    assert.deepEqual(errors,[])
    console.log(name,'sunset and saved free roam passed')
  }catch(error){
    await shot('failure')
    console.error(name,await page.evaluate(()=>document.body.innerText.slice(0,350)),errors)
    throw error
  }finally{
    writeFileSync('checks/player-'+name+'-timeline.json',JSON.stringify({trail,errors},null,2)+'\n')
    await context.close()
  }
}
try{
  for(const mode of modes)await exercise(mode==='touch')
}finally{
  await browser.close()
}
