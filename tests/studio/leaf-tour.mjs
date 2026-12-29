// Optional longer input run with a keyboard or a phone's on-screen controls.
// Read the save while paused to decide the length of the next stride.
// The six-patch walk never sprints and exercises the long wake fare.
import assert from 'node:assert/strict'
import {lit} from './leaf-practice.mjs'
const sites=[[22,163.6],[127,133],[116,14],[-9,-71],[-98,37],[20,240]]
function gap(game,id){
  return Math.hypot(sites[id][0]+game.player.x,sites[id][1]-game.player.z)
}
export async function run({page,aim,pounce,key,wait,shot,trails,tap,snapshot,until,record,w,h,mobile,goal}){
  const client=mobile?await page.context().newCDPSession(page):null
  async function stride(ms,run){
    if(!mobile){
      if(run)await page.keyboard.down('Shift')
      await page.keyboard.down('w')
      for(let time=0;time<ms;time+=850){
        const interval=Math.min(850,ms-time)
        if(time>0&&interval>200){await key('x');await wait(interval-100)}
        else await wait(interval)
      }
      await page.keyboard.up('w')
      if(run)await page.keyboard.up('Shift')
      return
    }
    const move=(type,dy)=>client.send('Input.dispatchTouchEvent',{type,
      touchPoints:type==='touchEnd'?[]:[{x:Math.round(93*390/w),y:Math.round((h-88-dy)*756/h),
        force:.7,radiusX:7,radiusY:7,id:1}]})
    await move('touchStart',0)
    await wait(50)
    await move('touchMove',run?128:62)
    await wait(ms)
    await move('touchEnd')
  }
  async function position(){
    if(mobile)await tap(w-46,37)
    else await key('Tab')
    await wait(242)
    const game=await snapshot()
    if(mobile)await tap(w/2,h/2-212)
    else await key('Tab')
    await wait(270)
    return game
  }
  for(let n=2;n<=goal;n++){
    let g=await position(), id=g.leaves.follow-1
    assert(id>=0 && id<sites.length,'lost route before finishing')
    let stuck=0
    for(let i=0;i<36 && gap(g,id)>5.4;i++){
      const travel=gap(g,id)
      const run=goal===3&&travel>18
      await aim()
      const duration=Math.max(180,Math.min(run?2650:goal===6?6800:1330,(travel-4)*1000/(run?9.25:3.4)))
      await stride(duration+(mobile?(run?765:280):0),run)
      await wait(275)
      g=await position()
      console.log('walking',id,Math.round(gap(g,id)*10)/10)
      if(i%5===0)await shot('trail-'+n+'-'+i)
      stuck=Math.abs(gap(g,id)-travel)<.03?stuck+1:0
      assert(stuck<3,'no movement for three strides')
    }
    assert(gap(g,id)<10,'walking stalled')
    await shot('arrived-'+id)
    for(let i=0;i<28 && g.leaves.pins[id]<3;i++){
      await aim()
      if(!await lit(page,mobile)){
        // Crosswind can carry the leaf out of range. Follow it on foot
        // or try the learned meow before committing to another pounce.
        if(i%3===2){
          if(mobile)await tap(w-161,h-126)
          else await key('e')
        }else if(i%3===1)await stride(mobile?875:570,false)
        await wait(540)
        continue
      }
      await pounce()
      await wait(740)
      g=await snapshot()
      console.log('chasing',id,g.leaves.pins[id],gap(g,id).toFixed(1))
      if(i%3===0)await shot('chasing-'+id+'-'+i)
      if(g.leaves.pins[id]===3)break
      if(gap(g,id)>10){
        await aim()
        await stride(1250,false)
      } else await wait(885)
    }
    assert.equal(g.leaves.pins[id],3,'unable to mark patch '+id)
    record('patch-'+id,g)
  }
  await trails()
  await shot('finish-choice')
  await tap(w/2+(mobile?106:132),h/2+Math.min(660,h-34)*.431)
  const bank=await until(g=>g.leaves.outings===1,'nap failed',4000)
  assert.equal(bank.leaves.last,goal)
  assert.equal(bank.leaves.best,goal)
  assert.equal(bank.leaves.turned,0)
  assert.equal(bank.leaves.known.toString(2).split('1').length-1,goal)
  assert(bank.leaves.pins.every(p=>p===0))
  record('finish',bank)
  await wait(300);await shot('finish')
  await tap(w/2,h/2+42)
  await shot('next-round')
  await tap(w/2+(mobile?149:222),h/2-660*.242)
  const wake=await until(g=>g.leaves.follow===1,'arrival failed')
  assert(gap(wake,0)<5)
  assert.equal(wake.purse.coins,bank.purse.coins-(goal===6?25:15))
  assert.equal(wake.purse.earned,bank.purse.earned)
  await wait(430);await shot('return')
  record('wake',wake)
  await position()
  const saved=await snapshot()
  assert.equal(saved.purse.coins,wake.purse.coins)
  assert.deepEqual(saved.leaves,wake.leaves)
  await client?.detach()
}
