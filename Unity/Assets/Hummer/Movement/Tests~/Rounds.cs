// Standalone test only. Compile the actual motor and rules together. Replace
// the renderer alone so no mesh, Unity scene, browser or network is needed.
using System;
using System.IO;
using System.Threading.Tasks;
using UnityEngine;
using Random=System.Random;

namespace Hummer.Game
{
    sealed class StudentCast : IDisposable
    {
        internal StudentCast(Transform parent,params int[] ids) {}
        internal void Draw(float t,float dt,Vector3 p,ClassRound.Student[] students) {}
        internal void ClearSight(Vector3 cat,Vector3 camera) {}
        public void Dispose() {}
    }

    public sealed partial class CampusMotor
    {
        const float Tick=1f/60;
        static readonly string[] Profiles={"follow","recover","straight","late","jump-only","blind","scatter","overhold","mash","blocked"};
        static readonly string[] Actions={"sit","roll","stretch","nap","meow","loaf","groom"};
        static readonly string[] Requests={"sit","roll","stretch","nap","meow","jump",""};
        struct Result
        {
            public int count, frames;
            public float finish;
            public string failure;
        }

        Result Play(int seed)
        {
            int profile=seed%Profiles.Length;
            var rng=new Random(seed^7654321);
            var start=ClassRound.Spawn;
            Reset(start,0);
            float Visibility(Vector3 a,Vector3 b)=>profile==9?0:Sight(a,b);
            using var game=new ClassRound(null,Visibility);
            for(int i=0,n=rng.Next(0,210);i<n;i++)
                game.Step(Tick,start,0,false,false,false,"",0);
            if(game.Elapsed!=0||game.Count!=0||game.Started)throw new Exception("Watching started the clock");
            int delay=0, release=-1, wrong=-1;
            var input=Vector2.zero;
            string pose="", previous="";
            bool sprint=false;
            float age=0, time=0;
            int count=0;
            int latency=rng.Next(5,62);
            float stop=profile==3?4.9f:(float)(1.2+rng.NextDouble()*3.45);
            int tick=0;
            void Require(bool ok,string why)
            {
                if(!ok)throw new Exception($"{why} at frame {tick} count {game.Count}, {game.Request}, {pose}, {Position}");
            }
            for(;tick<2930&&!game.Done;tick++)
            {
                if(tick==release) ReleaseJump();
                if(profile<=3||profile==9)
                {
                    var d=game.Target-Position;
                    float range=new Vector2(d.x,d.z).magnitude;
                    if(game.Request!=previous){delay=latency;previous=game.Request;}
                    if(delay>0)delay--;
                    input=Vector2.zero;
                    if(!game.HasTarget)pose="";
                    else if(pose!="") {
                        if(game.Count!=count||age>(pose=="stretch"?2.55f:1.65f))
                        {pose="";age=0;}
                    }
                    else if(!Jumping&&Phase!="gather")
                    {
                        if(game.Request==""||game.Request=="jump"&&range>stop)
                        {
                            input=profile==2?Vector2.up:new Vector2(d.x,d.z).normalized;
                            sprint=range>4.9f;
                        }
                        else if(delay<=0)
                        {
                            if(game.Request=="jump"){Jump(true);release=tick+rng.Next(1,13);}
                            else
                            {
                                pose=game.Request;age=0;
                                if(profile==1&&count>=2&&wrong!=count)
                                {wrong=count;pose="sit";}
                            }
                        }
                    }
                }
                else if(tick%23==0)
                {
                    if(profile==4)input=Vector2.up;
                    else if(profile==7)input=Vector2.zero;
                    else if(profile==8)input=tick%138<69?Vector2.up:Vector2.zero;
                    else input=new Vector2((float)rng.NextDouble()*2-1,(float)rng.NextDouble()*2-1).normalized;
                    sprint=rng.Next(2)==1;
                    if(tick==0||rng.Next(3)==0&&Grounded&&Phase!="gather")
                    {
                        Jump(true);release=profile==7?2999:tick+rng.Next(1,67);
                        pose="";
                    }
                    else if(profile!=4&&profile!=7&&Grounded&&(profile==8||rng.Next(3)==0))
                    {input=Vector2.zero;pose=Actions[rng.Next(Actions.Length)];age=0;}
                    if(profile==6&&rng.Next(13)==0)CancelJump();
                    if(input.sqrMagnitude>0)pose="";
                }
                Step(Tick,input,sprint);
                if(Jumping)pose="";
                age=pose==""?0:age+Tick;
                count=game.Count;
                time=game.Elapsed;
                game.Step(Tick,Position,Speed,Moving,Jumping,Landed,pose,age);
                Require(game.Count>=count&&game.Count<=8,"Score moved backwards or exceeded eight");
                Require(game.Elapsed>=time&&game.Elapsed<=45,"Invalid clock");
                Require(game.Progress>=0&&game.Progress<=1&&Array.IndexOf(Requests,game.Request)>=0,"Broken cue");
                Require(!float.IsNaN(Position.sqrMagnitude)&&Position.sqrMagnitude<1e6f,"Invalid position");
                Require(game.Count!=8||(!game.HasTarget&&game.FinishTime>0),"Finished with a target");
                if(profile==4||profile==9)Require(game.Count==0,"Free points");
                if(profile==7)Require(Grounded&&game.Count==0,"Pressed without release");
            }
            if(profile==7)
            {
                // A stationary gather is a pre-start action until the player
                // launches. Release must restore control and allow a timeout.
                ReleaseJump();
                for(int i=0;i<2780&&!game.Done;i++)
                {
                    Step(Tick,Vector2.zero,false);
                    game.Step(Tick,Position,Speed,Moving,Jumping,Landed,"",0);
                }
            }
            Require(game.Done&&(game.Count==8||game.Elapsed==45),"Softlock");
            if(profile==0||profile==1)Require(game.Count==8,"Unrecoverable route");
            float frozen=game.Elapsed;
            int final=game.Count;
            game.Step(Tick,start,1,true,true,true,"meow",2);
            Require(game.Count==final&&game.Elapsed==frozen,"Bell allowed late credit");
            return new Result{count=final,frames=tick,finish=game.FinishTime};
        }

        public static int Main(string[] args)
        {
            var world=new CampusGround(File.ReadAllBytes(args[0]));
            int n=int.Parse(args[1]),first=int.Parse(args[2]),failures=0;
            if(n<1||n>100000||first<0||first>int.MaxValue-n)throw new ArgumentOutOfRangeException();
            var results=new Result[n];
            Parallel.For(0,n,new ParallelOptions{MaxDegreeOfParallelism=4},i=>{
                try {results[i]=new CampusMotor(world).Play(first+i);}
                catch(Exception e){results[i].failure=e.Message;}
            });
            using var output=new StreamWriter(Path.Combine(args[3],$"seeds-{first}-{n}.tsv"));
            output.WriteLine("seed\tstyle\tscore\tfinish\tframes\tfailure");
            for(int id=0;id<Profiles.Length;id++)
            {
                int runs=0,complete=0,hits=0;
                for(int i=0;i<n;i++)
                {
                    if((first+i)%Profiles.Length!=id)continue;
                    var r=results[i];
                    runs++;hits+=r.count;
                    if(r.count==8)complete++;
                    if(r.failure!=null&&++failures<=4)Console.WriteLine($"Replay seed {first+i}: {r.failure}");
                    output.WriteLine($"{first+i}\t{Profiles[id]}\t{r.count}\t{r.finish:F3}\t{r.frames}\t{r.failure}");
                }
                if(runs>0)Console.WriteLine($"{Profiles[id]}: {complete}/{runs} complete, mean {hits/(double)runs:F2}/8");
            }
            Console.WriteLine($"Unity round sweep: {n} runs, {failures} failed checks");
            return failures==0?0:1;
        }
    }
}
