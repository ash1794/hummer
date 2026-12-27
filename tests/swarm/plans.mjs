// Plans are data. Keep the generated frame counts, directions and commands in
// the failure file so an old case still runs after the generator changes.
import {actions} from '../../src/actions.js'
import {onSite} from '../../src/campus-props.js'
import {destinations} from '../../src/doors.js'
import {cats,centre,flutterSpots,limit,randomSeed,readingLedge,spawn,surfaces} from '../../src/layout.js'
import {mapPoint} from '../../src/scale.js'
import {SPRINT,TROT} from '../../src/physics.js'
import {lines} from './crossings.mjs'

const {atan2,ceil,cos,floor,hypot,PI,sin}=Math
const {west,east,north,south}=limit
const pool=surfaces.pool
const modes=['rail','crossing','bench','edge','invitation','pool','perch','explore','butterfly','collision',
  'reading','bench','practice','edge','invitation','route','sunset','explore','roam','collision']
const compass=[[1,0],[0,1],[-1,0],[0,-1]]
const caller=cats.findIndex(cat=>cat.ledge)

export function plan(world,index,seed){
  const rng=randomSeed(seed),between=(lo,hi)=>lo+(hi-lo)*rng()
  const mode=modes[index%modes.length],n=floor(index/modes.length)
  // A second occurrence of a mode in the same block receives its own site.
  const k=modes.indexOf(mode)===index%modes.length?n:n+997
  const hz=[24,30,45,60,90,120][floor(rng()*6)]
  const tape=[],push=(...args)=>tape.push(args)
  const spec={index,seed,mode,hz,start:spawn,coins:floor(rng()*200),tape}
  const {terrain:g}=world
  const start=(point,angle=between(-PI,PI))=>{spec.start={x:point.x,z:point.z,angle}}
  const frames=(seconds,x=0,z=0,boost=false)=>push('frames',ceil(seconds*spec.hz),x,z,boost)
  const act=id=>push('act',id)
  const expect=(key,value=true)=>push('expect',key,value)
  const jump=(held=false)=>push('jump',held)
  const bank=()=>push('bank',2+floor(4*rng()))
  const [dx,dz]=compass[k%4]
  const freeSite=(x,z)=>x>west+.7&&x<east-.7&&z>north+.7&&z<south-.7&&
    !g.water(x,z,.58)&&g.floor(x,z,Infinity,.49)<=g.base(x,z)+.04
  if(mode==='rail'){
    // Original west ladder repro. A sprint lands on the handrail, forward
    // motion must not teleport the player sideways to the bank.
    const sign=k%2===0?1:-1
    spec.hz=[30,60,120,24][k%4]
    start({x:pool.x-pool.waterW/2+(k<4?.54:between(.21,.56)),
      z:pool.z-sign*(pool.d/2-(k<4?.04:between(.01,.12)))},sign>0?0:PI)
    jump(true)
    frames(1.17,0,sign,true)
    expect('rail')
    frames(.41,0,sign,true)
    frames(4)
    expect('dry')
  }else if(mode==='crossing'){
    const [name,x,z,u,v]=lines[k%lines.length],pass=floor(k/lines.length)%4
    const a=mapPoint(x,z),b=mapPoint(u,v)
    const [from,to]=pass%2?[b,a]:[a,b],boost=pass>=2
    const distance=hypot(to.x-from.x,to.z-from.z)
    spec.site=name
    if(k>=lines.length*4){
      const shift=between(-.035,.035)
      const dx=shift*(to.z-from.z)/distance,dz=shift*(from.x-to.x)/distance
      from.x+=dx;to.x+=dx;from.z+=dz;to.z+=dz
    }
    start(from,atan2(to.x-from.x,to.z-from.z))
    push('cross',to.x,to.z,boost,ceil(hz*(distance/(boost?SPRINT:TROT)+1)))
  }else if(mode==='bench'){
    const b=g.benches[k%g.benches.length]
    spec.site=k%g.benches.length
    const side=k%7===0?-1:1
    const entry=onSite(b,between(-.85,.85),side*between(1.18,2.13))
    start(entry,atan2(-side*b.nx,-side*b.nz))
    if(rng()<.5)jump()
    else act('pounce')
    frames(1.23)
    expect('seat',spec.site)
    act('sit');frames(1.2);bank()
    frames(.56,-b.nx,-b.nz)
    expect('seat',spec.site)
    jump();frames(1.24,b.nx,b.nz,true);frames(.4)
    expect('settled')
  }else if(mode==='edge'){
    const gap=between(1,4)
    let x=dx?dx===1?east-gap:west+gap:between(west+2,east-2)
    let z=dz?dz===1?south-gap:north+gap:between(north+2,south-2)
    if(dx===1&&k%8===0)z=mapPoint(0,k%16===0?102:-112).z+between(-2.5,2.5)
    if(!freeSite(x,z)){
      if(dx)z=0
      else x=0
    }
    start({x,z},atan2(dx,dz))
    if(k%3===0)jump()
    else if(k%3===1)act('pounce')
    frames(1.54,dx,dz,true)
    push('mark')
    frames(1.45,-dx,-dz,k%2===0||rng())
    expect('moved',1)
  }else if(mode==='pool'){
    const along=between(-.9,.9)
    const hw=pool.waterW/2,hd=pool.waterD/2
    if(k%5===0){
      // Older checkpoints can start in the pool, including between rails.
      start({x:pool.x+along*hw,z:pool.z+between(-.94,.94)*hd})
    }else{
      const offset=dx?along*(hd-6):along*1.4
      start({x:pool.x+(dx?dx*(hw+1.22):offset),z:pool.z+(dz?dz*(hd+1.22):offset)},atan2(-dx,-dz))
      frames(.55,-dx,-dz,true)
      expect('dry')
      if(k%3===0)act('pounce')
      else jump()
      frames(.77,-dx,-dz,rng()<.5)
    }
    push('recover',ceil(hz*14))
    expect('swam');expect('dry')
    push('mark');frames(.91,0,0)
    jump();frames(1.18);expect('settled')
  }else if(mode==='reading'){
    const ledge=readingLedge,side=between(-1.42,1.42)
    const gap=between(.58,ledge.reach-.02)
    start({x:ledge.x+(dx?dx*(ledge.w/2+gap):side),z:ledge.z+(dz?dz*(ledge.d/2+gap):side)},atan2(-dx,-dz))
    act('nap');frames(1.5);expect('friends',0)
    jump(true);frames(1.05);expect('holding')
    push('save')
    if(k%2===0){
      frames(.19,dx,dz);push('release');frames(1.09)
      expect('miss')
      jump();frames(2.1)
    }else{push('release');frames(.96)}
    expect('ledge')
    push('resume');expect('ledge')
    act('nap');frames(1.11);expect('friends',0)
    frames(.82);expect('friend',caller);bank()
  }else if(mode==='perch'){
    const first=k%2===0?0:4,b=world.perches[first],x=first?1:0,z=1-x
    const offset=between(-.12,.12)
    start({x:b.x-2.52*x+offset*z,z:b.z-2.52*z-offset*x},atan2(x,z))
    for(let i=first;i<=(first?5:2);i++){
      jump(true)
      push('land',ceil(hz*2.8),x,z)
      frames(.34);expect('cap',i)
    }
    if(!first){frames(.57,-1,.58);frames(.6);expect('cap',3)}
    bank();push('resume')
  }else if(mode==='invitation'||mode==='roam'){
    const friend=[0,1,2,4][k%4],cat=cats[friend]
    const x=cat.x,z=cat.z+between(1.24,1.68)
    start({x,z},PI)
    const name=cat.action,age=actions[name].inviteAt
    if(mode==='roam'){
      // Settle a two-move line on entry. An action or a gathering jump
      // carried back into Adventure must not create a fresh score.
      act('sit');frames(1.04);act('stretch');frames(3.61)
      expect('line',2);push('free',true);expect('line',0)
      act(name);frames(age+.14)
      push('free',false);frames(.76)
      expect('unchanged');expect('friends',0)
    }else if(age>0){
      act(name);frames(age*.44);expect('friends',0)
      // Cancel a mobile meow with another move and the others by walking.
      if(name==='meow')act('sit')
      frames(.1,0,-1);frames(.29)
      expect('friends',0);expect('unpaid')
    }
    act(name);frames(Math.max(2.38,age+.55))
    expect('friend',friend)
    bank();push('resume')
    act(name);frames(1.45);expect('friend',friend)
    if(mode==='roam'){
      push('free',true);jump();frames(.024)
      push('free',false);frames(1.44,0,1)
      expect('unchanged')
    }
  }else if(mode==='butterfly'){
    const i=k%flutterSpots.length,[x,z]=flutterSpots[i]
    start({x:x+between(-.46,.46),z:z+between(-.46,.46)})
    spec.free=true
    frames(.28);expect('wing',i);expect('coinsAdded',5)
    push('free',false);frames(.4);expect('wing',i)
    push('resume');frames(.33);expect('wing',i);expect('coinsAdded',5)
  }else if(mode==='sunset'){
    spec.friends=cats.map((_,i)=>i)
    start({x:centre.x+between(-.58,.58),z:centre.z+between(-.58,.58)})
    act('nap');frames(6.42);expect('won')
    push('leave');act('nap');frames(.64);push('resume');expect('won')
  }else if(mode==='practice'){
    spec.practice=true
    act('roll');frames(2.32);act('stretch');frames(3.5)
    bank();act('roll');frames(2.35);expect('line',0)
    act('groom');frames(between(.2,1.65))
    frames(.28,dx,dz,true);act('loaf');frames(1.54);bank()
    expect('paid');push('save')
  }else if(mode==='route'){
    const targets=[...destinations,...cats,...g.benches.map(b=>onSite(b,0,1.45)),
      ...flutterSpots.map(([x,z])=>({x,z}))]
    const {x,z}=targets[k%targets.length]
    spec.site=k%targets.length
    start(spawn,atan2(x-spawn.x,z-spawn.z))
    push('guide',x,z,ceil(hz*between(2.3,4.3)))
  }else{
    if(mode==='collision'){
      const solids=g.solids.filter(box=>box.h>.27)
      for(let j=0;j<80;j++){
        const b=solids[(k+17*j)%solids.length],gap=between(.95,3.3)
        const x=b.x-dx*(b.right-b.x+gap),z=b.z-dz*(b.back-b.z+gap)
        if(!freeSite(x,z))continue
        start({x,z},atan2(dx,dz))
        spec.site=g.solids.indexOf(b)
        break
      }
      if(spec.site==null)throw Error('No open approach')
      if(k%3===0)jump()
      else if(k%3===1)act('pounce')
      frames(1.55,dx,dz,true)
    }else{
      for(let j=0;j<100;j++){
        const x=between(west+1,east-1),z=between(north+1,south-1)
        if(freeSite(x,z)){start({x,z});break}
      }
      if(spec.start===spawn)throw Error('No open start')
    }
    for(let j=0;j<9;j++){
      const a=between(-PI,PI),amount=between(.18,1)
      if(j%3===0)jump(rng()<.5)
      if(j%3===1)act(rng()>.35?'pounce':'roll')
      frames(between(.23,.95),sin(a)*amount,cos(a)*amount,j%3===2||rng())
      push('release')
    }
    frames(2.46)
    push('recover',ceil(hz*14));expect('settled')
    push('escape',between(-PI,PI))
  }
  bank()
  return spec
}
