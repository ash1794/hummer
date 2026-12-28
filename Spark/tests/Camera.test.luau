local Motor=require("../src/Motor")
local Camera=require("../src/Camera")
local p=Motor.new({x=0,z=0})
local c=Camera.new(p)
local dt=1/60
local function chord(a,b,n)
    for _=1,n do
        local x,z=Camera.input(c,p,dt,a,b)
        Motor.step(p,dt,{x=x,z=z})
        Camera.step(c,p,dt)
    end
end
local initial=c.distance
chord(1,1,120)
assert(math.abs(c.yaw-math.pi/4)<.001,"diagonal follow")
assert(math.abs(p.yaw-math.pi/4)<.001,"held diagonal circles")
assert(math.abs(c.distance-initial)<1e-8,"motion zoom")
local last=c.yaw
chord(0,-1,90)
assert(math.abs(last-c.yaw)<.001,"reverse flipped view")
Camera.step(c,p,dt,{yaw=.45})
local dragged=c.inputAngle
chord(-1,1,135)
assert(math.abs(c.yaw-dragged)<.001,"manual orbit overwritten")
chord(0,0,45)
local before=c.distance
for _=1,60 do
    Motor.step(p,dt,{jump=true})
    Camera.step(c,p,dt)
end
assert(math.abs(c.distance-before)<.001,"charging changed lens")
local maxArm=c.distance
for _=1,150 do
    Motor.step(p,dt)
    Camera.step(c,p,dt)
    maxArm=math.max(c.distance,maxArm)
end
assert(maxArm>before+.40 and math.abs(c.distance-before)<.01)
local narrow=Camera.new(p,{aspect=.46})
assert(narrow.distance>initial and narrow.fov==60)
local q=Motor.new({x=0,z=0})
local wall={x=0,z=-2.25,l=-12,r=12,f=-2.5,b=-2,h=12}
q.level.cells[-1]={wall}
q.level.cells[-4097]={wall}
local wallCam=Camera.new(q)
for i=1,165 do
    local z=if i<=65 then -1 else 1
    Motor.step(q,dt,{z=z})
    Camera.step(wallCam,q,dt)
    assert(wallCam.z>wall.b and wallCam.y>.06,"camera crossed wall")
    if i==65 then assert(wallCam.lift>0 and wallCam.arm<wallCam.distance) end
end
assert(wallCam.arm>initial-.02,"camera remained trapped after leaving wall")
print("Camera: diagonal, backing, manual drag, charge, high leap, portrait, wall clearance and recovery")
