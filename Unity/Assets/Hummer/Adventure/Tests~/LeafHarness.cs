using System;
using System.IO;
using UnityEngine;
using static Hummer.Game.LeafChase;

namespace Hummer.Game
{
    public sealed partial class CampusMotor
    {
        const float Dt=1f/60;
        static void Assert(bool ok,string why)
        {
            if(!ok)throw new Exception(why);
        }
        static void Play(CampusMotor cat, int patch, int level, int ticks, bool rush)
        {
            Vector3 site=LeafRound.Sites[patch];
            var leaf=new LeafChase();
            leaf.Reset(site,level,patch+51,LeafRound.Winds[patch]);
            cat.Reset(site-Vector3.forward*4.1f,0);
            int attempts=0,pins=0,skips=0,call=0,lastCall=-1,longGusts=0;
            float wait=0;
            for(int i=0; i<ticks; i++)
            {
                var player=Flat(cat.Position);
                var delta=leaf.At-player;
                var aim=leaf.Aim(player,cat.Heading);
                bool toward=Vector2.Dot(Head(cat.Heading),delta.normalized)>.982f;
                bool flush=level>1 && pins/LeafRound.Pins!=lastCall && leaf.CanCall && delta.magnitude<6.4f && delta.magnitude>3.6f &&
                    !cat.Jumping && !toward && i%54==0;
                if(flush){call++;lastCall=pins/LeafRound.Pins;}
                if(cat.Grounded && !leaf.Pinned)wait+=Dt;
                bool blind=rush&&wait>.18f;
                bool launch=cat.Grounded && !leaf.Pinned && wait>.12f &&
                    (blind || (!leaf.Drifting && aim.sqrMagnitude>0 && toward && delta.magnitude<4.4f));
                if(launch)
                {
                    Assert(cat.Pounce(aim),"motor rejected grounded pounce");
                    attempts++; wait=0;
                }
                bool run=!cat.Jumping&&!leaf.Pinned&&(rush||!leaf.Drifting)&&(!toward||delta.magnitude>4.1f)&&delta.magnitude>2.4f;
                var move=run?delta.normalized*(toward?1:.48f):Vector2.zero;
                cat.Step(Dt,move,false);
                Vector2 prior=leaf.At;
                var e=leaf.Step(Dt,Flat(cat.Position),cat.Heading,launch,flush,cat.Jumping,cat.Landed,cat.Missed||cat.Splash,
                    Math.Abs(cat.Position.y-site.y)<.11);
                if(e==Contact.Pin)
                {
                    Assert(cat.Landed && cat.Grounded,"pin without landing");
                    pins++;
                }
                if(e==Contact.Rustle)
                {
                    skips++;
                    if((leaf.Next-Flat(cat.Position)).magnitude>5.45f)longGusts++;
                }
                Assert((leaf.At-Flat(site)).magnitude<=Radius+.56f && leaf.Height>=0,"escaped patch");
                Assert((leaf.At-prior).magnitude<.55f,"discontinuous flutter");
            }
            Console.WriteLine($"{LeafRound.Names[patch]} level {level} {(rush?"rushing":"patient")} {ticks/60}s: {pins}/{attempts} pinned, {skips} gusts, {longGusts} long, {call} calls");
            if(!rush&&level>=2)Assert(longGusts>=5,"only turn and pounce, never chase");
            Assert(!rush ? pins>ticks/1200 : attempts>5, "stuck in "+LeafRound.Names[patch]);
        }

        static void Boundaries(CampusMotor cat,int id)
        {
            Vector3 site=LeafRound.Sites[id];
            for(int a=0;a<64;a++)for(int r=0;r<=16;r++)
            {
                var p=Flat(site)+Head(a*.09817477f)*(r*.46f);
                Assert(Math.Abs(cat.Height(p.x,p.y)-site.y)<.05f,"unsafe approach "+id+" "+p.x+" "+p.y);
            }
            var leaf=new LeafChase();
            leaf.Reset(site,0,42);
            var origin=site-Vector3.forward*4.1f;
            cat.Reset(origin,0);
            Assert(cat.Pounce(),"ground launch");
            bool hit=false;
            for(int tick=0;tick<60;tick++)
            {
                cat.Step(Dt,Vector2.zero,false);
                var pin=leaf.Step(Dt,Flat(cat.Position),cat.Heading,tick==0,false,cat.Jumping,cat.Landed,false,true);
                if(pin==Contact.Pin) { Assert(!hit,"duplicate pin"); hit=true; }
            }
            Assert(hit,"pounce didn't reach site "+id);
            for(int i=0;i<500;i++)
                Assert(leaf.Step(Dt,Flat(site),0,false,false,false,true,false,true)!=Contact.Pin,"walking or repeated landing farm");
            leaf.Reset(site,1,4);
            leaf.Step(Dt,Flat(origin),0,true,false,true,false,false,true);
            Assert(leaf.Step(Dt,Flat(site),0,false,false,false,true,true,true)!=Contact.Pin,"interrupted flight");
            Assert(leaf.Step(Dt,Flat(site),0,false,false,false,true,false,true)!=Contact.Pin,"cancelled contact reused");
        }
        // A gold cue should describe a real landing, even at an oblique
        // close approach. Execute the same motor once for every lit sample.
        static void ReachablePounces(CampusMotor cat)
        {
            int missed=0,lit=0,near=0,angled=0,total=0,unexpected=0;
            float maxMiss=0;
            foreach(int patch in new[]{0,1,2,3,4,5})
            foreach(float distance in new[]{1.65f,1.9f,2.25f,2.4f,2.8f,3.5f,4.1f,4.5f,4.8f,5f,5.2f,5.25f})
            for(int degrees=-41;degrees<=41;degrees++)
            {
                var site=LeafRound.Sites[patch];
                var start=site-Vector3.forward*distance;
                var leaf=new LeafChase();
                leaf.Reset(site,1,25,LeafRound.Winds[patch]);
                cat.Reset(start,degrees*Mathf.Deg2Rad);
                var aim=leaf.Aim(Flat(start),cat.Heading);
                total++;
                if(aim==Vector2.zero)continue;
                if(distance<2.4f)near++;
                if(Math.Abs(degrees)>25)angled++;
                if(Math.Abs(degrees)>32)unexpected++;
                lit++;
                Assert(cat.Pounce(aim),"ground launch for indicated pounce");
                bool caught=false;
                for(int tick=0;tick<60;tick++)
                {
                    cat.Step(Dt,Vector2.zero,false);
                    var e=leaf.Step(Dt,Flat(cat.Position),cat.Heading,tick==0,false,cat.Jumping,
                        cat.Landed,false,Math.Abs(cat.Position.y-site.y)<.11);
                    if(!cat.Landed)continue;
                    caught=e==Contact.Pin;
                    maxMiss=Mathf.Max(maxMiss,(leaf.At-Flat(cat.Position)-Head(cat.Heading)*Paw).magnitude);
                    if(!caught && missed<2)Console.WriteLine($"Miss {patch} {degrees} {distance:F2} {e} after {tick+1} ticks");
                    break;
                }
                if(!caught)missed++;
            }
            Assert(lit>total/2 && near>900 && angled>=300,"useful approaches lost their cue");
            Assert(missed==0 && unexpected==0,"unreachable landing or excessive correction");
            Console.WriteLine($"Aim trials {total}, lit {lit}, near {near}, angled {angled}, misses {missed}, far side {unexpected}, worst error {maxMiss:F3}");
        }

        // Same crossing gust, three responses. A stationary leap made
        // after the leaf settles must fall short. There must be a physical
        // window to meet it while it moves. Play() also tests walking to it.
        static void Interceptions(CampusMotor cat,int patch)
        {
            var site=LeafRound.Sites[patch];
            var start=site-Vector3.forward*4.1f;
            int windows=0,held=0,shown=0,caught=0;
            for(int angle=-6;angle<=6;angle++)
            for(int delay=1;delay<=180;delay+=3)
            {
                float yaw=angle*.15f;
                cat.Reset(start,yaw);
                var leaf=new LeafChase();
                leaf.Reset(site,2,2,LeafRound.Winds[patch]);
                for(int tick=0;tick<185&&!leaf.Drifting;tick++)
                    leaf.Step(Dt,Flat(start),yaw,false,false,false,false,false,true);
                Assert(leaf.Crossing(Flat(start)),"missing crossing fixture");
                for(int tick=0;tick<delay;tick++)
                    leaf.Step(Dt,Flat(start),yaw,false,false,false,false,false,true);
                bool settled=!leaf.Drifting;
                var aim=leaf.Aim(Flat(start),yaw);
                if(settled)Assert(aim.sqrMagnitude==0,"encouraged an unreachable leap");
                if(!settled && aim.sqrMagnitude==0)continue;
                if(!settled)shown++;
                Assert(cat.Pounce(aim),"intercept failed to launch");
                for(int i=0;i<60;i++)
                {
                    bool moving=leaf.Drifting;
                    cat.Step(Dt,Vector2.zero,false);
                    var e=leaf.Step(Dt,Flat(cat.Position),cat.Heading,i==0,false,
                        cat.Jumping,cat.Landed,false,Math.Abs(cat.Position.y-site.y)<.11);
                    if(!cat.Landed)continue;
                    if(settled){held++;Assert(e!=Contact.Pin,"caught a distant leaf from a standstill");}
                    if(moving && e==Contact.Pin)windows++;
                    if(!settled && e==Contact.Pin)caught++;
                    break;
                }
            }
            Console.WriteLine($"{LeafRound.Names[patch]}: {windows} moving intercepts, {held} distant leaps rejected, {caught}/{shown} lit leaps caught");
            Assert(windows>0 && held>0,"no meaningful interception decision");
            Assert(caught==shown && shown>0,"gold cue missed a moving leaf");
        }

        static void Redirects()
        {
            var leaf=new LeafChase();
            int checkedPoints=0;
            for(int id=0;id<LeafRound.Count;id++)
            {
                Vector3 site=LeafRound.Sites[id];
                var center=Flat(site);
                for(int r=0;r<=18;r++)for(int a=0;a<8;a++)for(int i=0;i<16;i++)
                {
                    float d=r*.5f;
                    var at=center+Head(a*.78539816f)*d;
                    float heading=i*.39269908f;
                    leaf.Reset(site,3,13,LeafRound.Winds[id]);
                    Assert(leaf.Step(Dt,center,0,false,true,false,false,false,true)==Contact.Rustle,"still leaf cost a call");
                    for(int tick=0;tick<21;tick++)leaf.Step(Dt,at,heading,false,false,false,false,false,true);
                    var prior=leaf.At;
                    float height=leaf.Height;
                    var e=leaf.Step(Dt,at,heading,false,true,false,false,false,true);
                    if(d>8.9f){Assert(e!=Contact.Flush,"unreachable call");continue;}
                    Assert(e==Contact.Flush&&leaf.At==prior&&!leaf.CanCall,"turn interruption or repeat");
                    Assert((leaf.Next-center).magnitude<Radius+.001f,"turn escaped patch");
                    Assert(Math.Abs((leaf.Next-at).magnitude-3.7f)<.002f,"turn landed underfoot");
                    leaf.Step(Dt,at,heading,false,false,false,false,false,true);
                    Assert(Math.Abs(leaf.Height-height)<.11f,"turn popped in flight");
                    checkedPoints++;
                }
            }
            Console.WriteLine($"Checked {checkedPoints} reachable redirects and an outer ring of rejected calls");
        }

        // The same 100 gusts with four input policies. Turning and waiting
        // must stay viable. Walking into a hard gust or calling once should
        // usually help. A permanently held direction and jump cannot solve it.
        enum Plan { Turn, Wait, Pursue, Call, Mash }
        static void Choices(CampusMotor cat)
        {
            int[] times=new int[5], completions=new int[5], active=new int[5];
            const int samples=25, sites=4, total=samples*sites;
            var leaf=new LeafChase();
            for(int id=1;id<=sites;id++)
            for(int seed=0;seed<samples;seed++)
            for(Plan plan=Plan.Turn;plan<=Plan.Mash;plan++)
            {
                var site=LeafRound.Sites[id];
                leaf.Reset(site,3,(seed*13+id*7)*5,LeafRound.Winds[id]);
                cat.Reset(site-Vector3.forward*4.12f,0);
                int next=10,until=0,pins=0,tick=0;
                bool turning=false,called=false,walked=false;
                var move=Vector2.zero;
                for(;tick<50*60 && pins<LeafRound.Pins;tick++)
                {
                    bool call=false,launch=false;
                    var p=Flat(cat.Position);
                    var heading=Head(cat.Heading);
                    if(tick>=next && cat.Grounded && !leaf.Pinned)
                    {
                        var aim=leaf.Aim(p,cat.Heading);
                        var d=leaf.At-p;
                        if(plan==Plan.Mash || aim!=Vector2.zero && (plan!=Plan.Wait || !leaf.Drifting))
                        {
                            launch=cat.Pounce(aim);
                            until=tick;
                            next=tick+(plan==Plan.Mash?41:62);
                        }
                        else if(plan==Plan.Call && !called && leaf.CanCall && leaf.HasRoom(p) && leaf.Crossing(p))
                        {
                            called=call=true;
                            until=tick;
                            next=tick+15;
                        }
                        else if((plan==Plan.Pursue || plan==Plan.Call) && d.magnitude>5.2f &&
                                (!leaf.Drifting || leaf.Crossing(p)))
                        {
                            walked=true;
                            turning=false;
                            move=d.normalized;
                            until=tick+Math.Min(45,(int)((d.magnitude-4.1f)*13));
                            next=until+6;
                        }
                        else if(Vector2.Dot(heading,d.normalized)<.993f)
                        {
                            // Sample the bearing once, as the X shortcut does.
                            turning=true;
                            move=d.normalized*.27f;
                            until=tick+34;
                            next=tick+36;
                        }
                        else next=tick+12;
                    }
                    if(tick<until && turning && Vector2.Dot(move.normalized,heading)>.998f)until=tick;
                    cat.Step(Dt,tick<until?move:Vector2.zero,false);
                    var contact=leaf.Step(Dt,Flat(cat.Position),cat.Heading,launch,call,cat.Jumping,
                        cat.Landed,cat.Missed||cat.Splash,Math.Abs(cat.Position.y-site.y)<.11);
                    if(contact==Contact.Pin)pins++;
                }
                int i=(int)plan;
                times[i]+=tick;
                if(pins==LeafRound.Pins)completions[i]++;
                if(plan==Plan.Call?called:walked)active[i]++;
            }
            for(int i=0;i<times.Length;i++)
            {
                Console.WriteLine($"{(Plan)i}: {completions[i]}/{total} in {times[i]/(60f*total):F1}s mean, {active[i]} used a step or call");
                Assert(i==(int)Plan.Mash?completions[i]==0:completions[i]==total,"broken approach "+(Plan)i);
            }
            int steps=active[(int)Plan.Pursue],calls=active[(int)Plan.Call];
            Assert(steps>total/2 && steps<total && calls>total/2 && calls<total,
                "later gusts need a mix of reach and pursuit");
            Assert(times[(int)Plan.Wait]>times[(int)Plan.Turn] &&
                times[(int)Plan.Turn]>times[(int)Plan.Pursue] &&
                times[(int)Plan.Turn]>times[(int)Plan.Call],"no benefit to intercepting, walking or calling");
        }

        public static void Main(string[] args)
        {
            var cat=new CampusMotor(new CampusGround(File.ReadAllBytes(args[0])));
            ReachablePounces(cat);
            Redirects();
            Choices(cat);
            for(int i=0;i<LeafRound.Count;i++)
            {
                Boundaries(cat,i);
                if(i<3)Interceptions(cat,i);
                Play(cat,i,Math.Min(i,4),60*300,false);
                Play(cat,i,Math.Min(i,4),60*30,true);
            }
        }
    }
}
