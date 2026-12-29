using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        Caption<(int pins,int marks)> scentCount;
        Caption<(int coins,bool pad)> routeButton;
        Caption<(bool practice,int n,int balance,int record)> trailTally;
        Caption<(int last,int best)> restTally;
        readonly Caption<(int site,int metres)>[] trailRegions=new Caption<(int,int)>[LeafRound.Count];
        readonly Caption<(int pins,bool narrow)>[] trailPins=new Caption<(int,bool)>[LeafRound.Count];
        static readonly string LocalWake="Wake "+LeafRound.Nearby, FarWake="Wake "+LeafRound.Far;
        static readonly string FareRule="Walk free. Wake for "+LeafRound.Nearby+" coins, or "+LeafRound.Far+" over "+LeafRound.LocalMetres+" m.";

        static string NextHunt(LeafRound progress)
        {
            if(!progress.Familiar(2))return "Try the swirling wind on Sunken Field.";
            if(!progress.Familiar(1))return "Catch a crosswind at Dhaba.";
            if(!progress.Familiar(3))return "Try the breeze on Library Lawns.";
            if(!progress.Familiar(4))return "Try a swirling leaf outside RH 2.";
            if(!progress.Familiar(5))return "Catch a crosswind at the Atrium.";
            if(!progress.Familiar(0))return "Try the breeze on Mess Lawns.";
            return "All six are familiar. Try a different order.";
        }
        string LeafCaption() => walk.Practising?"PRACTICE   ·   NO COINS":
            walk.Patch<0?"6 PATCHES MARKED":
            scentCount.Get((walk.PatchPins,walk.Marks),static p=>
                p.pins+"/3 PINS   ·   "+p.marks+(p.marks==1?" PATCH":" PATCHES"));
        string TrailButton() => walk.Practising?(touch?"Trails":"Trails   N"):routeButton.Get((walk.Coins,touch),static p=>
            (p.pad?"Trails":"Trails  N")+"   ·   "+p.coins+(p.pad?"":" coins"));

        // The portrait strip just above Moves crosses the cat's head on
        // short screens. Use the space between the two thumbs when possible,
        // otherwise borrow the notification row and give receipts priority.
        internal static Rect HuntHint(float left,float right,float height,float floor,
            float notices,int length,out bool usesNotice)
        {
            float y=floor-211;
            usesNotice=false;
            if(y<height*.75f)
            {
                if(right-left>=690)
                {
                    left+=150;
                    right-=190;
                    y=floor-71;
                }
                else
                {
                    usesNotice=true;
                    y=notices;
                }
            }
            float width=Mathf.Min(right-left,Mathf.Max(157,38+length*9.5f));
            return R((left+right-width)*.5f,y,width,42);
        }

        void SelectTrail(int id,bool travel)
        {
            if(travel?!walk.WakeAt(id):!walk.FollowPatch(id))return;
            Open(Panel.None);
            if(travel)
            {
                CancelPose();
                ResetView();
                sinceDoor=delay=0;
                UpdateCamera(0,true);
            }
            else FaceGoal();
        }

        void TrailPage()
        {
            float span=Mathf.Min(580,Width-Left-Right);
            float height=Mathf.Min(walk.OutingEnded?300:660,Height-Top-Bottom);
            float x=Left+(Width-Left-Right-span)*.5f;
            float y=Top+(Height-Top-Bottom-height)*.5f;
            Fill(R(x,y,span,height),Milk,21);
            float pad=span<395?12:21;
            x+=pad;span-=2*pad;
            bool narrow=span<395;
            int count=walk.Marks;
            if(walk.OutingEnded)
            {
                Head(R(x,y+15,span,53),walk.LastOuting==6?"The whole campus.":"Time for a catnap.",narrow?27:35,Ink);
                Label(R(x,y+71,span,31),restTally.Get((walk.LastOuting,walk.BestOuting),
                    static q=>q.last+" patches marked   ·   Best "+q.best+"/6"),18,Rust,display);
                Label(R(x,y+106,span,23),NextHunt(walk.Rounds),15,Ink,display);
                Label(R(x,y+130,span,22),"You can wake at any place you’ve marked.",15,Ink,reading);
                if(Button(R(x,y+169,span,49),"Choose the next hunt",true))
                    walk.DismissResult();
                if(Button(R(x,y+226,span,46),"Just roam",false,16,true))Open(Panel.None);
                return;
            }

            float h=height/10.5f;
            Head(R(x,y+.17f*h,span-88,h),"Scent trails",narrow?26:32,Ink);
            if(Button(R(x+span-79,y+.2f*h,79,h*.8f),touch?"Close":"Close  N",false,14))
                Open(Panel.None);
            var progress=walk.Rounds;
            string tally=trailTally.Get((walk.Practising,count,walk.Coins,narrow?0:progress.best),
                static v=>v.practice?"Practice   ·   No rewards":
                    v.n+" / 6 marked   ·   "+v.balance+" coins"+(v.record>0?"   ·   Best "+v.record:""));
            Label(R(x,y+1.07f*h,span,h*.53f),tally,16,Rust,display);
            string plan=walk.Practising?"Practise for free. Pins and coins stay put.":
                count<3?"Pin three per patch. Nap after three patches.":
                count<6?"Nap now or keep hunting for a better round.":"All six marked. Take a nap to finish.";
            Label(R(x,y+1.61f*h,span,.52f*h),plan,narrow?13:16,Ink,reading);
            for(int i=0;i<LeafRound.Count;i++)
            {
                bool here=walk.OnRounds && walk.Patch==i;
                bool marked=progress.Marked(i);
                float row=y+(2.24f+i)*h;
                var r=R(x,row,span,h-5);
                Fill(r,here?Pigment(0xffdf96):Pigment(0xf7e9ce),10);
                string name=LeafRound.Names[i];
                float w=narrow?108:156;
                int m=LeafRound.Metres(player.position,i);
                Label(R(x+9,row+1,w,r.height*.52f),name,narrow?14:17,Ink,display,TextAnchor.MiddleLeft);
                string region=trailRegions[i].Get((i,m),static v=>LeafRound.WindLabel(v.site)+
                    (v.metres>7?"   ·   "+v.metres+" m":""));
                Label(R(x+9,row+r.height*.50f,w,r.height*.43f),region,narrow?12:14,Rust,reading,TextAnchor.MiddleLeft);
                if(marked)
                {
                    Label(R(x+w+6,row,span-w-18,r.height),"Scent marked",15,Pigment(0x276b54),display,TextAnchor.MiddleRight);
                    continue;
                }
                bool wake=!walk.Practising && progress.Familiar(i) &&
                    AdventureData.Distance(player.position,LeafRound.Sites[i])>12;
                float button=narrow?62:87;
                float bx=x+span-button-4;
                if(wake)
                {
                    Rect fare=R(bx,row+2,button,h-9);
                    string price=walk.Fare(i)==LeafRound.Nearby?LocalWake:FarWake;
                    if(walk.CanWake(i))
                    {
                        if(Button(fare,price,false,narrow?12:15))
                        { SelectTrail(i,true);return; }
                    }
                    else Label(fare,price,narrow?12:15,Rust,display);
                    bx-=button+4;
                }
                string pinLabel=trailPins[i].Get((progress.pins[i],narrow),static v=>v.pins+(v.narrow?"/3":"/3 pins"));
                Label(R(x+w+9,row,bx-x-w-14,r.height),pinLabel,14,Ink,display);
                if(Button(R(bx,row+2,button,h-9),here&&!walk.Practising?"Follow":"Walk",here,narrow?13:16))
                { SelectTrail(i,false);return; }
            }
            string ability=!progress.ReadWind?"First patch teaches Hummer to read the wind.":
                !progress.CallWind?"Stand still to see the landing. Next up, meows.":
                "Stand still to read wind. Meow once per patch.";
            Label(R(x,y+8.22f*h,span,h*.48f),ability,narrow?13:16,Ink,display);
            string rule=progress.FamiliarCount==0?"Walking is free. Each pin earns five coins.":
                FareRule;
            Label(R(x,y+8.71f*h,span,h*.48f),rule,narrow?13:16,Ink,reading);
            bool three=walk.CanRest && walk.OnRounds;
            float half=three?(span-14)*.32f:(span-7)*.5f,buttons=y+9.35f*h;
            if(Button(R(x,buttons,half,h-.15f*h),walk.Practising?"End practice":three?"Practice":"Practise nearby",false,narrow?14:16))
            {
                if(walk.Practising)walk.PutAwayLeaves();
                else walk.PracticeHere();
                Open(Panel.None);
                if(walk.Guiding||walk.LeafClose)FaceGoal();
                return;
            }
            if(three && Button(R(x+half+7,buttons,half,h-.15f*h),"Just roam",false,narrow?13:16,true))
            {
                walk.PutAwayLeaves();
                Open(Panel.None);
                return;
            }
            float left=(half+7)*(three?2:1);
            var right=R(x+left,buttons,span-left,h-.15f*h);
            if(walk.CanRest)
            {
                if(Button(right,"Nap to finish",true,narrow?14:16)&&walk.ResumeForNap())
                {
                    Open(Panel.None);
                    CancelPose();
                    Act("nap");
                }
            }
            else if(Button(right,walk.OnRounds&&!walk.Practising?"Just roam":"Back",false,narrow?14:16,true))
            {
                if(walk.OnRounds&&!walk.Practising)walk.PutAwayLeaves();
                Open(Panel.None);
            }
        }
    }
}
