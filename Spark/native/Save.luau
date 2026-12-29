-- A single versioned value. No telemetry or external requests in the Spark player.
local Save={}
local storeKey="hummer.campus.v1"
local function encode(v)
    if type(v)=="table" then
        local rows={}
        for k,x in pairs(v) do table.insert(rows,encode(k)..encode(x)) end
        table.sort(rows)
        return "{"..table.concat(rows).."}"
    end
    if type(v)=="boolean" then return if v then "T" else "F" end
    local s=tostring(v)
    return (if type(v)=="number" then "N" else "S")..#s..":"..s
end
local function decode(s)
    local at=1
    local function item(depth)
        assert(at<=#s and depth<8)
        local tag=string.sub(s,at,at)
        at+=1
        if tag=="{" then
            local out={}
            while string.sub(s,at,at)~="}" do
                local k=item(depth+1)
                assert(type(k)=="number" or type(k)=="string")
                out[k]=item(depth+1)
            end
            at+=1
            return out
        end
        if tag=="T" or tag=="F" then return tag=="T" end
        assert(tag=="S" or tag=="N")
        local e=string.find(s,":",at,true)
        local length=tonumber(string.sub(s,at,e-1))
        assert(length and length>=0 and length%1==0 and length+e<=#s)
        at=e+length+1
        local v=string.sub(s,e+1,at-1)
        if tag=="S" then return v end
        local num=tonumber(v)
        assert(num and math.abs(num)<math.huge)
        return num
    end
    local doc=item(0)
    assert(at==#s+1 and type(doc)=="table")
    return doc
end
function Save.load()
    local ok,out=pcall(function()
        local s=Storage.GetString(storeKey,"")
        return if #s>0 and #s<49152 then decode(s) else {}
    end)
    return if ok then out else {}
end
function Save.flush(h)
    local game=h.sim.game
    local record=Game.save(game)
    record.quiet=h.quiet
    local value=encode(record)
    if h.lastSave~=value then
        local ok=pcall(function() Storage.SetString(storeKey,value) end)
        if ok then h.lastSave=value else h.noSave=true end
    end
end
