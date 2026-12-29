// Bake HummerTail.Carry in the Unity coordinate frame, before converting
// to glTF. The fixed takes contain pelvic movement but the game applies
// the independent, alert curl after sampling. No camera target in a clip.
import {CatmullRomCurve3,Vector3,Quaternion,Matrix4} from 'three'
const path=new CatmullRomCurve3([
  [0,0,0],[.213,.121,-.173],[.47,.502,-.197],[.573,.843,-.204],
  [.785,1.16,-.19],[1.034,1.223,-.052],[1.157,1.074,.012]
].map(a=>new Vector3(...a)))
const links=28,length=1.495/links
const axes=Array.from({length:links},(_,i)=>{
  const d=path.getPointAt((i+1)/links).sub(path.getPointAt(i/links)).normalize()
  d.x=-d.x;return d
})
const smooth=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t)}
const {sin,pow,min,max,abs,exp}=Math
export function bakeTail({clips,bones}){
  const first=1+bones.findIndex(b=>b.name==='Tail 0')
  for(const {name,duration,rows,loop} of clips){
    if(!/^(idle|meow|purr|(?:walk|trot|run)[LR]?)$/.test(name))continue
    const speed=name.startsWith('walk')?.096:name.startsWith('trot')?3.4/9.25:name.startsWith('run')?1:0
    const turn=(name.endsWith('L')?1:name.endsWith('R')?-1:0)*3.2/10.65
    const moving=smooth((speed-.22)/.74),bend=smooth(abs(turn)*1.58)
    const dt=duration/(rows.length-1)
    const memory=[]
    const dirs=rows.map((r,i)=>{
      const t=dt*i,local=new Quaternion().fromArray(r,3).normalize().invert()
      const up=new Vector3(0,1,0).applyQuaternion(local)
      const interest=.45+.33*sin(1.48*t+.66*sin(t*2.2))
      const lift=(.67+.23*interest-.15*bend)*(1-.94*moving)
      const flick=pow(max(0,sin(2.21*t+.47*sin(t))),10)
      return axes.map((axis,j)=>{
        const s=(j+.5)/links,hi=axis.clone(),k=10*(first+j)
        const v=new Vector3().fromArray(r,k+10).sub(new Vector3().fromArray(r,k)).normalize()
        const hook=smooth((s-.64)/.34)
        hi.x=-.52*hi.x-.108+.16*sin(3.8*t-4.5*s)+hook*(.55*flick*sin(13*t-4*s)+turn*.33)
        hi.y+=.28*(1-s)+.20*interest-hook*(.13+.11*interest)
        hi.z+=-.18-.14*bend+hook*(.27+.13*sin(2.41*t-3*s))
        const root=.32+.68*smooth(s*6)
        v.lerp(hi.normalize().applyQuaternion(local),lift*root).normalize()
        const bias=(1-bend)*(1-moving)*root*(1-smooth((s-.65)/.35))
        const arc=-.37+.11*sin(t*1.78-2.2*s)+.06*sin(3.01*t-3.6*s)
        v.x+=bias*(min(v.x,arc)-v.x);v.normalize()
        const delay=(.013+.155*s*s)*(1-.38*moving)
        if(memory[j]){
          const lag=memory[j].clone().applyAxisAngle(up,turn*10.65*dt*(.22+.55*s))
          v.lerp(lag,exp(-dt/delay)).normalize()
        }
        memory[j]=v;return v
      })
    })
    // Close takes on the unit sphere before integrating positions. Blending
    // joint positions directly would shrink an arcing plume at each seam.
    const previous=[]
    for(const [i,row] of rows.entries()){
      const seam=loop===0?smooth((i*dt-duration)/min(.48,.32*duration)+1):0
      const points=[new Vector3().fromArray(row,first*10)]
      for(let j=0;j<links;j++){
        const d=dirs[i][j].clone().lerp(dirs[0][j],seam).normalize()
        points.push(points[j].clone().addScaledVector(d,length))
      }
      const up=new Vector3(0,1,0)
      for(let j=0;j<=links;j++){
        const h=min(j,links-1)
        const z=points[h+1].clone().sub(points[max(0,h-1)]).normalize()
        if(abs(up.dot(z))>.998)up.set(1,0,0)
        up.addScaledVector(z,-up.dot(z)).normalize()
        const x=new Vector3().crossVectors(up,z)
        const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,up,z))
        if(previous[j]&&previous[j].dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w)
        const k=(first+j)*10
        points[j].toArray(row,k);q.toArray(row,k+3);previous[j]=q
      }
    }
  }
}
