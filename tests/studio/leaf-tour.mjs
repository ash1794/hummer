// Optional longer input run for a packaged local player. Only X, the
// movement keys and the painted controls affect the game. Reading a save
// while paused lets the walk choose the length of its next stride.
import assert from 'node:assert/strict'
import {lit} from './leaf-practice.mjs'
const sites=[[22,163.6],[127,133],[116,14],[-9,-71],[-98,37],[20,240]]
function gap(game,id){
  return Math.hypot(sites[id][0]+game.player.x,sites[id][1]-game.player.z)
}
export async function run({page,aim,pounce,key,wait,shot,trails,tap,snapshot,until,record,w,h}){
  async function position(){
    await key('Tab');await wait(242)
    const game=await snapshot()
    await key('Tab');await wait(270)
    return game
  }
  for(let n=2;n<=3;n++){
    let g=await position(), id=g.leaves.follow-1
    for(let i=0;i<24 && gap(g,id)>5.4;i++){
      const travel=gap(g,id)
      const run=travel>18
      await aim()
      if(run)await page.keyboard.down('Shift')
      const duration=Math.max(180,Math.min(run?2650:1330,(travel-4)*1000/(run?9.25:3.4)))
      await page.keyboard.down('w')
      for(let time=0;time<duration;time+=850){
        const interval=Math.min(850,duration-time)
        if(time>0&&interval>200){await key('x');await wait(interval-100)}
        else await wait(interval)
      }
      await page.keyboard.up('w')
      if(run)await page.keyboard.up('Shift')
      await wait(275)
      g=await position()
      console.log('walking',id,Math.round(gap(g,id)*10)/10)
      if(i%5===0)await shot('trail-'+n+'-'+i)
    }
    assert(gap(g,id)<10,'walking stalled')
    await shot('arrived-'+id)
    for(let i=0;i<18 && g.leaves.pins[id]<3;i++){
      await aim()
      if(!await lit(page)){
        // Crosswind can carry the leaf out of range. Follow it on foot
        // or try the learned meow before committing to another pounce.
        if(i%3===2)await key('e')
        else if(i%3===1)await key('w',570)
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
        await key('w',1250)
      } else await wait(885)
    }
    assert.equal(g.leaves.pins[id],3,'unable to mark patch '+id)
    record('patch-'+id,g)
  }
  await trails()
  await shot('finish-choice')
  await tap(w/2+132,h/2+Math.min(660,h-34)*.431)
  const bank=await until(g=>g.leaves.outings===1,'nap failed',4000)
  assert.equal(bank.leaves.last,3)
  assert.equal(bank.leaves.best,3)
  assert(bank.leaves.pins.every(p=>p===0))
  record('finish',bank)
  await wait(300);await shot('finish')
  await tap(w/2,h/2+42)
  await shot('next-round')
  await tap(w/2+222,h/2-660*.242)
  const wake=await until(g=>g.leaves.follow===1,'arrival failed')
  assert(gap(wake,0)<5)
  assert.equal(wake.purse.coins,bank.purse.coins-15)
  assert.equal(wake.purse.earned,bank.purse.earned)
  await wait(430);await shot('return')
  record('wake',wake)
}
