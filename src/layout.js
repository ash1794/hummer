// The same hand-laid streets drive the 3D ground, player map and route guidance.
// X points east. The north edge of the campus has negative Z.
export const blocks = [
  // facade,     x,   z, width, depth, height, quarter turns, map label
  ['academic', -7, 89, 41, 16, 16, 2, 'Atrium'],
  ['residence',-46,89,26,15,11,2,'Admin'],
  ['dining',42,81,37,15,10,2,'Mess'],
  ['ac02',17,26,47,15,14,-1,'AC 02'],
  ['ac02',17,-13,23,15,15,-1,'AC 03'],
  ['library',-3,-51,40,18,20,0,'Library'],
  ['sports',-4,-94,38,22,13,0,'Sports'],
  ['residence',-47,-49,24,12,12,0,'FH 1'],
  ['residence',-49,-31,24,11,12,0,'FH 2'],
  ...[42,11,-21,-54,-91].map((z,i)=>['residence',52,z,i===4?29:23,18,19+(i%3)*2,-1,'RH '+(i+1)])
]
export const limit = {west:-75,east:74,north:-121,south:111}
export const streets = [
  [-69,-117,68,-117,6], [68,-117,68,103,6], [68,103,-69,103,6], [-69,103,-69,-117,6],
  [-69,60,68,60,5.6], [-69,-58,-25,-58,3.5], [-25,-68,68,-68,4.5], [33,103,33,89,5], [33,74,33,-73,5],
  [-7,97,-7,103,5.5],[-10,81,-10,13,4.5],[-10,-13,-10,-43,4.5],[-60,72,68,72,3.5],
  [-46,72,-46,17,3],[-69,17,8,17,3.5],[5,60,5,-43,3.2],
  [-25,60,-25,-68,3],[-69,-20,6,-20,3.5],[-25,-30,68,-30,3.6],
  [-25,-37,17,-37,4], [-69,-39,-25,-39,2.8],[-25,17,5,48,2.6],
  [-25,48,5,17,2.6],[5,-1,68,-1,3],[25,26,68,26,2.8],
  [-24,-117,-24,-68,3.5],[19,-117,19,-30,4], [39,-117,39,-68,3],
  [-31,72,-31,103,3.5],[19,72,19,103,4],[-4,-68,-4,-84,4],
  [68,103,76,103,6],[68,-112,76,-112,5.5]
]
export const spawn = {x:-10,z:46,angle:0}
export const centre = {x:-10,z:0,name:'Amphitheatre'}
export const cats = [
  {name:'Chai', variant:1, x:-10, z:58, area:'Mess Lawns', action:'meow', ask:'Meow hello to Chai', reply:'Chai heard you from two lawns away.', detail:'Knows the sound of every lunch bell.'},
  {name:'Toofan', variant:4, x:-51, z:33, area:'Dhaba', action:'purr', ask:'Purr beside Toofan', reply:'Even Toofan slows down for a purr.', detail:'Holds office hours under the Dhaba tables.'},
  {name:'Nimbu', variant:3, x:-46, z:1, area:'Sunken Field', action:'pounce', ask:'Pounce with Nimbu', reply:'Nimbu declares it a tie.', detail:'Once took a catch at silly mid-on.'},
  {name:'Footnote', variant:2, x:-6, z:-38, area:'HDFC Library', action:'nap', ask:'Nap beside Footnote', reply:'Two more pages, said nobody.', detail:'Sleeps through finals. Still on the dean’s list.'},
  {name:'Miso', variant:5, x:38, z:12, area:'Residence Hall 2', action:'roll', ask:'Roll over with Miso', reply:'The pavement is exactly the right temperature.', detail:'Always first to find a patch of sun.'}
]
export const actions={
  meow:{key:'E',label:'Meow',duration:1.05},
  purr:{key:'P',label:'Purr',duration:4.3},
  pounce:{key:'F',label:'Pounce',duration:.56},
  nap:{key:'Z',label:'Nap',duration:Infinity},
  roll:{key:'R',label:'Roll',duration:2.4},
  groom:{key:'G',label:'Groom',duration:3.4},
  stretch:{key:'T',label:'Stretch',duration:2.2},
  sit:{key:'C',label:'Sit',duration:Infinity},
  loaf:{key:'L',label:'Loaf',duration:Infinity}
}
export const flutterSpots = [
  [-10,51],[-18,61],[-29,59],[-43,55],[-48,40],[-44,20],[-46,9],[-44,-12],[-29,-20],[-18,-28],[-9,-33],[4,-32],[27,-30],[32,-15],[35,1],[36,19],[31,31],[29,54],[6,57],[2,42],[-13,29],[-8,19],
  [-41,-76],[-55,-93],[24,-70],[-7,86],[59,101],[41,-69],[-54,68],[-30,42]
]
export const landmarks=[[-10,0,'Amphitheatre'],[-46,1,'Sunken Field'],[-52,33,'Dhaba'],[-36,38,'Basketball Court'],[-9,55,'Mess Lawns'],[-47,-86,'Football Field'],[28,-92,'Swimming Pool'],[70,103,'Gate 1'],[69,-112,'Gate 2'],[0,-19,'Library Lawns'],[-10,31,'The Crossroads'],[-12,77,'Atrium'],[13,18,'Academic Block 2'],[13,-14,'Academic Block 3'],[-6,-39,'HDFC Library'],[-4,-79,'Sports Complex'],[-42,77,'Admin Block'],[-37,-33,'Faculty Housing'],[-37,-48,'Faculty Housing'],[43,69,'Dining Hall'],...[42,11,-21,-54,-91].map((z,i)=>[40,z,'Residence Hall '+(i+1)])]
export function getArea(x,z) {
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

