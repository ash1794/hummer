// Five real minutes using the visible pounce cue and keyboard or touch controls.
// This checks sustained play without income. It cannot certify enjoyment.
import sharp from 'sharp'
import assert from 'node:assert/strict'
import {controls} from './touch-layout.mjs'
// Observe the fill of the pounce control on the test viewports.
export async function lit(page,mobile=false){
  const clip=mobile?{x:350,y:662,width:12,height:9}:{x:422,y:719,width:13,height:18}
  const data=await page.screenshot({scale:'css',clip})
  const {channels}=await sharp(data).stats()
  return channels[0].mean>187 && channels[1].mean>141
}
export async function touchStride(client,page,w,h,wait,ms,run=false){
  const {width,height}=page.viewportSize()
  const move=(type,dy)=>client.send('Input.dispatchTouchEvent',{type,
      touchPoints:type==='touchEnd'?[]:[{x:Math.round(93*width/w),y:Math.round((controls(w,h).stick[1]-dy)*height/h),
        force:.7,radiusX:7,radiusY:7,id:1}]})
  await move('touchStart',0)
  await wait(50)
  await move('touchMove',run?128:62)
  await wait(ms)
  await move('touchEnd')
}
export async function practise({page,aim,pounce,key,wait,shot,snapshot,sounds,mobile,tap,w,h}){
  const client=mobile?await page.context().newCDPSession(page):null
  const start=performance.now()
  const prior=await snapshot()
  const base=(await sounds()).filter(c=>c.ms===290).length
  let attempts=0,pins=0,correct=0,last=-1,turns=0,steps=0,meows=0
  const perMinute=[0,0,0,0,0]
  while(performance.now()-start<300000){
    const seconds=(performance.now()-start)/1000
    const minute=Math.min(4,Math.floor(seconds/60))
    if(last!==minute){
      await shot('practice-'+minute)
      const g=await snapshot()
      assert.deepEqual(g.leaves,prior.leaves)
      assert.deepEqual(g.purse,prior.purse)
      console.log('practice minute',minute+1,'attempts',attempts,'contacts',pins)
      last=minute
    }
    await aim()
    if(!await lit(page,mobile)){
      turns++
      if(turns%3===0){
        meows++
        if(mobile)await tap(...controls(w,h).action.meow)
        else await key('e')
      }
      else if(turns%2===0){
        steps++
        if(mobile)await touchStride(client,page,w,h,wait,830)
        else await key('w',520)
      }
      await wait(520)
      continue
    }
    attempts++
    await pounce()
    const n=(await sounds()).filter(c=>c.ms===290).length-base
    if(n>pins){
      correct++
      perMinute[minute]++
    }
    pins=n
    await wait(1250+(attempts%5)*110)
  }
  await client?.detach()
  const final=await snapshot()
  assert.deepEqual(final.leaves,prior.leaves)
  assert.deepEqual(final.purse,prior.purse)
  const result={stage:'practice-five-minutes',seconds:Math.round((performance.now()-start)/1000),
    attempts,contacts:pins,perMinute,steps,meows,balancesUnchanged:true}
  console.log(result)
  assert.equal(pins,correct,'multiple contacts per action')
  assert(perMinute.every(n=>n>=1),'one or more empty minutes')
  return result
}
