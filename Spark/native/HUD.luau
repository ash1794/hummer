-- Canvas-space UI. Drawn from state, recycled between frames, ordered hit testing.
local HUD={}
local cream="FFF4DD"
local gold="FFC86A"
local ink="112929"
local pine="173635"
local peach="F38052"
local white="FFFFFF"
local tint={}
local function color(hex,a)
    local alpha=math.floor((a or 1)*255+.5)
    local id=hex..alpha
    if not tint[id] then
        local function ch(i) return tonumber(string.sub(hex,i,i+1),16)/255 end
        tint[id]=Color(ch(1),ch(3),ch(5),alpha/255)
    end
    return tint[id]
end
local function widget(h,kind)
    local i=h.slot+1
    h.slot=i
    local pair=h.pool[i]
    if not pair then pair={} h.pool[i]=pair end
    local node=pair[kind]
    if not node then
        local o=go.Instantiate(h.templates[kind])
        o.transform:SetParent(h.canvas.transform,false)
        local r=o:GetComponent("RectTransform")
        r.anchorMin=Vector2(.5,.5)
        r.anchorMax=Vector2(.5,.5)
        local comp=o:GetComponent(if kind=="Text" then "Text" else "Image")
        if kind=="Text" then
            comp.enableAutoSizing=false
            comp.richText=true
        end
        node={obj=o,rect=r,comp=comp}
        pair[kind]=node
    end
    if h.active[i]~=node then
        if h.active[i] then h.active[i].obj:SetActive(false) end
        h.active[i]=node
        node.obj:SetActive(true)
        h.restack=true
    end
    return node
end
local function locate(h,b,x,y,w,d)
    local scale=h.unit
    local X,Y=(x-h.w*.5)*scale,(h.h*.5-y)*scale
    if b.x~=X or b.y~=Y then
        b.x,b.y=X,Y
        b.rect.anchoredPosition=Vector2(X,Y)
    end
    if b.w~=w*scale or b.d~=d*scale then
        b.w,b.d=w*scale,d*scale
        b.rect.sizeDelta=Vector2(b.w,b.d)
    end
end
local function panel(h,x,y,w,d,hex,a,sprite)
    local b=widget(h,sprite or "Image")
    locate(h,b,x,y,w,d)
    local c=color(hex,a)
    if b.c~=c then b.comp.color=c b.c=c end
    return b
end
local function label(h,s,x,y,w,size,hex,alignment,body,lines)
    local b=widget(h,"Text")
    local px=math.max(10,math.floor(size*h.unit+.5))
    local align=if alignment=="left" then 513 elseif alignment=="right" then 516 else 514
    local font=if body then h.assets.reading else h.assets.heading
    local d=(1.49*(lines or 1)+.24)*size
    locate(h,b,x,y,w,d)
    local c=color(hex or cream)
    if b.c~=c then b.comp.color=c b.c=c end
    if b.size~=px then b.comp.fontSize=px b.size=px end
    if b.align~=align then b.comp.alignment=align b.align=align end
    if font and b.font~=font then b.comp.font=font b.font=font end
    if b.s~=s then b.comp.text=s b.s=s end
    return b
end
local function hit(h,id,x,y,w,d)
    table.insert(h.hits,{id=id,x=x,y=y,w=w,h=d})
end
local function button(h,id,s,x,y,w,d,on,size)
    local active=on or h.highlight==id or h.held==id
    local fg=if active then ink else cream
    local box=if active then gold else pine
    panel(h,x,y+2,w,d,ink,.46)
    panel(h,x,y,w,d,box,if active then 1 else .965)
    label(h,s,x,y,w-7,size or 21,fg)
    hit(h,id,x,y,w,d)
end
local function section(h,txt,x,y,w,small)
    label(h,txt,x,y,w,small or 17,gold,"left",true)
end
function HUD.measure(h)
    local size=h.canvasRect.sizeDelta
    local width,height=size.x,size.y
    if width<40 or height<40 then width,height=h.camera.pixelWidth,h.camera.pixelHeight end
    h.portrait=width/height<1.05
    h.unit=if h.portrait then math.min(width/556,height/868) else math.min(width/1320,height/748)
    h.w,h.h=width/h.unit,height/h.unit
    h.aspect=width/height
end
function HUD.prepare(h,assets)
    h.assets=assets
    h.canvas=go.Find("UI Canvas")
    h.canvasRect=h.canvas:GetComponent("RectTransform")
    h.pool,h.active,h.hits,h.slot={},{},{},0
    h.templates={Image=go.Find("Image (2)"),Text=go.Find("Text"),cover=go.Find("Image (1)"),journal=go.Find("Image")}
    h.assets.cover="cover"
    h.assets.journal="journal"
    for _,o in pairs(h.templates) do o:SetActive(false) end
    HUD.measure(h)
end
function HUD.target(h,x,y)
    for i=#h.hits,1,-1 do
        local b=h.hits[i]
        if math.abs(b.x-x)<=b.w/2 and math.abs(b.y-y)<=b.h/2 then return b.id end
    end
end
local function title(h,g)
    local w,d=h.w,h.h
    local tall=h.portrait
    local bw=math.max(w,d*16/9)
    local bx=if tall then w*.53-bw*.135 else w/2
    panel(h,w/2,d/2,w,d,ink)
    if h.assets.cover then
        if tall then
            local bh=math.max(.472*d,w*9/16)
            panel(h,w*.50-.15*bh*16/9,bh/2,bh*16/9,bh,white,1,h.assets.cover)
        else panel(h,bx,d/2,bw,bw*9/16,white,1,h.assets.cover) end
    end
    local base=if tall then math.min(d*.454,d-480) else d/2-284
    local width=if tall then math.min(w-44,570) else 470
    local x=if tall then w/2 else math.max(48,.068*w)+width/2
    local mid=if tall then base+204 else base+282
    if tall then panel(h,x,(base+d)/2,w,d-base+2,ink)
    else panel(h,x,mid,width+68,624,ink,.84) end
    panel(h,x,base+3,width,3,gold)
    section(h,"GAME BY ASH1794",x,base+26,width,16)
    label(h,"Hummer on Campus",x,base+70,width,if tall then 41 else 44,cream,"left")
    label(h,"One cat. Eight students. A bell in 45 seconds.",x,base+110,width,19,cream,"left",true)
    local y=base+(if tall then 169 else 191)
    local function choice(id,title,sub,yy,featured)
        local hot=featured or h.highlight==id or h.held==id
        panel(h,x,yy,width,78,if hot then gold else "254746",.98)
        label(h,title,x-2,yy-13,width-36,25,if hot then ink else cream,"left")
        label(h,sub,x-2,yy+15,width-36,17,if hot then ink else cream,"left",true)
        label(h,"›",x+width/2-19,yy-5,30,33,if hot then ink else gold)
        hit(h,id,x,yy,width,78)
    end
    local gap=if tall then math.clamp((d-base-276)*.39,87,118) else 96
    choice("class","Late to Class","Jump beside a pair. Get in their photos.",y,true)
    choice("adventure","Sunset Catnap","Invite five cats to the amphitheatre.",y+gap)
    local bottom=y+gap*2-5
    button(h,"roam","Free roam",x-width*.25-3,bottom,width*.5-6,62,false,21)
    button(h,"studio","Meet Hummer",x+width*.25+3,bottom,width*.5-6,62,false,21)
    local row=bottom+(if tall then 67 else 57)
    button(h,"help","Controls",x-width*.34,row,width*.32,if tall then 56 else 42,false,17)
    button(h,"credits","Credits",x,row,width*.32,if tall then 56 else 42,false,17)
    button(h,"quiet",if h.quiet then "Sound off" else "Sound on",x+width*.34,row,width*.32,if tall then 56 else 42,false,17)
    if not tall then
        local best=g.save.best
        local score=if best and best.count>0 then "Best photo    "..best.count.." / 8" else "An unofficial Ashoka campus game"
        label(h,score,x,base+516,width,18,cream,"left",true)
        label(h,"1.2.0",x,base+516,width,16,gold,"right",true)
    end
end
local actions={"meow","purr","pounce","nap","roll","groom","stretch","sit","loaf"}
local words={meow="Meow",purr="Purr",pounce="Pounce",nap="Nap",roll="Lounge",groom="Groom",stretch="Stretch",sit="Sit",loaf="Loaf",jump="Jump"}
local keys={meow="E",purr="P",pounce="F",nap="Z",roll="R",groom="G",stretch="T",sit="C",loaf="L",jump="Space"}
local function textFor(h,act)
    local prefix=if h.sim.touch or h.portrait then "" else (keys[act] or "").."  "
    return prefix..(words[act] or act)
end
local function toolbar(h,req)
    local small=h.portrait
    local gap=if small then 103 else 128
    for i,id in ipairs(actions) do
        local dx,dy=i-5,0
        if small then
            dx=if i<6 then i-3 else i-7.5
            dy=if i<6 then -55 else 0
        end
        button(h,id,textFor(h,id),h.w/2+dx*gap,h.h-43+dy,gap-6,49,req==id,if small then 18 else 17)
    end
end
local function stick(h)
    local x,y=h.padX or 111,h.padY or h.h-143
    panel(h,x,y,142,142,pine,.48)
    panel(h,x,y,109,2,cream,.32)
    panel(h,x,y,2,109,cream,.32)
    panel(h,x+(h.stickX or 0),y+(h.stickY or 0),53,53,gold,.94)
    hit(h,"pad",x,y,202,202)
end
local function nav(h,g)
    local w,d=h.w,h.h
    local tall=h.portrait
    local s,r,p=g.story,g.class,g.player
    local touch=h.sim.touch or tall
    local mainWidth=if tall then 300 else 357
    local mid=22+mainWidth/2
    local line1,line2
    if r then
        line1="LATE TO CLASS      "..r.count.." / 8"
        line2=if r.started then string.format("0:%02d",math.ceil(math.max(0,45-r.elapsed))) else "Jump beside the pair"
    else
        line1=if g.mode=="roam" then "FREE ROAM   /   "..s.coins.." COINS" else "SUNSET CATNAP      "..s.friends.." / 5"
        line2=g.objective
    end
    panel(h,mid,64,mainWidth,86,ink,.92)
    section(h,line1,mid,46,mainWidth-29,15)
    label(h,line2,mid,78,mainWidth-29,if #line2>19 then 19 else 25,cream,"left")
    button(h,"pause","Pause",w-74,46,108,52,false,20)
    if s then
        button(h,"map","Map",w-74,107,108,51,false,19)
        button(h,"modes",if g.mode=="roam" then "Adventure" else "Free roam",w-74,166,108,49,false,17)
        button(h,"photo","Photo",w-74,223,108,49,false,17)
        local count=string.format("%d wings   /   %d perches   /   %d coins",s.butterflies,s.perches,s.coins)
        panel(h,mid,134,mainWidth,40,ink,.82)
        label(h,count,mid,134,mainWidth-10,15,cream,nil,true)
        if s.combo>1 and s.remaining>0 and not tall then
            label(h,s.score or "",mid,184,mainWidth,19,gold)
        end
        if s.door then
            button(h,"door",if s.room then "Leave room" else "Enter "..s.door,mid,211,mainWidth,48,true,18)
        end
    elseif r then
        button(h,"quiet",if h.quiet then "Muted" else "Sound",w-74,108,108,50,false,18)
    end
    local req=if r then r.request else s.request
    local text=g.message
    if r and not r.started then text="Jump once. Let Hummer do the rest." end
    if r and r.firstSit and r.count==0 then text="Wait for it…" end
    if text and text~="" then
        local y=if tall then (if r then 182 elseif s.door then 295 else 221) else d-156
        local tw=math.min(w-32,math.max(252,math.min(594,#text*10.7+54)))
        local mx=if tall and s and not s.door then 22+(mainWidth+68)/2 else w/2
        if tall and s and not s.door then tw=math.min(tw,mainWidth+68) end
        panel(h,mx,y,tw,62,ink,.87)
        label(h,text,mx,y,tw-14,if #text>44 then 17 else 20,cream,nil,true,2)
        if r and r.holding then panel(h,(w-tw)/2+tw*r.progress*.5,y+30,tw*r.progress,4,gold) end
    end
    if touch then
        stick(h)
        button(h,"jump","Jump",w-103,d-107,159,97,req=="jump" or h.sim.jumpOwner~=nil,26)
        if req and req~="" and req~="jump" then
            button(h,req,textFor(h,req),w-103,d-207,159,72,true,23)
        elseif s and s.goal then button(h,"focus","Follow trail",w-103,d-207,159,68,false,20) end
        button(h,"moves","Moves",w/2,d-53,120,59,false,18)
    elseif r then
        local msg=if req and req~="" then textFor(h,req) else "WASD   Move"
        button(h,if req=="" then "moves" else req,msg,w/2,d-69,253,61,req and req~="",22)
        panel(h,w/2-288,d-69,269,49,ink,.78)
        label(h,"Hold Space for distance",w/2-288,d-69,258,17,cream)
        button(h,"moves","More moves",w/2+303,d-69,198,55,false,17)
    else
        toolbar(h,req)
        if s.goal then button(h,"focus","X   Face trail",w-100,287,158,47,false,17) end
        panel(h,w/2,d-96,431,39,ink,.79)
        label(h,"WASD   Move     Shift   Run     Space   Jump",w/2,d-95,507,17,cream)
    end
end
local function journal(h,g)
    local mid,cy=h.w/2,h.h/2
    local tall=h.portrait
    local s=g.story
    local width=if tall then math.min(h.w-32,583) else 1046
    local height=if tall then 806 else 662
    local top=cy-height/2
    panel(h,mid,cy,width,height,cream)
    local chart=if tall then 187 else 421
    local c=chart*250/174
    local x,y=if tall then mid-width/2+chart/2+23 else mid-width/2+chart/2+21,if tall then top+160 else cy
    panel(h,x,y,chart,c,white,1,h.assets.journal)
    local function mark(at,col)
        local u=(-at.x/2.78972+87)/174
        local v=(at.z/2.78972+130)/250
        local a,b=x+(u-.5)*chart,y+(v-.5)*c
        local size=if tall then 12 else 20
        panel(h,a,b,size+5,size+5,cream)
        panel(h,a,b,size,size,col)
    end
    if s.goal then mark(s.goal,"E65330") end
    if not s.room then mark(g.player,"0788BF") end
    local w=if tall then width-44 else width-chart-71
    local at=if tall then mid else mid+chart/2+10
    local tx=if tall then mid+chart/2+10 else at
    local span=if tall then width-chart-69 else w
    label(h,"Field journal",tx,top+50,span,if tall then 32 else 38,ink,"left")
    local stats=string.format("%d of 5 friends     %d wings\n%d of 6 perches     %d coins",s.friends,s.butterflies,s.perches,s.coins)
    label(h,stats,tx,top+116,span,18,pine,"left",true,2)
    label(h,"Blue  /  Hummer     Red  /  Goal",tx,top+168,span,16,"835633","left",true)
    local first=top+(if tall then 338 else 224)
    local tab=h.tab or 1
    for i,t in ipairs({"Friends","Wings","Perches","Places"}) do
        button(h,"tab"..i,t,at+(i-2.5)*w/4,first,w/4-5,47,tab==i,18)
    end
    local ids={"cat","butterfly","perch","room"}
    local kind=ids[tab]
    local list=({s.map.friends,s.map.wings,s.map.perches,s.map.rooms})[tab]
    local start=(h.page or 0)*6
    for i=1,6 do
        local item=list[i+start]
        if item then
            local num=i+start
            local done=s.done[kind][num]
            local active=s.target and s.target.type==kind and s.target.index==num
            local row=first+62+(i-1)*53
            local name=if tab==2 then num.."    "..(item.area or item.name) else item.name
            local msg=if active then "Tracking" elseif done then (if tab==1 then "Invited" elseif tab==4 then "Visited" else "Found") else "Find"
            if tab==1 and item.area then name=name.."   /   "..item.area end
            panel(h,at,row,w,48,if active then gold else "F5E7CB")
            label(h,name,at-54,row,w-135,if tall then 16 else 18,ink,"left",true)
            label(h,msg,at+w*.5-64,row,99,16,pine,"right")
            if not done or tab==4 then hit(h,"track"..num,at,row,w,52) end
        end
    end
    local bot=cy+height*.5-42
    if tab==2 then
        button(h,"prev","Back",at-w*.37,bot,w*.23,48,false,17)
        label(h,tostring((h.page or 0)+1).." / 5",at-w*.187,bot,w*.14,16,ink)
        button(h,"next","Next",at,bot,w*.21,48,false,17)
    else
        button(h,"wardrobe","Bandanas",at-w*.3,bot,w*.4,49,false,18)
    end
    button(h,"close","Close",at+w*.321,bot,w*.337,50,true,19)
end
local function guide(h,g)
    local id=h.panel
    if not id then return end
    local x,y=h.w*.5,h.h*.5
    if id=="photo" then
        if h.now-h.photoAt<2.6 then
            label(h,"Take a screenshot. Tap anywhere to return.",x,h.h-61,h.w-30,18,cream)
        end
        hit(h,"close",x,y,h.w,h.h)
        return
    end
    table.clear(h.hits)
    panel(h,x,y,h.w,h.h,"0D2020",.7)
    if id=="map" then journal(h,g) return end
    local w=math.min(h.w-38,602)
    local bw=w-62
    local titleName=({pause="A quiet moment",moves="Cat moves",wardrobe="Bandanas",help="How to play",credits="Game by ash1794",license="Font licences"})[id]
    panel(h,x,y,w,651,ink,.992)
    panel(h,x,y-321,w,4,gold)
    label(h,titleName,x,y-265,bw,39,cream,"left")
    if id=="pause" then
        local opts={{"close","Resume"},{if g.class then "class" else "map",if g.class then "Try again" else "Field journal"},
            {"help","Controls"},{"quiet",if h.quiet then "Turn sound on" else "Mute sound"},{"home","Main menu"}}
        for i,q in ipairs(opts) do button(h,q[1],q[2],x,y-164+(i-1)*98,bw,77,i==1,25) end
        return
    elseif id=="wardrobe" then
        local s=g.story or g.studio
        section(h,s.coins.." MEOWCOINS    /    KEEP YOUR BEST LINES",x,y-205,bw,16)
        for i,it in ipairs({{"No bandana",0},{"Sky",0},{"Brick",30},{"Jamun",140},{"Peacock",360},{"Marigold",720}}) do
            local t=it[1]..(if s.bandana==i-3 then "    /    Wearing" elseif s.coins<it[2] then "    /    Earn "..it[2].." coins" else "")
            button(h,"wear"..(i-3),t,x,y-151+(i-1)*66,bw,57,s.bandana==i-3,20)
        end
    elseif id=="moves" then
        for i,v in ipairs(actions) do
            button(h,v,textFor(h,v),x+((i-1)%3-1)*bw/3,y-141+math.floor((i-1)/3)*135,bw/3-8,117,false,21)
        end
    elseif id=="help" then
        local touch=h.sim.touch or h.portrait
        local rules={
            {"LATE TO CLASS","Jump beside a pair of students, then strike the pose they ask for. Get all eight before the bell."},
            {"SUNSET CATNAP","Walk up to a friend and follow their cue. Gather five cats at the amphitheatre."},
            {"FREE ROAM","Catch butterflies, climb high and string together cat moves to unlock bandanas."},
            {"CONTROLS",if touch then "Drag left to walk and farther to sprint. Look around on the right. Hold Jump, then let go." else "WASD to walk, Shift to run, drag to look. Release Space to leap. B opens a door, X lines you up."},
        }
        for i,q in ipairs(rules) do
            local ty=y-207+(i-1)*113
            section(h,q[1],x,ty,bw,16)
            label(h,q[2],x,ty+51,bw,19,cream,"left",true,3)
        end
    elseif id=="credits" then
        section(h,"HUMMER ON CAMPUS      /      SPARK EDITION  1.2.0",x,y-193,bw,16)
        label(h,"A love letter to one very particular cat.",x,y-137,bw,23,cream,"left",false,2)
        label(h,"An unofficial fan game set at Ashoka University. Independent of the university and its partners.",x,y-54,bw,20,cream,"left",true,3)
        label(h,"Inspired by Cubbon Park. Thank you to everyone who shared a campus cat story.",x,y+40,bw,20,cream,"left",true,3)
        button(h,"license","Newsreader   /   Atkinson Hyperlegible Next",x,y+158,bw,65,false,18)
    elseif id=="license" then
        local i=1+(h.page or 0)
        label(h,Notices[i],x,y-36,bw,16,cream,"left",true,15)
        label(h,tostring(i).." / "..#Notices,x,y+185,bw,17,gold)
        button(h,"prev","Prev",x-w*.27,y+185,125,50,false,19)
        button(h,"next","Next",x+w*.27,y+185,125,50,false,19)
    end
    button(h,"close",if id=="license" then "Credits" else "Back",x,y+266,bw,62,true,22)
end
local function stamp(h)
    local a=h.phoneFrame
    if not a then return end
    local x,y,s=a.x,a.y,a.w
    panel(h,x,y-s/2-4,s+13,8,cream)
    panel(h,x-s/2-3,y,6,s,cream)
    panel(h,x+s/2+3,y,6,s,cream)
    panel(h,x,y+s/2+19,s+13,38,cream)
    label(h,a.credit or "Caught!",x,y+s/2+17,s-6,15,ink)
    if h.flash and h.now-h.flash<.19 then panel(h,x,y,s,s,white,1-(h.now-h.flash)/.19) end
end
local function pointer(h,g)
    local mark=h.goal
    if not mark or not g.story or h.panel or g.story.ending then return end
    local p=g.player
    local dx,dz=mark.x-p.x,mark.z-p.z
    local d=math.sqrt(dx*dx+dz*dz)
    if d<2.1 then return end
    local point=h.camera:WorldToScreenPoint(V(mark.x,(mark.y or 0)+.87,mark.z))
    local x,y=point.x/h.camera.pixelWidth*h.w,(1-point.y/h.camera.pixelHeight)*h.h
    local text=mark.name.."    "..math.max(1,math.floor(.6*d+.5)).." m"
    if point.z<0 then x=if x<h.w*.5 then h.w else 0 y=h.h*.47 end
    local w=math.clamp(#text*11+21,121,267)
    local hi=if h.portrait then h.h-400 else h.h-252
    y=math.clamp(y,if h.portrait then 357 else 210,hi)
    local limit=if y<315 then h.w-w/2-189 else h.w-w/2-25
    x=math.clamp(x,w/2+25,limit)
    panel(h,x,y,w,39,ink,.91)
    panel(h,x,y+19,w*.5,3,gold)
    label(h,text,x,y,w-8,18,cream)
    hit(h,"focus",x,y,w,42)
end
local function endcard(h,r)
    local x,d=h.w*.5,h.h
    local tall=h.portrait
    local w=math.min(h.w-38,710)
    local y=d-(if tall then 149 else 77)
    panel(h,x,63,w,76,ink,.93)
    label(h,if r.count==8 then "Everyone’s late." elseif r.count>0 then "Worth missing class." else "They got away.",x,63,w-18,32,cream)
    panel(h,x,y,w,if tall then 259 else 137,ink,.945)
    local first=y-(if tall then 85 else 35)
    local record=if r.record then "New best!" else "Best  "..r.best.count.." / 8"
    label(h,r.count.." / 8 students      "..string.format("%.1f s",r.tenths/10).."      "..record,x,first,w-21,if tall then 21 else 24,gold)
    local by=first+71
    if tall then
        button(h,"class","Try again",x,by,w-40,62,true,23)
        by+=76
        button(h,"photo","Photo",x-w*.23,by,w*.44,60,false,19)
        button(h,"home","Main menu",x+w*.23,by,w*.44,60,false,19)
    else
        button(h,"class","Try again",x-w*.312,by,w*.34,59,true,23)
        button(h,"photo","Photo",x+w*.015,by,w*.274,59,false,19)
        button(h,"home","Main menu",x+w*.325,by,w*.315,59,false,19)
    end
end
function HUD.draw(h)
    h.slot=0
    table.clear(h.hits)
    local g=h.sim.game
    if not h.panel then
        if g.mode=="home" then title(h,g)
        elseif g.studio then
            local x=h.w/2
            panel(h,x,53,math.min(485,h.w-48),78,ink,.88)
            label(h,"Meet Hummer",x,53,438,33,cream)
            local row=if h.portrait then 254 else 134
            for i,name in ipairs({"Three-quarter","Profile","Face"}) do
                button(h,"view"..(i-1),name,x+(i-2)*164,row,157,49,g.view==i-1,19)
            end
            local top=if h.portrait then 158 else 60
            button(h,"home","Main menu",if h.portrait then x-122 else 114,top,180,58,false,21)
            button(h,"wardrobe","Bandanas",if h.portrait then x+122 else h.w-114,top,180,58,true,21)
            toolbar(h,"")
        elseif g.class and g.class.done then endcard(h,g.class)
        elseif g.story and g.story.ending then
            label(h,"Sunset catnap",h.w/2,83,478,39,cream)
            if g.story.finished then
                button(h,"continue","Stay on campus",h.w/2,h.h-161,391,72,true,25)
                button(h,"home","Main menu",h.w/2,h.h-74,391,64,false,21)
            end
        else
            pointer(h,g)
            nav(h,g)
            stamp(h)
        end
    else guide(h,g) end
    for i=#h.active,h.slot+1,-1 do
        h.active[i].obj:SetActive(false)
        h.active[i]=nil
    end
    if h.restack then
        for _,v in ipairs(h.active) do v.obj.transform:SetAsLastSibling() end
        h.restack=false
    end
end
