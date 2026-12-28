// node tests/class-shot.mjs — all browser requests are fulfilled locally.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'

const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:['--disable-background-networking',...(process.platform==='darwin'?['--use-angle=metal']:[])]})
const errors=[]
try{
  const page=await browser.newPage({serviceWorkers:'block'})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url())
    if(origin==='http://127.0.0.1'){
      if(pathname==='/')return route.fulfill({contentType:'text/html',body:
        '<link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>'})
      if(/^\/(src\/[\w-]+\.js|model\/(hummer-coat\.glb|coat-atlas\.webp)|node_modules\/three\/(build|examples\/jsm)\/[\w./-]+\.js)$/.test(pathname))
        return route.fulfill({path:pathname.slice(1)})
    }
    errors.push('unexpected request')
    return route.abort()
  })
  await page.goto('http://127.0.0.1/')
  for(const low of [true,false]){
    const report=await page.evaluate(async low=>{
      const T=await import('three')
      const {classShot}=await import('/src/class-shot.js')
      const {createBellCast}=await import('/src/bell-cast.js')
      const {createWorld}=await import('/src/world.js')
      const {makeHummer}=await import('/src/hummer.js')
      const {lens}=await import('/src/lens.js')
      const {contactRig}=await import('/src/paw-contact.js')
      const renderer=new T.WebGLRenderer({alpha:false}),gl=renderer.getContext()
      const width=low?1280:1920,height=width*9/16
      renderer.setSize(width,height)
      renderer.shadowMap.enabled=true
      renderer.shadowMap.type=T.PCFShadowMap
      const camera=new T.PerspectiveCamera(48,390/844,.026,735)
      const optics=lens(renderer,low),world=createWorld(low),cat=await makeHummer(low)
      world.scene.add(cat.root)
      world.contact=contactRig(cat,world)
      const cast=createBellCast(world.scene),stage=world.scene.getObjectByName('Late to class')
      const people=stage.children.filter(m=>m.isSkinnedMesh)
      const actors=people.map((_,id)=>({id,won:true})).reverse()
      const args={camera,cast,cat,world,actors,renderer,optics,time:45,low}
      const check=(value,text)=>{if(!value)throw Error(text)}
      // Stop before drawing. Project the real skinned cast for every subset.
      const stop=Symbol(),dummy={root:new T.Group(),update(){}}
      let margin=1,separation=1,view
      const probe={scene:world.scene,update(t,dt,c){view=c;throw stop}}
      for(let mask=0;mask<256;mask++){
        for(const a of actors)a.won=!!(mask&1<<a.id)
        try{classShot({...args,world:probe,cat:dummy})}catch(e){if(e!==stop)throw e}
        stage.updateMatrixWorld(true)
        const heads=[]
        for(const [id,m] of people.entries()){
          check(m.visible===!!(mask&1<<id),'wrong winners')
          if(!m.visible)continue
          const p=m.getObjectByName('head').getWorldPosition(new T.Vector3()).project(view)
          margin=Math.min(margin,(1-Math.abs(p.x))/2,(1-Math.abs(p.y))/2)
          for(const q of heads)separation=Math.min(separation,Math.hypot((p.x-q.x)*16/9,p.y-q.y)/2)
          heads.push(p)
        }
      }
      check(margin>.09&&separation>.14,'cropped or overlapping heads')
      // Match the offscreen pixels against the ordinary lens at the same resolution.
      let peak=0,total=0
      const screen=new Uint8Array(width*height*4)
      const compare={...optics,draw(scene,c,sun,params){
        optics.draw(scene,c,sun,{...params,target:null})
        gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,screen)
        optics.draw(scene,c,sun,params)
      }}
      classShot(args) // Warm the scene before matching consecutive draws.
      const image=classShot({...args,optics:compare})
      const pixels=image.getContext('2d').getImageData(0,0,width,height).data
      for(let y=0;y<height;y++)for(let i=0;i<width*4;i++){
        if(i%4===3)continue
        const channel=pixels[y*width*4+i]
        peak=Math.max(peak,Math.abs(channel-screen[(height-y-1)*width*4+i]))
        total+=channel
      }
      check(image.width===width&&image.height===height&&total>30*width*height*3&&peak<=2,'lens mismatch '+peak+' '+total)
      renderer.setPixelRatio(1.25)
      renderer.setSize(390,844)
      const size=renderer.getDrawingBufferSize(new T.Vector2())
      // The live scene is smaller than its canvas when FSR is active.
      // Neither a successful photograph nor an interrupted capture can
      // increase this budget or leave a different framebuffer current.
      optics.resize(390,844)
      check(size.x>390&&size.y>844,'missing scale test')
      const parked=new T.WebGLRenderTarget(13,9)
      renderer.setClearColor(0x52862c);renderer.clear()
      renderer.setRenderTarget(parked)
      const state=()=>JSON.stringify([renderer.getRenderTarget()===parked,optics.getSize(new T.Vector2()),renderer.getViewport(new T.Vector4()),
        renderer.getPixelRatio(),camera.projectionMatrix,camera.matrixWorld,world.scene.getObjectByName('Campus life').visible,
        renderer.domElement.toDataURL()])
      const before=state()
      for(const count of [0,1,5,8]){
        for(const a of actors)a.won=a.id<count
        const shot=classShot(args)
        check(shot.width===width&&shot.height===height&&state()===before,'visible canvas changed')
      }
      let failed=false
      const fault={...optics,draw(...args){optics.draw(...args);throw stop}}
      try{classShot({...args,optics:fault})}catch(e){if(e!==stop)throw e;failed=true}
      check(failed&&state()===before,'renderer leaked on failure')
      renderer.setRenderTarget(null)
      parked.dispose()
      // Losing the context before staging or during readback must select
      // the same fallback artwork, never a zero-filled photograph.
      let reads=0
      renderer.readRenderTargetPixels=()=>{reads++;renderer.forceContextLoss()}
      if(low)renderer.forceContextLoss()
      check(classShot(args)===null&&gl.isContextLost(),'lost context exported a photo')
      check(reads===(low?0:1),'attempted readback after context loss')
      cast.dispose()
      check(!stage.parent&&!stage.children.length,'cast retained')
      optics.dispose();renderer.dispose()
      return {low,width,height,margin,separation,peak}
    },low)
    console.log(report)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
