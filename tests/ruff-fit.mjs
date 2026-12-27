// Check measured lock flow on the game mesh, after the profile sculpt.
// Distances use the frozen bind units. Inspect the sternum, the jaw
// corners and the loose fringe below the shoulder and thigh.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {openCoat} from '../model/coat-file.mjs'

const staged=process.argv.includes('--staged')
const {a,prim,array,pos,nor}=openCoat(staged?'model/build/hummer-coat.glb':'model/hummer-coat.glb','review')
const f=array(prim.indices),surface=array(a._SURFACE)
const at=(i,source=pos)=>new Vector3().fromArray(source,3*i)
let bib=0,pikes=0,fanned=0,bent=0,curves=0,fringe=0,spikes=0
let skirt=0,kinks=0,pins=0,apron=0,straight=0
for(let i=0;i<f.length;i+=3){
  const l=f[i],r=f[i+1],m=f[i+2]
  if(surface[l]<.95)continue
  const curved=surface[m]<1.28,c=f[i+4],t=curved?f[i+8]:m
  if(curved)i+=6
  const root=at(l).lerp(at(r),.5),{x,y,z}=root,tip=at(t),d=tip.clone().sub(root)
  if(z<-.37&&y>.445&&y<.69){
    skirt++
    if(curved){
      const mid=at(m).lerp(at(c),.5)
      const bend=mid.clone().sub(root).angleTo(tip.clone().sub(mid))
      if(bend>31*Math.PI/180)kinks++
    }
    if(!curved&&d.length()>.117)pins++
  }
  if(z>.26&&y>.45&&y<.65){
    apron++
    if(!curved&&d.length()>.117)straight++
  }
  if(z<.57||z>.785)continue
  if(Math.abs(x)<.1&&y>.9&&y<1.045){
    bib++
    // From the front, a row of uninterrupted long straight points
    // hides the return from the chin to the chest.
    const drop=-d.y,spread=Math.sign(x)*d.x
    if(drop>.09&&Math.abs(d.x)<drop*.364)pikes++
    if(drop>.032&&spread>.014)fanned++
    if(curved){
      bent++
      const mid=at(m).lerp(at(c),.5)
      const arc=mid.sub(root).addScaledVector(d,-.47)
      if(Math.abs(arc.x*d.y-arc.y*d.x)>.036*(d.x*d.x+d.y*d.y))curves++
    }
  }
  if(Math.abs(x)>.09&&y>1.01&&y<1.16){
    fringe++
    if(!curved&&d.length()>.105||d.dot(at(l,nor))>.067)spikes++
  }
}
console.log({bib,pikes,fanned,bent,curves,fringe,spikes,skirt,kinks,pins,apron,straight})
assert(bib>140&&bent>65&&fringe>500,'Missing throat or cheek fibres')
assert(pikes<.14*bib,'Long straight beard under the chin')
assert(fanned>.40*bib,'Ruff lost its sideward fan or its depth')
assert(curves>.52*bent,'No visible turn in the bent breast locks')
assert(spikes<.10*fringe,'Long spikes at the jaw hinge')
assert(skirt>900&&apron>500,'Missing lower fringe')
assert(kinks<.01*skirt,'Sharp bends crossing the back of the thigh')
assert(pins<.04*skirt,'Long straight points below the haunch')
assert(straight<.012*apron,'Long straight points below the shoulder')
