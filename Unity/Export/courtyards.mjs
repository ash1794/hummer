import {catnap} from './catnap.mjs'
import {PLAN} from '../../src/scale.js'

// Layout in Unity units. These are the same plinths in the render, navigation
// grid and swept collision export. Keep the through lanes open in both modes.
export const courts = [
  // Mess Lawns. Two staggered seats alongside the class photo walk.
  [19.35,140.4,1.65,4.9,.68,'notes'],[19.35,144.1,1.65,1.85,.42],
  [36,151.2,1.65,5.4,.72,'tea'],[36,146.9,1.65,2,.42],
  // A soft introduction to height. Three short hops above the marigolds.
  [47.6,160.5,4.2,1.95,.42],[52.35,159.9,4.2,1.95,.82],
  [57.15,158.95,4.35,2.15,1.2],[61.7,158,3.6,2.45,.79,'tea'],
  // Reading court around the old kachnar, with the open side to the path.
  [77.45,151.25,4.4,1.8,.44],[82.6,153.2,5.4,1.9,.85,'notes'],
  [87.1,151.75,2.5,4.7,1.32],[91.3,149.9,4.5,1.85,.81],
  // Afternoon seats beside the tea garden.
  [96.1,135.35,4.25,1.85,.72,'tea'],[100.65,134.4,3.8,1.85,1.17],
  [104.7,133.1,3.15,1.95,.7],
  // Two runs beside the basketball court. The second curves away from
  // the sightline between the Dhaba and Nimbu on the cricket strip.
  // Leave room to pass on both sides, including the path at x=128.
  [122.1,107.6,1.95,4.6,.43],[121.5,102.5,1.9,4.3,.84],
  [121.4,97.9,2.25,3.8,1.22,'notes'],[122.7,93.5,1.9,3.6,.73],
  [131.1,76.4,1.8,4.9,.72,'tea'],[130.1,70.9,2.2,4.6,1.14],
  [130.35,65.95,2,4,.74],[130.25,61.6,1.8,3.4,.4]
]

// Reuse journal IDs. The first flutter crosses the short route, the next
// pair lead up the seating walls. Existing saves keep their discoveries.
export const flutter = {1:[49.4,155.05],2:[87.1,149.96],3:[100.65,134.4],
  4:[121.4,98.5],5:[129.92,70.9]}

function plantCourts(rows,terrain,box,rod,leaf,shade,beds,random){
  // Leave a gap in the flower bed that previously hid the running cats.
  for(let i=beds.length-1;i>=0;i--){
    const [x,z]=beds[i]
    if(Math.abs(x+64)<1.2&&z>147&&z<157)beds.splice(i,1)
  }
  const clay=[0xa95435,0xad5b3f,0x994835,0xb66142]
  const cap=[0xe3c59c,0xeacfa8,0xe0c4a1]
  const petal=[0xde6e20,0xffb832,0xf99832,0xca4437]
  const pick=a=>a[Math.floor(random()*a.length)]
  for(const [ux,z,w,d,h,prop] of rows){
    const x=-ux, long=w>d, len=Math.max(w,d), depth=Math.min(w,d)
    const X=(s,t)=>x+(long?s:t), Z=(s,t)=>z+(long?t:s)
    const part=(color,s,y,t,width,height,span,yaw=0)=>{
      box(color,X(s,t),y,Z(s,t),long?width:span,height,long?span:width,yaw)
    }
    if(terrain.solids.some(b=>x+w/2>b.left&&x-w/2<b.right&&z+d/2>b.front&&z-d/2<b.back))
      throw Error('Obstructed garden seat '+ux+'/'+z)
    if(terrain.base(x,z)>.01||terrain.base(x,z)<-.01)throw Error('Sloped seat '+ux+'/'+z)
    terrain.solid(x,z,w,d,h)
    shade(x,z,.81*w+.62,.81*d+.62,.67)
    part(0x64382b,0,.072,0,len-.1,.144,depth-.1)
    part(0x824535,0,h*.5,0,len-.19,h-.16,depth-.19)
    // Offset courses, recessed mortar and pale coping with an undercut.
    const courses=Math.max(1,Math.round((h-.24)/.145)),rise=(h-.24)/courses
    const columns=Math.ceil(len/.51)
    for(let j=0;j<courses;j++){
      const width=(len-.17)/columns,y=.117+(j+.5)*rise
      for(let k=0;k<columns+(j&1);k++){
        const lo=Math.max(0,k-.5*(j&1)),hi=Math.min(columns,k+1-.5*(j&1))
        part(pick(clay),((lo+hi)*.5-columns*.5)*width,y,0,width*(hi-lo)-.017,rise-.015,depth-.145)
      }
    }
    part(0x81503f,0,h-.108,0,len-.06,.036,depth-.065)
    let slabs=Math.ceil(len/1.22),size=len/slabs
    for(let i=0;i<slabs;i++)
      part(pick(cap),size*(i+.5)-len/2,h-.046,0,size-.011,.092,depth)
    const side=(long?z<145:ux<128)?-1:1
    const s=len*.33,t=side*depth*.24
    if(prop==='notes'){
      for(let i=0;i<2;i++){
        let a=i?.22:-.1
        part(i?0x274b52:0x923f2c,s,h+i*.063+.031,t,.42,.062,.56,a)
        part(0xffe8bd,s,h+i*.063+.029,t,.425,.038,.566,a)
      }
      part(0xdaac52,s-.04,h+.131,t,.032,.01,.61,.22)
    } else if(prop==='tea'){
      rod(0xa04e2b,X(s,t),h+.105,Z(s,t),.094,.21,.094)
      rod(0xd48952,X(s,t),h+.19,Z(s,t),.102,.046,.102)
      rod(0x542a14,X(s,t),h+.214,Z(s,t),.084,.008,.084)
    }
    // A thin trail of dropped petals and one flowering return. All are
    // instances in the campus batches and have no invisible collision.
    for(let i=0;i<10;i++){
      const u=(random()-.5)*(len-.15),v=side*(.17+random()*.31)*depth
      leaf(pick(petal),X(u,v),h+.012,Z(u,v),.037,.013,.066,random()*6)
    }
    if(prop)for(let k=-1;k<=1;k++){
      const u=len*k*.28,v=side*(depth*.5+.52)
      beds.push([X(u,v),Z(u,v),.52+random()*.16,true])
    }
  }
}

// The cricket practice has just broken up. Spare bats, a bottle, canvas
// weekend bags and a pair of cone stacks mark the sides of the wicket.
// All these pieces go into the existing instanced campus draws.
function practice(terrain,box,rod,oval,shade,plan){
  const home=-46*plan
  const kit=(dx,z,color,binding,sign)=>{
    const x=home+dx,floor=terrain.base(x,z)
    const at=(s,h,u)=>[x+s*sign,floor+h,z+u]
    const web=0x302e30
    shade(x,z,1.53,.86,.74)
    terrain.solid(x,z,1.57,.69,floor+.56)
    box(web,...at(0,.061,0),1.49,.11,.65)
    box(color,...at(0,.276,0),1.47,.39,.67)
    // The shoulder roll and zip.
    rod(color,...at(0,.38,0),.249,1.456,.333,0,0,Math.PI*.5)
    box(binding,...at(0,.604,0),1.4,.025,.04)
    for(const i of [-1,1]){
      box(binding,...at(.71*i,.256,0),.055,.377,.672)
      box(web,...at(.37*i,.27,0),.088,.462,.698)
      rod(web,...at(.37*i,.38,0),.264,.09,.351,0,0,Math.PI*.5)
      box(web,...at(.246*i,.623,.047),.39,.048,.044,0,0,-.4*sign*i)
    }
    box(web,...at(0,.701,.047),.26,.058,.06)
    // The blade on the turf and the cloth-wound handle.
    const bat=(offset,h,d,c)=>box(c,...at(offset,.051,.49),d,.078,h,0,0,0)
    bat(-.14,.188,1.03,0xecc28a)
    bat(-.27,.186,.025,0x975746)
    bat(-.11,.189,.14,0x274a5f)
    bat(.285,.186,.095,0xe7ab6c)
    rod(binding,...at(.595,.062,.49),.042,.55,.042,0,0,Math.PI*.5)
    // Dented aluminium flask.
    rod(0x84a49d,...at(-.986,.209,.22),.112,.406,.112)
    rod(0xcdd2bd,...at(-.986,.415,.22),.104,.056,.104)
    rod(web,...at(-.986,.468,.22),.076,.062,.076)
  }
  kit(-6.15,5.85,0x204759,0xe9b546,-1)
  kit(5.6,-12.4,0x882d31,0xe3d6a8,1)
  function cone(x,z,count){
    const y=terrain.base(x,z)
    shade(x,z,.44,.46,.63)
    for(let j=0;j<count;j++){
      const h=y+.049*j
      rod(j%2?0xffae28:0xfb5825,x,h+.029,z,.22,.044,.22)
      if(j===count-1){
        rod(0xff6526,x,h+.088,z,.15,.096,.15)
        rod(0xffb130,x,h+.154,z,.106,.065,.106)
        rod(0x612517,x,h+.185,z,.06,.01,.06)
      }
    }
  }
  for(const s of [-1,1]){
    cone(home+s*4.66,15.1,1)
    cone(home+s*4.6,-15.12,1)
    cone(home+s*4.58,s*7.81,3)
  }
  // Crumbled clay and short scraps of grass outside the crease.
  for(let i=0;i<96;i++){
    const s=i%2?-1:1,z=Math.sin(i*3.83)*17.75,x=home+s*(3.9+.18*Math.cos(i*3.14573))
    oval(i%5?0xb58b57:0xbfbb67,x,terrain.base(x,z)+.008,z,.03,.012,.082,i*.91)
  }
}

// Run inside the source scene before it bakes its static roots and walk grid.
// This hook belongs only to the Unity exporters. The legacy game stays frozen.
export const courtyardHooks=[
  ["import {benchSites,blocks","import {centre as napSite,benchSites,blocks"],
  // Keep both ends of the lawn on one sightline from a portrait screen.
  // Slide the first bench along its own path, keeping every seat playable.
  ['for(const site of benchSites)bench(site)',
   'for(const site of benchSites)bench(site===benchSites[0]?{...site,z:site.z-3.6}:site)'],
  ['  inch.finish();rod.finish();sprig.finish();lamps.finish()',
  '  ;('+catnap.toString()+')(T,scene,napSite,terrain,sprig,randomSeed(264))\n  ;('+practice.toString()+')(terrain,inch,rod,sprig,ao,PLAN)\n  ;('+plantCourts.toString()+')('+JSON.stringify(courts)+',terrain,inch,rod,sprig,ao,beds,randomSeed(762))\n  inch.finish();rod.finish();sprig.finish();lamps.finish()']]
export async function courtWorld(route){
  const response=await route.fetch()
  let body=await response.text()
  for(const [before,after] of courtyardHooks){
    if(body.split(before).length!==2)throw Error('Campus courtyard hook missing: '+before)
    body=body.replace(before,after)
  }
  return route.fulfill({response,body})
}

export function routeGround(route,origin){
  const request=new URL(route.request().url())
  if(request.origin!==origin)return route.abort()
  if(request.pathname==='/src/world.js')return courtWorld(route)
  if(request.pathname==='/__campus_ground')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Campus ground</title>'})
  return route.continue()
}

// Check the serialized collision records themselves. A route firing is no
// guarantee that the garden and cricket props made it into the world.
export function verifyCourtSolids(boxes){
  const expected=[...courts,[46*PLAN+6.15,5.85,1.57,.69],[46*PLAN-5.6,-12.4,1.57,.69]]
  for(const [ux,z,w,d,h] of expected){
    const hits=boxes.filter(({bounds:[x,y,left,right,front,back,height]})=>
      x===-ux&&y===z&&Math.abs(right-left-w)<1e-8&&Math.abs(back-front-d)<1e-8&&
      (h===undefined||height===h))
    if(hits.length!==1)throw Error('Expected one courtyard or cricket collider at '+ux+'/'+z)
  }
}
