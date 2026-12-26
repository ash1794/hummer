// Run against the local game using node tests/player-bandanas.mjs [url].
// The first bandana comes from the move sequence in How to play. A separate
// saved-game fixture covers the rest of the palette without playing for hours.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {scarves} from '../src/combos.js'

const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
const url=process.argv[2]||'http://127.0.0.1:5282/'
const saveKey='hummer.campus.v1'
mkdirSync('checks',{recursive:true})
async function play(touch){
  const mode=touch?'touch':'keyboard'
  const page=await browser.newPage({viewport:touch?{width:320,height:568}:{width:1366,height:768},
    hasTouch:touch,isMobile:touch,reducedMotion:touch?'reduce':'no-preference'})
  page.setDefaultTimeout(16000)
  await page.routeWebSocket('**/*',()=>{})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const q=selector=>page.locator(selector)
  const press=key=>page.keyboard.press(key)
  const click=selector=>touch?q(selector).tap():q(selector).click()
  const wait=ms=>page.waitForTimeout(ms)
  const shot=name=>page.screenshot({path:'checks/player-bandanas-'+mode+'-'+name+'.png'})
  const wallet=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key))?.purse,saveKey)
  const checkFocus=selector=>page.evaluate(s=>document.activeElement.matches(s),selector)
  const band=i=>'[data-bandana="'+i+'"]'
  async function checkFit(screen){
    const issues=await page.evaluate(()=>{
      const panel=document.querySelector('#panel')
      const issues=[],buttons=[]
      if(panel.clientWidth<panel.scrollWidth||panel.clientHeight<panel.scrollHeight)issues.push('panel needs scrolling')
      for(const node of panel.querySelectorAll('button')){
        const {left,top,right,bottom,width,height}=node.getBoundingClientRect()
        const name=node.getAttribute('aria-label')||node.innerText
        if(node.scrollWidth>node.clientWidth+2||left<0||right>innerWidth||top<0||bottom>innerHeight)issues.push(name+' is clipped')
        if(node.hasAttribute('data-bandana')&&(width<44||height<44))issues.push(name+' is small')
        if(document.elementFromPoint((left+right)/2,(top+bottom)/2)?.closest('button')!==node)issues.push(name+' is covered')
        for(const b of buttons){
          if(Math.min(right,b.right)>Math.max(left,b.left)+1&&Math.min(bottom,b.bottom)>Math.max(top,b.top)+1)
            issues.push(name+' overlaps '+b.name)
        }
        buttons.push({name,left,top,right,bottom})
      }
      return issues
    })
    assert.deepEqual(issues,[],mode+' '+screen+' '+issues.join(', '))
  }
  async function start(reload=false){
    if(reload)await page.reload()
    await click('#play')
    await q('#scoreHud .coin-wallet').waitFor()
    await wait(440)
  }
  async function pause(){
    if(touch)await click('#pause')
    else await press('Escape')
    await q('#panel.pause').waitFor()
    await wait(360)
    await checkFit('pause')
  }
  async function select(i,key='Enter'){
    const selector=band(i)
    const before=await wallet()
    if(touch)await click(selector)
    else{
      for(let step=0;step<12&&!await checkFocus(selector);step++)await press('Tab')
      assert.ok(await checkFocus(selector),'keyboard navigation to '+i)
      await press(key)
      assert.ok(await checkFocus(selector),'focus stayed on the swatch')
    }
    const worn=before.worn===i?-1:i
    assert.deepEqual(await wallet(),{...before,worn})
    const picked=q('.swatches [aria-pressed=true]')
    assert.equal(await picked.count(),worn<0?0:1)
    if(worn>=0)assert.equal(await picked.getAttribute('aria-label'),scarves[worn].name+' bandana')
    assert.ok(await q('#panel.pause').isVisible())
  }
  try{
    await page.goto(url)
    await click(touch?'#sharingSolo':'#sharingAllow')
    await click('#settings')
    assert.equal(await q('#shareCampus').isChecked(),!touch)
    if(!touch)await click('#shareCampus')
    await click('.settings .gold')
    assert.equal(await page.evaluate(()=>localStorage.getItem('hummer.sharing.v1')),'solo')
    await click('#how')
    await wait(360)
    for(const choice of ['keys','touch']){
      await click('[data-guide="'+choice+'"]')
      await checkFit('guide '+choice)
      const keys=await q('.guide-note kbd:visible').allTextContents()
      assert.deepEqual(keys,choice==='keys'?['R','T','L','Z']:[])
      assert.match(await q('.guide-note').innerText(),/Sphinx/)
    }
    await click('.how .gold')
    await start()
    await pause()
    assert.equal(await q('[data-bandana]:disabled').count(),scarves.length)
    await shot('locked')
    await click('.pause .gold')
    await click('#roam')
    await pause()
    assert.match(await q('.scarf-status').innerText(),/Adventure/)
    await click('.pause .gold')
    await click('#roam')
    const move=(name,key)=>touch?click('#'+name):press(key)
    await move('roll','r')
    await q('#scoreHud.chaining .chain-clock').waitFor()
    await move('stretch','t')
    await q('.chain-link').filter({hasText:'Sun salutation'}).waitFor()
    await shot('combo')
    await move('loaf','l')
    await q('#scoreHud[data-award=unlock]').waitFor()
    assert.match(await q('.coin-caption').textContent(),/Brick/)
    await shot('unlocked')
    const earned=await wallet()
    assert.equal(earned.longest,3)
    assert.equal(earned.best,earned.coins)
    assert.ok(earned.coins>=scarves[0].cost&&earned.coins<scarves[1].cost)
    assert.deepEqual(earned.discoveries,['Sun salutation'])
    console.log(mode,'Roll, Stretch, Sphinx earned',earned.coins,'Meowcoins and Brick')
    await pause()
    assert.equal(await q('[data-bandana]:enabled').count(),1)
    const records=await q('.earnings b').allTextContents()
    assert.deepEqual(records.map(Number),[earned.coins,earned.best,3,1])
    const locked=await q(band(1)).boundingBox()
    const x=locked.x+locked.width/2,y=locked.y+locked.height/2
    if(touch)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
    assert.deepEqual(await wallet(),earned)
    await select(0)
    await wait(240)
    await shot('chosen')
    await select(0,'Space')
    await select(0)
    await click('[data-command=how]')
    await press('Escape')
    await q('.pause [data-bandana][aria-pressed=true]').waitFor()
    await press('Escape')
    await q('#panel').waitFor({state:'hidden'})
    await start(true)
    await pause()
    assert.deepEqual(await q('.earnings b').allTextContents(),records)
    assert.equal(await q(band(0)).getAttribute('aria-pressed'),'true')
    await click('[data-command=reset]')
    await wait(420)
    await click('#view')
    await click('#selfie')
    await wait(1100)
    await shot('worn')
    await click('#back-photo')
    await pause()
    await select(0)
    await press('Escape')
    await start(true)
    assert.deepEqual(await wallet(),earned)
    console.log(mode,'locked action ignored, selection, removal, nested guide, reset position, photo and reload passed')
    await pause()
    await click('[data-command=home]')
    await page.evaluate(({key,balance})=>{
      const save=JSON.parse(localStorage.getItem(key))
      save.purse.coins=balance
      localStorage.setItem(key,JSON.stringify(save))
    },{key:saveKey,balance:scarves.at(-1).cost})
    await start(true)
    await pause()
    for(let i=0;i<scarves.length;i++)await select(i)
    await shot('all')
    if(touch){
      for(const [width,height] of [[375,667],[390,844],[390,390],[320,330],[320,480],[460,320],[480,320],[568,320],[667,375],[844,390],[768,1024],[1024,768]]){
        await page.setViewportSize({width,height})
        await wait(200)
        await checkFit(width+'x'+height)
        await select(width%3)
        if([480,568,844].includes(width))await shot('all-'+width)
      }
    }
    await click('[data-command=home]')
    await click('#settings')
    await click('[data-command=restart]')
    assert.match(await q('.restart p').innerText(),/Meowcoins.+bandanas/)
    await click('[data-command=new]')
    await q('#hud').waitFor()
    await pause()
    assert.equal(await q('[data-bandana]:disabled').count(),scarves.length)
    assert.deepEqual(await q('.earnings b').allTextContents(),['0','0','0','0'])
    assert.deepEqual(errors,[])
    console.log(mode,'four-colour selection, panel sizes and new game reset passed')
  }catch(err){
    await shot('issue')
    console.error(mode,errors)
    throw err
  }finally{await page.close()}
}
try{
  await play(false)
  await play(true)
}finally{await browser.close()}
