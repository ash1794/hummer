-- Run with checks/spark/bin/luau Spark/tests/Class.test.luau after baking Ground.luau.
local Class=require("../src/Class")
local ground=require("../../checks/spark/Ground")
local tick=1/60
local function frames(r,n,input)
    for _=1,n do Class.step(r,tick,input) end
end
local function observe(r,x,y,z,air,landed,action,age,speed)
    Class.observe(r,{x=x,y=y,z=z,speed=speed or 0,airborne=air,landed=landed,action=action or "",poseAge=age or 0})
end
local function hop(r,x,z)
    observe(r,x,.6,z,true,false)
    observe(r,x,0,z,false,true)
end
local function stand(r,x,z,n,action)
    for i=1,n do observe(r,x,0,z,false,false,action,i*tick) end
end

-- One unassisted landing, a real held look and the student's shutter.
-- A retreat, another jump or an obscured handset cannot award a picture.
for _,scenario in ipairs({"first","retreat","wall"}) do
    local r=Class.new({ground=ground,sight=if scenario=="wall" then function()return 0 end else nil})
    local phone,shutter,landed=0,0,0
    for t=1,200 do
        local _,ev=Class.step(r,tick,{tap=t==1,x=if scenario=="retreat" and t>54 then -1 else 0})
        if table.find(ev,"phone") then phone+=1 end
        if table.find(ev,"land") then landed=t end
        if table.find(ev,"shutter") then
            shutter+=1
            assert(t-landed==108 and scenario=="first" and r.count==2)
        end
    end
    assert(landed>0 and shutter==(if scenario=="first" then 1 else 0))
    if scenario=="first" then assert(phone==1 and r.shot.frame.age>=1.799 and r.shot.frame.age<1.81) end
    if scenario=="wall" then assert(phone==0 and not r.openingUsed) end
end

-- Watch the path, hold the button, release, then queue the advertised pose
-- before the paws have landed. Pause must freeze the entire photo exposure.
do
    local r=Class.new({ground=ground})
    local x=r.target.x
    frames(r,600)
    assert(not r.started and math.abs(r.target.x-x)>.25 and r.target.range<5.45)
    assert(r.player.action=="fullGroom" and Class.guide(r,0,true)=="Jump here")
    frames(r,125,{jump=true})
    assert(r.player.grounded and not r.started and r.elapsed==0 and r.player.phase=="gather")
    Class.step(r,tick,{pose="sit"})
    frames(r,76)
    assert(r.count==0 and r.holding and r.started)
    local before=r.progress
    frames(r,240,{paused=true})
    assert(r.progress==before)
    frames(r,75)
    assert(r.firstSit and r.holding and r.count==0)
    frames(r,30)
    assert(r.count==2 and r.shot.gain==2 and r.shot.label=="Sit" and r.upcoming=="roll")
    frames(r,2700)
    assert(r.done and r.elapsed==45 and r.finishTime==0 and r.record and r.best.count==2)
    assert(#r.portrait.students==2)
    local _,events=Class.step(r,tick,{jump=true})
    assert(#events==0 and r.elapsed==45 and r.count==2)
end

do
    local r=Class.new()
    local x,z=r.player.x,r.player.z
    hop(r,x,z)
    assert(r.request=="sit")
    stand(r,x,z,663)
    stand(r,x,z,24,"meow")
    stand(r,x,z,30,"sit")
    stand(r,x,z,1)
    assert(r.count==0 and r.request=="sit")
    stand(r,x,z,48,"sit")
    assert(r.count==2 and r.approaching)
    assert(Class.guide(r,0,true)=="Push up to the next pair")
    assert(Class.guide(r,math.pi,true)=="Pull back to the pair")
    x+=1.42
    z+=11.25
    hop(r,x,z)
    stand(r,x,z,51,"sit")
    assert(r.count==2 and r.request=="roll" and r.correcting)
    stand(r,x,z,21,"roll")
    assert(r.holding and not r.correcting)
    stand(r,x,z,60,"roll")
    assert(r.count==4 and r.upcoming=="stretch")
end
for _,scenario in ipairs({"edge","wall","short"}) do
    local r=Class.new({sight=function() return if scenario=="wall" then .97 else 1 end})
    local x,z=r.player.x,r.player.z-(if scenario=="short" then 3 else 2.61)
    hop(r,x,z)
    assert((r.request=="sit")==(scenario=="edge"))
    stand(r,x,z,52,"sit")
    assert(r.count==(if scenario=="edge" then 2 else 0))
end
for _,t in ipairs({2447,2449}) do
    local r=Class.new()
    for _=1,t-2 do observe(r,r.player.x,0,r.player.z,false,false,"",0,1) end
    local x,z=r.students[1].x,r.students[1].z
    hop(r,x,z)
    assert(r.request==(if t==2447 then "sit" else "meow"))
    stand(r,x,z,50,r.request)
    assert(r.count>0)
end

-- A paused charge is cancelled. The jump button and pose can both be
-- released between simulation frames without losing the first request.
do
    local r=Class.new({best={count=8,tenths=0}})
    assert(r.best.count==0)
    frames(r,30,{jump=true})
    Class.step(r,tick,{paused=true})
    frames(r,42)
    assert(not r.started and r.player.grounded)
    Class.step(r,tick*.5,{tap=true,pose="sit"})
    Class.step(r,tick*.5)
    frames(r,155)
    assert(r.count==2 and r.shot.frame.pose=="sit")
end

-- Two-thumb play keeps the stick down through a jump and queued pose. Hold
-- Hummer still for the exposure, then resume moving without another input.
do
    local r=Class.new({ground=ground})
    local shutters=0
    local shotZ
    for t=1,220 do
        local _,events=Class.step(r,tick,{z=1,tap=t==1,pose=if t==4 then "sit" else ""})
        if table.find(events,"shutter") then
            shutters+=1
            shotZ=r.player.z
        end
    end
    assert(shutters==1 and r.count==2 and r.player.z>shotZ+1)
end
-- A two-thumb input cannot take a photo through a wall. Spamming the jump
-- button must not skip the first portrait no matter how far the player goes.
for _,blocked in ipairs({false,true}) do
    local r=Class.new({ground=ground,sight=if blocked then function() return 0 end else nil})
    for i=1,2700 do
        Class.step(r,tick,{z=if i%660<330 then 1 else -1,run=true,
            jump=i%90<24,pose=if blocked and i%90==29 then "sit" else ""})
    end
    assert(r.done and r.elapsed==45 and r.count==0 and not r.record)
end

-- Match all seven exposure cases from Unity ClassRound.Editor.CheckTricks.
for _,kind in ipairs({"clean","wall","lost-on-landing","short","low","pending","slow"}) do
    local clear=true
    local r=Class.new({sight=function() return if clear then 1 else 0 end})
    hop(r,r.player.x,r.player.z)
    stand(r,r.player.x,r.player.z,54,"sit")
    assert(r.count==2)
    local x=(r.students[3].x+r.students[4].x)/2
    local z=(r.students[3].z+r.students[4].z)/2
    if kind=="pending" then hop(r,x,z) end
    local flashes=0
    for i=0,44 do
        local u=i/44
        clear=kind~="wall" and (kind~="lost-on-landing" or i<40)
        r.events={}
        observe(r,x,(if kind=="low" then 2 else 6)*u*(1-u),
            z+(u-.5)*(if kind=="short" then 3 else 6),i<44,i==44,"",0,if kind=="slow" then .3 else 1)
        if table.find(r.events,"apex") then
            assert(i==23)
            flashes+=1
        end
        if i<44 then assert(r.count==2) end
    end
    assert(flashes==(if kind=="clean" or kind=="short" or kind=="lost-on-landing" then 1 else 0),kind)
    local score=if kind=="clean" then 4 else 2
    assert(r.count==score,kind)
    if kind=="pending" then assert(r.request=="roll") end
    if kind=="clean" then assert(r.shot.frame.y>1.49 and r.shot.frame.at<r.shot.at) end
    observe(r,x,0,z,false,true)
    assert(r.count==score)
end

-- Verify every selection, including partners separated by a missed photo.
do
    local r=Class.new()
    for mask=0,255 do
        r.count=0
        for _,s in ipairs(r.students) do
            s.won=bit32.btest(mask,2^s.id)
            if s.won then r.count+=1 end
        end
        local group=Class.photo(r)
        local seen={}
        for _,s in ipairs(group.students) do
            assert(r.students[s.id+1].won and not seen[s.id])
            seen[s.id]=true
        end
        assert(#group.students==r.count)
    end
end

-- Drive the actual motor and sight queries, using only HUD cues.
local function complete(step,best)
    local r=Class.new({ground=ground,best=best})
    local framesLeft=math.ceil(46/step)
    local shots,bells=0,0
    while not r.done and framesLeft>0 do
        local input={}
        local a,p=r.target,r.player
        if a and p.grounded and p.phase~="gather" and not r.holding then
            local x,z=a.x-p.x,a.z-p.z
            if r.request=="" or (r.request=="jump" and x*x+z*z>6.25) then
                input.x,input.z=x,z
            elseif r.request=="jump" then input.tap=true
            else input.pose=r.request end
        end
        local _,events=Class.step(r,step,input)
        if table.find(events,"shutter") then shots+=1 end
        if table.find(events,"bell") then bells+=1 end
        framesLeft-=1
    end
    assert(r.done and r.count==8 and not r.target and r.finishTime>0 and r.elapsed<=45)
    assert(shots==4 and bells==1 and #r.portrait.students==8)
    return r
end
local first=complete(tick)
assert(first.record and first.best.tenths==first.tenths)
local replay=complete(tick,first.best)
assert(not replay.record and replay.finishTime==first.finishTime)
complete(1/30)
complete(1/120)
print("Late to Class passed: 8/8 in "..(first.tenths/10).."s, replay, 30/60/120 Hz, 256 portraits, 7 flight cases")
