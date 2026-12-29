-- A single owner per pointer. Coordinates have a bottom-left origin in Spark.
local Drive={}
local codes={
    {"W","w","UpArrow"},{"A","a","LeftArrow"},{"S","s","DownArrow"},{"D","d","RightArrow"},
    {"Shift","LeftShift","RightShift"},{"Space","space"},{"Enter","Return"},{"Escape","Escape","Tab"},
    {"E","e"},{"P","p"},{"F","f"},{"Z","z"},{"R","r"},{"G","g"},{"T","t"},{"C","c"},{"L","l"},
    {"B","b"},{"X","x"},{"O","o"},{"H","h"},{"M","m"},{"Q","q"},{"1","Alpha1"},{"2","Alpha2"},{"3","Alpha3"}
}
local modes={home=true,adventure=true,class=true,studio=true,roam=true}
local overlays={moves=true,pause=true,map=true,photo=true,help=true,credits=true,license=true,wardrobe=true}
local function clear(h)
    table.clear(h.pointers)
    h.padX,h.padY,h.stickX,h.stickY,h.held,h.padOwner=nil,nil,0,0,nil,nil
    h.sim.jx,h.sim.jz=0,0
    h.sim.jumpOwner,h.sim.pressed=nil,false
end
local function close(h,all)
    local back=if not all then table.remove(h.stack) else nil
    h.panel=back
    h.page=0
    if back then return end
    table.clear(h.stack)
    if h.sim.game.paused then h.sim:click("pause") end
end
local function command(h,id)
    local a,g=h.sim,h.sim.game
    if id=="quiet" then
        h.quiet=not h.quiet
        Save.flush(h)
        return
    end
    if id=="close" then close(h,false) return end
    if modes[id] or id=="modes" then
        clear(h)
        h.panel=nil
        table.clear(h.stack)
        Save.flush(h)
        a:click(if id=="modes" then (if g.mode=="roam" then "adventure" else "roam") else id)
        return
    end
    if overlays[id] then
        if id=="map" and not g.story then return end
        if h.panel==id then close(h,false) return end
        if h.panel then table.insert(h.stack,h.panel) end
        h.panel=id
        h.photoAt=h.now
        h.tab,h.page=1,0
        clear(h)
        if not g.paused and g.mode~="home" then a:click("pause") end
        return
    end
    if id=="prev" or id=="next" then
        local n=if h.panel=="map" then 5 else #Notices
        h.page=(h.page+(if id=="prev" then -1 else 1))%n
    elseif string.sub(id,1,3)=="tab" then
        h.tab=tonumber(string.sub(id,4))
        h.page=0
    elseif string.sub(id,1,5)=="track" then
        local i=tonumber(string.sub(id,6))
        close(h,true)
        a:track(({"cat","butterfly","perch","room"})[h.tab],i)
    elseif string.sub(id,1,4)=="wear" then
        local n=tonumber(string.sub(id,5))
        if Game.wear(g,n) then
            Save.flush(h)
            close(h,true)
        end
    elseif string.sub(id,1,4)=="view" then
        a.pending.view=tonumber(string.sub(id,5))
    elseif id=="continue" then
        if Adventure.leaveSunset(g.story) then a:click("roam") end
    elseif h.panel=="moves" then
        close(h,true)
        a.pending.action=id
    else a:click(id) end
end
local function down(h,key,value)
    local a,g=h.sim,h.sim.game
    if not value then a:key(key,false) return end
    Sound.enable(h)
    a.touch=false
    if h.panel then
        if key=="Escape" or key=="M" or key=="Q" or key=="Enter" then command(h,"close") end
        return
    end
    if key=="Escape" then
        if g.mode=="studio" or g.class and g.class.done then command(h,"home")
        elseif g.mode~="home" then command(h,"pause") end
    elseif key=="M" and g.story then command(h,"map")
    elseif key=="Q" and g.mode~="home" then command(h,"moves")
    elseif g.mode=="home" and (key=="Enter" or key=="Space") then command(h,"class")
    else a:key(key,true) end
end
local function point(h,id,pos,phase,touch)
    local x=pos.x/h.camera.pixelWidth*h.w
    local y=(1-pos.y/h.camera.pixelHeight)*h.h
    local a=h.sim
    if not touch and phase~=1 then h.highlight=HUD.target(h,x,y) end
    local pointer=h.pointers[id]
    if phase==0 and not pointer then
        Sound.enable(h)
        if touch then a.touch=true end
        local key=HUD.target(h,x,y)
        if not key and not h.panel and a.game.player and not (a.game.class and a.game.class.done) then
            key=if (touch or h.portrait) and x<h.w*.46 and y>h.h*.32 and not a.game.studio then "pad" else "orbit"
        end
        if not key then return end
        if key=="pad" then
            if h.padOwner~=nil then return end
            h.padOwner=id
            h.padX,h.padY=x,y
        elseif key=="jump" then
            a:jump(true,id)
            if not touch then a.touch=false end
        elseif key~="orbit" then h.held=key end
        pointer={fromX=x,fromY=y,x=x,y=y,key=key}
        h.pointers[id]=pointer
    end
    if not pointer then return end
    local k=pointer.key
    if phase>=3 then
        h.pointers[id]=nil
        if k=="pad" then
            h.padX,h.padY,h.stickX,h.stickY,h.padOwner=nil,nil,0,0,nil
            a:stick(0,0)
        elseif k=="jump" then
            a:jump(false,id)
            if not touch then a.touch=false end
        elseif k~="orbit" then
            h.held=nil
            if phase==3 and HUD.target(h,x,y)==k then
                command(h,k)
                if k~="quiet" then Sound.cue(h,"confirm") end
            end
        end
        return
    end
    if k=="pad" then
        local u,v=x-pointer.fromX,y-pointer.fromY
        local r=math.max(45,math.sqrt(u*u+v*v))
        h.stickX,h.stickY=49*u/r,49*v/r
        a:stick(u/58,-v/58)
    elseif k=="orbit" then
        local scale=if touch then .0052 else .0046
        a:orbit((x-pointer.x)*scale,(y-pointer.y)*scale*.74)
    end
    pointer.x,pointer.y=x,y
end
function Drive.poll(h)
    for _,pair in ipairs(codes) do
        local pressed=Input.GetKey(pair[2]) or pair[3]~=nil and Input.GetKey(pair[3])
        if pressed~=(h.keys[pair[1]]==true) then
            h.keys[pair[1]]=pressed
            down(h,pair[1],pressed)
        end
    end
    local n=Input.touchCount
    if n>0 then
        h.lastTouch=h.now
        for i=0,n-1 do
            local t=Input.GetTouch(i)
            point(h,t.fingerId,t.position,t.phase,true)
        end
    elseif h.lastTouch then
        if h.now-h.lastTouch>.32 then
            for id,k in pairs(h.pointers) do
                if id~="mouse" then point(h,id,V(0,0,0),4,true) end
            end
            h.lastTouch=nil
        end
    else
        local pressed=Input.GetMouseButton(0)
        local phase=if pressed then (if h.mouse then 1 else 0) elseif h.mouse then 3 else 4
        point(h,"mouse",Input.mousePosition,phase,false)
        h.mouse=pressed
    end
end
