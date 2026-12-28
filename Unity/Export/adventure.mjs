// Run against the local Vite development server. Read the original art and
// private route tables in memory without modifying any shipped JS module.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {mkdir,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {courtWorld,flutter} from './courtyards.mjs'
import {chromium} from 'playwright'

const [origin,destination]=process.argv.slice(2)
if(!origin||!destination)throw Error('Usage: node Unity/Export/adventure.mjs <loopback Vite URL> <Unity/Assets/Hummer>')
const url=new URL(origin)
if(!['http:','https:'].includes(url.protocol)||!['127.0.0.1','localhost','[::1]'].includes(url.hostname))
  throw Error('Pass a loopback Vite URL')
const output=resolve(destination,'Generated','Resources')
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined})
try{
  const page=await browser.newPage()
  await page.route('**/*',async route=>{
    const request=new URL(route.request().url())
    if(request.origin!==url.origin)return route.abort()
    if(request.pathname==='/adventure-export.html')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Campus data</title>'})
    if(request.pathname==='/src/world.js')return courtWorld(route)
    const extra={
      '/src/friends.js':'habits,walkToStage',
      '/src/trails.js':'source',
      '/src/cat.js':'coats',
    }[request.pathname]
    if(!extra&&!['/src/physics.js','/src/life.js'].includes(request.pathname))return route.continue()
    const response=await route.fetch()
    let body=await response.text()
    if(extra)body+='\nexport {'+extra+'}\n'
    // Retain the exact same cell tests, path widths and route origins used by
    // navigatorFor. Include only traversable cells, packed eight to a byte.
    if(request.pathname==='/src/physics.js')body=body.replace(/return next\s*\n}/,
      'return Object.assign(next,{walk,w,h,size})\n}')
    if(request.pathname==='/src/life.js')body=body.replace(/function walk\(parent,listeners,ids,[^)]*\)\s*{/,
      '$&\nwindow.strolls.push({ids,x0,z0,x1,z1,start,pace,chatFor})')
    return route.fulfill({response,body})
  })
  await page.goto(url.origin+'/adventure-export.html')
  const {map,pattern}=await page.evaluate(async flutter=>{
    window.strolls=[]
    const [{createWorld},{doorways},layout,{destinations},{habits,walkToStage},
      {createTrails,source},{coats},{actions},{CAT_SCALE,PLAN},{onSite}]=await Promise.all([
        import('/src/world.js'),import('/src/rooms/index.js'),import('/src/layout.js'),import('/src/doors.js'),
        import('/src/friends.js'),import('/src/trails.js'),import('/src/cat.js'),import('/src/actions.js'),
        import('/src/scale.js'),import('/src/campus-props.js')
      ])
    const {centre,cats,randomSeed,flutterSpots,landmarks,limit,streets,surfaces}=layout
    // Face Chai down the length of the paving. The Dhaba and the first
    // hop now sit in the same view, so the second beat needs no camera cut.
    const [chai,toofan]=cats
    const heading=Math.atan2(chai.x-toofan.x,chai.z-toofan.z)
    const spawn={x:chai.x+Math.sin(heading)*10.4,z:chai.z+Math.cos(heading)*10.4}
    const world=createWorld(true)
    const {terrain,route,scene}=world
    const point=({x,y,z},ground=terrain)=>({x:-x,y:y??ground.floor(x,z),z})
    const site=({name,x,y,h,z,w,d})=>({name,at:point({x,y:y??h,z}),w,d})
    const cap=(name,box)=>site({...box,name,w:box.right-box.left,d:box.back-box.front})
    const perches=world.perches.map(p=>cap(p.name,terrain.near(p.x,p.z).find(b=>
      Math.abs(b.x-p.x)<.01&&Math.abs(b.z-p.z)<.01&&Math.abs(b.h-p.y)<.01)))
    const benches=terrain.solids.filter(b=>b.part==='seat').map((b,i)=>cap('seat'+i,b))
    const clips=seq=>seq.map(([action,time])=>({action,time}))
    const friends=cats.map((cat,i)=>{
      const a=habits[i],ratio=CAT_SCALE/.71
      const seat={x:centre.x+a.seat[0]*ratio,z:centre.z+a.seat[1]*ratio}
      const shelf=cat.ledge
      const path=side=>{
        const start=shelf?onSite(shelf,side*1.19*1.47,shelf.depth/2+1.69):cat
        return walkToStage(world,start,seat,start).map(p=>point(p))
      }
      const {name,area,detail,action,ask,reply,variant}=cat
      const {pace,sleep,sprawl=false,approach=false}=a
      const [coat,flank,ink,bib,iris]=coats[variant]
      return {name,area,detail,action,ask,reply,variant,pace,sleep,sprawl,approach,
        at:point(shelf??cat),foot:point(cat),seat:point(seat),scale:a.scale/.71,
        yaw:-(a.facing+(shelf?.yaw??0)),angle:-a.angle,
        coat,flank,ink,bib,iris,ledge:!!shelf,road:path(1),other:shelf?path(-1):[],
        rest:clips(a.rest),idle:clips(a.idle),hello:clips(a.hello),answer:clips(a.reply)}
    })
    const ledge=layout.readingLedge
    const rng=randomSeed(7112)
    const wings=flutterSpots.map(([x,z],i)=>{
      if(flutter[i]){ x=-flutter[i][0]; z=flutter[i][1] }
      const {height,speed,hue,offset}=source(terrain,x,z,i,rng)
      return {at:point({x,z}),height,speed,hue,offset,area:layout.getArea(x,z),name:'Butterfly '+(i+1)}
    })
    createTrails(scene,terrain,false)
    const wing=scene.getObjectByName('Sunwings'),g=wing.geometry
    const pattern=wing.material.uniforms.pattern.value.image.toDataURL()
    const insect={vertices:[],uv:[],indices:[...g.index.array]}
    const {position,uv,part}=g.attributes
    for(let i=0;i<position.count;i++){
      insect.vertices.push({x:-position.getX(i),y:position.getY(i),z:position.getZ(i)})
      insect.uv.push({x:uv.getX(i),y:uv.getY(i),z:part.getX(i)})
    }
    const guests=scene=>scene.children.filter(m=>/^(Seated reader|Guest) \d+$/.test(m.name)).map(m=>({
      style:Number(m.name.split(' ').at(-1))-1,at:point(m.position),yaw:-m.rotation.y,
      seat:m.name.startsWith('Seated')?'chair':''
    }))
    const rooms=doorways(true).doors.map(door=>{
      const r=door.getRoom(),d=destinations[door.index]
      const {name,slug,area,gap,nx,nz}=d
      const students=[]
      r.scene.traverse(m=>{
        if(/^(Seated reader|Guest) \d+$/.test(m.name))students.push(m)
      })
      return {name,slug,area,gap,nx:-nx,nz,at:point(d),door:point({x:d.doorX,z:d.doorZ,y:0}),
        spots:r.spots.map(s=>({at:point(s),action:s.action,text:s.text,radius:s.radius})),
        books:r.books.map(b=>({at:point(b),yaw:-b.yaw})),people:guests({children:students})}
    })
    // The tea table is outside the lawn's streaming range. Ask its own
    // builder to place both seated students before reading their anchors.
    const {createTeaBreak}=await import('/src/dhaba.js')
    const {chaiTable}=await import('/src/props.js')
    createTeaBreak(world.life,[])(0,0,chaiTable,false,false,{add(){}})
    const guestsOnLawn=[]
    world.life.traverse(m=>{
      const style={'Dhaba · chai':1,'Dhaba · conversation':7,'Mess Lawns · sunset photo':4,'Mess Lawns · conversation':5}[m.name]
      if(style!=null)guestsOnLawn.push({style,at:point(m.position),yaw:-m.rotation.y,seat:style===1||style===7?'chair':'lawn'})
    })
    const routes=window.strolls.map(({ids,x0,z0,x1,z1,start,pace,chatFor})=>({
      ids,a:point({x:x0,z:z0,y:.009}),b:point({x:x1,z:z1,y:.009}),start,pace,chatFor
    }))
    const {walk,w,h,size}=route
    const cells=new Uint8Array(Math.ceil(w*h/8))
    for(let i=0;i<walk.length;i++)if(walk[i])cells[i>>3]|=1<<(i&7)
    const grid={w,h,size,cells:btoa(String.fromCharCode(...cells))}
    const paths=streets.map(([x,z,u,v,width])=>({x:-x,z,u:-u,v,width}))
    const moves=Object.entries(actions).map(([id,a])=>({id,label:a.label,key:a.key,
      scoreAt:a.scoreAt??-1,inviteAt:a.inviteAt??-1,rest:!!a.rest,duration:Number.isFinite(a.duration)?a.duration:1e6}))
    return {pattern,map:{
      version:1,plan:PLAN,spawn:point(spawn),stage:point(centre),limit,baseCoat:coats[0][0],moves,
      shelf:site(ledge),reach:ledge.reach,shelfYaw:-ledge.yaw,friends,perches,benches,wings,insect,
      rooms,routes,guests:guestsOnLawn,grid,paths,field:site(surfaces.cricket),pool:site(surfaces.pool),
      landmarks:landmarks.map(([x,z,name])=>({x:-x,z,name}))
    }}
  },flutter)
  assert.deepEqual(map.friends.map(f=>f.name),['Chai','Toofan','Nimbu','Footnote','Miso'])
  assert.deepEqual([map.wings.length,map.perches.length,map.rooms.length,map.moves.length],[30,6,6,9])
  assert.equal(map.routes.length,6)
  assert.equal(map.guests.length,4)
  assert.ok(map.rooms.every(r=>r.spots.length>=2))
  assert.ok(map.friends.every(f=>f.road.length>1&&f.road.every(p=>Number.isFinite(p.y)&&p.y<=.28)))
  assert.ok(map.benches.length>=24&&map.grid.cells.length>16000&&map.insect.vertices.length>150)
  const data=JSON.stringify(map,(_,value)=>{
    if(typeof value==='number'&&!Number.isFinite(value))throw Error('Nonfinite campus datum')
    return value
  })
  await mkdir(output,{recursive:true})
  await writeFile(join(output,'CampusAdventure.json'),data+'\n')
  await writeFile(join(output,'HummerWing.png'),Buffer.from(pattern.split(',')[1],'base64'))
  console.log('Adventure · %d friends · %d perches · %d butterflies · %d rooms · %d benches · %d routes',
    map.friends.length,map.perches.length,map.wings.length,map.rooms.length,map.benches.length,map.routes.length)
}finally{
  await browser.close()
}
