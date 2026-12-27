// The route owns every step and score. These students only read its snapshots.
import {Euler,Quaternion,Vector3} from 'three'
import {ActorGroup} from './actors.js'
import {contactShadows} from './life.js'
import {guideHand,studentFigure,studentExpression} from './students.js'
import {CAT_SCALE} from './scale.js'

const {PI,sin,cos,exp,atan2,hypot,abs,min,max,sqrt}=Math
const clamp=(n,a=0,b=1)=>max(a,min(b,n))
const ease=n=>(n=clamp(n),n*n*(3-2*n))
const beat=(t,a,b,c,d)=>ease((t-a)/(b-a))*ease((d-t)/(d-c))
const angle=a=>atan2(sin(a),cos(a))
const down=new Vector3(0,-1,0)
const roles=['A hand to sniff','Chai salute','Books and a wave','Call a friend',
  'A low photograph','Both hands up','A careful bow','Open arms']
const depths=[1,.04,.24,.11,.91,.06,.67,.76]

// The two independent leg bones share a knee. Project a slightly outward
// knee direction onto the plane normal to the hip-to-ankle line.
function legRig(p,s) {
  const thigh=p['thigh'+s],calf=p['calf'+s],shoe=p['shoe'+s]
  const axis=new Vector3(),pole=new Vector3()
  return {thigh,shoe,solve(crouch){
    const a=thigh.position,b=shoe.position,k=calf.position
    axis.subVectors(b,a)
    const bend=sqrt(max(0,.664**2-axis.lengthSq()*.25))
    axis.normalize()
    pole.set(s*(.06+.32*crouch),0,1)
    pole.addScaledVector(axis,-axis.dot(pole)).setLength(bend)
    k.lerpVectors(a,b,.5).add(pole)
    thigh.quaternion.setFromUnitVectors(down,axis.subVectors(k,a).normalize())
    calf.quaternion.setFromUnitVectors(down,axis.subVectors(b,k).normalize())
  }}
}

function walker(root,shadows,id) {
  const {mesh,part:p,near,far,hip,scale,stride}=studentFigure(id,id===4?'phone':'pedestrian')
  mesh.name=roles[id]
  mesh.scale.setScalar(scale)
  mesh.visible=false
  mesh.boundingSphere.radius=2.05
  root.add(mesh)
  const legs=[legRig(p,-1),legRig(p,1)]
  const arms=[-1,1].map(s=>guideHand(p.body,p['arm'+s],p['elbow'+s],p['hand'+s]))
  const wrist=new Vector3(),target=new Vector3(),grip=new Quaternion(),pose=new Quaternion(),e=new Euler()
  const kurta=id===0||id===7
  let last=-1,heading=0,looking=0,attention=0,heard=0,gesture=0,pace=0,pivot=0,previousWin=false
  // Predict the closest ground pass from relative velocity. Commit to
  // one side for the whole crossing. Only the figure and its shadow move.
  let priorX=0,priorZ=0,ground=0,over=0,stepX=0,stepZ=0,lead=1,duration=0,returning=false
  function sidestep(t,cat,a,reset){
    const x=cat.x-a.x,z=cat.z-a.z,r=hypot(x,z),dt=t-last
    // Let the landing settle. If a jump starts before the foot leaves,
    // ease it back instead of sidestepping during the shot.
    ground=!reset&&cat.y<.06?ground+dt:0
    if(reset)over=stepX=stepZ=duration=0
    else if(duration){
      if((over===1&&r>1.55)||(!ground&&over<.31))returning=true
      over=clamp(over+(returning?-dt/.43:dt/duration))
      if(!over)stepX=stepZ=duration=0
    }else if(ground>.21&&dt>0&&r<4.2){
      const vx=(x-priorX)/dt,vz=(z-priorZ)/dt,speed=hypot(vx,vz)
      if(speed>.42){
        const until=-(vx*x+vz*z)/(speed*speed),offset=(x*vz-z*vx)/speed
        // A slow walker needs room for the next planted shoe too.
        const close=until<.47||(r<1.55&&until<1.65)
        if(until>0&&close&&abs(offset)<.75){
          const side=abs(offset)>.025?Math.sign(offset):id%2?1:-1
          const span=side*min(.73,.84-abs(offset))
          stepX=-span*vz/speed
          stepZ=span*vx/speed
          duration=clamp(until*.9,.29,.41)
          lead=stepX*cos(heading)-stepZ*sin(heading)>0?1:-1
          returning=false
        }
      }
    }
    priorX=x;priorZ=z
  }
  function reach(weight,x,y,z,pitch,turn=0,roll=0){
    wrist.lerp(target.set(x,p.body.position.y+y,z),weight)
    grip.slerp(pose.setFromEuler(e.set(pitch,turn,roll,'YXZ')),weight)
  }

  return function animate(t,dt,cat,a){
    const {yaw,gait,won,since}=a
    const reset=last<0||t<last||t-last>.5||previousWin&&!won
    sidestep(t,cat,a,reset)
    const shift=ease(over)
    const x=a.x+stepX*shift,z=a.z+stepZ*shift
    const dx=cat.x-x,dz=cat.z-z,range=hypot(dx,dz)
    mesh.position.set(x,.009,z)
    mesh.visible=range<75
    if(!mesh.visible){last=-1;return}
    mesh.castShadow=range<23
    if(range<10)mesh.geometry=near
    if(range>12)mesh.geometry=far

    const watch=won?1:clamp(a.watch),speed=won?0:clamp(a.speed)
    const focus=range>.12?atan2(dx,dz):yaw
    if(reset){
      attention=watch
      pace=speed
      heading=won&&since>.45?focus:yaw
      looking=gesture=0
      heard=since
      pivot=0
    }
    last=t;previousWin=won
    // The glance leads the shoulders. Finish the step before turning both
    // feet, then follow a passing cat without snapping across the yaw seam.
    attention+=(watch-attention)*(1-exp(-dt*(watch>attention?19:6)))
    // Keep the gesture clock running through a dropped or fading call.
    heard=watch>.08||heard>0&&attention>.01?heard+dt:0
    pace+=(speed-pace)*(1-exp(-dt*14))
    const travel=ease(pace/.86)
    const rotate=attention*(1-travel)*ease(heard/.21)
    const arc=angle(yaw-heading)*(1-rotate)+angle(focus-heading)*rotate
    const turn=clamp(arc*(1-exp(-dt*9)),-dt*6.8,dt*6.8)
    heading+=turn
    pivot+=abs(turn)
    mesh.rotation.y=heading
    // Hold the same shoulder while Hummer crosses directly behind.
    let glance=angle(focus-heading)
    if(abs(glance)>2.48&&glance*looking<0)glance=-glance
    const look=clamp(glance,-1.49,1.49)*attention
    looking+=clamp((look-looking)*(1-exp(-dt*28)),-dt*8,dt*8)
    const listen=attention*(1-ease(since/.34))
    const raise=listen*beat(heard-.029*(id%4),.016,.354,.53,.96)
    gesture+=clamp((raise-gesture)*(1-exp(-dt*18)),-dt*3.6,dt*3.6)
    // Start the smile and hand gesture together on the scoring frame.
    // The hips still settle over two steps.
    const settle=won?ease((since-.045)/.5):0
    const response=won?ease(since/.12):0
    const hello=won?.36*response+.64*ease(since/.35):0
    const burst=won?beat(since,0,.14,.81,1.44):0
    const again=won?beat(since%(3.8+id*.21),.28,.65,1.07,1.62):0
    const relax=won?ease((since-1.21)/.78)*(1-again):0
    const arrive=won?beat(since,0,.12,.16,.32):0
    // Lean apart across the path even when one student faces sideways.
    const lean=won?(id%2?.164:-.164)*beat(since,0,.11,.28,.52):0
    const crouch=depths[id]*settle+.135*arrive+.074*listen
    const cycle=gait/(scale*stride)+id*.413,phase=cycle*PI*2,time=t+id*1.76
    const breath=.011*sin(time*2.45)
    const sway=.032*travel*sin(phase+.07)+breath+.042*settle*sin(time*1.84)
    const twist=.1*travel*cos(phase-.15)+.32*looking+.085*settle*sin(2.32*time)
    const tilt=.045+.019*travel*sin(phase*2)+.095*listen+.61*crouch+.037*settle+breath+lean*sin(heading+twist)
    const back=-.29*crouch
    let height=1.407-.04*travel*(1+cos(2*phase-.49))-.78*crouch

    // Plant each sole for 58% of a distance-driven stride. On winning,
    // settle into a staggered stance one shoe at a time.
    for(let i=0;i<2;i++){
      const s=2*i-1,{thigh,shoe}=legs[i]
      const step=(cycle+(i?0:.5))%1,swing=clamp((step-.58)/.42)
      const toe=ease((step-.425)/.21)*(1-ease((step-.65)/.283))
      const roll=travel*(.49*toe-.195*(1-ease(step/.135)+ease((step-.89)/.11)))
      const brace=won?ease((since-i*.165)/.21):0
      const turning=ease(abs(turn)/max(.001,dt)*.41)*(1-travel)
      // Transfer the leading foot first, then bring the trailing one in.
      const slide=ease((over-(s===lead?0:.36))/.64)
      const delta=(slide-shift)/scale
      const lift=.088*sin(PI*slide)+.13*travel*sin(PI*swing)**2+.079*turning*max(0,s*sin(pivot*3.7))+.073*sin(PI*brace)
      const ay=.087*cos(roll)+max(.304*sin(roll),-.143*sin(roll))+lift
      const az=delta*(sin(heading)*stepX+cos(heading)*stepZ)+travel*stride*(.265-step+ease(swing))+(1-travel)*s*(.04+.126*brace)
      const ax=delta*(cos(heading)*stepX-sin(heading)*stepZ)+s*(hip+.022*(1-travel)+.066*brace)
      const hx=s*hip+sway,hz=back+.032*s*travel*cos(phase)
      height=min(height,ay+sqrt(max(0,1.327**2-(ax-hx)**2-(az-hz)**2)))
      thigh.position.set(hx,0,hz)
      shoe.position.set(ax,ay,az)
      shoe.rotation.set(roll,s*(.075+.23*brace),0,'YXZ')
      if(range<15&&lift<.066){
        const fx=ax*scale,fz=(az+.078)*scale
        shadows.add(x+cos(heading)*fx+sin(heading)*fz,.016,
          z-sin(heading)*fx+cos(heading)*fz,heading+shoe.rotation.y,.135,.31)
      }
    }
    for(const leg of legs){leg.thigh.position.y=height;leg.solve(crouch)}
    shadows.add(x,.013,z,heading,(.48+.09*crouch)*scale,.61*scale)
    p.body.position.set(sway,height,back)
    p.body.rotation.set(tilt,twist,-.78*sway+.029*listen-lean*cos(heading+twist),'YXZ')
    p.hem.rotation.set(-tilt-(kurta?.575:0)*crouch,-twist,.6*sway)
    p.hem.position.set(0,(kurta?.105:.127)*crouch,(kurta?.043:.01)*travel-(kurta?.145:0)*crouch)
    p.hem.scale.set(1+.12*crouch,1,1+(kurta?.165:.046)*travel+.43*crouch)
    const catY=(cat.y+CAT_SCALE*1.07)/scale
    const pitch=atan2(height+1.163*cos(tilt)-catY,max(.34,range/scale-back-1.163*sin(tilt)))
    const nod=(id%2?-.096:.106)*arrive+.036*sin(time*2.3)+.078*again*sin(since*7.8)
    p.head.position.y=1.163+.7*breath
    const friend=id===3&&won?beat(since,.72,.99,1.26,1.74):0
    p.head.rotation.set(-tilt+.024+clamp(pitch,-.34,tilt+.89)*attention+nod,
      looking-twist+.081*(1-attention)*sin(time*.82)-.66*friend,
      .027*sin(time*1.47)+(id%2?-1:1)*(.19*listen+.094*hello),'YXZ')
    const joy=won?.55+.45*response-.21*relax:.55*attention
    studentExpression(p,id,1-.96*max(0,sin(time*1.78))**263,joy)
    if(kurta)p.plait.rotation.set(.13+.1*travel*sin(phase*2)+.19*crouch,-.61*p.head.rotation.y,
      .19*travel*sin(phase-.45)+.08*sin(time))

    for(let i=0;i<2;i++){
      const s=2*i-1
      // Keep both notebooks pinned against the overshirt as the free arm
      // responds. The cup stays level even through a turn or a salute.
      if((id===2||id===6)&&s<0){
        p['arm-1'].rotation.set(-.523,0,-.095)
        p['elbow-1'].rotation.set(-.092,0,1.029)
        p['hand-1'].rotation.set(.33,.43,.065)
        continue
      }
      const swing=s*travel*cos(phase-.216)
      const shoulderZ=back+.774*sin(tilt)-.269*s*sin(twist)
      wrist.set(.383*s+sway,height+.016+.076*abs(swing),shoulderZ+.143-.301*swing)
      grip.setFromEuler(e.set(-.24-.18*swing,s*.142,-s*.071,'YXZ'))
      if(id===1&&s>0){
        reach(1,.349+.134*hello,.353+.027*swing+hello*(.395+.14*burst-.257*relax),.408+.089*hello,-PI/2)
      }else if(id===4&&s>0){
        reach(1,.341,.171+.035*swing,.312,-2.37,-.056)
        const depth=max(.26,range/scale-.769)
        const pitch=atan2(height+.865-catY,depth)
        reach(hello,.224,.64+.05*burst+.022*again*sin(14*since),.697,
          -PI+pitch,.85*looking-atan2(.134,depth),-.044)
      }else{
        if(s===(id===1||id===4?-1:1)){
          // Odd-numbered listeners cup an ear. The others bring a hand up
          // to their chest. Carry it in an arc clear of the shoulder joint.
          const arc=sin(gesture*PI)
          if(id%2)reach(gesture,.431*s,1.014,.095,-2.77,s*.39,-s*.27)
          else reach(gesture,.323*s,.522,.395,-2.236,s*.29,-s*.161)
          wrist.x+=s*.115*arc
          wrist.z+=.265*arc
        }
        if(hello){
          const wave=again*sin(10*since)
          if(id===0||id===6){
            if(s>0)reach(hello,(id===6?.383:.168)+.057*wave,-.07+.063*sin(6*since),.608+.069*burst,-1.15,-.12,.19)
            else reach(hello,-.312,-.037,.262,-.976,.11,-.222)
          }else if(id===1||id===2){
            reach(hello,s*(.571+.12*wave),.929+.205*burst-.449*relax,.316,-2.962+.93*relax,s*1.325,s*(.21+.31*wave))
          }else if(id===3){
            if(s<0)reach(hello,-.683,1.101+.124*burst-.478*relax,.156,-2.772+.495*wave+relax,-1.28,-.464)
            else reach(hello,.369,.226,.662,-.87,.26,.077)
          }else if(id===4){
            reach(hello,-.024,.624,.658,-2.309,-.14,.473)
          }else if(id===5){
            const pump=burst*.241+.099*wave-.391*relax
            reach(hello,s*(.603+.048*sin(time*2)),1.043+pump,.228,-2.902,s*.625,s*.374)
          }else{
            reach(hello,s*(.453+.115*burst-.096*again),.247+.045*sin(time*3.4),
              .647,-1.532,-s*.44,s*.205)
          }
        }
      }
      arms[i](wrist,grip)
    }
  }
}

export function createBellCast(scene){
  const root=new ActorGroup()
  root.name='Late to class'
  const shadows=contactShadows(root,3*roles.length)
  const students=roles.map((_,id)=>walker(root,shadows,id))
  let active=true
  shadows.begin()
  scene.add(root)
  return {
    update(t,dt,catPosition,actors){
      if(!active)return
      shadows.begin()
      if(actors.length<students.length)for(const m of root.children)if(m.isSkinnedMesh)m.visible=false
      for(const actor of actors)students[actor.id](t,dt,catPosition,actor)
      shadows.finish()
    },
    dispose(){
      if(!active)return
      active=false
      root.removeFromParent()
      shadows.dispose()
      // The outfit geometries and fabric also dress regular campus walkers.
      for(const mesh of root.children)mesh.skeleton.dispose()
      root.clear()
    }
  }
}
