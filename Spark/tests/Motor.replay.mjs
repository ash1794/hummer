// From project root: node Spark/tests/Motor.replay.mjs [path to HCR1 replay.bytes]
// Reuses the generated C# motor's production oracle without exporting any raw references.
// Generate with Unity/Assets/Hummer/Movement/Tests~/verify.sh if absent.
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const bytes=readFileSync(process.argv[2] ?? 'checks/engine/motor/replay.bytes')
assert.equal(bytes.subarray(0,4).toString(),'HCR1')
const dir=mkdtempSync('checks/spark/motor-')
try {
  const program=String.raw`
local Motor=require("../../../Spark/src/Motor")
local map=Motor.decode(require("../Ground"))
local bytes="__HCR__"
local p=5
local function read(fmt)
    local n
    n,p=string.unpack(fmt,bytes,p)
    return n
end
local function i() return read("<i4") end
local function f() return read("<f") end
local function b() return read("B") end
local count,frames,worst,failures=i(),0,0,0
local catches,misses,splashes,landings=0,0,0,0
for _=1,count do
    local name,room=read("s1"),read("s1")
    local m=Motor.new({x=f(),z=f(),yaw=f(),room=room},map)
    local held,failed=false,false
    for tick=1,i() do
        local x,z,code=f(),f(),b()
        if bit32.btest(code,2) then held=bit32.btest(code,4) end
        if bit32.btest(code,8) then held=false end
        Motor.step(m,1/60,{x=x,z=z,sprint=bit32.btest(code,1),jumpPressed=bit32.btest(code,2),jump=held,pounce=bit32.btest(code,16)})
        local dx,dy,dz,a=m.x-f(),m.y-f(),m.z-f(),m.yaw-f()
        local ds,dturn=m.speed-f(),m.turn-f()
        local flags=b()
        local result=(m.jumping and 1 or 0)+(m.hanging and 2 or 0)+(m.swimming and 4 or 0)+
            (m.landed and 8 or 0)+(m.caught and 16 or 0)+(m.pounced and 32 or 0)+(m.missed and 64 or 0)+(m.splash and 128 or 0)
        catches+=if m.caught then 1 else 0
        misses+=if m.missed then 1 else 0
        splashes+=if m.splash then 1 else 0
        landings+=if m.landed then 1 else 0
        local e=math.max(math.abs(dx),math.abs(dy),math.abs(dz),math.abs(math.atan2(math.sin(a),math.cos(a))),math.abs(ds),math.abs(dturn))
        worst=math.max(worst,e)
        if not failed and (not (e<=.00015) or flags~=result or m.grounded~=(not m.jumping and not m.swimming)
            or not (m.phaseProgress>=0 and m.phaseProgress<=1)) then
            failed=true
            if failures<10 then print("mismatch",name,tick,dx,dy,dz,a,ds,dturn,flags,result) end
            failures+=1
        end
        frames+=1
    end
end
local n=i()
local m=Motor.new({x=0,z=0},map)
for probe=1,n do
    local l=map.levels[i()+1]
    m.level,m.room=l,l.slug
    local start={x=f(),y=f(),z=f()}
    local target={x=f(),y=f(),z=f()}
    local err=math.max(math.abs(Motor.base(m,start.x,start.z)-f()),math.abs(Motor.floor(m,start.x,start.z)-f()),math.abs(Motor.sight(m,start,target)-f()))
    if not (err<.0001) then failures+=1 end
end
print(count,"replays",frames,"ticks",n,"height and sight probes",catches,"catches",misses,"misses",splashes,"splashes",landings,"landings",worst,"max movement error")
assert(p==#bytes+1 and math.min(catches,misses,splashes,landings,n)>0,"incomplete replay")
assert(failures==0,tostring(failures).." replay failures")
`
  const file=join(dir,'replay.luau')
  writeFileSync(file,program.replace('__HCR__',bytes.toString('hex').replace(/../g,'\\x$&')))
  execFileSync(process.env.LUAU || 'checks/spark/bin/luau',[file],{stdio:'inherit'})
} finally {
  rmSync(dir,{recursive:true,force:true})
}
