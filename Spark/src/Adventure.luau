-- Feed fixed seconds and the post-motor state. Inputs are one-shot commands.
-- The renderer owns the scene, animation and persistence. Read events before the
-- next tick and apply teleport once. World coordinates match Motor (radian yaw).
local A = {}
local costs = {30,140,360,720}
local cloth = {"Sky","Brick","Jamun","Peacock","Marigold"}
local lists = {cat="friends",butterfly="wings",perch="perches",room="rooms"}
local function distance(a,b)
    local dx,dz = a.x-b.x,a.z-b.z
    return math.sqrt(dx*dx+dz*dz)
end
local function bearing(a,b)
    return math.atan2(b.x-a.x,b.z-a.z)
end
local function pose(at,yaw)
    return {x=at.x,y=at.y,z=at.z,yaw=yaw or at.yaw or 0}
end
local function contains(site,p,pad)
    return math.abs(site.at.x-p.x)<site.w*.5+(pad or 0) and math.abs(site.at.z-p.z)<site.d*.5+(pad or 0)
end
local function gap(site,p)
    local x,z=math.max(0,math.abs(site.at.x-p.x)-site.w*.5),math.max(0,math.abs(site.at.z-p.z)-site.d*.5)
    return math.sqrt(x*x+z*z)
end
local function emit(s,kind,label,amount)
    table.insert(s.events,{kind=kind,label=label,amount=amount or 0})
end
local function finite(n)
    return type(n)=="number" and math.abs(n)<math.huge
end
local function money(n)
    return finite(n) and math.clamp(math.floor(n),0,999999999) or 0
end
local function credit(s,n)
    local before=s.coins
    s.coins=money(before+n)
    for i,price in ipairs(costs) do
        if before<price and s.coins>=price then emit(s,"unlock",cloth[i+1]) end
    end
    return s.coins-before
end
function A.selectBandana(s,i)
    if not finite(i) or i%1~=0 or i< -2 or i>=#costs or (i>=0 and s.coins<costs[i+1]) then return false end
    s.bandana=i
    s.bandanaName=cloth[i+2] or ""
    return true
end

-- In memory each receipt is indexed from one. Saves and Unity use zero-based
-- IDs, a reflected X axis and the last safe outdoor checkpoint.
local function valid(s,kind,i)
    if kind=="stage" then return i==1 and not s.finished end
    return lists[kind] and type(i)=="number" and s.map[lists[kind]][i] and (kind=="room" or not s.done[kind][i])
end
local function destination(s)
    local t=s.target
    if not t or not valid(s,t.type,t.index) then
        t=nil
        for i in ipairs(s.map.friends) do
            if not s.done.cat[i] then
                t={type="cat",index=i}
                break
            end
        end
        if not t and not s.finished then t={type="stage",index=1} end
        s.target=t
    end
    s.goal=nil
    if s.ending or s.room then
        s.objective=""
        return
    end
    if not t or s.roam and (t.type=="cat" or t.type=="stage") then
        s.objective=s.roam and "Free roam" or "Explore campus"
        return
    end
    local item=t.type=="stage" and {at=s.map.stage,name="Amphitheatre"} or s.map[lists[t.type]][t.index]
    local p=item.at
    s.goal={type=t.type,index=t.index,name=item.name,x=p.x,y=p.y,z=p.z}
    s.objective=((t.type=="cat" or t.type=="room") and "Find " or "")..item.name
end
function A.track(s,kind,index)
    if s.ending or not valid(s,kind,index) then return false end
    s.target={type=kind,index=index}
    if kind=="cat" or kind=="stage" then A.setRoam(s,false) end
    destination(s)
    return true
end
local function restore(s,kind,entries)
    local n=0
    if type(entries)=="table" then
        for _,id in ipairs(entries) do
            if finite(id) and valid(s,kind,id+1) and not s.done[kind][id+1] then
                s.done[kind][id+1]=true
                n+=1
            end
        end
    end
    return n
end
function A.new(map,save,free)
    assert(map.version==1 and #map.friends==5 and #map.rooms==6 and #map.moves==9,"CampusAdventure data required")
    if type(save)~="table" or save.version~=1 then save={} end
    local purse=type(save.purse)=="table" and save.purse or {}
    local s={map=map,time=0,roam=free==true or free==nil and save.roam==true,done={cat={},room={},perch={},butterfly={}},
        moves={},cats={},events={},ending=false,endingTime=0,wasAir=false,doorTime=1,age=0,
        prompt="",request="",message="",messageUntil=0,action="",coins=money(purse.coins),
        best=money(purse.best),longest=money(purse.longest),combos=money(purse.combos),sessionBest=0,
        bestLine={},discoveries={},cool={},combo=0,total=0,remaining=0,score="",link="",nextMove=""}
    for _,m in ipairs(map.moves) do s.moves[m.id]=m end
    s.friends=restore(s,"cat",save.friends)
    s.butterflies=restore(s,"butterfly",save.found)
    s.perches=restore(s,"perch",save.climbs)
    s.visits=restore(s,"room",save.visits)
    s.finished=save.finished==true and s.friends==#map.friends
    for i,f in ipairs(map.friends) do
        s.cats[i]=pose(s.done.cat[i] and f.seat or f.at,f.yaw)
    end
    if type(purse.bestLine)=="table" then
        for _,id in ipairs(purse.bestLine) do
            if #s.bestLine>=8 then break end
            if s.moves[id] or table.find({"landing","climb","bench","perch","soft","leap","race"},id) then table.insert(s.bestLine,id) end
        end
    end
    if type(purse.discoveries)=="table" then
        for _,name in ipairs(purse.discoveries) do
            if type(name)=="string" and #name<=40 and not table.find(s.discoveries,name) and #s.discoveries<18 then
                table.insert(s.discoveries,name)
            end
        end
    end
    if not (finite(purse.worn) and purse.worn>=0 and A.selectBandana(s,purse.worn)) then
        A.selectBandana(s,purse.style=="sky" and -1 or -2)
    end
    s.spawn=pose(map.spawn,bearing(map.spawn,map.friends[1].at))
    local p,b=save.player,map.limit
    if type(p)=="table" and finite(p.x) and finite(p.z) and finite(p.angle) and math.abs(p.angle)<500 then
        local scale=save.physical and 1 or map.plan
        local x,z=p.x*scale,p.z*scale
        if x>=b.west+.25 and x<=b.east-.25 and z>=b.north+.25 and z<=b.south-.25 then
            s.spawn={x=-x,y=0,z=z,yaw=-p.angle}
            if contains(map.shelf,s.spawn,.16) then
                s.spawn.y=map.shelf.at.y
                for i,f in ipairs(map.friends) do
                    if f.ledge and not p.onReadingLedge and not s.done.cat[i] then s.spawn=pose(f.foot,map.shelfYaw-math.pi) end
                end
            end
        end
    end
    s.checkpoint=pose(s.spawn)
    local mark=save.target
    if type(mark)=="table" and finite(mark.index) then s.target={type=mark.type,index=mark.index+1} end
    destination(s)
    return s
end
function A.save(s)
    local function ids(kind)
        local out={}
        for i in ipairs(s.map[lists[kind]]) do if s.done[kind][i] then table.insert(out,i-1) end end
        return out
    end
    local p=s.checkpoint
    return {version=1,physical=true,roam=s.roam,finished=s.finished,friends=ids("cat"),found=ids("butterfly"),
        climbs=ids("perch"),visits=ids("room"),target=s.target and {type=s.target.type,index=s.target.index-1},
        player={x=-p.x,z=p.z,angle=-p.yaw,onReadingLedge=contains(s.map.shelf,p,.16) and math.abs(p.y-s.map.shelf.at.y)<.04},
        purse={coins=s.coins,worn=math.max(-1,s.bandana),style=s.bandana==-1 and "sky" or "",
            best=s.best,longest=s.longest,combos=s.combos,bestLine=table.clone(s.bestLine),discoveries=table.clone(s.discoveries)}}
end
local function discover(s,label,n)
    local paid=credit(s,n)
    s.message=label.." · +"..paid.." coins"
    s.messageUntil=s.time+3.5
    emit(s,"discovery",label,paid)
    destination(s)
end
local function collect(s,p,air)
    local nearest,wing=1.46,nil
    for i,w in ipairs(s.map.wings) do
        local d=distance(w.at,p)
        if not s.done.butterfly[i] and d<nearest then nearest,wing=d,i end
    end
    if wing then
        local h=p.y-s.map.wings[wing].at.y
        if h>-.93 and h<2.26 then
            s.done.butterfly[wing]=true
            s.butterflies+=1
            discover(s,"Butterfly found · "..s.butterflies.."/"..#s.map.wings,5)
        end
    end
    if air then return end
    for i,b in ipairs(s.map.perches) do
        if not s.done.perch[i] and math.abs(b.at.y-p.y)<=.075 and contains(b,p,.15) then
            s.done.perch[i]=true
            s.perches+=1
            discover(s,b.name,15)
            break
        end
    end
end

-- Pay base coins once at the contact frame. Only the multiplier is at risk
-- while the chain is open. A cooldown survives banking or a mode change.
function A.bank(s,miss)
    s.flight=nil
    s.poseJudged=true
    if s.combo==0 then return end
    local n=miss and s.base or s.total
    if not miss then
        credit(s,s.total-s.base)
        if n>s.best or n==s.best and #s.line>#s.bestLine then s.bestLine=table.clone(s.line) end
        s.best=math.max(n,s.best)
        s.sessionBest=math.max(n,s.sessionBest)
        s.longest=math.max(s.longest,s.combo)
        if s.combo>=2 then s.combos=money(s.combos+1) end
    end
    s.score=n..(miss and " coins kept" or " coins banked")
    s.receipt=s.time+2.4
    s.combo,s.remaining,s.total,s.prev,s.nextMove=0,0,0,nil,""
    emit(s,miss and "miss" or "bank",s.score,n)
end
local function reward(s,c,move,id,label,points,link,nextMove)
    local key=id.."@"..(c.listener and (id=="greet" or id=="trust" or id=="blink") and c.listener or c.site)
    if (s.cool[key] or 0)>s.time or s.combo>0 and s.seen[key] then return false end
    if s.combo==0 then s.base,s.line,s.seen=0,{},{} end
    s.cool[key],s.seen[key]=s.time+22,true
    s.link=link or ""
    if link then
        if not table.find(s.discoveries,link) then table.insert(s.discoveries,link) end
        points+=5
    end
    s.base+=points
    s.combo+=1
    s.total=s.base*math.min(5,s.combo)
    s.remaining=6
    s.score=(link or label).." · "..s.base.." × "..math.min(5,s.combo).." = "..s.total
    s.nextMove=nextMove or ""
    if link=="Sun salutation" and s.longest<3 or s.combo>=4 and nextMove=="purr" then s.nextMove="loaf" end
    s.prev={move=move,id=id,site=c.site,listener=c.listener}
    if #s.line<8 then table.insert(s.line,move=="landing" and id or move) end
    local paid=credit(s,points)
    emit(s,"move",s.score,paid)
    if s.moves[move] and s.moves[move].rest then A.bank(s) end
    return true
end
local spots={
    library={nap="Window nap",loaf="Quiet reading"},dining={sit="Saved a seat",loaf="Sunny sill"},
    lecture={meow="Class comment",sit="Front row"},auditorium={meow="Mic check",roll="Curtain call"},
    student={sit="Movie night",nap="Courtyard nap"},commons={loaf="Blue armchair",stretch="Study stretch"}
}
local function judge(s,c)
    local id=s.action
    local move=s.moves[id]
    local previous=s.prev or {}
    local prev,same=previous.move,previous.site==c.site
    local heard=same and c.listener and c.listener==previous.listener
    local quiet=s.room=="library" or s.room=="commons"
    local stage,desk=s.room=="auditorium",s.room=="lecture"
    local function earn(key,label,points,link,nextMove)
        return reward(s,c,id,key,label,points,link,nextMove)
    end
    if s.invite then return earn("invite","Hello "..s.invite.name,10,nil,"purr") end
    if c.book and move.rest then return earn("bookmark","Living bookmark",7,same and prev=="landing" and "Study break") end
    if c.spot and c.spot.action==id then
        local link=stage and id=="roll" and prev=="meow" and same and "Standing ovation"
            or desk and id=="meow" and prev=="sit" and same and "Final answer"
            or prev=="landing" and (quiet and "Study break" or s.room=="dining" and "Lunch break")
        return earn("spot:"..id,spots[s.room][id] or c.spot.text,11,link,stage and id=="meow" and "roll" or "purr")
    end
    if id=="meow" and c.listener then
        return earn("greet",c.group and "Photobomb" or c.tea and "A little wave" or quiet and "A reader looks up" or "Student hello",8,nil,"sit")
    elseif id=="purr" and c.listener then
        return earn("trust","Heard a purr",7,heard and (prev=="meow" or prev=="sit") and "Fast friends","loaf")
    elseif id=="sit" and heard and prev=="meow" then
        return earn("blink",c.group and "Held still" or "Slow blink",8,
            c.group and "Mess Lawns portrait" or c.tea and "Chai for three" or quiet and "Study break" or "Office hours","purr")
    elseif id=="sit" and c.bench then
        return earn("bench-sit","Bench watch",6,previous.id=="bench" and same and "Front-row seat","stretch")
    elseif id=="meow" and stage then return earn("stage","Centre stage",6,nil,"roll")
    elseif id=="meow" and s.area=="Atrium" then return earn("echo","Atrium echo",7,nil,"roll")
    elseif id=="meow" and c.perch then return earn("lookout","Lookout call",9,prev=="landing" and "Room with a view","groom")
    elseif id=="purr" and s.area=="Dhaba" then return earn("chai","Chai break",6,nil,"sit")
    elseif id=="sit" and desk then return earn("class","Class is in",6,nil,"meow")
    elseif id=="roll" then
        if stage and prev=="meow" and same then return earn("stage-roll","Curtain call",8,"Standing ovation","sit") end
        if c.grass then return earn("lawn","Lawn break",6,prev=="landing" and "Soft landing","stretch") end
        if s.area=="Amphitheatre" then return earn("bow","Curtain call",7,prev=="meow" and "Encore","stretch") end
        return earn(id,move.label,4,nil,"stretch")
    elseif id=="stretch" then
        local link=prev=="roll" and (stage and "Take a bow" or "Sun salutation") or previous.id=="bench" and same and "Golden hour"
        return earn(id,c.bench and "Bench stretch" or c.grass and "Lawn stretch" or "Long stretch",(c.bench or c.grass) and 8 or 5,link,"groom")
    elseif id=="groom" then return earn(id,quiet and "Study break" or "Paw wash",quiet and 8 or 5,prev=="stretch" and "Clean sweep","loaf")
    elseif move.rest then
        return earn(id,quiet and "Library rest" or c.bench and "Bench nap" or move.label,(quiet or c.bench) and 7 or 3,prev=="groom" and "Bedtime ritual")
    end
    return earn(id,move.label,id=="purr" and 3 or 2,nil,id=="sit" and "purr" or id=="purr" and "stretch" or "sit")
end
local function combo(s,dt,p,c,air,landed,miss)
    if miss then
        A.bank(s,true)
        return
    end
    if air and not s.wasAir and not s.skipFlight then
        s.flight={start=s.time,pounce=s.action=="pounce",race=s.invite and s.invite.action=="pounce"}
    end
    local hold=false
    local flight=s.flight
    if flight then
        if p.caught or p.phase=="hang" or p.phase=="pull" then flight.caught=true end
        if landed then
            local function earn(id,text,points,nextMove) reward(s,c,"landing",id,text,points,nil,nextMove) end
            if flight.caught then earn("climb","Ledge catch",12,"meow")
            elseif c.bench then earn("bench","Bench landing",10,"sit")
            elseif c.perch or c.elevated then earn("perch","High landing",8,"stretch")
            elseif flight.race then earn("race","Race Nimbu",10,"roll")
            elseif c.grass then earn("soft","Lawn landing",5,"roll")
            elseif flight.pounce then earn("pounce","Pounce",4,"roll")
            elseif (p.speed or 0)>.1 then earn("leap","Running leap",3,"sit") end
            s.flight=nil
        else hold=s.time-flight.start<1.6 end
    end
    local move=s.moves[s.action]
    if move and move.scoreAt>=0 then
        if not s.poseJudged and s.age+1e-6>=move.scoreAt then
            s.poseJudged=true
            s.earned=judge(s,c)
        end
        if s.earned and s.age<math.min(move.duration,move.scoreAt+(move.id=="sit" and 1.2 or 7)) then hold=true end
    end
    if s.combo>0 and not hold then
        s.remaining-=dt
        if s.remaining<=0 and not (move and not s.poseJudged and s.age+s.remaining>=0) then A.bank(s) end
    elseif s.combo==0 and (s.receipt or 0)<s.time then s.score,s.link="","" end
end
local function grass(map,p,base)
    if contains(map.pool,p) or p.y>base+.09 or distance(p,map.stage)<12.8*map.plan then return false end
    for _,v in ipairs(map.paths) do
        local dx,dz,x,z=v.u-v.x,v.v-v.z,p.x-v.x,p.z-v.z
        local u=math.clamp((x*dx+z*dz)/(dx*dx+dz*dz),0,1)
        if (x-u*dx)^2+(z-u*dz)^2<(v.width*.5+.38)^2 then return false end
    end
    return true
end
local function area(map,p)
    local field=map.field
    if ((p.x-field.at.x)/field.w)^2+((p.z-field.at.z)/field.d)^2<=.25 then return "Sunken Field" end
    local name,nearest="",math.huge
    for _,m in ipairs(map.landmarks) do
        local d=distance(p,m)
        if d<nearest then name,nearest=m.name,d end
    end
    return name
end
local function visible(s,a,b)
    return not s.visible or s.visible(a,b)
end
local function context(s,p,base)
    local map,room=s.map,s.inside
    s.area=room and room.name or area(map,p)
    local c={site=s.room or s.area,elevated=p.y-base>.54}
    if room then
        for _,spot in ipairs(room.spots) do
            if math.abs(p.y-spot.at.y)<.16 and distance(p,spot.at)<spot.radius then
                c.spot=spot
                break
            end
        end
        if c.elevated then
            for _,b in ipairs(room.books) do
                local x,z,co,si=p.x-b.at.x,p.z-b.at.z,math.cos(b.yaw),math.sin(b.yaw)
                if math.abs(p.y-b.at.y)<=.09 and math.abs(x*co-z*si)<.46 and math.abs(x*si+z*co)<.34 then
                    c.book=true
                    break
                end
            end
        end
    else
        for _,b in ipairs(map.benches) do
            if math.abs(p.y-b.at.y)<.04 and contains(b,p) then
                c.site,c.bench=b.name,true
                break
            end
        end
        if c.elevated then
            for _,b in ipairs(map.perches) do
                if math.abs(p.y-b.at.y)<.075 and distance(p,b.at)<1.7 then
                    c.site,c.perch=b.name,true
                    break
                end
            end
        end
        if s.action=="roll" or s.action=="stretch" or s.wasAir then c.grass=grass(map,p,base) end
    end
    local nearest=5.75
    local function listen(at,id,seat)
        local tea=not room and seat and seat~="lawn"
        local d=distance(p,at)-(tea and .43 or 0)
        if d>=nearest or math.abs(p.y-at.y)>2.7 or not visible(s,p,at) then return end
        nearest=d
        c.group,c.tea=seat=="lawn",tea
        c.listener=c.group and "lawn-photo" or c.site.."@"..id
    end
    for i,a in ipairs(room and room.people or map.guests) do listen(a.at,i,a.seat) end
    if not room then
        for i,r in ipairs(map.routes) do
            local length=distance(r.a,r.b)
            local leg=length/r.pace+r.chatFor
            local elapsed=(s.time+r.start/r.pace)%(leg*2)
            local t=math.min(1,(elapsed%leg)*r.pace/length)
            if elapsed>=leg then t=1-t end
            listen({x=r.a.x+(r.b.x-r.a.x)*t,y=r.a.y,z=r.a.z+(r.b.z-r.a.z)*t},"route"..i)
        end
    end
    return c
end

-- Search the production walk grid by Manhattan distance. A frontier keyed by
-- integer cost avoids sorting a full queue on every step. Only rebuild on a
-- destination change or a deviation. Coordinates reverse X exactly once.
local function route(map,p,q)
    local g,b=map.grid,map.limit
    local w,h=g.w,g.h
    local function cell(a)
        return math.clamp(math.floor((-a.x-b.west)/g.size+.5),1,w-2)
            +w*math.clamp(math.floor((a.z-b.north)/g.size+.5),1,h-2)
    end
    local function point(k)
        return {x=-b.west-(k%w)*g.size,y=0,z=b.north+math.floor(k/w)*g.size}
    end
    local function open(k)
        return k>=0 and k<w*h and bit32.btest(string.byte(g.cells,math.floor(k/8)+1),bit32.lshift(1,k%8))
    end
    local function nearest(origin)
        if open(origin) then return origin end
        local best,d2=origin,math.huge
        for x=-6,6 do
            for z=-6,6 do
                local n=origin+z*w+x
                local d=x*x+z*z
                if d<d2 and open(n) then best,d2=n,d end
            end
        end
        return best
    end
    local start,finish=nearest(cell(p)),nearest(cell(q))
    local fx,fz=finish%w,math.floor(finish/w)
    local function estimate(i) return math.abs(fx-i%w)+math.abs(fz-math.floor(i/w)) end
    local priority=estimate(start)
    local queue={[priority]={start}}
    local count,visited=1,0
    local cost,parent,closed={[start]=0},{},{}
    local dirs={1,-1,w,-w}
    while count>0 and visited<w*h do
        while not queue[priority] or #queue[priority]==0 do priority+=1 end
        local at=table.remove(queue[priority])
        count-=1
        if at==finish then break end
        if closed[at] then continue end
        closed[at]=true
        visited+=1
        local nextCost=cost[at]+1
        for _,d in ipairs(dirs) do
            local n=at+d
            if not closed[n] and open(n) and (not cost[n] or cost[n]>nextCost) then
                cost[n],parent[n]=nextCost,at
                local score=nextCost+estimate(n)
                queue[score]=queue[score] or {}
                table.insert(queue[score],n)
                count+=1
            end
        end
    end
    local out={}
    if not parent[finish] and start~=finish then return out end
    local at,prior=finish,nil
    while at and at~=start do
        local d=at-parent[at]
        if d~=prior then table.insert(out,1,point(at)) end
        at,prior=parent[at],d
    end
    if #out==0 or distance(out[#out],q)>.2 then table.insert(out,pose(q)) else out[#out]=pose(q) end
    return out
end
local function plan(s,p)
    local goal=s.goal
    if not goal then return {} end
    if goal.type=="cat" then
        local f=s.map.friends[goal.index]
        if f.ledge then
            local path=gap(s.map.shelf,p)<=s.map.reach+.00001 and {} or route(s.map,p,f.foot)
            table.insert(path,pose(f.at))
            return path
        end
    elseif goal.type=="perch" then
        local caps,first=s.map.perches,goal.index
        while first>1 and distance(caps[first].at,caps[first-1].at)<5 do first-=1 end
        for i=first,goal.index do
            local cap=caps[i]
            if math.abs(cap.at.y-p.y)<=.075 and contains(cap,p,.15) then first=i end
        end
        local path=route(s.map,p,caps[first].at)
        for i=first+1,goal.index do table.insert(path,pose(caps[i].at)) end
        return path
    end
    return route(s.map,p,goal)
end
function A.next(s,p)
    if not s.goal then return nil end
    if distance(s.goal,p)<4 and visible(s,p,s.goal) then return s.goal end
    local nav=s.nav
    if not nav or nav.goal~=s.goal or distance(nav.last,p)>5 then
        nav={goal=s.goal,last=pose(p),path=plan(s,p),index=1}
        s.nav=nav
    end
    local index=nav.index
    while index<#nav.path and distance(p,nav.path[index])<1.1 do index+=1 end
    nav.index=index
    return nav.path[index] or s.goal
end

local function travel(actor,at,length)
    local d=distance(actor,at)
    local a=d<.0001 and 1 or math.min(1,length/d)
    if d>.001 then actor.yaw=bearing(actor,at) end
    actor.x+=(at.x-actor.x)*a
    actor.z+=(at.z-actor.z)*a
    actor.y+=(at.y-actor.y)*a
    return a==1
end
local function welcome(s,index,p)
    if s.done.cat[index] then return end
    local f=s.map.friends[index]
    local cat=s.cats[index]
    s.done.cat[index],s.friends=true,s.friends+1
    s.nearby,s.request,s.prompt=nil,"",""
    s.message,s.messageUntil=f.reply,s.time+3.5
    emit(s,"invite",f.name,s.friends)
    destination(s)
    cat.depart=s.time+.56
    cat.action="meow"
    cat.road=1
    if index==1 and s.goal and s.goal.type=="cat" and distance(cat,s.goal)>=16 then
        local path=plan(s,cat)
        if #path>0 then
            local point=pose(cat)
            travel(point,path[1],2.2)
            table.insert(path,1,point)
            s.guide={path=path,goal=s.goal.index,i=1,wait=0,pace=0,last=pose(p),back={pose(cat)}}
            s.message="Follow Chai to "..s.goal.name.."!"
        end
    end
end
local function guide(s,cat,p,dt)
    local g=s.guide
    local range=distance(cat,p)
    local point=g.path[g.i]
    local last=g.i==#g.path or distance(cat,g.path[#g.path])<5.2
    if not s.goal or s.goal.type~="cat" or s.goal.index~=g.goal or range>23 or last and (g.wait>12 or g.wait>1.5 and range<5) then
        -- Retrace the safe outbound corners before rejoining the fixed home road.
        cat.returning=g.back
        s.guide=nil
        destination(s)
        return
    end
    g.pace+=(distance(g.last,p)/math.max(.001,dt)-g.pace)*(1-math.exp(-7*dt))
    g.last=pose(p)
    if s.request=="" then s.objective="Follow Chai" end
    if g.wait>0 or last then
        g.wait+=dt
        cat.yaw=bearing(cat,p)
        cat.action="sit"
        if not g.tagged and range<2.55 and math.abs(cat.y-p.y)<.7 and visible(s,cat,p) and s.request=="" then
            g.tagged=true
            discover(s,"Tag! You caught Chai",5)
        end
        if not last and (g.tagged and g.pace>.65 or range<4 and g.wait>1.1 or g.pace>1 and distance(p,point)<distance(cat,point)) then
            g.wait=0
        end
        return
    end
    cat.action=""
    local speed=math.clamp(g.pace+(5-range)*1.7,3.65,10.8)
    if g.i==1 then speed=math.max(5.4,speed) end
    if travel(cat,point,speed*dt) then
        table.insert(g.back,point)
        if g.i==1 or range>8 then g.wait=dt end
        g.i+=1
    end
end
local function spring(s,i,p)
    local cat,f=s.cats[i],s.map.friends[i]
    local yaw=p.yaw or 0
    local x,z=math.sin(yaw),math.cos(yaw)
    local dx,dz=cat.x-p.x,cat.z-p.z
    local side=(dx*z-dz*x<0 and -1 or 1)*1.63
    local along=math.clamp(3.2-x*dx-z*dz,-.81,1.23)
    local u,v=z*side+x*along,-x*side+z*along
    cat.spring={t=s.time,from=pose(cat),x=u,z=v}
    if not s.ball then s.ball=pose(f.at) end
    local d=math.sqrt(u*u+v*v)
    s.strike={from=pose(s.ball),x=u/d,z=v/d,time=s.time+.083}
end
local function ball(s,at,p,waiting)
    if distance(at,p)>30 then
        s.ball,s.strike=nil,nil
        return
    end
    if not s.ball and waiting then
        local a=bearing(at,p)
        local x,z=math.sin(a),math.cos(a)
        s.ball={x=at.x+x*.55+z*.12,z=at.z+z*.55-x*.12,y=at.y+.074}
    end
    local hit=s.strike
    if not hit then return end
    local elapsed=math.max(0,s.time-hit.time)
    local t=math.min(1,elapsed/1.07)
    local d=3.87*t*(2-t)
    local span=.326
    while elapsed>span and span>.05 do
        elapsed-=span
        span*=.46
    end
    local up=span>.05 and 8.175*elapsed*(span-elapsed) or 0
    s.ball.x,s.ball.z,s.ball.y,s.ball.roll=hit.from.x+hit.x*d,hit.from.z+hit.z*d,at.y+.074+up,d/.074
end
local function residents(s,p,dt)
    for i,f in ipairs(s.map.friends) do
        local cat=s.cats[i]
        if s.ending then
            cat.x,cat.y,cat.z,cat.yaw=f.seat.x,f.seat.y,f.seat.z,f.angle
            cat.action=s.endingTime>=f.sleep and (f.sprawl and "loaf" or "nap") or "sit"
            continue
        end
        if f.action=="pounce" then ball(s,f.at,p,not s.done.cat[i]) end
        if cat.spring then
            local jump=cat.spring
            local t=math.clamp((s.time-jump.t-.09)/.39,0,1)
            cat.x,cat.y,cat.z=jump.from.x+t*jump.x,f.at.y+1.23*t*(1-t),jump.from.z+t*jump.z
            cat.yaw,cat.action=math.atan2(jump.x,jump.z),"pounce"
            if t==1 then cat.spring=nil end
        elseif not s.done.cat[i] then
            local near=distance(cat,p)<5.6
            cat.yaw=near and bearing(cat,p) or f.yaw
            cat.action=near and (f.action=="pounce" and "gather" or "sit") or f.rest[1] and f.rest[1].action or ""
            if f.action=="pounce" then travel(cat,f.at,2*dt) end
        elseif cat.depart and s.time<cat.depart then continue
        elseif i==1 and s.guide then guide(s,cat,p,dt)
        elseif cat.returning and #cat.returning>0 then
            cat.action=""
            if travel(cat,cat.returning[#cat.returning],dt*6.4) then table.remove(cat.returning) end
        elseif cat.road and f.road[cat.road] then
            cat.action=""
            if travel(cat,f.road[cat.road],dt*math.max(f.pace,6.4)) then cat.road+=1 end
        else cat.action,cat.yaw="sit",f.angle end
    end
end

local function stop(s)
    s.action,s.age,s.invite,s.poseJudged,s.earned="",0,nil,false,false
end
function A.setRoam(s,free)
    if s.ending or free==s.roam then return end
    A.bank(s)
    stop(s)
    s.skipFlight=s.wasAir
    s.request,s.prompt,s.nearby,s.race,s.roam="","",nil,nil,free
    s.message=""
    destination(s)
end
local function door(s,p,input,dt,air)
    s.door=nil
    s.doorTime+=dt
    if air then
        s.threshold=0
        return false
    end
    local room,index=s.inside,nil
    if not room then
        for i,r in ipairs(s.map.rooms) do
            local dx,dz=p.x-r.door.x,p.z-r.door.z
            local depth=dx*r.nx+dz*r.nz
            if p.y<(r.slug=="library" and 1.54 or .69) and depth>-.63 and depth<r.gap+1.42 and math.abs(dx*r.nz-dz*r.nx)<2.94 then
                room,index=r,i
                break
            end
        end
    end
    if not room then
        s.threshold=0
        return false
    end
    s.door=room.slug
    local x,z=math.sin(p.yaw or 0),math.cos(p.yaw or 0)
    local inward=if s.inside then p.x^2+(p.z-13.42)^2<1.96 and z>.65 else x*room.nx+z*room.nz<-.64
    s.threshold=if inward and (p.speed or 0)>.05 and s.doorTime>.7 then (s.threshold or 0)+dt else 0
    if s.autoDoor and s.doorTime<.4 or not input.door and s.threshold<=.24 then return false end
    s.door,s.doorTime,s.autoDoor,s.threshold=nil,0,not input.door,0
    s.nearby,s.request,s.prompt,s.race=nil,"","",nil
    stop(s)
    if s.inside then
        s.teleport=pose(room.at,math.atan2(room.nx,room.nz))
        s.checkpoint=pose(s.teleport)
        s.room,s.inside=nil,nil
        emit(s,"exit",room.name)
    else
        s.room,s.inside=room.slug,room
        s.teleport={x=0,y=0,z=9.53,yaw=math.pi}
        emit(s,"enter",room.name)
        if s.target and s.target.type=="room" and s.target.index==index then s.target=nil end
        if not s.done.room[index] then
            s.done.room[index]=true
            s.visits+=1
            discover(s,room.name,15)
        end
    end
    destination(s)
    return true
end
local function nearby(s,p,air)
    local last=s.nearby
    s.nearby=nil
    local i,nearest=nil,math.huge
    for j,f in ipairs(s.map.friends) do
        local d=distance(p,f.at)
        if not s.done.cat[j] and d<nearest then i,nearest=j,d end
    end
    if not i then return end
    local f=s.map.friends[i]
    if f.ledge then
        local shelf=s.map.shelf
        local d=gap(shelf,p)
        if d<=s.map.reach+.00001 then
            if p.phase=="hang" or p.caught and not p.landed then
                s.request,s.prompt="jump","Release to climb"
                return
            end
            if not air and d>.009 and math.abs(p.y)<.04 then
                s.request,s.prompt="jump","Jump up to "..f.name
                return
            end
        end
        if air or d>.16 or math.abs(p.y-shelf.at.y)>.075 then return end
    end
    local launch=s.action=="pounce" and s.age<=.18
    local radius=f.ledge and 3.48 or i==1 and 5.45 or 4.18
    if last==i then radius+=launch and .82 or .38 end
    if nearest<radius and math.abs(p.y-f.at.y)<1.32 and (not air or launch) and (f.ledge or visible(s,p,f.at)) then
        s.nearby,s.request,s.prompt=i,f.action,f.ask
        if s.action==f.action and s.age+1e-6>=s.moves[f.action].inviteAt then
            if f.action~="pounce" then welcome(s,i,p)
            elseif launch and air then
                s.race={index=i,time=s.time}
                spring(s,i,p)
                s.nearby,s.request,s.prompt=nil,"",""
            end
        end
    end
end
local function interact(s,p,air,landed,miss)
    if s.race then
        local i=s.race.index
        local field=s.map.friends[i].at
        local ok=not miss and not p.caught and s.time-s.race.time<1.1
        if ok and air then return end
        s.race=nil
        if ok and landed and distance(p,field)<5.6 and math.abs(p.y-field.y)<.36 and visible(s,p,field) then
            welcome(s,i,p)
            return
        end
    end
    nearby(s,p,air)
    if s.finished or air or distance(p,s.map.stage)>2.55 or math.abs(p.y-s.map.stage.y)>.22 then return end
    if s.friends<#s.map.friends then
        if s.target and s.target.type=="stage" then
            s.target=nil
            destination(s)
        end
        return
    end
    s.request,s.prompt="nap","Nap with your friends"
    if s.action=="nap" then
        A.bank(s)
        s.request,s.prompt,s.message,s.guide="","","",nil
        s.endingTime,s.ending=0,true
        destination(s)
        emit(s,"sunset","Sunset catnap")
    end
end
function A.leaveSunset(s)
    if not s.ending or not s.finished then return false end
    stop(s)
    s.ending=false
    destination(s)
    return true
end

function A.step(s,dt,p,input)
    input=input or {}
    dt=math.clamp(dt,0,.1)
    s.time+=dt
    s.teleport=nil
    table.clear(s.events)
    if s.time>=s.messageUntil then s.message="" end
    if s.ending then
        s.endingTime=math.min(6,s.endingTime+dt)
        if not s.finished and s.endingTime>=6-.000001 then
            s.finished=true
            s.endingTime=6
            destination(s)
            emit(s,"finish","Sunset catnap complete",s.coins)
        end
        residents(s,p,dt)
        return s.events
    end
    if input.roam~=nil then A.setRoam(s,input.roam) end
    if input.track then A.track(s,input.track.type,input.track.index) end
    local air=p.grounded==false or p.splash==true
    local landed=p.landed or s.wasAir and not air
    local miss=p.missed or p.splash
    if not air and not s.room then s.checkpoint=pose(p) end
    if door(s,p,input,dt,air) then return s.events end
    s.request,s.prompt="",""
    if s.moves[input.action] then
        stop(s)
        s.action=input.action
        if not s.roam and s.nearby then
            local f=s.map.friends[s.nearby]
            if f.action==s.action then s.invite=f end
        end
    elseif s.action~="" then
        if input.cancel and s.action~="pounce" then stop(s)
        else
            s.age+=dt
            if s.age>=s.moves[s.action].duration then stop(s) end
        end
    end
    local c=context(s,p,input.base or 0)
    if not s.room then
        collect(s,p,air)
        if not s.roam then interact(s,p,air,landed,miss) end
        residents(s,p,dt)
    elseif c.spot then s.request,s.prompt=c.spot.action,c.spot.text end
    if not s.ending then
        combo(s,dt,p,c,air,landed,miss)
        if s.prompt=="" then
            if s.door then s.prompt=s.room and "Back to campus" or "Enter "..s.door
            elseif s.nextMove~="" and s.moves[s.nextMove] and (s.roam or not s.goal) then s.prompt=s.moves[s.nextMove].label end
        end
    end
    if not air then s.skipFlight=false end
    s.wasAir=air
    return s.events
end
return A
