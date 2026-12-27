import {clamp, randomSeed} from './layout.js'

// Pan a cue relative to Hummer in the last presented camera view. The
// camera can orbit independently while both cats stay perfectly still.
export function panInView(camera,listener,source,near,limit) {
  if(!camera)return 0
  const right=camera.matrixWorld.elements
  const dx=source.x-listener.x,dz=source.z-listener.z
  return clamp((right[0]*dx+right[2]*dz)/Math.max(near,Math.hypot(dx,dz)),-limit,limit)
}

// The two recordings differ by 23 LU. Bring the garden up close when the
// player enters the world, leaving space for the cat in the foreground.
const levels = {
  home:   [.79, 2.4],
  game:   [.63, 6.3],
  photo:  [.48, 5.8],
  studio: [.52, 2.8]
}
const surfaces = ['grass','path','terrace','pool']
const cues = {
  step:      {duration:.16,  peak:.096, cooldown:.055, surface:true},
  takeoff:   {duration:.24,  peak:.14,  cooldown:.105, surface:true},
  land:      {duration:.26,  peak:.22,  cooldown:.105, surface:true},
  catch:     {duration:.18,  peak:.15,  cooldown:.13},
  climb:     {duration:.21,  peak:.115, cooldown:.13},
  slide:     {duration:.34,  peak:.12,  cooldown:.16},
  miss:      {duration:.31,  peak:.122, cooldown:.16},
  hover:     {duration:.078, peak:.061, cooldown:.06},
  shutter:   {duration:.245, peak:.21,  cooldown:.10},
  bell:      {duration:1.45, peak:.18,  cooldown:.46},
  coin:      {duration:.19,  peak:.11,  cooldown:.11},
  wallet:    {duration:.51,  peak:.15,  cooldown:.19},
  splash:    {duration:.68,  peak:.21,  cooldown:.48},
  confirm:   {duration:.19,  peak:.127, cooldown:.06},
  heart:     {duration:.64,  peak:.182, cooldown:.2},
  butterfly: {duration:.44,  peak:.15,  cooldown:.09},
  meow:      {cooldown:.38}
}

// Overlap the tail with the head once, then let Web Audio loop sample-accurately.
// The purr has three full breaths followed by a partial one and 1.2 s of silence.
// Its two quiet exhales line up in phase, so use complementary linear gains there.
function prepareLoop(buffer, name) {
  const rate = buffer.sampleRate, breath = name === 'purr'
  const width = Math.round(rate * (breath ? .18 : name === 'garden' ? 1.35 : .012))
  const end = breath ? Math.round(4.26329*rate) + width : buffer.length
  for (let ch=0; ch<buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i=0; i<width; i++) {
      const j=end-width+i, x=i/(width-1)
      const u=x*x*(3-2*x), k=breath ? 1 : 1/Math.hypot(u,1-u)
      data[j] = k*((1-u)*data[j] + u*data[i])
    }
  }
  return {buffer, loop:true, loopStart:width/rate, loopEnd:end/rate}
}

// Render each small piece of foley to a reusable mono buffer on first use.
// A falling body resonance, filtered friction and individual grains let even
// a very quiet paw tap identify the surface under the cat.
function foley(ctx) {
  const rate=32000, cache=new Map(), rand=randomSeed(706)
  function render(name, surface) {
    const buffer=ctx.createBuffer(1,Math.ceil(cues[name].duration*rate),rate)
    const samples=buffer.getChannelData(0)
    // A resonance sweeps from one frequency to the other. For a brush,
    // use the two frequencies as the cutoffs of a pair of low-pass filters.
    function layer(at,duration,from,to,gain,attack=.003,noise=false) {
      const start=Math.round(at*rate), n=Math.round(duration*rate)
      const rise=Math.min(n*.42,attack*rate)
      const a=1-Math.exp(-2*Math.PI*from/rate), b=1-Math.exp(-2*Math.PI*to/rate)
      let lo=0, hi=0, phase=0
      for(let i=0; i<n && start+i<samples.length; i++) {
        const t=i/n, u=Math.min(1,i/rise), tail=1-t
        const envelope=gain*u*(2-u)*tail*tail
        if(noise) {
          const r=rand()*2-1
          lo+=(r-lo)*a; hi+=(r-hi)*b
          samples[start+i]+=envelope*(hi-lo)
        } else {
          phase+=2*Math.PI*(to+(from-to)*tail**3)/rate
          samples[start+i]+=envelope*Math.sin(phase)
        }
      }
    }
    const brush=(at,d,lo,hi,gain,attack)=>layer(at,d,lo,hi,gain,attack,true)
    function paw(at,gain) {
      layer(at,.073,172,84,.28*gain,.005)
      brush(at,.074,90,910,.95*gain,.004)
      if(surface==='grass') {
        brush(at,.144,640,4150,.47*gain,.009)
        for(let i=0;i<8;i++)brush(at+rand()*.074,.011+rand()*.021,1750,6800,.18*gain,.001)
      } else if(surface==='terrace') {
        layer(at,.091,348,206,.33*gain,.0015)
        layer(at+.008,.107,617,521,.071*gain)
        brush(at,.03,1100,4800,.58*gain,.0014)
        brush(at+.021,.072,450,2300,.27*gain)
      } else if(surface==='pool') {
        brush(at,.138,340,4190,.85*gain,.007)
        for(let i=0;i<5;i++) {
          const f=340+rand()*880
          layer(at+.004+i*.017,.045+rand()*.032,f,f*1.84,.16*gain,.002)
        }
      } else {
        brush(at,.055,420,2700,.64*gain,.0018)
        for(let i=0;i<4;i++)brush(at+rand()*.032,.014,1300,5650,.24*gain,.0008)
      }
    }
    switch(name) {
      case 'step':
        paw(0,1)
        break
      case 'takeoff':
        paw(0,.75)
        brush(.009,.226,300,2510,.86,.047)
        layer(.003,.148,95,224,.207,.012)
        break
      case 'land':
        paw(0,.86)
        paw(.046,.5)
        layer(.003,.203,138,61,.35,.007)
        brush(.01,.235,85,590,1.34,.012)
        break
      case 'catch':
        for(const at of [0,.032]) {
          layer(at,.078,283,135,.23,.002)
          brush(at,.041,390,2220,.61,.0014)
          brush(at+.007,.11,1030,5300,.33,.004)
        }
        break
      case 'climb':
        brush(0,.205,130,1880,1.1,.035)
        brush(.032,.106,700,4100,.49,.009)
        brush(.086,.12,330,2240,.58,.018)
        break
      case 'slide':
        brush(0,.325,235,2160,1,.041)
        for(let i=0;i<9;i++)brush(.016+i*.028,.041,1120,4600,.23*(1-i/12),.004)
        break
      case 'miss':
        brush(0,.247,440,3760,.64,.078)
        brush(.053,.23,156,1290,1.2,.067)
        layer(.07,.166,386,144,.085,.03)
        break
      case 'hover':
        layer(0,.072,584,747,.46,.005)
        brush(0,.038,750,4750,.36,.0017)
        break
      case 'shutter':
        for(const t of [0,.072]){
          brush(t,.039,1460,7410,.9,.001)
          layer(t,.055,618,212,.24,.001)
          brush(t+.015,.075,380,3730,.38,.002)
        }
        break
      case 'bell':
        // The clapper bounces twice on a thin steel bell.
        for(const [t,energy] of [[0,1],[.106,.39],[.198,.15]]){
          brush(t,.022,830,6730,.45*energy,.001)
          for(const [hz,level,len] of [[756,.34,1.22],[762,.14,.94],[1486,.26,1.03],[2412,.21,.79],[3521,.12,.38]])
            layer(t,len,hz+3,hz,level*energy,.002)
        }
        break
      case 'coin':
      case 'wallet':{
        // A short, irregular metal tick. For a completed line, two more
        // contacts and a low cloth scrape as it drops into the pocket.
        const drop=name==='wallet'
        for(const t of drop?[0,.071,.184]:[0]){
          brush(t,.042,1980,6800,.54,.0007)
          layer(t+.002,.14,2219,2136,.37,.001)
          layer(t+.004,.086,3670,3512,.13,.0016)
          layer(t,.114,957,921,.21,.0007)
        }
        if(drop)brush(.13,.35,240,1100,.91,.039)
        break
      }
      case 'splash':
        brush(.004,.65,190,3160,.86,.021)
        brush(.019,.37,290,5170,.77,.085)
        for(let i=0;i<16;i++){
          const when=.047+rand()*.42,rate=244+rand()*891
          layer(when,.044+rand()*.09,rate,rate*2,.07+rand()*.13,.004)
        }
        break
      case 'confirm':
        layer(0,.106,640,298,.22)
        brush(0,.047,340,4200,.52,.001)
        layer(.036,.142,430,833,.42,.008)
        layer(.036,.111,1090,1682,.054)
        break
      case 'heart':
        // Two rounded pulses and a scattering of glassy highlights.
        for(const at of [0,.157]) {
          layer(at,.233,169,76,.22,.01)
          layer(at,.169,357,657,.31,.011)
          brush(at,.131,610,3400,.24,.006)
        }
        layer(.162,.453,1382,1484,.119,.029)
        layer(.17,.286,2226,2300,.041,.014)
        break
      case 'butterfly':
        for(let i=0;i<4;i++) {
          brush(i*.056,.077,1210,6860,.4-i*.058,.019)
          brush(i*.056+.022,.058,2750,9100,.22-i*.044,.01)
        }
        layer(.016,.368,1240,1708,.15,.012)
        layer(.039,.299,2560,2716,.032,.006)
        break
    }
    let max=0
    for(const value of samples)max=Math.max(max,Math.abs(value))
    const scale=cues[name].peak/max
    for(let i=0;i<samples.length;i++) samples[i]*=scale
    return buffer
  }
  let take=0
  return (name,surface)=>{
    const key=cues[name].surface ? name+surface+(name==='step' ? take++%4 : '') : name
    if(!cache.has(key))cache.set(key,render(name,surface))
    return cache.get(key)
  }
}

function ramp(param,value,now,seconds) {
  // Anchor each new fade here. Otherwise a linear ramp after a long hold
  // can start at the end of the *previous* fade and jump almost instantly.
  const current=param.value
  if(param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now)
  else param.cancelScheduledValues(now)
  param.setValueAtTime(current,now)
  param.linearRampToValueAtTime(value,now+seconds)
}

export function createAudio() {
  let ctx, master, limiter, sounds, ready, suspendTimer
  let enabled=true, paused=false, hidden=document.hidden, disposed=false, requested=false
  let mode='home', surface='grass', running=0, stride=0, purring=false, interior=false
  let purr, meow, pendingMeow, nextMew=0
  const voices=new Set(), last=new Map(), tracks={}, recordings={}
  const controller=new AbortController()
  const active=()=>enabled && !paused && !hidden && !disposed

  function play(record,volume,pan=0,rate=1) {
    const source=ctx.createBufferSource(), gain=ctx.createGain()
    Object.assign(source,record)
    source.playbackRate.value=rate
    gain.gain.value=volume
    source.connect(gain)
    const voice={source,gain}
    if(!record.loop || record===recordings.purr) {
      // The cat recordings are close-miked stereo. Center the purr and
      // pan each mew as one point source while preserving the stereo beds.
      gain.channelCount=1
      gain.channelCountMode='explicit'
      voices.add(voice)
    }
    if(!record.loop && ctx.createStereoPanner) {
      voice.pan=ctx.createStereoPanner()
      voice.pan.pan.value=Number.isFinite(pan) ? clamp(pan,-1,1) : 0
      gain.connect(voice.pan).connect(limiter)
    } else gain.connect(limiter)
    source.onended=()=>{
      source.disconnect()
      gain.disconnect()
      voice.pan?.disconnect()
      voices.delete(voice)
      if(meow===voice)meow=null
    }
    source.start()
    return voice
  }
  function finish(voice,duration) {
    const now=ctx.currentTime
    ramp(voice.gain.gain,0,now,duration)
    voice.source.stop(now+duration+.002)
  }
  function mix() {
    const [music,ambience]=levels[mode], now=ctx.currentTime
    if(purring && !purr && recordings.purr) {
      purr=play(recordings.purr,0)
      ramp(purr.gain.gain,.66,now,.13)
    } else if(!purring && purr) {
      finish(purr,.18)
      purr=null
    }
    if(tracks.music)ramp(tracks.music.gain.gain,music*(purr ? .54 : 1)*(interior?.71:1),now,purr ? .19 : .55)
    if(tracks.ambience)ramp(tracks.ambience.gain.gain,ambience*(purr ? .78 : 1)*(interior?.14:1),now,.48)
  }
  async function load(name) {
    const response=await fetch('/'+name+'.mp3',{signal:controller.signal})
    if(!response.ok)return
    const buffer=await ctx.decodeAudioData(await response.arrayBuffer())
    if(disposed)return
    if(name.startsWith('mew')) {
      recordings[name]={buffer}
      if(pendingMeow && ctx.currentTime-pendingMeow.at<.55)
        if(pendingMeow.take==null||name==='mew'+pendingMeow.take) {
          const call=pendingMeow
          pendingMeow=null
          effect('meow',call.pan,call.volume,call.take)
        }
    } else if(name==='purr') {
      recordings.purr=prepareLoop(buffer,name)
      if(purring)mix()
    } else {
      const key=name==='garden'?'ambience':'music'
      tracks[key]=play(prepareLoop(buffer,name),0)
      mix()
    }
  }

  function init() {
    const Context=window.AudioContext || window.webkitAudioContext
    if(!Context)return
    try { ctx=new Context({latencyHint:'interactive'}) }
    catch { return }
    sounds=foley(ctx)
    master=ctx.createGain()
    master.gain.value=0
    // Leave the everyday mix linear. Ease only exceptional overlapping peaks
    // through a soft knee, with headroom for subsequent device resampling.
    limiter=ctx.createWaveShaper()
    limiter.curve=Float32Array.from({length:2049},(_,i)=>{
      const x=i/1024-1, a=Math.abs(x)
      return a<.58 ? x : Math.sign(x)*(.58+.35*Math.tanh((a-.58)/.35))
    })
    limiter.connect(master).connect(ctx.destination)
    ready=Promise.allSettled(['golden-hour','garden','mew0','mew1','purr',...Array.from({length:8},(_,i)=>'mew'+(i+2))].map(load))
  }
  function resume() {
    if(ctx.state!=='running' && ctx.state!=='closed')ctx.resume().catch(()=>{})
  }
  function sync() {
    if(!requested || disposed)return
    if(!ctx && active())init()
    if(!ctx)return
    clearTimeout(suspendTimer)
    if(active()) {
      resume()
      ramp(master.gain,.94,ctx.currentTime,.037)
    } else {
      pendingMeow=null
      if(purring) {
        purring=false
        mix()
      }
      for(const voice of voices)finish(voice,.02)
      meow=null
      last.clear()
      ramp(master.gain,0,ctx.currentTime,.03)
      // Freeze the recording playheads once silent. A quick double toggle
      // can cancel this timer or arrive while suspend() is still settling.
      suspendTimer=setTimeout(()=>{
        if(active() || disposed)return
        ctx.suspend().then(()=>{if(active())resume()}).catch(()=>{})
      },65)
    }
  }
  function unlock() {
    requested=true
    if(!ctx)sync()
    else if(active())resume()
    return ready
  }
  function setEnabled(on) {
    if(enabled===on)return
    enabled=on
    sync()
  }
  function setPaused(on) {
    if(paused===on)return
    paused=on
    sync()
  }
  function setScene(next) {
    if(mode===next || !Object.hasOwn(levels,next))return
    mode=next
    interior=false
    stride=running=0
    purring=false
    if(ctx && !disposed)mix()
  }
  function visibility() {
    hidden=document.hidden
    sync()
  }
  function hidePage() {
    hidden=true
    sync()
  }
  document.addEventListener('visibilitychange',visibility)
  window.addEventListener('pagehide',hidePage)
  window.addEventListener('pageshow',visibility)

  // Spatial calls from visiting cats share a small background voice budget.
  // Never cut off the player's own meow to play one.
  function visitor(take,pan,volume){
    if(!ctx||!active()||!recordings['mew'+take]||!(volume>0))return
    const t=ctx.currentTime
    if(t-(last.get('visitor')??-Infinity)<.36)return
    play(recordings['mew'+take],volume*(take===9?.39:.61),pan,.932+Math.random()*.12)
    last.set('visitor',t)
  }
  function effect(name,pan=0,volume=1,take=null,contact=surface) {
    if(!ctx || !active() || !Object.hasOwn(cues,name) || !(volume>0))return
    const now=ctx.currentTime
    if(take==null && now-(last.get(name) ?? -Infinity)<cues[name].cooldown)return
    if(name==='meow' && take==null && meow?.foreground)return
    const level=Math.min(volume,1.5)
    if(name==='meow') {
      const key=take??(recordings['mew'+nextMew] ? nextMew : 1-nextMew)
      const record=recordings['mew'+key]
      if(!record) {
        pendingMeow={at:now,pan,volume,take}
        return
      }
      if(meow)finish(meow,.046)
      const rate=take==null?.973+Math.random()*.051:.992+Math.random()*.016
      meow=play(record,0,pan,rate)
      meow.foreground=take!=null
      ramp(meow.gain.gain,[.72,.63,.74,.71,.7,.76,.64,.76,.81,.62][key]*level,now,.006)
      if(take==null)nextMew=1-key
    } else {
      const rate=name==='step' ? .872+Math.random()*.22 : .957+Math.random()*.086
      play({buffer:sounds(name,contact)},level,pan,rate)
    }
    last.set(name,now)
  }
  function update(dt,{speed=0,surface:ground='grass',purring:on=false,airborne=false,steps=null,indoors=false}={}) {
    // Hold the last supporting material for a launch, including coyote time.
    if(!airborne)surface=surfaces.includes(ground)?ground:'grass'
    if(!ctx || !active())return
    const audible=!!on && mode!=='home'
    if(audible!==purring||interior!==!!indoors) {
      interior=!!indoors
      purring=audible
      mix()
    }
    if(mode!=='game')return
    if(steps){
      if(!airborne)for(const s of steps)effect('step',-.11*s,(.48+.52*speed)*(s<0?1:.91)*(indoors?.73:1))
      return
    }
    // Same stride and smoothing as the paw animation, one contact per
    // diagonal pair. Advance through jumps without sounding those contacts.
    dt=clamp(dt,0,.055)
    running+=(clamp(speed,0,1)-running)*(1-Math.exp(-15*dt))
    const before=Math.floor(stride)
    stride=(stride+dt*2*(1.42+2.23*running))%2
    if(!airborne && speed>.06 && before!==Math.floor(stride)) {
      const left=stride<1
      effect('step',left?-.11:.11,(.48+.52*running)*(left?1:.91))
    }
  }
  function dispose() {
    if(disposed)return
    disposed=true
    controller.abort()
    clearTimeout(suspendTimer)
    document.removeEventListener('visibilitychange',visibility)
    window.removeEventListener('pagehide',hidePage)
    window.removeEventListener('pageshow',visibility)
    if(!ctx || ctx.state==='closed')return
    ramp(master.gain,0,ctx.currentTime,.02)
    setTimeout(()=>{
      ctx.close().catch(()=>{})
      master.disconnect()
      limiter.disconnect()
      voices.clear()
      for(const key in tracks)delete tracks[key]
      for(const key in recordings)delete recordings[key]
      sounds=purr=meow=null
    },35)
  }
  return {unlock,setEnabled,setScene,setPaused,effect,visitor,update,dispose}
}
