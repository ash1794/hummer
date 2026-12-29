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
            leaf.Reset(site,level,patch+51);
            cat.Reset(site-Vector3.forward*4.1f,0);
            int attempts=0,pins=0,skips=0,call=0;
            float wait=0;
            for(int i=0; i<ticks; i++)
            {
                var player=Flat(cat.Position);
                var delta=leaf.At-player;
                var aim=leaf.Aim(player,cat.Heading);
                bool toward=Vector2.Dot(Head(cat.Heading),delta.normalized)>.982f;
                bool flush=level>1 && leaf.CanCall && delta.magnitude<6.4f && delta.magnitude>3.6f &&
                    !cat.Jumping && !toward && i%54==0;
                if(flush)call++;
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
                if(e==Contact.Rustle)skips++;
                Assert((leaf.At-Flat(site)).magnitude<=Radius+.56f && leaf.Height>=0,"escaped patch");
                Assert((leaf.At-prior).magnitude<.55f,"discontinuous flutter");
            }
            Console.WriteLine($"{LeafRound.Names[patch]} level {level} {(rush?"rushing":"patient")} {ticks/60}s: {pins}/{attempts} pinned, {skips} gusts, {call} calls");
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
        public static void Main(string[] args)
        {
            var cat=new CampusMotor(new CampusGround(File.ReadAllBytes(args[0])));
            for(int i=0;i<LeafRound.Count;i++)
            {
                Boundaries(cat,i);
                Play(cat,i,Math.Min(i,4),60*300,false);
                Play(cat,i,Math.Min(i,4),60*30,true);
            }
        }
    }
}
