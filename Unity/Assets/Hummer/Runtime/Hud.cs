using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        // Keep only the last value of each visible counter or cue. A long
        // session or a very high coin count must not grow a string table.
        struct Caption<T> where T:System.IEquatable<T>
        {
            T previous;
            string text;
            public string Get(T key,System.Func<T,string> format)
            {
                if(text==null||!key.Equals(previous))
                {
                    text=format(key);
                    previous=key;
                }
                return text;
            }
        }
        Caption<(int count,int seconds)> classClock;
        Caption<(string title,int metres,int side)> waypoint;
        Caption<(string title,bool touch)> correction, turnCue, entryCue;
        Caption<string> jumpThen, queuedCue, landingCue, jumpKey, photoKey;
        Caption<int> invitationCount, wingCount, coinCount;
        Caption<(int count,int best)> pauseRecord;
        Caption<string> pauseOutfit;
        readonly Caption<int>[] statValues=new Caption<int>[4];

        string StatText(int column,int value)=>statValues[column].Get(value,static n=>n.ToString());
        string ClockText(int count,float elapsed)=>classClock.Get((count,Mathf.CeilToInt(Mathf.Max(0,45-elapsed))),
            static k=>k.count+" / 8    Late      0:"+k.seconds.ToString("00"));
        string MarkerText(string title,float metres,int side)=>waypoint.Get((title,Mathf.RoundToInt(metres),side),
            static k=>(k.side<0?"<   ":"")+(k.title==""?"":k.title+"   ")+k.metres+" m"+(k.side>0?"   >":""));

        string KeyHint(string id,bool keyboard=true)
        {
            if(id=="jump")return keyboard?"Space   Jump":"Jump";
            foreach(var m in moves)if(m.id==id)return keyboard?m.keyboard:m.label;
            return "";
        }

        void ClassGuide(ref string hint,ref string msg)
        {
            if(!round.Started)
            {
                msg="Jump in front of them. Hummer knows the rest.";
                hint="Jump here";
                return;
            }
            if(!round.HasTarget)return;
            if(Framing)
            {
                msg="";
                hint=pose=="roll"?"He’s settling…":"Wait for it…";
                return;
            }
            if(round.Opening && (round.Request=="jump" || CanQueuePose))
            {
                hint=CanQueuePose?"Here he comes…":"Jump here";
                return;
            }
            string next=KeyHint(round.Upcoming,!touch);
            if(round.Holding)return;
            if(round.Correcting)
                msg=correction.Get((next,touch),static k=>(k.touch?"Tap ":"Try ")+k.title+" for this one.");
            if(round.Request=="jump")
            {
                hint=jumpThen.Get(next,static move=>"Jump then "+move);
                // The landing check uses reach, not which way Hummer faces.
                // Stop sending players back towards someone already in range.
                var seen=eye.WorldToViewportPoint(round.Target+Vector3.up*1.6f);
                if(round.InReach && !round.Correcting && (seen.z<=0 || seen.x<.05f || seen.x>.95f))
                    msg="You’re close enough. Jump here.";
            }
            else if(round.Request==""&&!motor.Jumping&&round.Approaching)
            {
                // Once a pair is out to the side or behind, pushing up
                // indefinitely runs away from them. Point back into the lane.
                Vector3 delta=round.Target-player.position;
                float turn=Mathf.DeltaAngle(bearing+manualOffset,Mathf.Atan2(delta.x,delta.z)*Mathf.Rad2Deg);
                if(Mathf.Abs(turn)>119)hint=touch?"Pull back to the pair":"S   Back to the pair";
                else if(turn>29)hint=touch?"Move right to the pair":"D   Move right to the pair";
                else if(turn< -29)hint=touch?"Move left to the pair":"A   Move left to the pair";
                else if(delta.sqrMagnitude>8.5f*8.5f)
                    hint=touch?"Push up to the next pair":"Shift + W   Run to the pair";
                else hint=touch?"Move closer":"W   Move closer";
                // The first sit was automatic. Give the second pair one
                // clear instruction before introducing optional flying shots.
                if(round.Count==2 && round.Upcoming=="roll" && Mathf.Abs(turn)<=29 &&
                   round.Elapsed-photoAt>=1.78f)
                    msg=touch?"Jump near them, then tap Lounge.":"Jump near them, then press R to lounge.";
                else if(round.Count>=4&&Mathf.Abs(turn)<=25&&motor.Speed>.36f && delta.magnitude<=11f &&
                   !round.Correcting && round.Elapsed-photoAt>.75f)
                    msg=touch?"Flying shot? Hold Jump at 4 m":"Flying shot? Hold Space at 4 m";
            }
            else if(motor.Jumping&&!round.InReach)
                hint="Land near the pair";
        }

        void ClassHint(Rect cue,string hint,float size)
        {
            // A gold label asks for movement. Full gold buttons remain
            // reserved for actions that can be pressed in this position.
            bool move=round.Count>0 && round.Approaching && !motor.Jumping;
            Fill(cue,Deep,13);
            Label(cue,hint,size,move?Gold:Milk,display);
        }

        void PoseFeedback(Rect cue)
        {
            if(round.Holding)
            {
                var bar=R(cue.x+14,cue.yMax-8,cue.width-28,3);
                Fill(bar,new Color(1,1,1,.24f),1);
                bar.width*=round.Progress;
                Fill(bar,Gold,1);
            }
            else if(round.Correcting)
            {
                float pulse=reduced?1:.74f+.26f*Mathf.Cos(12*time);
                Fill(R(cue.center.x-36,cue.yMax-8,72,3),new Color(Rust.r,Rust.g,Rust.b,pulse),1);
            }
        }

        void ControlButton(Rect box,string caption,bool gold,float font,PadCommand command,string move=null)
        {
            if(!touch)
            {
                if(Button(box,caption,gold,font))TakeCommand(command,move);
                return;
            }
            // Both rows, the contextual action and a door may be visible at once.
            padTargets??=new PadTarget[moves.Length+4];
            padTargets[padCount++]=new PadTarget{box=box,command=command,move=move};
            DrawButton(box,caption,gold,font);
        }

        void MoveButton(Rect box,string move,string caption,bool gold,float font,bool pad=false)
        {
            if(move!="jump")
            {
                ControlButton(box,caption,gold,font,PadCommand.Move,move);
                return;
            }
            // ReadControls handles the down and up edges, even with a second
            // finger on the stick. GUI.Button would only fire on release.
            if(pad)jumpPad=box;else jumpCue=box;
            if(held&&motor.Phase=="gather"&&motor.PhaseAge>.20f)
                caption=box.width<110?"Release":touch?"Release to leap":"Release Space to leap";
            Chip(box,caption,font,gold||held);
        }

        // Keep action names in stable reach. The upper four, nearest
        // the right thumb, stay together at the right in landscape.
        static readonly string[] PadOrder={"roll","purr","meow","pounce","loaf","stretch","groom","sit","nap"};
        Move[] padMoves;

        void DrawMoves(string focus)
        {
            if(padMoves==null)
            {
                padMoves=new Move[PadOrder.Length];
                foreach(var action in moves)
                {
                    int i=System.Array.IndexOf(PadOrder,action.id);
                    if(i>=0)padMoves[i]=action;
                }
            }
            padTargets??=new PadTarget[moves.Length+4];
            bool wide=WideMoves;
            float x=wide?Left+150:Left-5;
            float to=wide?Width-Right-114:Width-Right+5;
            float unit=wide?55:50;
            float top=Height-Bottom-(wide?unit:2*unit);
            var tray=R(x,top,to-x,Height-Bottom-top);
            Fill(tray,Deep,15);
            var line=new Color(1,.94f,.79f,.25f);
            if(!wide)Fill(R(x+9,top+unit-.5f,tray.width-18,1),line,0);
            for(int i=0;i<padMoves.Length;i++)
            {
                Move a=padMoves[i];
                if(a==null)continue;
                bool second=!wide && i>=4;
                int count=wide?9:second?5:4;
                int slot=wide?(i+5)%9:second?i-4:i;
                float cell=tray.width/count;
                Rect box=R(x+cell*slot,top+(second?unit:0),cell,unit);
                padTargets[padCount++]=new PadTarget{box=box,command=PadCommand.Move,move=a.id};
                if(slot>0)Fill(R(box.x-.5f,box.y+12,1,unit-24),line,0);
                bool lit=focus==a.id;
                if(lit)Fill(R(box.x+3,box.y+3,cell-6,unit-6),Gold,11);
                Label(box,a.label,Mathf.Clamp(cell*.22f,13,16),lit?Ink:Milk,display);
            }
        }

        void Dashboard()
        {
            padCount=0;
            jumpCue=jumpPad=goalCue=goalHeader=default;
            float w=Width,h=Height,x=Left,y=Top,right=w-Right;
            bool late=round!=null;
            if(walk?.Ending==true)return;
            if(Button(R(right-77,y,77,42),"Pause",false,15))Open(Panel.Pause);
            float floor=touch?PadFloor:h;
            string wanted=late?ClassPrompt:walk.SuggestedMove;
            string hint=late?round.Hint:walk.Hint;
            // A suggested hunt never overrides a pose the player chose.
            // Leave the touch shortcuts reachable so they can pounce again.
            bool chosePose=!late && walk.OnRounds && !auto && pose!="" && pose!="pounce";
            if(!late && walk.OnRounds)
            {
                wanted=walk.LeafClose?"pounce":walk.NapReady?"nap":"";
                hint=chosePose?"":walk.LeafHint(touch);
            }
            bool leading=!late && hint=="" && wanted=="" && walk.RouteHint!="";
            string msg=late?round.Message:walk.Message;
            if(late)
            {
                float age=round.Count==0?5:round.Elapsed-photoAt;
                if(!reduced&&age>=0&&age<.31f&&Event.current.type==EventType.Repaint)
                {
                    // Expose only the edges. The clock, lens and paw contacts keep moving.
                    float gain=Mathf.Min(.6f+age/.08f,(.31f-age)/.26f);
                    float step=Mathf.Min(w,h)*.009f;
                    for(int i=0;i<8;i++)
                    {
                        float edge=i*step;
                        var tint=new Color(1,.95f,.79f,.35f*gain*(1-i/8f));
                        Fill(R(edge,edge,w-2*edge,step),tint);
                        Fill(R(edge,h-edge-step,w-2*edge,step),tint);
                        Fill(R(edge,edge+step,step,h-2*(edge+step)),tint);
                        Fill(R(w-edge-step,edge+step,step,h-2*(edge+step)),tint);
                    }
                }
                ShowPrint(age);
                ClassGuide(ref hint,ref msg);
                if(Framing || (CanQueuePose && round.Opening))wanted="";
                else if(CanQueuePose)
                {
                    hint=Queued?queuedCue.Get(KeyHint(landingPose,false),static move=>move+" queued"):
                        landingCue.Get(KeyHint(wanted,!touch),static move=>move+" on landing");
                }
                Chip(R(x,y,Slim?183:240,48),ClockText(round.Count,round.Elapsed),20);
                if(!Slim&&Button(R(right-157,y,72,42),sound.Muted?"Unmute":"Mute",false,14))ToggleAudio();
            }
            else
            {
                float span=Slim?194:248;
                string task=motor.InRoom?walk.Area:walk.OnRounds?walk.PatchName:walk.FreeRoam&&!walk.HasTarget?
                    wingCount.Get(walk.Butterflies,static n=>n+" / 30 butterflies"):walk.Objective;
                if(time<7&&!walk.OnRounds&&!motor.InRoom&&walk.DoorSlug==""&&string.IsNullOrEmpty(hint))
                {
                    if(walk.FreeRoam&&!walk.HasTarget)hint="Find butterflies. Earn coins for bandanas.";
                    else if(!walk.FreeRoam&&walk.TargetType=="cat" && walk.Friends==0)hint=touch?"Walk up to Chai, then meow.":"Walk up to Chai. Press E to meow.";
                }
                bool guide=walk.Guiding||walk.LeafClose;
                var taskBounds=R(x,y,span,58);
                if(guide)goalHeader=taskBounds;
                if(Button(taskBounds,""))
                {
                    if(guide)FaceGoal();
                    else Open(walk.OnRounds?Panel.Trails:Panel.Journal);
                }
                string mission=walk.Friends<5?invitationCount.Get(walk.Friends,static n=>"INVITE 5 CATS     "+n+" / 5"):"SUNSET CATNAP";
                Label(R(x+14,y+3,span-25,20),walk.OnRounds?LeafCaption():walk.FreeRoam?"FREE ROAM":mission,13,Gold,display,TextAnchor.MiddleLeft);
                Head(R(x+14,y+24,span-(guide?54:26),34),task,22,Milk);
                if(guide)
                {
                    Fill(R(x+span-35,y+18,25,25),new Color(1,.94f,.79f,.18f),7);
                    Label(R(x+span-35,y+18,25,25),touch?"›":"X",touch?20:14,Gold,display);
                }
                if(Button(R(x,y+65,75,39),touch?"Map":"Map   M",false,15))Open(Panel.Journal);
                if(walk.FreeRoam&&!motor.InRoom)
                {
                    if(Button(R(x+82,y+65,span-82,39),TrailButton(),false,14))Open(Panel.Trails);
                }
                else Chip(R(x+82,y+65,105,39),coinCount.Get(walk.Coins,static n=>n+" coins"),15);
                if(Button(R(right-77,y+50,77,40),touch?"Photo":"Photo   V",false,15))ShowPhoto(true);
                string change=walk.FreeRoam?(touch?"Adventure":"Adventure   O"):(touch?"Free roam":"Free roam   O");
                if(!Slim&&Button(R(right-213,y,128,42),change,walk.FreeRoam,15))walk.FreeRoam=!walk.FreeRoam;
                if(walk.Score.Length>0)
                {
                    // Give the calculation its own line, with a live six-second clock.
                    float wide=Mathf.Min(right-x,Mathf.Clamp(walk.Score.Length*6+28,180,314));
                    float start=right-wide, bank=y+(motor.InRoom?141:110);
                    Fill(R(start,bank,wide,46),Gold,13);
                    Label(R(start+12,bank,wide-24,walk.Combo>0?40:46),walk.Score,15,Ink,display);
                    if(walk.Combo>0)
                    {
                        Fill(R(start+12,bank+40,wide-24,3),Milk,2);
                        Fill(R(start+12,bank+40,(wide-24)*walk.Remaining,3),Rust,2);
                    }
                }
                // Keep the prominent prompt at the threshold. A compact exit
                // remains reachable on touch even at the back of the stacks.
                if(motor.InRoom&&Vector3.Distance(player.position,motor.RoomExit)>3.6f)
                {
                    ControlButton(R(right-77,y+98,77,37),touch?"Exit":"Exit   B",false,15,PadCommand.Door);
                }
                else if(!string.IsNullOrEmpty(walk.DoorSlug)||motor.InRoom)
                {
                    bool exit=motor.InRoom;
                    float dw=Mathf.Min(w-x-Right,touch?222:290);
                    string title=exit?(touch?"Return to campus":"[B]    Return to campus"):
                        entryCue.Get((walk.DoorName,touch),static k=>(k.touch?"Enter ":"[B]    Enter ")+k.title);
                    float doorY=touch?y+(walk.Score.Length>0 && right-x<865?164:112):floor-147;
                    ControlButton(R((x+right-dw)*.5f,doorY,dw,43),title,true,16,PadCommand.Door);
                }
            }
            float middle=x+(Slim?183:240)+12;
            float noteWidth=right-(Slim?77:157)-12-middle;
            float messageY=late?(noteWidth<350?y+56:y):(right-x<930?y+(motor.InRoom?(walk.Score.Length>0?195:143):walk.Score.Length>0?162:112):y);
            // A landscape phone has space between the objective and
            // Pause. Centre the prompt there rather than over the cat.
            float noteLeft=x+260,noteRight=right-225;
            bool topHint=touch && !late && noteRight-noteLeft>=300;
            if(topHint)messageY=y;
            bool huntTip=touch && !late && walk.OnRounds && !motor.Jumping &&
                !motor.InRoom && walk.DoorSlug=="" && !string.IsNullOrEmpty(hint);
            if(touch && !topHint && !late && (motor.InRoom || walk.DoorSlug!=""))
                messageY=Mathf.Max(messageY,y+(walk.Score.Length>0?214:164));
            Rect HintBox(string text)=>HuntHint(topHint?noteLeft:x,topHint?noteRight:right,messageY,text.Length);
            Rect tip=huntTip?HintBox(hint):default;
            if(!late && walk.LeafClose && !walk.LeafPinned && !motor.Jumping)
            {
                Vector3 screen=eye.WorldToScreenPoint(walk.LeafPoint);
                float pos=screen.x/Scale;
                if(screen.z<=0 || pos<32 || pos>w-32 || screen.y<0)
                {
                    bool left=screen.z>0 ? pos<w*.5f : pos>w*.5f;
                    goalCue=R(left?x:right-92,h*.43f,92,42);
                    Chip(goalCue,left?"<   Leaf":"Leaf   >",16,true);
                }
            }
            bool mark=late?round.HasTarget&&(round.Count==0||round.Elapsed-photoAt>=.62f||wanted!=""&&wanted!="jump"):walk.Guiding;
            if(mark)
            {
                Vector3 dest=late?round.Target:walk.GuideTurn;
                Vector3 centre=eye.WorldToScreenPoint(dest+Vector3.up*(late?2.94f:.86f));
                float m=Vector3.Distance(player.position,late?round.Target:walk.RoutePoint)*.6f;
                float pos=centre.x/Scale;
                if(centre.z<0)pos=pos>Width*.5f?0:w;
                bool preview=late&&round.Count>0&&round.Upcoming!="";
                float mw=late?(preview?144:82):Mathf.Clamp(92+walk.GuideName.Length*8,148,Mathf.Min(254,right-x));
                bool offLeft=pos<x, offRight=pos>right;
                if(leading)
                {
                    // The existing marker is also a button. Teach one turn,
                    // then name the place as soon as its route is in view.
                    hint=(offLeft || offRight || centre.z<=0)
                        ? turnCue.Get((walk.GuideName,touch),static k=>k.touch?"Tap "+k.title+" to turn":"X   Turn toward "+k.title)
                        : walk.RouteHint;
                }
                // Keep the direction visible until the jump cue can replace
                // it. A close pair can also be just behind the portrait lens.
                if(late ? !round.InReach && ((round.Started&&round.Approaching)||m>3.6f||centre.z<=0||offLeft||offRight) : m>1.45f)
                {
                    float left=Mathf.Clamp(pos-mw/2,x,right-mw);
                    // A waypoint can sweep through either top HUD stack, even
                    // on desktop. Measure its whole width against both stacks.
                    float minY=y+(late?57:68);
                    if(!late)
                    {
                        if(left<x+(walk.FreeRoam&&!Slim?248:195))minY=y+112;
                        if(left+mw>right-85)minY=Mathf.Max(minY,y+98);
                        if(walk.Score.Length>0)minY=Mathf.Max(minY,y+164);
                    }
                    if(touch&&!late&&walk.DoorSlug!="")minY=Mathf.Max(minY,y+(walk.Score.Length>0 && right-x<865?218:165));
                    if(huntTip || !string.IsNullOrEmpty(msg) || (touch && !late && !string.IsNullOrEmpty(hint)))minY=Mathf.Max(minY,messageY+50);
                    // Keep the touch target above the thumbs and the door prompt.
                    float reserve=touch?late?198:162:180;
                    // Keep the marker above the residents. From the entrance
                    // the whole sunset gathering fits behind one label.
                    bool residents=!late && !walk.OnRounds && (walk.TargetType=="cat" || walk.TargetType=="stage");
                    float lift=(late||residents) && centre.z>0 && !offLeft && !offRight ? 44 : 0;
                    float baseY=Mathf.Clamp(h-centre.y/Scale-lift,minY,Mathf.Max(minY,floor-reserve));
                    // Give the moving waypoint room for a thumb as well as
                    // the visible label. Keep the whole hit target clear.
                    var bounds=R(left,baseY,mw,touch?42:34);
                    // Prioritize Hummer's silhouette over a central guide while
                    // he leaps. Edge arrows remain usable throughout the jump.
                    bool crossing=motor.Jumping&&bounds.x<w*.65f&&bounds.xMax>w*.35f;
                    if(!crossing&&bounds.yMax<floor-93)
                    {
                        if(!photo)goalCue=touch?Rect.MinMaxRect(bounds.xMin-6,bounds.yMin-4,bounds.xMax+6,bounds.yMax+6):bounds;
                        string title=late?(preview?KeyHint(round.Upcoming,false):""):walk.GuideName;
                        Chip(bounds,MarkerText(title,m,offLeft?-1:offRight?1:0),14);
                    }
                }
            }
            if(!string.IsNullOrEmpty(msg))
            {
                if(late&&noteWidth>=350)
                {
                    float wide=Mathf.Min(noteWidth,38+msg.Length*9);
                    Chip(R(Mathf.Clamp((w-wide)*.5f,middle,middle+noteWidth-wide),y,wide,42),msg,16);
                }
                else if(topHint)Chip(HintBox(msg),msg,16);
                else Notice(msg,messageY);
            }
            bool prompt=!string.IsNullOrEmpty(wanted);
            if(touch)
            {
                float r=PadRadius;
                var at=steeringFinger<0?Pad:stickCenter;
                Fill(R(at.x-r,at.y-r,r*2,r*2),new Color(.055f,.165f,.174f,.63f),r);
                Fill(R(at.x-r*.42f+stick.x*r*.64f,at.y-r*.42f-stick.y*r*.64f,r*.84f,r*.84f),Gold,r*.42f);
                // Jump never changes sides or moves as a request arrives.
                // A second finger can perform any pose while steering.
                var leap=R(right-101,floor-93,101,66);
                bool jumpNow=wanted=="jump";
                if(late && !jumpNow)
                {
                    float span=Mathf.Min(214,(right-x)*.38f);
                    var cue=R(right-span,floor-155,span,54);
                    if(!prompt)ClassHint(cue,hint,16);
                    else MoveButton(cue,wanted,hint,true,18);
                    PoseFeedback(cue);
                }
                MoveButton(leap,"jump",late && jumpNow?hint:"Jump",jumpNow,17,true);
                // The highlighted action is itself the shortcut. Don't show
                // the same pounce twice or sit a cue on top of his feet.
                bool ready=prompt && !late && !jumpNow && (!walk.LeafClose || walk.LinedUp);
                DrawMoves(!auto && pose!="" ? pose : ready ? wanted : "");
                if(huntTip)
                {
                    if(string.IsNullOrEmpty(msg))Chip(tip,hint,16);
                }
                else if(!late&&!motor.Jumping&&!motor.InRoom&&walk.DoorSlug==""&&
                        !string.IsNullOrEmpty(hint)&&string.IsNullOrEmpty(msg))Chip(HintBox(hint),hint,16);
            }
            else if(late)
            {
                float ww=Mathf.Min(right-x,264);
                var cue=R((x+right-ww)*.5f,h-76,ww,52);
                if(cue.x>x+246)Chip(R(x,h-71,238,46),"WASD   Move     Shift   Run",16);
                if(cue.xMax+180<right)Chip(R(right-172,h-71,172,46),"Drag to look",16);
                if(!prompt)ClassHint(cue,hint,18);
                else MoveButton(cue,wanted,CanQueuePose?hint:wanted=="jump"?
                    jumpKey.Get(hint,static text=>"Space    "+text):
                    photoKey.Get(KeyHint(wanted),static move=>move+" for the photo"),true,19);
                PoseFeedback(cue);
            }
            else
            {
                float unit=Mathf.Min(91,(w-2*x)/9);
                float baseX=w/2-unit*4.5f;
                for(int i=0;i<moves.Length;i++)
                {
                    var a=moves[i];
                    string label=names||unit<52?a.key:unit<88?a.stacked:a.keyboard;
                    bool active=chosePose?pose==a.id:prompt?a.id==wanted && (!walk.LeafClose || walk.LinedUp):
                        !leading&&!auto&&pose==a.id;
                    if(Button(R(baseX+unit*i,h-66,unit-4,45),label,active,14))Act(a.id);
                }
                if(!motor.Jumping&&!motor.InRoom&&walk.DoorSlug==""&&!walk.LeafPinned&&!chosePose)
                    Notice(!string.IsNullOrEmpty(hint)?hint:"WASD   Move     Shift   Run     Space   Hop   /   Hold to leap",h-120);
            }
        }

        void Darkroom()
        {
            float w=Width,h=Height;
            // Behind the card the camera has already returned to its screen
            // aspect. Mask that second crop of the class photograph.
            if(panel==Panel.End){Fill(R(0,0,w,h),Ink);EndPage();return;}
            Fill(R(0,0,w,h),new Color(.025f,.084f,.097f,panel==Panel.Rules?.94f:.82f));
            if(panel==Panel.Journal){JournalPage();return;}
            if(panel==Panel.Trails){TrailPage();return;}
            if(panel==Panel.License)
            {
                var rect=R(Left,Top+57,w-2*Left,h-2*Top-62);
                if(Button(R(Left,Top,96,43),"Back"))Back();
                LoadNotices();
                int previous=noticePage;
                if(noticePage>0&&Button(R(w-Left-189,Top,49,43),"<"))noticePage--;
                if(noticePage<noticePages.Length-1&&Button(R(w-Left-49,Top,49,43),">"))noticePage++;
                if(previous!=noticePage)licensePosition=Vector2.zero;
                if(licenseStyle==null)
                {
                    licenseStyle=new GUIStyle(GUI.skin.label){wordWrap=true,richText=false,font=reading,fontSize=16};
                    licenseStyle.normal.textColor=Milk;
                }
                if(shownPage!=noticePage||licenseWidth!=rect.width)
                {
                    shownPage=noticePage;
                    licenseWidth=rect.width;
                    pageNumber=$"{noticePage+1} / {noticePages.Length}";
                    licenseText.text=noticePages[noticePage];
                    licenseHeight=licenseStyle.CalcHeight(licenseText,rect.width-21);
                }
                Label(R(w-Left-138,Top,87,43),pageNumber,16,Milk,display);
                licensePosition=GUI.BeginScrollView(rect,licensePosition,R(0,0,rect.width-20,licenseHeight+26));
                GUI.Label(R(0,0,rect.width-21,licenseHeight+12),licenseText,licenseStyle);
                GUI.EndScrollView();
                return;
            }
            bool records=panel==Panel.Pause&&walk!=null;
            bool spread=touch && records && h<615 && w-Left-Right>=720;
            float width=Mathf.Min(w-2*Mathf.Max(Left,Right),spread?820:457);
            float height=Mathf.Min(records?640:564,h-2*Mathf.Max(Top,Bottom));
            float x=(w-width)/2,y=(h-height)/2;
            Fill(R(x,y,width,height),Milk,22);
            float inset=records&&width<370?12:24;
            x+=inset; width-=inset*2;
            string title=panel==Panel.Settings?"Settings":panel==Panel.Rules?"How to play":panel==Panel.Again?"Start over?":"Take a breather";
            bool compact=records&&height<558;
            bool warning=records&&walk.SessionOnly;
            float header=compact?57:82;
            Head(R(x,y+(compact?3:15),width,warning?header*.56f:header*.75f),title,compact?29:37,Ink);
            if(warning)Label(R(x,y+header-20,width,18),"Saving is unavailable on this device.",13,Rust,reading,TextAnchor.MiddleLeft);
            float step=(height-header-(compact?10:21))/(spread?6:records?9.5f:8);
            y+=header;
            float actions=spread?width*.433f:width;
            Rect Row(int i,int n=1)=>R(x,y+step*i,actions,n*step-7);
            if(panel==Panel.Rules)
            {
                void Guide(int index,string mode,string first,string next,string tip)
                {
                    var block=Row(index,2);
                    float line=block.height/4;
                    Label(R(x,block.y,width,line),mode,Mathf.Min(18,line*.76f),Rust,display,TextAnchor.MiddleLeft);
                    Label(R(x,block.y+line,width,line),first,16,Ink,reading,TextAnchor.MiddleLeft);
                    Label(R(x,block.y+2*line,width,line),next,16,Ink,reading,TextAnchor.MiddleLeft);
                    Label(R(x,block.y+3*line,width,line),tip,16,Ink,reading,TextAnchor.MiddleLeft);
                }
                Guide(0,"Late to class   ·   8 students in 45 seconds",
                    "Jump by the first pair. Hummer poses.",
                    touch?"Next, jump and tap the gold pose.":"Next, jump and press R to Lounge.",
                    touch?"Hold Jump and release to leap.":"X also uses the gold action.");
                Guide(2,"Adventure   ·   Sunset catnap",
                    "Follow the pawprints. Invite five cats.",
                    touch?"Tap a marker to turn. Tap a door to enter.":"X   Face the next turn.    B   Use a door.",
                    touch?"Tap the gold move to invite a cat.":"Q   Show move names or just the keys.");
                Guide(4,"Free roam   ·   No timer",
                    touch?"Tap Pounce to pin a leaf.":"F   Pounce to pin a leaf.",
                    "Three pins mark a patch. Nap after three.",
                    touch?"Tap Trails to pick a route or practise.":"N   Trails, shortcuts and practice.");
                var keys=Row(6);
                Label(R(x,keys.y,width,step*.46f),touch?"Steer with your left thumb. Drag to look.":"WASD   Move    Shift   Run    Space   Jump",16,Ink,display);
                Label(R(x,keys.y+step*.46f,width,step*.46f),touch?"Tap to hop. Hold, then release to leap.":"Drag to look    M   Map    O   Switch modes",16,Ink,display);
                if(Button(Row(7),"Back",true))Back();
            }
            else if(panel==Panel.Settings)
            {
                if(Button(Row(0),sound.Muted?"Sound off":"Sound on"))ToggleAudio();
                if(Button(Row(1),reduced?"Reduced motion":"Full camera motion")){reduced=!reduced;SaveSetting("campus.reduced",reduced);}
                var settings=Row(2);
                settings.width=(settings.width-8)/2;
                if(Button(settings,names?"Move names":"Keys only",false,15))ToggleNames();
                settings.x+=settings.width+8;
                if(Button(settings,showPads?"Touch pads on":"Touch pads auto",false,15))
                {
                    showPads=!showPads;
                    touch=showPads||CompactRenderer||Input.touchCount>0;
                    SaveSetting("campus.pads",showPads);
                }
                if(!portal&&Button(Row(3),Screen.fullScreen?"Windowed":"Full screen"))Screen.fullScreen=!Screen.fullScreen;
                if(Button(Row(portal?3:4),"Credits and licenses",false,16,true))Open(Panel.License);
                if(indiaSupport.Length>0)
                {
                    if(Button(Row(5),supportButton,false,16,true))CopyValue(indiaSupport);
                    Label(Row(6),GameCredit+"   ·   Unofficial fan game",15,Ink,reading,TextAnchor.MiddleCenter,true);
                }
                else Label(Row(portal?4:5,portal?3:2),GameCredit+"\nUnofficial fan game set at Ashoka University",16,Ink,reading,TextAnchor.MiddleCenter,true);
                if(Button(Row(7),"Back",true))Back();
            }
            else if(panel==Panel.Again)
            {
                Label(Row(0,3),"Starting a new adventure replaces the saved walk, trails, coins and invitations on this device. Your class record stays.",18,Ink,reading,TextAnchor.MiddleLeft,true);
                if(Button(Row(4),"Keep this walk",true))Back();
                if(Button(Row(5),"New adventure"))Enter(Place.Adventure,true);
            }
            else
            {
                if(Button(Row(0),"Resume",true,20))Open(Panel.None);
                if(round!=null)
                {
                    if(Button(Row(1),"Restart the 45 seconds"))Enter(Place.Class);
                    Label(Row(2,2),pauseRecord.Get((round.Count,PlayerPrefs.GetInt(CountKey,0)),
                        static k=>k.count+" of 8 students   ·   Best "+k.best),19,Ink,display);
                }
                else
                {
                    if(Button(Row(1),"Field journal"))Open(Panel.Journal);
                    if(Button(Row(2),walk.FreeRoam?"Return to Adventure":"Free roam"))walk.FreeRoam=!walk.FreeRoam;
                    if(Button(Row(3),"New adventure",false,16,true))Open(Panel.Again);
                }
                if(Button(Row(4),"Settings",false,16,true))Open(Panel.Settings);
                if(Button(Row(5),"Home",false,16,true))Enter(Place.Home);
                if(walk!=null)
                {
                    if(spread)
                    {
                        Fill(R(x+actions+12,y+2,1,height-header-26),new Color(.67f,.43f,.24f,.32f));
                        x+=actions+26;
                        width-=actions+26;
                    }
                    var stats=Row(spread?0:6);
                    void Stat(int column,int value,string name)
                    {
                        int columns=spread?2:4;
                        float cell=width/columns,at=x+cell*(column%columns);
                        float top=stats.y+column/columns*step;
                        Label(R(at,top,cell,stats.height*.56f),StatText(column,value),Mathf.Min(spread?24:19,stats.height*.42f),Rust,display);
                        Label(R(at,top+stats.height*.56f,cell,stats.height*.44f),name,Mathf.Min(spread?16:13,stats.height*.33f),Ink,display);
                    }
                    Stat(0,walk.Coins,"Meowcoins");
                    Stat(1,walk.Best,"Best chain");
                    Stat(2,walk.Longest,"Most moves");
                    Stat(3,walk.Combos,walk.Combos==1?"Combo":"Combos");
                    float outfit=spread?Row(2).y+step*.5f:Row(7).y;
                    Label(R(x,outfit,width,step*.44f),pauseOutfit.Get(walk.BandanaName,
                        static name=>"Bandanas   ·   "+(name==""?"Off":name)),14,Rust,display);
                    Bandanas(R(x,outfit+step*.5f,width,step-7));
                    float last=spread?Row(5).y:Row(8).y+step*.5f;
                    if(Button(R(x,last,width*.55f,step-7),"My card",true))SaveCard();
                    Label(R(x+width*.55f,last,width*.45f,step-7),GameCredit,13,Ink,display);
                }
                else Label(Row(6,2),GameCredit,16,Ink,reading,TextAnchor.MiddleCenter,true);
            }
        }

        // The same open journal can cross the map breakpoint on rotation.
        bool ShowChart(float span)
        {
            if(panel!=Panel.Journal||span<833)
            {
                CloseChart();
                return false;
            }
            if(!chart)chart=Plate("Journal");
            return true;
        }

        int journalCategory=-1, journalPage, journalSize;
        readonly (string label,bool done)[] journalRows=new (string,bool)[6];
        Caption<(int cats,int wings,int perches,bool compact)> journalTotals;
        Caption<(int coins,string name)> journalOutfit;
        static readonly string[] Prices=System.Array.ConvertAll(AdventureSave.Costs,cost=>cost.ToString());

        void JournalPage()
        {
            float w=Width,h=Height,span=Mathf.Min(w-2*Left,1190),height=Mathf.Min(h-2*Top,773);
            float x=(w-span)/2,y=(h-height)/2,baseX=x;
            Fill(R(x,y,span,height),Milk,21);
            if(ShowChart(span))
            {
                float mapWidth=Mathf.Min((height-44)*174/250,(span-400)*.83f);
                float mh=mapWidth*250/174;
                var bounds=R(x+21,y+(height-mh)*.5f,mapWidth,mh);
                Picture(bounds,chart,false);
                Vector2 MapPoint(float wx,float wz) => new Vector2(
                    bounds.x+(-wx/2.78972f+87)*mapWidth/174,bounds.y+(wz/2.78972f+130)*mh/250);
                // Keep names attached to the data that positions each place.
                // Let the moving player and destination sit on top of the ink.
                foreach(var placeMark in AdventureData.Load().landmarks)
                {
                    string name=placeMark.name switch {
                        "Football Field"=>"Field","Sports Complex"=>"Sports","HDFC Library"=>"Library",
                        "Sunken Field"=>"Sunken","Amphitheatre"=>"Amphi","Dining Hall"=>"Mess",
                        "Residence Hall 2"=>"RH 2","Dhaba"=>"Dhaba","Atrium"=>"Atrium",_=>null
                    };
                    if(name==null)continue;
                    var xy=MapPoint(placeMark.x,placeMark.z);
                    float size=Mathf.Clamp(mapWidth/30,11,14);
                    float tw=10+name.Length*size*.68f;
                    var plate=R(xy.x-tw*.5f,xy.y-size*.76f,tw,size*1.52f);
                    Fill(plate,Milk,6);
                    Label(plate,name,size,Ink);
                }
                void Mark(Vector3 point,Color c,float r)
                {
                    var xy=MapPoint(point.x,point.z);
                    float a=xy.x,b=xy.y;
                    Fill(R(a-r-2,b-r-2,r*2+4,r*2+4),Milk,r+2);
                    Fill(R(a-r,b-r,r*2,r*2),c,r);
                }
                if(walk.FreeRoam && !motor.InRoom)
                    for(int i=0;i<LeafRound.Count;i++)
                        if(walk.Rounds.Familiar(i)||walk.Patch==i)
                            Mark(LeafRound.Sites[i],walk.Rounds.Marked(i)?Pigment(0x177663):Gold,5);
                if(walk.Guiding)Mark(walk.RoutePoint,Rust,10);
                if(!motor.InRoom)Mark(player.position,Pigment(0x0788bf),9);
                x+=mapWidth+22;
            }
            float inset=span<370?12:21;
            x+=inset;span-=x-baseX+inset;
            Head(R(x,y+13,span-(touch?77:96),50),"Field journal",35,Ink);
            float closeWidth=touch?70:89;
            if(Button(R(x+span-closeWidth,y+15,closeWidth,40),touch?"Close":"Close   M",false,14))
            {
                Open(Panel.None);
                return;
            }
            for(int i=0;i<JournalTabs.Length;i++)
            {
                Rect tab=R(x+i*span/4,y+68,span/4-4,touch?46:40);
                DrawButton(tab,JournalTabs[i],i==category,15,true);
                if(touch)tab=Rect.MinMaxRect(tab.xMin-2,tab.yMin-4,tab.xMax+2,tab.yMax+1);
                if(Pressed(tab)){category=i;page=0;}
            }
            string type=Categories[category];
            int total=walk.EntryCount(type),per=height<580?4:6;
            float line=(height-255)/per;
            // The game is paused and choosing a destination closes the journal.
            bool refresh=journalCategory!=category||journalPage!=page||journalSize!=per;
            journalCategory=category; journalPage=page; journalSize=per;
            for(int n=0;n<per;n++)
            {
                int id=page*per+n;
                if(id>=total)break;
                bool chosen=walk.HasTarget && walk.TargetType==type && walk.TargetIndex==id;
                bool removable=chosen && type!="cat";
                if(refresh)
                {
                    string name=walk.Entry(type,id,out _,out bool done);
                    string hint=removable?"Untrack":done?"Done":chosen?"Tracking":type=="cat"&&walk.FreeRoam?"Adventure":"";
                    journalRows[n]=(hint==""?name:name+"   ·   "+hint,done);
                }
                var row=journalRows[n];
                if(Button(R(x,y+116+line*n,span,line-4),row.label,chosen,16,!chosen)&&(!row.done||type=="room"))
                {
                    if(removable)
                    {
                        if(walk.Track("",-1))Open(Panel.None);
                        return;
                    }
                    if(!walk.Track(type,id))continue;
                    if(motor.InRoom)Door(false,true);
                    Open(Panel.None);
                    FaceGoal();
                    return;
                }
            }
            float bottom=y+height-135;
            if(page>0&&Button(R(x,bottom,51,32),"<"))page--;
            if((page+1)*per<total&&Button(R(x+span-51,bottom,51,32),">"))page++;
            Label(R(x+54,bottom,span-108,32),journalTotals.Get((walk.Friends,walk.Butterflies,walk.Perches,span<410),static k=>{
                string space=k.compact?"   ":"   ·   ";
                return k.cats+"/5 cats"+space+k.wings+"/30 wings"+space+k.perches+"/6 perches";
            }),16,Ink,display);
            Label(R(x,bottom+35,span,29),journalOutfit.Get((walk.LifetimeCoins,walk.BandanaName),
                static k=>k.coins+" earned    ·    Bandana    "+(k.name==""?"Off":k.name)),15,Rust,display);
            Bandanas(R(x,bottom+70,span,41));
        }

        void Bandanas(Rect row)
        {
            float x=row.x,unit=(row.width-15)/6;
            for(int i=-2;i<=3;i++)
            {
                string text=i==-2?"Off":AdventureSave.Name(i);
                if(i>=0&&walk.LifetimeCoins<AdventureSave.Costs[i])text=Prices[i];
                // Short labels leave room for Peacock and Marigold on a small phone.
                float wide=unit*(i<0?.83f:i<2?.96f:1.21f);
                if(Button(R(x,row.y,wide,row.height),text,walk.Bandana==i,13,true))
                {
                    if(walk.SelectBandana(i))Outfit();
                    else Show(AdventureSave.Costs[i]+" coins to unlock");
                }
                x+=wide+3;
            }
        }
    }
}
