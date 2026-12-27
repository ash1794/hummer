import {Vector3} from 'three'

const clamp=x=>Math.max(0,Math.min(1,x))

// Three rows on each cheek share a small fan of muscles. Store their
// pivots in head space, so the skinned fibres keep their original roots.
export function whiskerFans(joint,head,hairs){
  const rows=[]
  for(const sign of [-1,1])for(let row=0;row<3;row++){
    const fan=joint('Whiskers '+(sign<0?'R ':'L ')+row,head)
    rows.push({fan,sign,row,pivot:new Vector3(),sweep:0,tilt:0})
  }
  const at=hair=>rows[(hair.sign<0?0:3)+Math.floor(hair.j/4)]
  for(const hair of hairs)at(hair).pivot.addScaledVector(hair.root,.25)
  // Offset the centre of the bend towards the free shafts to avoid
  // stretching the outside fibres as the pad folds against the paw.
  for(const {pivot,sign} of rows){
    pivot.x+=sign*.034
    pivot.y+=.0145
    pivot.z+=.016
  }
  function bind(mesh){
    const {skinWeight,skinIndex}=mesh.geometry.attributes
    for(const hair of hairs){
      const {fan}=at(hair)
      // Leave the first two rings buried in the pad. Distribute rotation
      // along the curved shaft, keeping all four vertices of a ring together.
      for(let k=2;k<=hair.steps;k++){
        const t=clamp((k/hair.steps-.145)/.845)
        const weight=Math.round(255*(1-(1-t)**1.76))/255
        for(let i=hair.first+k*4;i<hair.first+k*4+4;i++){
          skinIndex.setY(i,fan.index)
          skinWeight.setX(i,1-weight)
          skinWeight.setY(i,weight)
        }
      }
    }
    skinIndex.needsUpdate=skinWeight.needsUpdate=true
  }
  function pose(dt,near,sniff,turn,nap,run,alarm,wash){
    for(const f of rows){
      const {row,fan,pivot,sign}=f
      const level=1-row
      const press=wash.side===sign?wash.wipe:0
      const fold=clamp(press+.45*wash.duck+.36*wash.chest+.38*wash.flank)
      // The pad towards an object leads. The lower fibres trail across
      // the cheek during the wipe and settle last as the paw comes down.
      const sweep=(.221+.021*level)*near+(.053+.009*level)*sniff+.058*sign*turn
        -.082*run-.114*nap-.194*alarm-(.34-.045*level)*fold
      const tilt=.045*near+.022*sniff-(.116-.020*level)*nap
        -.032*alarm-(.13-.05*level)*fold
      const follow=1-Math.exp(-dt*(16+level*2+9*fold))
      f.sweep+=(sweep-f.sweep)*follow
      f.tilt+=(tilt-f.tilt)*follow
      fan.rotation.set(0,-sign*f.sweep,sign*f.tilt,'YXZ')
      fan.position.copy(pivot).applyQuaternion(fan.quaternion).negate().add(pivot)
    }
  }
  return {bind,pose}
}
