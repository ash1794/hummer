-- Unit and integration checks. Run Motor.replay.mjs for exhaustive
-- movement parity against the native game's HCR1 tapes.
local Motor=require("../src/Motor")
local bytes=require("../../checks/spark/Ground")
local map=Motor.decode(bytes)
local dt=1/60
local spawn={x=0,z=0}
local function checkJump(hold,expectedLift,expectedMetres)
    local p=Motor.new(spawn)
    local landings,maxY,lift=0,0,nil
    for frame=1,hold+90 do
        Motor.step(p,dt,{jump=frame<=hold,jumpPressed=frame==1})
        if frame<=hold then assert(p.grounded and p.phase=="gather","launched before release") end
        if p.jumping and not lift then lift=frame end
        if p.landed then landings+=1 end
        maxY=math.max(maxY,p.y)
    end
    assert(lift==expectedLift and landings==1 and p.grounded)
    assert(math.abs(maxY*.60-expectedMetres)<.003)
end
checkJump(0,6,.30)
checkJump(12,13,.68)
checkJump(20,21,1.14)
checkJump(600,601,1.14)
local p=Motor.new(spawn)
for _=1,90 do Motor.step(p,dt,{jump=true}) end
Motor.cancel(p)
for _=1,120 do Motor.step(p,dt,{jump=true}) end
assert(p.grounded and p.phase=="")
for _=1,70 do Motor.step(p,dt,{pounce=true}) end
assert(p.z>2 and p.grounded and p.phase=="")
local a,b=Motor.new(spawn),Motor.new(spawn)
for _=1,60 do
    Motor.step(a,dt,{z=1})
    Motor.step(b,dt/2,{z=1})
    Motor.step(b,dt/2,{z=1})
end
assert(math.abs(a.z-b.z)<1e-9)
assert(not pcall(Motor.decode,string.sub(bytes,2)))
assert(not pcall(Motor.decode,bytes.."x"))
assert(#map.levels==7)
local out=Motor.new({x=27.89719626,z=131.8},map)
local indoor=Motor.new({x=27.89719626,z=131.8},map)
for slug,level in map.rooms do
    Motor.enter(indoor,slug)
    assert(indoor.room==slug and indoor.grounded and indoor.z==9.53)
    assert(not out.room and out.level==map.levels[1])
    Motor.step(indoor,dt,{jump=true})
    Motor.exit(indoor)
    assert(indoor.x==level.outside.x and indoor.z==level.outside.z)
    assert(not indoor.room and indoor.grounded and not indoor.held and indoor.phase=="")
end
local shelf=assert(out.level.shelves[1])
local x,z=shelf.x,shelf.b+.95
Motor.place(out,{x=x,z=z,yaw=math.pi})
local caught=false
for i=1,138 do
    Motor.step(out,dt,{jump=i==1})
    caught=caught or out.caught
end
assert(caught and out.grounded and math.abs(out.y-shelf.h)<.001)
print("Motor: tap, partial and held jump, cancellation, pounce, substeps, ground validation, room isolation, library catch")
