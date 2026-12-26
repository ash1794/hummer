// node --test tests/simulation-clock.mjs
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {simulationClock} from '../src/simulation.js'

const close=(a,b)=>assert(Math.abs(a-b)<1e-9,a+' != '+b)
const total=list=>list.reduce((a,b)=>a+b,0)

function probe(){
  const steps=[],frames=[]
  let playing=true
  const clock=simulationClock(dt=>steps.push(dt),(dt,view)=>{
    assert.equal(view,steps.length)
    frames.push(dt)
  },()=>playing)
  return {clock,steps,frames,pause:on=>playing=!on}
}

test('elapsed time is conserved at high refresh, low refresh and uneven cadence',()=>{
  for(const hz of [15,20,24,30,60,90,120,144,240]){
    const {clock,steps,frames}=probe()
    clock.reset(0)
    for(let i=1;i<=hz;i++)clock.frame(i*1000/hz)
    close(total(steps),1)
    close(total(frames),1)
    assert.equal(frames.length,hz)
    assert(steps.every(dt=>dt>0&&dt<=.017))
    if(hz>=60)assert.equal(steps.length,hz)
  }
  const {clock,steps,frames}=probe()
  let now=5100
  clock.reset(now)
  for(const ms of [16.7,16.6,16.7,1,6.9,21,33.3,48,8.3,65,11.7,2.6]){
    const n=steps.length
    assert(clock.frame(now+=ms))
    close(total(steps.slice(n)),ms/1000)
    close(frames.at(-1),ms/1000)
    if(ms<=16.7)assert.equal(steps.length,n+1)
  }
})

test('a stall has a four-step budget and a sleep or pause leaves no debt',()=>{
  const {clock,steps,frames,pause}=probe()
  clock.reset(100)
  for(const now of [NaN,Infinity,90,100])assert(!clock.frame(now))
  clock.frame(270)
  assert.equal(steps.length,4)
  close(total(steps),4/60)
  assert(!clock.frame(5270))
  clock.frame(5275)
  close(frames.at(-1),.005)
  pause(true)
  clock.frame(5300)
  clock.simulate(3)
  assert.equal(frames.length,2)
  clock.reset(24000)
  pause(false)
  assert(!clock.frame(23990))
  clock.frame(24008)
  close(frames.at(-1),.008)
})

test('manual recordings use the live slices and the exact final fraction',()=>{
  const manual=probe(),live=probe()
  live.clock.reset(0)
  manual.clock.simulate(.125,1/20)
  for(const now of [50,100,125])live.clock.frame(now)
  assert.equal(manual.frames.length,3)
  assert.equal(manual.steps.length,live.steps.length)
  manual.steps.forEach((dt,i)=>close(dt,live.steps[i]))
  const {clock,steps,frames}=probe()
  clock.simulate(0)
  assert.equal(steps.length,0)
  clock.simulate(1.257,1)
  close(total(steps),1.257)
  assert(Math.max(...frames)<=4/60)
  for(const dt of [NaN,Infinity,0,-1])assert.throws(()=>clock.simulate(1,dt),RangeError)
  assert.throws(()=>clock.simulate(Infinity),RangeError)
})
