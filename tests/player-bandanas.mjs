// node tests/player-bandanas.mjs [url] [mode]. Set FULL_PALETTE=1 to earn
// the entire palette through play. No save or developer fixtures required.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'

const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
const url=process.argv[2]||'http://127.0.0.1:5283/'
const scarves=['Brick','Jamun','Peacock','Marigold']
const sky=-1
const complete=process.env.FULL_PALETTE==='1'
mkdirSync('checks',{recursive:true})
async function play(touch){
  const mode=touch?'touch':'keyboard'
  const page=await browser.newPage({viewport:touch?{width:320,height:568}:{width:1366,height:768},
    hasTouch:touch,isMobile:touch,reducedMotion:touch?'reduce':'no-preference'})
  page.setDefaultTimeout(16000)
  await page.routeWebSocket(url=>url.pathname==='/',()=>{})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('websocket',ws=>{if(new URL(ws.url()).pathname==='/walk')errors.push('Unexpected multiplayer connection')})
  const q=selector=>page.locator(selector)
  const press=key=>page.keyboard.press(key)
  const click=selector=>touch?q(selector).tap():q(selector).click()
  const wait=ms=>page.waitForTimeout(ms)
  const shot=name=>page.screenshot({path:'checks/player-bandanas-'+mode+'-'+name+'.png'})
  const wallet=async()=>{
    const [coins,best,longest,combos]=(await q('.pause .earnings b').allTextContents()).map(Number)
    const worn=await q('.swatches').evaluate(root=>{
      const chosen=root.querySelector('[aria-pressed=true]')
      return chosen?Number(chosen.dataset.bandana):null
    })
    return {coins,best,longest,combos,worn}
  }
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
    const worn=before.worn===i?null:i
    assert.deepEqual(await wallet(),{...before,worn})
    const picked=q('.swatches [aria-pressed=true]')
    assert.equal(await picked.count(),worn===null?0:1)
    if(worn!==null)assert.equal(await picked.getAttribute('aria-label'),(worn===sky?'Sky':scarves[worn])+' bandana')
    assert.ok(await q('#panel.pause').isVisible())
  }
  try{
    await page.goto(url)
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
    assert.equal(await q('.earnings small').last().textContent(),'Combos')
    assert.equal((await wallet()).worn,null)
    assert(await q(band(sky)).isEnabled())
    await shot('locked')
    await click('.pause .gold')
    await click('#roam')
    await pause()
    assert.match(await q('.scarf-status').innerText(),/room or perch \+15.*Butterfly \+5/)
    await click('.pause .gold')
    await click('#roam')
    const move=async(name,key)=>{
      if(!touch)return press(key)
      if(!await q('#'+name).isVisible())await click('#acts')
      await click('#'+name)
    }
    await move('roll','r')
    await q('#scoreHud.chaining .chain-clock').waitFor()
    await move('stretch','t')
    await q('.chain-link').filter({hasText:'Sun salutation'}).waitFor()
    if(touch){
      // A larger text setting should move the complete sum to its own row
      // before the total runs out of the pill or off the right edge.
      const fit=await q('#scoreHud').evaluate(hud=>{
        const initial=hud.style.webkitTextSizeAdjust
        try{
          return ['100%','150%'].map(scale=>{
            hud.style.webkitTextSizeAdjust=scale
            const box=hud.getBoundingClientRect()
            const sum=hud.querySelector('.chain-sum')
            const result=sum.querySelector('strong')
            const r=result.getBoundingClientRect()
            return r.width>0&&r.right<=Math.min(box.right,innerWidth)&&r.bottom<=box.bottom&&
              Number(sum.querySelector('.chain-base').textContent)*2===Number(result.textContent)
          })
        }finally{hud.style.webkitTextSizeAdjust=initial}
      })
      assert.deepEqual(fit,[true,true])
    }
    await shot('combo')
    await move('loaf','l')
    await q('#scoreHud[data-award=unlock]').waitFor()
    assert.match(await q('.coin-caption').textContent(),/Brick/)
    await shot('unlocked')
    if(await q('#actions.named').isVisible())await click('#acts')
    await pause()
    const earned=await wallet()
    assert.equal(earned.longest,3)
    assert.equal(earned.best,earned.coins)
    assert.ok(earned.coins>=30&&earned.coins<140)
    assert.equal(earned.combos,1)
    console.log(mode,'Lounge, Stretch, Sphinx earned',earned.coins,'Meowcoins and Brick')
    assert.equal(await q('[data-bandana]:enabled').count(),2)
    const records=await q('.earnings b').allTextContents()
    assert.deepEqual(records.map(Number),[earned.coins,earned.best,3,1])
    const locked=await q(band(1)).boundingBox()
    const x=locked.x+locked.width/2,y=locked.y+locked.height/2
    if(touch)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
    assert.deepEqual(await wallet(),earned)
    await select(sky)
    await select(0)
    await wait(240)
    await shot('chosen')
    await select(sky)
    await shot('sky')
    await select(0)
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
    await select(sky)
    await press('Escape')
    await start(true)
    await pause()
    assert.equal(await q(band(sky)).getAttribute('aria-pressed'),'true')
    assert.deepEqual(await q('.earnings b').allTextContents(),records)
    await select(0)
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
    await pause()
    assert.deepEqual(await wallet(),earned)
    console.log(mode,'locked action ignored, selection, removal, nested guide, reset position, photo and reload passed')
    if(complete){
      for(let turn=0;turn<6&&(await wallet()).coins<720;turn++){
        await click('[data-command=home]')
        await start()
        await move('roll','r')
        await q('#scoreHud.chaining .chain-clock').waitFor()
        await move('stretch','t')
        await q('.chain-link').filter({hasText:'Sun salutation'}).waitFor()
        await move('groom','g')
        await q('.chain-link').filter({hasText:'Clean sweep'}).waitFor()
        await move('loaf','l')
        await q('#scoreHud[data-award=unlock],#scoreHud[data-award=bank]').waitFor()
        await pause()
        console.log(mode,'earned balance',(await wallet()).coins)
      }
      assert.equal(await q('[data-bandana]:enabled').count(),scarves.length+1)
      for(let i=0;i<scarves.length;i++)await select(i)
      await shot('all')
    }
    if(touch){
      for(const [width,height] of [[375,667],[390,844],[390,390],[320,330],[320,480],[460,320],[480,320],[568,320],[667,375],[844,390],[768,1024],[1024,768]]){
        await page.setViewportSize({width,height})
        await wait(200)
        await checkFit(width+'x'+height)
        await select(complete?width%3:0)
        if([480,568,844].includes(width))await shot((complete?'all-':'first-')+width)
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
    console.log(mode,complete?'four-colour selection,':'selection,','panel sizes and new game reset passed')
  }catch(err){
    await shot('issue')
    console.error(mode,errors)
    throw err
  }finally{await page.close()}
}
try{
  for(const mode of process.argv.slice(3).length?process.argv.slice(3):['keyboard','touch'])await play(mode==='touch')
}finally{await browser.close()}
