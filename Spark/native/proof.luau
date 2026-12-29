-- Run only in the unpublished editor to confirm model and property imports.
local run,templates,actor,stage=0,{},nil,nil
local function log(x) Debug.Log("Import "..x) end
local function inspect(name,r,depth)
    local index={}
    for i=0,math.min(8,r.childCount-1) do
        local child=r:GetChild(i)
        table.insert(index,child.gameObject.name)
        if depth>0 and child.childCount>0 then inspect(child.gameObject.name,child,depth-1) end
    end
    log(name..": "..r.childCount.." "..table.concat(index," "))
end
function start()
    for _,name in ipairs({"Player","Touch Controls","Plane","Image","Image (1)","Image (2)","StudentOne.glb"}) do
        local obj=go.Find(name)
        if obj then
            if string.sub(name,1,5)=="Image" then templates[name]=obj end
            obj:SetActive(false)
        end
    end
    local cam=go:GetComponent("Camera")
    log("Sky "..tostring(cam.backgroundColor).." "..type(go.transform.SetAsLastSibling).." "..type(go.transform.SetSiblingIndex))
    local hero
    local missing={}
    for _,name in ipairs(Models) do
        local obj=go.Find(name..".glb") or go.Find(name)
        if not obj then table.insert(missing,name)
        elseif name=="Hummer" then
            hero=obj actor=obj
            inspect(name,obj.transform,1)
        else
            if name=="Campus" then stage=obj end
            if name=="Details" then inspect(name,obj.transform,2) end
            obj:SetActive(false)
        end
    end
    log("missing "..#missing.." "..table.concat(missing,","))
    local names={}
    for _,n in ipairs({"heading","reading","cover","journal","garden","golden","purr","moments"})do
        if self[n] then table.insert(names,n) end
    end
    log("assigned "..table.concat(names,","))
    local t=go.Find("Text"):GetComponent("Text")
    if self.heading then t.font=self.heading end
    t.text="Hummer on Campus"
    t.fontSize=64
    t.alignment=514
    t.enableAutoSizing=false
    local r=go.Find("Text"):GetComponent("RectTransform")
    r.anchoredPosition=Vector2(0,410)
    r.sizeDelta=Vector2(900,112)
    log("types rect/rt/quaternion "..type(Rect).." "..type(RenderTexture).." "..type(Quaternion.LookRotation))
    log("Camera "..type(cam.rect).." axes "..type(cam.lensShift).." light "..type(go.Find("Directional Light"):GetComponent("Light")))
    if hero then
        hero.transform.position=Vector3(0,0,0)
        hero.transform:SetEulerAngles(0,0,0)
        local m=hero:GetComponent("ModelAnimator")
        cam.nearClipPlane=.014
        cam.fieldOfView=30
        go.transform.position=Vector3(.63,.47,1.28)
        go.transform.rotation=Quaternion.LookRotation(Vector3(-.63,-.162,-1.25))
        if not m then log("missing animator") return end
        m:Play("sit")
        log("sit "..tostring(m:GetTime("sit")))
        m:SetTime("sit",1.8)
        log("seek "..tostring(m:GetTime("sit")))
        m.speed=.65
    end
end

function update()
    run+=1
    if run==20 or run==90 then
        log("camera "..tostring(go.transform.position).." hero "..tostring(actor.transform.position).." on "..tostring(actor.activeSelf).." stage "..tostring(stage.activeSelf))
        log("clip "..tostring(actor:GetComponent("ModelAnimator"):GetTime("sit")))
        local canvas=go.Find("UI Canvas")
        local c=go:GetComponent("Camera")
        log("cam "..c.pixelWidth.." x "..c.pixelHeight.." dims "..tostring(canvas:GetComponent("RectTransform").sizeDelta).." pos "..tostring(Input.mousePosition))
        local l=go.Find("Directional Light"):GetComponent("Light")
        log("light "..tostring(l.intensity).." "..tostring(l.color).." "..tostring(l.shadows))
    end
    if run==25 then
        local img=go.Instantiate(templates["Image (1)"])
        img.transform:SetParent(go.Find("UI Canvas").transform,false)
        local r=img:GetComponent("RectTransform")
        r.anchoredPosition=Vector2(-350,0)
        r.sizeDelta=Vector2(460,260)
        img:SetActive(true)
        local flag=actor.transform:GetChild(0):GetChild(4).gameObject
        local comp=flag:GetComponent("SkinnedMeshRenderer")
        log("cloth "..flag.name.." "..tostring(comp).." "..tostring(flag:GetComponent("Renderer")))
        log("rect "..tostring(Rect(0,0,1,1)))
    end
end
