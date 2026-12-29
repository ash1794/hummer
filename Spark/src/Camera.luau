-- FollowView and PlayerInput. Radians for yaw and pitch, vertical fov in
-- degrees. A renderer can aim straight at tx/ty/tz without an off-axis lens.
local Motor=require("./Motor")
local Camera={}
local sin,cos,atan,abs=math.sin,math.cos,math.atan2,math.abs
local min,max,clamp,rad=math.min,math.max,math.clamp,math.rad
local function wrap(a) return atan(sin(a),cos(a)) end
local function unit(n) return clamp(n,0,1) end
local function smooth(n)
    local u=unit(n)
    return u*u*(3-2*u)
end
local function lerp(a,b,t) return a+(b-a)*t end
local function blend(k,dt,snap)
    return if snap then 1 else 1-math.exp(-k*dt)
end

local function manual(c)
    c.manual=1.2
    if c.follow then c.offset=wrap(c.keyBearing-c.bearing) end
    c.follow=false
end
-- Call before Motor.step. World movement stays locked to the original chord
-- even while the camera catches up, avoiding a slow circle on long diagonals.
function Camera.input(c,m,dt,across,forward,drag,late,touch)
    if drag then manual(c) end
    local turn=if touch or late or forward<0 then 0 else across*rad(if forward>0 then 45 else 90)
    if turn~=c.turn then
        c.turn,c.keyBearing,c.offset=turn,c.bearing,0
        c.follow=turn~=0 and not drag and c.manual<=0
        c.wait=if forward>0 then .15 else .38
    end
    c.wait-=dt
    local a=if touch then c.bearing elseif c.follow then c.keyBearing else c.bearing+c.offset
    if c.follow and c.wait<0 and m.moving and not m.hanging then
        local change=dt*rad(if c.reduced then 60 else 88)
        c.inputAngle+=clamp(wrap(c.keyBearing+turn-c.inputAngle),-change,change)
    end
    local k=max(1,math.sqrt(across^2+forward^2))
    return (across*cos(a)+forward*sin(a))/k,(forward*cos(a)-across*sin(a))/k
end

-- Refine the first blocked segment to sub-centimetre accuracy. The arm
-- contracts immediately on contact, but extends gently when clear again.
local function boom(c,m,yaw,tilt)
    local dx,dy,dz=-sin(yaw)*cos(tilt),sin(tilt),-cos(yaw)*cos(tilt)
    local function blocked(t)
        return Motor.floor(m,c.px+dx*t,c.pz+dz*t,math.huge,.098)>c.py+dy*t-.065
    end
    local n=math.max(1,math.ceil(c.distance/.15))
    for i=1,n do
        local hi=i*c.distance/n
        if blocked(hi) then
            local lo=(i-1)*c.distance/n
            for _=1,5 do
                local mid=(lo+hi)*.5
                if blocked(mid) then hi=mid else lo=mid end
            end
            return max(.055,lo-.012)
        end
    end
    return c.distance
end

-- Predict a wall before the centre ray reaches a corner. Distances and
-- turn rates correspond to CampusCollision.FacadePitch in the Unity player.
local function facade(c,m,narrow)
    local far=1.82+.31*narrow
    local search=far+min(3.3,.49*math.sqrt(c.vx^2+c.vz^2))
    local dx,dz=-sin(c.yaw),-cos(c.yaw)
    local result=0
    local function sample(a,b)
        local d2=a*a+b*b
        if d2>search^2 or d2<1e-5 then return end
        local angle=math.deg(atan(abs(a*dz-b*dx),dx*a+dz*b))
        local d=math.sqrt(d2)
        local arm=max(min(36,35*(far-d)),36+185*(.63-d))
        local closing=(a*c.vx+b*c.vz)/d
        if closing>0 then arm=max(arm,78*unit(1-(d-.37)/(.56*closing))) end
        result=max(result,min(78+2*narrow,arm)-angle*(.55-.12*narrow))
    end
    local function edge(normal,lo,hi,vertical)
        if abs(normal)>search then return end
        local mid=clamp(0,lo,hi)
        local function at(t)
            if vertical then sample(normal,t) else sample(t,normal) end
        end
        at(mid)
        if mid>lo then
            at(max(lo,mid-.22))
            at(max(lo,mid-.57))
            at(max(lo,mid-1.23))
        end
        if mid<hi then
            at(min(hi,mid+.22))
            at(min(hi,mid+.57))
            at(min(hi,mid+1.23))
        end
    end
    local function scan(list)
        for _,b in list do
            if b.h<c.fy+.38 or b.seat then continue end
            local l,r,f,k=b.l-c.fx,b.r-c.fx,b.f-c.fz,b.b-c.fz
            if l>search or r< -search or f>search or k< -search then continue end
            if l>0 or r<0 then edge(if l>0 then l else r,f,k,true) end
            if f>0 or k<0 then edge(if f>0 then f else k,l,r,false) end
        end
    end
    local near=Motor.near(m,c.fx,c.fz)
    local ahead=Motor.near(m,c.fx+dx*(search-1),c.fz+dz*(search-1))
    scan(near)
    if near~=ahead then scan(ahead) end
    return result
end

function Camera.step(c,m,dt,input)
    local k=input or {}
    local snap=c.px==nil or k.snap or c.room~=m.room
    c.room=m.room
    c.reduced=k.reduced==true
    local frozen=snap or c.reduced
    local aspect=clamp(k.aspect or c.aspect,.3,4)
    local narrow=1-unit((aspect-.55)/.69)
    local phone=1-smooth((aspect-.55)/.63)
    c.aspect=aspect
    c.manual=max(0,c.manual-dt)
    if (k.yaw or 0)~=0 or (k.pitch or 0)~=0 then manual(c) end
    c.inputAngle+=k.yaw or 0
    c.pitch=clamp(c.pitch+(k.pitch or 0),rad(if k.photo then -22 else -12),rad(if k.photo then 53 else 37))
    c.bearing+=wrap(c.inputAngle-c.bearing)*blend(if k.late then 21 else 17,dt,frozen)
    local x,y,z=m.x,m.y,m.z
    local floor=if m.grounded then y else min(y,Motor.floor(m,x,z,y+.025,.025))
    local height=y-floor
    local zoom=clamp(k.zoom or 1,.4,2.5)
    local dist,angle,lens,shift
    if k.late then
        local wide=1-narrow
        shift=-.466*wide
        lens=70+6*wide
        angle=rad(15-25*wide)+min(c.pitch,0)*.35+max(c.pitch,0)
        dist=(2.8+1.17*narrow)*zoom
        local close=max(0,1-zoom)
        local fx,fz=sin(c.bearing),cos(c.bearing)
        if snap or m.moving then
            local dx=k.target and k.target.x-x or 0
            local dz=k.target and k.target.z-z or 0
            local follow=.22*wide*unit((8-math.sqrt(dx*dx+dz*dz))/3)
            c.side=if c.reduced then 0 else clamp(dx*fz-dz*fx,-2.1,2.1)*follow
        end
        x+=fx*(.21+.26*narrow)+fz*c.side
        z+=fz*(.21+.26*narrow)-fx*c.side
        y+=1.1+.74*wide-2.13*close-height*(if c.reduced then 1 else .91-close)
    else
        dist=.37*(6.3+1.16*phone)
        lens=59+phone
        if aspect<.7 then
            local radius=1/(aspect*math.tan(rad(lens*.5)))
            dist=max(dist,2.38*.37*math.sqrt(1+radius*radius))
        end
        angle=rad(10)+c.pitch
        shift=.126*(1-phone)
        y+=.37*(1.5+.03*phone)
        local open=0
        if m.jumping and not m.hanging then
            y-=(if c.reduced then .69 else .53)*height
            open=smooth(height-.52)
        elseif m.hanging then y+=.14 end
        local wanted=max(0,3.24-dist*zoom)*open
        c.leap=lerp(c.leap,wanted,blend(if wanted>c.leap then 12 else 4,dt,frozen))
        dist=dist*zoom+c.leap
    end
    local rate=blend(if k.late then 13 else 9,dt,frozen)
    local previous=c.yaw
    local oldDistance=c.distance
    c.yaw+=wrap((if k.late then c.inputAngle else c.bearing)-c.yaw)*rate
    c.altitude=lerp(c.altitude,angle,blend(13,dt,frozen))
    c.fov=lerp(c.fov,lens,rate)
    c.distance=lerp(c.distance,dist,blend(9,dt,frozen))
    local kVel=blend(29,dt,frozen)
    local smoothing=blend(if k.late then 13 else 19,dt,frozen)
    c.vx=if snap then 0 else lerp(c.vx,(x-c.fx)/max(.001,dt),kVel)
    c.vz=if snap then 0 else lerp(c.vz,(z-c.fz)/max(.001,dt),kVel)
    c.fx,c.fy,c.fz=x,y,z
    c.px,c.py,c.pz=lerp(c.px or x,x,smoothing),lerp(c.py or y,y,smoothing),lerp(c.pz or z,z,smoothing)
    local flat=boom(c,m,c.yaw,c.altitude)
    local avoid=not (k.late or m.hanging or m.room or k.photo)
    local plan=if avoid then facade(c,m,narrow) else 0
    local correction=smooth((.94-flat/c.distance)/.71)
    local degrees=math.deg(c.altitude)
    local raise=max(0,plan-degrees,(max(degrees,if c.reduced then 28 else 36)-degrees)*correction)
    local fx,fz=sin(c.yaw),cos(c.yaw)
    local incoming=-(c.vx*fx+c.vz*fz)*cos(c.altitude)
    c.lift=if snap then raise else c.lift+clamp(raise-c.lift,-126*dt,(185+69*unit(incoming/3))*dt)
    if avoid then
        local track=smooth((c.lift-20)/34)
        c.px,c.pz=lerp(c.px,x,track),lerp(c.pz,z,track)
    end
    local tilt=rad(min(82,degrees+c.lift))
    local limit=if c.lift<.001 then flat else boom(c,m,c.yaw,tilt)
    local ahead=if snap then 0 else clamp(wrap(c.yaw-previous)*.09/max(.001,dt),-rad(24),rad(24))
    local desired=min(limit,lerp(c.distance,1.55+.57*narrow,smooth((c.lift-2)/50)))
    if abs(ahead)>rad(1) then desired=min(desired,boom(c,m,c.yaw+ahead,tilt)+.08) end
    if snap or c.arm<=0 then c.arm=desired elseif c.arm>=oldDistance-.002 then c.arm=c.distance end
    c.arm=min(limit,lerp(c.arm,desired,blend(if desired<c.arm then 20 else 6,dt,false)))
    c.x,c.y,c.z=c.px-fx*cos(tilt)*c.arm,c.py+sin(tilt)*c.arm,c.pz-fz*cos(tilt)*c.arm
    -- Approximate the off-axis projection for a normal Spark look-at lens.
    local offset=shift*unit(1-c.lift/24)*math.tan(rad(.5*c.fov))*c.arm
    c.tx,c.ty,c.tz=c.px+fx*sin(tilt)*offset,c.py+cos(tilt)*offset,c.pz+fz*sin(tilt)*offset
    c.ground,c.tilt=floor,tilt
    return c
end

function Camera.new(m,k)
    local c={yaw=m.yaw,bearing=m.yaw,inputAngle=m.yaw,pitch=0,altitude=0,fov=59,distance=0,
        arm=0,aspect=1.6,leap=0,side=0,turn=0,manual=0,wait=0,offset=0,follow=false,lift=0}
    return Camera.step(c,m,0,k)
end

return Camera
