// Compare the rendered game to itself with only the bend uniform disabled.
// No second simulation or camera move between the two samples.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'
import {PLAN} from '../src/scale.js'

const url=process.env.URL||process.argv[2]||'http://127.0.0.1:5283/'
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:process.platform==='darwin'?['--use-angle=metal']:[]})
const errors=[]
try{
  for(const touch of [false,true]){
    const viewport=touch?{width:390,height:844}:{width:1024,height:720}
    const page=await browser.newPage({viewport,isMobile:touch,hasTouch:touch})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
    await page.routeWebSocket('**/*',()=>{})
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'hardwareConcurrency',{value:4})
      Object.defineProperty(window,'__hummer',{configurable:true,set(h){
        h.manual()
        Object.defineProperty(window,'__hummer',{value:h})
      }})
    })
    await page.goto(url)
    await page.click('#play')
    await page.waitForFunction(()=>window.__hummer?.mode==='game')
    const samples=await page.evaluate(plan=>{
      const h=window.__hummer,{renderer,cat,camera}=h,canvas=renderer.domElement
      const w=canvas.width,v=canvas.height,copy=document.createElement('canvas')
      copy.width=w;copy.height=v
      const ctx=copy.getContext('2d',{willReadFrequently:true})
      const mesh=cat.root.children[0],tail=mesh.skeleton.bones.filter(b=>b.name.startsWith('Tail '))
      const point=cat.root.position.clone(),out=[]
      for(const hz of [24,30,60,90,120]){
        for(const speed of ['walk','trot','sprint']){
          h.teleport(-14*plan,33*plan,0)
          h.game.input(0,speed==='walk'?.42:1,speed==='sprint')
          h.simulate(.5,1/hz)
          h.render()
          const {plumeLift,plumeFlow}=renderer.properties.get(mesh.material).uniforms
          const frozen=plumeFlow.value.slice()
          const centers=tail.map(bone=>{
            point.setFromMatrixPosition(bone.matrixWorld).project(camera)
            return [(1+point.x)*w*.5,(1-point.y)*v*.5]
          })
          function render(level){
            plumeLift.value=level
            h.render()
            ctx.drawImage(canvas,0,0)
            return ctx.getImageData(0,0,w,v).data
          }
          const rigid=render(0),loose=render(1),still=render(1)
          if(!loose.every((x,i)=>x===still[i])||!frozen.every((x,i)=>x===plumeFlow.value[i]))throw Error('Frozen pose moved')
          let visible=0,strong=0
          for(let i=0;i<loose.length;i+=4){
            const d=Math.abs(loose[i]-rigid[i])+Math.abs(loose[i+1]-rigid[i+1])+Math.abs(loose[i+2]-rigid[i+2])
            if(d<=24)continue
            const x=i/4%w,y=Math.floor(i/(4*w))
            if(!centers.some(([u,z])=>(u-x)**2+(z-y)**2<(.065*v)**2))continue
            visible++
            if(d>90)strong++
          }
          out.push({hz,speed,visible,strong})
        }
      }
      return {low:h.world.low,samples:out}
    },PLAN)
    console.log(touch?'touch':'desktop',samples)
    if(touch)assert(samples.low)
    for(const s of samples.samples)assert(s.visible>90&&s.strong>8,JSON.stringify(s))
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}
