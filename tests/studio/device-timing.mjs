// Test host only. Nothing here is packaged with the public player.
// The clock is the browser's frame callback, not a GPU presentation or an
// optical input latency measurement. No screencast, device IDs or coordinates.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {serveSite} from '../unity-host.mjs'

function observe(path){
  const canvas=document.querySelector('#unity-canvas')
  const cover=document.querySelector('#unity-loading-container')
  const q=(a,p)=>a.length?Math.round(a[Math.ceil(a.length*p)-1]*10)/10:null
  let first=0,last=0,ready=false,frames=[],delays=[],next=[],starts=0,maxTouches=0
  let width=innerWidth,height=innerHeight,bufferWidth=0,bufferHeight=0
  function flush(reason){
    const span=last-first
    for(const values of [frames,delays,next])values.sort((a,b)=>a-b)
    navigator.sendBeacon(path,JSON.stringify({
      reason,width,height,bufferWidth,bufferHeight,ms:Math.round(performance.now()),
      span:Math.round(span),frames:frames.length,
      rafHz:span>0?Math.round(frames.length*10000/span)/10:null,
      p50:q(frames,.5),p95:q(frames,.95),p99:q(frames,.99),max:q(frames,1),
      over50:frames.filter(v=>v>50).length,over100:frames.filter(v=>v>100).length,
      starts,maxTouches,delay95:q(delays,.95),next95:q(next,.95)
    }))
    first=last=starts=maxTouches=0
    frames=[];delays=[];next=[]
  }
  addEventListener('touchstart',e=>{
    if(!e.isTrusted||document.hidden||!ready)return
    starts++
    maxTouches=Math.max(maxTouches,e.touches.length)
    const t=e.timeStamp, current=next
    delays.push(Math.max(0,performance.now()-t))
    requestAnimationFrame(()=>current.push(Math.max(0,performance.now()-t)))
  },{capture:true,passive:true})
  document.addEventListener('visibilitychange',()=>flush(document.hidden?'hidden':'visible'))
  canvas.addEventListener('webglcontextlost',()=>flush('lost'))
  addEventListener('pagehide',()=>flush('exit'))
  function sample(t){
    requestAnimationFrame(sample)
    if(document.hidden)return
    if(!ready){
      if(cover.style.display!=='none')return
      ready=true
      bufferWidth=canvas.width;bufferHeight=canvas.height
      flush('ready')
    }
    if(width!==innerWidth||height!==innerHeight){
      flush('resized')
      width=innerWidth;height=innerHeight
    }
    bufferWidth=canvas.width;bufferHeight=canvas.height
    if(last)frames.push(t-last)
    else first=t
    last=t
    if(t-first>=5000){flush('playing');first=last=t}
  }
  flush('open')
  requestAnimationFrame(sample)
}

export function deviceProbe(record){
  const path='/__test/'+randomBytes(16).toString('hex')
  const numeric=['width','height','bufferWidth','bufferHeight','ms','span','frames','rafHz',
    'p50','p95','p99','max','over50','over100','starts','maxTouches','delay95','next95']
  return {
    inject(html){
      assert(html.includes('</body>')&&html.includes('unity-loading-container'))
      return html.replace('</body>',()=>'<script>('+observe.toString()+')('+JSON.stringify(path)+')</script></body>')
    },
    async receive(req,res,host){
      if(req.url!==path||req.headers.origin!=='http://'+host)return res.writeHead(403).end()
      try{
        let data=''
        for await (const chunk of req){
          if(data.length+chunk.length>1024)return res.writeHead(413).end()
          data+=chunk
        }
        const row=JSON.parse(data)
        assert(['open','ready','playing','resized','hidden','visible','lost','exit'].includes(row.reason))
        assert(numeric.every(k=>row[k]===null||Number.isFinite(row[k])))
        record(Object.fromEntries(['reason',...numeric].map(k=>[k,row[k]])))
        res.writeHead(204).end()
      }catch{res.writeHead(400).end()}
    }
  }
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [site,port='54236']=process.argv.slice(2)
  assert(site&&Number(port)>1024&&Number(port)<=65535,'node tests/studio/device-timing.mjs SITE [PORT]')
  const probe=deviceProbe(row=>console.log(JSON.stringify({at:new Date().toISOString(),...row})))
  const server=await serveSite(site,{port:Number(port),probe})
  console.log('Hummer private device timing',server.id,server.url)
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>server.close())
}
