-- Shared simulation. No host APIs here. Y up, yaw in radians from +Z.
local Motor = require('./Motor')
local Camera = require('./Camera')
local Class = require('./Class')
local Adventure = require('./Adventure')
local Map = require('../../checks/spark/AdventureData')
local Ground = require('../../checks/spark/Ground')
local Game = {}
local sin, cos, atan = math.sin, math.cos, math.atan2
local function placeView(c,x,y,z,dist,pitch,bearing,fov)
    local horizontal=dist*cos(pitch)
    c.x,c.y,c.z=x-horizontal*sin(bearing),y+dist*sin(pitch),z-horizontal*cos(bearing)
    c.tx,c.ty,c.tz,c.fov=x,y,z,fov
end

local function portrait(g,i)
    local c=g.camera
    local face,profile=i==2,i==1
    c.yaw,c.pitch=if face then math.pi elseif profile then math.pi/2 else 2.48,if profile then .016 elseif face then .04 else .15
    g.view=i
end

local function resetView(g)
    local p=g.player
    g.camera={yaw=0,pitch=0}
    if g.mode=="studio" then portrait(g,0)
    elseif g.story then g.camera=Camera.new(p) end
end

local function storeWalk(g)
    if g.story then g.save.walk=Adventure.save(g.story) end
end
function Game.save(g)
    storeWalk(g)
    return g.save
end

function Game.open(g,mode)
    if not table.find({"home","class","studio","adventure","roam"},mode) then return end
    if g.story and not g.story.ending and (mode=="roam" or mode=="adventure") then
        Adventure.setRoam(g.story,mode=="roam")
        g.mode=mode
        g.paused=false
        return
    end
    if g.story then Adventure.bank(g.story,false) end
    storeWalk(g)
    g.studio,g.face=nil,nil
    g.paused,g.mode,g.class,g.story,g.player=false,mode,nil,nil,nil
    g.message,g.objective,g.idle,g.poseTime,g.events="","",0,0,{}
    g.stand,g.previousJump,g.release=false,false,false
    if mode=="class" then
        g.class=Class.new({ground=Ground,best=g.save.best})
        g.class.bandana=Adventure.new(Map,g.save.walk,false).bandana
        g.player=g.class.player
    elseif mode=="adventure" or mode=="roam" then
        g.story=Adventure.new(Map,g.save.walk,mode=="roam")
        g.player=Motor.new(g.story.spawn,Ground)
        g.story.visible=function(a,b)
            return Motor.sight(g.player,{x=a.x,y=a.y+.48,z=a.z},{x=b.x,y=b.y+.48,z=b.z},.12,.06)>=.99
        end
    elseif mode=="studio" then
        g.player={x=0,y=0,z=0,yaw=0,speed=0,action="",grounded=true,phase="ground"}
        g.studio=Adventure.new(Map,g.save.walk,false)
    end
    resetView(g)
end

function Game.new(saved)
    local g={save=saved or {},time=0,aspect=1.6,events={}}
    Game.open(g,"home")
    return g
end

function Game.wear(g,id)
    local s=g.story or g.studio
    if not s or not Adventure.selectBandana(s,id) then return false end
    g.save.walk=Adventure.save(s)
    return true
end

local function frameStudio(g,dt,k)
    local c=g.camera
    if k.view then portrait(g,k.view) end
    if k.action and g.studio.moves[k.action] then
        g.player.action=k.action
        g.poseTime=0
        table.insert(g.events,k.action)
    end
    local pose=g.studio.moves[g.player.action]
    g.poseTime+=dt
    if pose and g.poseTime>=pose.duration then g.player.action="" end
    g.player.sampleAge=g.poseTime
    c.yaw+=k.yaw or 0
    c.pitch=math.clamp(c.pitch+(k.pitch or 0),0,1.12)
    local profile,face=g.view==1,g.view==2
    local dist=face and 1.15 or profile and 4.5 or 2.48
    local h=face and math.max(.315,.464/g.aspect) or profile and math.max(.81,1.65/g.aspect) or math.max(1.04,1.38/g.aspect)
    placeView(c,0,face and .454 or .265,face and .31 or -.105,dist,c.pitch,c.yaw,math.deg(2*math.atan(.5*h/dist)))
    g.objective="Meet Hummer"
end

local function frameClass(g,dt,k)
    local c,p,r=g.camera,g.player,g.class
    local narrow=1-math.clamp((g.aspect-.55)/.69,0,1)
    local wide=1-narrow
    local a=c.yaw
    local side=0
    if r.target and not r.done then
        local dx,dz=r.target.x-p.x,r.target.z-p.z
        side=math.clamp(dx*cos(a)-dz*sin(a),-2.1,2.1)*.22*wide*math.clamp((8-math.sqrt(dx*dx+dz*dz))/3,0,1)
    end
    c.side=(c.side or 0)+(side-(c.side or 0))*(1-math.exp(-9*dt))
    local offset=.21+.26*narrow
    local height=1.1+.74*wide+.09*p.y
    local tilt=math.rad(15-25*wide)+c.pitch
    placeView(c,p.x+sin(a)*offset+cos(a)*c.side,height,p.z+cos(a)*offset-sin(a)*c.side,
        2.8+1.17*narrow,tilt,a,70+6*wide)
    c.shift=-.466*wide
    g.objective=string.format("%d / 8",r.count)
    local hint,msg=Class.guide(r,c.yaw,k.touch)
    g.message=if msg~="" then msg else hint
end

local function axis(yaw,k)
    local x,z=k.x or 0,k.z or 0
    local n=math.max(1,math.sqrt(x*x+z*z))
    return (x*cos(yaw)+z*sin(yaw))/n,(z*cos(yaw)-x*sin(yaw))/n
end

local function cue(g,name)
    table.insert(g.events,name)
end

local function walk(g,dt,k)
    local p,s,c=g.player,g.story,g.camera
    local x,z=Camera.input(c,p,dt,k.x or 0,k.z or 0,(k.yaw or 0)~=0 or (k.pitch or 0)~=0,false,k.touch)
    local a=k.action or ""
    local jumping=k.jump==true or k.tap==true
    if s.ending then x,z,a,jumping=0,0,"",false end
    -- A greeting owns the pose just until the invitation. Walking past a
    -- friend while calling out is fine. Holding a stick must not cancel it.
    local wanted=a~="" and a or s.action
    if wanted~="" and wanted==s.request and wanted~="meow" and wanted~="pounce" and not jumping then
        x,z=0,0
    end
    if k.track then Adventure.track(s,k.track.type,k.track.index) end
    if k.focus and s.goal then
        local mark=Adventure.next(s,p) or s.goal
        g.face=atan(mark.x-p.x,mark.z-p.z)
    end
    local yaw=k.yaw or 0
    if yaw~=0 then g.face=nil end
    if g.face then
        local d=g.face-c.inputAngle
        yaw=atan(sin(d),cos(d))*(1-math.exp(-10*dt))
        if math.abs(atan(sin(d),cos(d)))<.003 then g.face=nil end
    end
    Motor.step(p,dt,{x=x,z=z,sprint=k.run,sprintAmount=k.sprintAmount,jump=k.jump and not s.ending,jumpPressed=k.tap and not s.ending,pounce=a=="pounce"})
    if p.teleported then resetView(g) end
    local events=Adventure.step(s,dt,p,{action=a,door=k.door,base=Motor.base(p,p.x,p.z),cancel=jumping or (x*x+z*z>.01 and wanted~="meow" and wanted~="purr")})
    if s.teleport then
        Motor.place(p,s.teleport,s.room)
        resetView(g)
        c=g.camera
    end
    if p.landed then cue(g,"land") end
    if a~="" then cue(g,a) end
    for _,v in ipairs(events or s.events) do cue(g,v.kind) end
    g.mode=s.roam and "roam" or "adventure"
    local busy=p.speed>.05 or not p.grounded or a~="" or jumping or (s.action or "")~=""
    g.idle=busy and 0 or g.idle+dt
    p.action=if s.ending then "nap" elseif g.idle>17 then "fullGroom" elseif g.idle>12 then "sit" else s.action or ""
    if g.idle>42 then g.idle=0 end
    if s.ending then
        local at=Map.stage
        placeView(c,at.x,at.y+.35,at.z,6.8,.23,.5,42)
    else
        Camera.step(c,p,dt,{yaw=yaw,pitch=k.pitch or 0,aspect=g.aspect})
    end
    g.objective=s.objective
    g.message=if s.message~="" then s.message else s.prompt
end

function Game.step(g,dt,k)
    k=k or {}
    dt=math.clamp(dt,0,.1)
    g.aspect=math.clamp(k.aspect or g.aspect,.3,4)
    if k.mode then Game.open(g,k.mode) end
    if k.wear~=nil then Game.wear(g,k.wear) end
    if k.pause and g.mode~="home" then
        g.paused=not g.paused
        if g.paused then
            if g.class then Class.step(g.class,dt,{paused=true})
            elseif g.story then Motor.cancel(g.player) end
        end
    end
    table.clear(g.events)
    if g.paused or g.mode=="home" then return g end
    g.time+=dt
    if g.mode=="class" then
        local c=g.camera
        c.yaw+=k.yaw or 0
        c.pitch=math.clamp(c.pitch+(k.pitch or 0),-.16,.55)
        local x,z=axis(c.yaw,k)
        local r,events=Class.step(g.class,dt,{x=x,z=z,run=k.run,jump=k.jump,tap=k.tap,pose=k.action or ""})
        for _,v in ipairs(events or r.events) do cue(g,v) end
        if r.done then g.save.best=r.best end
        frameClass(g,dt,k)
    elseif g.mode=="studio" then frameStudio(g,dt,k)
    else walk(g,dt,k) end
    return g
end

return Game
