import {SRGBColorSpace,Vector2,WebGLRenderTarget} from 'three'
import {CAT_SCALE} from './scale.js'

// Keep the whole game projection and visible drawing buffer untouched,
// including on portrait phones. Reuse the same lens pass and sRGB output.
function capture(renderer,optics,scene,camera,sun,params,low){
  const canvas=document.createElement('canvas')
  const w=low?1280:1920,h=w*9/16
  canvas.width=w
  canvas.height=h
  const previous=renderer.getRenderTarget()
  // A high-DPI canvas can be larger than the scene it displays.
  const size=optics.getSize(new Vector2())
  const target=new WebGLRenderTarget(w,h,{depthBuffer:false,colorSpace:SRGBColorSpace})
  try{
    optics.resize(w,h)
    optics.draw(scene,camera,sun,{...params,target})
    if(renderer.getContext().isContextLost())return null
    const pixels=new Uint8Array(4*w*h)
    renderer.readRenderTargetPixels(target,0,0,w,h,pixels)
    if(renderer.getContext().isContextLost())return null
    const context=canvas.getContext('2d',{alpha:false}),image=context.createImageData(w,h)
    for(let y=0;y<h;y++)image.data.set(pixels.subarray(y*w*4,(y+1)*w*4),(h-y-1)*w*4)
    context.putImageData(image,0,0)
    return canvas
  }finally{
    renderer.setRenderTarget(previous)
    target.dispose()
    optics.resize(size.x,size.y)
  }
}

// The lower poses frame the front. Keep taller figures on the second
// row and their hands clear of neighbouring faces. The full group puts
// the two raised palms together above Hummer.
const distances=[5.64,7.21,6.83,7.12,5.64,7.23,6.63,5.94]
const ages=[.69,.85,.58,.71,.69,.62,.92,.68]
// Horizontal offsets from centre as fractions of the finished photograph.
const slots=[[],[.176],[-.161,.161],[-.231,0,.231],[-.273,-.096,.096,.273],
  [-.309,-.15,0,.15,.309],[-.315,-.198,-.088,.086,.198,.315],
  [-.317,-.218,-.115,0,.115,.218,.317],[-.36,-.28,-.172,-.088,.197,.086,.36,.282]]

export function classShot({camera,cast,cat,world,actors,renderer,optics,time,low}){
  if(renderer.getContext().isContextLost())return null
  const {scene,lights,terrain}=world
  const view=camera.clone(false),life=scene.getObjectByName('Campus life')
  const visible=life?.visible
  const won=new Set(actors.filter(a=>a.won).map(a=>a.id))
  // Seat the phone on the left so the lens clears the photographer's eyes.
  const front=won.size<7?[4,0,6,7]:[0,4,6,7]
  const friends=[front,[3,5,1,2]].flatMap(row=>row.filter(id=>won.has(id))
    .map((id,i,group)=>({id,rank:(i+.5)/group.length}))).sort((a,b)=>a.rank-b.rank)
  const count=friends.length
  const [distance,height,centre]=count===0?[1.46,.343,.321]
    :count<4?[1.72,.278,.46]:[1.95,.312,.521]
  // Late afternoon on Central Pathway, just south of the starting point.
  const angle=count?-.49:-.21,dusk=.25,x=-27.9,z=150
  const dx=Math.sin(angle),dz=Math.cos(angle)
  const origin=cat.root.position.set(x,0,z)
  view.fov=count?38:35
  view.aspect=16/9
  view.zoom=1
  view.position.set(x+distance*dx,height,z+distance*dz)
  view.lookAt(x,centre,z)
  view.updateProjectionMatrix()
  view.updateMatrixWorld()
  const width=2*view.aspect*Math.tan(view.fov*Math.PI/360)
  const tableau=friends.map(({id},i)=>{
    const d=distances[id],side=slots[count][i]*width*d*(id===4&&count===1?-1:1)
    return {id,x:x+dz*side+dx*(distance-d),z:z-dx*side+dz*(distance-d),
      speed:0,gait:0,yaw:angle,watch:1,won:true,since:ages[id]}
  })
  // Angle the students inward. Reset their clocks before the first
  // blink, then settle Hummer's paws, gaze and tail from any prior action.
  const aim=view.position.clone().lerp(origin,1.71)
  aim.y=.312-CAT_SCALE*1.07
  cast.update(-1,0,aim,tableau)
  cat.root.rotation.set(0,angle+.41,0)
  cat.root.scale.setScalar(CAT_SCALE)
  const pose={terrain,aim:cat.root.worldToLocal(view.position.clone())}
  for(let i=0;i<40;i++)cat.update(3.8,1/30,0,false,'sit',2.32,0,pose)
  world.contact?.place(0)
  world.update(time,0,view,origin,'sit',2.32,dusk,{motion:false})
  const {rim,sun}=lights,position=rim.position.clone(),power=rim.intensity
  try{
    if(life)life.visible=false
    rim.position.set(dx+.42,.42,dz)
    rim.intensity=.88
    return capture(renderer,optics,scene,view,sun,{focus:distance,aperture:1.95,dusk},low)
  }finally{
    rim.position.copy(position)
    rim.intensity=power
    if(life)life.visible=visible
  }
}
