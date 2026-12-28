// Keep finger 1 on the stick while a second finger hops, lifts, then
// taps the landing pose with a little drift. A single pointer tap or a
// callback in the input controller cannot reproduce that ownership race.
import assert from 'node:assert/strict'
import sharp from 'sharp'

export async function steerAndPose(page,canvas,shot,w,h){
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
    await point(1,93,h-88);await wait(45)
    await point(1,93,h-101);await wait(55)
    await point(2,w-56,h-50);await wait(90);await lift(2);await wait(218)
    await point(3,w-111,h-116);await wait(46)
    await point(3,w-105,h-122);await wait(40);await lift(3)
    const photo=await shot('thumbs-print',1210)
    const trace=await canvas.evaluate(()=>window.touchTrace)
    assert.equal(trace.filter(([type,...ids])=>type==='touchend'&&ids.length===1&&ids[0]===1).length,2,
      'The steering finger must survive both secondary releases')
    assert(!trace.some(([type])=>type==='touchcancel'),'The browser cancelled a gesture')
    const pixels=await sharp(photo).resize(180,360,{fit:'fill'}).removeAlpha().raw().toBuffer()
    let paper=0
    for(let y=47;y<103;y++)for(let x=0;x<59;x++){
      const i=(180*y+x)*3
      if(pixels[i]>225&&pixels[i+1]>213&&pixels[i+2]>175&&pixels[i]>=pixels[i+1])paper++
    }
    assert(paper>260,'Steering + jump + landing pose did not earn the first photo')
    return {trace,paper}
  }finally{
    await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{})
    await cdp.detach()
  }
}
