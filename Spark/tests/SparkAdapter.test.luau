-- Headless tests of the production simulation and projected scene commands.
local Adapter = require("../src/SparkAdapter")
local Game = require("../src/Game")
local Motor = require("../src/Motor")
local visible, poses, clips, views, events = {}, {}, {}, 0, {}
local screen, stopped, bandana
local function finite(x) return type(x)=="number" and math.abs(x)<math.huge end
local s = Adapter.new(Game,{
    visible=function(name,v) visible[name]=v end,
    place=function(name,x,y,z,yaw)
        assert(visible[name] and finite(x) and finite(y) and finite(z) and finite(yaw),name)
        poses[name]={x=x,y=y,z=z,yaw=yaw}
    end,
    animate=function(name,clip,age,changed,dt)
        assert(poses[name] and type(clip)=="string" and #clip>0 and type(changed)=="boolean" and dt>=0)
        assert(age==nil or finite(age))
        clips[name]=clip
    end,
    camera=function(x,y,z,tx,ty,tz,fov,shift)
        assert(finite(x) and finite(y) and finite(z) and finite(tx) and finite(ty) and finite(tz))
        assert(fov>0 and fov<180 and finite(shift))
        views+=1
    end,
    hud=function(mode,paused) screen,stopped=mode,paused end,
    wear=function(id) bandana=id end,
    cue=function(name) events[name]=(events[name] or 0)+1 end,
})
local function frame(n)
    for _=1,n or 1 do s:step(1/60,1.6) end
end
local function press(key)
    s:key(key,true)
    s:key(key,false)
    frame()
end

frame()
assert(screen=="home" and views==0 and not visible.Hummer)
press("H")
assert(screen=="studio" and visible.Hummer and clips.Hummer=="idle" and views==1)
press("2")
assert(s.game.view==1)
press("Escape")
assert(screen=="home" and visible.Hummer==false)
press("T")
assert(screen=="class" and visible.Campus and visible["Students-7"])
local firstZ=poses.Hummer.z
s:stick(0,1.4)
s:jump(true,1)
s:jump(false,2)
frame(12)
assert(clips.Hummer=="gather" and s.jumpOwner==1)
s:jump(false,1)
frame(7)
assert(s.game.player.y>0 and clips.Hummer=="rise" and events.takeoff==1)
frame(75)
assert(poses.Hummer.z>firstZ)
s:blur()
frame()
assert(stopped)
local t=s.game.time
local count=views
frame(10)
assert(t==s.game.time and count==views)
press("Enter")
assert(not stopped and s.game.time>t)
frame(2720)
assert(s.game.class.done and events.bell==1)
assert(clips.Hummer==s.game.class.portrait.player.action)
assert(not visible["Students-7"])
press("Enter")
assert(not s.game.class.done and visible["Students-7"])
s:click("adventure")
frame()
assert(screen=="adventure" and visible["Friend-Chai"] and not visible["Students-0"])
press("E")
frame(5)
assert(events.meow and clips.Hummer=="meow")
press("O")
assert(screen=="roam")
for _,room in ipairs(s.game.story.map.rooms) do
    local root="Room-"..room.slug
    Motor.place(s.game.player,room.at)
    press("B")
    assert(visible[root] and not visible.Campus and not visible["Friend-Chai"],root)
    press("B")
    assert(not visible[root] and visible.Campus and visible["Friend-Chai"],root)
end
s:wear(-1)
s:stick(.1,1.1)
frame(65)
assert(s.game.story.bandana==-1 and clips.Hummer~="idle" and bandana==-1)
s:key("Tab",true)
frame()
s:key("Tab",true)
frame()
assert(stopped, "key repeat resumed a paused game")
s:key("Tab",false)
press("Tab")
assert(not stopped)
s:click("home")
frame()
assert(not visible.Campus and not visible["Friend-Chai"])
press("T")
assert(bandana==-1, "class must use the saved bandana")
print("Spark adapter: real simulation, four modes, event edges, two thumbs, focus loss, six room transitions, bandana, portrait and replay passed")
