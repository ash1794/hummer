// Local visual references. Run from the game directory. Optional --phone
// repeats the same input sequence with a portrait viewport and touch.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,realpath,rm,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import sharp from 'sharp'
import config from '../vite.config.js'
import {spawn,cats,readingLedge} from '../src/layout.js'
import {PLAN} from '../src/scale.js'

const phone=process.argv.includes('--phone')
const viewport=phone?{width:390,height:844}:{width:1366,height:768}

const out='checks/rest-'+(phone?'phone':'desk')
// Desktop and phone run concurrently with independent dependency optimizers.
await mkdir(out,{recursive:true})
const cacheDir=await mkdtemp(resolve(out,'vite-'))
const server=await createServer({
  ...await config({mode:'development'}),configFile:false,cacheDir,
  server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false,
    fs:{allow:[process.cwd(),await realpath('model'),await realpath('node_modules')]}}
})
const rows=[],errors=[]
let browser
try{
  await server.listen()
  const base='http://127.0.0.1:'+server.httpServer.address().port+'/'
  browser=await chromium.launch(process.platform==='darwin'?{channel:'chrome',args:['--use-angle=metal']}:{})
  const page=await browser.newPage({viewport,deviceScaleFactor:1,reducedMotion:'no-preference',hasTouch:phone,isMobile:phone})
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,300))})
  await page.addInitScript(()=>{
    let state=1701
    Math.random=()=>{state=state*16807%2147483647;return state/2147483647}
    Object.defineProperty(window,'__hummer',{configurable:true,set(game){
      game.manual()
      Object.defineProperty(window,'__hummer',{value:game})
    }})
  })
  await page.goto(base)
  await page.click('#play')
  await page.waitForFunction(()=>window.__hummer?.mode==='game')
  assert.equal(await page.evaluate(()=>__hummer.time),1/60)
  const simulate=n=>page.evaluate(n=>__hummer.simulate(n/60),n)
  const move=(x,z,angle)=>page.evaluate(q=>__hummer.teleport(...q),[x,z,angle])
  async function key(k){
    if(!phone)return page.keyboard.press(k)
    const action={c:'sit',l:'loaf',g:'groom',z:'nap',f:'pounce',e:'meow',Space:'jump'}[k]
    const button=page.locator(k==='Space'?'#leap':'#actions [data-action='+action+']')
    const expand=!await button.isVisible()
    if(expand)await page.locator('#acts').tap()
    await button.tap()
    if(expand)await page.locator('#acts').tap()
  }
  const cdp=await page.context().newCDPSession(page)
  const touch=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  async function shot(name,ticks,action){
    await simulate(ticks)
    const {image,...row}=await page.evaluate(()=>{
      const h=__hummer,{cat,camera,world,rig}=h
      h.render()
      const head=cat.root.position.clone(),p=cat.root.position
      cat.headPoint(head)
      const face=head.clone().project(camera)
      const torso=p.clone()
      torso.y+=.28
      const clear=world.terrain.sight(torso,camera.position,.075,.068)
      const friend=world.scene.getObjectByName('Chai')
      const other=friend.position.clone()
      other.y+=.38
      other.project(camera)
      return {image:h.renderer.domElement.toDataURL('image/png').split(',')[1],resting:rig.resting,
        action:h.action,relative:Math.acos(Math.cos(rig.view-cat.root.rotation.y))*180/Math.PI,
        height:camera.position.y-p.y,fov:camera.fov,face:[face.x,face.y],clear,
        eye:camera.position.toArray(),motor:p.toArray(),time:h.time,friend:[other.x,other.y]}
    })
    await writeFile(out+'/'+name+'.png',Buffer.from(image,'base64'))
    if(['front','back','nap','greeting','bench','footnote'].includes(name)){
      await page.screenshot({path:out+'/'+name+'-hud.png'})
    }
    rows.push({name,...row})
    console.log(name,row.action,...[row.relative,row.height,row.fov,...row.face,row.clear].map(n=>n.toFixed(2)))
    assert.equal(row.action,action,name+' action')
    assert.equal(row.clear,1,name+' obstruction')
    assert(row.face.every(c=>Math.abs(c)<1),name+' cropped face')
  }
  await shot('arrival',25,'')
  await shot('ready',188,'')
  await key('c')
  await shot('front',110,'sit')
  await move(spawn.x,spawn.z,0)
  await simulate(30)
  await key('c')
  await shot('approach',56,'sit')
  await shot('back',128,'sit')
  await key('g')
  await shot('groom',168,'groom')
  await key('l')
  await shot('sphinx',134,'loaf')
  await key('z')
  await shot('nap',164,'nap')
  if(phone){
    const {x,y,width,height}=await page.locator('#pad').boundingBox()
    const stick={id:1,x:x+width/2,y:y+height/2}
    await touch('touchStart',[stick])
    await touch('touchMove',[{...stick,y:stick.y-width*.31}])
  }else await page.keyboard.down('w')
  await shot('exit',39,'')
  if(phone)await touch('touchEnd')
  else await page.keyboard.up('w')
  assert(Math.abs(rows.at(-1).motor[0]-spawn.x)<.001,'pose affected forward movement')
  assert(rows.at(-1).motor[2]-spawn.z>1.6)
  const f=cats[0]
  await move(f.x,f.z-2.12,0)
  await simulate(24)
  await key('e')
  await shot('greeting',54,'meow')
  await shot('reply',44,'')
  await move(34.222*PLAN,-18*PLAN,0)
  await simulate(28)
  await key('c')
  await shot('narrow',170,'sit')
  const b=await page.evaluate(()=>__hummer.world.terrain.benches[0])
  await move(b.x+1.35*b.nx,b.z+1.35*b.nz,Math.atan2(-b.nx,-b.nz))
  await simulate(24)
  await key('f')
  await simulate(86)
  await key('c')
  await shot('bench',170,'sit')
  assert.equal(rows.at(-1).motor[1],b.h,'bench landing')
  const r=readingLedge
  await move(r.x-.13,r.z-r.d/2-1.4,0)
  await simulate(26)
  await key('Space')
  await simulate(122)
  await key('z')
  await shot('footnote',176,'nap')
  assert.equal(rows.at(-1).motor[1],r.h,'plinth landing')
  {
    assert(rows.filter(r=>['front','back','groom','nap','sphinx','narrow','bench','footnote'].includes(r.name)).every(r=>r.resting))
    assert(rows.filter(r=>['greeting','reply','exit','arrival','ready'].includes(r.name)).every(r=>!r.resting))
    assert(rows.filter(r=>['greeting','reply'].includes(r.name)).every(r=>r.friend.every(x=>Math.abs(x)<.86)))
    assert(await page.locator('#task').isVisible())
    if(phone){
      assert(await page.locator('#pad').isVisible())
      assert(await page.locator('#leap').isVisible())
    }
    await move(spawn.x,spawn.z,0)
    await simulate(22)
    await key('c')
    await simulate(74)
    const manual=()=>page.evaluate(()=>({angle:__hummer.rig.view,fov:__hummer.camera.fov,look:__hummer.rig.lookCount}))
    const original=await manual()
    if(phone){
      await touch('touchStart',[{id:1,x:150,y:330}])
      await touch('touchMove',[{id:1,x:232,y:330}])
      await touch('touchEnd')
    }else{
      await page.mouse.move(510,330)
      await page.mouse.down()
      await page.mouse.move(592,330)
      await page.mouse.up()
    }
    await simulate(36)
    const drag=await manual()
    assert(drag.look>original.look&&Math.abs(drag.angle-original.angle)>.16)
    if(phone){
      await touch('touchStart',[{id:1,x:135,y:360},{id:2,x:240,y:360}])
      await touch('touchMove',[{id:1,x:135,y:360},{id:2,x:266,y:360}])
      await touch('touchEnd')
    }else await page.mouse.wheel(0,-112)
    await page.waitForFunction(n=>__hummer.rig.lookCount>n,drag.look)
    await simulate(125)
    const zoom=await manual()
    assert(zoom.fov<drag.fov-1&&Math.abs(drag.angle-zoom.angle)<.001,'manual framing drifted')
    await shot('manual',4,'sit')
    await move(spawn.x,spawn.z,0)
    await page.evaluate(()=>__hummer.game.motion(false))
    await simulate(10)
    const reduced=await manual()
    await key('c')
    await shot('reduced',174,'sit')
    assert.deepEqual(await manual(),reduced)
  }
  assert.deepEqual(errors,[])
  const width=phone?236:464,height=Math.round(width*viewport.height/viewport.width)
  const cols=phone?5:3,images=[]
  for(const [i,{name}] of rows.entries()){
    const input=await sharp(out+'/'+name+'.png').resize(width,height).toBuffer()
    images.push({input,left:i%cols*width,top:Math.floor(i/cols)*height})
  }
  await sharp({create:{width:width*cols,height:height*Math.ceil(rows.length/cols),channels:3,background:'#242323'}})
    .composite(images).jpeg({quality:94}).toFile(out+'/review.jpg')
}finally{
  await browser?.close()
  await server.close()
  await rm(cacheDir,{recursive:true,force:true})
  await writeFile(out+'/shots.json',JSON.stringify({viewport,rows,errors},null,2)+'\n')
  if(errors.length)console.error(errors)
}
