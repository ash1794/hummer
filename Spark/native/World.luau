-- Runtime presentation in Spark's coordinate system. The imported glTF files
-- are already converted from right to left handed at import.
local World={}
local V=Vector3
local deg=math.deg
local function face(t,x,y,z,tx,ty,tz)
    t.position=V(x,y,z)
    t.rotation=Quaternion.LookRotation(V(tx-x,ty-y,tz-z))
end
local function child(root,name)
    if not root then return nil end
    if root.name==name then return root end
    for i=0,root.transform.childCount-1 do
        local found=child(root.transform:GetChild(i).gameObject,name)
        if found then return found end
    end
    return nil
end
local function visible(v,on)
    if v.on~=on then
        v.o:SetActive(on)
        v.on=on
    end
end
local function paint(o,component,c)
    local r=o:GetComponent(component)
    if r then r:SetTint(c) end
end
local function soften(o,kind)
    if not o then return end
    local renderer=o:GetComponent(kind)
    if not renderer then return end
    if renderer.shadowCastingMode~=nil then renderer.shadowCastingMode=0 end
    if renderer.receiveShadows~=nil then renderer.receiveShadows=false end
end
local function detail(h,name)
    local clone=go.Instantiate(h.details[name])
    clone:SetActive(false)
    return {o=clone,t=clone.transform,on=false}
end
local function reset(obj)
    local t=obj.transform
    t.position=V(0,0,0)
    t:SetEulerAngles(0,0,0)
    t.localScale=V(1,1,1)
    return {o=obj,t=t}
end
function World.prepare(h)
    h.world,h.details,h.wings,h.trail={},{},{},{}
    h.camera=go:GetComponent("Camera")
    h.camera.nearClipPlane=.022
    h.camera.farClipPlane=278
    h.sky=h.camera.clearFlags
    h.light=go.Find("Directional Light"):GetComponent("Light")
    h.sun=go.Find("Directional Light").transform
    local missing={}
    for _,name in ipairs(Models) do
        local obj=go.Find(name..".glb") or go.Find(name)
        if obj then
            local v=reset(obj)
            h.world[name]=v
            if name=="Ashoka" then
                local function mount(k,name)
                    local part=child(obj,"Area_"..k)
                    if not part then table.insert(missing,"Area_"..k) return end
                    local group=reset(part)
                    h.world[name]=group
                    visible(group,false)
                end
                mount("Campus","Campus")
                for _,room in ipairs(AdventureData.rooms) do mount(room.slug,"Room-"..room.slug) end
            elseif name=="Details" then
                for _,k in ipairs({"Contact","Trail","Wing","Halo"}) do
                    h.details[k]=child(obj,k)
                    soften(h.details[k],"MeshRenderer")
                end
            elseif name=="Hummer" or string.sub(name,1,7)=="Friend-" or string.sub(name,1,9)=="Students-" then
                v.anim=obj:GetComponent("ModelAnimator")
                v.friend=string.sub(name,1,7)=="Friend-"
                v.student=string.sub(name,1,9)=="Students-"
                if not v.anim then table.insert(missing,name.." animation") end
                if not v.student then
                    v.scarf=child(obj,"Hummer_Bandana")
                    if not v.friend then
                        soften(child(obj,"Hummer_Locks"),"SkinnedMeshRenderer")
                        soften(child(obj,"Hummer_Fans"),"SkinnedMeshRenderer")
                    end
                    if v.scarf then v.scarf:SetActive(false) end
                end
                if v.friend then
                    for _,f in ipairs(AdventureData.friends) do
                        if name=="Friend-"..f.name then v.t.localScale=V(f.scale,f.scale,f.scale) end
                    end
                end
            end
            visible(v,name=="Ashoka")
        else table.insert(missing,name) end
    end
    assert(#missing==0,"Check imported assets: "..table.concat(missing,", "))
    for _,v in pairs(h.world) do
        if v.anim then v.shadow=detail(h,"Contact") end
    end
    h.mark=detail(h,"Halo")
    for i=1,13 do h.trail[i]=detail(h,"Trail") end
    local sphere=GameObject.CreatePrimitive("Sphere")
    h.world.Ball=reset(sphere)
    sphere.transform.localScale=V(.148,.148,.148)
    paint(sphere,"MeshRenderer",Color(.99,.52,.09))
    visible(h.world.Ball,false)
    local plane=go.Find("Plane")
    if plane then plane:SetActive(false) end
    h.floor=GameObject.CreatePrimitive("Cube")
    if h.floor then
        h.floor:SetActive(false)
        h.floor.transform.position=V(0,-.054,0)
        h.floor.transform.localScale=V(58,.10,58)
        paint(h.floor,"MeshRenderer",Color(.82,.75,.65))
    end
    for _,n in ipairs({"Touch Controls","Player","StudentOne.glb"}) do
        local o=go.Find(n)
        if o then o:SetActive(false) end
    end
    local bounce=GameObject("Reflected sky")
    h.fill=bounce:AddComponent("Light")
    if h.fill then
        h.fill.type=1
        h.fill.color=Color(1,.897,.772)
        h.fill.shadows=0
        h.fill.intensity=.58
        h.bounce=bounce.transform
    end
    h.lens=GameObject("Student phone")
    local c=h.lens:AddComponent("Camera")
    c.nearClipPlane=.023
    c.farClipPlane=24
    c.depth=h.camera.depth+2
    c.enabled=false
    h.phone=c
end
local colors={Color(.21,.45,.67),Color(.75,.25,.13),Color(.47,.21,.47),Color(.08,.54,.48),Color(.97,.67,.12)}
local friends={idle=true,sit=true,loaf=true,nap=true,meow=true,purr=true,walk=true,trot=true,run=true,pounce=true}
local function pose(v,clip,age,dt,photo)
    local m=v.anim
    if not m or not v.on then return end
    if v.friend then
        clip=string.gsub(clip,"[LR]$","")
        if not friends[clip] then clip="idle" end
    end
    local changed=v.clip~=clip
    if changed then
        local snap=clip=="rise" or clip=="land" or clip=="gather" or clip=="fall"
        if not v.clip or photo then m:Play(clip)
        else m:CrossFade(clip,if snap then .044 else .145) end
        v.clip,v.age=clip,0
    end
    local take=Clips[clip]
    local rate=1
    if photo and v.student then rate=0
    elseif age~=nil and take and not v.friend then rate=0 end
    if rate~=v.rate then m.speed=rate v.rate=rate end
    if rate==0 and age~=nil then
        local phase=age
        if take and phase>=take[1] then
            phase=if take[2]>=0 then take[2]+(phase-take[2])%math.max(.01,take[1]-take[2]) else take[1]-.002
        end
        m:SetTime(clip,math.max(0,phase))
    elseif take and not v.student then
        v.age+=dt
        if v.age>=take[1]-.02 and take[2]>=0 then
            v.age=take[2]
            m:SetTime(clip,v.age)
        end
    end
end
function World.bindings(h)
    local b={}
    b.visible=function(name,on)
        local v=h.world[name]
        visible(v,on)
        if not on then
            if v.shadow then visible(v.shadow,false) end
            v.clip,v.rate=nil,nil
        end
    end
    b.wear=function(style)
        local v=h.world.Hummer
        if v.scarf and style~=v.worn then
            v.worn=style
            v.scarf:SetActive(style>=-1)
            if style>=-1 then paint(v.scarf,"SkinnedMeshRenderer",colors[style+2]) end
        end
    end
    b.place=function(name,x,y,z,yaw)
        local v=h.world[name]
        local g=h.sim.game
        local p=g.player
        local near=not v.friend or (x-p.x)^2+(z-p.z)^2<57^2
        visible(v,near)
        if not near then
            visible(v.shadow,false)
            v.clip=nil
            return
        end
        v.t.position=V(x,y,z)
        v.t:SetEulerAngles(0,deg(yaw),0)
        if not v.shadow then return end
        local floor=y
        if name=="Hummer" and p.map and not p.grounded and not (g.class and g.class.done) then
            floor=Motor.floor(p,x,z,y+.055,.075)
        end
        local a=1/(1+.36*math.max(0,y-floor))
        local sh=v.shadow
        visible(sh,true)
        sh.t.position=V(x,floor+.012,z)
        sh.t:SetEulerAngles(0,deg(yaw),0)
        sh.t.localScale=V(.54*a,1,(if v.student then .63 else 1.01)*a)
    end
    b.animate=function(name,clip,age,_,dt)
        local r=h.sim.game.class
        pose(h.world[name],clip,age,dt,r and r.done)
    end
    b.camera=function(x,y,z,tx,ty,tz,fov,shift)
        local g=h.sim.game
        if g.class and g.class.done then
            -- Preserve the full 16:9 group inside a narrower phone.
            fov=math.min(107,deg(2*math.atan(math.tan(math.rad(fov*.5))*math.max(1,1.76/h.aspect))))
        elseif shift~=0 then
            local d=math.sqrt((tx-x)^2+(tz-z)^2)
            ty=y+d*math.tan(math.atan2(ty-y,d)+math.atan(shift*math.tan(math.rad(.5*fov)))*1.22)
        end
        h.camera.fieldOfView=fov
        face(go.transform,x,y,z,tx,ty,tz)
    end
    b.cue=function(id) Sound.cue(h,id) end
    return b
end

local function handset(h,g)
    local r,p=g.class,g.player
    local still=r and r.shot and r.elapsed-r.shot.at<1.56
    local on=r and not r.done and not g.paused and not h.panel and (still or (r.handset or 0)>0)
    h.phoneFrame=nil
    local cam=h.phone
    if not on then
        if h.print then visible(h.print,false) end
        if cam.enabled then cam.enabled=false end
        return
    end
    local size=if h.portrait then 174 else 203
    local bx,by=h.w-size/2-32,if h.portrait then 328 else 272
    h.phoneFrame={x=bx,y=by,w=size,credit=if still then r.shot.label else "Through their eyes"}
    cam.rect=Rect((bx-size/2)/h.w,1-(by+size/2)/h.h,size/h.w,size/h.h)
    local x,y,z,yaw=p.x,p.y,p.z,p.yaw
    local low=p.action=="loaf" or p.action=="roll" or p.action=="nap"
    local fly=false
    if still then
        local s=r.shot.frame
        if not h.print then
            local copy=go.Instantiate(h.world.Hummer.o)
            h.print={o=copy,t=copy.transform,anim=copy:GetComponent("ModelAnimator"),scarf=child(copy,"Hummer_Bandana")}
        end
        local v=h.print
        visible(v,true)
        fly=r.shot.label=="In flight"
        low=s.pose=="loaf" or s.pose=="roll" or s.pose=="nap"
        x,y,z,yaw=0,-90,0,0
        if h.lastShot~=r.shot then
            h.lastShot=r.shot
            v.t.position=V(x,y,z)
            v.t:SetEulerAngles(0,0,0)
            local name=if fly then "rise" elseif Clips[s.pose] then s.pose else "sit"
            v.anim:Play(name)
            v.anim.speed=0
            v.anim:SetTime(name,if fly then .3 else s.age or 0)
            if v.scarf then
                local id=h.world.Hummer.worn or -2
                v.scarf:SetActive(id>=-1)
                if id>=-1 then paint(v.scarf,"SkinnedMeshRenderer",colors[id+2]) end
            end
        end
        cam.clearFlags=2
        cam.backgroundColor=Color(.32,.51,.52)
    else
        if h.print then visible(h.print,false) end
        cam.clearFlags=h.sky
    end
    local bearing=yaw+(if fly then .92 else .18)
    local look=if fly then .02 elseif low then .1 else .202
    local height=if fly then .31 elseif low then .19 else .36
    face(h.lens.transform,x+math.sin(bearing)*1.25,y+height+.093,z+math.cos(bearing)*1.25,
        x+math.sin(yaw)*look,y+height,z+math.cos(yaw)*look)
    cam.fieldOfView=if fly then 64 elseif low then 43 else 32
    cam.enabled=true
end
local function landmarks(h,s,p)
    local out=s and not s.room
    local t=out and s.time or 0
    for i,w in ipairs(AdventureData.wings) do
        local a=w.at
        local near=out and not s.done.butterfly[i] and (p.x-a.x)^2+(p.z-a.z)^2<31^2
        local v=h.wings[i]
        if near then
            if not v then v=detail(h,"Wing") h.wings[i]=v end
            visible(v,true)
            local k=w.offset+t*w.speed
            v.t.position=V(a.x-math.sin(k)*.4,a.y+w.height+.15*math.sin(k*3),a.z+.4*math.cos(k))
            v.t.rotation=go.transform.rotation
            v.t.localScale=V(.22*(.3+.7*math.abs(math.sin(k*11))),.19,1)
        elseif v then visible(v,false) end
    end
    local goal=out and s.goal
    local target=goal and Adventure.next(s,p)
    h.goal=goal or nil
    if not target then
        for _,v in ipairs(h.trail) do visible(v,false) end
        visible(h.mark,false)
        return
    end
    local dx,dz=target.x-p.x,target.z-p.z
    local d=math.max(.01,math.sqrt(dx*dx+dz*dz))
    local ux,uz=dx/d,dz/d
    local yaw=deg(math.atan2(ux,uz))
    for i,v in ipairs(h.trail) do
        local to=.58+i*.59
        local show=to<d-.28
        visible(v,show)
        if show then
            local dx2=if i%2==0 then -.09 else .09
            local x,z=p.x+ux*to-uz*dx2,p.z+uz*to+ux*dx2
            v.t.position=V(x,Motor.floor(p,x,z,p.y+.4,.05)+.019,z)
            v.t:SetEulerAngles(0,yaw,0)
            local scale=.184+.035*math.sin(i*.56-t*3.1)
            v.t.localScale=V(scale,1,scale)
        end
    end
    visible(h.mark,true)
    h.mark.t.position=V(goal.x,(goal.y or 0)+.021,goal.z)
    local q=1.1+.07*math.sin(t*4)
    h.mark.t.localScale=V(q,1,q)
end
function World.step(h,g)
    local mode=g.mode
    if g.paused~=h.stopped then
        h.stopped=g.paused
        for _,v in pairs(h.world) do
            if v.anim then v.anim.speed=if g.paused then 0 else v.rate or 1 end
        end
    end
    local studio=mode=="studio"
    local dusk=g.story and g.story.ending
    local sunStyle=if studio then 1 elseif dusk then 2 else 0
    if h.sunStyle~=sunStyle then
        h.sunStyle=sunStyle
        h.camera.clearFlags=if studio then 2 else h.sky
        if studio then h.camera.backgroundColor=Color(.8,.75,.68) end
        if h.floor then h.floor:SetActive(studio) end
        h.sun:SetEulerAngles(if studio then 37 elseif dusk then 14 else 38,if studio then 158 else -125,0)
        if h.fill then
            h.bounce:SetEulerAngles(12,if studio then -58 else 36,0)
            h.fill.intensity=if studio then .93 elseif dusk then .38 else .64
        end
        h.light.color=if studio then Color(1,.953,.89) elseif dusk then Color(1,.65,.46) else Color(1,.911,.799)
        h.light.intensity=if studio then 1.47 elseif dusk then 1.05 else 1.28
    end
    if not g.paused then landmarks(h,g.story,g.player) end
    handset(h,g)
end
