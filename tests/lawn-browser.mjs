// node tests/lawn-browser.mjs [dev URL]
// Clock control only. Walk from a fresh save with actual keyboard and touch gestures.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'

const url=process.argv[2]||'http://127.0.0.1:5283/'
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
mkdirSync('checks/stories',{recursive:true})
async function visit(touch,width,height){
  const name='lawns-'+width,errors=[]
  const page=await browser.newPage({hasTouch:touch,isMobile:touch,viewport:{width,height}})
  page.setDefaultTimeout(15000)
  const cdp=await page.context().newCDPSession(page)
  const finger=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  page.on('pageerror',e=>errors.push(e.message))
  await page.routeWebSocket('**/*',()=>{})
  await page.addInitScript(()=>{
    let seed=13131
    Math.random=()=>{seed=seed*16807%2147483647;return seed/2147483647}
    Object.defineProperty(window,'__hummer',{configurable:true,set(game){
      game.manual()
      Object.defineProperty(window,'__hummer',{value:game})
    }})
  })
  const tap=id=>page.locator('#'+id).tap()
  const shot=what=>page.screenshot({path:'checks/stories/'+name+'-'+what+'.png'})
  const advance=seconds=>page.evaluate(dt=>{
    const h=__hummer
    h.simulate(dt);h.render()
    return {action:h.action,labels:h.score.labels,hint:h.score.hint,link:h.score.link,
      where:h.cat.root.position.toArray(),task:document.querySelector('#task').innerText}
  },seconds)
  async function walk(key,duration,rest){
    if(touch){
      const box=await page.locator('#pad').boundingBox()
      const x=box.x+box.width/2,y=box.y+box.height/2,r=box.width*.36*.85
      await finger('touchStart',[{x,y}])
      await finger('touchMove',[key==='w'?{x,y:y-r}:{x:x+r,y}])
    }else await page.keyboard.down(key)
    await advance(duration)
    if(touch)await finger('touchEnd')
    else await page.keyboard.up(key)
    return advance(rest)
  }
  const act=(key,id)=>touch?tap(id):page.keyboard.press(key)
  try{
    await page.goto(url)
    if(touch)await tap('play')
    else await page.click('#play')
    await page.waitForFunction(()=>window.__hummer?.mode==='game')
    await advance(4)
    await walk('w',2.4,.4)
    assert.ok(await page.locator('#near').isVisible())
    await act('e','near')
    const first=await advance(1.4)
    assert.match(first.task,/Toofan/,JSON.stringify(first))
    await walk('w',4.3,.06)
    // The toast uses a browser timer. Avoid photographing a stale invite.
    await page.locator('#notice').waitFor({state:'hidden'})
    await walk('d',.52,.83)
    await shot('approach')
    await act('e','meow')
    const hello=await advance(1.02)
    await shot('photo')
    assert.equal(hello.labels.at(-1),'Photobomb',JSON.stringify(hello))
    assert.match(hello.hint,/Sit for a photo/)
    await act('c','sit')
    const pose=await advance(1.64)
    await shot('portrait')
    assert.equal(pose.link,'Mess Lawns portrait',JSON.stringify(pose))
    assert.equal(await page.locator('#scoreHud .chain-link:visible').innerText(),pose.link)
    await advance(1.12)
    const faces=await page.evaluate(()=>{
      const {world,camera,cat}=__hummer
      const screen=o=>{
        const p=o.getWorldPosition(cat.root.position.clone()).project(camera)
        return [p.x,p.y,p.z].map(n=>+n.toFixed(3))
      }
      return ['sunset photo','conversation'].map(id=>screen(world.scene
        .getObjectByName('Mess Lawns · '+id).getObjectByName('head'))).concat([screen(cat.root)])
    })
    console.log(name,pose.link,faces)
    assert.ok(faces.every(([x,y,z])=>Math.abs(x)<.95&&Math.abs(y)<.81&&Math.abs(z)<1),JSON.stringify(faces))
    // Being in the frustum alone does not keep the HUD off a face.
    const overlaps=await page.evaluate(points=>{
      const blocked=[]
      for(const node of document.querySelectorAll('#tracker,#scoreHud,#notice,#quest,#pad,#leap')){
        if(node.hidden)continue
        const r=node.getBoundingClientRect()
        for(const [px,py] of points){
          const x=(1+px)*innerWidth/2,y=(1-py)*innerHeight/2
          const pad=innerHeight*.033
          if(x>r.left-pad&&x<r.right+pad&&y>r.top-pad&&y<r.bottom+pad)blocked.push(node.id)
        }
      }
      return blocked
    },faces)
    assert.deepEqual(overlaps,[])
    const out=await walk('d',.95,.4)
    assert.match(out.task,/Toofan/)
    assert.notEqual(out.action,'sit')
    assert.ok(Math.hypot(out.where[0]-pose.where[0],out.where[2]-pose.where[2])>1.5)
    assert.deepEqual(errors,[])
  }catch(e){await shot('error');throw e}
  finally{await page.close()}
}
try{
  for(const size of [[true,320,568],[true,390,844],[false,1366,768]])await visit(...size)
}finally{await browser.close()}
