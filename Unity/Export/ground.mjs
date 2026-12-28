// node Unity/Export/ground.mjs http://127.0.0.1:5173 Unity/Assets/Hummer [replay.bytes]
// Build the same collision surfaces as the game. The optional replay belongs
// outside Assets and is consumed by Movement/Editor/CampusMotorReplay.cs.
import {courtWorld} from './courtyards.mjs'
import {chromium} from 'playwright'
import {existsSync} from 'node:fs'
import {mkdir,rename,writeFile} from 'node:fs/promises'
import {dirname,resolve} from 'node:path'

const [server,assets,replay]=process.argv.slice(2)
if(!server||!assets)throw Error('Expected a loopback Vite URL and Unity/Assets/Hummer')
const url=new URL(server)
if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.protocol!=='http:'||url.username||url.password)
  throw Error('Use a loopback HTTP Vite server')
const browser=await chromium.launch({
  ...(existsSync('/Applications/Google Chrome.app')?{channel:'chrome'}:{}),
  args:['--disable-background-networking']
})
let snapshot
try{
  const page=await browser.newPage()
  const entry=url.origin+'/__campus_ground'
  await page.route('**/*',route=>{
    const address=route.request().url()
    if(address===url.origin+'/src/world.js')return courtWorld(route)
    if(address===entry)return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Campus ground</title>'})
    return new URL(address).origin===url.origin?route.continue():route.abort()
  })
  await page.goto(entry)
  snapshot=await page.evaluate(async wantReplay=>{
    const [{createWorld},{doorways},{motor,TROT,SPRINT},layout,scale,{bench,onSite}]=await Promise.all([
      import('/src/world.js'),import('/src/rooms/index.js'),import('/src/physics.js'),
      import('/src/layout.js'),import('/src/scale.js'),import('/src/campus-props.js')
    ])
    const {limit,blocks,centre,surfaces,readingLedge,spawn}=layout
    const {CAT_SCALE,bodyRadius,PLAN,fromMetres}=scale
    const {terrain:campus,perches}=createWorld(true)
    const doors=doorways(true).doors
    const levels=[{slug:'',outside:spawn,ground:campus},
      ...doors.map(({slug,outside,getRoom})=>({slug,outside,ground:getRoom().terrain}))]
    const rect=({x,z,w,d,y})=>[x,z,w/2,d/2,y]
    const [,ax,az,,depth]=blocks.find(([kind])=>kind==='academic')
    const {basketball,volleyball,football,food,pool,cricket}=surfaces
    // src/props.js builds the tiers from 64 chords. Retain the analytical
    // surface instead of sampling a grid that would blur the risers.
    const stage=[centre.x,centre.z,14*PLAN,13*PLAN,5.85*PLAN,.08,1.7*PLAN,.35,4,2*Math.PI/64,12]
    const constants=[fromMetres(9.81),fromMetres(1.14),TROT,SPRINT,CAT_SCALE,bodyRadius(CAT_SCALE),
      limit.west,limit.east,limit.north,limit.south,ax,az,3.5*PLAN+.31,depth/2+.48,.018,...stage,
      ...[cricket,pool,basketball,volleyball,football,food].flatMap(rect),
      pool.waterW/2,pool.waterD/2,pool.deck,readingLedge.reach,bench.seat.w/2-.09,bench.seat.d/2,
      bench.arm.s,bench.back.t,bench.landingHalf,bench.landingDepth]
    const worlds=levels.map(({slug,outside,ground})=>({
      slug,outside:[outside.x,outside.z,outside.angle],
      seats:ground.benches.map(s=>[s.x,s.z,s.nx,s.nz,s.h]),
      boxes:ground.solids.map(b=>{
        const seat=b.bench?ground.benches.indexOf(b.bench):-1
        if(b.bench&&seat<0)throw Error('Unregistered seat')
        return {bounds:[b.x,b.z,b.left,b.right,b.front,b.back,b.h],seat,
          flags:(b.occupied?1:0)|(b.readingLedge?2:0)|(b.part==='back'?4:0)|(b.part==='seat'?8:0)}
      })
    }))
    if(!wantReplay)return {constants,worlds}

    // Record the unmodified web motor on the actual playable map. Narrow
    // inputs to Unity's float precision before simulating the reference.
    const cases=[],probes=[],f=Math.fround
    const point=(x,z,angle=0)=>[f(x),f(z),f(angle)]
    function run(name,level,[x,z,angle],commands,goal=null){
      const {ground,slug}=levels[level]
      const root={position:{x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z})}},scale:{x:CAT_SCALE},rotation:{y:0}}
      const player=motor(root,ground)
      player.reset(x,z,angle)
      const frames=[]
      for(const [count,dx=0,dz=0,sprint=false,press=''] of commands)for(let i=0;i<count;i++){
        // Use an explicit release on the first fully charged tick for
        // comparable arcs. Re-grip in the air on ledge exercises.
        const full=press==='hold' && count>20
        const action=!i?press:full&&i===20?'release':full&&i===21&&name.startsWith('library ')?'hold':''
        if(action==='jump'||action==='hold')player.jump(action==='hold')
        if(action==='release')player.releaseJump()
        const pounced=action==='pounce'&&player.pounce()
        const m=player.frame(1/60,f(dx),f(dz),sprint)
        const p=root.position
        frames.push({input:[f(-dx),f(dz)],buttons:(sprint?1:0)|({jump:2,hold:6,release:8,pounce:16}[action]||0),
          output:[-p.x,p.y,p.z,-root.rotation.y,m.speed,m.turn],
          flags:(m.jumping?1:0)|(m.jump?.phase==='hang'?2:0)|(m.swimPhase?4:0)|
            (m.events.includes('land')?8:0)|(m.events.includes('catch')?16:0)|(pounced?32:0)|
            (m.events.includes('miss')?64:0)|(m.swimPhase==='splash'&&m.events.includes('land')?128:0)})
      }
      if(goal){
        const finish=frames.findIndex(t=>Math.hypot(-t.output[0]-goal.x,t.output[2]-goal.z)<.16)
        if(finish<0)throw Error('Blocked crossing '+name)
        frames.length=finish+1
      }
      cases.push({name,slug,start:[-x,z,-angle],frames})
      return frames
    }
    const benchStart=(s,side=0)=>{const p=onSite(s,side,2.2);return point(p.x,p.z,s.yaw+Math.PI)}
    run('campus walk and sprint',0,point(spawn.x,spawn.z),[[62,0,1],[139,0,-1,true],[45,.8,-.6],[72,-1,0,true],[46]])
    run('braking and pivot',0,point(spawn.x,spawn.z),[[68,.37,.22],[19,1,0],[52,-.81,.07],[20],[53,1,-1,true],[60]])
    run('running jump',0,point(spawn.x,spawn.z,Math.PI),[[42,0,-1,true],[85,.14,-1,true,'jump'],[45]])
    // Exercise the short tap, early release and full windup in the native
    // replay. The same command stream must produce the same arc every tick.
    const start=point(spawn.x,spawn.z)
    run('jump tap',0,start,[[110,0,0,false,'jump']])
    run('jump release',0,start,[[12,0,0,false,'hold'],[98,0,0,false,'release']])
    run('jump hold',0,start,[[110,0,0,false,'hold']])
    run('ground pounce',0,point(spawn.x,spawn.z),[[44,0,0,false,'pounce'],[44]])
    for(const [i,seat] of campus.benches.entries()){
      run('bench '+i,0,benchStart(seat,.24),[[92,0,0,false,i%2?'jump':'pounce'],[48,-seat.nx,-seat.nz],[42,seat.nz,-seat.nx],[38]])
    }
    const ledge=readingLedge.approach
    run('library catch release',0,point(ledge.x,ledge.z,Math.PI),[[90,0,0,false,'hold'],[80,0,0,false,'release']])
    run('library miss retreat',0,point(ledge.x,ledge.z,Math.PI),[[73,0,0,false,'hold'],[12,0,1,false,'release'],[108]])
    run('library corner',0,point(readingLedge.x-3.4,readingLedge.z-2.55,.8),[[148,0,0,false,'jump']])
    // A 30 degree diagonal from Footnote's marker and a full sprint
    // from 1.8 metres away exercise guided and unassisted catches.
    const {offsetFor}=await import('/src/architecture.js')
    for(const sign of [-1,1]){
      const yaw=Math.PI+sign*Math.PI/6
      for(const sprint of [false,true]){
        const startZ=sprint?readingLedge.z+readingLedge.d/2+fromMetres(1.8):ledge.z
        const name='library diagonal '+sign+(sprint?' sprint':' tap')
        const trace=run(name,0,point(ledge.x,startZ,yaw),[
          [60,Math.sin(yaw),Math.cos(yaw),sprint,sprint?'hold':'jump'],[10],[85,0,0,false,'release']])
        if(!trace.some(t=>t.flags&16)||Math.abs(trace.at(-1).output[1]-readingLedge.h)>.001)
          throw Error('Failed catch '+name)
      }
      // Turn into each recessed wall while moving along it. Stop before
      // the end wall, where a stop would be correct.
      for(const label of ['AC 04','RH 1']){
        const [kind,x,z,,d,,turn]=blocks.find(b=>b[7]===label)
        const wall=x+turn*(d/2+offsetFor(kind,label))
        for(const angle of [15,30,45]){
          const dx=-turn*Math.sin(angle*Math.PI/180),dz=sign*Math.cos(angle*Math.PI/180)
          const name=label+' wall slide '+sign*angle
          const from=point(wall+turn*.33,z-sign*(label==='AC 04'?1:2.6),Math.atan2(dx,dz))
          const stride=Math.abs(dz*TROT)/60
          const trace=run(name,0,from,[[Math.ceil(6/stride),dx,dz]])
          if(trace.some((t,i)=>i>12&&(t.output[2]-trace[i-1].output[2])*sign<stride/2))
            throw Error('Stalled '+name)
        }
      }
    }
    run('stairs',0,point(centre.x+5.85*PLAN-1,0,Math.PI/2),[[69,1,0],[70,1,0,false,'jump'],[89,1,0,true],[18]])
    run('sunken field',0,point(cricket.x,cricket.z,0),[[397,0,1,true],[58]])
    run('water rim',0,point(pool.x+pool.waterW/2+.8,pool.z,-Math.PI/2),[[72,-1,.12,true],[32]])
    run('splash and exit',0,point(pool.x+pool.waterW/2+.8,pool.z,-Math.PI/2),[[67,-1,0,true,'jump'],[410]])
    run('swim around handrail',0,point(pool.x,pool.z-pool.waterD/2+.71),[[280]])
    for(const sign of [-1,1]){
      const x=pool.x-pool.waterW/2+.54,z=pool.z-sign*(pool.d/2-.04)
      run('pool handrail '+sign,0,point(x,z,sign>0?0:Math.PI),[[95,0,sign,true,'hold'],[240]])
    }
    for(const i of [0,4]){
      const b=perches[i],dx=i?1:0,dz=1-dx
      run('raised perch '+i,0,point(b.x-2.52*dx,b.z-2.52*dz,Math.atan2(dx,dz)),
        [[73,dx,dz,false,'hold'],[22,0,0,false,'release'],[40]])
    }
    // Use the benchmark's real crossings, including the tightest lanes.
    const {lines}=await import('/tests/swarm/crossings.mjs')
    for(const [name,x,z,u,v] of lines){
      const from=scale.mapPoint(x,z),to=scale.mapPoint(u,v)
      const dx=to.x-from.x,dz=to.z-from.z,length=Math.hypot(dx,dz)
      run('route '+name,0,point(from.x,from.z,Math.atan2(dx,dz)),
        [[Math.ceil(60*length/SPRINT)+32,dx/length,dz/length,true]],to)
    }
    run('campus corner',0,point(limit.west+2,limit.north+2,-2.31),[[90,-1,-1,true],[31,1,-1],[65]])
    for(const [i,b] of campus.solids.filter(b=>b.occupied).entries())
      run('occupied '+i,0,point(b.x,b.z),[[30],[45,1,.12],[82,-1,0,false,'jump']])
    for(let i=1;i<levels.length;i++)
      run('room '+levels[i].slug,i,point(0,9.53,Math.PI),[[92,0,-1,true],[65,1,0,false,'jump'],[82,.34,1,true],[46]])
    function probe(level,x,z,tx,tz,eye=.57,aim=.38){
      const g=levels[level].ground,a={x:f(x),y:f(eye),z:f(z)},b={x:f(tx),y:f(aim),z:f(tz)}
      probes.push({level,values:[-a.x,a.y,a.z,-b.x,b.y,b.z,g.base(a.x,a.z),g.floor(a.x,a.z),g.sight(a,b)]})
    }
    for(const [i,l] of levels.entries()){
      for(const box of l.ground.solids){
        probe(i,box.x,box.z,box.right+.4,box.z)
        probe(i,box.left-.84,box.front-.73,box.right+.87,box.back+.42)
      }
    }
    for(let j=0;j<300;j++){
      const r=j%41,a=j*2.399963
      probe(0,centre.x+r*Math.cos(a),centre.z+r*Math.sin(a),centre.x,centre.z)
      probe(0,cricket.x+cricket.w*.6*Math.cos(a),cricket.z+cricket.d*.35*Math.sin(a),cricket.x,cricket.z)
    }
    for(const s of [basketball,volleyball,football,food,pool,{x:ax,z:az}])probe(0,s.x,s.z,s.x+5,s.z+3)
    return {constants,worlds,cases,probes}
  },!!replay)
}finally{await browser.close()}

// Explicit little-endian doubles preserve threshold decisions at deck and
// ledge seams. Only Unity-facing input and replay values are single precision.
function writer(magic){
  const chunks=[Buffer.from(magic,'ascii')]
  const field=(size,write)=>value=>{
    if(!Number.isFinite(value))throw Error('Invalid campus data')
    const b=Buffer.allocUnsafe(size);b[write](value,0);chunks.push(b)
  }
  const int=field(4,'writeInt32LE'),byte=field(1,'writeUInt8')
  function string(s){const b=Buffer.from(s);byte(b.length);chunks.push(b)}
  function array(n,d=8){
    const b=Buffer.allocUnsafe(n.length*d)
    n.forEach((v,i)=>{
      if(!Number.isFinite(v))throw Error('Non-finite campus coordinate')
      if(d===8)b.writeDoubleLE(v,i*d)
      else b.writeFloatLE(v,i*d)
    })
    chunks.push(b)
  }
  async function save(path){
    await mkdir(dirname(path),{recursive:true})
    const tmp=path+'.tmp'
    await writeFile(tmp,Buffer.concat(chunks));await rename(tmp,path)
  }
  return {int,byte,string,array,save}
}
const out=writer('HCG1')
out.int(snapshot.constants.length)
out.array(snapshot.constants)
out.int(snapshot.worlds.length)
for(const {slug,outside,seats,boxes} of snapshot.worlds){
  out.string(slug);out.array(outside)
  out.int(seats.length)
  for(const s of seats)out.array(s)
  out.int(boxes.length)
  for(const b of boxes){out.array(b.bounds);out.int(b.seat);out.byte(b.flags)}
  console.log(slug||'campus',boxes.length,'solids',seats.length,'benches')
}
await out.save(resolve(assets,'Generated/Resources/CampusGround.bytes'))
if(replay){
  const data=writer('HCR1')
  data.int(snapshot.cases.length)
  for(const c of snapshot.cases){
    data.string(c.name);data.string(c.slug);data.array(c.start,4);data.int(c.frames.length)
    for(const t of c.frames){data.array(t.input,4);data.byte(t.buttons);data.array(t.output,4);data.byte(t.flags)}
  }
  data.int(snapshot.probes.length)
  for(const p of snapshot.probes){data.int(p.level);data.array(p.values,4)}
  await data.save(resolve(replay))
  console.log(snapshot.cases.length,'replays',snapshot.cases.reduce((a,c)=>a+c.frames.length,0),'frames',snapshot.probes.length,'height and sight probes')
}
