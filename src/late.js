// Photo Finish. A close landing gets a portrait request. Pass a student
// at the top of a running jump and they get the shot on the first try.
export function createRules(){
  const poses=['sit','roll','stretch','nap']
  const cue={sit:'Sit',roll:'Lounge',stretch:'Stretch',nap:'Nap',meow:'Meow'}
  const request={
    sit:'Wait, let me get my phone!',
    roll:'One for my lock screen?',
    stretch:'Can you fit that tail in the shot?',
    nap:'Just one more. I promise.',
    meow:'Quick, before the bell!'
  }
  const actionShot=[
    'All four paws off the ground!',
    'A blur with a very good tail.',
    'That goes on the noticeboard.',
    'Even the TA wants a copy.'
  ]
  const reply={
    sit:'This goes in the class group.',
    roll:'Did you get the little paws?',
    stretch:'That tail needs panorama mode.',
    nap:'I can tell them he fell asleep.',
    meow:'Good thing I took a video.'
  }
  const close=(a,r)=>a.clear&&a.d<=r
  let flight=null,height=0
  return function step(f){
    const {cat,actors,move,t}=f
    const landed=move==='landing'||move==='pounce'
    // Keep a witnessed leap until touchdown, including the low frame
    // just before all four paws reach the lawn.
    if(flight&&t-flight.t>1.25)flight=null
    if(!flight&&cat.y>.15&&cat.y>height+f.dt){
      flight={x:cat.x,z:cat.z,t}
      for(const a of actors)a.inFrame=false
    }
    // Get a posed portrait first. Bouncing up and down the lane cannot
    // override a request or replace that first encounter.
    // Judge the pass once, just as Hummer starts to descend. A student
    // who sees a later part of the arc can still ask for a portrait.
    // The 42 cm threshold separates a running tap from a pounce or trot.
    const peak=flight&&!flight.passed&&height>.70&&cat.y<height
    if(peak)flight.passed=true
    height=cat.y
    const longJump=landed&&flight&&Math.hypot(cat.x-flight.x,cat.z-flight.z)>4.8
    let lead,score=0,caught=0,noticed=0
    for(const a of actors){
      if(a.won){score++;continue}
      if(peak&&cat.speed>.54&&a.clear&&(a.d+a.lastD)*.5<=1.68)a.inFrame=true
      if(flight)a.lastD=a.d
      // A player who started posing in time gets to finish that pose.
      const posing=a.want&&f.action===a.want&&t-f.age<a.until
      if(!close(a,7.8)||(!posing&&a.until<=t)){
        a.want=''
        a.until=0
      }
      if(longJump&&f.count>0&&!a.want&&a.inFrame&&close(a,6.3)){
        a.won=true
      }else if(landed&&close(a,5.45)){
        if(!a.want&&(!lead||a.d<lead.d))lead=a
      }else if(a.want&&move===a.want&&close(a,6)){
        a.won=true
      }else if(move==='meow'&&!a.want&&close(a,7.5)){
        if(!a.watch)noticed++
        a.until=t+2.9
      }
      if(a.won){
        a.want=''
        a.until=0
        score++
        caught++
      }
    }
    if(landed)flight=null
    // An accurate landing between groups lines up one shared portrait.
    // Ask for a quicker expression when a long pose would miss the bell.
    const pose=lead&&(t>40.8?'meow':poses[lead.id>>1])
    let nearest,shot
    for(const a of actors){
      if(lead&&!a.won&&!a.want&&close(a,5.45)){
        a.want=pose
        a.until=t+(pose==='stretch'?7:5.5)
      }
      a.watch=a.want?1:a.until>t?.9:0
      if(a.won||!a.clear)continue
      if(!nearest||a.d<nearest.d)nearest=a
      if(a.want&&(!shot||a.d<shot.d))shot=a
    }
    if(caught)f.say(score===actors.length?'Our prof in AC 02 liked the photo.':landed?actionShot[(score-1)>>1]:reply[move])
    else if(lead)f.say(request[pose])
    else if(noticed)f.say('Hummer! Over here!')

    f.key=''
    f.guide=''
    f.lead=shot??nearest
    if(!nearest)f.hint=score===actors.length?'Class photo complete':'Find students on the path'
    else if(shot&&shot.d<=6){
      if(f.action===shot.want)f.hint='Hold that pose…'
      else{
        f.key=shot.want
        f.hint=cue[shot.want]+' for the photo'
      }
    }else if(shot)f.hint='Come closer for the photo'
    else if(flight)f.hint='Land near the students'
    else if(nearest.d>8.8){
      f.guide='aim'
      f.hint='Run to the next students'
    }else{
      f.key='jump'
      if(score&&nearest.d>5.45)f.guide='sprint'
      f.hint='Jump near them, then pose'
    }
  }
}
