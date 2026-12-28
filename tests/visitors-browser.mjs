// node tests/visitors-browser.mjs
// Isolated local Vite + its production /walk relay plugin. Browser traffic is
// observed through Playwright events, never substituted by a frame fixture.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {existsSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {WebSocket} from 'ws'
import {destinations} from '../src/doors.js'
import {cats} from '../src/layout.js'

const root=fileURLToPath(new URL('../',import.meta.url))
const out=join(root,'checks','player-visitors')
mkdirSync(out,{recursive:true})
const cacheDir=mkdtempSync(join(out,'vite-'))
const app=await createServer({root,mode:'shared',cacheDir,envDir:false,configLoader:'native',logLevel:'error',
  server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false,watch:null}})
const accepted=new Set(),fillers=new Set(),players=[],errors=[],records=[]
let browser,url,down=false

// Only interrupt this test server’s own loopback connections.
app.httpServer.prependListener('upgrade',(req,connection)=>{
  if(req.url!=='/walk')return
  accepted.add(connection)
  connection.once('close',()=>accepted.delete(connection))
  if(down)connection.destroy()
})
function pass(message,detail={}){
  records.push({message,...detail})
  console.log('PASS',message,JSON.stringify(detail))
}
async function until(check,label,limit=12000){
  const deadline=Date.now()+limit
  while(!await check()){
    if(Date.now()>deadline)throw Error('Timed out waiting for '+label)
    await wait(35)
  }
}

// Identify the decoded cat calls reaching real Web Audio sources. Leave the
// samples, playback, gain, timing and connection to the output untouched.
function monitorAudio(){
  const names=new WeakMap(),connections=new WeakMap()
  const bytes=Response.prototype.arrayBuffer,decode=BaseAudioContext.prototype.decodeAudioData
  const start=AudioBufferSourceNode.prototype.start,connect=AudioBufferSourceNode.prototype.connect
  window.heardCalls=[]
  window.decodedCalls=[]
  Response.prototype.arrayBuffer=async function(...args){
    const data=await bytes.apply(this,args)
    const name=this.url.match(/\/mew(\d)\.mp3$/)
    if(name)names.set(data,Number(name[1]))
    return data
  }
  BaseAudioContext.prototype.decodeAudioData=function(data,...args){
    const result=decode.call(this,data,...args)
    if(names.has(data))result.then(buffer=>{
      names.set(buffer,names.get(data))
      window.decodedCalls.push(names.get(data))
    },()=>{})
    return result
  }
  AudioBufferSourceNode.prototype.connect=function(node,...args){
    connections.set(this,node)
    return connect.call(this,node,...args)
  }
  AudioBufferSourceNode.prototype.start=function(...args){
    const result=start.apply(this,args)
    if(names.has(this.buffer)){
      const take=names.get(this.buffer)
      const gain=connections.get(this)?.gain?.value
      window.heardCalls.push({take,gain,running:this.context.state==='running'})
    }
    return result
  }
  for(const event of ['visibilitychange','pagehide','pageshow']){
    const target=event==='visibilitychange'?document:window
    target.addEventListener(event,()=>{
      if(location.protocol!=='http:')return
      const history=JSON.parse(sessionStorage.getItem('lifecycle')||'[]')
      history.push([event,document.visibilityState])
      sessionStorage.setItem('lifecycle',JSON.stringify(history))
    })
  }
}

async function player(name,touch=false){
  const context=await browser.newContext({viewport:touch?{width:390,height:688}:{width:864,height:540},
    isMobile:touch,hasTouch:touch,reducedMotion:'reduce'})
  await context.addInitScript(monitorAudio)
  const page=await context.newPage()
  page.setDefaultTimeout(20000)
  const sockets=[]
  page.on('pageerror',err=>errors.push(name+' '+err.message))
  page.on('websocket',ws=>{
    if(new URL(ws.url()).pathname!=='/walk')return
    const client={you:null,players:[],sent:[],closed:false}
    sockets.push(client)
    ws.on('close',()=>{client.closed=true})
    ws.on('framesent',({payload})=>{
      const pose=JSON.parse(String(payload))
      if(!Array.isArray(pose)||pose.length!==13||!pose.every(Number.isFinite))errors.push(name+' unexpected movement packet')
      client.sent.push(pose)
    })
    ws.on('framereceived',({payload})=>{
      const {you,players}=JSON.parse(String(payload))
      client.you=you
      client.players=players
    })
  })
  const el=selector=>page.locator(selector)
  const click=selector=>touch?el(selector).tap():el(selector).click()
  const press=key=>page.keyboard.press(key)
  const shot=label=>page.screenshot({path:join(out,name+'-'+label+'.png')})
  const current=()=>sockets.at(-1)
  const open=()=>sockets.filter(s=>!s.closed&&!s.retired)
  const connected=()=>open().length===1&&current()?.sent.length>0
  const closed=()=>until(()=>!open().length,name+' disconnected',1800)
  const waitForJoin=()=>until(connected,name+' joined')
  const start=async()=>{
    await click('#play')
    await el('#hud').waitFor()
    await page.waitForFunction(()=>window.__hummer?.mode==='game'&&decodedCalls.length===10)
  }
  const back=()=>press('Escape')
  const home=async()=>{
    await click('#pause')
    await click('.pause [data-command=home]')
    await el('#play').waitFor()
    await closed()
  }
  const settings=async()=>{
    await click('#pause')
    await click('.pause [data-command=settings]')
    await el('#shareCampus').waitFor()
  }
  const resume=async()=>{await back();await back();await el('#panel').waitFor({state:'hidden'})}
  const visible=async n=>page.waitForFunction(n=>{
    const {group}=__hummer.peers
    const count=group.visible&&group.parent?group.children.filter(o=>o.visible&&o.name.startsWith('Visiting cat ')).length:0
    return count===n
  },n)
  const calls=()=>page.evaluate(()=>heardCalls.slice())
  const pose=()=>page.evaluate(()=>__hummer.cat.root.position.toArray())
  const moveTo=point=>page.evaluate(p=>__hummer.teleport(p.x,p.z,p.angle??0),point)
  const inside=async room=>{
    // Place only the approach checkpoint. Use the real B key / door button
    // to enter, so interior indices, saves and camera changes all run.
    await moveTo({...room,angle:room.angle+Math.PI})
    await el('#door').waitFor()
    if(touch)await click('#door')
    else await press('b')
    await page.waitForFunction(index=>__hummer.entry?.index===index,room.index)
  }
  const meow=()=>touch?click('#meow'):press('e')
  const who={name,context,page,sockets,el,click,press,shot,current,open,connected,closed,join:waitForJoin,start,back,home,settings,resume,visible,calls,pose,moveTo,inside,meow}
  players.push(who)
  await page.goto(url)
  await el('#sharingAsk').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  return who
}
const live=async n=>until(()=>accepted.size===n,n+' active relay connections')
const together=async(...people)=>{
  await Promise.all(people.map(p=>p.join()))
  await Promise.all(people.map(p=>p.visible(people.length-1)))
  for(const p of people)assert.equal(p.current().players.length,people.length)
}
async function appearance(p){
  const info=await p.page.evaluate(()=>{
    const {cat,peers}=__hummer
    const visitors=peers.group.children.filter(o=>o.visible&&o.name.startsWith('Visiting cat '))
    return {
      local:cat.body.name,shown:cat.body.visible&&cat.root.visible,
      visitors:visitors.map(o=>{
        const mesh=o.children[0]
        const {array}=mesh.geometry.attributes.color
        const pigment=[0,0,0]
        for(let i=0;i<array.length;i+=273)for(let k=0;k<3;k++)pigment[k]+=array[i+k]
        return {slot:Number(o.name.split(' ').at(-1))-1,skin:pigment.map(n=>n.toFixed(2)).join('/'),
          animated:mesh.isSkinnedMesh&&!!mesh.skeleton.getBoneByName('Head'),
          offset:+o.position.distanceTo(cat.root.position).toFixed(3)}
      })
    }
  })
  assert.ok(info.shown&&info.local.includes('Hummer'))
  assert.equal(info.visitors.length,2)
  assert.ok(info.visitors.every(o=>o.animated&&o.slot!==p.current().you&&o.offset>.25))
  assert.equal(new Set(info.visitors.map(o=>o.skin)).size,2)
  return info
}
async function exchange(sender,receiver,hear=true){
  // Repeated calls close together can deliberately be declined by Hummer.
  if(sender.lastCall!=null)await sender.page.waitForFunction(t=>__hummer.time>t+3.4,sender.lastCall)
  const own=(await sender.calls()).length,other=(await receiver.calls()).length
  const first=sender.current().sent.length
  await sender.meow()
  sender.lastCall=await sender.page.evaluate(()=>__hummer.time)
  await until(()=>sender.current().sent.slice(first).some(row=>row[8]===1&&row[11]!==0),sender.name+' meow pose')
  const take=sender.current().sent.slice(first).find(row=>row[8]===1)[11]&15
  await until(async()=>(await sender.calls()).length>own,'local call')
  assert.equal((await sender.calls())[own].take,take)
  if(hear){
    await until(async()=>(await receiver.calls()).length>other,'audible visitor in '+receiver.name)
    const heard=(await receiver.calls())[other]
    assert.equal(heard.take,take)
    assert.ok(heard.running&&heard.gain>0)
    return {take,gain:+heard.gain.toFixed(3)}
  }
  await wait(900)
  assert.equal((await receiver.calls()).length,other)
  return {take,received:0}
}

// A quiet reservation leaves an abandoned room full until the browser
// reconnects. The temporary seats send no movement, calls or game commands.
async function reserve(){
  const ws=new WebSocket(url.replace('http:','ws:')+'/walk',{origin:url})
  fillers.add(ws)
  await once(ws,'message')
  return ws
}
async function returned(p){
  const old=p.current(),before=p.sockets.length
  await p.page.reload()
  await p.el('#play').waitFor()
  await p.el('#sharingAsk').waitFor({state:'hidden'})
  // Chrome may discard a WebSocket event handler with the old document.
  // Check the real server connection and both other clients' snapshots.
  await live(2)
  await until(()=>players.filter(q=>q!==p).every(q=>q.current().players.length===2),'old membership released')
  assert.equal(p.sockets.length,before)
  old.retired=true
  await p.start()
  await p.join()
}

try{
  await app.listen()
  url='http://127.0.0.1:'+app.httpServer.address().port
  assert.equal((await fetch(url+'/walk')).status,426)
  browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
    args:process.platform==='darwin'?['--use-angle=metal']:[]})
  console.log('Chrome',browser.version(),'loopback Vite with /walk')
  const a=await player('one'),b=await player('two',true),c=await player('three')
  await a.shot('unanswered')
  await a.start()
  await b.click('#sharingSolo')
  await b.start()
  await c.click('#sharingAllow')
  await c.click('#meet')
  await c.el('#studio').waitFor()
  await wait(500)
  assert.equal(accepted.size,0)
  assert.ok(players.every(p=>p.sockets.length===0))
  pass('Unanswered and Solo play plus opted-in studio never opened /walk')
  await c.click('#leave-studio')
  await a.settings()
  assert.equal(await a.el('#shareCampus').isChecked(),false)
  await a.click('#shareCampus')
  await a.shot('sharing')
  await a.resume()
  await a.join()
  await b.home()
  await b.page.reload()
  assert.equal(await b.el('#sharingAsk').isVisible(),false)
  await b.click('#settings')
  assert.equal(await b.el('#shareCampus').isChecked(),false)
  await b.click('#shareCampus')
  await b.click('.settings .gold')
  assert.equal(b.sockets.length,0)
  await b.start()
  await b.join()
  await c.start()
  await together(a,b,c)
  await live(3)
  const skins=await Promise.all(players.map(appearance))
  assert.equal(new Set(skins.flatMap(p=>p.visitors.map(o=>o.skin))).size,3)
  for(const p of players){
    await p.press('x')
    await p.press('-')
    await p.press('-')
  }
  await wait(550)
  for(const p of players)await p.shot('three')
  pass('Title and settings opt-in, three local Hummers, two distinct rigged visitors each',{skins})

  const origin=await a.pose()
  const visitor='Visiting cat '+(a.current().you+1)
  await a.page.keyboard.down('w')
  try{
    await a.page.waitForFunction(([x,,z])=>{
      const p=__hummer.cat.root.position
      return Math.hypot(p.x-x,p.z-z)>1.7
    },origin)
  }finally{await a.page.keyboard.up('w')}
  await a.page.waitForFunction(()=>__hummer.move.state.speed<.04)
  const end=await a.pose()
  await b.page.waitForFunction(([id,[x,y,z]])=>{
    const p=__hummer.peers.group.getObjectByName(id)?.position
    return p&&Math.hypot(p.x-x,p.y-y,p.z-z)<.12
  },[visitor,end])
  // A tap at rest peaks at 0.5 units. Hold for a jump high enough to
  // cross that threshold between the relay's discrete snapshots.
  await a.page.keyboard.down('Space')
  try{
    await b.page.waitForFunction(([id,y])=>__hummer.peers.group.getObjectByName(id).position.y>y+.5,[visitor,end[1]])
  }finally{await a.page.keyboard.up('Space')}
  await b.shot('jump')
  await a.page.waitForFunction(()=>!__hummer.move.state.jumping)
  await a.press('r')
  await b.page.waitForFunction(id=>{
    const rig=__hummer.peers.group.getObjectByName(id).children[0]
    return Math.abs(rig.rotation.z)>1.2
  },visitor)
  await b.shot('roll')
  pass('Public movement, jump height and roll animation transferred to a second browser',{origin,end})
  const firstCall=await exchange(a,b)
  const reply=await exchange(b,a)
  await wait(500)
  await b.shot('reply')
  pass('Keyboard and touch meows started matching decoded Web Audio voices in the other browser',{firstCall,reply})

  // Interior worlds reuse the same coordinate space. Equal positions in
  // different rooms must neither show a cat nor play its voice.
  await a.inside(destinations[0])
  await b.inside(destinations[1])
  await Promise.all(players.map(p=>p.visible(0)))
  const [here,there]=await Promise.all([a.pose(),b.pose()])
  assert.ok(Math.hypot(here[0]-there[0],here[2]-there[2])<.01)
  await a.page.waitForFunction(()=>__hummer.time>4.5)
  const isolated=await exchange(a,b,false)
  await b.shot('other-room')
  const previous=(await b.calls()).length
  await b.click('#door')
  await b.page.waitForFunction(()=>!__hummer.entry)
  await b.inside(destinations[0])
  await Promise.all([a.visible(1),b.visible(1),c.visible(0)])
  await wait(400)
  assert.equal((await b.calls()).length,previous,'no stale call on entry')
  const nearby=await exchange(b,a)
  await a.shot('library')
  pass('Same coordinates across rooms stay separate and same-room calls work without replay',{isolated,nearby})
  for(const p of [a,b]){
    await p.click('#door')
    await p.click('#pause')
    await p.click('[data-command=reset]')
  }
  await together(a,b,c)
  const firstSeat=a.current()
  const [transport]=accepted
  transport.destroy()
  await until(()=>firstSeat.closed,'server disconnect')
  for(let i=0;i<4;i++)await reserve()
  await until(()=>a.current()!==firstSeat&&a.connected()&&a.current().players.length===1,'automatic assignment to a free room')
  await a.visible(0)
  await Promise.all([b.visible(1),c.visible(1)])
  await b.home()
  // Both rooms now have space. A quiet reservation also joins at random
  // and cannot guarantee which room B gets. Wait for clean snapshots so
  // an old A/B or C/B pair cannot count as the next join.
  await until(()=>a.current().players.length===1&&c.current().players.length===1,'two separate rooms')
  await b.start()
  await b.join()
  await until(()=>b.current().players.length===2&&a.current().players.length+c.current().players.length===3,
    'returning player joined exactly one room')
  const [partner,solo]=a.current().players.length===2?[a,c]:[c,a]
  await together(partner,b)
  await solo.visible(0)
  assert.equal(solo.current().players.length,1)
  pass('Automatic reconnect found a different room when the old one filled, future Play rejoined without asking',
    {partner:partner.name,solo:solo.name})
  for(const ws of fillers)ws.terminate()
  await live(3)

  // Interrupt every real transport and reject reconnection temporarily. A
  // player can still travel, score and invite a local friend during the gap.
  down=true
  const cut=players.map(p=>p.current())
  const attempts=players.map(p=>p.sockets.length)
  for(const connection of accepted)connection.destroy()
  await until(()=>cut.every(s=>s.closed),'interrupted room sockets')
  await Promise.all(players.map(p=>p.visible(0)))
  await a.moveTo({...cats[0],z:cats[0].z-2})
  await a.el('#near').waitFor()
  const coins=await a.page.evaluate(()=>__hummer.game.purse.coins)
  await a.meow()
  await a.page.waitForFunction(before=>__hummer.game.purse.coins>before&&__hummer.quest.state.friends.length===1,coins)
  await a.shot('offline-invitation')
  assert.equal(await b.el('#score').innerText(),'0/5')
  await until(()=>players.every((p,i)=>p.sockets.length>attempts[i]&&p.current().closed),'retry during outage')
  await live(0)
  down=false
  await together(a,b,c)
  await live(3)
  assert.equal(await a.el('#score').innerText(),'1/5')
  pass('Uninterrupted local progress during a relay outage, then automatic recovery',{sockets:players.map(p=>p.sockets.length)})

  await returned(a)
  const events=await a.page.evaluate(()=>JSON.parse(sessionStorage.getItem('lifecycle')))
  assert.ok(events.some(([e])=>e==='pagehide'))
  assert.equal(await a.el('#score').innerText(),'1/5')
  await together(a,b,c)
  pass('Reload closed the old transport, preserved progress and auto-rejoined',{events})

  // Headless Playwright keeps independent windows focused. Isolate the
  // visibilitychange branch without navigating or dispatching pagehide.
  const previousConnection=b.current()
  await b.page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await b.closed()
  await b.el('#panel.pause').waitFor()
  assert.ok(previousConnection.closed)
  await live(2)
  const hiddenCount=b.sockets.length
  await wait(1150)
  assert.equal(b.sockets.length,hiddenCount)
  await b.page.evaluate(()=>{
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await b.back()
  await together(a,b,c)
  pass('Hidden page paused, disconnected and stayed offline until visible')

  await b.settings()
  const revoke=Date.now(),seen=b.sockets.length
  await b.click('#shareCampus')
  await b.closed()
  const delay=Date.now()-revoke
  assert.equal(await b.page.evaluate(()=>__hummer.peers.count),0)
  await live(2)
  await b.resume()
  await wait(1150)
  assert.equal(b.sockets.length,seen)
  await b.home()
  await b.page.reload()
  await b.start()
  assert.equal(b.sockets.length,seen)
  await together(a,c)
  await c.home()
  await live(1)
  await a.visible(0)
  await a.home()
  await b.home()
  await live(0)
  assert.deepEqual(errors,[])
  pass('Revocation was immediate and persisted through reload. Exiting released every connection',{revokeMs:delay})
} catch(error){
  console.error('Failure',error.message,errors)
  for(const p of players){
    console.error(p.name,p.sockets.map(s=>({you:s.you,closed:s.closed,sent:s.sent.length,peers:s.players.length})))
    await p.shot('failure').catch(()=>{})
  }
  throw error
} finally{
  writeFileSync(join(out,'results.json'),JSON.stringify({records,errors},null,2)+'\n')
  for(const ws of fillers)ws.terminate()
  await browser?.close()
  for(const connection of accepted)connection.destroy()
  await app.close()
  rmSync(cacheDir,{recursive:true,force:true})
}
