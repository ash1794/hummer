using System;
using UnityEngine;
using UnityEditor;

namespace Hummer.Game
{
    /// <summary>
    /// Fixed-tick cases mirrored from tests/adventure.mjs, tests/combos.mjs,
    /// tests/required-catch.mjs and tests/roam-moves.mjs. No PlayerPrefs writes.
    /// Run with -executeMethod Hummer.Game.AdventureParity.Run.
    /// </summary>
    public static class AdventureParity
    {
        const float Tick=1f/60f;
        static int checks;
        static void Check(bool pass,string note)
        {
            checks++;
            if (!pass) throw new InvalidOperationException("Adventure parity: "+note);
        }
        static void Step(CampusAdventure game,Vector3 at,string action="",float age=0,bool air=false,
            bool land=false,bool caught=false,bool miss=false,bool splash=false)
        {
            game.Step(Tick,at,0,false,air,land,caught,action,age,miss,splash);
        }
        static void Wait(CampusAdventure game,Vector3 at,int ticks)
        {
            for (int i=0;i<ticks;i++) Step(game,at);
        }
        static Vector3 At(CampusAdventure game,string type,int index)
        {
            game.Entry(type,index,out Vector3 p,out _);
            return p;
        }
        static void Routes()
        {
            // Reference shortest paths from spawn on the exported Unity walk
            // grid. Include the final approach point and each jump in order.
            using var game=CampusAdventure.Isolated();
            void Compare(string type,params int[] lengths)
            {
                Check(game.EntryCount(type)==lengths.Length,type+" marker count");
                for (int i=0;i<lengths.Length;i++)
                {
                    Check(game.Track(type,i),"unreachable "+type+i);
                    var route=game.RouteSnapshot();
                    Check(route.Length==lengths[i],type+i+" trail length");
                    Check(Distance(route[0],game.Spawn)<.001f &&
                        Distance(route[route.Length-1],game.Target)<.001f,type+i+" endpoints");
                    float largest=0;
                    for (int j=1;j<route.Length;j++)
                        largest=Mathf.Max(largest,Distance(route[j-1],route[j]));
                    Check(largest<4.45f,type+i+" route discontinuity");
                }
            }
            Compare("cat",11,118,197,204,184);
            Compare("room",216,82,98,104,92,150);
            Compare("stage",127);
            Compare("perch",53,54,55,56,81,82);
            Compare("butterfly",25,32,65,85,124,149,181,219,205,175,191,204,252,226,194,
                166,144,82,30,52,75,85,340,402,319,56,215,351,119,83);
            game.Track("perch",2);
            var path=game.RouteSnapshot();
            for (int i=0;i<3;i++)
                Check(Distance(path[path.Length-3+i],At(game,"perch",i))<.001f,"garden jump "+i);
            game.Track("cat",3);
            path=game.RouteSnapshot();
            Check(Mathf.Abs(Distance(path[path.Length-2],game.Target)-3.04079f)<.001f,"reading shelf approach");
        }
        static void FirstRun()
        {
            using var game=CampusAdventure.Isolated();
            Vector3 chai=game.Target;
            Step(game,chai-Vector3.forward*6.5f,"meow",.5f);
            Check(game.Friends==0 && game.SuggestedMove=="","a distant call must not invite or suggest a trick");
            Step(game,chai-Vector3.forward*4.15f);
            Check(game.Request=="meow","visible 2 m greeting");
            Step(game,chai-Vector3.forward*4.15f,"meow",.55f);
            Check(game.Friends==1 && game.TargetIndex==1 && game.SuggestedMove=="","one call, no early purr");
            Step(game,chai,"meow",.66f);
            Check(game.Friends==1,"one invitation per resident");
            var body=new GameObject("Garden approach check");
            try
            {
                var motor=new CampusMotor(body.transform);
                // From the original heading, straight-up input should put
                // a one-thumb player within purring range at the Dhaba.
                motor.Reset(game.Spawn,game.SpawnYaw);
                var stick=new Vector2(Mathf.Sin(game.SpawnYaw),Mathf.Cos(game.SpawnYaw));
                for(int i=0;i<1080 && Distance(body.transform.position,game.Target)>2.6f;i++)
                    motor.Step(Tick,stick,true);
                Check(Distance(body.transform.position,game.Target)<=2.6f,
                    "straight route missed Toofan at "+body.transform.position);
                var wing=At(game,"butterfly",2);
                motor.Reset(wing-Vector3.forward*2.52f,0);
                Check(body.transform.position.y<.01f && wing.y>1.2f,"launch from lawn");
                motor.Jump(true);
                for(int i=0;i<90;i++)
                {
                    if(i==36)motor.ReleaseJump();
                    motor.Step(Tick,Vector2.up,false);
                    if(i>48 && motor.Grounded)break;
                }
                Check(Mathf.Abs(body.transform.position.y-wing.y)<.02f &&
                    Distance(body.transform.position,wing)<1.46f,"garden landing at "+body.transform.position);
            }
            finally { UnityEngine.Object.DestroyImmediate(body); }
        }
        // Sample where Hummer emerges from behind real obstacles. A coarse
        // walk grid cannot see into every gap between a lamp and a wall.
        static void TestTurns(CampusMotor motor)
        {
            using var sample=CampusAdventure.Isolated(motor:motor);
            int checkedTurns=0;
            var lift=Vector3.up*.48f;
            foreach(var (type,id) in new[]{("cat",3),("stage",0),("cat",4),("room",0)})
            {
                Check(sample.Track(type,id),"route setup "+type+id);
                void Test(Vector3 p)
                {
                    if(Distance(p,sample.Target)<8)return;
                    Step(sample,p);
                    var turn=sample.GuideTurn;
                    var stride=p+(turn-p).normalized*1.3f;
                    if(Distance(p,turn)<.08f || motor.Sight(p+lift,turn+lift,.157f,.06f)<1 ||
                       motor.Sight(p+lift,stride+lift,.157f,.06f)<1)
                        throw new InvalidOperationException($"Adventure parity: guide into wall at {p:F3} toward {type}{id} via {turn:F3}");
                    checkedTurns++;
                }
                // In the narrow gap behind a lamp at the Dining Hall,
                // a failed path used to aim straight through campus.
                Test(new Vector3(-94.664f,0,173.843f));
                for(int room=0;room<=6;room++)
                {
                    var centre=room==6?sample.Stage:At(sample,"room",room);
                    for(int i=0;i<90;i++)
                    {
                        float angle=i*Mathf.PI/45f;
                        var dir=new Vector3(Mathf.Sin(angle),0,Mathf.Cos(angle));
                        bool behind=false;
                        for(float range=0;range<48;range+=.24f)
                        {
                            var p=centre+dir*range;
                            p.y=motor.BaseHeight(p.x,p.z);
                            if(motor.Height(p.x,p.z,float.PositiveInfinity,.1584f)>p.y+.08f)
                            { behind=true; continue; }
                            if(behind)Test(p);
                            behind=false;
                        }
                    }
                }
            }
            Check(checkedTurns>900,"no nearby obstacle coverage");
            Debug.Log($"HUMMER_NEAR_WALL turns={checkedTurns}");
        }

        static void Terrain(CampusMotor motor)
        {
            // These positions are relative to the exported Dhaba table.
            // Both are in range and on the same level, only one can see Toofan.
            using var game=CampusAdventure.Isolated(motor:motor);
            Check(game.Track("cat",1),"track the Dhaba");
            var toofan=game.Target;
            var stool=toofan+new Vector3(3.56f,0,1.32f);
            var lawn=toofan-new Vector3(3.56f,0,1.32f);
            bool Clear(Vector3 p,Vector3 q)=>motor.Sight(p+Vector3.up*.48f,q+Vector3.up*.48f,.12f,.06f)>=1;
            Vector2 Aim(Vector3 from,Vector3 to)=>new Vector2(to.x-from.x,to.z-from.z).normalized;
            Check(!Clear(stool,toofan)&&Clear(lawn,toofan),"Dhaba blocker fixture moved");
            Step(game,stool,"purr",1.2f);
            Check(game.Request!="purr" && game.Friends==0 && game.ApproachSample(Aim(stool,toofan))==0,
                "a stool should block both a greeting and automatic braking");
            Step(game,lawn);
            Check(game.Request=="purr" && game.ApproachSample(Aim(lawn,toofan))>.7f &&
                game.ApproachSample(-Aim(lawn,toofan))==0,"open approach or passing by");
            int score=game.ScoreEvent;
            Step(game,lawn,"purr",1.02f);
            Check(game.ScoreEvent==score && game.Friends==0,"rewarded Toofan before accepting the purr");
            Step(game,stool,"purr",1.12f);
            Check(game.ScoreEvent==score && game.Friends==0,"a blocked purr paid an invitation");
            Step(game,lawn);
            Step(game,lawn,"purr",1.02f);
            Step(game,lawn,"purr",1.12f);
            Check(game.Friends==1 && game.ScoreEvent==score+1 && game.Score.Contains("Hello Toofan"),
                "one clear greeting should acknowledge the invitation and score together");
            Step(game,lawn,"purr",1.5f);
            Check(game.ScoreEvent==score+1,"one greeting paid twice");

            Check(game.Track("cat",2),"track the field");
            var slope=new Vector3(139.53f,.032f,127.77f);
            Step(game,slope);
            Check(!Clear(slope,game.Target) && game.RouteSnapshot().Length==2 &&
                Distance(game.Waypoint,game.Target)<.01f && game.Request=="",
                "walk down to the field without granting a distant greeting");

            // Stand at the rail on the pitch. Both takeoffs are clear.
            // Only a landing on the cat's side of it can count.
            var near=new Vector3(132.85f,-2,5.82f);
            var far=near+Vector3.right*3;
            Check(!Clear(near,far),"pitch obstacle fixture moved");
            using var jump=CampusAdventure.Isolated(motor:motor,pounceTarget:near);
            Check(jump.Track("cat",2),"track the pounce fixture");
            foreach(bool blocked in new[]{true,false})
            {
                var start=near-Vector3.right;
                Step(jump,start);
                Check(jump.Request=="pounce","missing pounce on the clear side");
                Step(jump,start,"pounce",Tick,true);
                Step(jump,blocked?far:start,"",0,false,true);
                Check(jump.Friends==(blocked?0:1),"pounce landing ignored sight");
            }
            Debug.Log("HUMMER_TERRAIN approach=2 slope=1 pounces=2");
        }

        static void Invitations(CampusMotor motor)
        {
            using var game=CampusAdventure.Isolated(motor:motor);
            string[] names={"Chai","Toofan","Nimbu","Footnote","Miso"};
            string[] moves={"meow","purr","pounce","nap","roll"};
            float[] ages={.55f,1.12f,0,1.35f,1.06f};
            Check(Distance(game.Spawn,new Vector3(17.949f,0,164.837f))<.01f,"Mess Lawns spawn");
            Check(game.HasTarget && game.TargetIndex==0 && game.TrailLabel=="Chai","first friend marker");
            var facing = new Vector3(Mathf.Sin(game.SpawnYaw),0,Mathf.Cos(game.SpawnYaw));
            Check(Vector3.Dot(facing,(game.Waypoint-game.Spawn).normalized)>.995f &&
                  Vector3.Dot(facing,(game.Target-game.Spawn).normalized)>.995f,
                  "first view must frame Chai and the first walkable trail segment");
            Check(Vector3.Dot(facing,(At(game,"cat",1)-game.Spawn).normalized)>.98f,
                "the next friend should already be in the first view");
            Check(game.Track("stage",0),"early stage tracking");
            Step(game,game.Stage,"nap",2);
            Check(!game.Ending && game.TargetType=="cat" && game.TargetIndex==0,"early nap redirected to Chai");
            for (int i=0;i<5;i++)
            {
                Check(game.Objective=="Find "+names[i],"wrong current invitation "+i);
                var p=At(game,"cat",i);
                p.z-=1;
                Step(game,p);
                Check(game.Request==moves[i],"missing invitation "+i);
                if (i==3)
                {
                    // Turn at the book, at either flank and at the far lip.
                    // Move only 4 cm into reach to exercise the route cache.
                    Vector3 centre=game.Target;
                    centre.y=0;
                    foreach(var normal in new[]{Vector3.forward,Vector3.back,Vector3.left,Vector3.right})
                    {
                        Vector3 tangent=new Vector3(normal.z,0,-normal.x);
                        Vector3 lip=centre+normal*(normal.x==0?1.8f:2.7f)+tangent*1.1f;
                        Step(game,lip+normal*1.87f);
                        Check(game.Request!="jump","outside reading reach");
                        Check(game.RouteSnapshot().Length>2 && Distance(game.Waypoint,game.Target)>.5f,
                            "inside the shelf before reaching the edge at "+normal+" via "+game.Waypoint);
                        Step(game,lip+normal*1.83f);
                        Check(game.Request=="jump" && game.RouteSnapshot().Length==2 &&
                            Distance(game.Waypoint,game.Target)<.01f,"step into reading reach at "+normal);
                        Step(game,lip+normal*.38f);
                        Check(game.Request=="jump" && Distance(game.Waypoint,game.Target)<.01f,
                            "turn into the wall at "+normal);
                    }
                    var foot=game.Target;
                    foot.z+=3.04f;
                    foot.y=0;
                    Step(game,foot,"nap",2);
                    Check(game.Friends==3 && game.Request=="jump","ground nap credited");
                    var grip=foot+Vector3.up*1.28f;
                    Step(game,grip,"",0,true,false,true);
                    Check(game.Hint=="Release to climb","grip hint");
                    game.Save();
                    using (var paused=CampusAdventure.Isolated(game.Snapshot))
                        Check((paused.Spawn-foot).sqrMagnitude<.0001f,"save while gripping");
                    int before=game.Coins;
                    Step(game,p,"",0,false,true);
                    Check(game.Coins==before+12 && game.Perches==0 && game.Request=="nap","ledge landing");
                    using var after=CampusAdventure.Isolated(game.Snapshot);
                    Check(Mathf.Abs(after.Spawn.y-2.22f)<.001f,"shelf resume");
                }
                if (i!=2)
                {
                    Step(game,p,moves[i],ages[i]-.001f);
                    Check(game.Friends==i,"early "+moves[i]);
                    Step(game,p,moves[i],ages[i]);
                }
                else
                {
                    Step(game,p,"pounce",.24f,true);
                    Check(game.Friends==i,"late pounce accepted");
                    Step(game,p,"",0,false,true);
                    Step(game,p);
                    Step(game,p,"pounce",Tick,true);
                    Check(game.Friends==i,"pounce credited at takeoff");
                    Step(game,p,"",0,false,true,false,true);
                    Check(game.Friends==i,"missed pounce invited a friend");
                    Step(game,p,"pounce",Tick,true);
                    Step(game,p+Vector3.forward*7,"",0,false,true);
                    Check(game.Friends==i,"pouncing away counts");
                    Step(game,p,"pounce",Tick,true);
                    game.FreeRoam=true;
                    game.FreeRoam=false;
                    Step(game,p,"",0,false,true);
                    Check(game.Friends==i,"pounce carried across a mode change");
                    Step(game,p,"pounce",Tick,true);
                    Step(game,p,"",0,false,true);
                }
                Check(game.Friends==i+1 && game.Message.Length>0,"missing invitation "+names[i]);
                Check(game.SuggestedMove=="","a second trick covered the next trail after "+names[i]);
                Check(game.RouteHint.Length>0,"missing destination after "+names[i]);
                Check(!game.Track("cat",i),"tracking an invited friend");
            }
            Check(game.TargetType=="stage","stage after all invitations");
            Step(game,game.Stage);
            Check(game.Request=="nap","missing catnap prompt");
            Step(game,game.Stage,"nap",Tick);
            Check(game.Ending && !game.Finished && !game.HasTarget,"premature completion");
            Wait(game,game.Stage,359);
            Check(!game.Finished,"finale shorter than six seconds");
            Step(game,game.Stage);
            Check(game.Finished && game.Ending && game.Sunset>.99f,"six-second finale");
            game.LeaveSunset();
            Check(!game.Ending && game.Objective=="Explore campus","explore after finale");
            using var resumed=CampusAdventure.Isolated(game.Snapshot);
            Check(resumed.Finished && !resumed.Ending && resumed.Friends==5 && !resumed.HasTarget,"completed save");
        }

        static void RoamAndCollect()
        {
            using var game=CampusAdventure.Isolated();
            var chai=game.Target;
            Step(game,chai);
            game.FreeRoam=true;
            Step(game,chai,"meow",.14f);
            game.FreeRoam=false;
            Step(game,chai,"meow",.62f);
            Check(game.Coins==0 && game.Friends==0 && game.Request=="meow","carried pose scored");
            Step(game,chai,"meow",Tick);
            Step(game,chai,"meow",.55f);
            Check(game.Friends==1 && game.Coins==10,"intentional retry");
            game.FreeRoam=true;
            game.JumpPressed();
            game.FreeRoam=false;
            var cap=At(game,"perch",2);
            Step(game,cap,"",0,true);
            Check(game.Perches==0,"airborne perch");
            Step(game,cap,"",0,false,true);
            Check(game.Coins==25 && game.Perches==1 && game.Combo==0,"first perch only on carried takeoff");
            for (int i=0;i<game.EntryCount("perch");i++) Step(game,At(game,"perch",i));
            Check(game.Perches==6 && game.Coins==100 && !game.Track("perch",0),"six garden discoveries");
            game.FreeRoam=true;
            var wing=At(game,"butterfly",0);
            foreach(string type in new[]{"room","perch","butterfly"})
            {
                using var roam=CampusAdventure.Isolated();
                roam.FreeRoam=true;
                Check(roam.Track(type,0) && roam.HasTarget,"start tracking "+type);
                Check(roam.Track("",-1) && roam.FreeRoam && !roam.HasTarget,"put away "+type+" while roaming");
            }
            Check(game.Track("butterfly",1) && game.FreeRoam && game.HasTarget,"track butterfly while roaming");
            Step(game,wing+Vector3.up*2.3f,"",0,true);
            Check(game.Butterflies==0,"butterfly above pickup limit");
            Step(game,wing);
            Step(game,wing);
            Check(game.Butterflies==1 && game.Coins==105 && game.TargetType=="butterfly" && game.TargetIndex==1,"tracking survived another pickup");
            for (int i=1;i<game.EntryCount("butterfly");i++) Step(game,At(game,"butterfly",i));
            Check(game.Butterflies==30 && game.Coins==250 && !game.HasTarget && game.TargetType=="cat","all butterflies");
            Check(game.Track("cat",1) && !game.FreeRoam,"story target resumes adventure");
            using var restored=CampusAdventure.Isolated(game.Snapshot);
            Check(restored.Perches==6 && restored.Butterflies==30 && restored.Coins==250,"persisted collectible counts");
            for (int i=0;i<30;i++) Step(restored,At(restored,"butterfly",i));
            for (int i=0;i<6;i++) Step(restored,At(restored,"perch",i));
            Check(restored.Coins==250,"reloaded discoveries paid twice");
        }

        static void DiscoveryRewards()
        {
            string[] rooms={"library","dining","lecture","auditorium","commons","student"};
            foreach (bool free in new[]{false,true})
            {
                using var game=CampusAdventure.Isolated();
                game.FreeRoam=free;
                Wait(game,game.Spawn,1800);
                Check(game.Coins==0 && game.Combo==0,"idle coins");
                Check(game.Track("perch",2) && game.FreeRoam==free && game.HasTarget,"perch tracking changed mode");
                for (int i=0;i<30;i++)
                {
                    var p=At(game,"butterfly",i);
                    Step(game,p); Step(game,p);
                    Check(game.Coins==5*(i+1),"wing reward "+i);
                }
                for (int i=0;i<6;i++)
                {
                    var p=At(game,"perch",i);
                    Step(game,p); Step(game,p);
                    Check(game.Coins==150+15*(i+1),"perch reward "+i);
                }
                for (int i=0;i<rooms.Length;i++)
                {
                    game.Visit(rooms[i]); game.LeaveRoom();
                    game.Visit(rooms[i]); game.LeaveRoom();
                    Check(game.Coins==240+15*(i+1),"room reward "+i);
                }
                Check(game.Coins==330 && game.Combo==0 && game.Best==0 && game.Longest==0,"first finds became a combo");
                using var restored=CampusAdventure.Isolated(game.Snapshot);
                restored.FreeRoam=!free;
                for (int i=0;i<30;i++) Step(restored,At(restored,"butterfly",i));
                for (int i=0;i<6;i++) Step(restored,At(restored,"perch",i));
                foreach (string room in rooms) { restored.Visit(room); restored.LeaveRoom(); }
                Check(restored.Coins==330 && restored.Best==0,"replayed a discovery after changing modes and reloading");
            }
            using var capped=CampusAdventure.Isolated("{\"version\":1,\"purse\":{\"coins\":999999998,\"worn\":-1}}");
            Step(capped,At(capped,"butterfly",0));
            Check(capped.Coins==999999999 && capped.Message.Contains("+1 coin"),"cap and actual payment");
            Step(capped,At(capped,"perch",0));
            capped.Visit("library");
            Check(capped.Coins==999999999 && !capped.Message.Contains("+15"),"wallet exceeded cap");
        }

        static void FreeRoamCombos()
        {
            using var game=CampusAdventure.Isolated("{\"version\":1,\"purse\":{\"coins\":22,\"worn\":-1}}");
            game.FreeRoam=true;
            Step(game,game.Spawn,"roll",2.13f);
            Check(game.Coins==26 && game.Combo==1 && game.SuggestedMove=="stretch" && game.Score.Length>0,$"free roam move, spawn={game.Spawn} area={game.Area} coins={game.Coins} combo={game.Combo} hint={game.SuggestedMove} total={game.Total} score={game.Score}");
            Step(game,At(game,"butterfly",0));
            Check(game.Coins==31 && game.Combo==1 && game.Total==4 && game.Message.Contains("Brick"),"independent first find unlock");
            Step(game,game.Spawn,"stretch",3.25f);
            Step(game,game.Spawn,"loaf",1.12f);
            Check(game.Best==51 && game.Coins==78 && game.ScoreKind=="bank" && game.ScoreSound=="wallet","free combo multiplied a discovery or repeated its unlock");
            Step(game,At(game,"cat",0),"meow",.55f);
            Check(game.Friends==0 && game.Request=="" && game.Coins==80,"story request leaked into exploration");
            game.FreeRoam=false;
            Check(game.Combo==0 && game.Coins==80,"mode change did not settle earned moves");
            Step(game,At(game,"cat",0),"meow",.86f);
            Check(game.Friends==0 && game.Coins==80 && game.CarriedPose,"prior call won a friend");
            game.ActionPressed("meow");
            Step(game,At(game,"cat",0),"meow",.55f);
            Check(game.Friends==1 && game.Coins==90,"new call rejected");
            using var nap=CampusAdventure.Isolated("{\"version\":1,\"friends\":[0,1,2,3,4]}");
            nap.FreeRoam=true;
            Step(nap,nap.Stage,"nap",1.35f);
            Check(nap.Coins==3 && !nap.Ending,"free nap triggered sunset");
            Check(nap.Track("stage",0) && !nap.FreeRoam,"stage did not restore adventure");
            Step(nap,nap.Stage,"nap",1.72f);
            Check(!nap.Ending && nap.Request=="nap","carried nap triggered sunset");
            nap.ActionPressed("nap");
            Step(nap,nap.Stage,"nap",Tick);
            Check(nap.Ending,"fresh nap rejected");
        }

        static void ModeBoundaries()
        {
            foreach (bool free in new[]{false,true})
            {
                using var game=CampusAdventure.Isolated();
                game.FreeRoam=free;
                Step(game,game.Spawn,"stretch",1);
                game.FreeRoam=!free;
                Step(game,game.Spawn,"stretch",3.25f);
                Check(game.Coins==0,"carried stretch paid");
                game.ActionPressed("groom");
                game.FreeRoam=free;
                Step(game,game.Spawn,"groom",2.01f);
                Check(game.Coins==0,"queued move paid");
                game.JumpPressed();
                game.ActionPressed("pounce");
                game.FreeRoam=!free;
                var nimbu=At(game,"cat",2);
                Step(game,nimbu,"pounce",Tick,true);
                Step(game,nimbu,"",0,false,true);
                Check(game.Coins==0 && game.Friends==0,"queued pounce paid");
                game.JumpPressed();
                Step(game,game.Spawn,"",0,true);
                game.FreeRoam=free;
                Step(game,game.Spawn,"",0,true,false,true);
                Step(game,game.Spawn,"",0,false,true);
                Check(game.Coins==0,"cross-mode ledge catch paid");
                game.JumpPressed();
                Step(game,game.Spawn,"",0,true);
                Step(game,At(game,"perch",0),"",0,false,true);
                Check(game.Coins==23 && game.Total==8 && game.Combo==1,"fresh jump and first perch must pay separately");
                game.FreeRoam=!free;
                Step(game,game.Spawn,"roll",2.13f);
                Step(game,game.Spawn,"stretch",3.25f);
                game.FreeRoam=free;
                Check(game.Best==28 && game.Coins==51 && game.Combo==0,"switch underpaid or multiplied first finds");
            }
        }

        static void Chains()
        {
            using var game=CampusAdventure.Isolated();
            Check(game.Bandana==-2,"a new player must meet Hummer without a scarf");
            Check(game.SelectBandana(-1) && game.BandanaName=="Sky","Sky requires an explicit choice");
            using var fitted=CampusAdventure.Isolated(game.Snapshot);
            Check(fitted.Bandana==-1 && fitted.SelectBandana(-2),"a saved fitting can be removed");
            using var removed=CampusAdventure.Isolated(fitted.Snapshot);
            Check(removed.Bandana==-2,"removing the scarf must survive a restart");
            var p=game.Spawn;
            Step(game,p,"roll",2.129f);
            Check(game.Coins==0,"early roll");
            Step(game,p,"roll",2.13f);
            Check(game.Coins==4 && game.ScoreSound=="coin","base roll and its single coin");
            Step(game,p,"stretch",3.25f);
            Check(game.Coins==14 && game.Total==28 && game.Link=="Sun salutation","stretch link");
            Step(game,p,"loaf",1.12f);
            Check(game.Coins==51 && game.Best==51 && game.Longest==3 && game.ScoreKind=="unlock" && game.ScoreSound=="wallet","base/bonus paid once with a bank sound");
            Check(game.Journal.Contains("Lounge → Stretch → Sphinx"),"saved caption");
            Check(game.Combos==1,"banked chain missing");
            const string saved="\"roll\",\"stretch\",\"loaf\"";
            using var jumps=CampusAdventure.Isolated(game.Snapshot.Replace(saved,"\"bench\",\"leap\""));
            Check(jumps.Journal.Contains("Bench landing → Running leap"),"different landings retain their names");
            using var legacy=CampusAdventure.Isolated(game.Snapshot.Replace(saved,"\"landing\",\"landing\""));
            Check(legacy.Journal.Contains("Jump ×2"),"legacy jump details are unknown");
            Check(game.SelectBandana(0) && !game.SelectBandana(1) && game.BandanaName=="Brick","unlock thresholds");
            using var restored=CampusAdventure.Isolated(game.Snapshot);
            Check(restored.Bandana==0 && restored.Best==51 && restored.Coins==51 && restored.Combos==1,"wallet restoration");
            Step(game,p);
            Step(game,p,"roll",2.13f);
            Check(game.Coins==51,"repeat inside cooldown");
            Wait(game,p,1321);
            Step(game,p,"roll",2.13f);
            Check(game.Coins==55,"cooldown elapsed");
            Wait(game,p,358);
            for (int i=1;i<=195;i++) Step(game,p,"stretch",i*Tick);
            Check(game.Combo==2 && game.Link=="Sun salutation","move begun in time may finish late");
            Step(game,p,"",0,true);
            Step(game,p,"",0,true,false,false,true);
            Check(game.Coins==65 && game.Best==51 && game.Combo==0,"miss keeps only base");
            Check(game.ScoreKind=="miss" && game.ScoreSound=="","miss must not announce a new coin");
            Step(game,p,"pounce",.1f,true);
            Step(game,p,"",0,false,true,false,false,true);
            Check(game.Coins==65,"splash cancelled pounce");
            using var bad=CampusAdventure.Isolated("{\"version\":1,\"physical\":true,\"friends\":[1,1,9,-2],\"finished\":true,\"purse\":{\"coins\":10,\"worn\":3}}");
            Check(!bad.Finished && bad.Friends==1 && bad.Bandana==-2,"damaged wallet filtered");
        }

        static void Rooms()
        {
            using var game=CampusAdventure.Isolated();
            var outside=At(game,"room",0);
            game.FreeRoam=true;
            Check(game.Track("room",0) && game.FreeRoam,"room stays in roam");
            Step(game,outside);
            Check(game.DoorSlug=="library" && game.DoorDirection.z<-.99f,"library door");
            Step(game,game.Spawn);
            Check(game.DoorSlug=="" && game.DoorDirection.sqrMagnitude==0,"stale door");
            Step(game,outside);
            game.Visit("library");
            game.FreeRoam=false;
            Step(game,new Vector3(-5.31f,1.312f,5.463f),"nap",1.26f);
            Check(game.Coins==22 && game.Score.Contains("Living bookmark"),"first visit plus open page");
            using (var restored=CampusAdventure.Isolated(game.Snapshot))
                Check(Distance(restored.Spawn,outside)<.01f,"room coordinate leaked to checkpoint");
            game.LeaveRoom();
            game.Visit("auditorium");
            Step(game,new Vector3(0,.84f,-9.377f),"meow",.35f);
            Step(game,new Vector3(6.05f,.84f,-9.6f),"roll",2.13f);
            Check(game.Link=="Standing ovation" && game.Total==54,"auditorium spot sequence");
            game.LeaveRoom();
            game.Visit("lecture");
            Step(game,new Vector3(2.69f,.951f,-3.554f),"sit",.79f);
            Step(game,new Vector3(0,0,-9.485f),"meow",.35f);
            Check(game.Link=="Final answer","lecture sequence");
        }
        static float Distance(Vector3 a,Vector3 b) { a.y=b.y=0; return (a-b).magnitude; }

        [MenuItem("Hummer/Checks/Adventure parity")]
        public static void Run()
        {
            checks=0;
            Routes();
            FirstRun();
            var follower=new GameObject("Adventure sight check");
            try
            {
                var motor=new CampusMotor(follower.transform);
                Terrain(motor);
                TestTurns(motor);
                Invitations(motor);
            }
            finally { UnityEngine.Object.DestroyImmediate(follower); }
            RoamAndCollect();
            DiscoveryRewards();
            FreeRoamCombos();
            ModeBoundaries();
            Chains();
            Rooms();
            Debug.Log("Adventure parity passed · "+checks+" assertions");
        }
    }
}
