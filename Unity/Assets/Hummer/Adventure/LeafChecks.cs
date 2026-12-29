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
                SaveChecks(motor);
                RoundTrip(motor,body.transform);
            }
            finally { UnityEngine.Object.DestroyImmediate(body); }
        }

        static void VerifyLeaf(bool value,string note)
        {
            if(!value)throw new InvalidOperationException("Leaf rounds: "+note);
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
            void Visit(LeafRound r)
            {
                if(r.Marks>=LeafRound.Goal)
                {
                    var copy=JsonUtility.FromJson<LeafRound>(JsonUtility.ToJson(r));
                    int n=r.Marks;
                    VerifyLeaf(copy.Finish()&&!copy.Finish()&&copy.known==r.known&&copy.Marks==0&&
                        copy.best==n&&copy.last==n&&copy.outings==1,"atomic nap");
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
                    Visit(next);
                }
            }
            Visit(new LeafRound());
            VerifyLeaf(routes==1920,"missing finish orders "+routes);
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
                    if(game.leaf.Pinned||game.leaf.Drifting){Advance();continue;}
                    if(game.LinedUp&&faces&&d.magnitude<=4.45f)
                    {
                        Leap();
                        continue;
                    }
                    if(game.CanFlush&&!faces){Advance(default,"meow",true);continue;}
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
            VerifyLeaf(next.WakeAt(destination)&&!next.WakeAt(destination)&&next.Coins==wallet-15&&
                next.Patch==destination && next.LifetimeCoins>=wallet,"double-debit or bad arrival");
            using var arrival=Isolated(next.Snapshot,motor);
            VerifyLeaf(AdventureData.Distance(arrival.Spawn,LeafRound.Sites[destination])<5 &&
                arrival.Coins==wallet-15 && arrival.Patch==destination,"reload after travel");
            next.FreeRoam=false;
            VerifyLeaf(!next.OnRounds && !next.WakeAt(3) && next.HasTarget,"story recovery");
        }
    }
}
#endif
