// node tests/identity.mjs             • readable profile and front report
// node tests/identity.mjs --json      • same values and status for tooling
import assert from 'node:assert/strict'
import {evaluateIdentity,loadCharacter,measureIdentity,sampleIdentity} from '../model/identity.mjs'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const report=evaluateIdentity(sampleIdentity(cat))
const failures=report.filter(row=>row.status==='fail')
if(process.argv.includes('--json'))console.log(JSON.stringify(report,null,2))
else{
  console.log('H = standing back height, D = pupil spacing, deg = degrees forward from vertical')
  for(const {view,label,unit,status,value,target,delta,limits} of report){
    const format=n=>n.toFixed(unit==='deg'?1:3)
    const change=Number(format(delta))
    const sign=change>0?'+':''
    console.log(status.toUpperCase().padEnd(7),view.padEnd(7),label.padEnd(39),
      format(value),unit,'  target',format(target),'  difference',sign+format(change),'  band',limits.join(' to '))
  }
  console.log(failures.length,'protective failures,',report.filter(r=>r.status==='review').length,'for visual review')
}

if(failures.length)process.exitCode=1
else{
  // Moving or resizing the player in a world must leave the measurements
  // unchanged. All checks below operate on the same final idle frame.
  const {root,body}=cat
  const original=measureIdentity(cat)
  root.position.set(9,-2,11)
  root.rotation.set(.08,1.3,-.03)
  root.scale.setScalar(.37)
  const moved=measureIdentity(cat)
  for(const [name,value] of Object.entries(original))
    assert(Math.abs(moved[name]-value)<1e-6,name+' changed with the world transform')

  // In 9869848 the old head and sculpt together made ear-to-chin
  // height 30% greater. Reproduce that regression on the live skin.
  // Use relative deformation so minor later changes in pose are fine.
  const bones=name=>body.skeleton.bones.filter(b=>b.name===name)
  const [head]=bones('Head'),saved=head.scale.clone()
  head.scale.y*=1.30
  const oversized=measureIdentity(cat)
  head.scale.copy(saved)

  const last=name=>bones(name).sort((a,b)=>a.position.z-b.position.z)[0]
  const hock=last('Hock'),heel=last('Heel')
  // Restore the former 22.86° hock, including the intermediate bones
  // that deform the shin. Leave the other hind leg in its natural bend.
  const height=hock.position.y-heel.position.y
  const shift=heel.position.z-hock.position.z-Math.tan(22.86*Math.PI/180)*height
  for(const {position:p} of bones('Leg')){
    const t=(p.y-heel.position.y)/height
    if(p.x*heel.position.x>0&&p.z<0&&t>0&&t<1)p.z+=t*shift
  }
  hock.position.z+=shift
  const tucked=measureIdentity(cat)
  const failed=(metrics,key)=>evaluateIdentity(metrics).some(m=>m.key===key&&m.status==='fail')
  assert(failed(oversized,'earChin')&&failed(oversized,'crownChin'),
    'The former head height should fail both silhouette checks')
  assert(failed(tucked,'trailingHock'),'The former trailing hock angle should fail')
  assert(failed(tucked,'trailingShin'),'The old shin outline should fail independently')
  assert(!failed(tucked,'forwardHock'),'The forward hind leg should retain its bend')
}
