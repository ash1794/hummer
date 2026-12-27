import {PLAN,mapPoint,fromMetres} from './scale.js'
import {placement,readingSite} from './campus-props.js'

// The same hand-laid streets drive the 3D ground, player map and route guidance.
// X points east. The north edge of the campus has negative Z.
const hallZ = [46,11,-25,-56,-90]
export const planBlocks = [
  // facade,     x,   z, width, depth, height, quarter turns, map label, optional parent façade
  ['residence',-42,89,29,15,13,2,'Admin'],
  ['academic',-7,89,41,16,16,2,'Atrium'],
  ['ac02',24,89,21,16,14,2,'AC 01'],
  ['commons',47,89,18,16,13,2,'Commons'],
  ['dining',32,67,46,10,14,2,'Mess'],
  ['ac02',17,26,47,15,14,-1,'AC 02'],
  ['wing',29,26,9,15,13,0,'','AC 02'],
  ['ac02',21.5,-23,31,11,15,-1,'AC 03'],
  ['library',-3,-51,40,18,20,0,'Library'],
  ['ac04',-17.5,-30.5,18,10,18,1,'AC 04'],
  ['sports',-4,-94,38,22,13,0,'Sports'],
  ['residence',-49,-50,24,12,14,0,'FH 1'],
  ['residence',-47,-28,25,14,26,0,'FH 2'],
  // Halls 1 and 2 return towards AC 02. Halls 3 and 4 frame west-facing courts.
  ...hallZ.flatMap((z,i)=>{
    const h=19+(i%3)*2
    if(i===4)return [['residence',49,z,20,20,h,-1,'RH 5']]
    const ends=i===0?[1]:i===1?[-1]:[-1,1]
    return [
      ['residence',51,z,23,18,h,-1,'RH '+(i+1)],
      ...ends.map(side=>['wing',38.5,z+side*8.75,8,5.5,h-2,side>0?2:0,'','RH '+(i+1)])
    ]
  })
]
export const planLimit = {west:-75,east:74,north:-121,south:111}
export const limit=Object.fromEntries(Object.entries(planLimit).map(([side,v])=>[side,v*PLAN]))
export const blocks=planBlocks.map(([kind,x,z,w,d,h,turn,...names])=>
  [kind,x*PLAN,z*PLAN,w*PLAN,d*PLAN,h*1.5,turn,...names])

// The street endpoints use plan coordinates. The last number is the paved
// width in simulation units, so walkways and roads can be sized independently.
const streetLines=[
  [-69,-117,68,-117,11], [68,-117,68,103,11], [68,103,-69,103,11], [-69,103,-69,-117,11],
  [68,102,76,102,11.5],[68,-112,76,-112,11],
  // The front court leads through the Atrium to Mess Lawns and the central path.
  [-7,97,-7,103,9.5],[-7,81,-7,72,9.5],[-7,72,-10,60,8],[-10,60,-10,13,8],
  [-69,76,68,76,8.5],[-61,76,-61,103,6.4],[60,60,60,103,6.8],
  [-42,76,-42,81.5,7],[18,76,18,81,6],[24,76,24,81,7.6],[47,76,47,81,7.5],
  [-69,59.5,68,59.5,9],[32,59.5,32,62,8.5],
  [-46,76,-46,17,6.2],[-69,17,5,17,6.8],[5,76,5,-37,6.4],[5,26,9.5,26,7.4],
  [-25,76,-25,-71,6.2],[-69,-18,12,-18,6.7],[-25,26,-10,26,5.4],
  // Keep the walk through AC 02 straight under the building. Turn only
  // once outside, where the lane from RH 1 meets the returning wing.
  [-10,38.5,25,38.5,5.4],[25,38.5,31,39,5.4],
  // Library steps, the AC 04 return and the lane beside the faculty residences.
  [-10,-13,-10,-37,8],[-10,-30.5,-12.5,-30.5,6.4],[-10,-37,12,-37,6.8],
  [-28,-40.6,-3,-40.6,5.2],[-10,-37,-10,-40.6,6.4],
  [-3,-37,-3,-42,8.7],[12,-37,12,-4,6.7],[12,-23,16,-23,7.2],
  [-69,-39,-25,-39,6],[-49,-39,-49,-44,6.4],[-47,-18,-47,-21,6.4],
  [-69,-58.5,-25,-58.5,5.4],[-25,-71,68,-71,8.4],
  // The residence lane bends around the projecting east wing of AC 02.
  [5,-4,68,-4,7],[31,-71,31,13,8.5],[31,13,37.5,17,7.4],
  [37.5,17,37.5,35,7.4],[37.5,35,31,39,7.4],[31,39,31,59.5,8.5],
  ...hallZ.map((z,i)=>[i===4?37.5:31,z,i===4?39:42,z,6.4]),
  [37.5,26,68,26,5.6],[-25,-117,-25,-71,6.4],[19,-117,19,-40.2,6.6],
  [19,-40.2,31,-40.2,5.4],[37.5,-117,37.5,-71,5.6],[-4,-71,-4,-83,8]
]
export const planStreets=streetLines.map(([x,z,u,v,w])=>[x,z,u,v,w/PLAN])
export const streets=streetLines.map(([x,z,u,v,w])=>[x*PLAN,z*PLAN,u*PLAN,v*PLAN,w])

// Playing surfaces include the run-off or deck. Each game space has one
// shared footprint for the field markings, collision model and map.
const surface=(x,z,w,d,y)=>({...mapPoint(x,z),w,d,y})
export const surfaces={
  basketball:surface(-34,37,28,50,.064),
  volleyball:surface(-19.18,36.3,17,32,.14),
  football:surface(-47,-87,fromMetres(66),fromMetres(92),.055),
  pool:{...surface(29,-92,fromMetres(23),fromMetres(27),.14),
    waterW:fromMetres(21),waterD:fromMetres(25),deck:fromMetres(.14)},
  cricket:surface(-46,0,36*PLAN,34*PLAN,-2),
  food:{...surface(-58,38.5,16*PLAN,31*PLAN,.032),eaves:8.35}
}
export const planSurfaces=Object.fromEntries(Object.entries(surfaces).map(([name,{x,z,w,d,y}])=>
  [name,{x:x/PLAN,z:z/PLAN,w:w/PLAN,d:d/PLAN,y}]))

// A short walk to Chai. Preserve the old save coordinates when continuing.
export const spawn = {...mapPoint(-10,54.35),angle:0}
export const centre = {...mapPoint(-10,0),name:'Amphitheatre'}
// Bench sites use plan coordinates and quarter turns. The facing pair
// on Central Pathway shares one frame with its steel hoops and paving.
export const benchSites=[
  [-15,56,1],[-5,47,-1],[-14,38,1],[-5,29,-1],[-14,14.7,2],
  [-18,69,2],[-2,69,2],[-22.5,10.5,1],[-22.5,-10.5,1],[-29,-9,-1],[-35,19.6,0],[-56,56,2],
  [-2,-27,0],[-1.8,-31.5,2],[8.5,-33,0],[24,-74,2],[37,-10.7,-1],[36,7,-1],[28,15,1],
  [36,49.4,-1],[36,-59.3,1],[27,-46,1],[-64,56,2],[-22,-76,1]
].map(([x,z,turn])=>placement(x*PLAN,z*PLAN,turn*Math.PI/2))
export const hoopSite=placement(-5*PLAN,38.5*PLAN)

// A small raised reading shelf in the green strip between the Library
// walks. The map pin follows the open face. Keep the original 1.09
// plan-unit offset for the approach from the path.
export const readingLedge=readingSite(placement(-6*PLAN,-38.87*PLAN),1.09*PLAN)
export const cats = [
  {name:'Chai', variant:1, x:-10, z:58, area:'Mess Lawns', action:'meow', ask:'Meow hello to Chai', reply:'Chai heard you from two lawns away.', detail:'Saves you a patch of winter sun on Mess Lawns.'},
  {name:'Toofan', variant:4, x:-51, z:45.5, area:'Dhaba', action:'purr', ask:'Purr beside Toofan', reply:'Toofan picked you.', detail:'Someone calls “Toofan!” Three cats turn. This one doesn’t.'},
  {name:'Nimbu', variant:3, x:-46, z:1, area:'Sunken Field', action:'pounce', ask:'Pounce with Nimbu', reply:'Nimbu declares it a tie.', detail:'Once took a catch at silly mid-on.'},
  {name:'Footnote', variant:2, ledge:readingLedge, area:'HDFC Library', action:'nap', ask:'Nap beside Footnote', reply:'Two more pages, said nobody.', detail:'Sleeps through finals. Still on the dean’s list.'},
  {name:'Miso', variant:5, x:38, z:12, area:'Residence Hall 2', action:'roll', ask:'Lounge with Miso', reply:'The pavement is exactly the right temperature.', detail:'Always first to find a patch of sun.'}
].map(cat=>({...cat,...(cat.ledge?.approach??mapPoint(cat.x,cat.z))}))
// Existing layout consumers can continue to import actions from here.
export {actions} from './actions.js'
export const flutterSpots = [
  [-10,51],[-18,61],[-29,59],[-44,55],[-48,40],[-44,20],[-46,9],[-44,-12],[-29,-20],[-9,-25],[-9,-33],[4,-32],[30,-30],[32,-15],[32,1],[36,19],[37,31],[29,54],[6,57],[2,42],[-13,29],[-8,19],
  [-41,-76],[-55,-93],[24,-70],[-7,86],[59,101],[41,-69],[-55.5,68.5],[-30,42]
].map(([x,z])=>[x*PLAN,z*PLAN])
export const landmarks=[
  [-10,0,'Amphitheatre'],[-46,1,'Sunken Field'],[-54,45.5,'Dhaba'],[-54,31.6,'Dosai'],
  [-34,37,'Basketball Court'],[-19.18,36.3,'Volleyball Court'],[-9,58,'Mess Lawns'],[-47,-87,'Football Field'],[29,-92,'Swimming Pool'],
  [70,102,'Gate 1'],[69,-112,'Gate 2'],[0,-21,'Library Lawns'],[-10,31,'Central Pathway'],
  [-7,86,'Atrium'],[-8,101,'Flagpole'],[24,80,'Academic Block 1'],[47,80,'Student Commons'],
  [10,26,'Academic Block 2'],[16,-23,'Academic Block 3'],[-12,-30.5,'Academic Block 4'],
  [-3,-40,'HDFC Library'],[-4,-79,'Sports Complex'],[-42,80,'Admin Block'],
  [-47,-21,'Faculty Housing 2'],[-49,-43,'Faculty Housing 1'],[32,61,'Dining Hall'],
  ...hallZ.map((z,i)=>[i===4?39:40,z,'Residence Hall '+(i+1)])
].map(([x,z,name])=>[x*PLAN,z*PLAN,name])
// Distance from the centre as a fraction of the elliptical rim. The bank
// is part of the field even where a building is closer than its centre.
export function fieldRadius(x,z){
  const field=surfaces.cricket
  return Math.hypot((x-field.x)*2/field.w,(z-field.z)*2/field.d)
}
export function getArea(x,z) {
  if(fieldRadius(x,z)<=1)return 'Sunken Field'
  let nearest=Infinity, name=''
  for(const [xx,zz,label] of landmarks) {
    const d=(x-xx)**2+(z-zz)**2
    if(d<nearest){nearest=d;name=label}
  }
  return name
}
export const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
export const toward=(from,to,speed,dt)=>from+(to-from)*(1-Math.exp(-speed*dt))
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
export function randomSeed(seed=245) {
  return () => {seed=(seed*16807)%2147483647; return seed/2147483647}
}

