import {Vector3,Color} from 'three'

// Each side is an annulus. The cartilage rolls over one edge of an
// opening and continues down the inside of the vestibule. Values below
// are thousandths of one head-space unit, ordered clockwise on his left.
// The two runs of X=0 on the outer boundary share the median contour.
const footprint=[
  [0,-132,360],[0,-122,366],[0,-114,369],[0,-106,367],
  [0,-97,358],[0,-89,345],[0,-82,330],[9,-82,329],
  [22,-85,329],[34,-90,331],[42,-98,334],[44,-104,338],
  [44,-110,339],[40,-115,340],[32,-118,341],[27,-122,343],
  [20,-129,344],[13,-139,342],[7,-148,338],[0,-152,335],
  [0,-147,343],[0,-140,351]
]
const alar=[
  [10,-128,361],[10,-123,365],[11,-118,367],[11,-112,366],
  [12,-105,364],[12,-99,359],[15,-95,353],[19,-95,351],
  [24,-96,351],[30,-99,352],[36,-102,353],[41,-105,351],
  [42,-109,348],[39,-113,346],[33,-116,346],[27,-119,347],
  [22,-124,349],[17,-131,349],[13,-136,348],[10,-139,349],
  [9,-137,353],[9,-133,357]
]
const flare=[
  [14,-127,358],[14,-123,362],[15,-119,364],[16,-115,365],
  [18,-112,364],[20,-110,363],[22,-109,362],[25,-109,361],
  [28,-109,360],[31,-110,358],[35,-110,356],[39,-109,352],
  [41,-109,349],[38,-111,347],[33,-113,347],[28,-115,347],
  [25,-118,347],[22,-122,347],[20,-126,348],[18,-129,349],
  [16,-130,352],[15,-129,355]
]
const aperture=[
  [16,-126,353],[16,-123,356],[16,-120,358],[17,-117,359],
  [18,-115,359],[20,-113,359],[22,-112,359],[25,-112,358],
  [28,-112,357],[31,-112,356],[34,-112,354],[37,-111,351],
  [39,-110,349],[36,-112,347],[33,-114,347],[28,-116,347],
  [24,-119,347],[21,-122,347],[19,-125,348],[18,-127,349],
  [17,-128,350],[16,-128,351]
]
const {max,min,sin,exp}=Math
const sq=n=>n*n
const clamp=n=>max(0,min(1,n))
function spline(a,b,c,d,t){
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
}
function section(loop,u){
  const n=loop.length,k=(u%n+n)%n,i=Math.floor(k)
  return loop[i].map((v,j)=>spline(loop[(i-1+n)%n][j],v,loop[(i+1)%n][j],loop[(i+2)%n][j],k-i))
}
// Taper the whole section into one dark vestibule. Moving each edge
// straight back makes the lower opening run through the white muzzle.
const recess=(scale,depth,taper=1)=>aperture.map(([x,y,z])=>[
  24+(x-24)*scale,-118+(y+118)*scale,353-depth+(z-353)*taper
])
const compact=[footprint,alar,flare,aperture,recess(.83,4.3),recess(.47,9.7),recess(.019,13)]
const fitted=[footprint,alar,flare,aperture,recess(.84,3,.84),recess(.46,7,.46),recess(.002,10,.002)]
const pigment=[
  [0xffdece,0xc38a7e],[0xf8ada5,0xc4827e],[0xe88f83,0xa66968],
  [0xa74e4d,0x8b5651],[0x692e32,0x582c30],[0x2a191f,0x311923],[0x2b121c,0x2b121c]
]
const colors=pigment.map(([a,b])=>[new Color(a),new Color(b)])
function curve(u,v,hero){
  const rings=hero?fitted:compact
  const i=min(rings.length-2,Math.floor(v)),f=v-i
  const rows=[-1,0,1,2].map(k=>section(rings[max(0,min(i+k,rings.length-1))],u))
  const [x,y,z]=rows[1].map((q,j)=>spline(rows[0][j],q,rows[2][j],rows[3][j],f))
  // The broad top slopes down to two short wings. Keep the shallow
  // median groove continuous with the philtrum between the whisker pads.
  const h=.002*exp(-sq(x/3.2))*clamp((-y-107)/24)+.003*clamp((y+108)/19)
  const p=new Vector3(max(0,x)*.001,(y+.067*(y+122))*.001,z*.001-h)
  if(hero){
    const top=clamp((y+154)/39),tip=exp(-sq((y+117)/18)-sq(x/17))
    p.x*=1.033
    p.y-=.007*top
    p.z+=.0084*tip+.0032*clamp(v)*top-.001*exp(-sq(x/2.1))*top*clamp((-y-99)/14)
  }
  return p
}

const rose=new Color(0xe0687c),lip=new Color(0x8e324c),edge=new Color(0xffdbcb)

export function sculptNose(head,vert,bridge,hero){
  const rings=hero?fitted:compact
  const n=footprint.length*(hero?4:1),m=hero?4:1
  const grid=[]
  for(let k=0;k<=(rings.length-1)*m;k++){
    grid.push(Array.from({length:n},(_,i)=>curve(i*footprint.length/n,k/m,hero)))
  }
  const du=new Vector3(),dv=new Vector3(),normal=new Vector3()
  for(const sign of [-1,1]){
    let prev
    for(let k=0;k<grid.length;k++){
      const row=[]
      const v=k/m,idx=min(rings.length-2,Math.floor(v)),fraction=v-idx
      for(let i=0;i<n;i++){
        const p=grid[k][i].clone(),dark=clamp((-p.y-.101)/.044)
        du.subVectors(grid[k][(i+1)%n],grid[k][(i+n-1)%n])
        dv.subVectors(grid[min(k+1,grid.length-1)][i],grid[max(0,k-1)][i])
        normal.crossVectors(dv,du).normalize()
        if(k===0&&p.x<.0001)normal.x=0
        normal.x*=sign
        normal.normalize()
        p.x*=sign
        const tone=j=>colors[j][0].clone().lerp(colors[j][1],dark)
        const c=tone(idx).lerp(tone(idx+1),fraction)
        if(hero){
          const pad=clamp((-p.y-.119)/.031)
          const top=clamp((p.y+.121)/.021)
          // Carry the pale skin of the bridge down to the nose leather.
          // The alar wings and the bottom of the septum stay warm.
          const blend=clamp((p.y+.113-.0009*sin(419*p.x+2))/.018)*clamp(1.6-1.6*v)
          const skin=rose.clone().lerp(lip,pad).lerp(edge,top*(.52+.48*blend))
          c.lerp(skin,clamp((2.96-v)/1.03))
          const midline=exp(-sq(p.x/.0028))*(.098+.31*pad)
          const grain=.022*sin(1921*p.x+471*p.y)*sin(601*p.x-1224*p.y)
          c.multiplyScalar(1-midline+grain)
        }else c.multiplyScalar(1-.14*exp(-sq(p.x/.003))*dark+.029*sin(i*3.2+k*.7))
        row.push(vert(head,p,normal,c,.06))
      }
      if(prev)bridge(prev,row)
      prev=row
    }
  }
}
