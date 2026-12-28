// node tests/rooms-relay.mjs
// All network traffic stays on ephemeral loopback ports, including the
// reverse proxy and browser-origin checks. No game tab is needed.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {Agent,createServer,get} from 'node:http'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as wait} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {createServer as devServer,preview} from 'vite'
import {WebSocket} from 'ws'
import {attachRooms,walkRequest} from '../server/rooms.mjs'
import {positions} from '../src/walk.js'

const root=fileURLToPath(new URL('../',import.meta.url))
const host='127.0.0.1'
const base=server=>'http://'+host+':'+server.address().port
const uri=origin=>origin.replace(/^http/,'ws')+'/walk'
const pose=[-10.02,.1,46.5,2,.45,-.07,1,3.75,0,1.5,0,10,.52]
const at=x=>[x,...pose.slice(1)]
const within=async (predicate,timeout=2500)=>{
  const start=performance.now()
  while(!predicate()){
    if(performance.now()-start>timeout)assert.fail('Timed out waiting for '+predicate)
    await wait(8)
  }
}
async function fixture(t,options){
  const server=createServer(walkRequest)
  const relay=attachRooms(server,{exclusive:true,...options})
  server.listen(0,host)
  await once(server,'listening')
  t.after(async()=>{
    relay.close()
    server.close()
    await once(server,'close')
  })
  return {server,relay,url:base(server)}
}
async function connect(t,url,options={}){
  const socket=new WebSocket(uri(url),{origin:url,handshakeTimeout:2000,...options})
  const frames=[]
  let closed,pings=0,error
  socket.on('message',(data,binary)=>{
    assert(!binary)
    const frame=JSON.parse(data)
    assert.deepEqual(Object.keys(frame),['you','players'])
    assert(Number.isInteger(frame.you)&&frame.you>=0&&frame.you<6)
    assert(frame.players.length<=6)
    let last=-1
    for(const row of frame.players){
      assert.equal(row.length,14)
      assert(row.every(Number.isFinite))
      assert(Number.isInteger(row[0])&&row[0]>last&&row[0]<6)
      last=row[0]
    }
    frames.push(frame)
  })
  socket.on('ping',()=>pings++)
  socket.on('error',e=>{error=e})
  socket.on('close',code=>{closed=code})
  t.after(()=>socket.terminate())
  await within(()=>frames.length||error||closed)
  assert.ifError(error)
  assert.deepEqual(frames[0].players,[])
  const you=frames[0].you
  assert.equal(socket.extensions,'')
  return {
    socket,frames,you,
    send:state=>socket.send(JSON.stringify(state)),
    get latest(){return frames.at(-1).players},
    get closed(){return closed},
    get pings(){return pings}
  }
}
async function refused(url,code,options={},protocols=[],path='/walk'){
  const socket=new WebSocket(url.replace(/^http/,'ws')+path,protocols,{handshakeTimeout:2000,...options})
  try{
    await assert.rejects(once(socket,'open'),new RegExp('Unexpected server response: '+code))
  }finally{socket.terminate()}
}

test('plain walk responses close persistent HTTP connections promptly',async t=>{
  const {url}=await fixture(t)
  const agent=new Agent({keepAlive:true})
  t.after(()=>agent.destroy())
  for(const [path,status] of [['/walk',426],['/nope',404],['/walk/',404],['/walk?x',404]]){
    const request=get(url+path,{agent,headers:{Connection:'keep-alive'}})
    const [response]=await once(request,'response'),socket=response.socket
    response.resume()
    assert.equal(response.statusCode,status)
    assert.equal(response.headers.connection,'close')
    if(status===426)assert.equal(response.headers.upgrade,'websocket')
    await within(()=>socket.destroyed,900)
  }
})

test('the address limit protects an active walk and releases seats on disconnect',async t=>{
  for(const maxPerAddress of [0,-1,1.5,NaN,241])
    assert.throws(()=>attachRooms(createServer(),{maxPerAddress}),/limit per address/)
  const {url,relay,server}=await fixture(t,{maxPerAddress:2})
  const live=await connect(t,url),second=await connect(t,url)
  live.send(pose)
  await within(()=>live.latest.length)
  await refused(url,429,{origin:url,headers:{'X-Forwarded-For':'192.0.2.2'}})
  assert.equal(relay.clients.size,2)
  // Give one loopback socket a different peer address, without requiring
  // the host to have a second network interface.
  server.prependOnceListener('connection',socket=>{
    Object.defineProperty(socket,'remoteAddress',{value:'192.0.2.2'})
  })
  const other=await connect(t,url)
  assert.equal(relay.clients.size,3)
  other.socket.close(1000)
  await within(()=>relay.clients.size===2)
  second.socket.terminate()
  await within(()=>relay.clients.size===1)
  const next=await connect(t,url)
  next.send(at(5))
  await within(()=>live.latest.length===2)
  assert.deepEqual(live.latest,[[0,...pose],[1,...at(5)]])
  next.socket.close(1000)
  await within(()=>relay.clients.size===1)
  assert.equal((await connect(t,url)).you,1)
  assert.equal(live.closed,undefined)
})

test('upgrade accepts only the exact path, direct origin and host',async t=>{
  const {url}=await fixture(t)
  assert.equal((await fetch(url+'/')).status,404)
  assert.equal((await fetch(url+'/walk')).status,426)
  for(const origin of [undefined,'null',url+'/',url+'1',url.replace('http','https'),'https://other.invalid'])
    await refused(url,403,{origin})
  await refused(url,403,{origin:'http://other.invalid',headers:{Host:'other.invalid'}})
  await refused(url,403,{origin:'https://other.invalid',headers:{'X-Forwarded-Host':'other.invalid','X-Forwarded-Proto':'https'}})
  await refused(url,400,{origin:url},['unsupported'])
  for(const path of ['/','/walk?x=1','/walk/','/walk/1'])await refused(url,404,{origin:url},[],path)
  assert.equal((await connect(t,url)).you,0)
})

test('a proxy must preserve both the exact HTTPS origin and Host',async t=>{
  const origin='https://game.invalid'
  assert.throws(()=>attachRooms(createServer(),{origin:origin+'/path'}),/WALK_ORIGIN/)
  const {url}=await fixture(t,{origin})
  await refused(url,403,{origin})
  await refused(url,403,{origin:url})
  await refused(url,403,{origin:'https://bad.invalid',headers:{Host:'game.invalid'}})
  assert.equal((await connect(t,url,{origin,headers:{Host:'game.invalid'}})).you,0)
})

test('one six-slot room, isolated overflow, departure and replacement',async t=>{
  const {url}=await fixture(t)
  const first=[]
  for(let i=0;i<6;i++){
    const peer=await connect(t,url)
    assert.equal(peer.you,i)
    peer.send(at(i))
    first.push(peer)
  }
  await within(()=>first.every(p=>p.latest.length===6))
  for(const peer of first)assert.deepEqual(peer.latest,first.map((_,i)=>[i,...at(i)]))
  const witness=first[0],mark=witness.frames.length
  first[3].socket.close(1000)
  await within(()=>first[3].closed===1000)
  const replacement=await connect(t,url)
  assert.equal(replacement.you,3)
  replacement.send(at(303))
  await within(()=>witness.latest.some(([slot,x])=>slot===3&&x===303))
  assert(witness.frames.slice(mark).some(frame=>!frame.players.some(([slot])=>slot===3)))
  const overflow=await connect(t,url)
  assert.equal(overflow.you,0)
  overflow.send(at(100))
  await within(()=>overflow.latest.length)
  assert.deepEqual(overflow.latest,[[0,...at(100)]])
  assert(!witness.latest.some(([,x])=>x===100))
  witness.send(at(201))
  await within(()=>replacement.latest[0]?.[1]===201)
  assert.deepEqual(overflow.latest,[[0,...at(100)]])
})

test('a client with no movement state has no stale pose after a reload',async t=>{
  const {url}=await fixture(t)
  const observer=await connect(t,url)
  observer.send(at(0))
  for(let i=1;i<=10;i++){
    const peer=await connect(t,url)
    assert.equal(peer.you,1)
    peer.send(at(i))
    await within(()=>observer.latest[1]?.[1]===i)
    peer.socket.terminate()
    await within(()=>observer.latest.length===1)
  }
  const fresh=await connect(t,url)
  await within(()=>fresh.frames.length>2)
  assert.deepEqual(observer.latest,[[0,...at(0)]])
  assert.deepEqual(fresh.latest,observer.latest)
})

test('all bounds are inclusive and only 13 finite movement numbers are accepted',async t=>{
  const {url}=await fixture(t)
  const low=[-512,-32,-512,-Math.PI*2,0,-1,0,-40,0,0,0,0,0]
  const high=[512,128,512,Math.PI*2,1,1,11,40,9,3600,6,65535,1]
  const observer=await connect(t,url)
  for(const valid of [low,high,pose]){
    const n=observer.frames.length
    observer.send(valid)
    await within(()=>observer.frames.length>n&&observer.latest[0]?.[1]===valid[0])
    assert.deepEqual(observer.latest,[[0,...valid]])
  }
  const malformed=[
    '', 'null', '{}', '[', 'false', JSON.stringify(pose.slice(1)), JSON.stringify([...pose,0]),
    ...[null,true,'4',{},[]].map(x=>JSON.stringify(at(x))),JSON.stringify(at(1)).replace('[1,','[1e400,')
  ]
  for(let i=0;i<pose.length;i++){
    for(const value of [low[i]-1,high[i]+1])malformed.push(JSON.stringify(pose.with(i,value)))
  }
  for(const i of [6,8,10,11])malformed.push(JSON.stringify(pose.with(i,.5)))
  for(const data of [...malformed,Buffer.from(JSON.stringify(pose)),' '.repeat(513)]){
    const peer=await connect(t,url)
    peer.socket.send(data)
    await within(()=>peer.closed)
    assert.equal(peer.closed,data.length>512?1009:1008)
  }
  assert(observer.frames.every(frame=>frame.players.every(row=>row[0]===0)))
})

test('the game can decode every motion and action accepted by the relay',async t=>{
  const {url}=await fixture(t)
  const observer=await connect(t,url),remote=await connect(t,url)
  const tracks=positions()
  for(let phase=0;phase<=11;phase++){
    const action=phase%10
    remote.send(pose.with(6,phase).with(8,action))
    await within(()=>observer.latest[0]?.[7]===phase)
    const snapshot=observer.frames.at(-1)
    assert.equal(snapshot.players[0][9],action)
    assert(tracks.receive(JSON.stringify(snapshot),performance.now()))
    assert.equal(tracks.size,1)
  }
  // Unknown actions would make every receiver drop the room snapshot.
  // Reject the sender before that action can reach another tab.
  for(const invalid of [10,15]){
    const peer=await connect(t,url)
    peer.send(pose.with(8,invalid))
    await within(()=>peer.closed)
    assert.equal(peer.closed,1008)
  }
  assert(observer.frames.every(frame=>tracks.receive(JSON.stringify(frame),performance.now())))
  assert.equal(remote.closed,undefined)
})

test('healthy clients receive snapshots at 15 Hz and a burst only removes its sender',async t=>{
  const {url}=await fixture(t)
  const healthy=await connect(t,url),flood=await connect(t,url)
  const start=performance.now(),mark=healthy.frames.length
  for(let i=0;i<35;i++)flood.send(at(i))
  for(let i=0;i<15;i++){
    healthy.send(at(i))
    await wait(67)
  }
  await within(()=>healthy.latest[0]?.[1]===14)
  assert.equal(flood.closed,1008)
  const hz=1000*(healthy.frames.length-mark)/(performance.now()-start)
  assert(hz>11&&hz<18,'Cadence '+hz)
  assert.equal(healthy.closed,undefined)
})

test('slow peers skip obsolete states, recover to the latest, then time out if permanently stuck',async t=>{
  const {url,relay}=await fixture(t)
  const slow=await connect(t,url),[serverSide]=relay.clients
  const live=await connect(t,url)
  // Override only this accepted socket's queue length. Real TCP send
  // buffers vary by OS and would need minutes of stalled reads to fill.
  let backlog=0
  Object.defineProperty(serverSide,'bufferedAmount',{get:()=>backlog})
  live.send(at(10))
  await within(()=>slow.latest[0]?.[1]===10)
  backlog=64*1024
  const mark=slow.frames.length
  live.send(at(11))
  await within(()=>live.latest[0]?.[1]===11)
  live.send(at(12))
  await within(()=>live.latest[0]?.[1]===12)
  assert.equal(slow.frames.length,mark)
  backlog=0
  await within(()=>slow.latest[0]?.[1]===12)
  assert(!slow.frames.some(frame=>frame.players[0]?.[1]===11))
  backlog=64*1024
  await within(()=>slow.closed,3250)
  assert.equal(slow.closed,1013)
  assert.equal(live.closed,undefined)
})

test('heartbeat removes half-open sockets and valid movement keeps an idle player present',async t=>{
  const {url}=await fixture(t)
  const live=await connect(t,url),silent=await connect(t,url),halfOpen=await connect(t,url,{autoPong:false})
  const idle=await connect(t,url)
  idle.send(pose)
  silent.socket.ping()
  const started=performance.now()
  const interval=setInterval(()=>{
    for(const peer of [live,halfOpen])if(!peer.closed)peer.send(pose)
  },1000)
  t.after(()=>clearInterval(interval))
  await within(()=>silent.closed,5000)
  assert.equal(silent.closed,1008)
  assert.equal(idle.closed,undefined)
  await within(()=>halfOpen.closed,12000)
  assert.equal(halfOpen.closed,1006)
  assert(halfOpen.pings>=1&&performance.now()-started>9000)
  await within(()=>idle.closed,7500)
  assert.equal(idle.closed,1008)
  assert(performance.now()-started>14000)
  assert(live.pings>=2)
  assert.equal(live.closed,undefined)
  assert.deepEqual(live.latest,[[0,...pose]])
})

test('standalone CLI binds a local port without logging messages and stops with clients connected',async t=>{
  const probe=createServer()
  probe.listen(0,host)
  await once(probe,'listening')
  const port=probe.address().port,url=base(probe)
  probe.close()
  await once(probe,'close')
  const child=spawn(process.execPath,[join(root,'server/rooms.mjs')],{env:{WALK_PORT:String(port),WALK_MAX_PER_ADDRESS:'1'}})
  const exit=once(child,'exit')
  let stdout='',stderr=''
  child.stdout.on('data',chunk=>stdout+=chunk)
  child.stderr.on('data',chunk=>stderr+=chunk)
  t.after(()=>{if(child.exitCode===null)child.kill('SIGKILL')})
  for(let n=0;n<50;n++){
    if((await fetch(url+'/walk').catch(()=>null))?.status===426)break
    await wait(30)
  }
  const p=await connect(t,url)
  p.send(pose)
  await within(()=>p.latest.length===1)
  await refused(url,429,{origin:url})
  child.kill('SIGTERM')
  await within(()=>child.exitCode!==null||child.signalCode)
  assert.deepEqual(await exit,[0,null])
  assert.equal(stdout+stderr,'')
  await within(()=>p.closed)
})

test('Vite dev, restart and preview share the endpoint while HMR stays on its own path',async t=>{
  const out=join(root,'checks/distribution')
  mkdirSync(out,{recursive:true})
  const scratch=mkdtempSync(join(out,'rooms-'))
  t.after(()=>rmSync(scratch,{recursive:true,force:true}))
  const settings={host,port:0,strictPort:true}
  const options={root,mode:'shared',envDir:false,cacheDir:join(scratch,'cache'),configLoader:'native',logLevel:'error',clearScreen:false}
  const app=await devServer({...options,server:{...settings,watch:null}})
  try{
    await app.listen()
    for(let i=0;i<2;i++){
      const url=base(app.httpServer)
      const p=await connect(t,url)
      assert.equal(p.you,0)
      p.send(pose)
      await within(()=>p.latest.length)
      assert.equal((await fetch(url+'/walk')).status,426)
      await refused(url,404,{origin:url},[],'/walk?x=1')
      const ping=new WebSocket(url.replace(/^http/,'ws')+'/','vite-ping',{origin:url})
      const closed=once(ping,'close')
      await once(ping,'open')
      assert.equal((await closed)[0],1000)
      if(!i){
        await app.restart()
        await within(()=>p.closed)
      }
    }
  }finally{await app.close()}
  const dir=join(scratch,'preview')
  mkdirSync(dir)
  writeFileSync(join(dir,'index.html'),'<!doctype html><title>Walk test</title>')
  const site=await preview({...options,build:{outDir:dir},preview:settings})
  try{
    const url=base(site.httpServer)
    assert.equal((await fetch(url)).status,200)
    assert.equal((await fetch(url+'/walk')).status,426)
    await refused(url,404,{origin:url},[],'/unrelated')
    assert.equal((await fetch(url+'/walk?test')).status,404)
    const p=await connect(t,url)
    p.send(pose)
    await within(()=>p.latest.length)
    assert.deepEqual(p.latest,[[0,...pose]])
  }finally{await site.close()}
})
