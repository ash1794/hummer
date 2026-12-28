-- Headless web test host. This is intentionally outside the Spark module.
local function quote(s)
    return '"'..(string.gsub(s,'[%z\1-\31\\"]',function(c)
        if c=='"' or c=='\\' then return '\\'..c end
        return string.format("\\u%04x",string.byte(c))
    end))..'"'
end
local function json(v)
    local t=type(v)
    if t=="number" then return if math.abs(v)<math.huge then tostring(v) else "null" end
    if t=="boolean" then return tostring(v) end
    if t=="string" then return quote(v) end
    if t~="table" then return "null" end
    local values={}
    if #v>0 then
        for i,w in ipairs(v) do values[i]=json(w) end
        return "["..table.concat(values,",").."]"
    end
    for name,w in pairs(v) do
        table.insert(values,quote(tostring(name))..":"..json(w))
    end
    return "{"..table.concat(values,",").."}"
end
local g,adapter,actors,view,cloth
local function initialise(s)
    local store={}
    if s and s.walk and s.walk.version==1 then
        local w=s.walk
        local function list(t,n)
            local a={}
            if t then
                for i=0,n-1 do if t[i]==nil then break end table.insert(a,t[i]) end
            end
            return a
        end
        local p=w.purse or {}
        store.walk={version=1,physical=true,roam=w.roam,finished=w.finished,friends=list(w.friends,5),found=list(w.found,30),
            climbs=list(w.climbs,6),visits=list(w.visits,6),player=w.player,target=w.target,
            purse={coins=p.coins,worn=p.worn,style=p.style,best=p.best,longest=p.longest,combos=p.combos,
                bestLine=list(p.bestLine,8),discoveries=list(p.discoveries,18)}}
    end
    if s and s.best and type(s.best.count)=="number" and type(s.best.tenths)=="number" then
        store.best={count=math.clamp(s.best.count,0,8),tenths=math.clamp(s.best.tenths,0,450)}
    end
    actors={}
    adapter=SparkAdapter.new(Game,{
        visible=function(n,v) if v then actors[n]={} else actors[n]=nil end end,
        place=function(n,x,y,z,a) local q=actors[n] q.x,q.y,q.z,q.yaw=x,y,z,a end,
        animate=function(n,clip,age) actors[n].clip,actors[n].age=clip,age end,
        camera=function(x,y,z,tx,ty,tz,fov,shift) view={x=x,y=y,z=z,tx=tx,ty=ty,tz=tz,fov=fov,shift=shift} end,
        wear=function(value) cloth=value end,
    },store)
    g=adapter.game
end

local function actor(p)
    if not p then return nil end
    return {x=p.x,y=p.y,z=p.z,yaw=p.yaw,speed=p.speed,phase=p.phase,motion=p.motion,action=p.action,grounded=p.grounded,
        sampleAge=p.sampleAge or p.motionAge,age=p.age,watch=p.watch,gait=p.gait,won=p.won,since=p.since,id=p.id}
end
local function frame(dt,input)
    local k={}
    for _,key in ipairs({"mode","pause","door","wear","x","z","run","jump","tap","action","yaw","pitch","view","aspect","focus","touch","sprintAmount"}) do
        k[key]=input[key]
    end
    if input.mark then k.track={type=input.mark,index=input.index} end
    if k.mode then adapter:click(k.mode) end
    if k.pause then adapter:click("pause") end
    if input.blur then adapter:blur() end
    if k.wear~=nil then adapter:wear(k.wear) end
    if k.view then adapter.pending.view=k.view end
    if k.action then adapter:click(k.action) end
    if k.door then adapter:click("door") end
    if k.track then adapter:track(k.track.type,k.track.index) end
    if k.focus then adapter:click("focus") end
    if k.tap then adapter:click("jump") end
    adapter:orbit(k.yaw or 0,k.pitch or 0)
    adapter.touch=k.touch==true
    if k.touch then adapter:stick(k.x,k.z)
    else
        adapter.jx,adapter.jz=0,0
        adapter.keys={W=k.z>0,S=k.z<0,A=k.x<0,D=k.x>0,Shift=k.run}
    end
    adapter:jump(k.jump==true,"keyboard")
    adapter:step(dt,k.aspect)
    local p,c,s,r=g.player,g.camera,g.story,g.class
    local frame={mode=g.mode,paused=g.paused,player=actor(p),camera=view,actors=actors,cloth=cloth,
        time=g.time,events=g.events,objective=g.objective,message=g.message,view=g.view}
    if p and p.map then
        frame.floor=if p.grounded then p.y else Motor.floor(p,p.x,p.z,p.y+.025,.025)
    end
    if s then
        local cats={}
        for i,cat in ipairs(s.cats) do cats[i]=actor(cat) end
        frame.story={friends=s.friends,coins=s.coins,perches=s.perches,butterflies=s.butterflies,room=s.room,request=s.request,
            door=s.door,ending=s.ending,endingTime=s.endingTime,finished=s.finished,bandana=s.bandana,cats=cats,combo=s.combo,
            total=s.total,link=s.link,ball=actor(s.ball),found=Adventure.save(s).found}
        frame.goal=s.goal
    elseif r then
        local people={}
        for i,v in ipairs(r.students) do people[i]=actor(v) end
        frame.round={bandana=r.bandana,students=people,count=r.count,elapsed=r.elapsed,started=r.started,done=r.done,request=r.request,progress=r.progress,shot=r.shot,
            upcoming=r.upcoming,portrait=r.portrait,tenths=r.tenths,best=r.best,record=r.record}
        frame.goal=actor(r.target)
    elseif g.mode=="studio" then frame.bandana=g.studio.bandana end
    if input.save or k.mode or k.wear or #g.events>0 then frame.saved=Game.save(g) end
    return json(frame)
end
return initialise,frame
