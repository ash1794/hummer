// Hummer's tabby cheek folds curl below the pale outer eye corners.
// Dye in the fitted head frame, on the skin and the combed locks alike.
import {Matrix4,Vector3} from 'three'
import {smooth,bell} from './coat-file.mjs'
import assert from 'node:assert/strict'

export function paintCheeks({doc,a,pos,joints,array}){
  const skin=doc.skins[0]
  const head=skin.joints.findIndex(j=>/^Head(_|$)/.test(doc.nodes[j].name))
  assert(head>=0&&doc.accessors[a.COLOR_0].normalized)
  const bind=new Matrix4().fromArray(array(skin.inverseBindMatrices),head*16)
  const point=new Vector3(),color=array(a.COLOR_0)
  for(let i=0;i<pos.length/3;i++){
    const k=i*4
    if(joints[k]!==head)continue
    const {x,y,z}=point.fromArray(pos,i*3).applyMatrix4(bind),u=Math.abs(x)
    const mask=smooth(.127,.168,u)*smooth(.229,.196,z)*smooth(.015,.1,z)
      *smooth(.041,.019,y)*smooth(-.123,-.089,y)
    if(!mask)continue
    // The darker sweep turns under the existing temple. A shorter,
    // broken shadow below it leaves the whisker pads white.
    const turn=smooth(.19,.078,z)
    const curl=.004*Math.sin(48*z+18*x)+.003*Math.sin(67*x-31*z)
    const d=y+.025+.041*turn-.016*bell(z-.171,.033)-curl
    const grain=Math.cos(92*y-73*z+39*x)*Math.sin(116*x+71*y-47*z)
    const bar=bell(d,.011+.006*turn)
    const shadow=bell(d+.034+.005*Math.sin(29*z),.010)*smooth(.132,.187,u)*smooth(.06,.143,z)
    const honey=mask*smooth(.149,.226,u)*bell(d-.007,.042)
    const stripe=mask*(.89*bar+.72*shadow)*(.94+.16*grain)
    color[k]=Math.round(color[k]*(1-.29*honey)*(1-.88*stripe))
    color[k+1]=Math.round(color[k+1]*(1-.47*honey)*(1-.92*stripe))
    color[k+2]=Math.round(color[k+2]*(1-.62*honey)*(1-.95*stripe))
  }
}
