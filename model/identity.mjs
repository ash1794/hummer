// Offline anatomy review. The two orthographic projections in cat space
// are (z,y) from the side and (x,y) from the front. No viewport or FOV.
import {readFileSync} from 'node:fs'
import {Matrix4,Texture,TextureLoader,Triangle,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {makeHummer} from '../src/hummer.js'

export const intended=JSON.parse(readFileSync(new URL('./intended-character.json',import.meta.url),'utf8'))

// As in hummer-motion, only replace browser I/O. The runtime packs the
// details and binds the fitted GLB to its live movement skeleton.
export async function loadCharacter({staged=false}={}){
  const glb=GLTFLoader.prototype.loadAsync,texture=TextureLoader.prototype.loadAsync
  try{
    GLTFLoader.prototype.loadAsync=function(url){
      const file=staged?new URL('./build/hummer-coat.glb',import.meta.url):new URL(url)
      return this.parseAsync(new Uint8Array(readFileSync(file)).buffer,'')
    }
    TextureLoader.prototype.loadAsync=async()=>new Texture()
    return await makeHummer()
  }finally{
    GLTFLoader.prototype.loadAsync=glb
    TextureLoader.prototype.loadAsync=texture
  }
}

const y=p=>p.y,z=p=>p.z
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length
const angle=(forward,down)=>Math.atan2(forward,down)*180/Math.PI
function quantile(a,q=.5,axis=v=>v){
  if(!a.length)throw Error('Empty anatomical section')
  const values=a.map(axis).sort((a,b)=>a-b)
  return values[Math.round(q*(values.length-1))]
}
const range=(a,axis,q=0)=>quantile(a,1-q,axis)-quantile(a,q,axis)

// Locate the pupil centre on the curved iris, independent of tessellation.
// In coatShader it is at st.x=0 and st.y=-.001 in eye-local coordinates.
function pupil(mesh,part,vertices,gaze){
  const {position,surface}=mesh.geometry.attributes
  const sign=surface.getX(part.vertexStart)<-3.5?-1:1
  const aim=new Vector3(gaze.x-sign*gaze.z,gaze.y-.002,0)
  const tri=new Triangle(),weights=new Vector3()
  const index=i=>mesh.geometry.index.getX(i)
  const local=(p,i)=>p.set(position.getX(i),position.getY(i),0)
  const point=i=>vertices[i-part.vertexStart]
  for(let k=part.start;k<part.start+part.count;k+=3){
    const a=index(k),b=index(k+1),c=index(k+2)
    local(tri.a,a)
    local(tri.b,b)
    local(tri.c,c)
    if(!tri.getBarycoord(aim,weights)||Math.min(...weights)<-1e-6)continue
    return new Vector3().addScaledVector(point(a),weights.x)
      .addScaledVector(point(b),weights.y).addScaledVector(point(c),weights.z)
  }
  throw Error('The neutral pupil is outside its iris')
}

// Intersect the actual skin with two horizontal planes in the lower shin.
// A centreline through the two projected outlines catches displaced skin
// even when the underlying joints have the expected bend.
function shinAngle(mesh,vertices,hock,heel){
  const {index,attributes:{_surface}}=mesh.geometry
  function section(t){
    const level=heel.y+t*(hock.y-heel.y),cuts=[]
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2)
      if(_surface.getX(a)>.95)continue
      const p=vertices[a],q=vertices[b],r=vertices[c]
      if(p.x*heel.x<0||p.z>0)continue
      intersect(p,q)
      intersect(q,r)
      intersect(r,p)
    }
    function intersect(p,q){
      if((p.y>level)!==(q.y>level))cuts.push(p.z+(q.z-p.z)*(level-p.y)/(q.y-p.y))
    }
    return {y:level,z:(quantile(cuts,0)+quantile(cuts,1))/2}
  }
  const upper=section(.83),lower=section(.35)
  return angle(lower.z-upper.z,upper.y-lower.y)
}

export function measureIdentity({root,body}){
  root.parent?.updateWorldMatrix(true,false)
  // Refresh the attached skin's inverse bind matrices after a world change.
  root.updateMatrixWorld(true)
  const inverse=root.matrixWorld.clone().invert()
  const basis=mesh=>new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)
  const detail=body.parent,coatSpace=basis(body),detailSpace=basis(detail)
  const {bones}=body.skeleton
  const joints=name=>bones.filter(b=>b.name===name)
    .map(b=>new Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(inverse))
    .sort((a,b)=>a.z-b.z)
  const [trailing,leading,...front]=joints('Heel')
  const [rearHock,forwardHock]=joints('Hock')
  const marked=front.find(p=>p.x*trailing.x>0)
  if(!marked||!forwardHock)throw Error('Expected paired heels and two hind hocks')
  const span=marked.z-trailing.z

  const {skinIndex,_surface}=body.geometry.attributes
  const coat=[],paws=[],skull=[]
  for(let i=0;i<_surface.count;i++){
    const point=body.getVertexPosition(i,new Vector3()).applyMatrix4(coatSpace)
    coat.push(point)
    if(_surface.getX(i)>.95)continue
    const bone=bones[skinIndex.getX(i)].name
    if(bone==='Head')skull.push(point)
    if(bone==='Paw')paws.push(point)
  }
  const floor=quantile(paws,.001,y)
  // Same slices as the illustration. Clip the lowest part of each section
  // to omit any paw behind the belly. Trim isolated guard hair tips.
  const ribs=[.27,.35,.43].map(f=>coat.filter(p=>
    Math.abs(p.z-(marked.z-f*span))<.018*span&&p.y>floor+.25*span))
  const back=quantile(ribs.map(points=>quantile(points,.99,y)))
  const H=back-floor
  const chest=quantile(ribs.map(points=>range(points,y,.01)))/H

  const shader={uniforms:{},vertexShader:'',fragmentShader:''}
  detail.material.onBeforeCompile(shader)
  const parts=name=>detail.userData.parts.filter(p=>p.name===name)
  const read=part=>Array.from({length:part.vertexCount},(_,k)=>
    detail.getVertexPosition(part.vertexStart+k,new Vector3()).applyMatrix4(detailSpace))
  for(const name of ['ear','iris'])if(parts(name).length!==2)
    throw Error('Expected two packed '+name+' surfaces')
  const irises=parts('iris').map(read)
  const eyes=parts('iris').map((p,i)=>pupil(detail,p,irises[i],shader.uniforms.felineGaze.value))
    .sort((a,b)=>a.x-b.x)
  const centre=eyes[0].clone().lerp(eyes[1],.5)
  const {x:dx,y:dy}=eyes[1].clone().sub(eyes[0])
  const D=Math.hypot(dx,dy)
  if(!(D>0&&H>0))throw Error('Missing pupil spacing or standing back height')
  // Undo only roll for the front comparison. The profile keeps the true
  // vertical, averaging paired landmarks to reduce the effect of head tilt.
  const X=p=>((p.x-centre.x)*dx+(p.y-centre.y)*dy)/D
  const Y=p=>((p.y-centre.y)*dx-(p.x-centre.x)*dy)/D
  const jaw=skull.filter(p=>Math.abs(X(p))<.35*D&&p.z>centre.z-.25*D)
  const chin=quantile(jaw,.001,y)
  const frontChin=quantile(jaw,.001,Y)
  const tips=parts('ear').map(read).map(points=>points.reduce((a,b)=>Y(a)>Y(b)?a:b))
  const nose=parts('nose').flatMap(read)
  const muzzle=quantile(nose,.999,z)
  const noseTip=nose.filter(p=>p.z>=muzzle)
  const noseLevel=mean(noseTip.map(y))
  const tail=parts('tailFur').flatMap(read)
  const reach=trailing.z-quantile(tail,.003,z)
  const tuft=[.70,.75,.80].map(f=>tail.filter(p=>Math.abs(p.z-(trailing.z-f*reach))<.025*reach))

  return {
    pupilChin:(centre.y-chin)/H,
    earChin:(mean(tips.map(y))-chin)/H,
    crownChin:(quantile(skull,.999,y)-chin)/H,
    pupilBack:(centre.y-back)/H,
    muzzle:(muzzle-centre.z)/H,
    noseChin:(noseLevel-chin)/H,
    backHeight:H/(muzzle-trailing.z),
    chest,
    stance:span/H,
    trailingHock:angle(trailing.z-rearHock.z,rearHock.y-trailing.y),
    forwardHock:angle(leading.z-forwardHock.z,forwardHock.y-leading.y),
    trailingShin:shinAngle(body,coat,rearHock,trailing),
    plumeWidth:quantile(tuft.map(points=>range(points,y,.01)))/H,
    plumeReach:reach/H,
    frontPupilChin:-frontChin/D,
    frontEarChin:(mean(tips.map(Y))-frontChin)/D,
    earSpread:range(tips,X)/D,
    noseWidth:range(nose,X)/D,
    noseDrop:-mean(noseTip.map(Y))/D,
    eyeWidth:mean(irises.map(points=>range(points,X)))/D,
    eyeHeight:mean(irises.map(points=>range(points,Y)))/D
  }
}

// Settle the same standing rig through several open-eyed phases of idle.
// Flat support, distance focus, the resting plume and no active gesture.
export function sampleIdentity(cat){
  const pose={profileTail:1,feet:[0,0,0,0],aim:new Vector3(0,1.2,100)}
  const frames=[]
  cat.setFur(1)
  for(let i=0;i<=144;i++){
    cat.update(i/60,1/60,0,false,'',0,0,pose)
    if(i===72||i===108||i===144)frames.push(measureIdentity(cat))
  }
  const medians=Object.fromEntries(Object.keys(frames[0]).map(k=>[k,quantile(frames.map(f=>f[k]))]))
  try{
    cat.setFur(0)
    return {...medians,sleekChest:measureIdentity(cat).chest}
  }finally{
    cat.setFur(1)
  }
}

export function evaluateIdentity(values,reference=intended){
  return Object.entries(reference.metrics).map(([key,metric])=>{
    const {label,view,unit,target,protect,review}=metric
    const value=values[key],limits=protect??review
    if(!!protect===!!review||!Array.isArray(limits)||limits.length!==2||
       ![...limits,target].every(Number.isFinite)||target<limits[0]||target>limits[1])
      throw Error('Invalid reference for '+key)
    const missing=!Number.isFinite(value)
    const outside=missing||value<limits[0]||value>limits[1]
    const status=!outside?'pass':(missing||protect?'fail':'review')
    return {key,view,label,unit,status,value,target,delta:value-target,limits}
  })
}
