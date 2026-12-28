local A=require("../src/Adventure")
local m=require("../../checks/spark/AdventureData")
local tick=1/60
local function stand(s,at,seconds,input)
    for i=1,math.max(1,math.ceil(seconds*60)) do
        A.step(s,tick,at,i==1 and input or nil)
    end
end
local function press(s,at,move,seconds)
    A.step(s,tick,at,{cancel=true})
    assert(s.request==move,"expected "..move.." but got "..s.request)
    stand(s,at,seconds,{action=move})
end
local function pounce(s,fail)
    local field=m.friends[3].at
    local p=table.clone(field)
    A.step(s,tick,p,{cancel=true})
    assert(s.request=="pounce")
    p.grounded=false
    A.step(s,tick,p,{action="pounce"})
    assert(s.race and not s.done.cat[3])
    stand(s,p,.4)
    p.grounded,p.landed=true,true
    if fail then p.z+=8 end
    A.step(s,tick,p)
    assert((not s.done.cat[3])==fail)
end

local s=A.new(m)
assert(s.goal.name=="Chai" and s.spawn.x==m.spawn.x and s.coins==0)
local chai=table.clone(m.friends[1].at)
assert(math.abs(s.spawn.yaw-math.atan2(chai.x-m.spawn.x,chai.z-m.spawn.z))<1e-5)
chai.x-=4
local first=A.next(s,s.spawn)
assert(first and first.x==first.x)
stand(s,chai,.4,{action="meow"})
assert(s.friends==0)
stand(s,chai,.21)
assert(s.friends==1 and s.goal.name=="Toofan" and s.guide)
stand(s,chai,1.3)
local tag=table.clone(s.cats[1])
local before=s.coins
stand(s,tag,.15)
assert(s.guide.tagged and s.coins==before+5)
stand(s,tag,.5)
assert(s.coins==before+5)
press(s,m.friends[2].at,"purr",1.35)
assert(s.friends==2)
pounce(s,true)
pounce(s,false)
assert(s.friends==3 and s.goal.name=="Footnote")
local f=m.friends[4]
press(s,f.foot,"jump",.2)
stand(s,f.foot,2,{action="nap"})
assert(s.friends==3)
press(s,f.at,"nap",1.5)
assert(s.friends==4)
press(s,m.friends[5].at,"roll",1.5)
assert(s.friends==5 and s.goal.type=="stage")
press(s,m.stage,"nap",.5)
assert(s.ending and not s.finished and not A.leaveSunset(s))
stand(s,m.stage,5.6)
assert(s.ending and s.finished and A.leaveSunset(s))
assert(A.new(m,A.save(s)).finished)

local free=A.new(m,nil,true)
stand(free,chai,.7,{action="meow"})
assert(free.friends==0 and not free.goal)
A.setRoam(free,false)
stand(free,chai,1)
assert(free.friends==0)
press(free,chai,"meow",.6)
assert(free.friends==1)
local disrupt=A.new(m)
local start=table.clone(m.friends[3].at)
start.grounded=false
A.step(disrupt,tick,start,{action="pounce"})
A.setRoam(disrupt,true)
start.grounded=true
A.step(disrupt,tick,start)
assert(disrupt.friends==0 and disrupt.coins==0)
local blocked=A.new(m)
blocked.visible=function() return false end
stand(blocked,chai,1,{action="meow"})
assert(blocked.friends==0)
assert(A.track(blocked,"cat",4) and A.next(blocked,m.spawn))
assert(not A.track(blocked,"cat",0))

local roam=A.new(m,nil,true)
for pass=1,2 do
    local beforeVisit=roam.coins
    for i,r in ipairs(m.rooms) do
        assert(A.track(roam,"room",i))
        A.step(roam,tick,r.at,{door=true})
        assert(roam.room==r.slug and roam.teleport and roam.teleport.z==9.53)
        local inside=A.save(roam)
        assert(inside.player.x==-r.at.x and inside.player.z==r.at.z)
        A.step(roam,tick,roam.teleport,{door=true})
        assert(not roam.room and roam.teleport and roam.teleport.x==r.at.x)
    end
    assert(roam.visits==6 and roam.coins-beforeVisit==(pass==1 and 90 or 0))
    roam=A.new(m,A.save(roam))
end
for pass=1,2 do
    for _,w in ipairs(m.wings) do stand(roam,w.at,.1) end
    for _,p in ipairs(m.perches) do stand(roam,p.at,.1) end
    assert(roam.perches==6 and roam.butterflies==30 and roam.coins==330)
    roam=A.new(m,A.save(roam))
end
assert(A.selectBandana(roam,1) and not A.selectBandana(roam,2))
assert(A.new(m,A.save(roam)).bandanaName=="Jamun")
local old=A.save(roam)
old.friends={0,0,99,-1}
old.finished=true
old.player.x=0/0
old.purse.coins=-25
old.purse.worn=999
local clean=A.new(m,old)
assert(clean.friends==1 and not clean.finished and clean.coins==0 and clean.bandana==-2 and clean.spawn.x==m.spawn.x)

local line=A.new(m,nil,true)
local at=m.spawn
stand(line,at,2.2,{action="roll"})
assert(line.combo==1)
stand(line,at,3.4,{action="stretch"})
assert(line.link=="Sun salutation" and line.combo==2)
stand(line,at,2.1,{action="groom"})
assert(line.link=="Clean sweep")
stand(line,at,1.2,{action="loaf"})
assert(line.link=="Bedtime ritual" and line.coins==line.best and line.longest==4 and line.combos==1)
local saved=line.coins
stand(line,at,2.3,{action="roll"})
assert(saved==line.coins,"duplicate move paid during cooldown")
stand(line,at,23)
stand(line,at,2.3,{action="roll"})
assert(line.coins>saved)
local stage=A.new(m,nil,true)
local hall=m.rooms[4]
A.step(stage,tick,hall.at,{door=true})
press(stage,hall.spots[1].at,"meow",.6)
press(stage,hall.spots[2].at,"roll",2.3)
assert(stage.link=="Standing ovation")
local bank=stage.coins
A.step(stage,tick,hall.spots[2].at,{cancel=true})
stand(stage,hall.spots[2].at,6.1)
assert(stage.combo==0 and stage.coins>bank)
print("Adventure OK: five invitations, Chai, Nimbu landing, shelf, sunset, six doors, 30 wings, six perches, free roam, saves, clothing, cooldown and combo banking")

-- Place at the five approach marks to isolate each greeting. Movement, support,
-- line of sight and Nimbu's full airborne interval come from the actual motor.
local Motor=require("../src/Motor")
local ground=require("../../checks/spark/Ground")
local walk=A.new(m)
local actor=Motor.new(walk.spawn,ground)
walk.visible=function(a,b)
    return Motor.sight(actor,{x=a.x,y=a.y+.48,z=a.z},{x=b.x,y=b.y+.48,z=b.z},.12,.06)>=.99
end
local function advance(n,action)
    for i=1,n do
        Motor.step(actor,tick,{pounce=i==1 and action=="pounce"})
        A.step(walk,tick,actor,{action=i==1 and action or "",base=Motor.base(actor,actor.x,actor.z)})
    end
end
for i,friend in ipairs(m.friends) do
    local mark=table.clone(friend.at)
    if friend.action=="pounce" then mark.z-=3 end
    Motor.place(actor,mark)
    advance(2)
    assert(walk.request==friend.action)
    advance(120,friend.action)
    assert(walk.friends==i,friend.name)
end
Motor.place(actor,m.stage)
advance(400,"nap")
assert(walk.finished)
print("Adventure with Motor OK: contact, occlusion callback, Nimbu takeoff and landing, five greetings and sunset")
