-- Exercise only Game's public inputs and save format, including actual movement,
-- camera, collision and sight tests. Run after baking AdventureData and Ground.
local Game=require("../src/Game")
local Map=require("../../checks/spark/AdventureData")
local tick=1/60
type State = {[string]: any}
type Input = {[string]: string | number | boolean}
local function frame(g: State,k: Input?,dt: number?)
    local state=Game.step(g,dt or tick,k)
    assert(state==g)
    if g.mode~="home" and not g.paused then
        local c=g.camera
        for _,key in ipairs({"x","y","z","tx","ty","tz","yaw","fov"}) do
            assert(type(c[key])=="number" and math.abs(c[key])<math.huge,"Invalid camera "..key)
        end
        assert(c.fov>0 and c.fov<180)
        assert((c.tx-c.x)^2+(c.ty-c.y)^2+(c.tz-c.z)^2>.0001,"Collapsed camera")
    end
    return g
end
local function advance(g: State,n: number,k: Input?)
    for _=1,n do frame(g,k) end
end
local function near(a,b,tolerance)
    assert(math.abs(a-b)<(tolerance or 1e-6),tostring(a).." is different from "..tostring(b))
end
local function distance(a,b)
    return math.sqrt((a.x-b.x)^2+(a.z-b.z)^2)
end
local function angle(a,b)
    return math.abs(math.atan2(math.sin(a-b),math.cos(a-b)))
end
local function fired(g: State,name: string)
    return table.find(g.events,name)~=nil
end
local function snapshot(v)
    if type(v)~="table" then return v end
    local copy={}
    for k,value in pairs(v) do copy[k]=snapshot(value) end
    return copy
end

-- Home cannot leak input into a new session. Check the free bandana, the
-- locked colour and three portrait camera angles before entering a walk.
local g: State=Game.new()
advance(g,12,{jump=true,action="nap",x=1,z=1,pause=true})
assert(g.mode=="home" and not g.player and not g.paused and #g.events==0)
frame(g,{mode="studio",aspect=.54})
assert(g.objective=="Meet Hummer" and g.view==0 and not g.story and not g.class)
frame(g,{view=1})
near(g.camera.yaw,math.pi/2)
local profile=g.camera.x
frame(g,{view=2})
near(g.camera.yaw,math.pi)
assert(math.abs(g.camera.x-profile)>2)
frame(g,{view=0,aspect=1.8,wear=-1})
assert(g.studio.bandanaName=="Sky")
assert(not Game.wear(g,0) and g.studio.bandanaName=="Sky")
assert(Game.save(g).walk.purse.style=="sky")

-- Hold a jump and pause before release. The held action must be dropped,
-- including on a resume after a large frame gap.
frame(g,{mode="adventure"})
assert(g.story.bandana==-1 and g.story.goal.name=="Chai" and g.story.friends==0)
local start={x=g.player.x,z=g.player.z}
local desired=math.atan2(g.story.goal.x-start.x,g.story.goal.z-start.z)
assert(angle(g.camera.yaw,desired)<.01)
advance(g,27,{jump=true})
assert(g.player.phase=="gather" and g.player.grounded)
frame(g,{pause=true})
local now=g.time
frame(g,{action="meow",tap=true,x=1,z=1},10)
assert(g.time==now and g.paused and #g.events==0)
frame(g,{pause=true},10)
near(g.time-now,.1)
advance(g,35)
assert(g.player.grounded and g.player.phase~="gather" and distance(g.player,start)<.001)

-- Reach Chai on foot from the real spawn. Do not teleport to the goal,
-- set any invitations or move the guide to manufacture a catch.
advance(g,170,{z=1})
assert(g.story.request=="meow" and distance(start,g.player)>8)
frame(g,{action="meow"})
assert(fired(g,"meow"))
advance(g,32)
assert(g.story.friends==0)
frame(g)
assert(g.story.friends==1 and fired(g,"invite") and g.story.goal.name=="Toofan")
local beforeTag=g.story.coins
advance(g,60)
assert(g.story.guide and g.story.guide.tagged and g.story.coins==beforeTag+5)
assert(g.objective=="Follow Chai")
local beforeTurn=g.camera.yaw
local firstZ=g.story.cats[1].z
frame(g,{focus=true})
assert(g.face and angle(g.camera.yaw,beforeTurn)<.25)
local bearing=g.face
advance(g,87)
assert(not g.face and angle(g.camera.yaw,bearing)<.02)
assert(angle(g.camera.yaw,beforeTurn)>.5)
local playerZ=g.player.z
advance(g,120,{z=1})
assert(g.player.z<playerZ-4 and g.story.cats[1].z<firstZ-4)
assert(g.story.guide and g.story.guide.tagged and g.story.coins==beforeTag+5)
-- Manual look cancels focus and does not issue a movement key.
frame(g,{yaw=1})
frame(g,{focus=true})
assert(g.face)
frame(g,{yaw=-.08})
assert(not g.face)
advance(g,40)

-- A mode switch on the same walk preserves location and earns any
-- pending combo at most once. A saved game restores from plain data.
local player=g.player
local location={x=player.x,z=player.z}
frame(g,{mode="roam"})
assert(g.player==player and not g.story.goal and g.story.friends==1)
local coins=g.story.coins
for _=1,3 do
    frame(g,{mode="adventure"})
    assert(g.player==player and g.story.goal.name=="Toofan")
    frame(g,{mode="roam"})
end
assert(g.story.coins==coins and distance(g.player,location)<.005)
frame(g,{mode="home"})
assert(not g.story and not g.class and not g.studio and not g.player)
local resume=snapshot(Game.save(g))
assert(resume.walk.friends[1]==0 and resume.walk.roam)
g=Game.new(resume)
frame(g,{mode="adventure"})
assert(g.story.friends==1 and g.story.goal.name=="Toofan" and g.story.bandanaName=="Sky")
assert(g.story.coins==coins and distance(g.player,location)<.005)

-- Actual class input and shutter events through the shared coordinator.
-- Navigate by the visible target. Never write to the player or the round.
local function playClass(state: State)
    frame(state,{mode="class",aspect=.56,touch=true})
    local r,p=state.class,state.player
    assert(not state.story and not state.studio and state.player==r.player)
    assert(r.count==0 and r.request=="jump" and r.elapsed==0)
    local firstX=r.target.x
    advance(state,50)
    assert(not r.started and math.abs(firstX-r.target.x)>.25)
    advance(state,28,{jump=true})
    frame(state,{pause=true})
    advance(state,40,{tap=true,action="sit"})
    frame(state,{pause=true})
    advance(state,20)
    assert(not r.started and p.grounded)
    local shutters,bells,starts=0,0,0
    for _=1,2710 do
        local a=r.target
        local k={touch=true}
        if a and p.grounded and p.phase~="gather" and not r.holding then
            if r.request=="" or (r.request=="jump" and distance(a,p)>2.5) then
                k.x,k.z=a.x-p.x,a.z-p.z
            elseif r.request=="jump" then k.tap=true
            else k.action=r.request end
        end
        frame(state,k)
        if fired(state,"start") then starts+=1 end
        if fired(state,"shutter") then shutters+=1 end
        if fired(state,"bell") then bells+=1 end
        if r.done then break end
    end
    assert(starts==1 and shutters==4 and bells==1)
    assert(r.done and r.count==8 and r.tenths<450 and #r.portrait.students==8)
    assert(state.objective=="8 / 8" and Game.save(state).best.tenths==r.tenths)
    local time=r.elapsed
    frame(state,{action="meow",jump=true})
    assert(#state.events==0 and time==r.elapsed)
    return r
end
local first=playClass(g)
assert(first.record)
local replay=playClass(g)
assert(replay~=first and not replay.record and first.tenths==replay.tenths)
local restored=Game.new(snapshot(Game.save(g)))
frame(restored,{mode="class"})
assert(restored.class.best.count==8 and restored.class.best.tenths==first.tenths)
frame(restored,{mode="studio"})
assert(restored.studio.bandanaName=="Sky")
frame(restored,{mode="adventure"})
assert(restored.story.coins==coins and restored.story.friends==1)
assert(distance(restored.player,location)<.005 and restored.story.bandanaName=="Sky")

-- Seed only the public checkpoint format at each doorway. One B press
-- must change room, floor, camera and save destination together.
for _,room in ipairs(Map.rooms) do
    local at=room.at
    local seed={walk={version=1,physical=true,player={x=-at.x,z=at.z,angle=0}}}
    local visit=Game.new(seed)
    frame(visit,{mode="adventure"})
    assert(visit.story.door==room.slug)
    for _=1,2 do
        frame(visit,{door=true})
        assert(fired(visit,"enter") and visit.player.room==room.slug and visit.story.room==room.slug)
        assert(visit.story.visits==1 and visit.story.coins==15)
        near(visit.player.z,9.53)
        local outside=Game.new(snapshot(Game.save(visit)))
        frame(outside,{mode="adventure"})
        assert(not outside.player.room and distance(outside.player,at)<.001)
        frame(visit,{door=true})
        assert(fired(visit,"exit") and not visit.player.room and not visit.story.room)
        assert(distance(visit.player,at)<.001)
    end
end

-- Cross-mode regressions: studio gestures, clothing in every game mode
-- and greeting Chai while holding the mobile movement control.
frame(g,{mode="studio"})
frame(g,{action="meow"})
assert(g.player.action=="meow" and fired(g,"meow"),"Ignored studio gesture")
advance(g,80)
assert(g.player.action~="meow")
assert(first.bandana==-1 and replay.bandana==-1,"Missing class bandana")
local mobile=Game.new()
frame(mobile,{mode="adventure",touch=true})
advance(mobile,133,{z=1,touch=true})
assert(mobile.story.request=="meow")
frame(mobile,{action="meow",z=1,touch=true})
advance(mobile,55,{z=1,touch=true})
assert(mobile.story.friends==1,"Held stick cancelled a requested meow")
-- Unlike meowing, purring for Toofan stops the motor through acceptance,
-- then releases it automatically even if the thumb was never lifted.
local second=Map.friends[2].at
local purr=Game.new({walk={version=1,physical=true,friends={0},
    player={x=-second.x,z=second.z-1,angle=0}}})
frame(purr,{mode="adventure"})
assert(purr.story.request=="purr")
local z=purr.player.z
frame(purr,{action="purr",z=1,touch=true})
advance(purr,65,{z=1,touch=true})
assert(purr.story.friends==1 and purr.player.z==z)
advance(purr,35,{z=1,touch=true})
assert(purr.story.friends==2 and purr.player.z>z+1)
print("Game passed: menus, Studio, Sky, focus, Chai follow and tag, free roam, 6 doors, pause, 8/8, replay and restore")
