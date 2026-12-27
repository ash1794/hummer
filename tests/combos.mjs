// node --test tests/combos.mjs
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Group} from 'three'
import {combos,discover,lineName,scarves,scoreContext,wallet} from '../src/combos.js'
import {actions,cats,readingLedge} from '../src/layout.js'
import {createGround,motor} from '../src/physics.js'
import {restore} from '../src/progress.js'
import {CAT_SCALE,fromMetres} from '../src/scale.js'

// Independent expectations for the first recognisable frame of each pose.
const marks={meow:.35,purr:1.02,sit:.79,roll:2.13,groom:2.01,stretch:3.25,nap:1.26,loaf:1.12}
const outside={area:'Central Pathway',site:'Central Pathway',hint:''}
const still={events:[],speed:0,jumping:false}
const room=(name,action)=>({site:name,room:name,spot:action?{action}:null})
const lawn={site:'Mess Lawns',area:'Mess Lawns',grass:true}

function session(saved){
  const purse=wallet(saved),writes=[],sounds=[]
  const run=combos(purse,()=>writes.push(structuredClone(purse)),(kind,points)=>sounds.push([kind,points]))
  const tick=(dt,action='',age=0,place={},motion=still)=>
    run.update(dt,action,age,motion,{...outside,...place})
  // Advance in normal frame increments and land exactly on the requested age.
  function advance(seconds,action='',place={},age=0,motion=still){
    const n=Math.ceil(seconds*60)
    for(let i=1;i<=n;i++)tick(seconds/n,action,age+(i===n?seconds:seconds*i/n),place,motion)
    return run.frame
  }
  function act(id,place,invite){
    run.start(id,invite)
    return advance(marks[id],id,place)
  }
  function event(name,place,motion){
    return tick(1/60,'',0,place,{...still,events:[name],...motion})
  }
  function jump(place,motion){
    event('takeoff',place,{jumping:true})
    return event('land',place,motion)
  }
  return {...run,purse,writes,sounds,tick,advance,act,event,jump}
}

test('Only deliberate poses earn once, at the characteristic frame',()=>{
  for(const [id,mark] of Object.entries(marks)){
    const s=session()
    s.advance(mark+.05,id) // Same pose from idling.
    s.start(id)
    s.advance(mark-.001,id)
    s.tick(.001) // Cancel one millisecond early.
    s.advance(mark,id)
    s.start(id)
    s.advance(mark-.001,id)
    assert.equal(s.frame.event,0,id)
    s.tick(.001,id,mark)
    s.advance(.45,id,{},mark)
    assert.equal(s.frame.count,1,id)
    assert.equal(s.sounds.filter(([kind])=>kind==='move').length,1,id)
    assert.equal(s.frame.active,id!=='nap'&&id!=='loaf',id)
    assert.deepEqual(s.writes.at(-1),s.purse,id)
    assert.equal(s.writes.length,s.sounds.length)
  }
  const s=session()
  s.start('sit')
  s.start('')
  s.advance(1,'sit')
  for(const turn of [-1,1])s.advance(4,'',{},0,{...still,turn,speed:.8})
  assert.deepEqual(s.writes,[])
})

test('A move started inside six seconds can finish late, but cancelling spends the elapsed time',()=>{
  for(const cancel of [true,false]){
    const s=session()
    s.act('roll')
    s.advance(5.98)
    s.start('stretch')
    s.advance(3.24,'stretch')
    assert.equal(s.frame.active,true)
    assert.equal(s.frame.remaining,0)
    if(cancel){
      s.tick(.01)
      assert.equal(s.frame.kind,'bank')
      assert.deepEqual(s.purse.bestLine,['roll'])
      assert.equal(s.purse.coins,4)
    }else{
      s.tick(.01,'stretch',3.25)
      assert.equal(s.frame.link,'Sun salutation')
      assert.equal(s.frame.remaining,1)
      s.advance(actions.stretch.duration-3.26,'stretch',{},3.25)
      assert.equal(s.frame.remaining,1)
      s.advance(6.02)
      assert.equal(s.frame.kind,'bank')
      assert.equal(s.purse.coins,28)
    }
  }
  const late=session()
  late.act('roll')
  late.advance(6.02)
  late.act('stretch')
  assert.equal(late.frame.count,1)
  assert.equal(late.frame.link,'')
})

test('A declined call pauses the timer briefly and sitting cannot hold it forever',()=>{
  const s=session()
  s.act('sit')
  s.advance(1.19,'sit',{},marks.sit)
  assert.equal(s.frame.remaining,1)
  s.advance(1,'sit',{},1.98)
  const remaining=s.frame.remaining
  assert.ok(remaining<.85&&remaining>.82)
  s.declined()
  s.advance(1)
  assert.equal(s.frame.remaining,remaining)
  s.advance(.25)
  assert.ok(s.frame.remaining<remaining)
  assert.deepEqual(s.sounds,[['move',2]])
})

test('Repeating the same move cannot refill a chain or restart it during the 22-second cooldown',()=>{
  const s=session()
  s.act('meow')
  s.act('purr')
  s.act('meow')
  assert.equal(s.frame.count,2)
  assert.ok(s.frame.remaining<.95)
  s.finish()
  s.advance(20.2)
  s.act('meow') // 21.92s since the original reward.
  assert.equal(s.frame.active,false)
  assert.equal(s.purse.coins,10)
  s.act('meow')
  assert.equal(s.purse.coins,12)
  s.act('meow',lawn)
  assert.equal(s.purse.coins,14)
  s.act('meow')
  assert.equal(s.purse.coins,14)
})

test('Even after 22 seconds the same move at the same spot cannot pay twice in one chain',()=>{
  const s=session()
  s.act('roll')
  s.advance(3.2,'roll',{},marks.roll)
  s.advance(5)
  s.act('stretch')
  s.advance(5.5,'stretch',{},marks.stretch)
  s.advance(4)
  s.act('roll')
  assert.equal(s.frame.count,2)
  assert.deepEqual(s.sounds,[['move',4],['move',10],['bank',28]])
})

test('The first suggested combo agrees with the guide on the path and on the grass',()=>{
  for(const grass of [false,true]){
    const s=session(),lawn={...outside,area:'Mess Lawns',site:'Mess Lawns',grass}
    s.act('roll',lawn)
    assert.match(s.frame.hint,/^T · .*stretch/i)
    s.act('stretch',lawn)
    assert.match(s.frame.hint,/^L · .*Sphinx/i)
    s.act('loaf',lawn)
    assert.equal(s.frame.active,false)
    assert.equal(s.frame.unlock,'Brick bandana')
  }
})

test('Base coins save immediately and only the unbanked bonus is paid at the finish',()=>{
  const s=session()
  s.act('roll')
  s.act('stretch')
  s.act('loaf')
  assert.deepEqual(s.writes.map(w=>w.coins),[4,14,17,51])
  assert.deepEqual(s.sounds,[['move',4],['move',10],['move',3],['unlock',51]])
  assert.equal(s.frame.unlock,'Brick bandana')
  assert.equal(s.frame.newBest,true)
  assert.deepEqual(s.purse.bestLine,['roll','stretch','loaf'])
  assert.equal(lineName(s.purse.bestLine),'Lounge → Stretch → Sphinx')
  assert.equal(s.purse.longest,3)
  s.finish()
  assert.equal(s.writes.length,4)
  s.advance(3.8)
  assert.deepEqual(s.frame.labels,[])
  assert.equal(s.frame.kind,'')
})

test('A discovery during a combo earns one unmultiplied credit and one bandana',()=>{
  const s=session({coins:22})
  s.act('roll')
  assert.match(discover(s.purse,'butterfly','Found'),/Brick/)
  s.advance(.1)
  assert.equal(s.frame.coins,31)
  assert.equal(s.frame.total,4)
  s.act('stretch')
  s.act('loaf')
  assert.deepEqual([s.purse.coins,s.purse.best,s.frame.kind,s.frame.unlock],[78,51,'bank',''])
  const capped=wallet({coins:999999998})
  assert.match(discover(capped,'perch','Library'),/\+1$/)
  assert.equal(discover(capped,'room','Mess'),'Mess')
  assert.equal(capped.coins,999999999)
})

test('The multiplier caps at five, the HUD shows three labels and the best line keeps eight IDs',()=>{
  const s=session()
  const sequence=['meow','sit','roll','stretch','groom','purr','meow','sit','nap']
  for(const [i,id] of sequence.entries()){
    s.act(id,i>=6?lawn:outside)
    assert.equal(s.frame.multiplier,Math.min(i+1,5))
    assert.equal(s.frame.total,s.frame.base*s.frame.multiplier)
    assert.equal(s.frame.labels.length,Math.min(3,i+1))
  }
  assert.equal(s.purse.longest,9)
  assert.deepEqual(s.purse.bestLine,sequence.slice(0,8))
  const saved=structuredClone(s.purse)
  s.act('loaf')
  assert.equal(s.purse.best,saved.best)
  assert.deepEqual(s.purse.bestLine,saved.bestLine)
  assert.equal(s.frame.newBest,false)
})

test('Entering free roam settles an active chain and clears unfinished poses and jumps',()=>{
  // game.roam(true) calls finish(). While roaming the game sends no start
  // or update calls. Resume with a pose or landing already in progress.
  for(const active of [false,true]){
    for(const jump of [false,true]){
      const s=session()
      if(active){s.act('meow');s.act('sit')}
      if(jump)s.start('pounce')
      else{s.start('stretch');s.advance(2,'stretch')}
      s.finish()
      assert.equal(s.frame.active,false)
      assert.equal(s.purse.coins,active?8:0)
      const writes=s.writes.length
      if(jump)s.event('land',lawn)
      else s.advance(2,'stretch',{},2)
      assert.equal(s.writes.length,writes)
      s.act('groom')
      assert.equal(s.frame.count,1)
    }
  }
})

test('Invitations remember the cat at launch, including a pounce that lands on grass',()=>{
  for(const cat of cats){
    const s=session()
    const place={site:cat.area,area:cat.area,grass:true}
    if(cat.action==='pounce'){
      s.start('pounce',cat)
      s.event('takeoff',place,{jumping:true})
      assert.equal(s.purse.coins,0)
      s.event('land',place)
      assert.equal(s.frame.labels[0],'Race '+cat.name)
    }else{
      s.act(cat.action,place,cat)
      assert.equal(s.frame.labels[0],'Hello '+cat.name)
    }
    s.finish()
    assert.equal(s.purse.coins,10,cat.name)
    assert.deepEqual(s.purse.bestLine,[cat.action])
  }
  const wrong=session()
  wrong.act('sit',outside,cats[0])
  assert.equal(wrong.purse.coins,2)
})

test('An invitation takes priority over students or other cats sharing the same spot',()=>{
  for(const cat of cats.filter(c=>c.action==='meow'||c.action==='purr')){
    for(const audience of [{heard:0},{heard:'visitor2',visitor:'visitor2',reply:true}]){
      const s=session()
      s.act(cat.action,{...audience,area:cat.area,site:cat.area},cat)
      assert.equal(s.frame.labels[0],'Hello '+cat.name)
      assert.equal(s.frame.base,10)
      assert.deepEqual(s.purse.discoveries,[])
    }
  }
})

test('Only a visible, nearby, attentive student hears the call',()=>{
  const terrain=createGround(true),p={x:0,y:0,z:0}
  const person={id:0,x:0,y:0,z:fromMetres(3.44),attention:.33}
  const world={terrain,listeners:[person],perches:[]}
  const context=()=>scoreContext(world,p,'Atrium',null,'path')
  assert.equal(context().heard,0)
  person.attention=.32
  assert.equal(context().heard,null)
  assert.match(context().hint,/Meow hello/)
  person.attention=1
  person.z=fromMetres(3.46)
  assert.equal(context().hint,'')
  person.z=4
  person.y=2.71
  assert.equal(context().heard,null)
  person.y=0
  const closer={id:1,x:0,y:0,z:3,attention:1}
  world.listeners.push(closer)
  assert.equal(context().heard,1)
  closer.attention=0
  assert.equal(context().heard,0)
  terrain.solid(0,1.5,3,.5,4)
  assert.equal(context().heard,null)
  assert.equal(context().hint,'')
})

test('Only a response at the tea table earns Chai for three',()=>{
  const s=session(),p={x:0,y:0,z:0}
  const guest={id:'dhaba-friend',teaTable:true,x:1,y:0,z:1,attention:1}
  const world={terrain:createGround(true),listeners:[guest],perches:[]}
  const context=peer=>scoreContext(world,p,'Dhaba',null,'path',peer)
  assert.equal(s.act('meow',context()).labels[0],'A little wave')
  assert.match(s.frame.hint,/Sit for chai/)
  assert.equal(s.act('sit',context()).link,'Chai for three')
  s.finish()
  assert.equal(s.purse.coins,42)
  assert.deepEqual(wallet(s.writes.at(-1)).discoveries,['Chai for three'])
  for(const other of [{...context(),heard:'passerby'},{...context(),site:'Mess'},context({d:.7,slot:1})]){
    const change=session()
    change.act('meow',context())
    assert.notEqual(change.act('sit',other).link,'Chai for three')
  }
  const peer=session(),cat=context({d:.5,slot:1})
  assert.equal(peer.act('meow',cat).labels[0],'Cat hello')
  assert.equal(peer.act('sit',cat).link,'')
  guest.teaTable=false
  assert.equal(session().act('meow',context()).labels[0],'Student hello')
})

test('The reader and book rewards follow a particular reader and an actual page',()=>{
  const world={terrain:createGround(true),books:[{x:2,y:1.26,z:-1,yaw:Math.PI/2}],perches:[]}
  const at=(x,y,z,place='library')=>scoreContext(world,{x,y,z},'HDFC Library',place,'desk')
  const r=session(),reader={...at(1,0,0),heard:1}
  assert.equal(r.act('meow',reader).labels[0],'A reader looks up')
  assert.match(r.frame.hint,/Sit quietly/)
  assert.equal(r.act('sit',reader).link,'Study break')
  for(const pose of ['nap','loaf']){
    const s=session(),page=at(2.1,1.302,-.58)
    assert.match(page.hint,/Keep their place/)
    assert.equal(s.act(pose,page).labels[0],'Living bookmark')
    assert.equal(s.purse.coins,7)
    for(const elsewhere of [at(2,0,-1),at(2,1.38,-1),at(2.4,1.3,-1),at(2,1.3,-1,'lecture')]){
      assert.notEqual(session().act(pose,elsewhere).labels[0],'Living bookmark')
    }
  }
})

test('Student hello, slow blink, purr and Sphinx form a four-move conversation',()=>{
  const s=session(),student={heard:0}
  s.act('meow',student)
  assert.equal(s.frame.labels[0],'Student hello')
  assert.match(s.frame.hint,/Sit for a slow blink/)
  s.act('sit',student)
  assert.equal(s.frame.link,'Office hours')
  assert.equal(s.frame.blink,0)
  s.advance(.42,'sit',student,marks.sit)
  assert.equal(s.frame.blink,1)
  s.advance(.72,'sit',student,marks.sit+.42)
  assert.equal(s.frame.blink,0)
  s.act('purr',student)
  assert.equal(s.frame.link,'Fast friends')
  assert.deepEqual(s.frame.labels,['Student hello','Slow blink','Heard a purr'])
  assert.match(s.frame.hint,/Rest to finish/)
  s.act('loaf',student)
  assert.deepEqual(s.purse.discoveries,['Office hours','Fast friends'])
  assert.deepEqual(s.purse.bestLine,['meow','sit','purr','loaf'])
  assert.equal(s.purse.coins,144)
  assert.equal(s.frame.unlock,'Jamun bandana')
  for(const next of [{heard:1},{heard:0,site:'Atrium'}]){
    const stranger=session()
    stranger.act('meow',student)
    stranger.act('sit',next)
    assert.equal(stranger.frame.link,'')
    assert.equal(stranger.advance(.41,'sit',next,marks.sit).blink,0)
  }
})

test('A nearby visitor can reply with a duet and a shared purr',()=>{
  const world={terrain:createGround(true),perches:[]}
  const near=d=>scoreContext(world,{x:0,y:0,z:0},'Atrium',null,'path',{d:fromMetres(d),slot:0,move:'meow'})
  assert.equal(near(2.41).heard,null)
  const s=session(),peer=near(2.39)
  assert.equal(s.act('meow',peer).link,'Duet')
  assert.equal(s.act('purr',peer).link,'Fast friends')
  assert.deepEqual(s.purse.discoveries,['Duet','Fast friends'])
})

test('All six room interiors recognise their own spots even when an invitation hint is hidden',()=>{
  const examples={
    library:{nap:'Window nap',loaf:'Quiet reading'},
    dining:{sit:'Saved a seat',stretch:'Sunny sill'},
    lecture:{meow:'Class comment',sit:'Front row'},
    auditorium:{meow:'Mic check',roll:'Curtain call'},
    student:{sit:'Movie night',nap:'Courtyard nap'},
    commons:{loaf:'Blue armchair',stretch:'Study stretch'}
  }
  const terrain=createGround(true),p={x:0,y:0,z:0}
  for(const [slug,spots] of Object.entries(examples))for(const [action,label] of Object.entries(spots)){
    const world={terrain,spotAt:()=>({action}),nearby:()=>undefined}
    const place=scoreContext(world,p,'Mess Lawns',slug,'grass')
    assert.equal(place.grass,false)
    assert.equal(place.site,slug)
    const s=session()
    s.act(action,place)
    assert.equal(s.frame.labels[0],label,slug)
    assert.equal(s.purse.coins,11,slug)
  }
})

test('Stage, lecture and amphitheatre links depend on the venue',()=>{
  const stage=session()
  stage.act('meow',room('auditorium','meow'))
  assert.equal(stage.act('roll',room('auditorium','roll')).link,'Standing ovation')
  assert.equal(stage.act('stretch',room('auditorium')).link,'Take a bow')
  const lecture=session()
  lecture.act('sit',room('lecture','sit'))
  assert.equal(lecture.act('meow',room('lecture','meow')).link,'Final answer')
  const other=session()
  other.act('sit',outside)
  assert.equal(other.act('meow',room('lecture','meow')).link,'')
  assert.equal(other.act('roll',room('auditorium','roll')).link,'')
  const theatre=session(),steps={area:'Amphitheatre',site:'Amphitheatre'}
  theatre.act('meow',steps)
  assert.equal(theatre.act('roll',steps).link,'Encore')
  assert.equal(session().act('meow',{area:'Atrium'}).labels[0],'Atrium echo')
  assert.equal(session().act('purr',{area:'Dhaba'}).labels[0],'Chai break')
})

test('Bench, perch, lawn and indoor landings enable different follow-up moves',()=>{
  const terrain=createGround(true),seat=terrain.bench(0,0)
  const world={terrain,perches:[{x:4,y:1.4,z:0,name:'Lookout'}]}
  const at=(x,y)=>scoreContext(world,{x,y,z:0},'Courtyard',null,'terrace')
  const bench=at(0,seat.h),perch=at(4,1.4)
  assert.ok(bench.bench)
  assert.equal(at(0,seat.h+.06).bench,null)
  assert.equal(perch.perch,'Lookout')
  assert.equal(at(4,1.5).perch,null)
  for(const [place,id,link,points] of [
    [bench,'sit','Front-row seat',10],
    [bench,'stretch','Golden hour',10],
    [perch,'meow','Room with a view',8],
    [lawn,'roll','Soft landing',5],
    [{...room('library','loaf'),elevated:true},'loaf','Study break',8],
    [{...room('dining','sit'),elevated:true},'sit','Lunch break',8]
  ]){
    const s=session()
    s.jump(place)
    assert.equal(s.purse.coins,points,link)
    assert.equal(s.act(id,place).link,link)
    assert.deepEqual(s.purse.discoveries,[link])
  }
  const different=session()
  different.jump(bench)
  assert.equal(different.act('sit',{bench:'another',site:'another'}).link,'')
})

test('Repeated full routines raise the balance without duplicating discoveries',()=>{
  const s=session()
  for(let i=1;i<=2;i++){
    for(const id of ['roll','stretch','groom','nap'])s.act(id)
    assert.deepEqual(s.purse.discoveries,['Sun salutation','Clean sweep','Bedtime ritual'])
    assert.equal(s.purse.coins,128*i)
    assert.equal(s.purse.combos,i)
    assert.equal(s.frame.newBest,i===1)
    s.advance(23)
  }
})

test('A standing hop pays nothing, a running leap pays once and a pounce keeps its name',()=>{
  const s=session()
  s.event('land',lawn)
  s.jump(outside,{speed:.1})
  assert.equal(s.purse.coins,0)
  s.jump(outside,{speed:.11})
  s.event('land',lawn)
  assert.equal(s.purse.coins,3)
  s.start('pounce')
  assert.equal(s.frame.count,1)
  s.jump(outside,{speed:.7})
  assert.deepEqual(s.frame.labels,['Running leap','Pounce'])
  s.finish()
  assert.equal(s.purse.coins,14)
  assert.deepEqual(s.purse.bestLine,['leap','pounce'])
  assert.equal(lineName(s.purse.bestLine),'Running leap → Pounce')
})

test('A banked chain keeps its real landing labels without inventing a named combo',()=>{
  const s=session()
  s.jump({bench:'Library seat'})
  s.jump(outside,{speed:2})
  assert.deepEqual(s.frame.labels,['Bench landing','Running leap'])
  s.finish()
  const saved=wallet(s.writes.at(-1))
  assert.deepEqual([saved.coins,saved.best,saved.longest],[26,26,2])
  assert.equal(saved.combos,1)
  assert.deepEqual(saved.discoveries,[])
  assert.deepEqual(saved.bestLine,['bench','leap'])
  assert.equal(lineName(saved.bestLine),'Bench landing → Running leap')
  const other=session()
  other.jump(lawn)
  other.jump({perch:'Library roof'})
  other.finish()
  assert.equal(lineName(wallet(other.purse).bestLine),'Lawn landing → High landing')
  assert.equal(lineName(wallet({best:10,bestLine:['race']}).bestLine),'Race landing')
  assert.equal(lineName(wallet({best:26,bestLine:['landing','landing']}).bestLine),'Jump ×2')
  assert.equal(lineName(['sit','landing','landing','nap']),'Sit → Jump ×2 → Nap')
})

test('Only banked multi-move chains count, once per finish and across reloads',()=>{
  // No historical count can be inferred from a best line or named links.
  const legacy={coins:56,best:26,longest:2,bestLine:['landing','landing'],discoveries:['Duet']}
  const s=session(legacy)
  assert.equal(s.purse.combos,0)
  s.jump({bench:'Library seat'})
  s.jump(outside,{speed:2})
  assert.equal(s.writes.at(-1).combos,0)
  s.advance(6.2)
  assert.equal(s.writes.at(-1).combos,1)
  s.finish()
  s.finish(true)
  assert.equal(s.purse.combos,1)
  const reloaded=session(s.writes.at(-1))
  reloaded.jump(lawn)
  reloaded.jump({perch:'Library roof'})
  reloaded.finish()
  reloaded.finish()
  assert.equal(reloaded.writes.at(-1).combos,2)
  assert.deepEqual(reloaded.purse.discoveries,['Duet'])
  reloaded.act('nap')
  assert.equal(reloaded.writes.at(-1).combos,2)
  reloaded.act('roll')
  reloaded.act('stretch')
  reloaded.event('miss')
  reloaded.finish()
  assert.equal(reloaded.frame.kind,'miss')
  assert.equal(reloaded.writes.at(-1).combos,2)
  for(const combos of [null,{},'2',.25,Infinity,NaN,-1])assert.equal(wallet({combos}).combos,0)
  assert.equal(wallet({combos:1e10}).combos,999999999)
})

test('Holding a ledge only stops the clock briefly and stale flights cannot claim a later landing',()=>{
  const s=session()
  s.act('meow')
  s.event('takeoff')
  s.event('catch')
  s.advance(1.5,'',{},0,{...still,jumping:true})
  assert.equal(s.frame.remaining,1)
  s.advance(.3,'',{},0,{...still,jumping:true})
  assert.ok(s.frame.remaining<1)
  s.advance(1.3)
  s.event('land',lawn)
  assert.equal(s.purse.coins,2)
})

test('A splash cancels a flight, preserving base coins without a multiplier or new record',()=>{
  const s=session({best:9,longest:2,bestLine:['roll','sit']})
  s.act('roll')
  s.act('stretch')
  assert.equal(s.frame.total,28)
  s.event('takeoff')
  s.event('land',lawn,{swimPhase:'splash'})
  s.tick(1/60,'',0,lawn,{...still,swimPhase:'splash'})
  assert.equal(s.sounds.length,3)
  assert.deepEqual(s.sounds.at(-1),['miss',14])
  assert.equal(s.purse.coins,14)
  assert.equal(s.purse.best,9)
  assert.deepEqual(s.purse.bestLine,['roll','sit'])
  assert.equal(s.frame.newBest,false)
})

test('A miss followed by an immediate bank keeps the base once and retires the promised bonus',()=>{
  // One run reaches Brick on base points. The other would need the bonus.
  for(const coins of [24,27]){
    const s=session({coins})
    s.act('meow')
    s.act('sit')
    assert.equal(s.frame.total,8)
    s.event('takeoff')
    s.event('catch')
    s.event('miss')
    s.finish()
    s.event('land',lawn)
    assert.equal(s.frame.kind,'miss')
    assert.equal(s.frame.amount,4)
    assert.equal(s.frame.unlock,coins===27?'Brick bandana':'')
    assert.equal(s.frame.active,false)
    assert.deepEqual(s.sounds,[['move',2],['move',2],['miss',4]])
    assert.deepEqual(s.writes.map(w=>w.coins),[coins+2,coins+4,coins+4])
    assert.equal(s.purse.best,0)
    assert.equal(s.purse.longest,0)
    s.act('nap')
    assert.equal(s.frame.amount,3)
    assert.equal(s.frame.kind,coins===24?'unlock':'bank')
    assert.equal(s.purse.coins,coins+7)
    assert.deepEqual(s.purse.bestLine,['nap'])
  }
})

test('The Footnote motor awards one ledge catch after a pull-up and none after a drop',()=>{
  const terrain=createGround(),root=new Group()
  const {x,z,w,d,h}=readingLedge
  terrain.solid(x,z,w,d,h).readingLedge=true
  root.scale.setScalar(CAT_SCALE)
  const move=motor(root,terrain),friend=cats.find(cat=>cat.ledge)
  const world={terrain,perches:[]}
  for(const drop of [false,true]){
    const s=session(),events=[]
    s.act('meow')
    s.act('sit')
    move.reset(friend.x,friend.z,Math.PI)
    move.jump(true)
    for(let i=0;i<150;i++){
      const m=move.frame(1/60,0,drop&&move.state.holding?1:0)
      events.push(...m.events)
      const f=scoreContext(world,root.position,friend.area,null,'terrace')
      s.tick(1/60,'',0,f,m)
      if(m.holding){
        assert.equal(s.frame.count,2,'hanging earns nothing before a pull-up')
        if(!drop)move.releaseJump()
      }
    }
    s.finish()
    assert.deepEqual(events,['takeoff','catch',drop?'miss':'climb','land'])
    if(drop){
      assert.equal(s.purse.coins,4)
      assert.deepEqual(s.sounds.at(-1),['miss',4])
      assert.deepEqual(s.purse.bestLine,[])
    }else{
      assert.equal(s.purse.coins,48)
      assert.deepEqual(s.sounds.slice(-2),[['move',12],['unlock',48]])
      assert.equal(lineName(s.purse.bestLine),'Meow → Sit → Ledge catch')
    }
  }
})

test('Each bandana unlocks at its threshold and stays optional after restoring a save',()=>{
  assert.deepEqual(scarves.map(s=>s.cost),[30,140,360,720])
  for(const [worn,{name,cost}] of scarves.entries()){
    assert.equal(wallet({worn,coins:cost-1}).worn,-1)
    const s=session({coins:cost-2})
    s.act('meow')
    s.finish()
    assert.equal(s.frame.unlock,name+' bandana')
    assert.equal(s.purse.worn,-1)
    const saved={version:1,purse:{...s.purse,worn}}
    assert.equal(restore([],saved).purse.worn,worn)
    const repeat=session(saved.purse)
    repeat.act('meow')
    repeat.finish()
    assert.equal(repeat.frame.kind,'bank')
    assert.equal(repeat.purse.worn,worn)
  }
})

test('Old saves keep progress and malformed balances, names and action IDs are sanitised',()=>{
  const empty=wallet()
  assert.deepEqual(wallet(null),empty)
  const legacy=restore([],{version:1,friends:[0,2]})
  assert.deepEqual(legacy.friends,[0,2])
  assert.deepEqual(legacy.purse,empty)
  for(const n of [null,true,'38',-1,7.5,1e30,Infinity,NaN]){
    assert.deepEqual(wallet({coins:n,best:n,longest:n,worn:0,bestLine:['sit']}),empty)
  }
  const data={coins:1e9,best:120,longest:2,worn:'0',discoveries:['Duet','Duet','fake',null,'Fast friends'],
    bestLine:['meow',null,'constructor','__proto__',{},'<b>Jump</b>','landing','climb']}
  const p=restore([],{version:1,purse:data}).purse
  assert.equal(p.coins,999999999)
  assert.equal(p.worn,-1)
  assert.deepEqual(p.discoveries,['Duet','Fast friends'])
  assert.deepEqual(p.bestLine,['meow','landing','climb'])
  assert.equal(lineName(data.bestLine),'Meow → Jump → Ledge catch')
  assert.equal(lineName('meow'),'')
  assert.deepEqual(wallet({best:12,bestLine:Array(12).fill('purr')}).bestLine,Array(8).fill('purr'))
  data.bestLine[0]='roll'
  data.discoveries.length=0
  assert.equal(p.bestLine[0],'meow')
  assert.equal(p.discoveries.length,2)
})

test('Matching a legacy best fills the missing history without claiming a new record',()=>{
  const s=session({best:10,coins:10,longest:2})
  s.act('meow')
  s.act('purr')
  s.finish()
  assert.equal(s.frame.newBest,false)
  assert.deepEqual(s.purse.bestLine,['meow','purr'])
  const saved=structuredClone(s.purse)
  s.act('roll')
  s.finish()
  assert.deepEqual(s.purse.bestLine,saved.bestLine)
})
