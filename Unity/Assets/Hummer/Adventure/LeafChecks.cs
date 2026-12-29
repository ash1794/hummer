#if UNITY_EDITOR
using System;
using UnityEngine;
using static Hummer.Game.LeafChase;

namespace Hummer.Game
{
    // Isolated saves, real collision map and motor. Invoke from the regular
    // Unity check. Nothing here is compiled into the player.
    public sealed partial class CampusAdventure
    {
        public static void CheckRounds()
        {
            var body=new GameObject("Leaf replay");
            try
            {
                var motor=new CampusMotor(body.transform);
                StoryCardChecks();
                HintChecks();
                SaveChecks(motor);
                InterruptionChecks(motor,body.transform);
                WalkToChai(motor,body.transform);
                CheckEveryWalk(motor,body.transform);
                RoundTrip(motor,body.transform);
            }
            finally { UnityEngine.Object.DestroyImmediate(body); }
        }

        static void VerifyLeaf(bool value,string note)
        {
            if(!value)throw new InvalidOperationException("Leaf rounds: "+note);
        }

        static void StoryCardChecks()
        {
            var resume=new AdventureSave{friends=new System.Collections.Generic.List<int>{0,1,1,400}};
            VerifyLeaf(AdventureSave.StoryHint(null).Contains("Chai"),"first invitation on home");
            VerifyLeaf(AdventureSave.StoryHint(resume).Contains("2 of 5 invited. Find Nimbu"),"resume a partial story");
            resume.target=new AdventureSave.Mark("cat",4);
            VerifyLeaf(AdventureSave.StoryHint(resume).Contains(AdventureData.Load().friends[4].name),"respect chosen friend on home");
            VerifyLeaf(resume.friends.Count==4 && resume.target.index==4,"reading title must not edit save");
            resume.friends.AddRange(new[]{2,3,4});
            VerifyLeaf(AdventureSave.StoryHint(resume).Contains("amphitheatre"),"resume before final nap");
            resume.finished=true;
            VerifyLeaf(AdventureSave.StoryHint(resume).Contains("complete"),"remember final nap");
        }

        static void HintChecks()
        {
            // Effective game coordinates from portrait and landscape phone
            // captures, plus a short screen with a left notch and home bar.
            foreach(var p in new[]{(1060,508,18,508),(1099,508,18,508),(356,632,18,632),
                                   (453,878,18,878),(800,508,47,464),(658,878,18,878)})
            {
                int right=p.Item1-18;
                Rect tip=CampusGame.HuntHint(p.Item3,right,129,50);
                VerifyLeaf(tip.xMin>=p.Item3 && tip.xMax<=right && tip.yMax<=p.Item4,"unsafe hint");
                VerifyLeaf(tip.y>=129 && tip.yMax<p.Item2*.43f,"hint over leaf");
            }
        }

        static void SaveChecks(CampusMotor motor)
        {
            const string legacy="{\"version\":1,\"friends\":[0],\"purse\":{\"coins\":30,\"worn\":0}}";
            using var old=Isolated(legacy,motor);
            VerifyLeaf(old.Friends==1 && old.Bandana==0 && old.Coins==30 &&
                old.LifetimeCoins==30 && old.Marks==0 && !old.OnRounds,"1.2 migration");
            var w=old.state.purse;
            VerifyLeaf(!w.Spend(-1)&&!w.Spend(31)&&!w.Spend(0)&&w.coins==30,"negative or blocked debit");
            VerifyLeaf(w.Spend(15)&&w.coins==15 && old.SelectBandana(0),"travel locked earned bandana");
            using var paid=Isolated(old.Snapshot,motor);
            VerifyLeaf(paid.Bandana==0 && paid.Coins==15 && paid.LifetimeCoins==30,"spent wallet reload");
            VerifyLeaf(paid.state.purse.Credit(15,out var reward)==15 && reward==null &&
                paid.LifetimeCoins==45,"duplicate unlock on crossing a spent balance");

            using var bad=Isolated("{\"version\":1,\"purse\":{},\"leaves\":{\"follow\":88,\"known\":128,"+
                "\"pins\":[-5,4,3],\"best\":90,\"last\":2,\"outings\":-1}}",motor);
            VerifyLeaf(bad.Rounds.pins.Length==LeafRound.Count && bad.Marks==1 &&
                bad.Rounds.Familiar(2) && !bad.Rounds.CallWind && bad.BestOuting==0 &&
                bad.Rounds.follow==0 && bad.Rounds.outings==0,"out-of-range trail save");
            var progress=bad.Rounds;
            VerifyLeaf(!progress.Pin(2,Vector3.zero)&&!progress.Choose(2)&&!progress.Choose(-1)&&
                !progress.Finish() && progress.Marks==1,"incomplete or duplicate claims");

            // Visit every ordering, including finishes at 3, 4, 5 and 6.
            int routes=0;
            void Visit(LeafRound r,int start=-1,int previous=-1,int fares=0)
            {
                if(r.Marks>=LeafRound.Goal)
                {
                    var copy=JsonUtility.FromJson<LeafRound>(JsonUtility.ToJson(r));
                    int n=r.Marks;
                    // Simulate a repeat visitor paying for every leg including
                    // the return. At patch centres, pins alone should leave
                    // at least one real choice to walk or use other earnings.
                    int loop=fares+LeafRound.Fare(LeafRound.Sites[previous],start);
                    VerifyLeaf(loop>n*LeafRound.Pins*LeafRound.Pay,"fully funded skip at patch centres");
                    copy.turned=7;
                    VerifyLeaf(copy.Finish()&&!copy.Finish()&&copy.known==r.known&&copy.Marks==0&&
                        copy.best==n&&copy.last==n&&copy.outings==1&&copy.turned==0,"atomic nap");
                    routes++;
                }
                for(int id=0;id<LeafRound.Count;id++)
                {
                    if(r.Marked(id))continue;
                    var next=new LeafRound{pins=(int[])r.pins.Clone(),known=r.known};
                    VerifyLeaf(next.Choose(id),"choice");
                    for(int i=0;i<LeafRound.Pins;i++)
                        VerifyLeaf(next.Pin(id,LeafRound.Sites[id]),"progress");
                    VerifyLeaf(!next.Pin(id,LeafRound.Sites[id])&&next.Marks==r.Marks+1&&
                        next.FamiliarCount==next.Marks && (next.Marks==6?next.Focus<0:!next.Marked(next.Focus)),
                        "focus or duplicate mark");
                    int trip=previous<0?0:LeafRound.Fare(LeafRound.Sites[previous],id);
                    Visit(next,start<0?id:start,id,fares+trip);
                }
            }
            Visit(new LeafRound());
            VerifyLeaf(routes==1920,"missing finish orders "+routes);
        }

        static void InterruptionChecks(CampusMotor motor,Transform body)
        {
            const float tick=1f/60;
            using var g=Isolated("",motor);
            g.FreeRoam=true;
            g.OfferRounds();
            void Advance(string act="",float age=0)
            {
                motor.Step(tick,Vector2.zero,false);
                g.Yaw=body.eulerAngles.y*Mathf.Deg2Rad;
                g.Step(tick,body.position,motor.Speed,motor.Moving,motor.Jumping,motor.Landed,
                    motor.Caught,act,age,motor.Missed,motor.Splash,false);
            }
            motor.Reset(g.Spawn,g.SpawnYaw);
            Advance();
            // Reopening the journal, changing mode and retargeting cannot
            // transfer a pending landing to a different objective.
            VerifyLeaf(motor.Pounce(g.LeafAim(body.position,g.Yaw)),"interrupted launch");
            g.JumpPressed();
            g.ActionPressed("pounce");
            Advance("pounce");
            g.FreeRoam=false;
            g.FreeRoam=true;
            for(int i=1;i<61;i++)Advance("pounce",i*tick);
            VerifyLeaf(g.PatchPins==0 && g.Coins==0 && !g.leaf.InFlight,"switched landing paid");
            VerifyLeaf(g.Track("room",0) && !g.OnRounds && g.HasTarget,"room trail lost");
            VerifyLeaf(g.FollowPatch(0) && g.OnRounds && !g.HasTarget,"dual guides");

            g.Rounds.known=3;
            motor.Reset(LeafRound.Sites[0],0);
            Advance();
            for(int i=0;i<36;i++)Advance();
            VerifyLeaf(g.CanFlush && g.WindVisible,"first moving gust");
            g.ActionPressed("meow");
            Advance("meow");
            VerifyLeaf(g.LeafEvent==Contact.Flush && !g.Rounds.CanTurn(0) &&
                g.Rounds.CanTurn(1),"redirect must be per patch");
            using(var reloaded=Isolated(g.Snapshot,motor))
                VerifyLeaf(!reloaded.Rounds.CanTurn(0) && reloaded.Rounds.CanTurn(1),
                    "reload restored a spent turn");

            // At one patch of income, a second close spot is reachable by
            // resting. A longer trip still needs a walk or more earnings.
            g.state.purse.Credit(15,out _);
            g.Rounds.known=63;
            VerifyLeaf(g.Fare(5)==15 && g.Fare(3)==25 && g.CanWake(5) &&
                !g.WakeAt(3) && !g.WakeAt(-1) && !g.WakeAt(6) && g.Coins==15,
                "fare boundary or invalid spend");
            VerifyLeaf(g.WakeAt(5) && g.Coins==0 && !g.WakeAt(5) &&
                g.FollowPatch(3),"walking must stay free");
            VerifyLeaf(LeafRound.Fare(LeafRound.Sites[0]+Vector3.right*117,0)==15 &&
                LeafRound.Fare(LeafRound.Sites[0]+Vector3.right*118,0)==25,"rounded distance");

            // Corrupt saves cannot bypass completion or confer a second
            // turn by entering and leaving practice at the same spot.
            g.Rounds.turned=1;
            g.FollowPatch(0);
            g.FollowPatch(0,true);
            g.PutAwayLeaves();
            VerifyLeaf(!g.Rounds.CanTurn(0)&&g.Patch==0,"practice refilled a turn");
        }

        // This is also the original Web Audio smoke path. A distraction
        // on the lawn must not prevent the player from walking through it.
        static void WalkToChai(CampusMotor motor,Transform body)
        {
            const float dt=1f/60;
            using var g=Isolated("",motor);
            g.FreeRoam=true;
            motor.Reset(g.Spawn,g.SpawnYaw);
            g.OfferRounds();
            Vector2 forward=Head(g.SpawnYaw);
            for(int frame=0; frame<96+15; frame++)
            {
                var walk=frame<96 ? forward*(1-.77f*g.Approach(forward)) : Vector2.zero;
                motor.Step(dt,walk,false);
                g.Yaw=body.eulerAngles.y*Mathf.Deg2Rad;
                g.Step(dt,body.position,motor.Speed,motor.Moving,motor.Jumping,motor.Landed,
                    motor.Caught,"",0,motor.Missed,motor.Splash,false);
            }
            g.FreeRoam=false;
            g.ActionPressed("meow");
            for(int frame=0;frame<60;frame++)
                g.Step(dt,body.position,0,false,false,false,false,"meow",frame*dt,false,false,false);
            VerifyLeaf(g.Friends==1 && g.Marks==0 && g.Rounds.pins[0]==0,
                "leaf interrupted the walk to Chai");
        }

        // Player-selected destinations can skip several legs of the
        // suggested route. Replay each direction on the real campus.
        static void CheckEveryWalk(CampusMotor motor,Transform body)
        {
            const float tick=1f/60;
            int routes=0;
            for(int dest=0;dest<LeafRound.Count;dest++)
            for(int origin=0;origin<LeafRound.Count;origin++)
            {
                if(origin==dest)continue;
                using var g=Isolated("",motor);
                g.FreeRoam=true;
                motor.Reset(LeafRound.Sites[origin],0);
                VerifyLeaf(g.FollowPatch(dest),"unavailable free destination");
                var end=LeafRound.Sites[dest];
                int frames=0;
                while((body.position-end).sqrMagnitude>5.2f*5.2f && frames<150*60)
                {
                    var move=frames==0?Vector2.zero:Flat((g.LeafClose?end:g.GuideTurn)-body.position).normalized;
                    motor.Step(tick,move*(1-.77f*g.Approach(move)),false);
                    g.Yaw=body.eulerAngles.y*Mathf.Deg2Rad;
                    g.Step(tick,body.position,motor.Speed,motor.Moving,motor.Jumping,motor.Landed,
                        motor.Caught,"",0,motor.Missed,motor.Splash,false);
                    frames++;
                }
                VerifyLeaf(g.Patch==dest && g.LeafClose && g.PatchPins==0 && frames<150*60,
                    "walk "+origin+" to "+dest+" at "+body.position+" guide "+g.GuideTurn);
                // Buying the reverse trip uses a different approach and
                // must land facing a reachable first jump on solid ground.
                g.Rounds.known=1<<origin;
                g.state.purse.Credit(LeafRound.Far,out _);
                int before=g.Coins,quote=g.Fare(origin);
                VerifyLeaf(g.WakeAt(origin) && g.Coins==before-quote && !g.WakeAt(origin) &&
                    motor.Grounded && g.Patch==origin,"reverse wake "+dest+" to "+origin);
                g.Step(tick,body.position,0,false,false,false,false,"",0,false,false,false);
                VerifyLeaf(g.LinedUp && g.LeafClose,"wake facing "+origin);
                routes++;
            }
            Debug.Log("HUMMER_TRAILS freeWalks="+routes+" reverseWakes="+routes);
        }

        static void RoundTrip(CampusMotor motor,Transform body)
        {
            const float tick=1f/60;
            using var game=Isolated("",motor);
            game.FreeRoam=true;
            motor.Reset(game.Spawn,game.SpawnYaw);
            game.OfferRounds();
            VerifyLeaf(game.Patch==0 && !game.WakeAt(0),"first patch");
            int ticks=0;
            float age=0;
            void Advance(Vector2 move=default,string act="",bool trigger=false)
            {
                if(trigger)
                {
                    age=0;
                    if(act=="pounce")
                    {
                        VerifyLeaf(motor.Pounce(game.LeafAim(body.position,game.Yaw)),"launch refused");
                        game.JumpPressed();
                    }
                    game.ActionPressed(act);
                }
                if(move!=Vector2.zero)move*=1-.77f*game.Approach(move);
                motor.Step(tick,move,false);
                game.Yaw=body.eulerAngles.y*Mathf.Deg2Rad;
                game.Step(tick,body.position,motor.Speed,motor.Moving,motor.Jumping,motor.Landed,
                    motor.Caught,act,age,motor.Missed,motor.Splash,false);
                age+=tick;
                ticks++;
            }
            void Rest(int frames)
            {
                for(int i=0;i<frames;i++)Advance();
            }
            void Nap(int frames)
            {
                for(int i=0;i<frames;i++)Advance(default,"nap",i==0);
            }
            void Leap()
            {
                Advance(default,"pounce",true);
                VerifyLeaf(motor.Jumping,"motor did not leave floor");
                for(int i=0;i<60&&!motor.Landed;i++)Advance(default,"pounce");
                VerifyLeaf(motor.Grounded,"failed to land");
            }
            Advance();
            VerifyLeaf(game.LeafClose && game.LinedUp,"opening sightline "+body.position+" angle "+game.Yaw);
            Leap();
            VerifyLeaf(game.PatchPins==1 && game.Coins==5 && game.Combo==0 && game.LeafEvent==Contact.Pin,
                "first landing "+game.LeafEvent+" coins "+game.Coins+" pins "+game.PatchPins);
            using(var resumed=Isolated(game.Snapshot,motor))
            {
                resumed.FreeRoam=true;
                resumed.OfferRounds();
                VerifyLeaf(resumed.Patch==0 && resumed.PatchPins==1 && resumed.Coins==5 &&
                    !resumed.leaf.InFlight && resumed.FollowPatch(1) && resumed.FollowPatch(0) &&
                    resumed.PatchPins==1,"resume partial route");
            }
            VerifyLeaf(game.PracticeHere()&&game.Practising,"practice start");
            motor.Reset(LeafRound.Sites[0]-Vector3.forward*4.1f,0);
            Advance();
            Leap();
            VerifyLeaf(game.LeafEvent==Contact.Pin && game.Coins==5 && game.PatchPins==1 &&
                game.Score=="" && !game.WakeAt(1),"practice caused progress");
            game.PutAwayLeaves();
            VerifyLeaf(!game.Practising && game.OnRounds && game.PatchPins==1,"practice restore");
            Rest(30);
            int previous=0;
            for(int n=1;n<=LeafRound.Count;n++)
            {
                int site=game.Patch;
                int start=ticks;
                while(game.Marks<n && ticks-start<60*165)
                {
                    if(!game.LeafClose)
                    {
                        Advance(Flat(game.GuideTurn-body.position).normalized);
                        continue;
                    }
                    var d=Flat(game.LeafPoint-body.position);
                    bool faces=Vector2.Dot(Head(game.Yaw),d.normalized)>.98f;
                    if(game.CanFlush&&!faces && game.leaf.Progress>.32f){Advance(default,"meow",true);continue;}
                    if(game.leaf.Pinned||game.leaf.Drifting){Advance();continue;}
                    if(game.LinedUp&&faces&&d.magnitude<=4.45f)
                    {
                        Leap();
                        continue;
                    }
                    Advance(d.magnitude<2.4f?Vector2.zero:d.normalized*(faces?1:.58f));
                }
                VerifyLeaf(game.Marks==n,"stuck reaching "+site+" at "+body.position+
                    " guide "+game.GuideTurn+" pins "+game.PatchPins+" heading "+game.Yaw);
                VerifyLeaf(game.Rounds.Familiar(site) && !game.FollowPatch(site) &&
                    game.Rounds.ReadWind && game.Rounds.CallWind==(n>=2) && game.NapReady==(n>=3),
                    "mark or skill transition");
                VerifyLeaf(game.Coins-previous>=15,"pin awards");
                previous=game.Coins;
                if(n==3)
                {
                    using var mid=Isolated(game.Snapshot,motor);
                    mid.FreeRoam=true;
                    VerifyLeaf(mid.Marks==3 && mid.NapReady && mid.Rounds.known==game.Rounds.known,
                        "mid-outing save");
                    Nap(23);Advance();
                    VerifyLeaf(!game.OutingEnded&&game.Marks==3,"cancelled nap");
                }
                Debug.Log("HUMMER_TRAIL patch="+site+" marks="+n+" seconds="+(ticks/60f).ToString("F2"));
            }
            game.PutAwayLeaves();
            VerifyLeaf(game.ResumeForNap() && game.NapReady,"six-mark opt-out recovery");
            Nap(105);
            VerifyLeaf(game.OutingEnded&&game.Marks==0&&game.Rounds.outings==1&&game.LastOuting==6&&
                game.BestOuting==6&&!game.OnRounds,"finish or repeated end");
            using var next=Isolated(game.Snapshot,motor);
            next.FreeRoam=true;
            VerifyLeaf(next.LastOuting==6 && next.Rounds.FamiliarCount==6 &&
                next.BestOuting==6 && next.Marks==0 && !next.OnRounds,"new outing restore");
            int wallet=next.Coins;
            int destination=AdventureData.Distance(body.position,LeafRound.Sites[0])>12?0:1;
            int fare=next.Fare(destination);
            VerifyLeaf(next.WakeAt(destination)&&!next.WakeAt(destination)&&next.Coins==wallet-fare&&
                next.Patch==destination && next.LifetimeCoins>=wallet,"double-debit or bad arrival");
            using var arrival=Isolated(next.Snapshot,motor);
            VerifyLeaf(AdventureData.Distance(arrival.Spawn,LeafRound.Sites[destination])<5 &&
                arrival.Coins==wallet-fare && arrival.Patch==destination,"reload after travel");
            next.FreeRoam=false;
            VerifyLeaf(!next.OnRounds && !next.WakeAt(3) && next.HasTarget,"story recovery");
        }
    }
}
#endif
