// The sequence is a fit to one projected observation. Test timing and
// plant order on the actual rig, without treating depth as measured data.
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {createStudio} from '../src/studio.js'
import {createCat} from '../src/cat.js'
import {CAT_SCALE,METRES} from '../src/scale.js'
import {createGround} from '../src/physics.js'
import {sitMotion} from '../src/sit.js'

const ground=createGround(true),v=new Vector3()
assert.deepEqual(sitMotion(-1),sitMotion(0))
assert.deepEqual(sitMotion(83),sitMotion(63))
const near=(a,b,t)=>assert(Math.abs(a-b)<=t,`${a} outside ${b} ± ${t}`)
const observed={peak:35/15,drop:41/15,sweep:52/15}

for(const rate of [30,60,120]){
  const cat=createCat(),{root}=cat
  root.scale.setScalar(CAT_SCALE)
  root.position.set(0,0,50)
  const skeleton=root.children[0].skeleton
  const hip=skeleton.getBoneByName('Thigh'),tip=skeleton.getBoneByName('Tail 28')
  const paws=skeleton.bones.filter(b=>b.name==='Paw')
  assert.equal(paws.length,4)
  let t=0
  const dt=1/rate,pose={terrain:ground,relaxedSit:true}
  function step(action,age,speed=0){
    cat.update(t+=dt,dt,speed,false,action,age,0,pose)
    root.updateMatrixWorld(true)
    for(const bone of [hip,tip,...paws])
      assert(bone.matrixWorld.elements.every(Number.isFinite))
  }
  function measure(relaxed,walk=false){
    pose.relaxedSit=relaxed
    const delay=relaxed?0:26/15
    const rows=[],lifts=new Map(),plants=new Map()
    function checkFeet(at){
      for(const paw of paws){
        const rise=v.setFromMatrixPosition(paw.matrixWorld).y*METRES
        if(rise>.004&&!lifts.has(paw))lifts.set(paw,at)
        if(rise>.0005)plants.delete(paw)
        else if(!plants.has(paw))plants.set(paw,v.clone())
        else assert(v.distanceTo(plants.get(paw))*METRES<.003,'Planted paw slid at '+rate+' Hz')
      }
      assert(plants.size>=2,'Must remain supported by at least two paws')
    }
    for(let i=-2*rate;i<=4.33*rate-delay*rate;i++){
      const age=i*dt
      step(i<0?'':'sit',Math.max(0,age))
      if(i<0)continue
      const at=age+delay
      const {x,y}=v.setFromMatrixPosition(tip.matrixWorld)
      rows.push({at,x,y,hip:v.setFromMatrixPosition(hip.matrixWorld).y})
      checkFeet(at)
    }
    const half=(rows[0].hip+rows.at(-1).hip)*.5
    const peak=rows.reduce((a,b)=>a.y>b.y?a:b).at
    const drop=rows.find(r=>r.hip<half).at
    const sweep=rows.find(r=>r.at>46/15&&r.x>0).at
    near(peak,observed.peak,1/15)
    near(drop,observed.drop,1/15)
    near(sweep,observed.sweep,1/15)
    assert(lifts.size>=3)
    assert(lifts.get(paws[0])<lifts.get(paws[2]),'Hind step precedes first front step')
    const lower=rows.at(-1).hip
    assert((rows[0].hip-lower)*METRES>.074)
    // Toggling sit off at rest needs two distinct hind steps. A straight
    // blend to standing used to drag the trailing paw 126 mm on the floor.
    lifts.clear()
    let prevHeight=lower,halfRise,peakSpeed=0,tipSpeed=0
    const previousTip=v.setFromMatrixPosition(tip.matrixWorld).clone()
    for(let i=0;i<rate;i++){
      step('',i*dt,walk?.3:0)
      if(!walk){
        checkFeet(i*dt)
        const height=v.setFromMatrixPosition(hip.matrixWorld).y
        const speed=(height-prevHeight)*METRES*rate
        // He needs a beat to start lifting his weight off the hocks.
        if(i===0)assert(Math.abs(speed)<.21,`Hip launched at ${speed.toFixed(3)} m/s at ${rate} Hz`)
        if(height>half)halfRise??=(i+1)*dt
        peakSpeed=Math.max(speed,peakSpeed)
        prevHeight=height
        v.setFromMatrixPosition(tip.matrixWorld)
        tipSpeed=Math.max(tipSpeed,v.distanceTo(previousTip)*METRES*rate)
        previousTip.copy(v)
      }
    }
    if(!walk){
      assert(tipSpeed<1.48,'The tip should trail the hips through the rise')
      assert(halfRise>=.115&&halfRise<=.25&&peakSpeed<.565,'Lift with the first hind step')
      assert(lifts.get(paws[1])<lifts.get(paws[0]),'Trailing hind paw steps back first')
      assert.equal(plants.size,4)
    }
    assert(v.setFromMatrixPosition(hip.matrixWorld).y>lower+.087)
    console.log({rate,relaxed,walk,peak,drop,sweep})
  }
  measure(true)
  measure(false)
  measure(false,true)
  for(const stop of [1.81,2.18,2.6,2.764,3.37,3.64]){
    pose.relaxedSit=true
    for(let i=0;i<rate;i++)step('',i*dt)
    for(let i=0;i<rate*stop;i++)step('sit',i*dt)
    for(let i=0;i<rate*.8;i++)step('',i*dt,.483)
    assert(v.setFromMatrixPosition(hip.matrixWorld).y>.207,'Clear the pose while leaving')
  }
}

// The studio blends the filmed sweep with the profile curl. Check the
// actual camera easing in both directions and a coincident idle flick.
const studio=createStudio(),camera=new PerspectiveCamera(24,16/9,.03,150)
const cat=createCat(),chain=cat.root.children[0].skeleton.bones.filter(b=>b.name.startsWith('Tail '))
for(const [from,to,flip,warm] of [
  ['full','full',0,72],['full','profile',84,72],['profile','full',72,72],
  ['profile','profile',0,468],['profile','rear',2,72]
]){
  studio.enter(cat)
  studio.view(from)
  const last=chain.map(b=>b.quaternion.clone()),tip=chain.at(-1).position
  let bend=0,turn=0,sweep,peak=-Infinity,at
  for(let n=-warm;n<=156;n++){
    if(n===flip&&from!==to)to==='rear'?studio.drag(-340,0):studio.view(to)
    studio.frame(n/60,1/60,camera,cat,n>0?'sit':'',Math.max(0,n/60))
    if(n>=0){
      const d=chain.slice(1).map((b,j)=>b.position.clone().sub(chain[j].position))
      for(let j=1;j<d.length;j++)bend=Math.max(bend,d[j].angleTo(d[j-1]))
      for(let j=0;j<chain.length;j++)turn=Math.max(turn,last[j].angleTo(chain[j].quaternion))
      if(tip.y>peak){peak=tip.y;at=n/60}
      if(n>80&&tip.x>0)sweep??=n/60
    }
    chain.forEach((b,j)=>last[j].copy(b.quaternion))
  }
  const name=from+' to '+to
  assert(bend<Math.PI/3,name+' folded the plume through '+(bend*180/Math.PI).toFixed(1)+' degrees')
  assert(turn<Math.PI/4,name+' spun a tail joint through '+(turn*180/Math.PI).toFixed(1)+' degrees')
  if(to==='full'&&from==='full'){
    near(at+26/15,observed.peak,1/15)
    near(sweep+26/15,observed.sweep,1/15)
  }
}
