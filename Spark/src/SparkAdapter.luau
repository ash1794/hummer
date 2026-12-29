-- Hummer's editor-facing Luau component. No private Spark calls or web APIs.
-- See SPARK-EDITOR.md for the host functions required by the scene.
local Adapter = {}
Adapter.__index = Adapter

local modes = {home=true, adventure=true, class=true, roam=true, studio=true}
local menu = {Enter="adventure", Space="adventure", A="adventure", T="class", O="roam", H="studio"}
local moves = {E="meow", P="purr", F="pounce", Z="nap", R="roll", G="groom", T="stretch", C="sit", L="loaf"}
local flight = {pounce=true,gather=true, rise=true, fall=true, land=true, reach=true, hang=true, pull=true, crest=true, slip=true}
local function smooth(t)
    t = math.clamp(t,0,1)
    return t*t*(3-2*t)
end

local function clearInput(self)
    self.keys, self.pending = {}, {}
    self.jumpOwner,self.pressed = nil,false
    self.jx,self.jz,self.drive,self.extended,self.throttle,self.sprint = 0,0,0,0,0,0
end

-- Host callbacks receive the current frame only. Never keep gameplay references in widgets.
function Adapter.new(Game, bindings, save)
    local a = setmetatable({core=Game, game=Game.new(save), bindings=bindings or {},
        visible={}, previous={}, connected={}, physical={}}, Adapter)
    clearInput(a)
    return a
end

function Adapter:click(command)
    if modes[command] then
        clearInput(self)
        self.pending.mode = command
    elseif command == "pause" then
        clearInput(self)
        self.pending.pause = true
    elseif not self.game.paused and self.game.mode ~= "home" then
        if command == "door" or command == "focus" then
            self.pending[command] = true
        elseif command == "prompt" then
            local round = self.game.class
            if round and round.request=="jump" then self:click("jump")
            elseif round and round.request ~= "" then self.pending.action = round.request
            elseif self.game.story then self.pending.focus = true end
        elseif command == "jump" then
            if not self.jumpOwner then self.pending.tap = true end
        else
            for _, name in pairs(moves) do
                if name == command then
                    self.pending.action = name
                    break
                end
            end
        end
    end
end

-- Bind once per component lifetime. Held jump uses press/release, not OnClick.
function Adapter:bindButtons(buttons)
    for command,button in pairs(buttons) do
        if not self.connected[button] then
            button:OnClick(function() self:click(command) end)
            self.connected[button] = true
        end
    end
end

function Adapter:jump(held,id)
    id = id or "touch"
    if id~="keyboard" then self.touch=true end
    if held and self.game.mode ~= "home" and not self.game.paused and not self.jumpOwner then
        self.jumpOwner = id
        self.pressed = true
    elseif not held and self.jumpOwner == id then
        self.jumpOwner = nil
        if self.pressed then self.pending.tap = true end
        self.pressed = false
    end
end

function Adapter:key(name,held)
    self.touch=false
    if self.physical[name] == held then return end
    self.physical[name] = held
    self.keys[name] = held
    local g = self.game
    if g.mode == "home" then
        if held and menu[name] then self:click(menu[name]) end
    elseif name == "Escape" or name == "Tab" then
        if held then self:click(if g.mode=="studio" then "home" else "pause") end
    elseif name == "Space" then self:jump(held,"keyboard")
    elseif held and name == "Enter" and g.paused then self:click("pause")
    elseif held and not g.paused then
        if moves[name] then self:click(moves[name])
        elseif g.mode=="studio" and (name=="1" or name=="2" or name=="3") then
            self.pending.view = tonumber(name)-1
        elseif name=="Enter" and g.class and g.class.done then self:click("class")
        elseif name=="B" or name=="Enter" then self:click("door")
        elseif name=="X" then self:click("prompt")
        elseif name=="O" and g.story then self:click(if g.mode=="roam" then "adventure" else "roam") end
    end
end

function Adapter:stick(x,z)
    self.touch=true
    self.jx,self.jz = x,z
end

function Adapter:orbit(yaw,pitch)
    self.pending.yaw = (self.pending.yaw or 0)+yaw
    self.pending.pitch = (self.pending.pitch or 0)+pitch
end

function Adapter:track(kind,index)
    self.pending.track={type=kind,index=index}
end

function Adapter:wear(id)
    self.pending.wear=id
end

function Adapter:blur()
    clearInput(self)
    table.clear(self.physical)
    if not self.game.paused and self.game.mode~="home" then self.pending.pause=true end
end

-- Match PlayerInput.TouchDrive. The stick's raw radius is intentionally unbounded.
local function steer(self,k,dt)
    local raw = math.sqrt(self.jx*self.jx+self.jz*self.jz)
    if raw > .05 then
        self.drive += dt
        self.extended = if raw>1.24 then self.extended+dt else 0
        local target = math.min(.15+.85*smooth(self.drive/.64),.1+.9*smooth((raw-.13)/1.11))
        self.throttle += math.clamp(target-self.throttle,-dt*6,dt*3.25)
        local run = smooth(math.max((raw-1.24)/1.04,(self.extended-.7)/.95))*smooth((self.drive-.64)/1.27)
        self.sprint += math.clamp(run-self.sprint,-dt*4.2,dt*1.35)
        k.x,k.z,k.run = self.jx/raw*self.throttle,self.jz/raw*self.throttle,self.sprint>=.5
        k.sprintAmount = self.sprint
    else
        self.drive,self.extended,self.throttle,self.sprint = 0,0,0,0
        local keys=self.keys
        k.x = (if keys.D or keys.Right then 1 else 0)-(if keys.A or keys.Left then 1 else 0)
        k.z = (if keys.W or keys.Up then 1 else 0)-(if keys.S or keys.Down then 1 else 0)
        k.run = keys.Shift==true
    end
end

local function catClip(p,speed)
    if flight[p.phase] then
        if p.phase=="gather" then return p.phase,.08*p.phaseProgress end
        if p.phase=="rise" or p.phase=="fall" then return p.phase,.48*p.phaseProgress end
        return p.phase,p.age
    end
    if p.action and p.action~="" then return p.action,p.sampleAge end
    if speed<.02 then return "idle" end
    local gait = if speed<2.15 then "walk" elseif speed<5.2 then "trot" else "run"
    local turn = p.turn or 0
    return gait..(if turn>.15 then "L" elseif turn<-.15 then "R" else "")
end

-- World transforms stay in Unity coordinates. The scene bindings handle each
-- engine's vector type, rotations and animation components at the very edge.
function Adapter:draw(dt)
    local g,b=self.game,self.bindings
    local active={}
    local function show(name,p,clip,age)
        active[name]=true
        if not self.visible[name] and b.visible then b.visible(name,true) end
        if not p then return end
        if b.place then b.place(name,p.x,p.y,p.z,p.yaw or 0) end
        if clip and b.animate then
            local old = self.previous[name]
            b.animate(name,clip,age,not old or old.clip~=clip,dt)
        end
        self.previous[name]={x=p.x,z=p.z,clip=clip}
    end
    if g.mode~="home" then
        local s,r,p=g.story,g.class,g.player
        if g.mode~="studio" then show(if s and s.room then "Room-"..s.room else "Campus") end
        local photo=r and r.done and r.portrait
        if photo then p=photo.player end
        show("Hummer",p,catClip(p,(p.speed or 0)*9.25))
        if b.wear then b.wear((s or r or g.studio or {}).bandana or -2) end
        if s and not s.room then
            for i,cat in ipairs(s.cats) do
                local name="Friend-"..s.map.friends[i].name
                local last=self.previous[name]
                local speed=0
                if last and dt>0 then speed=math.sqrt((cat.x-last.x)^2+(cat.z-last.z)^2)/dt end
                local clip=catClip(cat,speed)
                show(name,cat,if clip=="gather" then "sit" else clip)
            end
            if s.ball then show("Ball",s.ball) end
        elseif r then
            for i,a in ipairs(if photo then photo.students else r.students) do
                local clip=if a.watch>.4 then "React" elseif a.speed>.05 then "Walk" else "Idle"
                show("Students-"..(if photo then a.id else i-1),a,clip,if photo then a.since else nil)
            end
        end
        local c=g.camera
        if photo and b.camera then
            local l,t=photo.lens,photo.aim
            b.camera(l.x,l.y,l.z,t.x,t.y,t.z,photo.fov,0)
        elseif c.tx and b.camera then b.camera(c.x,c.y,c.z,c.tx,c.ty,c.tz,c.fov,c.shift or 0) end
    end
    for name in pairs(self.visible) do
        if not active[name] then
            if b.visible then b.visible(name,false) end
            self.previous[name]=nil
        end
    end
    self.visible=active
    if b.hud then b.hud(g.mode,g.paused,g.objective,g.message,g.class,g.story) end
    if b.cue then for _,event in ipairs(g.events) do b.cue(event) end end
end

function Adapter:step(dt,aspect)
    dt=math.clamp(dt,0,.1)
    local k = self.pending
    self.pending={}
    k.jump,k.aspect,k.touch=self.jumpOwner~=nil,aspect,self.touch==true
    self.pressed=false
    steer(self,k,dt)
    self.core.step(self.game,dt,k)
    if not self.game.paused then self:draw(dt)
    elseif self.bindings.hud then
        local g=self.game
        self.bindings.hud(g.mode,true,g.objective,g.message,g.class,g.story)
    end
    return self.game
end

return Adapter
