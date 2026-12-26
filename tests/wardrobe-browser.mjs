// Test the indices actually sent to the GPU, including a journey through the
// portrait room before an adventure exists. Checking a highlighted button alone
// would have missed the original costume reset.
import {strict as assert} from 'node:assert'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'
const url=process.argv[2]||'http://127.0.0.1:5283/'
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
try{
  const page=await browser.newPage({viewport:{width:1120,height:740}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.routeWebSocket(url=>url.pathname==='/',()=>{})
  page.setDefaultTimeout(16000)
  const click=s=>page.locator(s).click()
  const scene=mode=>page.waitForFunction(value=>window.__hummer?.mode===value,mode)
  const cloth=()=>page.evaluate(()=>{
    let result
    window.__hummer.cat.root.traverse(o=>{
      const section=o.userData.parts?.find(p=>p.name==='scarf')
      if(section&&o.isMesh){
        const geo=o.geometry
        if(geo.drawRange.count<=section.start){result=null;return}
        const view=geo.attributes.color.array.subarray(section.vertexStart*3)
        let sum=0
        for(let i=0;i<view.length;i++)sum=(Math.imul(sum,31)+Math.round(view[i]*65535))|0
        result={count:geo.drawRange.count-section.start,color:sum}
      }
    })
    if(result===undefined)throw Error('Missing scarf geometry')
    return result
  })
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hummer.campus.v1')))
  await page.goto(url)
  await click('#meet');await scene('studio')
  assert.equal(await cloth(),null)
  await click('#scarf')
  const chosen=await cloth()
  assert.ok(chosen?.count>100)
  assert.equal(await saved(),null,'A fitting must not create an adventure')
  await click('#leave-studio')
  await click('#play');await scene('game')
  assert.deepEqual(await cloth(),chosen,'Same bandana from Meet Hummer must be visible on campus')
  await click('#pause')
  await click('[data-command="home"]')
  await page.reload()
  await click('#meet');await scene('studio')
  assert.deepEqual(await cloth(),chosen,'Selection persists through refresh')
  assert.equal(await page.locator('#scarf').getAttribute('aria-pressed'),'true')
  const before=await saved()
  await click('#scarf')
  assert.equal(await cloth(),null)
  const after=await saved()
  for(const key of ['player','target','friends','found','climbs','visits','finished'])assert.deepEqual(before[key],after[key],key)
  assert.equal(after.purse.coins,before.purse.coins)
  await click('#leave-studio');await click('#play');await scene('game')
  assert.equal(await cloth(),null)
  assert.deepEqual(errors,[])
  console.log('Studio to campus, refresh and removal agree on drawn scarf indices and colour. Game save retained.')
}finally{await browser.close()}
