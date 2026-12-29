using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        Caption<(int pins,int marks)> scentCount;
        Caption<(int coins,bool pad)> routeButton;
        string LeafCaption() => walk.Practising?"PRACTICE   ·   NO COINS":
            walk.Patch<0?"6 PATCHES MARKED":
            scentCount.Get((walk.PatchPins,walk.Marks),static p=>
                p.pins+"/3 PINS   ·   "+p.marks+(p.marks==1?" PATCH":" PATCHES"));
        string TrailButton() => routeButton.Get((walk.Coins,touch),static p=>
            (p.pad?"Trails":"Trails  N")+"   ·   "+p.coins);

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
                Head(R(x,y+15,span,53),walk.LastOuting==6?"The whole campus.":"That’s nap time.",narrow?27:35,Ink);
                Label(R(x,y+71,span,31),walk.LastOuting+" patches marked   ·   Best "+walk.BestOuting+"/6",18,Rust,display);
                Label(R(x,y+106,span,47),"Next time, walk or wake at a familiar patch.\nWind reading and meows stay with Hummer.",15,Ink,reading);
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
            string tally=(walk.Practising?"Practice":count+" / 6 marked")+"   ·   "+walk.Coins+" coins";
            if(!narrow && progress.best>0)tally+="   ·   Best "+progress.best;
            Label(R(x,y+1.07f*h,span,h*.53f),tally,16,Rust,display);
            string plan=walk.Practising?"Practise for free. Pins and coins stay put.":
                count<3?"Three pins mark a patch. Nap after three patches.":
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
                float m=Vector3.Distance(player.position,LeafRound.Sites[i])*.6f;
                Label(R(x+9,row,w,r.height),name,narrow?14:17,Ink,display,TextAnchor.MiddleLeft);
                if(marked)
                {
                    Label(R(x+w+6,row,span-w-18,r.height),"Scent marked",15,Pigment(0x276b54),display,TextAnchor.MiddleRight);
                    continue;
                }
                bool wake=!walk.Practising && progress.Familiar(i) && m>7.2f;
                float button=narrow?62:87;
                float bx=x+span-button-4;
                if(wake)
                {
                    Rect fare=R(bx,row+2,button,h-9);
                    if(walk.CanWake(i))
                    {
                        if(Button(fare,"Wake "+LeafRound.Fare,false,narrow?12:15))
                        { SelectTrail(i,true);return; }
                    }
                    else Label(fare,"Wake "+LeafRound.Fare,narrow?12:15,Rust,display);
                    bx-=button+4;
                }
                string pinLabel=progress.pins[i]+"/3";
                if(!narrow&&!wake)pinLabel+="   ·   "+Mathf.RoundToInt(m)+" m";
                Label(R(x+w+9,row,bx-x-w-14,r.height),pinLabel,14,Ink,display);
                if(Button(R(bx,row+2,button,h-9),here&&!walk.Practising?"Follow":"Walk",here,narrow?13:16))
                { SelectTrail(i,false);return; }
            }
            string ability=!progress.ReadWind?"First patch teaches Hummer to read the wind.":
                !progress.CallWind?"Stand still to see the landing. Next up, meows.":
                "Stand still to read wind. Meow to steer a leaf.";
            Label(R(x,y+8.22f*h,span,h*.48f),ability,narrow?13:16,Ink,display);
            string rule=progress.FamiliarCount==0?"Walking is free. Each pin earns five coins.":
                "Walk free or spend 15 to wake somewhere familiar.";
            Label(R(x,y+8.71f*h,span,h*.48f),rule,narrow?13:16,Ink,reading);
            float half=(span-7)*.5f,buttons=y+9.35f*h;
            if(Button(R(x,buttons,half,h-.15f*h),walk.Practising?"End practice":"Practise nearby",false,narrow?14:16))
            {
                if(walk.Practising)walk.PutAwayLeaves();
                else walk.PracticeHere();
                Open(Panel.None);
                if(walk.Guiding||walk.LeafClose)FaceGoal();
                return;
            }
            var right=R(x+half+7,buttons,half,h-.15f*h);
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
