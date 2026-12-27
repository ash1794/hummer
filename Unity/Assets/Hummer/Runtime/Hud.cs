using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        string KeyHint(string id,bool keyboard=true)
        {
            if(id=="jump")return keyboard?"Space   Jump":"Jump";
            foreach(var m in moves)if(m.id==id)return keyboard?m.key+"   "+m.label:m.label;
            return "";
        }

        void ClassGuide(ref string hint,ref string msg)
        {
            if(!round.Started)
            {
                msg="Jump by the first pair, then sit for a photo.";
                hint="Jump here";
                return;
            }
            if(!round.HasTarget)return;
            Vector3 offset=round.Target-player.position;
            offset.y=0;
            bool ahead=offset.magnitude>5.45f;
            bool jumping=round.Request=="jump";
            if(jumping)hint=round.Count>0&&ahead?"Run and jump past":"Jump near them";
            if(round.Count==0||round.Count>2||motor.Jumping)return;
            // Leave live pose requests and student replies alone. Teach the
            // running shot on the way from the first pair to the next.
            bool approach=round.Request==""&&offset.magnitude>8.8f;
            if(approach)hint=touch?"Run to the next pair":"Shift    Run to the next pair";
            if((approach||jumping&&ahead)&&string.IsNullOrEmpty(msg))
                msg=touch?"Push the stick fully. Jump past them.":"Hold Shift. Jump past them for a midair photo.";
        }

        void Dashboard()
        {
            float w=Width,h=Height,x=Left,y=Top,right=w-Right;
            bool late=round!=null;
            if(walk?.Ending==true)return;
            if(Button(R(right-77,y,77,42),"Pause",false,15))Open(Panel.Pause);
            string wanted=late?round.Request:walk.SuggestedMove;
            string hint=late?round.Hint:walk.Hint;
            string msg=late?round.Message:walk.Message;
            if(late)
            {
                ClassGuide(ref hint,ref msg);
                string clock="0:"+Mathf.CeilToInt(Mathf.Max(0,45-round.Elapsed)).ToString("00");
                Chip(R(x,y,Slim?183:240,48),round.Count+" / 8    Late      "+clock,20);
                if(!Slim&&Button(R(right-157,y,72,42),sound.Muted?"Unmute":"Mute",false,14))ToggleAudio();
            }
            else
            {
                float span=Slim?194:248;
                string task=motor.InRoom?walk.Area:walk.FreeRoam&&!walk.HasTarget?walk.Butterflies+" / 30 butterflies":walk.Objective;
                if(time<7&&!motor.InRoom&&walk.DoorSlug==""&&string.IsNullOrEmpty(hint))
                {
                    if(walk.FreeRoam&&!walk.HasTarget)hint="Find butterflies. Earn coins for bandanas.";
                    else if(!walk.FreeRoam&&walk.TargetType=="cat")hint="Follow the pawprints. Try the gold move.";
                }
                if(Button(R(x,y,span,58),""))Open(Panel.Journal);
                string mission=walk.Friends<5?"INVITE 5 CATS     "+walk.Friends+" / 5":"SUNSET CATNAP";
                Label(R(x+14,y+3,span-25,20),walk.FreeRoam?"FREE ROAM":mission,13,Gold,display,TextAnchor.MiddleLeft);
                Head(R(x+14,y+24,span-26,34),task,22,Milk);
                if(Button(R(x,y+65,75,39),touch?"Map":"Map   M",false,15))Open(Panel.Journal);
                Chip(R(x+82,y+65,105,39),walk.Coins+" coins",15);
                if(Button(R(right-77,y+50,77,40),touch?"Photo":"Photo   V",false,15))ShowPhoto(true);
                string change=(walk.FreeRoam?"Adventure":"Free roam")+(touch?"":"   O");
                if(!Slim&&Button(R(right-213,y,128,42),change,walk.FreeRoam,15))walk.FreeRoam=!walk.FreeRoam;
                if(walk.Score.Length>0)Chip(R(right-190,y+99,190,41),walk.Score,16,true);
                if(!string.IsNullOrEmpty(walk.DoorSlug)||motor.InRoom)
                {
                    bool exit=motor.InRoom;
                    if(Button(R(w/2-108,h-(touch?205:147),216,43),exit?"Return to campus":"Enter "+walk.DoorName,true,16))Door();
                }
            }
            float middle=x+(Slim?183:240)+12;
            float noteWidth=right-(Slim?77:157)-12-middle;
            float messageY=late?(noteWidth<350?y+56:y):(right-x<930?y+112:y);
            bool mark=late?round.HasTarget:walk.HasTarget;
            if(mark)
            {
                Vector3 dest=late?round.Target:walk.Waypoint;
                Vector3 centre=eye.WorldToScreenPoint(dest+Vector3.up*(late?2.45f:.86f));
                float m=Vector3.Distance(player.position,late?round.Target:walk.Target)*.6f;
                float pos=centre.x/Scale;
                if(centre.z<0)pos=pos>Width*.5f?0:w;
                float mw=late?82:113;
                string arrow=pos<0?"<   ":pos>w?"   >":"";
                if(m>1.45f&&(!late||m>3.85f||centre.z<=0||pos<x||pos>right))
                {
                    float minY=late?y+57:Slim?y+132:y+78;
                    if(!string.IsNullOrEmpty(msg))minY=Mathf.Max(minY,messageY+50);
                    float baseY=Mathf.Clamp(h-centre.y/Scale,minY,h-180);
                    Chip(R(Mathf.Clamp(pos-mw/2,x,right-mw),baseY,mw,34),
                        (pos<0?arrow:"")+(late?"":"Paws   ")+Mathf.RoundToInt(m)+" m"+(pos>w?arrow:""),14);
                }
            }
            if(!string.IsNullOrEmpty(msg))
            {
                if(late&&noteWidth>=350)
                {
                    float wide=Mathf.Min(noteWidth,38+msg.Length*9);
                    Chip(R(Mathf.Clamp((w-wide)*.5f,middle,middle+noteWidth-wide),y,wide,42),msg,16);
                }
                else Notice(msg,messageY);
            }
            bool prompt=!string.IsNullOrEmpty(wanted);
            if(touch)
            {
                float r=PadRadius;
                var at=steeringFinger<0?Pad:stickCenter;
                Fill(R(at.x-r,at.y-r,r*2,r*2),new Color(.055f,.165f,.174f,.63f),r);
                Fill(R(at.x-r*.42f+stick.x*r*.64f,at.y-r*.42f-stick.y*r*.64f,r*.84f,r*.84f),Gold,r*.42f);
                if(late)
                {
                    float span=Mathf.Min(214,right-w*.46f);
                    float by=h-Bottom-64;
                    if(!expanded)
                    {
                        var cue=R(right-span,by-63,span,54);
                        if(!prompt)Chip(cue,hint,16);
                        else if(Button(cue,hint,true,18))Act(wanted);
                    }
                    if(Button(R(right-76,by,76,59),"Jump",false,17))Act("jump");
                    if(Button(R(right-161,by,78,59),expanded?"Close":"Moves",false,15))expanded=!expanded;
                }
                else
                {
                    float bx=right-98;
                    string primary=prompt?wanted:"meow";
                    if(Button(R(bx,h-100,98,64),KeyHint(primary,false),true,19))Act(primary);
                    string secondary=primary=="jump"?"meow":"jump";
                    if(Button(R(bx-80,h-87,74,50),KeyHint(secondary,false),false,15))Act(secondary);
                    if(Button(R(bx+8,h-161,90,49),expanded?"Close":"Moves",false,16))expanded=!expanded;
                }
                if(expanded)
                {
                    for(int i=0;i<moves.Length;i++)
                    {
                        Move a=moves[i];
                        if(Button(R(right-280+94*(i%3),h-318+50*(i/3),90,46),a.label,a.id==wanted,15))
                        {expanded=false;Act(a.id);}
                    }
                }
                else if(!late&&!string.IsNullOrEmpty(hint))Notice(hint,h-211);
            }
            else if(late)
            {
                float ww=Mathf.Min(right-x,264);
                var cue=R((x+right-ww)*.5f,h-76,ww,52);
                if(cue.x>x+246)Chip(R(x,h-71,238,46),"WASD   Move     Shift   Run",16);
                if(cue.xMax+180<right)Chip(R(right-172,h-71,172,46),"Drag to look",16);
                if(!prompt)Chip(cue,hint,18);
                else if(Button(cue,wanted=="jump"?"Space    "+hint:KeyHint(wanted)+" for the photo",true,19))Act(wanted);
            }
            else
            {
                float unit=Mathf.Min(91,(w-2*x)/9);
                float baseX=w/2-unit*4.5f;
                for(int i=0;i<moves.Length;i++)
                {
                    var a=moves[i];
                    if(Button(R(baseX+unit*i,h-66,unit-4,45),names||unit<60?a.key:KeyHint(a.id),a.id==wanted||pose==a.id,14))Act(a.id);
                }
                if(!string.IsNullOrEmpty(hint))Notice(hint,h-120);
                else if(!motor.InRoom&&string.IsNullOrEmpty(walk.DoorSlug))Notice("WASD   Move     Shift   Run     Space   Jump     Drag to look",h-119);
            }
        }

        void Darkroom()
        {
            float w=Width,h=Height;
            Fill(R(0,0,w,h),new Color(.025f,.084f,.097f,.82f));
            if(panel==Panel.End){EndPage();return;}
            if(panel==Panel.Journal){JournalPage();return;}
            if(panel==Panel.License)
            {
                var rect=R(Left,Top+57,w-2*Left,h-2*Top-62);
                if(Button(R(Left,Top,96,43),"Back"))Back();
                var format=new GUIStyle(GUI.skin.label){wordWrap=true,font=reading,fontSize=16};
                float content=format.CalcHeight(new GUIContent(notices),rect.width-21);
                licensePosition=GUI.BeginScrollView(rect,licensePosition,R(0,0,rect.width-20,content+26));
                GUI.Label(R(0,0,rect.width-21,content+12),notices,format);
                GUI.EndScrollView();
                return;
            }
            float width=Mathf.Min(w-2*Left,457),height=Mathf.Min(564,h-2*Top);
            float x=(w-width)/2,y=(h-height)/2;
            Fill(R(x,y,width,height),Milk,22);
            x+=24; width-=48;
            string title=panel==Panel.Settings?"Settings":panel==Panel.Rules?"How to play":panel==Panel.Again?"Start over?":"Take a breather";
            Head(R(x,y+20,width,57),title,37,Ink);
            float step=(height-103)/8;
            y+=82;
            Rect Row(int i,int n=1)=>R(x,y+step*i,width,n*step-7);
            if(panel==Panel.Rules)
            {
                void Guide(int index,string mode,string first,string next)
                {
                    var block=Row(index,2);
                    float line=block.height*.29f;
                    Label(R(x,block.y,width,line),mode,19,Rust,display,TextAnchor.MiddleLeft);
                    Label(R(x,block.y+line,width,line),first,17,Ink,reading,TextAnchor.MiddleLeft);
                    Label(R(x,block.y+2*line,width,line),next,17,Ink,reading,TextAnchor.MiddleLeft);
                }
                Guide(0,"Late to class   ·   8 students in 45 seconds",
                    "Jump by the first pair. Sit for a photo.","Run and jump past the next pair.");
                Guide(2,"Adventure   ·   Sunset catnap",
                    "Follow the pawprints. Use the gold moves.","Invite 5 cats to a sunset nap.");
                Guide(4,"Free roam   ·   No timer",
                    "Find butterflies. Earn coins for bandanas.","Adventure and Free roam share a save.");
                var keys=Row(6);
                Label(R(x,keys.y,width,step*.46f),touch?"Steer with your left thumb. Drag to look.":"WASD   Move    Shift   Run    Space   Jump",16,Ink,display);
                Label(R(x,keys.y+step*.46f,width,step*.46f),touch?"Tap Jump to climb and Moves to pose.":"Drag to look    M   Map    O   Switch modes",16,Ink,display);
                if(Button(Row(7),"Back",true))Back();
            }
            else if(panel==Panel.Settings)
            {
                if(Button(Row(0),sound.Muted?"Sound off":"Sound on"))ToggleAudio();
                if(Button(Row(1),reduced?"Reduced motion":"Full camera motion")){reduced=!reduced;PlayerPrefs.SetInt("campus.reduced",reduced?1:0);}
                if(Button(Row(2),names?"Show move names":"Show keys only"))ToggleNames();
                if(Button(Row(3),Screen.fullScreen?"Windowed":"Full screen"))Screen.fullScreen=!Screen.fullScreen;
                if(Button(Row(4),"Credits and licenses",false,16,true))Open(Panel.License);
                Label(Row(5,2),"Game by Ashwin\nash1794\nUnofficial fan game set at Ashoka University",16,Ink,reading,TextAnchor.MiddleCenter,true);
                if(Button(Row(7),"Back",true))Back();
            }
            else if(panel==Panel.Again)
            {
                Label(Row(0,3),"Starting a new adventure replaces the saved walk, coins and invitations on this device. Your class record stays.",18,Ink,reading,TextAnchor.MiddleLeft,true);
                if(Button(Row(4),"Keep this walk",true))Back();
                if(Button(Row(5),"New adventure"))Enter(Place.Adventure,true);
            }
            else
            {
                if(Button(Row(0),"Resume",true,20))Open(Panel.None);
                if(round!=null)
                {
                    if(Button(Row(1),"Restart the 45 seconds"))Enter(Place.Class);
                    Label(Row(2,2),round.Count+" of 8 students   ·   Best "+PlayerPrefs.GetInt(CountKey,0),19,Ink,display);
                }
                else
                {
                    if(Button(Row(1),"Field journal"))Open(Panel.Journal);
                    if(Button(Row(2),walk.FreeRoam?"Return to Adventure":"Free roam"))walk.FreeRoam=!walk.FreeRoam;
                    if(Button(Row(3),"New adventure",false,16,true))Open(Panel.Again);
                }
                if(Button(Row(4),"Settings",false,16,true))Open(Panel.Settings);
                if(Button(Row(5),"Home",false,16,true))Enter(Place.Home);
                if(inactive>30&&walk!=null)
                {
                    if(Button(Row(6,2),"Save your scorecard    ·    "+walk.Best+" best",true,17))SaveCard();
                }
                else Label(Row(6,2),walk?.SessionOnly==true?"Saving is unavailable on this device.":"Game by Ashwin\nash1794",16,Ink,reading,TextAnchor.MiddleCenter,true);
            }
        }

        void JournalPage()
        {
            float w=Width,h=Height,span=Mathf.Min(w-2*Left,1190),height=Mathf.Min(h-2*Top,773);
            float x=(w-span)/2,y=(h-height)/2,baseX=x;
            Fill(R(x,y,span,height),Milk,21);
            bool chartView=span>=833;
            float mapWidth=chartView?Mathf.Min((height-44)*174/250,(span-400)*.83f):0;
            if(chartView&&chart)
            {
                float mh=mapWidth*250/174;
                var bounds=R(x+21,y+(height-mh)*.5f,mapWidth,mh);
                Picture(bounds,chart,false);
                void Mark(Vector3 point,Color c,float r)
                {
                    float u=(-point.x/2.78972f+87)/174,v=(point.z/2.78972f+130)/250;
                    float a=bounds.x+u*mapWidth,b=bounds.y+v*mh;
                    Fill(R(a-r-2,b-r-2,r*2+4,r*2+4),Milk,r+2);
                    Fill(R(a-r,b-r,r*2,r*2),c,r);
                }
                if(walk.HasTarget)Mark(walk.Target,Rust,10);
                if(!motor.InRoom)Mark(player.position,Pigment(0x0788bf),9);
                x+=mapWidth+22;
            }
            x+=21;span-=x-baseX+21;
            Head(R(x,y+13,span-77,50),"Field journal",35,Ink);
            if(Button(R(x+span-70,y+15,70,40),"Close",false,14))Open(Panel.None);
            string[] titles={"Friends","Wings","Perches","Places"};
            for(int i=0;i<4;i++)
            {
                if(Button(R(x+i*span/4,y+70,span/4-4,40),titles[i],i==category,15,true)){category=i;page=0;}
            }
            string type=Categories[category];
            int total=walk.EntryCount(type),per=height<580?4:6;
            float line=(height-255)/per;
            for(int n=0;n<per;n++)
            {
                int id=page*per+n;
                if(id>=total)break;
                string name=walk.Entry(type,id,out var point,out var done);
                bool chosen=walk.TargetType==type&&walk.TargetIndex==id;
                if(Button(R(x,y+116+line*n,span,line-4),name+(done?"   ·   Done":chosen?"   ·   Tracking":""),
                    chosen,16,!chosen)&&(!done||type=="room"))
                    if(walk.Track(type,id))Open(Panel.None);
            }
            float bottom=y+height-135;
            if(page>0&&Button(R(x,bottom,51,32),"<"))page--;
            if((page+1)*per<total&&Button(R(x+span-51,bottom,51,32),">"))page++;
            Label(R(x+54,bottom,span-108,32),walk.Friends+"/5 cats   ·   "+walk.Butterflies+"/30 wings   ·   "+walk.Perches+"/6 perches",16,Ink,display);
            Label(R(x,bottom+35,span,29),walk.Coins+" coins    ·    Bandana    "+(walk.BandanaName==""?"Off":walk.BandanaName),15,Rust,display);
            for(int i=-2;i<=3;i++)
            {
                string text=i==-2?"Off":AdventureSave.Name(i);
                if(i>=0&&walk.Coins<AdventureSave.Costs[i])text=AdventureSave.Costs[i]+"";
                if(Button(R(x+(i+2)*span/6,bottom+70,span/6-3,41),text,walk.Bandana==i,13,true))
                {
                    if(walk.SelectBandana(i))Outfit();
                    else Show(AdventureSave.Costs[i]+" coins to unlock");
                }
            }
        }
    }
}
