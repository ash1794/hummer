// Final offline groom after the profile sculpt. Comb the white ruff,
// apply cheek pigment, then settle the body locks against the skin.
import {Vector3} from 'three'
import {shoulders} from './shoulders.mjs'
import {fall} from './fall.mjs'
import {paintCheeks} from './cheeks.mjs'
import {openCoat,smooth,bell} from './coat-file.mjs'
import assert from 'node:assert/strict'

const [input,output]=process.argv.slice(2)
assert(input&&output,'Pass the input and output GLB paths')
const coat=openCoat(input,'ruff','contour')
const {doc,prim,a,pos,nor,wet,joints,array,save}=coat
const f=array(prim.indices),surface=array(a._SURFACE),color=array(a.COLOR_0)
const allowed=doc.skins[0].joints.map(i=>/^(Head|Ruff|Nape|Lower neck|Ribcage)(_|$)/.test(doc.nodes[i].name))
const at=(i,source=pos)=>new Vector3().fromArray(source,i*3)
let count=0
for(let i=0;i<f.length;i+=3){
  // groom.py emits either one triangle or a strip of three. The two
  // corners at the bend share one displacement to retain their width.
  const l=f[i],r=f[i+1],m=f[i+2]
  if(surface[l]<.95)continue
  const curved=surface[m]<1.28,c=f[i+4],t=curved?f[i+8]:m
  assert(surface[l]===1&&surface[r]===1&&surface[t]>1.28)
  if(curved){
    assert(f[i+3]===r&&f[i+5]===m&&f[i+6]===m&&f[i+7]===c)
    i+=6
  }
  const red=color[4*l],blue=color[4*l+2]
  if(!allowed[joints[4*l]]||red<105||blue<92)continue
  const root=at(l).lerp(at(r),.5),{x,y,z}=root
  const w=smooth(.39,.574,z)*smooth(.65,.791,y)*smooth(1.171,1.097,y)*smooth(.814,.766,z)*smooth(.52,.78,blue/red)
  if(!w)continue
  const d=at(t).sub(root),n=at(l,nor),length=d.length()
  assert(length>0)
  const side=Math.tanh(13*x),outer=smooth(.063,.19,Math.abs(x)),high=smooth(.933,1.107,y)
  // Nearby fibres turn together. Fan out beneath the cheeks, sweep
  // toward the shoulder on each side, then tuck back along the sternum.
  const wave=.49*Math.sin(63*x+17*y+28*z)+.28*Math.cos(73*z-24*x-34*y)+.23*Math.cos(112*x+67*y+18*z)
  const turn=Math.sin(47*z-29*y-59*x)
  const throat=bell(y-1.03,.101)*(1-.5*outer),collar=bell(y-.965,.084)*(1-.71*outer)
  const span=Math.min(.154-.028*collar,.60*length+.019*high)*(.96+.137*wave+.114*turn)
  const comb=new Vector3(
    (.61+.20*high+.11*Math.cos(16*y-8*x))*side+.36*wave+.124*turn,
    -1+.145*turn+.14*high*outer,
    .05+.108*wave-.82*outer+.389*throat-.375*smooth(.922,1.054,y)
      -.26*smooth(.751,.813,z)+.073*Math.sin(37*y-17*x)-.4*smooth(.825,.636,y)
  ).addScaledVector(d,.22/length).setLength(span)
  const excess=z+comb.z-(.662+.123*smooth(.85,1.064,y+comb.y))
  comb.z-=.6*Math.max(0,excess)*smooth(.92,1.04,y)+span*.11*collar
  comb.addScaledVector(n,Math.max(0,.043*span-comb.dot(n)))
  const shift=comb.sub(d).multiplyScalar(w)
  const outward=new Vector3(.58*side,.055-.15*outer,.85-.4*outer).normalize()
  function move(index,delta,part){
    const before=at(index)
    before.clone().add(delta).toArray(pos,index*3)
    // Preserve the pressed endpoint using the actual stored float.
    at(index,wet).add(before).sub(at(index)).toArray(wet,index*3)
    at(index,nor).lerp(outward,w*part*(.4+.505*throat+.086*wave)).normalize().toArray(nor,index*3)
  }
  move(t,shift,1)
  if(curved){
    const arc=at(m).lerp(at(c),.5).sub(root).addScaledVector(d,-.47)
    const bend=shift.multiplyScalar(.47).addScaledVector(arc,-.61*w).addScaledVector(outward,span*w*(.011+.026*turn))
    move(m,bend,.74)
    move(c,bend,.74)
  }
  count++
}
assert(count>1000)
paintCheeks({doc,a,pos,joints,array})
fall(coat)
shoulders(coat)
save(output)
console.log('Combed',count,'throat, cheek and breast locks')
