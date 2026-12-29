-- CampusMotor, CampusGround, CampusCollision, CampusTraversal and CampusSwimming.
-- Coordinates match CampusAdventure.json (+Z forward, right-handed yaw input in
-- radians, one unit = 60 cm). Reflect authored plan X only on reading HCG1.
local Motor = {}
local abs, sin, cos, atan, sqrt = math.abs, math.sin, math.cos, math.atan2, math.sqrt
local min, max, clamp, sign, pi = math.min, math.max, math.clamp, math.sign, math.pi
local function unit(n) return clamp(n,0,1) end
local function ease(t) local u=unit(t); return u*u*(3-2*u) end
local function mix(a,b,t) return a+(b-a)*t end
local function toward(a,b,k,t) return mix(a,b,1-math.exp(-k*t)) end
local function len(x,z) return sqrt(x*x+z*z) end
local function wrap(a) return atan(sin(a),cos(a)) end
local gather, full = .083, .333
local empty = table.freeze({})
local function level()
    return {cells={}, seats={}, shelves={}}
end

-- Broad phase cell padding and solid order match the Unity solver. Using a
-- numeric key avoids string concatenation on every collision and camera ray.
local function cell(n) return math.floor(n/8) end
local function near(m,x,z)
    return m.level.cells[cell(-x)*4096+cell(z)] or empty
end

Motor.near=near

function Motor.decode(bytes)
    local g = {levels={},rooms={}}
    if not bytes then
        -- Flat field for isolated mechanics tests. A missing or malformed
        -- packaged level must be rejected by the host before play.
        g.gravity,g.jump,g.trot,g.sprint,g.scale,g.radius=16.35,1.9,3.4,9.25,.37,.1584
        g.left,g.right,g.front,g.back=-math.huge,math.huge,-math.huge,math.huge
        g.deck,g.reach,g.levels[1]=0,0,level()
        return g
    end
    local pos=5
    local function read(fmt)
        local v
        v,pos=string.unpack(fmt,bytes,pos)
        return v
    end
    local function int() return read("<i4") end
    local function d() return read("<d") end
    local function surface()
        return {x=-d(),z=d(),w=d(),l=d(),h=d()}
    end
    assert(string.sub(bytes,1,4)=="HCG1" and int()==66,"Expected HCG1 ground")
    g.gravity,g.jump,g.trot,g.sprint,g.scale,g.radius=d(),d(),d(),d(),d(),d()
    g.right,g.left,g.front,g.back=-d(),-d(),d(),d()
    g.atrium=surface()
    g.stage={x=-d(),z=d(),w=d(),l=d(),r=d(),h=d(),depth=d(),rise=d()}
    g.stage.outer=g.stage.r+d()*g.stage.depth
    g.stage.step=d()
    g.stage.span=d()*g.stage.step
    g.field,g.pool=surface(),surface()
    g.courts={surface(),surface(),surface(),surface()}
    g.waterX,g.waterZ,g.deck,g.reach=d(),d(),d(),d()
    g.seatHalf,g.seatLip,g.arm,g.seatBack,g.landingHalf,g.landingDepth=d(),d(),d(),d(),d(),d()
    for i=1,int() do
        local l=level()
        local slug=read("s1")
        l.outside={x=-d(),z=d(),yaw=-d()}
        for j=1,int() do l.seats[j]={x=-d(),z=d(),nx=-d(),nz=d(),h=d()} end
        for _=1,int() do
            local b={x=-d(),z=d(),r=-d(),l=-d(),f=d(),b=d(),h=d(),seat=l.seats[int()+1]}
            local bits=read("B")
            b.occupied=bit32.btest(bits,1)
            b.reading=bit32.btest(bits,2)
            b.backrest=bit32.btest(bits,4)
            b.board=bit32.btest(bits,8)
            if b.reading then table.insert(l.shelves,b) end
            for ix=cell(-b.r-1),cell(-b.l+1) do
                for iz=cell(b.f-1),cell(b.b+1) do
                    local key=ix*4096+iz
                    if not l.cells[key] then l.cells[key]={} end
                    table.insert(l.cells[key],b)
                end
            end
        end
        g.levels[i]=l
        if slug~="" then l.slug=slug; g.rooms[slug]=l end
    end
    assert(g.levels[1] and not g.levels[1].slug and pos==#bytes+1,"Bad ground layout")
    return g
end

local function covers(s,x,z) return s and abs(x-s.x)<s.w and abs(z-s.z)<s.l end
local function contains(b,x,z,p) return x>b.l-p and x<b.r+p and z>b.f-p and z<b.b+p end
local function water(m,x,z,p)
    local g=m.map
    return not m.room and g.pool and abs(x-g.pool.x)<g.waterX+p and abs(z-g.pool.z)<g.waterZ+p
end

function Motor.base(m,x,z)
    local g=m.map
    if m.room or not g.stage then return 0 end
    if covers(g.atrium,x,z) then return g.atrium.h end
    local s=g.stage
    if covers(s,x,z) then
        local dx,dz=abs(x-s.x),abs(z-s.z)
        if max(dx,dz)>s.outer+1e-7 then return 0 end
        local a=atan(dz,dx)
        local r=len(dx,dz)*cos(a%s.step-s.step/2)/cos(s.step/2)-1e-7
        if r<=s.r then return s.h end
        if a>s.span+1e-7 or r>s.outer then return 0 end
        return s.rise*math.ceil((r-s.r)/s.depth)
    end
    if covers(g.pool,x,z) then return if water(m,x,z,0) then g.pool.h else g.deck end
    for _,c in g.courts do if covers(c,x,z) then return c.h end end
    local f=g.field
    if not covers(f,x,z) then return 0 end
    return f.h*ease((1-len((x-f.x)/f.w,(z-f.z)/f.l))*5)
end

function Motor.floor(m,x,z,ceiling,pad)
    local h=Motor.base(m,x,z)
    for _,b in near(m,x,z) do
        if b.h<=(ceiling or math.huge) and b.h>h and contains(b,x,z,pad or .11) then h=b.h end
    end
    return h
end

function Motor.sight(m,a,b,pad,extra)
    local n=math.ceil(len(b.x-a.x,b.z-a.z)/.18)
    for i=1,n do
        local t=i/n
        if Motor.floor(m,mix(a.x,b.x,t),mix(a.z,b.z,t),math.huge,pad or .15)>mix(a.y,b.y,t)-(extra or .15) then
            return max(.03,(i-1)/n)
        end
    end
    return 1
end

local function clear(boxes,x,z,h,r)
    for _,b in boxes do
        if (b.h>h or b.occupied) and contains(b,x,z,r-1e-8) then return false end
    end
    return true
end

local function glide(m,dx,dz,dt)
    local g,x,z=m.map,m.x,m.z
    local r,scale,h,recover=g.radius,g.scale,m.y+(if m.grounded then .26 else .035),g.trot*dt
    local tiers=not m.room and covers(g.stage,x,z)
    if not tiers or Motor.base(m,x+dx,z)<=h then x=clamp(x+dx,g.left+r,g.right-r) end
    for _,b in near(m,x,z) do
        if not b.seat and b.h>h and contains(b,x,z,r) then x=if x>b.x then b.r+r else b.l-r end
    end
    if not tiers or Motor.base(m,x,z+dz)<=h then z=clamp(z+dz,g.front+r,g.back-r) end
    local boxes=near(m,x,z)
    for _,b in boxes do
        if not b.seat and b.h>h and contains(b,x,z,r) then z=if z<b.z then b.f-r else b.b+r end
    end
    -- Rotate a second clearance envelope for Hummer's muzzle and hips.
    local ax,az,fx,fz=x,z,sin(m.yaw),cos(m.yaw)
    local front=max(0,scale*(if m.grounded then 1.11 else .97)-r)
    local rear=max(0,scale*.94-r)
    for _,b in boxes do
        if b.h<=h and not b.occupied then continue end
        local rail=b.seat and scale*(if m.y>=b.seat.h-.04 and b.backrest then .72 else .8)
        local ahead,behind,gap=rail or front,rail or rear,r+(if b.occupied then .012 else 0)
        local l=x-b.l+gap+max(fx*ahead,-fx*behind)
        local right=b.r-x+gap+max(-fx*ahead,fx*behind)
        local f=z-b.f+gap+max(fz*ahead,-fz*behind)
        local back=b.b-z+gap+max(-fz*ahead,fz*behind)
        local v=min(l,right,f,back)
        if v<=0 then continue end
        if v==right then x=min(x+right,max(b.r+gap,m.x+recover))
        elseif v==l then x=max(x-l,min(b.l-gap,m.x-recover))
        elseif v==f then z=max(z-f,min(b.f-gap,m.z-recover))
        else z=min(z+back,max(b.b+gap,m.z+recover)) end
    end
    local pad=max(r,scale*.95)
    if (m.grounded or not m.launched) and water(m,x,z,pad) and
        (m.y<=g.deck+.01 or Motor.floor(m,x,z,h,r+.001)<=g.deck+.01) then
        local u,v=x-g.pool.x,z-g.pool.z
        if g.waterX-abs(u)<g.waterZ-abs(v) then
            x=g.pool.x+sign(u)*min(g.waterX+pad,(m.x-g.pool.x)*sign(u)+recover)
        else
            z=g.pool.z+sign(v)*min(g.waterZ+pad,(m.z-g.pool.z)*sign(v)+recover)
        end
    end
    if (x~=ax or z~=az) and not clear(boxes,x,z,h,r) then
        if clear(boxes,ax,z,h,r) then x=ax
        elseif clear(boxes,x,az,h,r) then z=az
        elseif clear(boxes,ax,az,h,r) then x,z=ax,az
        elseif clear(boxes,m.x,m.z,h,r) then x,z=m.x,m.z end
    end
    m.x,m.z=x,z
end

local clips={gather="jump",rise="jump",reach="catch",hang="catch",pull="climb",crest="climb",
    slip="fall",fall="fall",land="land"}
local times={reach=.106,hang=.248,pull=.328,crest=.174,slip=.19,land=.215,pounce=.56}
local function transition(m,phase)
    m.phase,m.age=phase,0
    if phase=="hang" then m.caught=true elseif phase=="slip" then m.missed=true elseif phase=="land" then m.landed=true end
    local nextClip=clips[phase] or ""
    if m.motion~=nextClip then m.motion,m.clipAge=nextClip,0 end
end

local function steer(m,sub,dt,ix,iz,mag,speed)
    local g,angle,vel=m.map,m.yaw,len(m.vx,m.vz)
    local active,turning=mag>.05,m.grounded and m.phase~="gather"
    local err=if active then wrap(atan(ix,iz)-angle) else 0
    if abs(err)>pi-.003 and abs(m.yawRate)>.1 then err=sign(m.yawRate)*abs(err) end
    local stride,prev=unit(vel/g.sprint),m.yawRate
    local boost=(speed-g.trot)/(g.sprint-g.trot)
    local limit=if turning then 10.65-4.38*stride else 11.9
    local run=toward(prev,clamp(err*15.3,-limit,limit),if active then 29 else 42,sub)
    if turning and active and boost<1 then
        local rem=max(0,abs(err)-.5*sub*prev*sign(err))
        local power=64*(1+.3*(1-math.tanh(2*abs(err))))
        local brake=min(sqrt(2*power*rem),70*rem)
        local target=sign(err)*7.63*math.tanh(.88*brake/7.63)
        m.yawRate=mix(clamp(target,prev-power*sub,prev+power*sub),run,boost)
    else m.yawRate=run end
    local bend=(prev+m.yawRate)*.5*sub
    if active and bend*err>=0 and (abs(bend)>=abs(err) or abs(err)<.0016) then bend,m.yawRate=err,0 end
    m.turn-=bend/max(dt,.0001)/10.65
    m.yaw=angle+bend
    if not active and vel<.018 then m.vx,m.vz=0,0; return end
    if not turning or not active then
        local response=if m.grounded then 18 elseif active then 5.6 else 2.2
        local amount=if turning then 0 elseif m.phase~="gather" then 1 elseif m.age<gather then .34 else 0
        m.vx,m.vz=toward(m.vx,speed*ix*amount,response,sub),toward(m.vz,speed*iz*amount,response,sub)
        return
    end
    local align=.5+.5*cos(err)
    local rate=mix(.066+.934*align^2.7,.176+.824*align,boost)
    local forward=toward(vel,speed*min(mag,1)*rate,18+14*(1-align)*(1-boost),sub)
    local mid=angle+.5*bend
    m.vx,m.vz=sin(mid)*forward,cos(mid)*forward
    local pivot=g.scale*.31*(1-stride)^2
    m.pivotX,m.pivotZ=pivot*(sin(m.yaw)-sin(angle)),pivot*(cos(m.yaw)-cos(angle))
end

-- Bench assistance scores only unobstructed approaches between the arms.
local function seatAhead(m,angle,pouncing,power)
    local g,x,y,z=m.map,m.x,m.y,m.z
    local fx,fz,reach=sin(angle),cos(angle),if pouncing then 4.45 else 3.05
    local best,choice=math.huge,nil
    for _,b in m.level.seats do
        if b.h-y<.35 or b.h-y>1.3 then continue end
        local s,t=(x-b.x)*b.nz-(z-b.z)*b.nx,(x-b.x)*b.nx+(z-b.z)*b.nz
        local along,across=fx*b.nz-fz*b.nx,fx*b.nx+fz*b.nz
        local ds,dt=clamp(s,-g.seatHalf,g.seatHalf)-s,clamp(t,-g.seatLip,g.seatLip)-t
        local gap=len(ds,dt)
        if gap>reach or ds*along+dt*across<.24*gap then continue end
        local travel=if abs(across)>.13 then clamp(-t/across,0,reach) else gap
        local u=clamp(s+along*travel,-g.landingHalf,g.landingHalf)
        local tx,tz=b.x+b.nz*u+b.nx*g.landingDepth,b.z-b.nx*u+b.nz*g.landingDepth
        local distance=len(tx-x,tz-z)
        local offset=abs((tx-x)*fz-(tz-z)*fx)
        local score=distance+.6*offset
        if distance>reach or offset>g.arm or score>=best then continue end
        local blocked=false
        for step=.15,distance,.15 do
            if step>=distance then break end
            local px,pz=mix(x,tx,step/distance),mix(z,tz,step/distance)
            for _,box in near(m,px,pz) do
                if box.seat~=b and box.h>y+.26 and contains(box,px,pz,g.radius) then blocked=true; break end
            end
            if blocked then break end
        end
        if blocked then continue end
        local side=if abs(along)>.22 then sign(along) elseif s<0 then 1 else -1
        local clearance=max(if t<g.seatBack then 1.69 elseif abs(s)>g.arm-.26 then 1.38 else 1.07,.91+.11*distance)
        local peak=mix(clearance,y+g.jump,power)
        if peak<max(y,b.h) then continue end
        local up=sqrt(2*(peak-y)/g.gravity)
        choice={x=tx,z=tz,h=b.h,ox=x,oz=z,angle=m.yaw,yaw=atan(side*b.nz,-side*b.nx),
            up=up,duration=up+sqrt(2*(peak-b.h)/g.gravity),delay=if gap>=1.3 then 0 elseif t<g.seatBack then .29 else .18}
        best=score
    end
    return choice
end

local function vaultStep(m,dt)
    m.flight+=dt
    local v=m.vault
    local t=min(m.flight,v.duration)
    local u=t/v.duration
    local progress=ease((u-v.delay)/(1-v.delay))
    m.x,m.z=mix(v.ox,v.x,progress),mix(v.oz,v.z,progress)
    m.y=m.launch+m.map.gravity*t*(v.up-.5*t)
    m.vy=m.map.gravity*(v.up-t)
    m.yaw=v.angle+wrap(v.yaw-v.angle)*ease((u-.17)/.69)
    if m.phase=="rise" and m.vy<=0 then transition(m,"fall") end
    if t<v.duration then return end
    m.y,m.vx,m.vz,m.vy,m.yawRate=v.h,0,0,0,0
    m.grounded,m.vault,m.cancel=true,nil,.125
    transition(m,"land")
end

local function normal(dx,dz)
    if abs(dx)>abs(dz) then return sign(dx),0 end
    return 0,sign(dz)
end

-- Only the library shelf steers takeoff. Paw reach and room above are
-- still tested on descent, so a marginal catch can turn into a slip.
local function readingEdge(m)
    local x,y,z=m.x,m.y,m.z
    if m.room or y>Motor.base(m,x,z)+.04 then return nil end
    for _,b in m.level.shelves do
        local dx,dz=clamp(x,b.l,b.r)-x,clamp(z,b.f,b.b)-z
        local gap=len(dx,dz)
        if gap<.01 or gap>m.map.reach+1e-6 then continue end
        local mx,mz=normal(dx,dz)
        local px=if mx>0 then b.l elseif mx<0 then b.r else clamp(x,b.l+.478,b.r-.478)
        local pz=if mz>0 then b.f elseif mz<0 then b.b else clamp(z,b.f+.478,b.b-.478)
        if Motor.sight(m,{x=x,y=y+.28,z=z},{x=px-mx*.354,y=y+.28,z=pz-mz*.354},m.map.radius,0)==1 then
            return {box=b,mx=mx,mz=mz,x=px,z=pz}
        end
    end
    return nil
end
local function guide(m,dt,delta)
    local edge=m.reading
    steer(m,dt,delta,edge.mx,edge.mz,1,0)
    if m.phase=="gather" then m.vx,m.vz=0,0; return end
    local left=max(.045,m.riseTime-m.flight+dt)
    local gap=(edge.x-m.x)*edge.mx+(edge.z-m.z)*edge.mz
    local rate=if m.flight<.32 and gap<.415 then (gap-.415)/.047 else max(.3,(gap-.31)/left)
    m.vx=if edge.mx~=0 then edge.mx*rate else (edge.x-m.x)/left
    m.vz=if edge.mz~=0 then edge.mz*rate else (edge.z-m.z)/left
end
local function seek(m)
    local g,x,y,z=m.map,m.x,m.y,m.z
    local fx,fz=sin(m.yaw),cos(m.yaw)
    local best=nil
    for _,b in near(m,x,z) do
        if b.occupied or (m.reading and b~=m.reading.box) then continue end
        local height=b.h-y
        if height<.124 or height>g.scale*2.1 or b.h<m.launch+1.54 or b.h>m.ceiling then continue end
        local px,pz=clamp(x,b.l,b.r),clamp(z,b.f,b.b)
        local dx,dz=px-x,pz-z
        local dist=len(dx,dz)
        if dist<.011 or dist>1.05*g.scale or (best and dist>=best.distance) then continue end
        local mx,mz=normal(dx,dz)
        local approach=mx*fx+mz*fz
        if approach<.39 or m.vx*mx+m.vz*mz<.1 then continue end
        local span=if mx~=0 then b.b-b.f else b.r-b.l
        local depth=if mx~=0 then b.r-b.l else b.b-b.f
        if span<.58 or depth<.35 then continue end
        local room=if mx~=0 then min(z-b.f,b.b-z) else min(x-b.l,b.r-x)
        if room<-.04 or Motor.floor(m,px+mx*.24,pz+mz*.24,math.huge,.025)>b.h+.2 then continue end
        best={px=px,pz=pz,mx=mx,mz=mz,distance=dist,depth=depth,top=b.h,reading=m.reading and b.reading,
            success=approach>.68 and room>=.153*g.scale and height<=g.scale*1.68 and b.h-m.launch<g.jump+.60}
    end
    return best
end
local function latch(m,a)
    m.grab,m.reading,m.buffer=a,nil,0
    local x,z,mx,mz,r=a.px,a.pz,a.mx,a.mz,m.map.radius
    local opening=math.huge
    for _,b in near(m,x,z) do
        if b.h<=Motor.base(m,x,z)+.26 then continue end
        if mx~=0 and (z<b.f-r or z>b.b+r) or mx==0 and (x<b.l-r or x>b.r+r) then continue end
        local gap: number=if mx>0 then x-b.r elseif mx<0 then b.l-x elseif mz>0 then z-b.b else b.f-z
        if gap>0 then opening=min(opening,gap) end
    end
    local standoff=m.map.scale*(if a.success then .824 else 1.04)
    a.ox,a.oy,a.oz,a.angle,a.normal=m.x,m.y,m.z,m.yaw,atan(mx,mz)
    a.recoil=unit((.53*opening-standoff)/(.16+.42*1.06))
    a.x,a.z,a.hang=x-mx*standoff,z-mz*standoff,a.top-m.map.scale*1.51
    m.vx,m.vz,m.vy,m.yawRate=0,0,0,0
    transition(m,"reach")
end
local function climb(m,ix,iz)
    local a,t,scale=m.grab,m.age,m.map.scale
    if m.phase=="reach" then
        local u=ease(t/.106)
        m.yaw=a.angle+wrap(a.normal-a.angle)*u
        m.x,m.z=mix(a.ox,a.x,u),mix(a.oz,a.z,u)
        m.y=mix(a.oy,if a.success then a.hang+.045 else a.oy+.027,u)
        if t>=.106 then transition(m,if a.success then "hang" else "slip") end
    elseif m.phase=="hang" then
        m.y=a.hang+.045*(1-ease(t/.125))
        if a.mx*ix+a.mz*iz<-.44 then transition(m,"slip")
        elseif not m.held and t>=.248 then transition(m,"pull") end
    elseif m.phase=="pull" then
        local u=ease(t/.328)
        local reach=scale*(mix(.908,.634,u)-.084)
        m.y,m.x,m.z=mix(a.hang,a.top,u),a.px-a.mx*reach,a.pz-a.mz*reach
        if t>=.328 then transition(m,"crest") end
    elseif m.phase=="crest" then
        local u=ease(t/.174)
        local carry=mix(-.55*scale,min(a.depth*.5,1.01*scale),u)
        m.x,m.z,m.y=a.px+a.mx*carry,a.pz+a.mz*carry,min(m.ceiling,a.top+sin(pi*u)*.068)
        if t>=.174 then
            if a.reading then m.cancel=.24 end
            m.grounded,m.grab=true,nil
            transition(m,"land")
        end
    elseif m.phase=="slip" then
        local u=unit(t/.19)
        a.lose=a.lose or m.y
        m.x,m.z=a.x-a.mx*.16*u*a.recoil,a.z-a.mz*.16*u*a.recoil
        m.y=a.lose-.5*m.map.gravity*t*t
        if u==1 then
            m.vy,m.vx,m.vz=-m.map.gravity*t,-a.mx*1.06*a.recoil,-a.mz*1.06*a.recoil
            m.cancel,m.grab=.34,nil
            transition(m,"fall")
        end
    end
end

local function nearestDeck(m,x,z,detour)
    local g,best,route=m.map,math.huge,nil
    local p=g.pool
    for side=1,4 do
        local nx=if side==1 then 1 elseif side==2 then -1 else 0
        local nz=if side==3 then -1 elseif side==4 then 1 else 0
        local span=(if nx~=0 then g.waterZ else g.waterX)-.79
        local along=if nx~=0 then z-p.z else p.x-x
        local edgeX,edgeZ=p.x+nx*g.waterX,p.z+nz*g.waterZ
        if abs(nx*(edgeX-x)+nz*(edgeZ-z))>=best then continue end
        for i=0,48 do
            local shift=math.floor((i+1)/2)*(if i%2==1 then .145 else -.145)
            if abs(shift)>best+.79 then break end
            local cross=clamp(along+shift,-span,span)
            local ex,ez=edgeX-abs(nz)*cross,edgeZ+abs(nx)*cross
            local dist=len(ex-x,ez-z)
            if dist>=best then continue end
            local tx,tz=ex+.767*nx,ez+.767*nz
            if Motor.floor(m,tx,tz,math.huge,.421)>g.deck+.025 or Motor.floor(m,ex,ez,math.huge,.421)>g.deck+.025 then continue end
            local endX,endZ,h=ex-.321*nx,ez-.321*nz,g.deck+.105
            if Motor.sight(m,{x=x,y=h,z=z},{x=endX,y=h,z=endZ},.243,0)<1 then continue end
            best=dist
            route={x=endX,z=endZ,tx=tx,tz=tz,yaw=-atan(-nx,nz),phase="splash",age=0,speed=0}
        end
    end
    if detour and best>min(g.waterX-abs(x-p.x),g.waterZ-abs(z-p.z))+2.39 then
        local ox=clamp(x,p.x-g.waterX+1.68,p.x+g.waterX-1.68)
        local oz=clamp(z,p.z-g.waterZ+1.68,p.z+g.waterZ-1.68)
        local via=nearestDeck(m,ox,oz,false)
        if via then via.ox,via.oz=ox,oz; return via end
    end
    return route
end
local function enterWater(m)
    m.swim=nearestDeck(m,m.x,m.z,true)
    if not m.swim then return end
    m.y=m.map.pool.h
    m.grab,m.vault,m.reading=nil,nil,nil
    m.held,m.launched,m.grounded=false,false,false
    m.vx,m.vz,m.vy,m.buffer,m.coyote,m.flight,m.yawRate,m.cancel=0,0,0,0,0,0,0,0
    transition(m,"")
    m.splash,m.landed=true,true
end
local function swimStep(m,dt)
    local s=m.swim
    local dx,dz=(s.ox or s.x)-m.x,(s.oz or s.z)-m.z
    local dist=len(dx,dz)
    local angle=if s.phase~="climb" and (dist>.15 or s.ox) then -atan(if dx==0 then 0 else -dx,dz) else s.yaw
    local err=wrap(angle-m.yaw)
    m.yaw+=clamp(err*(1-math.exp(-10*dt)),-6.45*dt,6.45*dt)
    s.age+=dt
    if s.phase=="splash" then
        if s.age>=.22 then s.phase,s.age="paddle",0 end
    elseif s.phase=="paddle" then
        s.speed=toward(s.speed,1.96,6.4,dt)
        local step=min(dist,s.speed*dt*(.58+.42*cos(err)))
        if dist>.001 then m.x+=dx*step/dist; m.z+=dz*step/dist end
        if s.ox and dist<=step+.002 then s.ox,s.oz=nil,nil
        elseif dist<=step+.002 and s.age>.21 then s.phase,s.age="climb",0 end
    else
        local u=unit(s.age/.538)
        local rise=ease(u*1.55)
        m.x,m.z=mix(s.x,s.tx,ease(u)),mix(s.z,s.tz,ease(u))
        m.y=mix(m.map.pool.h,m.map.deck,rise)+.067*sin(pi*rise)
        if u==1 then m.grounded,m.coyote,m.swim,m.y=true,.108,nil,m.map.deck end
    end
end

local function clearEvents(m)
    m.landed,m.caught,m.missed,m.splash,m.pounced=false,false,false,false,false
end
local function charge(m) return ease((m.age-gather)/(full-gather)) end
local function finish(m)
    m.jumping,m.hanging,m.swimming=not m.grounded and not m.swim,m.phase=="hang",m.swim~=nil
    m.moving=m.speed>.01
    local p,v=m.phase,m.vault
    local progress=0
    if v then
        progress=unit(if p=="rise" then m.flight/v.up else (m.flight-v.up)/(v.duration-v.up))
    elseif p=="gather" then progress=.68*unit(m.age/gather)+.32*charge(m)
    elseif p=="rise" then progress=unit(m.flight/m.arcTime)
    elseif p=="fall" then progress=unit(m.age/m.arcTime)
    elseif times[p] then progress=unit(m.age/times[p]) end
    m.phaseProgress=progress
    m.motionAge=if p=="gather" then gather*.59*unit(m.age/.20)
        elseif p=="rise" then gather+m.riseTime*progress
        elseif p=="fall" then m.riseTime*progress else m.clipAge
    return m
end

function Motor.place(m,point,room)
    local g=m.map
    if room=="" then room=nil end
    m.level=if room then assert(g.rooms[room],"Unknown campus room") else g.levels[1]
    m.room,m.ceiling=room,if room then 5.35 else math.huge
    local x,z,angle=point.x,point.z,point.yaw or 0
    m.x,m.z,m.yaw=x,z,angle
    m.y=Motor.floor(m,x,z,m.ceiling)
    local pad=g.radius+.012
    for _,b in near(m,x,z) do
        if not b.occupied or not contains(b,x,z,pad) then continue end
        local found=false
        for i=1,30 do
            for j=0,23 do
                local a=angle-j*pi/12
                local u,v=x+i*.09*sin(a),z+i*.09*cos(a)
                local h=Motor.base(m,u,v)
                if Motor.floor(m,u,v,m.ceiling,max(pad,1.11*g.scale+.014))>h+.03 then continue end
                m.x,m.y,m.z,found=u,h,v,true
                break
            end
            if found then break end
        end
        break
    end
    m.vx,m.vz,m.vy,m.buffer,m.age,m.flight,m.cancel,m.yawRate,m.pivotX,m.pivotZ=0,0,0,0,0,0,0,0,0,0
    m.grab,m.vault,m.swim,m.reading=nil,nil,nil,nil
    m.held,m.launched,m.jumpDown,m.pounceDown,m.grounded=false,false,false,false,true
    m.phase,m.motion,m.coyote,m.launch,m.arcTime="","",.105,m.y,m.riseTime
    m.clipAge,m.speed,m.turn=0,0,0
    if water(m,m.x,m.z,0) and m.y<=g.deck+.01 then enterWater(m) end
    clearEvents(m)
    return finish(m)
end

function Motor.new(spawn,ground)
    local g=if type(ground)=="table" then ground else Motor.decode(ground)
    local m={map=g,riseTime=sqrt(2*g.gravity*g.jump)/g.gravity}
    return Motor.place(m,spawn,spawn.room)
end
function Motor.enter(m,slug)
    return Motor.place(m,{x=0,z=9.53,yaw=-pi},slug)
end
function Motor.exit(m)
    if m.room then return Motor.place(m,m.level.outside) end
    return m
end
function Motor.cancel(m)
    m.held,m.buffer=false,0
    if m.phase=="gather" then
        m.reading=nil
        transition(m,if m.grounded then "" else "fall")
    end
    return finish(m)
end
local function pounce(m)
    if m.swim or not m.grounded or m.phase=="gather" then return end
    m.launched,m.yawRate,m.pounced=true,0,true
    m.vault=seatAhead(m,m.yaw,true,0)
    m.vx,m.vz,m.vy=sin(m.yaw)*8.1,cos(m.yaw)*8.1,sqrt(m.map.gravity*.96)
    m.grounded,m.launch,m.coyote,m.buffer,m.flight=false,m.y,0,0,0
    transition(m,if m.vault then "rise" else "pounce")
end
local function substep(m,dt,delta,ix,iz,mag,speed,sprint)
    m.age+=dt
    m.clipAge+=dt
    local x,z,g=m.x,m.z,m.map
    if m.swim then swimStep(m,dt); return len(m.x-x,m.z-z) end
    if m.grab then climb(m,ix,iz); return 0 end
    if m.vault then vaultStep(m,dt); return 0 end
    if m.phase=="land" and m.age>.215 then transition(m,"") end
    m.cancel=max(0,m.cancel-dt)
    m.coyote=if m.grounded then .108 else m.coyote-dt
    if m.buffer>0 and m.coyote>0 and m.phase~="gather" then
        m.buffer,m.coyote=0,0
        m.reading=if m.grounded then readingEdge(m) else nil
        transition(m,"gather")
    end
    m.buffer=max(0,m.buffer-dt)
    -- A full crouch caps power; a held jump still requires release.
    if m.phase=="gather" and m.age>=gather and (not m.held or not m.grounded) then
        local power=charge(m)
        m.launched=true
        if not m.reading and m.grounded and not sprint and (not m.held or mag<.05) then
            m.vault=seatAhead(m,if mag>.05 then atan(ix,iz) else m.yaw,false,power)
        end
        local stride=speed*min(1,mag)/g.sprint
        local low=(.30+.13*stride+.10*stride*stride)/.60
        local peak=if m.reading or m.vault then g.jump else mix(low,g.jump,power)
        m.vy=sqrt(2*g.gravity*peak)
        m.arcTime=m.vy/g.gravity
        m.grounded,m.launch,m.coyote,m.flight=false,m.y,0,0
        transition(m,"rise")
        if m.vault then vaultStep(m,dt); return 0 end
        if mag>.05 and len(m.vx,m.vz)<speed*min(mag,1)*.68 then
            m.vx,m.vz=ix*speed*.68,iz*speed*.68
        end
    end
    if not m.grounded then m.flight+=dt end
    m.pivotX,m.pivotZ=0,0
    if m.reading then guide(m,dt,delta)
    elseif m.phase~="pounce" and m.cancel<=0 then steer(m,dt,delta,ix,iz,mag,speed) end
    glide(m,dt*m.vx+m.pivotX,dt*m.vz+m.pivotZ,dt)
    local travelled=len(m.x-x,m.z-z)
    local floor=Motor.floor(m,m.x,m.z,min(m.ceiling,m.y+(if m.grounded then .26 else .035)),g.radius+.001)
    if m.grounded then
        if floor>=m.y-.38 then m.y=floor; return travelled end
        m.grounded,m.launch,m.flight,m.arcTime=false,m.y,0,m.riseTime
        if m.phase~="gather" then transition(m,"fall") end
    end
    m.y+=dt*(m.vy-.5*g.gravity*dt)
    m.vy-=g.gravity*dt
    if m.y>m.ceiling then m.y,m.vy=m.ceiling,0 end
    if m.phase=="rise" and m.vy<=.07 then transition(m,"fall") end
    if m.phase=="fall" and m.cancel<=0 and m.flight>.34 and m.vy>=-5.8 and m.y>m.launch+1.24 then
        local lip=seek(m)
        if lip then latch(m,lip); return travelled end
    end
    if m.y>floor then return travelled end
    m.reading=nil
    if g.pool and floor<=g.pool.h+.01 and water(m,m.x,m.z,0) then
        enterWater(m)
        if m.swim then return travelled end
    end
    m.launched,m.y,m.vy,m.grounded=false,floor,0,true
    if m.phase~="gather" then transition(m,"land") end
    return travelled
end

-- Input uses world axes. Pass held booleans every frame. A very short tap
-- entirely between two frames may be sent as jumpPressed=true, jump=false.
function Motor.step(m,dt,input)
    clearEvents(m)
    if dt<=0 then return m end
    input=input or empty
    local held=input.jump==true
    if not m.swim and not m.grab and (input.jumpPressed or (held and not m.jumpDown)) then m.buffer=.16 end
    m.held,m.jumpDown=held and not m.swim,held
    if input.cancel then Motor.cancel(m) end
    if input.pounce and not m.pounceDown then pounce(m) end
    m.pounceDown=input.pounce==true
    local ticks=dt*120
    if abs(ticks-math.round(ticks))<.000001 and ticks>=.5 then ticks=math.round(ticks) end
    local steps=max(1,math.ceil(ticks))
    local delta=ticks/120
    local ix,iz=input.x or 0,input.z or 0
    local mag=len(ix,iz)
    if mag>1 then ix,iz=ix/mag,iz/mag end
    if m.grounded and m.buffer<=0 and m.phase~="gather" and mag>.05 and m.y>0 then
        for _,b in near(m,m.x,m.z) do
            if b.board and m.y==b.h and m.x>=b.l and m.x<=b.r and m.z>=b.f and m.z<=b.b then
                local inward=min(0,b.seat.nx*ix+b.seat.nz*iz)
                ix-=b.seat.nx*inward
                iz-=b.seat.nz*inward
                mag=len(ix,iz)
                break
            end
        end
    end
    local g=m.map
    local speed=if input.sprintAmount and input.sprintAmount>=0 then mix(g.trot,g.sprint,unit(input.sprintAmount))
        elseif input.sprint then g.sprint else g.trot
    m.turn=0
    local travelled=0
    for _=1,steps do travelled+=substep(m,delta/steps,delta,ix,iz,mag,speed,input.sprint) end
    m.turn=clamp(m.turn,-1,1)
    m.speed=toward(m.speed,if m.grab then 0 else unit(travelled/max(delta,.001)/g.sprint),18,delta)
    return finish(m)
end

return Motor
