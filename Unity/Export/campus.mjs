// node Unity/Export/campus.mjs http://127.0.0.1:5283 Unity/Assets/Hummer
// Export the live desktop scene. Keep the original placements before camera
// culling, including LOD meshes and the procedural grass mask.
import {chromium} from 'playwright'
import {createWriteStream} from 'node:fs'
import {mkdir,rename,rm,stat} from 'node:fs/promises'
import {resolve} from 'node:path'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {createGzip} from 'node:zlib'
import {fileURLToPath} from 'node:url'

import {courtyardHooks} from './courtyards.mjs'

const hooks={
  '/src/world.js':[
    ...courtyardHooks,
    // These small props normally load only when the two students appear.
    ['import {placeProps}', 'import {placeProps,setChaiTable}'],
    ['  const life=createLife(scene,terrain)',`  setChaiTable(scene)
  scene.userData.staticRoots=scene.children.slice()
  const life=createLife(scene,terrain)`]
  ],
  '/src/trees.js':[
    ['  grove.add(litter,shade)','  grove.add(litter,shade);grove.userData.litter=patches'],
    ['  return {update}','  grove.userData.trees=instances;return {update}']
  ],
  '/src/garden.js':[
    ['  function patch(i,j){','  let recordCell;function patch(i,j){'],
    // The decorative planting mask clears the entire cricket oval. Put
    // closely cut grass back on the outfield, down the real slope. Leave
    // the clay wicket, the chalk arc and the kit bags free of long blades.
    ['const border=mask.room(x,z,local)',`let border=mask.room(x,z,local)
      if(recordCell && border<.072 && terrain.base(x,z)<-.001){
        const ground=surfaces.cricket
        const dx=abs(x-ground.x),dz=abs(z-ground.z)
        const radial=hypot(dx,dz*ground.w/ground.d)
        const edge=min(abs(radial-13.5*PLAN)-.23,max(dx-1.41*PLAN,dz-6.64*PLAN))
        if(radial<ground.w*.5 && edge>.115 && terrain.floor(x,z,Infinity,.17)<=terrain.base(x,z)+.015)
          border=min(.43,edge)
      }`],
    ['      if(rng()<.024&&border>.26&&hue>.31){',`      const flower=rng()<.024&&border>.26&&hue>.31&&y>=0
      recordCell?.(u*cells+v,border,y,flower)
      if(flower){`],
    ['  return {patch,step}',`  return {patch,step,sample(i,j,visit){
      cache.delete(i+256*j);recordCell=visit;patch(i,j);recordCell=null
    }}`],
    ['  return {update}','  garden.userData.layout={plants,edges,grass,limit,radii};return {update}']
  ],
  '/src/rooms/kit.js':[
    ['    shadow(x,z,1.34,1.58,.48,y)','    // Indoor actors own their contact shadows at runtime.']
  ]
}

// These changes are scoped to Playwright responses, never to the game files.
// Keep Vite out of the capture once all modules are loaded.
export async function openCampus(browser,url){
  const origin=new URL(url)
  if(origin.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(origin.hostname))
    throw Error('Expected a loopback Vite URL')
  const page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async route=>{
    const {pathname,origin:host}=new URL(route.request().url())
    if(host!==origin.origin)return route.abort()
    if(pathname==='/@vite/client')return route.fulfill({
      contentType:'text/javascript',
      body:'export const createHotContext=()=>({accept(){},prune(){},dispose(){}}),injectQuery=u=>u,updateStyle=()=>{},removeStyle=()=>{}'
    })
    const edits=hooks[pathname]
    if(!edits)return route.continue()
    const response=await route.fetch()
    let body=await response.text()
    for(const [match,replacement] of edits){
      if(body.split(match).length!==2)errors.push('Check export hook in '+pathname+' at '+match)
      body=body.replace(match,replacement)
    }
    await route.fulfill({response,body})
  })
  await page.goto(origin.href)
  await page.evaluate(()=>document.querySelector('#play').click())
  await page.waitForFunction(()=>window.__hummer?.world?.life,null,{timeout:45000})
  const slugs=await page.evaluate(()=>{
    const h=window.__hummer
    h.manual()
    if(h.world.low)throw Error('Desktop world required. Check Chrome WebGL texture limits.')
    return h.doors.map(d=>d.slug)
  })
  if(errors.length)throw Error(errors.join('\n'))
  return {page,slugs}
}

// This function runs in the game tab. One record per visible source geometry.
// Files use little endian numbers and length-prefixed UTF-8 strings.
export async function pack(slug){
  const h=window.__hummer,room=slug&&h.doors.find(d=>d.slug===slug).getRoom()
  const {scene}=room||h.world
  if(room)room.update(0,1/60,h.camera,{x:0,y:0,z:11},'',0,0)
  const roots=room?scene.children:scene.userData.staticRoots
  scene.updateMatrixWorld(true)
  const rows=[],materials=[],textures=[],sites=new Map()
  const matrix=scene.matrixWorld.clone(),m=matrix.clone(),tint=h.world.lights.key.color.clone()
  const v=h.camera.position.clone()
  const stats={area:slug||'campus',triangles:0,vertices:0,placements:0,trees:0,flowers:0,leaves:0,patches:0,tufts:0}
  const getIndex=(table,entry)=>{
    let i=table.indexOf(entry)
    if(i<0){i=table.length;table.push(entry)}
    return i
  }
  function instance(o,mat,color,begin=0,end=0,species=0){
    if(!sites.has(o))sites.set(o,[])
    const list=sites.get(o)
    const e=mat.elements
    // Reflect both the source vertex and the frame. Keeping the original
    // triangle order gives clockwise Unity faces in the reflected world.
    list.push(e[0],-e[4],-e[8],-e[12],-e[1],e[5],e[9],e[13],-e[2],e[6],e[10],e[14],
      color?.r??1,color?.g??1,color?.b??1,species,begin,end)
  }
  let lawn
  if(!room){
    const grove=scene.getObjectByName('Campus trees'),garden=scene.getObjectByName('Campus gardens')
    for(const tree of grove.userData.trees){
      const {close,middle,distant,span,trunk,matrix,tint,species}=tree
      const crown=Math.max(span,trunk/.071)*1.12
      if(close)instance(close.mesh,matrix,tint,0,crown/.29,species)
      if(middle)instance(middle.mesh,matrix,tint,crown/.29,crown/.102,species)
      instance(distant.mesh,matrix,tint,middle?crown/.102:0,445,species)
      stats.trees++
    }
    const leaves=grove.getObjectByName('Fallen leaves'),shadow=grove.getObjectByName('Leaf shadows')
    for(const data of grove.userData.litter.values())for(let i=0;i<data.length;i+=9){
      const x=data[i],z=data[i+1],a=data[i+2],b=data[i+3],w=data[i+4]
      matrix.set(a*w,0,b,x,0,data[i+5],0,.002,-b*w,0,a,z,0,0,0,1)
      instance(leaves,matrix,tint.fromArray(data,i+6),0,15)
      instance(shadow,matrix,null,0,15)
      stats.leaves++
    }
    lawn=garden.userData.layout
    for(const plant of lawn.plants){
      const {form,matrix,flower}=plant
      const name=['Glossy foliage','Hibiscus','Daisies','Flower borders'][form]
      const boundary=form===3?8.6:9.25
      instance(garden.getObjectByName(name),matrix,tint.setHex(flower),0,boundary)
      instance(garden.getObjectByName(name+' · distant'),matrix,tint,boundary,form===3?24:92)
      if(form===3)instance(garden.getObjectByName('Flower shade'),matrix,null,0,boundary)
      stats.flowers++
    }
    for(const e of lawn.edges)instance(garden.getObjectByName('Garden edging'),e.matrix,e.tone,0,55)
  }
  const grass=['Meadow','Grass blades','Clover','Fine grass','Grass roots']
  for(const root of roots)root.traverse(o=>{
    if(!o.isMesh||o.isSkinnedMesh||o.material.uniforms?.sun)return
    if(room&&(!o.visible||/hands on desks|sketched meow|projected echo/.test(o.name)))return
    const grassId=grass.indexOf(o.name)
    if(!sites.has(o)&&grassId<0){
      if(o.isInstancedMesh){
        if(!o.count)return
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,m)
          if(o.instanceColor)o.getColorAt(i,tint)
          instance(o,matrix.multiplyMatrices(o.matrixWorld,m),o.instanceColor?tint:null)
        }
      }else instance(o,o.matrixWorld,null,0,o.geometry.attributes.bend?60:0)
    }
    const cast=o.parent?.name==='Campus trees'?!!o.geometry.attributes.flex&&!o.name.includes('distant'):o.castShadow
    rows.push({o,grassId,cast,id:getIndex(materials,o.material)})
  })
  const descriptions=materials.map(mat=>{
    const shader={uniforms:{...mat.uniforms},vertexShader:'',fragmentShader:''}
    mat.onBeforeCompile(shader)
    const u=shader.uniforms
    const kind=u.bond?1:u.streetAxes?2:u.treeTime?3:u.gardenTime?4:u.poolEast?5:
      u.buildings?6:u.leafTime?7:u.range?8:u.grit?9:0
    const maps=[]
    for(const [key,{value}] of Object.entries({...u,baseMap:{value:mat.map}})){
      if(value?.isTexture)maps.push(['_'+key[0].toUpperCase()+key.slice(1),getIndex(textures,value)])
    }
    const state=Number(!!mat.isMeshBasicMaterial)+2*mat.transparent+4*mat.side+
      16*(mat.blending===4)+32*(mat.blending===2)+64*mat.depthWrite
    return {mat,kind,u,state,maps}
  })
  // Build typed chunks and read them in bounded slices from Node. No data
  // URLs for meshes and no giant array-of-numbers protocol messages.
  const chunks=[]
  const bytes=b=>chunks.push(new Uint8Array(b.buffer,b.byteOffset,b.byteLength))
  const ints=(...a)=>bytes(new Int32Array(a)),floats=(...a)=>bytes(new Float32Array(a))
  const blob=data=>{ints(data.byteLength);bytes(data)}
  const string=s=>blob(new TextEncoder().encode(s))
  ints(0x33435548,textures.length)
  for(const tex of textures){
    const {width,height,data}=tex.image
    const flags=Number(tex.wrapS===1000)+2*(tex.wrapT===1000)+4*(tex.colorSpace==='srgb')+
      8*(tex.magFilter===1003)+16*tex.generateMipmaps+32*!!data+(tex.anisotropy<<8)
    const oversized=Math.max(width,height)>2048
    ints(flags|(oversized?64:0),width,height)
    if(data){
      if(oversized)throw Error('Oversized raw shader map needs an explicit compact export')
      if(tex.flipY)throw Error('Unexpected inverted raw texture')
      if(data.length===width*height*4)blob(data)
      else if(data.length===width*height){
        const rgba=new Uint8Array(width*height*4)
        for(let i=0;i<data.length;i++){rgba[4*i]=data[i];rgba[4*i+3]=255}
        blob(rgba)
      }else throw Error('Unsupported texture format')
    }else{
      if(!tex.flipY||!tex.image.toBlob)throw Error('Expected a canvas texture')
      // Keep UI, cutouts and packed shader data lossless. A canvas may use
      // RGBA internally even when the entire architectural surface is opaque.
      const encode=(type,quality)=>new Promise(done=>tex.image.toBlob(done,type,quality))
      let image=await encode('image/png')
      if((flags&4)&&!(flags&8)&&image.size>135000){
        const ctx=tex.image.getContext('2d')
        if(ctx){
          const pixels=ctx.getImageData(0,0,width,height).data
          let opaque=true
          for(let p=3;p<pixels.length;p+=4)if(pixels[p]!==255){opaque=false;break}
          if(opaque){
            const colour=await encode('image/jpeg',.91)
            if(colour&&colour.size<image.size*.76)image=colour
          }
        }
      }
      blob(new Uint8Array(await image.arrayBuffer()))
      if(oversized){
        // Select a ready-to-upload alternative before decoding on a small GPU.
        // Preserve alpha and colour space, and sample the original canvas once.
        const small=document.createElement('canvas')
        const step=2**Math.ceil(Math.log2(Math.max(width,height)/2048))
        small.width=Math.max(1,Math.ceil(width/step))
        small.height=Math.max(1,Math.ceil(height/step))
        const ctx=small.getContext('2d')
        ctx.imageSmoothingEnabled=!(flags&8)
        ctx.imageSmoothingQuality='high'
        ctx.drawImage(tex.image,0,0,small.width,small.height)
        const alt=await new Promise(done=>small.toBlob(done,image.type,.93))
        if(!alt||alt.type!==image.type)throw Error('Cannot encode compact campus texture')
        ints(small.width,small.height)
        blob(new Uint8Array(await alt.arrayBuffer()))
      }
    }
  }
  ints(materials.length)
  for(const {mat,kind,u,state,maps} of descriptions){
    const c=mat.color,e=mat.emissive,k=mat.emissiveIntensity??0
    ints(kind,state)
    floats(c?.r??1,c?.g??1,c?.b??1,mat.opacity,(e?.r||0)*k,(e?.g||0)*k,(e?.b||0)*k,
      mat.alphaTest,mat.roughness??1,u.grassRange?.value||u.range?.value||0)
    ints(maps.length)
    for(const [slot,index] of maps){string(slot);ints(index)}
    if(kind===2){
      const axes=u.streetAxes.value,size=u.streetSize.value
      if(axes.length>64)throw Error('Widen the paving shader street table')
      ints(axes.length)
      for(let i=0;i<axes.length;i++)floats(...axes[i].toArray(),...size[i].toArray(),0)
    }
    if(kind===5)floats(...u.poolEast.value.toArray(),...u.poolWest.value.toArray())
  }
  ints(rows.length)
  for(const {o,grassId,cast,id} of rows){
    const geo=o.geometry,attrs=geo.attributes,n=attrs.position.count
    const name=o.name||geo.name||geo.type
    const mapped=!!(attrs.uv||attrs.detail),custom=!!(attrs.detail||attrs.flex||attrs.gardenDetail)
    const flags=Number(cast)+2*o.receiveShadow+4*!!attrs.color+8*mapped+16*custom+32*(n>65535)
    const j=geo.index?.count??n
    string(name)
    ints(id,flags,grassId,n,j)
    const positions=new Float32Array(n*3),normals=new Float32Array(n*3)
    const colors=attrs.color&&new Float32Array(n*4),uv=mapped&&new Float32Array(n*2)
    const detail=custom&&new Float32Array(n*4)
    const tex=o.material.map
    if(tex?.matrixAutoUpdate)tex.updateMatrix()
    for(let i=0;i<n;i++){
      const p=attrs.position,a=attrs.normal,c=attrs.color
      positions[3*i]=-p.getX(i);positions[3*i+1]=p.getY(i);positions[3*i+2]=p.getZ(i)
      normals[3*i]=a?-a.getX(i):0;normals[3*i+1]=a?a.getY(i):1;normals[3*i+2]=a?a.getZ(i):0
      if(c){
        colors[i*4]=c.getX(i);colors[i*4+1]=c.getY(i);colors[i*4+2]=c.getZ(i)
        colors[i*4+3]=c.itemSize===4?c.getW(i):1
      }
      if(attrs.uv){
        v.set(attrs.uv.getX(i),attrs.uv.getY(i),1)
        if(tex)v.applyMatrix3(tex.matrix)
        uv[2*i]=v.x;uv[2*i+1]=v.y
      }
      if(attrs.detail){
        uv[2*i]=attrs.detail.getX(i);uv[2*i+1]=attrs.detail.getY(i)
        detail[4*i]=attrs.detail.getZ(i);detail[4*i+1]=attrs.finishId.getX(i)
        detail[4*i+2]=p.getX(i)*a.getZ(i)-p.getZ(i)*a.getX(i)
      }else if(attrs.flex)detail[4*i]=attrs.flex.getX(i)
      else if(attrs.gardenDetail){
        detail[4*i]=attrs.gardenDetail.getX(i);detail[4*i+1]=attrs.gardenDetail.getY(i)
      }
    }
    bytes(positions);bytes(normals)
    if(colors)bytes(colors)
    if(uv)bytes(uv)
    if(detail)bytes(detail)
    const index=n>65535?new Uint32Array(j):new Uint16Array(j)
    if(geo.index)index.set(geo.index.array)
    else for(let i=0;i<j;i++)index[i]=i
    bytes(index)
    const instances=sites.get(o)||[]
    if(!instances.every(Number.isFinite)||!positions.every(Number.isFinite))throw Error('Invalid mesh '+name)
    ints(instances.length/18)
    bytes(new Float32Array(instances))
    stats.triangles+=j/3;stats.vertices+=n;stats.placements+=instances.length/18
  }
  // A tuft's jitter, amount of clover and height come from the game's seeded
  // generator. Store only the accepted cells, their clipped borders and the
  // rare raised base. No field-sized arrays of blade transforms at runtime.
  const patches=[]
  if(lawn){
    const {limit,grass}=lawn
    for(let j=Math.floor(limit.north/4);j<=Math.floor(limit.south/4);j++){
      for(let i=Math.floor(limit.west/4);i<=Math.floor(limit.east/4);i++){
        const mask=new Uint8Array(196),heights=[]
        grass.sample(i,j,(index,border,y,flower)=>{
          mask[index]=Math.min(127,Math.round(200*border))+(flower?128:0)
          if(y)heights.push(index,y)
          stats.tufts++
        })
        if(mask.some(Boolean))patches.push({i,j,mask,heights})
      }
    }
  }
  ints(patches.length)
  for(const {i,j,mask,heights} of patches){
    ints(i,j,heights.length/2);bytes(mask)
    if(heights.length)bytes(new Float32Array(heights))
  }
  ints(0x21444e45)
  stats.patches=patches.length;stats.meshes=rows.length;stats.textures=textures.length;stats.materials=materials.length
  stats.bytes=chunks.reduce((n,c)=>n+c.length,0)
  let next=0,start=0
  window.nextCampusChunk=()=>{
    if(next===chunks.length)return ''
    const slice=new Uint8Array(512*1024)
    let used=0
    while(next<chunks.length&&used<slice.length){
      const block=chunks[next],count=Math.min(block.length-start,slice.length-used)
      slice.set(block.subarray(start,start+count),used)
      used+=count;start+=count
      if(start===block.length){start=0;next++}
    }
    let data=''
    for(let p=0;p<used;p+=16384)data+=String.fromCharCode(...slice.subarray(p,Math.min(used,p+16384)))
    return btoa(data)
  }
  return stats
}

export async function exportCampus(url,directory){
  if(!url||!directory)throw Error('Usage: node Unity/Export/campus.mjs <loopback Vite URL> <Unity/Assets/Hummer>')
  const out=resolve(directory,'Generated/Resources')
  await mkdir(out,{recursive:true})
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=metal','--disable-background-networking']})
  try{
    const {page,slugs}=await openCampus(browser,url)
    for(const slug of ['',...slugs]){
      if(slug&&!/^[a-z]+$/.test(slug))throw Error('Unexpected room id')
      const stats=await page.evaluate(pack,slug)
      const file=resolve(out,slug?'Room-'+slug+'.bytes':'Campus.bytes')
      let size=0
      async function* read(){
        for(;;){
          const encoded=await page.evaluate(()=>window.nextCampusChunk())
          if(!encoded)break
          const data=Buffer.from(encoded,'base64')
          size+=data.length
          yield data
        }
      }
      const temp=file+'.tmp'
      try{
        await pipeline(Readable.from(read()),createGzip({level:6}),createWriteStream(temp))
        if(size!==stats.bytes)throw Error('Truncated scene '+slug)
        await rename(temp,file)
      }finally{await rm(temp,{force:true})}
      console.log(JSON.stringify({...stats,compressed:(await stat(file)).size}))
      await page.evaluate(()=>delete window.nextCampusChunk)
    }
  }finally{await browser.close()}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
  await exportCampus(...process.argv.slice(2))
