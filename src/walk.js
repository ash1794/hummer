// A room is entirely transient. The browser opens a same-origin socket
// only for a visible, consenting play session. No save data crosses it.
import {clamp,wrap} from './layout.js'

const phases=['','gather','rise','reach','hang','pull','slip','fall','land','splash','paddle','climb']
const moves=['','meow','purr','pounce','nap','roll','groom','stretch','sit','loaf']
const mix=(a,b,f)=>a+(b-a)*f
const q=n=>Math.round(n*1000)/1000
const seat=n=>Number.isInteger(n)&&n>=0&&n<6

export function sendPose(root,m,action,age,area,signal,paused=false){
  const {x,y,z}=root.position
  const phase=m.swimPhase||m.jump?.phase||(m.jumping?'fall':'')
  return [q(x),q(y),q(z),q(wrap(root.rotation.y)),paused?0:q(m.speed),paused?0:q(m.turn),
    Math.max(0,phases.indexOf(phase)),q(clamp(m.jump?.vy||0,-40,40)),Math.max(0,moves.indexOf(action)),
    action?q(clamp(age,0,3600)):0,area,signal,q(m.swimPhase?m.swim:m.jump?.u||0)]
}

// A fixed field order shared with server/rooms.mjs. No strings can be
// supplied to the renderer. Drop a malformed snapshot as a unit.
function unpack(data){
  if(typeof data!=='string'||data.length>4096)return
  let frame
  try{frame=JSON.parse(data)}catch{return}
  if(!seat(frame?.you)||!Array.isArray(frame.players)||frame.players.length>6)return
  let mask=0
  for(const row of frame.players){
    if(!Array.isArray(row)||row.length!==14||!seat(row[0])||!row.every(Number.isFinite))return
    if(mask&1<<row[0])return
    mask|=1<<row[0]
    if(Math.abs(row[1])>512||Math.abs(row[2])>128||Math.abs(row[3])>512||
       phases[row[7]]==null||moves[row[9]]==null||!Number.isInteger(row[11])||
       row[11]<0||row[11]>6||row[13]<0||row[13]>1)return
  }
  return frame
}

export function positions(){
  const tracks=new Map()
  // Keep a small receive-time buffer. A navigation reset, doorway, outage
  // or replacement occupant must never produce a sprint through a wall.
  function receive(data,now){
    const frame=unpack(data)
    if(!frame)return false
    let visible=0
    for(const row of frame.players){
      const [slot,x,y,z,yaw,speed,turn,phase,vy,move,age,area,signal,u]=row
      if(slot===frame.you)continue
      visible|=1<<slot
      const chain=tracks.get(slot)||[]
      const last=chain.at(-1)
      if(last&&(area!==last.area||now-last.at>550||Math.hypot(x-last.x,y-last.y,z-last.z)>4))chain.length=0
      chain.push({slot,x,y,z,yaw,speed,turn,phase:phases[phase],vy,move:moves[move],age,area,signal,u,at:now})
      if(chain.length>7)chain.shift()
      tracks.set(slot,chain)
    }
    for(const slot of tracks.keys())if(!(visible&1<<slot))tracks.delete(slot)
    return true
  }
  function sample(slot,now){
    const chain=tracks.get(slot)
    if(!chain||now-chain.at(-1).at>1500)return
    const time=now-105
    let i=0
    while(i+1<chain.length&&chain[i+1].at<=time)i++
    const a=chain[i],b=chain[i+1]||a
    const f=clamp((time-a.at)/Math.max(1,b.at-a.at),0,1)
    const out={...a}
    for(const k of ['x','y','z','speed','turn','vy'])out[k]=mix(a[k],b[k],f)
    out.yaw=a.yaw+wrap(b.yaw-a.yaw)*f
    if(a.phase===b.phase)out.u=mix(a.u,b.u,f)
    if(a.move===b.move&&b.age>=a.age)out.age=mix(a.age,b.age,f)
    if(now-chain.at(-1).at>290)out.speed=out.turn=0
    return out
  }
  return {sample,receive,clear:()=>tracks.clear(),get size(){return tracks.size}}
}

export function walkLink(read,clear){
  const tracks=positions()
  let socket=null,retry,interval,failures=0
  let playing=false,allowed=false,away=false
  const eligible=()=>playing&&allowed&&!away&&!document.hidden&&navigator.onLine!==false
  function leave(){
    clearTimeout(retry)
    clearInterval(interval)
    tracks.clear()
    clear()
    const old=socket
    socket=null
    if(old)old.close()
  }
  function lost(){
    leave()
    if(!eligible())return
    const delay=Math.min(30000,800*2**Math.min(6,failures++))
    retry=setTimeout(join,delay*(.81+.38*Math.random()))
  }
  function join(){
    if(socket||!eligible()||typeof WebSocket==='undefined')return
    clearTimeout(retry)
    let client
    try{
      const url=new URL('/walk',location.href)
      url.protocol=location.protocol==='https:'?'wss:':'ws:'
      socket=client=new WebSocket(url)
    }catch{lost();return}
    let last='',sent=0,received=performance.now(),acknowledged=false
    function send(){
      if(socket!==client)return
      if(!eligible()){leave();return}
      const now=performance.now()
      if(now-received>5400){lost();return}
      if(!acknowledged||client.readyState!==WebSocket.OPEN||client.bufferedAmount>2048)return
      const pose=read()
      if(!pose)return
      const data=JSON.stringify(pose)
      if(data===last&&now-sent<950)return
      try{client.send(data);last=data;sent=now}catch{lost()}
    }
    client.onmessage=e=>{
      if(client!==socket||!eligible())return
      const now=performance.now()
      if(!tracks.receive(e.data,now)){lost();return}
      received=now
      failures=0
      if(!acknowledged){acknowledged=true;send()}
    }
    client.onclose=client.onerror=()=>{if(socket===client)lost()}
    interval=setInterval(send,1000/15)
  }
  function sync(){if(eligible())join();else leave()}
  document.addEventListener('visibilitychange',sync)
  addEventListener('online',sync)
  addEventListener('offline',sync)
  addEventListener('pageshow',()=>{away=false;sync()})
  addEventListener('pagehide',()=>{away=true;leave()})
  return {
    play(on){playing=on;sync()},
    share(on){allowed=on===true;failures=0;sync()},
    tracks
  }
}
