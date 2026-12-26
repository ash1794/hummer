// node tests/campus-routes.mjs [--grid] [--full]
// Use the real browser world, including the generated columns, lamp posts,
// stairs and tree trunks. A solid rectangle per block would hide regressions.
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {lines} from './swarm/crossings.mjs'

const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined})
try{
  const page=await browser.newPage()
  // Load the local ES modules without starting a dev server or opening a save.
  await page.route('http://campus.test/**',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/')return route.fulfill({contentType:'text/html',body:
      '<!doctype html><link rel="icon" href="data:,"><script type="importmap">'+
      '{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>'})
    if(!/^\/(src|node_modules\/three\/build)\/[\w.-]+\.js$/.test(path))return route.abort()
    return route.fulfill({path:fileURLToPath(new URL('..'+path,import.meta.url)),contentType:'text/javascript'})
  })
  await page.goto('http://campus.test/')
  const report=await page.evaluate(async({grid,full,lines})=>{
    const {Group,Matrix4,Vector3}=await import('three')
    const {createWorld}=await import('/src/world.js')
    const {motor,TROT,SPRINT}=await import('/src/physics.js')
    const {spawn,limit,flutterSpots,cats}=await import('/src/layout.js')
    const {destinations}=await import('/src/doors.js')
    const {mapPoint,CAT_SCALE,PLAN}=await import('/src/scale.js')
    const {terrain,route,scene}=createWorld(!full)
    const {abs,hypot,ceil,atan2}=Math
    const root=new Group()
    root.scale.setScalar(CAT_SCALE)
    const m=motor(root,terrain),p=root.position
    const fail=(name,why)=>{throw Error(name+' '+why+' at plan ('+
      (p.x/PLAN).toFixed(3)+', '+(p.z/PLAN).toFixed(3)+')')}
    let walks=0
    function cross(name,a,b,sprint){
      const x=b.x-a.x,z=b.z-a.z,len=hypot(x,z),dx=x/len,dz=z/len
      m.reset(a.x,a.z,atan2(dx,dz))
      const frames=ceil(60*len/(sprint?SPRINT:TROT))+32
      for(let i=0;i<frames;i++){
        if(hypot(p.x-b.x,p.z-b.z)<.16){walks++;return}
        const state=m.frame(1/60,dx,dz,sprint)
        if(state.swim||state.jumping||p.y>.26)fail(name,'left the walking surface')
        if(abs((p.x-a.x)*dz-(p.z-a.z)*dx)>.16)fail(name,'deflected')
      }
      fail(name,'blocked')
    }
    for(const [name,x,z,u,v] of lines){
      const a=mapPoint(x,z),b=mapPoint(u,v)
      for(const sprint of [false,true]){
        cross(name,a,b,sprint)
        cross(name,b,a,sprint)
      }
      if(name==='Library alley'||name==='AC 02 passage'){
        // A connected map can still have an impassable alley. An alternate
        // path around the block must not make this check pass.
        const path=route(a,b)
        let length=0,last=a
        for(const q of path){length+=hypot(q.x-last.x,q.z-last.z);last=q}
        if(path.length<2||length>1.08*hypot(b.x-a.x,b.z-a.z))fail(name,'navigation detour')
      }
    }
    // Exercise the actual instances, including the pair under the hoops.
    // Compare the mesh transforms against the grid, not the prop recipe.
    const {createCat}=await import('/src/cat.js')
    const cat=createCat(),paw=new Vector3(),matrix=new Matrix4()
    cat.root.scale.setScalar(CAT_SCALE)
    const pads=cat.root.children[0].skeleton.bones.filter(b=>b.name==='Paw')
    const land=motor(cat.root,terrain),boxes=[]
    scene.updateMatrixWorld(true)
    scene.traverse(mesh=>{
      if(!mesh.isInstancedMesh||mesh.geometry.type!=='BoxGeometry')return
      mesh.geometry.computeBoundingBox()
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix)
        boxes.push(mesh.geometry.boundingBox.clone().applyMatrix4(matrix.premultiply(mesh.matrixWorld)))
      }
    })
    if(pads.length!==4||terrain.benches.length!==26)throw Error('Missing paws or campus benches')
    const approaches=[]
    for(const b of terrain.benches){
      const {x,z,nx,nz,h}=b
      const fail=why=>{throw Error('Bench at '+[x/PLAN,z/PLAN]+': '+why)}
      const parts=Array.from(terrain.region(x-2,z-2,x+2,z+2)).filter(item=>item.bench===b)
      const near=boxes.filter(({min,max})=>abs((min.x+max.x)/2-x)<1.9&&abs((min.z+max.z)/2-z)<1.9)
      if(parts.length!==4)fail('seat or rail missing')
      for(const part of parts)if(part.part!=='seat'){
        const matches=near.some(({min,max})=>abs(max.y-part.h)<.0001&&
          abs(min.x-part.left)<.0001&&abs(max.x-part.right)<.0001&&
          abs(min.z-part.front)<.0001&&abs(max.z-part.back)<.0001)
        if(!matches||terrain.floor(part.x,part.z)!==part.h)fail('rail mismatch')
      }
      const boards=near.filter(box=>abs(box.max.y-h)<.0001)
      if(boards.length!==4)fail('slat height')
      const start={x:x+nx*1.45,z:z+nz*1.45}
      approaches.push(start)
      land.reset(start.x,start.z,atan2(-nx,-nz))
      if(cat.root.position.y!==0)fail('approach blocked')
      land.jump()
      for(let i=0;i<90;i++){
        const state=land.frame(1/60,0,0)
        cat.update(i/60,1/60,state.speed,state.jumping,'',0,state.turn,{jump:state.jump})
      }
      cat.root.updateMatrixWorld(true)
      if(cat.root.position.y!==h||land.state.jumping)fail('missed seat')
      for(const pad of pads){
        paw.setFromMatrixPosition(pad.matrixWorld)
        const onWood=boards.some(({min,max})=>paw.x>min.x&&paw.x<max.x&&paw.z>min.z&&paw.z<max.z)
        if(!onWood||terrain.floor(paw.x,paw.z,Infinity,.015)!==h)fail('unsupported paw')
      }
    }
    const targets=[...destinations,...cats,...approaches,...flutterSpots.map(([x,z])=>({x,z}))]
    for(const target of targets){
      const path=route(spawn,target)
      if(path.length<2||hypot(path.at(-1).x-target.x,path.at(-1).z-target.z)>.1)throw Error('No walking route to '+JSON.stringify(target))
      let last=spawn
      for(const next of path){
        const x=next.x-last.x,z=next.z-last.z,n=ceil(hypot(x,z)/.12)
        for(let i=1;i<=n;i++){
          const u=last.x+x*i/n,v=last.z+z*i/n
          if(terrain.floor(u,v,Infinity,.267)>.26||terrain.water(u,v,.35))
            throw Error('Route hits obstacle at '+[u,v]+' towards '+[target.x,target.z])
        }
        last=next
      }
    }
    let connected
    if(grid){
      // Conservative flat-ground flood. Exclude water, tiers, steps over
      // normal walking height and jump-only surfaces from this comparison.
      const {west,east,north,south}=limit,step=.12,radius=CAT_SCALE*.32+.04
      const w=ceil((east-west)/step)+1,h=ceil((south-north)/step)+1
      const open=new Uint8Array(w*h)
      let total=0
      for(let row=1;row<h-1;row++)for(let col=1;col<w-1;col++){
        const x=west+col*step,z=north+row*step
        if(terrain.floor(x,z,Infinity,radius)>.26||terrain.water(x,z,.95*CAT_SCALE))continue
        open[row*w+col]=1
        total++
      }
      const queue=new Int32Array(total)
      let read=0,end=0
      function visit(i){if(open[i]){open[i]=0;queue[end++]=i}}
      visit(Math.round((spawn.x-west)/step)+w*Math.round((spawn.z-north)/step))
      while(read<end){
        const i=queue[read++]
        visit(i-1);visit(i+1);visit(i-w);visit(i+w)
      }
      if(end!==total){
        const i=open.indexOf(1)
        throw Error((total-end)+' disconnected samples, first at '+[west+i%w*step,north+Math.floor(i/w)*step])
      }
      connected=end
    }
    return {walks,targets:targets.length,benches:approaches.length,connected}
  },{lines,grid:process.argv.includes('--grid'),full:process.argv.includes('--full')})
  console.log(report.benches+' bench landings, '+report.walks+' crossings and '+report.targets+' guided routes passed.'+
    (report.connected?' All '+report.connected+' open samples connect to spawn.':''))
}finally{await browser.close()}
