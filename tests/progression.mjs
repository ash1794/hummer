// Exercise the real HUD, input handlers and save through a running Vite dev server.
// node tests/progression.mjs [dev URL]
import {strict as assert} from 'node:assert'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {actions,cats,flutterSpots,spawn} from '../src/layout.js'

const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
const url=process.argv[2]||'http://127.0.0.1:5282/'
mkdirSync('checks',{recursive:true})

async function check(touch){
  const errors=[]
  const page=await browser.newPage({viewport:touch?{width:320,height:568}:{width:1366,height:768},
    isMobile:touch,hasTouch:touch,reducedMotion:'reduce'})
  page.setDefaultTimeout(18000)
  await page.routeWebSocket(url=>url.pathname==='/',()=>{})
  page.on('pageerror',e=>errors.push(e.message))
  const el=selector=>page.locator(selector)
  const click=selector=>touch?el(selector).tap():el(selector).click()
  const press=key=>page.keyboard.press(key)
  const toggle=()=>touch?click('#acts'):press('q')
  const moves=()=>el('#actions button:visible').evaluateAll(nodes=>nodes.map(n=>n.id))
  const shot=id=>page.screenshot({path:'checks/progression-'+(touch?'touch':'key')+'-'+id+'.png'})
  const advance=(seconds=.06,point)=>page.evaluate(({seconds,point})=>{
    const sim=window.__hummer
    if(point)sim.teleport(point.x,point.z,point.angle??0)
    sim.simulate(seconds)
    sim.render()
  },{seconds,point})
  const start=async()=>{
    await click('#play')
    await el('#meow').waitFor()
    assert.ok(await page.evaluate(()=>!!window.__hummer),'Pass the dev server URL')
    await page.evaluate(()=>window.__hummer.manual())
    await advance()
  }
  const layout=async(id,width,height)=>{
    await page.setViewportSize({width,height})
    // The GL viewport is cleared by the next resize event, so let the
    // canvas and tracker measure their new dimensions before we render.
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    await advance()
    const problems=await page.evaluate(()=>{
      const issues=[],boxes=[]
      for(const b of document.querySelectorAll('#actions button,#acts,#pad,#leap,#near,#moves,#tracker')){
        if(!b.checkVisibility({visibilityProperty:true}))continue
        const {x,y,right,bottom,width,height}=b.getBoundingClientRect()
        if(x<0||y<0||right>innerWidth+1||bottom>innerHeight+1)issues.push(b.id+' off screen')
        if(width<24||height<24)issues.push(b.id+' too small')
        if(!b.contains(document.elementFromPoint(x+width/2,y+height/2)))issues.push(b.id+' obstructed')
        const touch=document.body.dataset.touch==='true'
        if(b.matches('#actions:is(.named,[data-few]) button')||touch&&b.matches('#actions button')){
          const label=b.querySelector('span')
          const r=label.getBoundingClientRect()
          if(!label.offsetWidth||r.left<x-1||r.right>right+1||r.top<y-1||r.bottom>bottom+1||
            getComputedStyle(label).opacity!=='1')issues.push(b.id+' label outside button')
          if(touch&&!b.closest('.named')&&(width<44||height<44))issues.push(b.id+' small shortcut')
        }
        for(const prev of boxes){
          const dx=Math.min(right,prev.right)-Math.max(x,prev.x),dy=Math.min(bottom,prev.bottom)-Math.max(y,prev.y)
          if(dx>1&&dy>1)issues.push(b.id+' covers '+prev.id+' by '+Math.round(dx)+'x'+Math.round(dy))
        }
        boxes.push({id:b.id,x,y,right,bottom})
      }
      return issues
    })
    if(problems.length)errors.push({id,width,height,problems})
    if(problems.length||[320,480,568,1366].includes(width))await shot(id+'-'+width)
  }
  try{
    await page.goto(url)
    await page.evaluate(()=>document.fonts.ready)
    await start()
    assert.deepEqual(await moves(),['meow','purr'])
    assert.ok(await page.getByRole('button',{name:'All moves',exact:true}).isVisible())
    await shot('opening')
    await toggle()
    assert.deepEqual(await moves(),Object.keys(actions))
    assert.equal(await el('#acts').getAttribute('aria-pressed'),'true')
    for(const [id,{label,key}] of Object.entries(actions)){
      assert.equal(await el('#'+id).getAttribute('aria-label'),label)
      assert.equal(await el('#'+id).getAttribute('aria-keyshortcuts'),key)
    }
    if(!touch)await el('#nap').focus()
    await toggle()
    if(!touch)assert.equal(await page.evaluate(()=>document.activeElement.id),'acts')
    assert.deepEqual(await moves(),['meow','purr'])
    await click('#purr')
    await advance(1.18)
    const hint=await page.evaluate(()=>window.__hummer.score.hint[0])
    assert.ok(await el('#actions button[aria-keyshortcuts="'+hint+'"]').isVisible(),'Current combo suggestion is available')
    // The render loop is frozen. A player may tap the next action before
    // the next WebGL frame, especially on a phone under load.
    await click('#roam')
    const freeMoves=touch?['meow','purr','sit']:Object.keys(actions)
    assert.deepEqual(await moves(),freeMoves,'Free roam shortcuts must change immediately')
    await advance()
    assert.deepEqual(await moves(),freeMoves)
    if(touch){
      assert.equal(await el('#leap').innerText(),'Jump')
      await toggle()
      assert.deepEqual(await moves(),Object.keys(actions))
      await toggle()
      assert.deepEqual(await moves(),freeMoves)
    }
    await click('#roam')
    assert.deepEqual(await moves(),['meow','purr'],'Stale free-roam controls before the next frame')
    await advance()
    assert.deepEqual(await moves(),['meow','purr'])

    // A late friend encountered out of order should expose only the requested
    // move. Walking away before trying it should keep the opening bar quiet.
    const miso=cats.find(cat=>cat.action==='roll')
    const visit={x:miso.x,z:miso.z-2}
    await advance(.12,visit)
    assert.ok(await el('#roll.suggested').isVisible())
    assert.ok((await el('#near').innerText()).includes(miso.ask))
    await advance(.12,spawn)
    assert.equal(await el('#roll').isVisible(),false)
    await advance(.12,visit)
    for(const size of touch?[[320,568],[390,844],[568,320],[844,390]]:[[1366,768],[950,680],[670,510]])await layout('near',...size)
    await toggle()
    const sizes=touch?[[320,568],[390,844],[430,932],[480,320],[568,320],[667,375],[720,540],[768,1024],[800,600],[844,390],[1024,768]]:
      [[360,720],[568,320],[670,510],[720,540],[800,600],[950,680],[960,680],[1024,768],[1366,768]]
    for(const size of sizes)await layout('all',...size)
    await toggle()
    await click('#near')
    await advance(1.2)
    assert.deepEqual(await page.evaluate(()=>window.__hummer.quest.state.friends),[cats.indexOf(miso)])
    if(!touch)assert.ok(await el('#sit').isVisible())
    assert.ok(await el('#roll').isVisible())

    // A physical jump remains distinct from the action shortcuts.
    const reader=cats.find(cat=>cat.ledge)
    await advance(.12,{x:reader.x,z:reader.z,angle:Math.PI})
    assert.ok((await el('#near').innerText()).includes('Jump up to Footnote'))
    assert.equal(await el('#near kbd').isVisible(),!touch)
    assert.equal(await el('#near kbd').textContent(),'Space')
    assert.equal(await el('#leap').getAttribute('aria-describedby'),'near')
    assert.equal(await el('#nap').isVisible(),false)
    let input
    if(touch){
      assert.deepEqual(await moves(),['meow','purr','sit'])
      await click('#near')
      await advance(1.75)
      assert.ok(await el('#nap.suggested').isVisible(),'The tap cue performs an unheld jump')
      await advance(.12,{x:reader.x,z:reader.z,angle:Math.PI})
      input=await page.context().newCDPSession(page)
      const {x,y,width,height}=await el('#leap').boundingBox()
      await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width/2,y:y+height/2}]})
    }else await page.keyboard.down('Space')
    const held=await page.evaluate(()=>{
      const h=window.__hummer
      for(let i=0;i<100;i++){
        h.simulate(1/60)
        if(h.move.state.holding){h.render();return true}
      }
      return false
    })
    assert.ok(held,'Physical jump catches the ledge')
    assert.ok((await el('#near').innerText()).includes('Release to climb'))
    assert.equal(await el('#announcement').innerText(),touch?'Release to climb':'Release Space to climb')
    await shot('held')
    if(touch)await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    else await page.keyboard.up('Space')
    await advance(1.25)
    assert.equal(await el('#leap').getAttribute('aria-describedby'),null)
    assert.ok(await el('#nap.suggested').isVisible())
    assert.ok((await el('#near').innerText()).includes(reader.ask))

    // A collected butterfly and an unlisted shortcut also teach moves.
    const [x,z]=flutterSpots[0]
    await advance(.15,{x,z})
    await advance(.1,spawn)
    assert.ok((await page.evaluate(()=>window.__hummer.quest.state.found)).includes(0))
    assert.ok(await el('#pounce').isVisible())
    assert.equal(await el('#loaf').isVisible(),false)
    if(touch){await toggle();await click('#loaf');await toggle()}
    else await press('l')
    await advance(.2)
    assert.ok(await el('#loaf[aria-pressed=true]').isVisible())
    await page.reload()
    await start()
    if(touch){
      assert.deepEqual(await moves(),['meow','purr','sit'])
      assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('hummer.controls.v1')).tried.includes('loaf')))
      await toggle()
    }
    for(const id of ['loaf','pounce','roll','sit'])assert.ok(await el('#'+id).isVisible(),id+' restored')
    if(touch)await toggle()
    assert.equal(await el('#nap').isVisible(),false)
    await shot('restored')
    if(touch){
      // With motion enabled the outgoing Meow tooltip used to fade over
      // Purr at the edge of the stick on a full Free roam bar.
      await page.emulateMedia({reducedMotion:'no-preference'})
      await page.waitForFunction(()=>document.body.dataset.motion==='on')
      await click('#roam')
      await click('#meow')
      await click('#purr')
      await layout('quick-switch',390,844)
      assert.deepEqual(await moves(),['meow','purr','sit'])
      await page.emulateMedia({reducedMotion:'reduce'})
      await click('#roam')
    }
    await click('#pause')
    await click('[data-command=home]')
    await click('#settings')
    await click('[data-command=restart]')
    await click('[data-command=new]')
    await el('#meow').waitFor()
    await advance()
    assert.deepEqual(await moves(),['meow','purr'])
    assert.deepEqual(errors,[])
    console.log(touch?'Touch':'Keyboard','progressive controls, full access, jumps and restored moves passed')
  }finally{
    if(errors.length)console.log(errors)
    await page.close()
  }
}
try{await check(false);await check(true)}finally{await browser.close()}
