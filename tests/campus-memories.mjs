// node tests/campus-memories.mjs [dev URL]
// Test the real people, surface heights, action timing, and ledger together.
// Only the initial marks and passage of time are set by the test.
import {strict as assert} from 'node:assert'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {chaiTable} from '../src/props.js'

const url=process.argv[2]||'http://127.0.0.1:5282/'
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
mkdirSync('checks/stories',{recursive:true})
async function visit(touch){
  const name=touch?'touch':'keyboard',errors=[]
  const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:900},
    hasTouch:touch,isMobile:touch})
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.routeWebSocket('**/*',()=>{})
  await page.addInitScript(()=>{
    let state=1701
    Math.random=()=>{state=state*16807%2147483647;return state/2147483647}
    Object.defineProperty(window,'__hummer',{configurable:true,set(game){
      game.manual()
      Object.defineProperty(window,'__hummer',{value:game})
    }})
  })
  const advance=seconds=>page.evaluate(dt=>{
    const h=__hummer
    h.simulate(dt);h.render()
    return {action:h.action,labels:h.score.labels,hint:h.score.hint,link:h.score.link,
      balance:h.game.purse.coins,where:h.cat.root.position.toArray()}
  },seconds)
  const tap=id=>page.locator('#'+id).tap()
  async function press(move,key){
    if(!touch)return page.keyboard.press(key)
    if(!await page.locator('#'+move).isVisible())await tap('acts')
    await tap(move)
    if(await page.locator('#acts[aria-pressed=true]').count())await tap('acts')
  }
  const shot=title=>page.screenshot({path:'checks/stories/'+name+'-'+title+'.png'})
  try{
    await page.goto(url)
    if(touch)await tap('play')
    else await page.click('#play')
    await page.waitForFunction(()=>window.__hummer?.mode==='game')
    await page.evaluate(({x,z,radius})=>{
      // The empty stool facing the approach from the lawns.
      const h=__hummer,a=(radius-.12)*Math.SQRT1_2,b=(radius+.12)*Math.SQRT1_2
      h.teleport(x+a,z+b,Math.atan2(-a,-b))
      h.game.drag(-5,-15);h.game.zoom(1.48)
    },chaiTable)
    await advance(.97)
    await press('meow','e')
    const call=await advance(.5)
    await shot('wave')
    assert.equal(call.labels.at(-1),'A little wave',JSON.stringify(call))
    assert.match(call.hint,/Sit for chai/)
    await press('sit','c')
    const chat=await advance(1.26)
    await shot('chai')
    assert.equal(chat.link,'Chai for three',JSON.stringify(chat))
    assert.equal(await page.locator('#scoreHud .chain-link:visible').innerText(),'Chai for three')
    // Allow the Brick bandana unlock message to finish before checking the next hint.
    const bank=await advance(12)
    assert.equal(bank.balance,42)
    assert.equal(await page.evaluate(()=>{
      const h=__hummer,d=h.doors.find(d=>d.slug==='library')
      h.teleport(d.x+d.nx,d.z+d.nz,d.angle)
      return h.game.door()
    }),true)
    const books=await page.evaluate(()=>{
      const h=__hummer
      h.teleport(4.677,-7.64,Math.PI-.134)
      h.game.zoom(1.49)
      return h.world.books
    })
    assert.equal(books.length,5)
    const pageHint=await advance(.8)
    assert.equal(pageHint.balance,bank.balance+15,'First library visit must pay once before a move')
    assert.match(pageHint.hint,/Keep their place/,JSON.stringify({pageHint,books}))
    await press('nap','z')
    const nap=await advance(1.7)
    await shot('book')
    assert.equal(nap.labels.at(-1),'Living bookmark',JSON.stringify(nap))
    assert.equal(nap.balance,pageHint.balance+7,'The bookmark is a separate move reward')
    assert.equal(await page.locator('#scoreHud .coin-caption:visible').innerText(),'Living bookmark')
    await advance(2.5)
    assert.equal(await page.locator('.coin-closer').isVisible(),false)
    assert.deepEqual(errors,[])
    console.log(name,chat.link,nap.labels.at(-1),nap.balance,'coins')
  }finally{await page.close()}
}
try{
  await visit(false)
  await visit(true)
}finally{await browser.close()}
