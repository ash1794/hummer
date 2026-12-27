import {Group,Vector3,Quaternion,Euler,Sphere} from 'three'
import {guideHand,studentFigure,studentExpression} from './students.js'
import {PLAN} from './scale.js'

const {abs,atan2,sin,cos,hypot,exp,min,max,PI}=Math
const ease=n=>(n=min(1,max(0,n)),n*n*(3-2*n))
const hold=(t,a,b,c,d)=>ease((t-a)/(b-a))*ease((d-t)/(d-c))
const down=new Vector3(0,-1,0)
const X=-11.7*PLAN,Z=62.41*PLAN
export const lawnSpot={x:X,z:Z}
const place=[
  [4,X-.27,Z-.8,.68],
  [5,X-.06,Z+.77,1.98]
]

// Follow each person's knee and shoe in their own frame. The nearer ankle
// rests ahead of the other so they do not occupy the same patch of grass.
function settle(p,hip,phone){
  for(const s of [-1,1]){
    const bent=!phone&&s<0
    const thigh=p['thigh'+s],shin=p['calf'+s],foot=p['shoe'+s]
    thigh.position.set(hip*s,.179,0)
    shin.position.set(...(bent?[-.237,.662,.442]:[.565*s,s>0?.282:.213,s>0?.48:.49]))
    if(phone)foot.position.set(...(s>0?[-.005,.211,.837]:[.064,.114,.654]))
    else foot.position.set(...(bent?[-.292,.087,.782]:[.185,.107,.972]))
    shin.scale.y=shin.position.distanceTo(foot.position)/.664
    thigh.quaternion.setFromUnitVectors(down,new Vector3().subVectors(shin.position,thigh.position).normalize())
    shin.quaternion.setFromUnitVectors(down,new Vector3().subVectors(foot.position,shin.position).normalize())
    foot.rotation.set(0,bent?-.17:phone?s>0?-1.29:1.4:-.78,phone?.79*s:bent?.018:.59,'YXZ')
  }
}

function companion(group,listeners,gathering,[id,x,z,yaw]){
  const phone=id===4
  const {mesh,part:p,near,far,hip,scale}=studentFigure(id,phone?'phone':'lawn')
  mesh.name=phone?'Mess Lawns · sunset photo':'Mess Lawns · conversation'
  mesh.scale.setScalar(scale)
  mesh.position.set(x,0,z)
  mesh.rotation.y=yaw
  mesh.boundingSphere=new Sphere(new Vector3(0,.83,.34),1.38)
  group.add(mesh)
  settle(p,hip,phone)
  const hands=[-1,1].map(s=>guideHand(p.body,p['arm'+s],p['elbow'+s],p['hand'+s]))
  const wrist=new Vector3(),q=new Quaternion(),e=new Euler()
  const person={id:phone?'lawn-photo':'lawn-friend',x,y:0,z,attention:0,gathering,eye:1.34*scale}
  listeners.push(person)
  let attention=0,turn=0,tilt=0,notice=0,age=0,last=-1,track=0,hello=0,lowered=0,heard=false
  return (t,dt,cat,voice,shadows)=>{
    const dx=cat.x-x,dz=cat.z-z,d=hypot(dx,dz)
    if(t<last||t-last>.5){
      attention=turn=tilt=notice=age=track=hello=lowered=0
      heard=false
    }
    last=t
    if(voice&&d<8.5)notice=3.4
    else notice=max(0,notice-dt)
    const bearing=atan2(dx,dz)-yaw,a=atan2(sin(bearing),cos(bearing))
    const watch=ease((2.4-abs(a))/.92)*max(ease((6.2-d)/2.6),ease(notice/.8))
    if(!heard&&voice&&age>5)age=.31
    heard=voice
    age=watch>.05?age+dt:0
    attention+=(watch*ease((age-(phone?.093:.01))/.24)-attention)*(1-exp(-dt*10.8))
    // Leave enough time for a pose, then lower the phone and look back up.
    // Smooth interruptions as well as arrivals, including leaving mid-gesture.
    track+=(attention*hold(age,.38,1.1,4.98,6.16)-track)*(1-exp(-dt*7))
    if(phone)lowered+=(ease((age-4.77)/1.1)*attention-lowered)*(1-exp(-dt*5))
    hello+=(attention*hold(age,.18,.62,1.11,1.78)-hello)*(1-exp(-dt*9))
    turn+=(attention*max(-1.39,min(1.39,a))-turn)*(1-exp(-dt*6.2))
    tilt+=(attention*atan2(1.04-(cat.y??0),max(.82,d-.55))-tilt)*(1-exp(-dt*5.6))
    person.attention=attention
    if(phone)gathering.available=attention>.32&&d<6.12&&abs(a)<1.65
    const edge=.39/max(.39,d)
    person.x=x+dx*edge;person.z=z+dz*edge
    mesh.castShadow=d<18
    if(d<8)mesh.geometry=near
    if(d>10)mesh.geometry=far

    const t0=t%16.5
    const show=hold(t0,5.2,6.4,8,9.3)
    const snap=1-hold(t0,4.8,6,12,14.1)
    const talk=hold(t0,7.9,8.6,9.52,10.55)
    const aim=phone?(-1.18-.13*sin(t*.36))*(1-show)-.49*show:-.56+1.33*show
    const face=(1-attention)*aim+turn
    const lean=(phone?.086:-.045)+.115*attention+.123*show*(1-attention)+.011*cos(t*2.2+id)
    const nod=phone?.045*sin(4.89*t)*talk:.075*sin(5.8*t)*show
    p.body.position.set(0,.179,0)
    p.body.rotation.set(lean,.36*face,.018*sin(t+id),'YXZ')
    p.hem.rotation.set(-lean,0,0)
    p.head.rotation.set(-lean+(1-attention)*(.31-.41*snap+nod)+tilt,.64*face+.017*sin(t*2.3+id),.038*sin(t*1.8+id)-.116*attention,'YXZ')
    studentExpression(p,id,1-.94*max(0,cos(t*1.436+id))**226,attention*(.67+.33*track))

    for(let i=0;i<2;i++){
      const s=2*i-1
      if(phone&&s>0){
        // The photographer looks first. The lens follows the cat a moment later.
        const sunset=(1-track)*(1-lowered)*snap
        const share=(1-attention)*show
        const pan=-1.23*sunset-.56*share+track*turn
        const pitch=.71-.97*sunset+track*(tilt-.71)
        wrist.set(.208+.452*sin(pan),.62+.414*(sunset+track)-.205*tilt*track,
          .334+.239*cos(pan)-.115*sin(pan))
        q.setFromEuler(e.set(-PI+pitch,pan+2.54*share,-.042,'YXZ'))
      }else{
        const gesture=!phone&&s>0?max(talk*(1-attention),hello):0
        if(phone)wrist.set(-.421,.395,.42)
        else if(s<0)wrist.set(-.238,.827,.417)
        else wrist.set(.472,.442+.382*gesture,.42+.085*gesture)
        q.setFromEuler(e.set(-1.11-.98*gesture,-.64*s,.2*s,'YXZ'))
      }
      hands[i](wrist,q)
    }
    shadows.add(x,.016,z,yaw,.6,.59)
    shadows.add(x+.58*sin(yaw),.016,z+.58*cos(yaw),yaw,.83,.59)
  }
}

export function createLawn(parent,listeners,terrain){
  const group=new Group(),people=[]
  group.name='An evening on Mess Lawns'
  for(const [,x,z,yaw] of place){
    terrain.solid(x,z,.56,.56,1.59).occupied=true
    terrain.solid(x+.53*sin(yaw),z+.53*cos(yaw),.95,1.32,.36).occupied=true
  }
  const gathering={...lawnSpot,portrait:true,available:false}
  const friends=place.map(at=>companion(group,people,gathering,at))
  return (t,dt,cat,voice,shadows)=>{
    const d=hypot(cat.x-X,cat.z-Z)
    if(d>42&&group.parent){
      group.removeFromParent()
      listeners.splice(listeners.indexOf(people[0]),people.length)
    }
    if(d<37&&!group.parent){
      parent.add(group)
      listeners.push(...people)
    }
    if(group.parent)for(const update of friends)update(t,dt,cat,voice,shadows)
  }
}
