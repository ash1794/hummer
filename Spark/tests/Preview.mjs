// Real keyboard and browser pointer paths. No test teleports or server writes.
// Start with node Spark/tools/serve.mjs and run this in a second terminal.
import {chromium,webkit} from 'playwright'
import {strict as assert} from 'node:assert'
import {mkdir} from 'node:fs/promises'
import sharp from 'sharp'
import {out} from '../tools/assemble.mjs'
const url='http://127.0.0.1:'+(process.env.PORT||5497)+'/'
const target=process.argv[2]||'desktop'
const mobile=target!=='desktop'
const apple=target==='webkit'
const result=out+'/qa/'+target
await mkdir(result,{recursive:true})
const browser=await (apple?webkit:chromium).launch(apple?{}:{channel:process.env.CHROME_CHANNEL??'chrome'})
const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1230,height:790},isMobile:mobile,hasTouch:mobile,acceptDownloads:true})
p.setDefaultTimeout(12000)
const faults=[]
p.on('console',m=>{if(m.type()==='error')faults.push(m.text().slice(0,200))})
p.on('pageerror',e=>faults.push(e.message.slice(0,250)))
await p.route('**/*',route=>{
  const u=route.request().url()
  if(!u.startsWith(url)&&!u.startsWith('blob:')&&!u.startsWith('data:')){faults.push('Off-device request');return route.abort()}
  return route.continue()
})
const click=q=>mobile?p.locator(q).tap():p.locator(q).click()
const home=async()=>{await click('#pause');await click('dialog [data-mode=home]');await p.waitForSelector('#home')}
const start=async mode=>{
  await click('#home [data-mode='+mode+']')
  await p.waitForSelector('#play[data-mode='+mode+']')
  await p.waitForTimeout(350)
}
async function proof(name){
  const path=result+'/'+name+'.png'
  await p.screenshot({path})
  // The studio has a plain backdrop. Inspect its centre, excluding UI.
  const {width,height}=await sharp(path).metadata()
  const center=await sharp(path).extract({left:Math.floor(width*.26),top:Math.floor(height*.30),
    width:Math.floor(width*.48),height:Math.floor(height*.4)}).png().toBuffer()
  const stats=await sharp(center).stats()
  assert.ok(stats.entropy>1.6&&stats.channels[0].stdev>10,'Blank central scene for '+name)
  const issues=await p.evaluate(()=>Array.from(document.querySelectorAll('button')).filter(b=>{
    if(b.closest('[hidden]')||!b.getClientRects().length||b.closest('dialog')&&!b.closest('dialog').open)return false
    const r=b.getBoundingClientRect()
    return r.x< -1||r.right>innerWidth+1||r.y< -1||r.bottom>innerHeight+1
  }).map(b=>b.textContent.trim()))
  assert.deepEqual(issues,[],name+' offscreen controls '+issues.join(','))
  assert.deepEqual(faults,[])
}
try{
  const request=p.request
  for(const path of ['/.git/config','/package.json','/assets/../manifest.json','/checks/spark/spark.png','/unity/'])assert.equal((await request.get(url+path.slice(1))).status(),404)
  await p.goto(url)
  await p.waitForSelector('body[data-ready]')
  await proof('home')
  await start('studio')
  await click('#camera')
  await click('dialog [data-wear="-1"]')
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('hummer.local.luau.1'))?.walk?.purse?.style==='sky')
  await click('[data-angle="1"]')
  await p.waitForTimeout(310)
  await proof('profile')
  await click('[data-angle="2"]')
  await p.waitForTimeout(310)
  await proof('portrait')
  await click('#pause')
  await start('adventure')
  await proof('adventure')
  if(mobile){
    const b=await p.locator('#pad').boundingBox()
    const cx=b.x+b.width/2,cy=b.y+b.height/2
    if(!apple){
      const session=await p.context().newCDPSession(p)
      const send=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
      const stick={id:1,x:cx,y:cy-b.height*.37}
      await send('touchStart',[{id:1,x:cx,y:cy}])
      await send('touchMove',[stick])
      await p.waitForSelector('#moves .gold[data-move=meow]')
      const call=await p.locator('#moves .gold').boundingBox()
      await send('touchStart',[stick,{id:2,x:call.x+call.width*.5,y:call.y+call.height*.5}])
      await send('touchEnd',[{id:2,x:call.x+call.width*.5,y:call.y+call.height*.5}])
      await p.waitForTimeout(120)
      await send('touchEnd',[])
    }else{
      await p.mouse.move(cx,cy)
      await p.mouse.down()
      await p.mouse.move(cx,cy-b.height*.37)
      await p.waitForSelector('#moves .gold[data-move=meow]')
      await p.mouse.up()
      await click('#moves .gold')
    }
  }else{
    await p.keyboard.down('w')
    await p.waitForSelector('#moves .gold[data-move=meow]')
    await p.keyboard.press('e')
    await p.waitForTimeout(360)
    await p.keyboard.up('w')
  }
  await p.waitForFunction(()=>document.getElementById('goal').textContent.includes('Toofan'),null,{timeout:4300})
  await proof('chai')
  await click('#camera')
  await p.waitForSelector('#modal img')
  const download=p.waitForEvent('download')
  await click('#modal [data-cmd=save]')
  const dest=result+'/saved.jpg'
  await (await download).saveAs(dest)
  assert((await sharp(dest).stats()).entropy>3,'Blank JPEG')
  await click('dialog [data-cmd=resume]')
  await click('#switch')
  await p.waitForSelector('#play[data-mode=roam]')
  await proof('roam')
  await home()
  await p.reload()
  await p.waitForSelector('body[data-ready]')
  await start('adventure')
  assert.match(await p.locator('#goal').textContent(),/Toofan/)
  await home()
  await start('class')
  await proof('class')
  if(mobile)await click('#leap')
  else await p.keyboard.press('Space')
  await p.waitForSelector('#classAction[data-move=sit]')
  if(mobile)await click('#classAction')
  else await p.keyboard.press('c')
  await p.waitForSelector('#print')
  assert.match(await p.locator('#goal').textContent(),/^2/)
  // The shutter deliberately whites out the frame for a fraction of a second.
  await p.waitForFunction(()=>getComputedStyle(document.querySelector('#flash')).opacity==='0')
  await proof('first-pair')
  if(process.env.FULL_ROUND==='1'){
    await p.waitForSelector('#modal[open] img[alt="Group portrait"]',{timeout:90000})
    assert.match(await p.locator('#modal h2').innerText(),/^2 \/ 8/)
    await proof('bell')
    const end=p.waitForEvent('download')
    await click('#modal [data-cmd=save]')
    const photo=result+'/group.jpg'
    await (await end).saveAs(photo)
    const {width,height}=await sharp(photo).metadata()
    assert.equal(width*9,height*16,'Group portrait must keep the outer students in shot')
    for(const left of [0,Math.floor(width/2)]){
      const half=await sharp(photo).extract({left,top:0,width:Math.floor(width/2),height}).jpeg().toBuffer()
      assert((await sharp(half).stats()).entropy>2,'Blank side in group photo')
    }
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('hummer.local.luau.1')).best.count),2)
    await click('#modal [data-mode=class]')
    await p.waitForFunction(()=>document.querySelector('#goal').textContent.startsWith('0 / 8'))
    assert.equal(await p.locator('#print').isVisible(),false)
    await proof('replay')
    console.log('PASS',target,'bell → portrait → saved score → replay')
  }
  await home()
  await p.setViewportSize({width:844,height:390})
  await proof('home-wide')
  await start('class')
  await proof('class-wide')
  assert.deepEqual(faults,[])
  console.log('PASS',target,'studio → sky → Chai → JPEG → roam → reload → 2/8 → rotate, local traffic only')
}catch(e){
  await p.screenshot({path:result+'/failure.png'}).catch(()=>{})
  console.error(target,faults,(await p.locator('body').innerText()).slice(0,320))
  throw e
}finally{await browser.close()}
