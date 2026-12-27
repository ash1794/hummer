// Run against a local dev or preview URL. Use only public controls and rendered coordinates.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'

const browser=await chromium.launch({
  channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]
})
const page=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true})
page.setDefaultTimeout(15000)
await page.routeWebSocket('**/*',()=>{})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const q=selector=>page.locator(selector)
const tap=selector=>q(selector).tap()
const marker=n=>'.j-map-button[data-spot=butterfly-'+(n-1)+']'
async function center(selector){
  const {x,y,width,height}=await q(selector).boundingBox()
  return [x+width/2,y+height/2]
}
async function open(){
  await tap('#mapBtn')
  await q('.j-tabs').waitFor()
  await q('#panel').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)))
  if(!await q('[data-show=butterfly][aria-selected=true]').count())await tap('[data-show=butterfly]')
}
async function tracking(n){
  await q('.j-tabs').waitFor({state:'hidden',timeout:2000})
  await q('#task').filter({hasText:new RegExp('^Butterfly '+n+'$')}).waitFor({timeout:2000})
}
async function between(){
  const [x,y]=await center(marker(2)),[u,v]=await center(marker(3))
  await page.touchscreen.tap((x+u)/2,(y+v)/2)
  await q('.j-near').waitFor({timeout:2000})
  assert.equal(await q('.j-row.j-butterfly').count(),30)
  const picks=await q('.j-row.j-pick').evaluateAll(rows=>rows.map(row=>{
    const {top,bottom,height}=row.getBoundingClientRect()
    const list=row.parentElement.getBoundingClientRect()
    return {id:row.dataset.spot,visible:top>=list.top && bottom<=list.bottom && height>=44}
  }))
  assert.deepEqual(picks.slice(0,2).map(p=>p.id).sort(),['butterfly-1','butterfly-2'])
  assert.ok(picks.slice(0,2).every(p=>p.visible))
  assert.deepEqual(await q('.j-pick small').allInnerTexts(),['Butterfly 03 · Left','Butterfly 02 · Right'])
}
try{
  await page.goto(process.argv[2]||'http://127.0.0.1:5358/')
  await tap('#play')
  await q('#hud').waitFor()
  for(const [width,height] of [[320,568],[390,844],[568,320]]){
    await page.setViewportSize({width,height})
    await open()
    await page.touchscreen.tap(...await center('.j-player'))
    assert.ok(await q('.j-map').isVisible())
    const [x,y]=await center(marker(27))
    await page.mouse.click(x-20,y)
    assert.ok(await q('.j-map').isVisible())
    await page.touchscreen.tap(x-26,y)
    assert.ok(await q('.j-map').isVisible())
    assert.equal(await q('.j-near').count(),0)
    await page.touchscreen.tap(x-20,y)
    await tracking(27)
    for(const n of [2,3]){
      await open()
      await between()
      await tap('.j-row[data-spot=butterfly-'+(n-1)+']')
      await tracking(n)
    }
    await open()
    await between()
    if(await q('.j-view').isVisible()){
      await tap('.j-view')
      await tap('.j-view')
      assert.equal(await q('.j-near').count(),0)
      assert.equal(await q('.j-row').first().getAttribute('data-spot'),'butterfly-2')
    }
    await tap('.j-link')
    await tracking(1)
    for(const category of ['cat','room','perch']){
      await open()
      await tap('[data-show='+category+']')
      await q('button.j-map-button.j-'+category).first().tap()
      await q('#quest[data-target='+category+']').waitFor({timeout:2000})
    }
    for(let n=1;n<=30;n++){
      await open()
      await page.touchscreen.tap(...await center(marker(n)))
      await tracking(n)
    }
    console.log(width+'×'+height+' passed. All 30 centers, near misses, both clustered picks, full list, nearest and other categories.')
  }
  await open()
  await q(marker(2)).click()
  await tracking(2)
  await open()
  await q(marker(3)).press('Enter')
  await tracking(3)
  assert.deepEqual(errors,[])
  console.log('Mouse and keyboard passed.')
}finally{await browser.close()}
