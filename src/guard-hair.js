import {BufferAttribute,BufferGeometry,SkinnedMesh,Vector3} from 'three'
import {randomSeed} from './layout.js'

// Close-focus groom. Blender's guide strips already carry the pigment,
// bend, pressed shape and correct anchor in every animated pose. Grow a
// small fan of finer hairs per guide and keep the same skin and morph.
// No extra network assets, shadow casters or per-frame CPU posing.
export function guardGeometry(guide,pack=null){
  const a=guide.attributes,f=guide.index.array
  const wet=guide.morphAttributes.position[0]
  const h=a._surface
  const random=randomSeed(75329)
  const eligible=(l,t)=>a.position.getY(l)>.28&&a.position.getZ(l)>-.97&&
    Math.abs(a.position.getY(t)-a.position.getY(l))+Math.abs(a.position.getZ(t)-a.position.getZ(l))+
    Math.abs(a.position.getX(t)-a.position.getX(l))>.011
  const each=cb=>{
    for(let i=0;i<f.length;i+=3){
      const l=f[i]
      if(h.getX(l)<.95)continue
      const bent=h.getX(f[i+2])<1.28,t=f[i+(bent?8:2)]
      if(eligible(l,t))cb(l,f[i+1],bent?f[i+2]:l,bent?f[i+4]:t,t,bent)
      if(bent)i+=6
    }
  }
  let count=0
  each(()=>count+=2)
  const n=5*count
  const pos=new Float32Array(n*3),normal=new Float32Array(n*3),pressed=new Float32Array(n*3)
  const color=new Uint8Array(n*4),joints=new Uint8Array(n*4),weights=new Uint8Array(n*4)
  const uv=new Float32Array(n*3),surface=new Float32Array(n),index=new Uint32Array(count*9)
  const root=new Vector3(),bend=new Vector3(),end=new Vector3(),n0=new Vector3(),n1=new Vector3()
  const across=new Vector3(),v=new Vector3(),p=new Vector3(),point=new Vector3(),dir=new Vector3()
  const melt=new Vector3(),under=new Vector3(),toTip=new Vector3()
  const shift=()=>random()*2-1
  let hair=0
  each((l,r,b,c,t,curved)=>{
    root.fromBufferAttribute(a.position,l)
    across.fromBufferAttribute(a.position,r).sub(root)
    root.addScaledVector(across,.5)
    across.normalize()
    end.fromBufferAttribute(a.position,t)
    n0.fromBufferAttribute(a.normal,l).normalize()
    n1.fromBufferAttribute(a.normal,t).normalize()
    toTip.subVectors(end,root)
    const length=toTip.length()
    const reach=Math.min(length,.116)
    if(curved)bend.fromBufferAttribute(a.position,b).lerp(v.fromBufferAttribute(a.position,c),.5)
    else bend.copy(root).lerp(end,.47).addScaledVector(n0,.07*reach)
    under.copy(root).add(v.fromBufferAttribute(wet,l))
    for(let side=-1;side<=1;side+=2){
      const start=hair*5,k=hair++*9
      index[k]=start;index[k+1]=start+1;index[k+2]=start+2
      index[k+3]=start+1;index[k+4]=start+3;index[k+5]=start+2
      index[k+6]=start+2;index[k+7]=start+3;index[k+8]=start+4
      const breadth=(.0004+.00034*random())*Math.min(1,.42+length*17)
      const spread=side*(.0015+.03*reach+random()*.033*reach)
      const lift=reach*(.043+.086*random())
      const arc=.047*reach*shift()
      const extension=shift()*.104
      const tint=.883+.208*random()
      dir.copy(across).addScaledVector(n0,.72*shift()).normalize()
      if(pack)pack(l)
      for(let j=0;j<5;j++){
        const i=start+j,tip=j===4,base=j<2
        const u=tip?1:base?0:.47
        const edge=(j%2?1:-1)*(base?1:tip?0:.595)
        const at=tip?t:base?l:b
        p.copy(base?root:tip?end:bend)
        p.addScaledVector(dir,edge*breadth).addScaledVector(n0,base?-.00055:tip?lift:.69*lift)
          .addScaledVector(across,spread*(.44+.56*u)+(base||tip?0:arc))
          .addScaledVector(toTip,u*extension)
        p.toArray(pos,i*3)
        point.copy(n0).lerp(n1,u).addScaledVector(across,.079*side+.048*edge).normalize().toArray(normal,i*3)
        // Fine hairs flatten into the same nap as their Blender guide.
        melt.copy(under).addScaledVector(toTip,u*.099).addScaledVector(dir,edge*breadth*.28)
          .sub(p).toArray(pressed,i*3)
        const value=tint*(.84+u*.197)
        for(let d=0;d<4;d++){
          joints[4*i+d]=a.skinIndex.array[4*l+d]
          weights[4*i+d]=a.skinWeight.array[4*l+d]
          color[4*i+d]=d===3?255:Math.min(255,Math.round(a.color.array[4*at+d]*value))
        }
        surface[i]=1+.32*u
        uv[3*i]=.5+.5*edge
        uv[3*i+1]=u
      }
    }
  })
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(pos,3))
  g.setAttribute('normal',new BufferAttribute(normal,3))
  g.setAttribute('color',new BufferAttribute(color,4,true))
  g.setAttribute('skinIndex',new BufferAttribute(joints,4))
  g.setAttribute('skinWeight',new BufferAttribute(weights,4,true))
  g.setAttribute('_surface',new BufferAttribute(surface,1))
  g.setAttribute('_pigment',new BufferAttribute(uv,3))
  g.morphTargetsRelative=true
  g.morphAttributes.position=[new BufferAttribute(pressed,3)]
  g.setIndex(new BufferAttribute(index,1))
  return g
}

export function fineCoat(body){
  const mesh=new SkinnedMesh(guardGeometry(body.geometry),body.material)
  mesh.name='Guard hairs'
  mesh.castShadow=false
  mesh.receiveShadow=true
  mesh.boundingSphere=body.boundingSphere
  mesh.bind(body.skeleton,body.bindMatrix)
  mesh.morphTargetInfluences=body.morphTargetInfluences
  body.add(mesh)
  return mesh
}
