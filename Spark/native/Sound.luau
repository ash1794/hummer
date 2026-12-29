-- Reuse the original performances plus the release Foley. The atlas has .25 s
-- of silence between samples, longer than the maximum integration step.
local Sound={}
local function source(label,clip,loop)
    if not clip then return nil end
    local o=GameObject(label)
    local a=o:AddComponent("AudioSource")
    a.playOnAwake=false
    a.spatialBlend=0
    a.volume=0
    a.loop=loop
    a.clip=clip
    return a
end
function Sound.prepare(h,assets)
    h.garden=source("Courtyard",assets.garden,true)
    h.gold=source("Evening",assets.golden,true)
    h.purring=source("Contentment",assets.purr,true)
    h.shots={}
    h.shot=0
    for i=1,6 do
        local a=source("Voice "..i,assets.moments,false)
        if a then table.insert(h.shots,{voice=a,untilTime=0}) end
    end
    h.floorTime,h.purrEnd=0,0
end
function Sound.enable(h)
    if h.audioReady then return end
    h.audioReady=true
    if h.garden then h.garden:Play() end
    if h.gold then h.gold:Play() end
    if h.purring then h.purring:Play() end
end
local function play(h,key,level,rate)
    if h.quiet or not h.audioReady or #h.shots<6 then return end
    local q=Sounds[key]
    if not q then return end
    h.shot=h.shot%5+1
    local s=h.shots[if key=="shutter" then 6 else h.shot]
    local a=s.voice
    a:Stop()
    a.volume=level or .86
    a.pitch=rate or 1
    a.time=q[1]
    a:Play()
    s.untilTime=h.now+q[2]/(rate or 1)+.027
end
local remap={discovery="butterfly",invite="heart",bank="wallet",unlock="confirm",
             enter="confirm",exit="confirm",move="coin",sunset="settle",finish="heart",start="hover"}
function Sound.cue(h,kind)
    local r=h.sim.game.class
    if kind=="purr" or kind=="bell" and r and r.count==8 then h.purrEnd=h.now+3.9 return end
    if kind=="meow" or kind=="invite" then
        local id=(h.call or 0)+math.random(1,9)
        h.call=id%10
        play(h,"mew"..h.call,.65,.96+math.random()*.075)
        if kind=="meow" then return end
    end
    if kind=="shutter" then h.flash=h.now end
    if kind=="land" then h.floorTime=h.now+.13 end
    play(h,remap[kind] or kind,if kind=="move" then .52 else .86)
end
function Sound.step(h,dt)
    local g=h.sim.game
    local r,p=g.class,g.player
    for _,s in ipairs(h.shots) do
        if s.untilTime>0 and (s.untilTime<=h.now or h.quiet or g.paused) then
            s.voice:Stop()
            s.untilTime=0
        end
    end
    if not h.audioReady then return end
    local gain=if h.quiet or g.paused then 0 else 1
    local rest=p and (p.action=="nap" or p.action=="loaf" or p.action=="purr")
    local focus=if r then 1-.67*(r.listening or 0) else 1
    local function bed(a,v)
        if not a then return end
        local t=v*gain
        if math.abs(a.volume-t)>.0001 then a.volume=if gain==0 then 0 else a.volume+(t-a.volume)*(1-math.exp(-dt*6)) end
    end
    bed(h.garden,.38*focus)
    bed(h.gold,(if r and not r.done then .09 else .23)*focus)
    bed(h.purring,if rest or h.purrEnd>h.now then .5 else 0)
    if gain==0 or not p then return end
    if p.grounded and p.speed>.043 and h.now>=h.floorTime then
        local key=if g.story and g.story.room then "step_terrace" elseif p.swimming then "step_pool" elseif r then "step" else "step_grass"
        play(h,key,.79,.88+math.random()*.21)
        h.floorTime=h.now+math.clamp(.178/(1+p.speed*1.6),.074,.19)
    end
    if p.phase~=h.phase and not r then
        local tone=({rise="takeoff",pounce="takeoff",hang="catch",pull="climb",slip="slide"})[p.phase]
        if tone then play(h,tone,.86) end
    end
    h.phase=p.phase
end
