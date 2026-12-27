import './journal.css'
import {planBlocks,planStreets,planSurfaces,cats,centre,flutterSpots,getArea,randomSeed,clamp} from './layout.js'
import {PLAN,metres} from './scale.js'
import {icon} from './icons.js'
import {destinations} from './doors.js'
import {explorationTarget} from './progress.js'

const view = '-87 -130 174 250'
const toPlan=point=>({...point,x:point.x/PLAN,z:point.z/PLAN})
const keyOf = p=>p.type+'-'+p.index
const safe = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const fmt = n=>Math.round(n*100)/100
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
const svg=(box,body,cls='')=>`<svg class="${cls}" viewBox="${box}" aria-hidden="true" focusable="false" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`

// Miniature cut-paper portraits, in the coat and eye colours of the five cats.
const palettes=[
  null,
  ['#a8bbce','#667995','#394657','#fff8e8','#ffbd45'],
  ['#454254','#302d3d','#282434','#fff9ed','#99db89'],
  ['#ffe7b2','#f6bf72','#d88840','#fffdf4','#6fc9e8'],
  ['#797f84','#565962','#1e1f24','#cbc7b8','#c1da76'],
  ['#f4d7b7','#b97f61','#674240','#fff9ec','#81ddf3']
]
function portrait(v) {
  const [base,shade,stripe,cream,iris]=palettes[v]
  const face='M11 34Q7 16 9 9Q10 4 15 6Q26 10 34 18Q48 13 62 18Q72 9 81 6Q87 4 87 12Q88 22 85 34Q91 43 90 51L94 57L88 58L91 63L84 64Q78 78 48 79Q18 78 12 64L5 63L8 58L2 57L6 51Q5 42 11 34Z'
  const dark='#263038'
  const pointed=v===5, sleepy=v===2
  const side=s=>`<g transform="translate(${s>0?0:96} 0) scale(${s} 1)">
    <path d="M11 33Q9 14 12 8Q22 10 34 20L25 22L20 28Z" fill="${pointed?stripe:shade}"/>
    <path d="M15 29L14 13Q20 15 27 21L22 23L21 26Z" fill="#ed8f91"/>
    <path d="M16 25L19 21L21 25L24 23L20 29Z" fill="#ffd8b9"/>
    <path d="M10 40Q15 35 23 38L15 42L21 45Q14 45 9 49" fill="${stripe}"/>
    <path d="M32 20Q39 22 40 34Q35 33 32 20" fill="${stripe}"/>
    ${v===4?'<path d="M25 24Q32 26 34 33Q27 32 25 24" fill="#28272c"/>':''}
    ${pointed?'<path d="M47 42Q36 28 23 34Q12 40 20 55L33 63L48 60Z" fill="#674240"/>':''}
    <path d="M15 59Q27 60 36 53Q45 50 48 ${v===2?27:40}V76Q27 75 15 59" fill="${cream}"/>
    ${sleepy || (pointed && s<0)
      ?`<path d="M21 47Q29 ${sleepy?55:37} 38 46" stroke="${sleepy || pointed?'#ffe9bf':dark}" stroke-width="3.7" fill="none"/>`
      :`<ellipse cx="30" cy="46" rx="8.6" ry="${v===4?7:9}" fill="${iris}" stroke="#20282a" stroke-width="2.2"/>
        <ellipse cx="${30+(v===3?1.2:-.65)*s}" cy="45" rx="5.8" ry="${v===4?6:7.6}" fill="#16242a"/>
        <circle cx="27.5" cy="42.2" r="2.5" fill="white"/><circle cx="33" cy="46.8" r="1" fill="#fffdd8"/>`}
    <path d="M18 55L24 56" stroke="#ec7e77" stroke-width="3.6" opacity=".72"/>
    <path d="M8 55L21 58M6 63L21 61" stroke="#544035" stroke-width="1.45"/>
  </g>`
  return svg('-3 0 102 86',`
    <path d="${face}" fill="${shade}" stroke="#fffaf0" stroke-width="8"/>
    <path d="${face}" fill="${shade}" stroke="#263037" stroke-width="3.1"/>
    <path d="M10 50Q7 27 37 19Q67 12 82 35L87 49Q80 73 48 75Q17 73 10 50" fill="${base}"/>
    ${side(1)}${side(-1)}
    <path d="M44 18Q48 16 52 18L49 28Q48 33 46 28Z" fill="${stripe}"/>
    <path d="M39 52Q48 46 57 52Q64 56 59 63Q54 69 48 65Q42 69 37 63Q32 56 39 52" fill="${cream}"/>
    ${v===1||v===3?'<path d="M42 62Q48 59 54 62Q54 71 48 71Q42 71 42 62" fill="#e98283" stroke="#4c3031" stroke-width="2"/>':''}
    <path d="M38 60Q43 65 48 59Q53 65 58 60M48 59V56" fill="none" stroke="#402e32" stroke-width="2.35"/>
    <path d="M43 54Q43 51 48 52Q53 51 53 54L49 58H47Z" fill="#e47a78" stroke="#522f2e" stroke-width="1.5"/>
    <path d="${face}" fill="none" stroke="${dark}" stroke-width="2.5"/>
  `,'j-face')
}

const butterfly=svg('0 0 58 50',repeat(2,i=>`<g transform="translate(${58*i} 0) scale(${1-2*i} 1)">
  <path d="M29 29Q27 14 10 5Q2 1 3 12Q3 23 12 28Q4 36 11 45Q23 53 29 32Z" fill="#ff9a29" stroke="#163337" stroke-width="4"/>
  <path d="M9 10L23 24M10 17L23 25M14 28L26 29L15 38M19 40L26 31" stroke="#8d3d23" stroke-width="1.7" fill="none"/>
  <path d="M4 11L6 17M10 39L13 43" stroke="white" stroke-dasharray=".15 4.6" stroke-width="2.3"/>
</g>`)+'<path d="M29 27Q29 14 23 10M29 27Q30 15 35 10" stroke="#183339" stroke-width="2.2" fill="none"/><path d="M29 22V38" stroke="#183339" stroke-width="5"/>','j-wing')
const flag = svg('0 0 50 50',`<path d="M7 44L18 18L29 32L36 23L47 44Z" fill="#6abb96" stroke="#163639" stroke-width="3.4"/>
  <path d="M18 24V5" stroke="#163639" stroke-width="4"/>
  <path d="M18 4Q24 1 31 5L43 7L37 12L40 18Q30 18 26 15L18 16Z" fill="#ed6240" stroke="#163639" stroke-width="3.2"/>
  <path d="M18 24L13 35L19 31L25 34Z" fill="#ffffdf"/>`,'j-flag')
const sunset = svg('0 0 60 54',`<g fill="none" stroke="#813a26" stroke-width="3.3">
  <path d="M30 4V10M4 31H9M10 13L15 18M50 13L45 18M51 31H56"/>
  <path d="M13 34A17 17 0 1 1 47 34Z" fill="#ffc846"/>
  <path d="M7 34H53M13 41H47M22 48H38"/></g>`,'j-sun')

// Tiny enamel door signs. The offsets only move the printed signs, with
// leader lines running back to the actual entrances on the shared plan.
const roomSigns={
  library:['HDFC Library',0,-9,'#305f63','M12 17q7-2 13 2 6-4 13-2v17q-7-2-13 2-6-4-13-2zM25 19v17'],
  dining:['Dining Hall',5,-16,'#a4482e','M13 14v8q4 7 9 0v-8m-4.5 0v23M34 37V14q-6 4-6 13h6'],
  lecture:['Lecture 1',8,-16,'#346952','M11 16h28v18H11zM19 34l-3 5m15-5 3 5M16 22h13m-13 6h7'],
  auditorium:['Auditorium',3,15,'#963c37','M11 16h28v21H11zM23 17q0 8-9 12l5 7m8-19q0 8 9 12l-5 7'],
  commons:['Shanghvi',-24,-9,'#445472','M12 17h24v7H12zm2 7h25v7H14zm-3 7h24v7H11zm6-14v7m17 0v7m-18 0v7'],
  student:['Commons',17,-3,'#80502f','M14 25v-5q0-4 4-4h14q4 0 4 4v5M16 35v3m18-3v3M11 34h28v-8q-4-4-7 0v3H18v-3q-3-4-7 0z']
}
function roomStamp(slug){
  const [,,,color,path]=roomSigns[slug]
  return svg('0 0 50 50',`<path d="M5 45V23a20 20 0 0 1 40 0v22Z" fill="${color}" stroke="#fff4d6" stroke-width="4"/>
    <path d="${path}" stroke="#fff5d5" stroke-width="3.4" fill="none"/>
    <path d="M4 46h42" stroke="#edaa4e" stroke-width="4"/>`,'j-enamel')
}
const stem=svg('0 0 112 49',`
  <path d="M6 34Q33 45 69 17Q91 6 108 11" fill="none" stroke="#466342" stroke-width="2.6"/>
  <path d="M22 37Q13 23 1 22Q4 36 22 37M28 36Q15 45 9 44Q24 51 31 36M36 35Q33 20 19 18Q18 29 36 35M39 35Q50 48 61 42Q50 32 39 35M51 29Q50 12 39 8Q36 19 51 29M75 15Q90 21 96 34Q79 32 75 15M91 10Q101 4 109 7Q102 14 91 10" fill="#427951"/>
  <path d="M45 34Q61 30 71 36Q59 45 45 34M84 12Q91 -1 104 2Q94 11 84 12" fill="#91af42"/>
  ${repeat(5,i=>`<path transform="rotate(${72*i} 67 18)" d="M67 20Q56 13 60 6Q70 -1 74 10Q74 14 67 20" fill="${i%2?'#ee5534':'#ff7638'}" stroke="#bc3924" stroke-width="1"/>`)}
  <circle cx="67" cy="18" r="5.5" fill="#ffdc66"/><path d="M69 19Q78 10 80 5M65 17Q64 6 59 2" fill="none" stroke="#9d4324" stroke-width="1.1"/>
`,'j-stem')

// The paper, streets, roofs and tree stamps stay fixed while the marker
// layer changes. Each plan unit maps to one SVG unit, and north is up.
let artwork, roofNames, roomRoofs
const label=(x,z,text,size=5.3)=>`<text x="${x}" y="${z}" fill="#243c32" stroke="#fff4d3" stroke-width="1.25" text-anchor="middle" paint-order="stroke" font-size="${size}">${text}</text>`
function campusMap() {
  if(artwork)return artwork
  const rng=randomSeed(491)
  const tree=(x,z,size,tone=0)=>`<use href="#j-tree-${tone}" transform="translate(${fmt(x)} ${fmt(z)}) scale(${fmt(size)})"/>`
  const treeDefs=[['#46865a','#7baa4b','#bad564'],['#176b56','#40914d','#8ec14a'],['#ae492a','#ed7630','#ffb934'],['#d27368','#f39884','#ffd0a5']].map(([shade,base,top],i)=>`<g id="j-tree-${i}">
    <ellipse cx=".31" cy=".52" rx="1.11" ry=".77" fill="#274a35" opacity=".23"/>
    <path d="M-.9 .22Q-1.3 -.23 -.85 -.52Q-.68 -.95 -.29 -.85Q.08 -1.26 .48 -.89Q1 -.89 .9 -.42Q1.35 -.07 .94 .4Q.85 .94 .38 .84Q-.08 1.27 -.38 .87Q-.9 .92 -.9 .22" fill="${shade}"/>
    <circle cx="-.46" cy="-.16" r=".62" fill="${base}"/><circle cx=".26" cy="-.37" r=".66" fill="${base}"/>
    <circle cx=".29" cy=".14" r=".54" fill="${base}"/>
    <circle cx="-.23" cy="-.49" r=".44" fill="${top}"/><circle cx=".35" cy="-.55" r=".26" fill="${top}"/><circle cx="-.52" cy=".11" r=".2" fill="${top}"/>
  </g>`).join('')
  const roofs=[],names=[],otherNames=[]
  const doors=new Set(destinations.map(p=>p.building))
  for(const [kind,x,z,w,d,h,turn,name] of planBlocks) {
    const width=turn%2?d:w, depth=turn%2?w:d, a=width/2,b=depth/2
    const brick=kind==='sports'?'#5e9283':kind==='library'?'#cf6639':'#db8852'
    const shadow=kind==='sports'?'#34645e':'#934635'
    const span=fmt(width-2)
    roofs.push(`<g transform="translate(${x} ${z})">
      <rect x="${-a+1.2}" y="${-b+1.2}" width="${width+.9}" height="${depth+1.6}" rx="1.5" fill="#4c492e" opacity=".22"/>
      <rect x="${-a}" y="${-b-1.5}" width="${width}" height="${depth+2.7}" rx=".85" stroke="${shadow}" stroke-width=".65" fill="${shadow}"/>
      <path d="M${1-a} ${b-.4}h${span}" stroke="#ffb767" stroke-linecap="butt" stroke-width="2.7" stroke-dasharray="1.06 2.18"/>
      <rect x="${-a}" y="${-b-1.6}" width="${width}" height="${depth-.25}" rx=".7" fill="${brick}" stroke="${shadow}" stroke-width=".62"/>
      <path d="M${1.2-a} ${b-3}V${-.4-b}h${width-2.3}" stroke="#ffe0a0" stroke-width="1.18" fill="none"/>
      <rect x="${2.1-a}" y="${.55-b}" width="${width-4.2}" height="${depth-4.5}" rx=".8" fill="${kind==='sports'?'#9bc2a4':'#fbb573'}"/>
      <path d="M${2.8-a} ${1-b}h${width-5.6}M${2.8-a} ${b-4}h${width-5.6}" stroke="${shadow}" stroke-width=".64" opacity=".6"/>
      ${kind==='library'||kind==='academic'?'<path d="M-6 '+(b-1)+'h12v2H-6Z" fill="#ecc17e" stroke="#b05b3c" stroke-width=".6"/>':''}
    </g>`)
    if(!name)continue
    if(name==='AC 04'||name==='AC 03'){
      names.push(`<g transform="translate(${x} ${z}) rotate(-90)">${label(0,1.5,name,4.66)}</g>`)
    }else{
      const size=kind==='commons'?4.3:turn%2===0?5.36:4.66
      names.push(label(x,z+(kind==='academic'?4.4:.95),name,size))
    }
    if(!doors.has(name)&&name!=='Atrium'&&!name.startsWith('AC '))otherNames.push(names.at(-1))
  }
  for(const [z,n] of [[102,1],[-112,2]]){
    names.push(`<rect x="65" y="${z-3.8}" width="17" height="7.6" rx="2" fill="#fff5d8" stroke="#ab7852" stroke-width=".5"/>`)
    names.push(label(73.5,z+1.46,'Gate '+n,4.35))
  }
  roofNames=names.join('')
  roomRoofs=otherNames.join('')
  const trees=[]
  for(let i=0;i<255;i++){
    const x=rng()*232-116,z=rng()*288-149
    if(Math.abs(x)<78 && z>-123 && z<114)continue
    trees.push(tree(x,z,3.8+rng()*6.6,rng()<.14?2:i%2))
  }
  for(let i=0;i<44;i++) {
    const z=-111+i*4.86
    trees.push(tree(-74.5,z+rng(),1.5+rng()*1.3,i%7?i%2:2))
    trees.push(tree(74.1,z+rng(),1.4+rng()*1.2,i%8?i%2:2))
  }
  for(const [x,z,count,dx,dz] of [
    [63,-109,41,0,5.2],[38,-59,3,0,5.2],[38,-29,3,0,5.2],[-63,-57,6,0,5.6],
    [-63,65,14,5.26,0],[-60,99,22,5.35,0],[-19,77,5,5.6,0],
    [-15,21,5,0,5],[-4,20,8,0,5],[-6,-32,4,0,5.2],[1,-32,5,0,4.7],
    [-26,-63,10,5.15,0],[-64,12,8,5.2,0],[-61,-15,7,4.7,0],
    [-20,-73,7,5,0],[-63,-111,7,5,0],[28,39,4,0,5],[-28,-54,5,0,5]
  ])for(let i=0;i<count;i++){
    const r=rng()
    trees.push(tree(x+dx*i+rng()*1.5-.75,z+dz*i+1.1*rng()-.55,1.6+rng()*1.48,r<.17?2:r<.25?3:i%2))
  }
  const roads=['#d1a768','#ffe3ae','#fff2cf'].map((color,i)=>`<g stroke="${color}" stroke-linecap="square" fill="none">
      ${planStreets.map(([x,z,u,v,w])=>`<path d="M${x} ${z}L${u} ${v}" stroke-width="${fmt(w+[1.4,.62,-.36][i])}"/>`).join('')}
    </g>`).join('')
  // Scale each printed field marking about its original artwork centre.
  const field=(key,cx,cz,w,d)=>{
    const surface=planSurfaces[key]
    return `<g transform="translate(${surface.x} ${surface.z}) scale(${surface.w/w} ${surface.d/d}) translate(${-cx} ${-cz})">`
  }
  artwork=svg(view,`
    <defs>
      ${treeDefs}
      <pattern id="j-grass" width="13" height="11" patternUnits="userSpaceOnUse">
        <path d="M1 5l.5 1 .45-1.8M2.9 5.45L3.5 5M8 9l.7 .8 .44-1.4" stroke="#6d9141" stroke-width=".45" opacity=".46" fill="none"/>
        <path d="M3 9l1 .2M10 3l1 -.16" stroke="#fff9ac" stroke-width=".68"/>
      </pattern>
      <pattern id="j-turf" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 0H6V12H0Z" fill="#609c55" opacity=".36"/></pattern>
    </defs>
    <rect x="-180" y="-175" width="360" height="340" fill="#98b75f"/>
    <rect x="-74" y="-121" width="147" height="231" rx="4" stroke="#70844d" stroke-width="1.7" fill="#b3cc76"/>
    ${repeat(58,()=>`<ellipse cx="${fmt(rng()*130-65)}" cy="${fmt(rng()*212-112)}" rx="${fmt(3+rng()*8)}" ry="${fmt(2+rng()*6)}" fill="${rng()<.6?'#eff59b':'#8cab5d'}" opacity=".34"/>`)}
    <rect x="-89" y="-131" width="180" height="254" fill="url(#j-grass)"/>
    ${roads}
    <g fill="none" stroke="#fff9d6" stroke-width=".7">
      ${field('football',-47,-87,38,52)}
      <rect x="-66" y="-113" width="38" height="52" rx="1.3" fill="#8ebc62"/>
      <rect x="-66" y="-113" width="38" height="52" fill="url(#j-turf)"/>
      <path d="M-66 -87H-28M-57 -113V-104H-37V-113M-57 -61V-70H-37V-61"/>
      <circle cx="-47" cy="-87" r="5.4"/>
      </g>
      ${field('pool',29,-92,13,29)}
      <rect x="22.5" y="-106.5"  width="13" height="29" rx=".7" stroke="#efe3af" stroke-width="2.4" fill="#4dabbb"/>
      <path d="M26 -105V-79M29 -105V-79M32 -105V-79" stroke="#e6f9ee" stroke-width=".68" stroke-dasharray="1.1 1"/>
      <path d="M24 -96q1 -1 2 0t2 0m2 10q1 -1 2 0t2 0" stroke="#ecffff"/>
      </g>
      ${field('cricket',-46,1,36,32)}
      <ellipse cx="-46" cy="1" rx="18"  ry="16" stroke="#7aa452" stroke-width="1.55" fill="#97be5d"/>
      <ellipse cx="-46" cy="1" rx="15" ry="13" opacity=".88"/>
      <rect x="-48" y="-6" width="4" height="13" fill="#e6cb7b"/>
      </g>
      ${field('basketball',-34,37,15,27)}
      <rect x="-41.5" y="23.5"  width="15" height="27" rx=".8" fill="#de8757" stroke="#fff2be" stroke-width="1"/>
      <path d="M-41 37H-27M-38 24v5q4 6 8 0V24M-38 50v-5q4-6 8 0v5"/>
      <circle cx="-34" cy="37" r="2.8"/>
      </g>
      ${field('volleyball',-19.18,36.3,6.94,14.74)}
      <rect x="-22.65" y="28.93"  width="6.94" height="14.74" fill="#509974" stroke="#ce6952" stroke-width=".88"/>
      <path d="M-22 30.4h5.64v11.8H-22ZM-22 34.33h5.64m-5.64 3.94h5.64"/>
      <path d="M-22.5 36.3h6.64" stroke="#304c47" stroke-width="1.03"/>
      </g>
      ${field('food',-58,38,14,28)}
      <rect x="-65" y="24"  width="14" height="28" rx="1.8" fill="#edbd75" stroke="#be8755"/>
      ${repeat(5,i=>`<path d="M-65 ${26+i*5.2}l5 -1.8 6 1.8v4l-6 -1.8 -5 1.8Z" fill="${i%2?'#f9dc92':'#e26333'}" stroke="#bc6935"/>`)}
      </g>
      <circle cx="-10" cy="0" r="12.2"  fill="#d69a5c" stroke="#c68448"/>
      ${repeat(3,i=>`<circle cx="-10" cy="0" r="${7+i*2}" stroke="#fff0c2" stroke-width="1.23"/>`)}
      <circle cx="-10" cy="0" r="5.6" fill="#f7d492"/>
    </g>
    ${roofs.join('')}${trees.join('')}
    <g transform="translate(-74 -118)">
      <circle r="10.7" fill="#fff0bf" stroke="#405839" stroke-width=".95"/>
      <circle r="8.6" fill="none" stroke="#8b8e55" stroke-width=".54" stroke-dasharray="1 1.24"/>
      <path d="M-8 0H8M0 -7V8" fill="none" stroke="#546f53" stroke-width=".8"/>
      <path d="M0 -5.5L-3.5 1L0 7L3.5 1Z" fill="#264744"/><path d="M0 -6.1L-3.5 1L0 0L3.5 1Z" fill="#e34e35"/>
      <text x="0" y="-5.3" font-size="5.8" font-family="'Atkinson',sans-serif" fill="#263a34" stroke="#fff0bf" stroke-width="1.5" paint-order="stroke" text-anchor="middle">N</text>
    </g>`,'j-campus')
  return artwork
}

// Small offsets are only for the artwork. Leader lines tie crowded labels
// (especially the four adjacent sun steps) to their real locations.
function arrange(points,player,rooms) {
  const radius={cat:9.25,perch:6.63,butterfly:5.38,stage:7,room:rooms?9:7.4}
  const stamps=points.map(p=>{
    let u=p.x,v=p.z
    if(rooms&&p.type==='room'){
      const [,dx,dz]=roomSigns[p.slug]
      u+=dx;v+=dz
    }
    if(p.type==='perch') {
      const near=points.filter(q=>q.type==='perch' && distance(p,q)<10)
      if(near.length>1) {
        const x=near.reduce((sum,q)=>sum+q.x,0)/near.length
        const z=near.reduce((sum,q)=>sum+q.z,0)/near.length
        const angle=q=>Math.atan2(q.z-z,q.x-x)
        near.sort((a,b)=>angle(a)-angle(b))
        const step=2*Math.PI/near.length
        const start=near.reduce((sum,q,i)=>sum+angle(q)-i*step,0)/near.length
        const a=start+step*near.indexOf(p)+(near.length===2 ? 1.85 : 0)
        const radius=near.length>2?17:11
        u=x+radius*Math.cos(a); v=z+radius*Math.sin(a)
      }
    }
    return {...p,u,v,anchorX:u,anchorZ:v,r:radius[p.type]}
  })
  const fixed=[{u:player.x,v:player.z,r:rooms?9.8:6.1},{u:-74,v:-118,r:11}]
  for(let k=0;k<32;k++) {
    const all=stamps.concat(fixed)
    for(let i=0;i<stamps.length;i++) {
      const a=stamps[i]
      a.u+=(a.anchorX-a.u)*.035; a.v+=(a.anchorZ-a.v)*.035
      for(let j=i+1;j<all.length;j++) {
        const b=all[j], dx=b.u-a.u, dz=b.v-a.v
        const d=Math.hypot(dx,dz), overlap=a.r+b.r+.93-d
        if(overlap<=0)continue
        const free=j<stamps.length, push=free?overlap/2:overlap
        const x=d>.01?dx*push/d:push,z=d>.01?dz*push/d:0
        a.u-=x; a.v-=z
        if(free) {b.u+=x;b.v+=z}
      }
      a.u=clamp(a.u,-86+a.r,86-a.r)
      a.v=clamp(a.v,-129+a.r,119-a.r)
    }
  }
  return stamps
}
function position(x,z) {
  return `left:${fmt((x+87)/174*100)}%;top:${fmt((z+130)/250*100)}%`
}
function markerArt(p) {
  if(p.type==='cat')return portrait(p.variant)
  if(p.type==='room')return roomStamp(p.slug)
  if(p.type==='stage')return sunset
  if(p.type==='perch')return `<span class="j-post">${p.index+1}</span>`
  return butterfly
}
function dot() {
  return svg('0 0 44 44',`<path d="M22 2L35 25H9Z" fill="#117ba1" stroke="#fffdf5" stroke-width="3"/>
    <circle cx="22" cy="25" r="11" fill="#087eaf" stroke="#fffdf5" stroke-width="3.2"/>
    <circle cx="22" cy="25" r="4" fill="#a2f6ff"/>`,'j-location')
}
function actionButton(p,style,body,label) {
  const tag=p.done?'span':'button'
  const labelText=safe((label||((p.done?'Found ':'Track ')+p.name+' · '+p.area))+(p.visited?' · Visited':''))
  return `<${tag} ${p.done?'':'type="button"'} data-spot="${keyOf(p)}" aria-label="${labelText}" class="j-${p.type} ${p.done?'j-done':''} ${p.visited?'j-visited':''} ${p.current?'j-current':''} ${style}">${body}</${tag}>`
}
function atlas(points,player,route,active,category) {
  const onMap=toPlan(player)
  const rooms=category==='room'
  const stamps=arrange(points.map(toPlan),onMap,rooms)
  const leaders=stamps.map(p=>{
    if(Math.hypot(p.x-p.u,p.z-p.v)<p.r*.88)return ''
    const d=`M${fmt(p.x)} ${fmt(p.z)}L${fmt(p.u)} ${fmt(p.v)}`
    return `<path d="${d}" stroke="#ffefc8" stroke-width="1.9"/><path d="${d}" stroke="#683f30" stroke-width=".96"/>
      <circle cx="${p.x}" cy="${p.z}" r="1.2" fill="#773b29" stroke="#ffedbd" stroke-width=".44"/>`
  }).join('')
  let guide=''
  if(active && route?.length) {
    const path=[player,...route,active].map(q=>fmt(q.x/PLAN)+','+fmt(q.z/PLAN)).join(' ')
    guide=`<polyline points="${path}" stroke="#ffeac2" stroke-width="2.95" opacity=".9"/>
      <polyline points="${path}" stroke="#d44022" stroke-width="1.72" stroke-dasharray="2 3.3" class="j-trail"/>`
  }
  const marks=stamps.map(p=>{
    const above=p.v<p.z&&p.slug!=='commons'
    const caption=rooms?'<span class="j-room-name'+(above?' j-above':'')+'">'+safe(roomSigns[p.slug][0])+'</span>':''
    const tick=p.done||p.visited?'<span class="j-tick">'+icon('check')+'</span>':''
    return `<span class="j-marker" style="${position(p.u,p.v)};width:${fmt(200*p.r/174)}%">
      ${actionButton(p,'j-map-button',markerArt(p)+tick+caption)}
    </span>`
  }).join('')
  const angle=180-player.angle*180/Math.PI
  const map=campusMap(), wings=category==='butterfly'
  const labels=(rooms?roomRoofs:roofNames)+label(-59,wings?29:32,'Dosai',4.8)+
    label(-59,category==='cat'?57:47,'Dhaba',4.8)+
    label(-10,wings?-11:15.8,'Amphitheatre',5.2)+label(-46,wings?1:-8.5,'Sunken Field',5.1)
  return `<div class="j-map" role="group" aria-label="Ashoka University map">
    <div class="j-plot">${map}
      ${svg(view,'<g fill="none">'+guide+leaders+'</g><g font-family="Atkinson,sans-serif" font-weight="780">'+labels+'</g>','j-lines')}
      ${marks}
      <span class="j-player" aria-hidden="true" style="${position(onMap.x,onMap.z)};--facing:${fmt(angle)}deg">${dot()}</span>
    </div>
    <span class="j-paper"></span>
  </div>
  <div class="j-legend">${dot()} You
    ${active&&route?.length?'<span class="j-route-key"><i></i>Trail</span>':''}
    <span class="j-area">${icon('pin')}<span>${safe(getArea(player.x,player.z))}</span></span>
  </div>`
}

function journalRow(p) {
  const stamp=p.type==='perch'?flag:markerArt(p)
  let title=p.name, detail=p.area
  if(p.type==='butterfly') {title=p.area;detail=p.name}
  const status=p.type==='cat'?'Invited':p.type==='perch'?'Climbed':'Found'
  const progress=p.done?icon('check')+status:p.current?icon('compass')+'Tracking':p.meters+' m'+icon('arrow')
  return actionButton(p,'j-row',`
    <span class="j-stamp">${stamp}${p.type==='perch'?'<b>'+(p.index+1)+'</b>':''}${p.visited?'<span class="j-tick">'+icon('check')+'</span>':''}</span>
    <span class="j-info"><strong>${safe(title)}</strong><small>${safe(detail)}${p.visited?'<span> · Visited</span>':''}</small></span>
    <span class="j-distance">${progress}</span>`,p.done?status+' · '+p.name:'Track '+p.name+' · '+p.area+' · '+p.meters+' m')
}

export function showJournal(panel,state,onSelect,onClose) {
  const {player,perches=[],route=[],visits=[],finished,roaming}=state
  const target=roaming&&!explorationTarget(state.target)?null:state.target
  const status={cat:new Set(state.friends),butterfly:new Set(state.found),perch:new Set(state.climbs)}
  function place(p,type,index) {
    const done=type==='stage'?!!finished:!!status[type]?.has(index)
    const current=!done && target?.type===type && (type==='stage'||index===target.index)
    return {...p,type,index,done,current,meters:Math.round(metres(distance(p,player)))}
  }
  const tabs=[
    {type:'cat',label:'Friends',art:icon('paw'),places:cats.map((p,i)=>place(p,'cat',i))},
    {type:'room',label:'Rooms',art:icon('door'),places:destinations.map(p=>
      place({...p,visited:visits.includes(p.index)},'room',p.index))},
    {type:'butterfly',label:'Butterflies',art:butterfly,places:flutterSpots.map(([x,z],i)=>
      place({x,z,name:'Butterfly '+String(i+1).padStart(2,'0'),area:getArea(x,z)},'butterfly',i))},
    {type:'perch',label:'Perches',art:flag,places:perches.map((p,i)=>
      place({...p,area:metres(p.y).toFixed(1)+' m high'},'perch',i))}
  ]
  const stage=place({...centre,area:'Sunset catnap'},'stage',0)
  const items=[stage,...tabs.flatMap(tab=>tab.places)]
  const lookup=new Map(items.map(p=>[keyOf(p),p]))
  const active=items.find(p=>p.current)
  const allInvited=tabs[0].places.every(p=>p.done)
  let chosen=tabs.find(tab=>tab.type===(active?.type??(roaming?'room':null))) || tabs[0]
  panel.classList.add('journal')
  panel.innerHTML=`<div class="j-sheet">
    <header class="j-head">
      <h2 id="panel-name">Field journal</h2>${stem}
      <button type="button" class="j-view"></button>
      <button type="button" class="j-close" aria-label="Close field journal">${icon('close')}</button>
    </header>
    <nav class="j-tabs" role="tablist" aria-label="Journal categories">
      ${tabs.map(tab=>`<button type="button" role="tab" aria-controls="journal-points" id="tab-${tab.type}" data-show="${tab.type}">
        <span class="j-tab-icon">${tab.art}</span>
        <span><span class="j-label">${tab.label}</span>
          <b>${tab.type==='room'?tab.places.length+'<span> open</span>':tab.places.filter(p=>p.done).length+'<span>/'+tab.places.length+'</span>'}</b></span>
      </button>`).join('')}
    </nav>
    <div class="j-atlas"></div>
    <div class="j-list" id="journal-points" role="tabpanel"></div>
    <div class="j-footer"></div>
  </div>`
  const sheet=panel.firstElementChild
  const map=sheet.querySelector('.j-atlas'), list=sheet.querySelector('.j-list')
  const footer=sheet.querySelector('.j-footer'), viewButton=sheet.querySelector('.j-view')
  const buttons=Array.from(sheet.querySelectorAll('[data-show]'))
  let highlighted=[],rows=[]
  function drawList(near=[]) {
    const picks=near.map(s=>s.point)
    list.innerHTML=(near.length?'<div class="j-near" role="status">Choose a butterfly near your tap</div>':'')+
      [...picks,...rows.filter(p=>!picks.includes(p))].map(journalRow).join('')
    for(const {point,side} of near) {
      const row=list.querySelector('[data-spot="'+keyOf(point)+'"]')
      row.classList.add('j-pick')
      if(side) {
        row.querySelector('small').append(' · '+side)
        row.setAttribute('aria-label',row.getAttribute('aria-label')+' · '+side)
      }
    }
    list.scrollTop=0
  }
  function pages(asList) {
    if(!asList && list.querySelector('.j-near'))drawList()
    sheet.classList.toggle('j-list-open',asList)
    viewButton.innerHTML=asList?icon('map')+' Map':icon('book')+' List'
    viewButton.setAttribute('aria-label',asList?'Show campus map':'Show destination list')
  }
  function draw() {
    const {type,places,label}=chosen
    list.setAttribute('aria-labelledby','tab-'+type)
    for(const button of buttons){
      const selected=button.dataset.show===type
      button.setAttribute('aria-selected',selected)
      button.tabIndex=selected?0:-1
    }
    sheet.dataset.category=type
    highlighted=[]
    const rooms=type==='room'
    const trail=rooms&&active?.type!=='room'?null:active
    const points=rooms?[...places]:[...places,stage]
    if(trail && !points.includes(trail))points.push(trail)
    map.innerHTML=atlas(points,player,route,trail,type)
    const nearest=places.filter(p=>!p.done).sort((a,b)=>distance(a,player)-distance(b,player))[0]
    rows=rooms||type==='butterfly'?[...places].sort((a,b)=>Number(a.done)-Number(b.done)||Number(b.current)-Number(a.current)||a.meters-b.meters):places
    list.setAttribute('aria-label',label)
    drawList()
    if(rooms||(roaming&&trail?.type===type)){
      footer.innerHTML=trail?
        `<button class="j-stop" type="button">${icon('close')} Stop tracking</button>`:
        `<div class="j-tip">${icon('door')} ${roaming?'First visit · +15 Meowcoins':'Choose a room for directions.'}</div>`
      return
    }
    const next=type==='cat' ? places.find(p=>p.current)||nearest||stage : nearest
    let button=''
    if(next && !next.done) {
      const title=next.type==='butterfly'?'Track nearest butterfly':next.type==='perch'?'Track nearest perch':
        next.type==='stage'?'Meet at the amphitheatre':'Track '+next.name
      const detail=(next.type==='perch'?next.name:next.area)+' · '+next.meters+' m'
      button=actionButton(next,'j-link',`
        <span class="j-stamp">${next.type==='perch'?flag:markerArt(next)}</span>
        <span class="j-info"><strong>${safe(title)}</strong><small>${safe(detail)}</small></span>${icon('arrow')}`,title)
    }
    const goal=finished?'Sunset catnap complete':allInvited?'Time for a catnap':'Sunset catnap'
    const text=finished?'All five friends joined you.':allInvited?'Meet your friends at the amphitheatre.':'Invite five friends to the amphitheatre.'
    const summary=`<div class="j-goal">${sunset}<span class="j-info"><strong>${goal}</strong><small>${text}</small></span></div>`
    if(type==='cat')footer.innerHTML=allInvited && !finished?button:summary+button
    else footer.innerHTML=button||`<div class="j-goal">${chosen.art}<span class="j-info"><strong>All ${label.toLowerCase()} ${type==='perch'?'climbed':'found'}!</strong><small>${places.length} of ${places.length} complete</small></span></div>`
  }
  function highlight(node) {
    for(const spot of highlighted)spot.classList.remove('j-lit')
    highlighted=[]
    const id=node?.closest('[data-spot]')?.dataset.spot
    const area=sheet.querySelector('.j-area span')
    const p=lookup.get(id)
    if(p) {
      highlighted=sheet.querySelectorAll('[data-spot="'+id+'"]')
      for(const spot of highlighted)spot.classList.add('j-lit')
    }
    area.textContent=p?.name || getArea(player.x,player.z)
  }
  // Touch browsers can move a click onto a nearby button. Use the actual
  // finger position, but wait for a click so drags and pinches do nothing.
  let touch
  sheet.addEventListener('pointerdown',event=>{
    touch=event.isPrimary && event.pointerType==='touch' && chosen.type==='butterfly' &&
      event.target.closest('.j-map') ? event : null
  })
  function tapWings({clientX,clientY},native) {
    const stamps=Array.from(map.querySelectorAll('.j-marker,.j-player'),stamp=>{
      const box=stamp.getBoundingClientRect()
      const x=box.x+box.width/2, y=box.y+box.height/2
      return {x,y,d:Math.hypot(x-clientX,y-clientY),point:lookup.get(stamp.firstElementChild.dataset.spot)}
    }).sort((a,b)=>a.d-b.d)
    // Allow 22 px around a stamp, but never reach across another marker.
    const first=stamps[0]
    if(!first.point || first.point.done)return
    if(first.point.type!=='butterfly')return first.point===native?native:null
    if(first.d>22)return
    const near=stamps.filter(({d,point})=>d<=22 && d-first.d<8 &&
      point?.type==='butterfly' && !point.done)
    if(near.length===1)return first.point
    if(near.length===2 && first.point.area===near[1].point.area) {
      const horizontal=Math.abs(first.x-near[1].x)>Math.abs(first.y-near[1].y)
      near.sort((a,b)=>horizontal?a.x-b.x:a.y-b.y)
      near[0].side=horizontal?'Left':'Upper'
      near[1].side=horizontal?'Right':'Lower'
    }
    highlight(null)
    pages(true)
    drawList(near)
  }
  sheet.addEventListener('keydown',event=>{
    const i=buttons.indexOf(event.target)
    if(i<0)return
    const n=buttons.length
    const next={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[event.key]
    if(next===undefined)return
    event.preventDefault()
    event.stopPropagation()
    buttons[next].click()
    buttons[next].focus()
  })
  sheet.addEventListener('click',event=>{
    const button=event.target.closest('button')
    const start=touch
    touch=null
    if(button?.classList.contains('j-close'))return onClose()
    if(button?.classList.contains('j-stop'))return onSelect(null)
    if(button===viewButton)return pages(!sheet.classList.contains('j-list-open'))
    if(button?.dataset.show) {
      chosen=tabs.find(tab=>tab.type===button.dataset.show)
      draw()
      return
    }
    let point=lookup.get(button?.dataset.spot)
    if(start && event.detail && event.target.closest('.j-map'))point=tapWings(start,point)
    if(point && !point.done)onSelect({type:point.type,index:point.index})
  })
  sheet.addEventListener('pointerover',event=>{
    if(event.pointerType!=='touch')highlight(event.target)
  })
  sheet.addEventListener('pointerleave',()=>highlight(null))
  sheet.addEventListener('focusin',event=>highlight(event.target))
  pages(false)
  draw()
}
