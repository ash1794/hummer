// Ephemeral movement relay. One instance belongs to one HTTP server.
// The browser never imports this module or the Node WebSocket package.
import {createServer,STATUS_CODES} from 'node:http'
import {pathToFileURL} from 'node:url'
import {WebSocket,WebSocketServer} from 'ws'

const seats=6,capacity=240,rate=15,inputLimit=24
const heartbeat=5000,firstPose=3000,idle=15000,maxQueue=16*1024
const bounds=[
  [-512,512],[-32,128],[-512,512],[-Math.PI*2,Math.PI*2], // position and yaw
  [0,1],[-1,1],[0,11,true],[-40,40],                     // speed, turn, phase, vy
  [0,9,true],[0,3600],[0,6,true],[0,65535,true],[0,1]   // action, age, area, signal, u
]

function movement(data){
  let values
  try{values=JSON.parse(data.toString())}catch{return null}
  if(!Array.isArray(values)||values.length!==bounds.length)return null
  for(let i=0;i<bounds.length;i++){
    const [lo,hi,integer]=bounds[i],n=values[i]
    if(!Number.isFinite(n)||n<lo||n>hi||(integer&&!Number.isInteger(n)))return null
  }
  return values
}

// Direct connections must name the actual listener. Behind TLS termination,
// configure a single public origin and preserve the original Host header.
// Forwarded headers never change the allowlist.
function checkOrigin(origin){
  if(origin){
    const site=new URL(origin)
    if(site.protocol!=='https:'||site.origin!==origin)throw Error('WALK_ORIGIN must be an exact HTTPS origin')
    return req=>req.headers.origin===origin&&req.headers.host===site.host
  }
  return req=>{
    const {host,origin}=req.headers,{socket}=req
    const protocol=socket.encrypted?'https':'http'
    const address=socket.localAddress?.replace(/^::ffff:/,'')
    if(!host||!address||origin!==protocol+'://'+host)return false
    const port=socket.localPort===(socket.encrypted?443:80)?'':':'+socket.localPort
    if(host==='localhost'+port)return address==='127.0.0.1'||address==='::1'
    return host===(address.includes(':')?'['+address+']':address)+port
  }
}

function refuse(socket,code){
  socket.on('error',()=>{})
  socket.end('HTTP/1.1 '+code+' '+STATUS_CODES[code]+'\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',()=>socket.destroy())
}

export function attachRooms(server,{origin,exclusive=false,maxPerAddress=12}={}){
  if(!Number.isInteger(maxPerAddress)||maxPerAddress<1||maxPerAddress>capacity)
    throw Error('Invalid walk connection limit per address')
  const allowed=checkOrigin(origin)
  const sockets=new WebSocketServer({
    noServer:true,perMessageDeflate:false,maxPayload:512,
    maxFragments:16,maxBufferedChunks:64,closeTimeout:1000
  })
  const rooms=new Set(),connections=new Map()
  let timer

  function reserve(){
    const free=[...rooms].filter(room=>room.slots.includes(null))
    if(free.length)return free[Math.floor(Math.random()*free.length)]
    const room={slots:Array(seats).fill(null),published:0}
    rooms.add(room)
    return room
  }

  function join(ws){
    const room=reserve(),you=room.slots.indexOf(null)
    const now=performance.now()
    // On a fast reload, show an empty slot for one tick so the replacement
    // never inherits the old occupant's interpolation or gestures.
    const player={ws,you,pose:null,delay:!!(room.published&(1<<you)),last:now,
      pingAt:now+heartbeat,waiting:false,blocked:null,leave}
    room.slots[you]=player
    function leave(){
      if(room.slots[you]!==player)return
      player.pose=null
      room.slots[you]=null
      if(room.slots.every(p=>!p))rooms.delete(room)
      if(!rooms.size){
        clearInterval(timer)
        timer=null
      }
    }
    function reject(){
      leave()
      ws.close(1008)
    }
    // A little headroom for input jitter and WebSocket control frames.
    let tokens=inputLimit,refilled=now
    function accept(){
      if(ws.readyState!==WebSocket.OPEN)return false
      const at=performance.now()
      tokens=Math.min(inputLimit,tokens+(at-refilled)*inputLimit/1000)
      refilled=at
      if(tokens<1){reject();return false}
      tokens--
      return true
    }
    ws.on('message',(data,binary)=>{
      if(!accept())return
      const pose=!binary&&movement(data)
      if(!pose)return reject()
      player.pose=[you,...pose]
      player.last=performance.now()
    })
    ws.on('ping',accept)
    ws.on('pong',()=>{if(accept())player.waiting=false})
    ws.on('error',leave)
    ws.once('close',leave)
    ws.send(JSON.stringify({you,players:[]}))
    timer??=setInterval(tick,1000/rate).unref()
  }

  function tick(){
    const now=performance.now()
    for(const room of rooms){
      const players=[],ready=[]
      room.published=0
      for(const player of room.slots){
        if(!player)continue
        const {ws,you}=player
        if(ws.readyState!==WebSocket.OPEN){player.leave();continue}
        if(now-player.last>=(player.pose?idle:firstPose)){
          player.leave()
          ws.close(1008)
          continue
        }
        if(ws.bufferedAmount>maxQueue){
          player.blocked??=now
          if(now-player.blocked>=2000){
            player.leave()
            ws.close(1013)
            continue
          }
        }else{
          player.blocked=null
          if(now>=player.pingAt){
            if(player.waiting){
              player.leave()
              ws.terminate()
              continue
            }
            player.waiting=true
            player.pingAt=now+heartbeat
            ws.ping()
          }
          ready.push(player)
        }
        if(player.pose&&!player.delay){
          room.published|=1<<you
          players.push(player.pose)
        }
        player.delay=false
      }
      // Each tick sends a complete snapshot. A slow socket skips snapshots
      // until it drains. No snapshots or inputs accumulate in a relay queue.
      const list=JSON.stringify(players)
      for(const {ws,you} of ready)ws.send('{"you":'+you+',"players":'+list+'}')
    }
  }

  function upgrade(req,socket,head){
    if(req.url!=='/walk'){
      if(exclusive||req.url.startsWith('/walk?')||req.url.startsWith('/walk/'))refuse(socket,404)
      return
    }
    if(!allowed(req))return refuse(socket,403)
    if(req.headers['sec-websocket-protocol']!==undefined)return refuse(socket,400)
    if(sockets.clients.size>=capacity)return refuse(socket,503)
    // Count only completed handshakes, using the immediate TCP peer.
    // A rejected player still occupies a connection until close completes.
    const address=socket.remoteAddress
    if((connections.get(address)??0)>=maxPerAddress)return refuse(socket,429)
    sockets.handleUpgrade(req,socket,head,ws=>{
      connections.set(address,(connections.get(address)??0)+1)
      ws.once('close',()=>{
        const left=connections.get(address)-1
        if(left)connections.set(address,left)
        else connections.delete(address)
      })
      join(ws)
    })
  }
  function close(){
    server.off('upgrade',upgrade)
    server.off('close',close)
    clearInterval(timer)
    for(const ws of sockets.clients)ws.terminate()
    sockets.close()
    rooms.clear()
  }
  server.on('upgrade',upgrade)
  server.once('close',close)
  return {close,clients:sockets.clients}
}

export function walkRequest(req,res,next){
  if(req.url==='/walk'){
    res.writeHead(426,{Connection:'close',Upgrade:'websocket','Cache-Control':'no-store'}).end()
  }else if(next&&!req.url.startsWith('/walk?')&&!req.url.startsWith('/walk/'))next()
  else res.writeHead(404,{Connection:'close'}).end()
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const port=Number(process.env.WALK_PORT??8790)
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid WALK_PORT')
  const server=createServer({headersTimeout:5000,requestTimeout:10000,maxHeaderSize:8192},walkRequest)
  server.maxConnections=capacity+32
  server.keepAliveTimeout=1000
  const limit=process.env.WALK_MAX_PER_ADDRESS
  const relay=attachRooms(server,{origin:process.env.WALK_ORIGIN,exclusive:true,
    maxPerAddress:limit===undefined?undefined:Number(limit)})
  const stop=()=>{relay.close();server.close();server.closeIdleConnections?.()}
  process.once('SIGTERM',stop)
  process.once('SIGINT',stop)
  server.listen(port,'127.0.0.1')
}
