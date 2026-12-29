// Keep finger 1 on the stick while a second finger hops, lifts, then
// brushes the former pose area. A single pointer tap or a
// callback in the input controller cannot reproduce that ownership race.
import assert from 'node:assert/strict'
import {controls} from './touch-layout.mjs'
import sharp from 'sharp'
import {verifyExposure} from './unity-visuals.mjs'

export async function steerAndPose(page,canvas,shot,w,h){
  const {jump,floor,cue}=controls(w,h)
  const cdp=await page.context().newCDPSession(page)
  const box=await canvas.boundingBox()
  const wait=t=>page.waitForTimeout(t)
  const fingers=new Map()
  async function point(id,x,y,up=false){
    const type=up?'touchEnd':fingers.has(id)?'touchMove':'touchStart'
    const previous=fingers.get(id)
    if(up)fingers.delete(id)
    else fingers.set(id,{x:Math.round(box.x+box.width*x/w),y:Math.round(box.y+box.height*y/h),
      id,force:.65,radiusX:8,radiusY:8})
    const touchPoints=up&&fingers.size?[previous]:[...fingers.values()]
    await cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  }
  const lift=id=>point(id,0,0,true)
  await canvas.evaluate(()=>{
    window.touchTrace=[]
    for(const type of ['touchstart','touchend','touchcancel'])
      document.addEventListener(type,e=>window.touchTrace.push([type,...Array.from(e.touches,t=>t.identifier)]),true)
  })
  try{
    await point(1,93,floor-88);await wait(45)
    await point(1,93,floor-101);await wait(55)
    await point(2,...jump);await wait(90);await lift(2);await wait(218)
    await point(3,...cue);await wait(46)
    await point(3,cue[0]+6,cue[1]-6);await wait(40);await lift(3)
    const photo=await shot('thumbs-print',2370)
    const trace=await canvas.evaluate(()=>window.touchTrace)
    assert.equal(trace.filter(([type,...ids])=>type==='touchend'&&ids.length===1&&ids[0]===1).length,2,
      'The steering finger must survive both secondary releases')
    assert(!trace.some(([type])=>type==='touchcancel'),'The browser cancelled a gesture')
    const paper=await verifyTouchPortrait(photo)
    // Finish steering with the same thumb. Give the second jump no
    // automatic pose, then use only the gold button for the requested shot.
    await point(1,93,floor-138);await wait(2710);await lift(1);await wait(310)
    await point(4,...jump);await wait(95);await lift(4)
    const waiting=await shot('thumbs-lounge-cue',870)
    await assert.rejects(verifyTouchPortrait(waiting),/Missing opening portrait/)
    await point(5,...cue);await wait(92);await lift(5)
    const live=await shot('thumbs-lounge-live',335)
    const print=await shot('thumbs-lounge-print',820)
    const frozen=await shot('thumbs-lounge-held',340)
    await verifyTouchPortrait(live,true)
    const lounge=await verifyTouchPortrait(print,true)
    await verifyExposure(live,print,frozen,{left:35,top:364,width:95,height:70})
    return {trace,paper,lounge}
  }finally{
    await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{})
    await cdp.detach()
  }
}

// At portrait aspect the print belongs next to the cat. A white border
// floating across the students' faces cannot pass as a successful photo.
export async function verifyTouchPortrait(photo,lounge=false){
  const pixels=await sharp(photo).resize(180,360,{fit:'fill'}).removeAlpha().raw().toBuffer()
  let paper=0
  const top=lounge?162:184
  for(let y=top;y<top+85;y++)for(let x=0;x<76;x++){
    const i=(180*y+x)*3
    if(pixels[i]>225&&pixels[i+1]>213&&pixels[i+2]>175&&pixels[i]>=pixels[i+1])paper++
  }
  assert(paper>260,'Missing opening portrait beside Hummer')
  return paper
}
