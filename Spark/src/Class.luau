-- Late to Class. World coordinates match Unity, including the reflected campus X axis.
-- local r = Class.new({ground = ground, best = {count = 0, tenths = 450}})
-- Class.step(r, seconds, {x = right, z = forward, jump = held, pose = "sit", run = true})
-- Returns r and an ordered array of audio/visual cue names for that frame.
-- Pass jump=false on release. A tap entirely inside one frame can set tap=true.
-- Set pose to "" between presses. Pausing freezes the simulation and drops queued inputs.
-- Read r.request, r.hint, r.message, r.progress and r.upcoming for the HUD. Persist
-- r.best on "bell". The owner controls display, pause panels and save storage.
local Motor = require('./Motor')
local Class = {}
local tick = 1/60
local spawnX, spawnZ = 27.89719626, 131.8
local reach = 3.5 / .6
local pairReach = reach + 2.06
local poses = {"sit", "roll", "stretch", "nap", "meow"}
local delay = {sit=.79, roll=.96, stretch=2.14, nap=1.12, meow=.35}
local duration = {sit=math.huge, nap=math.huge, roll=5.4, stretch=8.8, meow=1.2,
    purr=4.3, pounce=.56, groom=7.25, loaf=math.huge}
local cue = {sit="Sit", roll="Lounge", stretch="Stretch", nap="Nap", meow="Meow"}
local invitation = {
    sit="Wait, let me get my phone!", roll="One for my lock screen?",
    stretch="Can you fit that tail in the shot?", nap="Just one more. I promise.", meow="Quick, before the bell!",
}
local reply = {
    sit="This goes in the class group.", roll="Did you get the little paws?",
    stretch="That tail needs panorama mode.", nap="I can tell them he fell asleep.", meow="Good thing I took a video.",
}
local flying = {
    "All four paws off the ground!", "A blur with a very good tail.",
    "That goes on the noticeboard.", "Even the TA wants a copy.",
}
local lanes = {
    {0, 4, 4.3, -.12, 1.30}, {-1.42, 11.25, 2.83, -.62, 1.42},
    {1.56, 18.65, 2.85, 1.22, 1.36}, {-.52, 26.3, 3.35, 2.1, 1.55},
}
local function length(x,z)
    return math.sqrt(x*x+z*z)
end
local function smooth(u)
    u = math.clamp(u,0,1)
    return u*u*(3-2*u)
end
local function sample(action,t)
    if action=="sit" then return t+.51*smooth(t/.28)+.38*smooth(t/.78) end
    if action=="roll" then return t+(.16*smooth(t/.38)+.68*smooth(t/.94))*(1-smooth((t-1.3)/2.8)) end
    if action=="stretch" then return t+.38*smooth(t/1.9)*(1-smooth((t-2.2)/4.6)) end
    return t
end
local function student(id)
    local pair = math.floor(id/2)+1
    local path = lanes[pair]
    local side = if id%2==0 then 1 else -1
    local lane = spawnX-path[1]+side*.42
    local c = math.cos(path[4])
    return {
        id=id, pair=pair, partner=id+1+side, lane=lane, radius=path[3], phase=path[4], pace=path[5],
        x=lane-path[3]*math.sin(path[4]), y=0, z=spawnZ+path[2]-side*.92,
        yaw=(if c>0 then -.5 else .5)*math.pi, speed=math.abs(c), gait=0,
        watch=0, range=0, lastRange=0, since=0, untilTime=0, want="", won=false, clear=false, inFrame=false,
    }
end

local function readBest(saved)
    if type(saved)=="table" and type(saved.count)=="number" and saved.count%1==0 and
        saved.count>=0 and saved.count<=8 and type(saved.tenths)=="number" and saved.tenths%1==0 and
        saved.tenths>=1 and saved.tenths<=450 then
        return {count=saved.count,tenths=if saved.count==8 then saved.tenths else 450}
    end
    return {count=0,tenths=450}
end

function Class.new(options)
    options = options or {}
    local students = table.create(8)
    for i=1,8 do students[i] = student(i-1) end
    local player = Motor.new({x=spawnX,y=0,z=spawnZ,yaw=0},options.ground)
    player.action,player.poseAge,player.sampleAge,player.airborne = "",0,0,false
    return {
        player=player, students=students, target=students[2], sight=options.sight,
        count=0, elapsed=0, started=false, done=false, finishTime=0, tenths=450,
        record=false, best=readBest(options.best), events={},
        request="jump", upcoming="sit", hint="Jump near them, then pose", message="",
        progress=0, inReach=false, approaching=true, holding=false, correcting=false,
        now=0, remainder=0, notice=0, correction=0, height=0, tookOff=false,
        seen=false, lastAction="", previousAge=0, flight=false, passed=false,
        held=false, pendingJump=false, pendingPose="", previousPose="", queued="",
        attempted=false, resumeAt=0, runThrough=-1, lastRunAt=-1,
    }
end

local function walk(a,p,beforeBell)
    local x = a.x
    if beforeBell and a.id<2 then
        local d = if a.id==0 then .54 else 1.36
        local u = math.min(beforeBell/d,1)
        a.phase = -.12 + a.pace*d/a.radius*(u-.5*u*u)
        a.watch = .86*smooth((u-.2)/.8)
    elseif a.won then
        -- Commit to one verge after the reaction. A swerving player must not
        -- cause a student to cut across the camera on the way out.
        if not a.exit then
            a.exit = if math.abs(x-p.x)>.12 then math.sign(x-p.x) elseif a.id%2==0 then 1 else -1
        end
        local verge = spawnX+a.exit*(4.8+.27*(a.id%3))
        local left = math.max(0,(verge-x)*a.exit)
        local pace = math.min(2.06,math.sqrt(5.2*left))
        a.x += a.exit*math.min(left,tick*pace*smooth((a.since-.47)/.5))
    else
        a.phase += tick*a.pace/a.radius*(1-a.watch)
    end
    if not a.won then a.x = a.lane-a.radius*math.sin(a.phase) end
    local delta = math.abs(a.x-x)
    a.range = length(p.x-a.x,p.z-a.z)
    local yaw = if delta>.0003 then math.atan2(a.x-x,0) else a.yaw
    if (a.won and a.since<.46 and a.range<5) or (a.watch>.16 and delta<tick*.56) then
        yaw=math.atan2(p.x-a.x,p.z-a.z)
    end
    a.yaw += math.atan2(math.sin(yaw-a.yaw),math.cos(yaw-a.yaw))*(1-math.exp(-tick*6.9))
    a.gait += delta
    a.speed += (math.min(1,delta/(tick*a.pace))-a.speed)*(1-math.exp(-tick*12))
end
local function close(a,range)
    return a and a.clear and a.range<=range
end
local function poseFor(r,a)
    return if r.elapsed > 40.8 then "meow" else poses[a.pair]
end
local function say(r,msg)
    r.message,r.notice=msg,r.elapsed+1.78
end

-- Use the midpoint of two ranges around the apex to avoid choosing a
-- different pair based on frame order. Actual points wait for touchdown.
local function expose(r,p)
    local lead, best = nil, 2.55
    for _,a in ipairs(r.students) do
        local distance=(a.range+a.lastRange)*.5
        if not a.won and a.clear and a.want=="" and distance<=best then
            lead,best=a,distance
        end
    end
    if not lead then return end
    lead.inFrame=true
    local mate=r.students[lead.partner]
    if not mate.won and mate.clear and mate.want=="" and (mate.range+mate.lastRange)*.5<=4.61 then
        mate.inFrame=true
    end
    r.apex={x=p.x,y=p.y,z=p.z,yaw=p.yaw,at=r.elapsed,pose=p.motion,age=p.motionAge}
    table.insert(r.events,"apex")
end
local function exposure(r,action)
    return if action=="sit" and r.firstSit then 1.8 else delay[action]
end
local function detect(r,p)
    local action,age=p.action,p.poseAge
    if action~="sit" or p.airborne then r.firstSit=false end
    if action~=r.lastAction or age<r.previousAge then
        r.seen=false
        if r.request~="" and r.request~="jump" and action~="" and action~=r.request then
            r.correction=r.elapsed+1.7
        end
    end
    r.lastAction,r.previousAge=action,age
    if p.airborne then r.tookOff=true end
    local touchdown=p.landed and r.tookOff
    if not p.airborne or p.landed then r.tookOff=false end
    if touchdown then return "landing" end
    if r.seen or not delay[action] or age+1e-10<exposure(r,action) then return "" end
    r.seen=true
    return action
end

local function judge(r,p)
    local move=detect(r,p)
    local landed=move=="landing"
    if r.flight and r.elapsed-r.launchTime>1.25 then r.flight=false end
    if not r.flight and p.y>.15 and p.y>r.height+tick then
        r.flight,r.passed,r.apex=true,false,nil
        r.launchX,r.launchZ,r.launchTime=p.x,p.z,r.elapsed
        for _,a in ipairs(r.students) do a.inFrame=false end
    end
    if r.flight and not r.passed and r.height>.70 and p.y<r.height then
        r.passed=true
        if r.count>0 and p.speed>.36 then expose(r,p) end
    end
    r.height=p.y
    local longJump=landed and r.flight and length(p.x-r.launchX,p.z-r.launchZ)>3.6
    local lead,score,noticed=nil,r.count,false
    for _,a in ipairs(r.students) do
        if a.won then continue end
        if r.flight then a.lastRange=a.range end
        local posing=a.want~="" and p.action==a.want and r.elapsed-p.poseAge<a.untilTime
        if not close(a,pairReach) or (not posing and a.untilTime<=r.elapsed) then
            a.want,a.untilTime="",0
        end
        if longJump and r.count>0 and a.want=="" and a.inFrame and close(a,7.15) then
            a.won=true
        elseif landed and close(a,reach) then
            if a.want=="" and (not lead or a.range<lead.range) then lead=a end
        elseif a.want~="" and move==a.want and
            (close(a,6) or (close(a,pairReach) and close(r.students[a.partner],6))) then
            a.won=true
        elseif move=="meow" and a.want=="" and close(a,7.5) then
            noticed=noticed or a.watch==0
            a.untilTime=r.elapsed+2.9
        end
        if a.won then
            a.want,a.untilTime="",0
            score+=1
        end
    end
    if landed then r.flight=false end
    local target=r.target
    local inReach=close(target,reach)
    if lead and target and not target.won and target.want=="" and inReach then lead=target end
    local pose=if lead then poseFor(r,lead) else ""
    r.offeredSit=pose=="sit" and lead.id<2
    local nearest,shot,fallback=nil,nil,nil
    for _,a in ipairs(r.students) do
        if lead and lead.pair==a.pair and not a.won and a.want=="" and close(a,pairReach) then
            a.want,a.untilTime=pose,45
        end
        local mate=r.students[a.partner]
        local looking=r.tookOff and not a.won and (close(a,reach) or
            (close(a,pairReach) and not mate.won and close(mate,reach)))
        a.watch=if a.want~="" or looking then 1 elseif a.untilTime>r.elapsed then .9 else 0
        if a.won then
            a.since+=tick
            continue
        end
        if not fallback or a.range<fallback.range then fallback=a end
        if not a.clear then continue end
        if not nearest or a.range<nearest.range then nearest=a end
        if a.want~="" and (not shot or a.range<shot.range) then shot=a end
    end
    if score>r.count then
        say(r, if score==8 then "Our prof in AC 02 liked the photo."
            elseif landed then flying[math.ceil(score/2)] else reply[move])
        r.shot={at=r.elapsed,gain=score-r.count,label=if landed then "In flight" else cue[move],
            frame=if landed then r.apex else {x=p.x,y=p.y,z=p.z,yaw=p.yaw,pose=move,age=if r.firstSit then p.poseAge else sample(move,p.poseAge)}}
        table.insert(r.events,"shutter")
    elseif lead then say(r,invitation[pose])
    elseif landed and not shot and nearest then
        say(r,if nearest.range<8.8 then "A step closer, then jump!" else "Jump beside us, Hummer!")
    elseif noticed then say(r,"Hummer! Over here!") end
    r.count=score
    if not shot and nearest and target and not target.won and target.clear and
        ((r.tookOff and inReach) or (target.range<=nearest.range+.7 and (nearest.range>reach or inReach))) then
        nearest=target
    end
    r.target=shot or nearest or fallback
    r.inReach=close(r.target,reach) or false
    r.approaching=r.target~=nil and r.target.want=="" and not r.inReach
    r.upcoming=if shot then shot.want elseif r.target then poseFor(r,r.target) else ""
    r.progress,r.request=0,""
    if not nearest then r.hint=if score==8 then "Class photo complete" else "Find students on the path"
    elseif shot and shot.range<=6 then
        if p.action==shot.want then
            r.progress=math.min(1,p.poseAge/exposure(r,shot.want))
            r.hint="Hold that pose…"
        else
            r.request,r.hint=shot.want,cue[shot.want].." for the photo"
        end
    elseif shot then r.hint="Come closer for the photo"
    elseif r.flight then r.hint="Land near the students"
    elseif nearest.range>8.8 then r.hint="Run to the next students"
    elseif nearest.range>reach then r.hint="Move closer to jump"
    else r.request,r.hint="jump","Jump near them, then pose" end
    r.holding=r.progress>0 and r.progress<1
    local pair=if shot and shot.range<=6 then shot.pair else 0
    if pair~=0 and pair~=r.handset then table.insert(r.events,"phone") end
    r.handset=pair
    local planted=pair~=0 and r.holding and p.action=="roll" and p.poseAge>=.53
    if planted and not r.pawDown then table.insert(r.events,"settle") end
    r.pawDown=planted
    r.listening=if r.holding then smooth((.43-exposure(r,p.action)+p.poseAge)/.3) else 0
    r.correcting=r.elapsed<r.correction and r.request~="" and r.request~="jump"
end

-- Keep the two camera rows interleaved even if partners have split up.
local depths={5.64,7.21,6.83,7.12,5.64,7.23,6.63,5.94}
local ages={.69,.85,.58,.71,.69,.62,.92,.68}
local slots={
    {.176},{-.161,.161},{-.231,0,.231},{-.273,-.096,.096,.273},
    {-.309,-.15,0,.15,.309},{-.315,-.198,-.088,.086,.198,.315},
    {-.317,-.218,-.115,0,.115,.218,.317},{-.36,-.28,-.172,-.088,.197,.086,.36,.282},
}
function Class.photo(r)
    local function row(order)
        local out={}
        for _,id in ipairs(order) do
            if r.students[id+1].won then table.insert(out,id) end
        end
        return out
    end
    local count=r.count
    local front=row(if count<7 then {4,0,6,7} else {0,4,6,7})
    local back=row({3,5,1,2})
    local dist=if count==0 then 1.46 elseif count<4 then 1.72 else 1.95
    local angle=if count==0 then -.21 else -.49
    local c,s=math.cos(angle),math.sin(angle)
    local action=if count==0 then "soloPhoto" elseif count<4 then "smallPhoto" else "classPhoto"
    local photo={
        fov=if count==0 then 35 else 38,
        lens={x=27.9-s*dist,y=if count==0 then .343 elseif count<4 then .278 else .312,z=150+c*dist},
        aim={x=27.9,y=if count==0 then .321 elseif count<4 then .46 else .521,z=150},
        player={x=27.9,y=0,z=150,yaw=-angle-.41,action=action,sampleAge=0},students={},
    }
    local i,j=0,0
    for k=1,count do
        local id
        if j==#back or (i<#front and (2*i+1)*#back<=(2*j+1)*#front) then
            i+=1
            id=front[i]
        else
            j+=1
            id=back[j]
        end
        local d=depths[id+1]
        local side=slots[count][k]*32/9*math.tan(math.rad(19))*d
        if id==4 and count==1 then side=-side end
        table.insert(photo.students,{id=id,x=27.9-c*side-s*(dist-d),y=0,z=150-s*side+c*(dist-d),
            yaw=-angle,watch=1,speed=0,gait=0,won=true,since=ages[id+1]})
    end
    return photo
end

local function bell(r)
    r.done=true
    -- Mathf.RoundToInt uses ties to even. Six simulation ticks per tenth.
    local n=if r.count==8 then math.round(r.finishTime*60) else 2700
    local tenths=math.floor((n+3)/6)
    if n%6==3 and tenths%2==1 then tenths-=1 end
    r.tenths=math.clamp(tenths,1,450)
    r.record=r.count>r.best.count or (r.count==8 and r.best.count==8 and r.tenths<r.best.tenths)
    if r.record then r.best={count=r.count,tenths=r.tenths} end
    r.portrait=Class.photo(r)
    table.insert(r.events,"bell")
end

-- One fixed simulation tick. Class.observe also accepts a pre-recorded motor
-- frame for comparing the same trajectories across the two game engines.
function Class.observe(r,p)
    if r.done then return end
    r.now+=tick
    if not r.started then
        if not (p.speed>.01 or p.airborne or p.action~="" or p.released) then
            for _,a in ipairs(r.students) do walk(a,p,r.now) end
            return
        end
        r.started=true
        for _,a in ipairs(r.students) do a.watch=0 end
        table.insert(r.events,"start")
    end
    r.elapsed+=tick
    if r.elapsed>45-1e-8 then r.elapsed=45 end
    if r.elapsed>=r.notice then r.message="" end
    local eye={x=p.x,y=p.y+.375,z=p.z}
    for _,a in ipairs(r.students) do
        walk(a,p,nil)
        a.clear=false
        if a.range<16 then
            local head={x=a.x,y=2.21,z=a.z}
            local visible=if r.sight then r.sight(eye,head) else Motor.sight(r.player,eye,head)
            a.clear=visible>=.98
        end
    end
    judge(r,p)
    if r.count==8 and r.finishTime==0 then r.finishTime=r.elapsed end
    if r.elapsed>=45 or (r.finishTime>0 and r.elapsed-r.finishTime>=1.2-1e-8) then bell(r) end
end

local function act(r,action,moving)
    local p=r.player
    p.action,p.poseAge,p.sampleAge=action,0,0
    r.attempted=action~="" and moving
    r.resumeAt=if r.attempted and r.request~=action then r.now+.22 else 0
    if action=="meow" then table.insert(r.events,"meow") end
end
-- Before the first input the students cross and Hummer settles down. These
-- are visual actions only. They never start the clock or fulfil a pose.
local idleCycle={{3.8,""},{4.33,"sit"},{37,"fullGroom"},{6.3,"loaf"},{23.9,"nap"},{8.8,"stretch"}}
local function preStartIdle(p,age)
    local t=age%84.13
    for _,cuePoint in ipairs(idleCycle) do
        if t<cuePoint[1] then
            p.action,p.poseAge,p.sampleAge=cuePoint[2],t,t
            return
        end
        t-=cuePoint[1]
    end
end
local function simulate(r,input)
    local p=r.player
    if r.idling then
        p.action,p.poseAge,p.sampleAge="",0,0
        r.idling=false
    end
    local x,z=input.x or 0,input.z or 0
    local magnitude=length(x,z)
    if magnitude>1 then x,z=x/magnitude,z/magnitude end
    local moving=magnitude>.05
    local sprint=input.run or input.sprint or false
    local pose=r.pendingPose
    r.pendingPose=""
    local pounce=false
    local jump=r.pendingJump
    r.pendingJump=false
    if pose~="" and (p.airborne or (not r.held and (jump or p.phase=="gather")))
        and (r.inReach or not r.started) and pose==r.upcoming then
        r.queued,r.deadline=pose,r.now+1.15
    elseif pose~="" and p.grounded and p.phase~="gather" and not r.holding and p.action~=pose then
        pounce=pose=="pounce"
        act(r,pose,moving)
    end
    if jump and p.grounded then act(r,"",false) end
    if not moving then r.attempted,r.resumeAt=false,0 end
    if moving and p.action~="" then
        if (r.attempted and r.resumeAt>0 and r.now>=r.resumeAt) or
            (r.attempted and r.resumeAt==0 and p.poseAge>.2 and not r.holding and r.request~=p.action) or
            (not r.attempted and p.action~="meow" and p.action~="purr" and p.action~="pounce") then
            act(r,"",false)
        end
    end
    if p.action~="" then
        p.poseAge+=tick
        if p.poseAge>=duration[p.action] then act(r,"",false) end
        p.sampleAge=if r.firstSit and p.action=="sit" then p.poseAge else sample(p.action,p.poseAge)
    end
    if r.attempted and p.action~="meow" and p.action~="purr" then x,z=0,0 end
    if p.phase=="gather" and r.held and sprint and x*x+z*z>.25 then
        r.lastRunAt,r.lastX,r.lastZ=r.now,x,z
    end
    if x*x+z*z>.0025 then r.runThrough=-1
    else
        if p.phase=="gather" and not r.held and p.age>.30 and r.now-r.lastRunAt<=.10 then
            r.runThrough=r.now+.22
        end
        if r.now<r.runThrough and (p.phase=="gather" or p.phase=="rise") then
            x,z,sprint=r.lastX,r.lastZ,true
        end
    end
    local previous=p.phase
    Motor.step(p,tick,{x=x,z=z,sprint=sprint,jump=r.held,jumpPressed=jump,pounce=pounce})
    if p.action=="" then p.sampleAge=p.motionAge end
    p.airborne=not p.grounded and not p.swimming
    p.released=not r.held and p.phase=="gather"
    if previous~=p.phase and (p.phase=="rise" or p.phase=="pounce") then table.insert(r.events,"takeoff") end
    if p.landed then table.insert(r.events,"land") end
    local before=r.count
    Class.observe(r,p)
    if not r.started and p.grounded and p.phase~="gather" and not moving then
        preStartIdle(p,r.now)
        r.idling=true
    end
    if p.landed then
        -- Only the first clear landing in the opening crossing earns the unhurried sit.
        -- Walking away or jumping cancels it and leaves the ordinary pose available.
        if not r.openingUsed and r.offeredSit and r.count==0 and not r.done and r.request=="sit" then
            r.openingUsed,r.firstSit=true,true
            act(r,"sit",moving and r.queued=="sit")
        elseif r.queued~="" and r.now<=r.deadline and r.request==r.queued then
            act(r,r.queued,moving)
        end
        r.queued=""
    elseif (not p.airborne and not p.released) or (r.queued~="" and r.now>r.deadline) then r.queued="" end
    if r.count>before and r.attempted and not p.landed then r.resumeAt=r.now+.23 end
end

function Class.step(r,dt,input)
    r.events={}
    if r.done then return r,r.events end
    input=input or {}
    if input.paused then
        r.pendingJump,r.pendingPose,r.queued,r.held=false,"","",false
        Motor.cancel(r.player)
        r.previousPose=input.pose or ""
        return r,r.events
    end
    if not (dt>0 and dt<math.huge) then return r,r.events end
    local held=input.jump==true
    if input.tap or (held and not r.held) then r.pendingJump=true end
    r.held=held
    local pose=input.pose or ""
    if pose~=r.previousPose and duration[pose] then r.pendingPose=pose end
    r.previousPose=pose
    r.remainder+=math.min(dt,46)
    while r.remainder>=tick-1e-10 and not r.done do
        r.remainder-=tick
        simulate(r,input)
    end
    return r,r.events
end

-- Camera-relative prompts belong to the viewer, not the student positions.
local keys={sit="C",roll="R",stretch="T",nap="Z",meow="E"}
function Class.guide(r,yaw,touch)
    if not r.started then return "Jump here","Jump by the first pair, then sit for a photo." end
    local p,a=r.player,r.target
    local hint,msg=r.hint,r.message
    if r.holding or not a then return hint,msg end
    local upcoming=if touch then cue[r.upcoming] else keys[r.upcoming].."   "..cue[r.upcoming]
    if r.correcting then msg=(if touch then "Tap " else "Try ")..upcoming.." for this one." end
    if r.request=="jump" then hint="Jump then "..upcoming
    elseif r.request=="" and not p.airborne and r.approaching then
        local delta=math.atan2(a.x-p.x,a.z-p.z)-(yaw or 0)
        local turn=math.deg(math.atan2(math.sin(delta),math.cos(delta)))
        if math.abs(turn)>119 then hint=if touch then "Pull back to the pair" else "S   Back to the pair"
        elseif turn>29 then hint=if touch then "Move right to the pair" else "D   Move right to the pair"
        elseif turn< -29 then hint=if touch then "Move left to the pair" else "A   Move left to the pair"
        else hint=if touch then "Push up to the next pair" else "W   Move to the next pair" end
        if r.count>=2 and math.abs(turn)<=25 and p.speed>.36 and a.range<=11 and r.shot and
            r.elapsed-r.shot.at>.75 and not r.correcting then
            msg=if touch then "Flying shot? Hold Jump at 4 m" else "Flying shot? Hold Space at 4 m"
        end
    elseif p.airborne and not r.inReach then hint="Land near the pair" end
    return hint,msg
end

return Class
