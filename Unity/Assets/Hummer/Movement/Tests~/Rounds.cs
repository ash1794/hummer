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

    internal sealed partial class StudentMotion
    {
        internal static void CheckOpeningReactions()
        {
            // Arm lengths and rear lens centre from the student skeleton and handset.
            var bind=new Vector3[17];
            bind[5]=new Vector3(-.238f,.774f,0);
            bind[11]=new Vector3(.238f,.774f,0);
            bind[6]=bind[12]=Vector3.down*.447f;
            bind[7]=bind[13]=Vector3.down*.385f;
            foreach(int wait in new[]{0,85,120,180})
            for(int id=0;id<2;id++)
            {
                var m=new StudentMotion(id,.125f,.966f,1.94f,bind);
                float peak=0;
                for(int frame=-wait;frame<170;frame++)
                {
                    // A quiet look, a hop, a held request and a missed shot.
                    float watch=frame<0?.86f:frame<130?1:0;
                    m.Animate((wait+frame)/60f,1f/60,Vector3.zero,0,0,0,watch,3*Vector3.forward,false,0,"",true);
                    if(frame<0&&m.gesture>.001f)throw new Exception("Raised hands before the first jump");
                    if(frame>=0&&frame<32)peak=Mathf.Max(peak,m.gesture);
                    if(id!=0||frame<32||frame>=130)continue;
                    var upper=m.Q[0]*m.Q[11];
                    var lower=upper*m.Q[12];
                    var grip=lower*m.Q[13];
                    var wrist=m.P[0]+m.Q[0]*m.P[11]+upper*m.P[12]+lower*m.P[13];
                    var lens=wrist+grip*new Vector3(-.125f,-.276f,-.041f);
                    var aim=(new Vector3(0,.37f*1.07f,3)/m.scale-lens).normalized;
                    if(!(wrist.y>m.P[0].y+.55f&&Vector3.Dot(grip*Vector3.back,aim)>.995f))
                        throw new Exception("The phone lost Hummer before the shutter");
                }
                if(!(peak>.85f&&m.gesture<.01f))throw new Exception("Missing reaction or recovery");
            }
        }
    }

    public sealed partial class ClassRound
    {
        internal static void CheckCrossing()
        {
            using var game=new ClassRound(null,(_,__)=>1);
            const float dt=1f/60;
            void Step(bool up)=>game.Step(dt,Spawn,0,false,up,false,"",0);
            for(int i=0;i<100;i++)Step(false);
            var a=game.students[0];
            var b=game.students[1];
            if(game.Started || a.Watch>0 || b.Watch>0 || a.Speed<.8f || b.Speed<.8f)
                throw new Exception("First pair stopped for the menu clock");
            Step(true);
            float x=a.X, y=b.X;
            for(int i=0;i<18;i++)Step(true);
            if(a.Watch!=1 || b.Watch!=1 || a.X!=x || b.X!=y)
                throw new Exception("First pair missed the jump");
        }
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

        static void CheckFirstPortrait()
        {
            foreach(int wait in new[]{0,85,120,239,375,600})
            foreach(string mode in new[]{"pose","interrupt","occluded","miss","later"})
            {
                using var game=new ClassRound(null,(_,__)=>mode=="occluded"?0:1);
                Vector3 p=ClassRound.Spawn;
                void Frame(string move="",int age=0,bool up=false,bool land=false)
                    =>game.Step(Tick,p+(up?.5f:0)*Vector3.up,0,false,up,land,move,age*Tick);
                void Check(bool test,string why)
                {
                    if(!test)throw new Exception($"Portrait {mode} after {wait} ticks: {why}");
                }
                for(int i=0;i<wait;i++)Frame();
                Check(game.Elapsed==0 && !game.TakeOpening(),"reader started the timer or pose");
                if(mode=="later")p+=Vector3.forward*11;
                Frame(up:true);
                Check(!game.TakeOpening(),"exposure before landing");
                if(mode=="miss")p-=Vector3.forward*12;
                Frame(land:true);
                bool earn=mode=="pose"||mode=="interrupt";
                Check(game.TakeOpening()==earn && !game.TakeOpening(),"wrong landing or double start");
                if(!earn)
                {
                    if(mode=="later")Check(game.Request=="roll","second pair no longer asks");
                    for(int i=0;i<150;i++)Frame();
                    Check(game.Count==0,"free credit");
                    continue;
                }
                for(int i=1;i<=107;i++)
                {
                    if(mode=="interrupt" && i>=64)Frame();
                    else Frame("sit",i);
                    Check(game.Count==0,"exposed before Hummer looked up");
                }
                if(mode=="interrupt")
                {
                    Check(game.Request=="sit"&&!game.FirstSit,"walk-away retained the pose");
                    for(int i=1;i<=52;i++)Frame("sit",i);
                }
                else Frame("sit",108);
                Check(game.Count==2,"first portrait not awarded");
                for(int i=109;i<=235;i++)Frame("sit",i);
                Check(game.Count==2 && !game.Opening,"repeated the picture");
            }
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
                        if(game.Count!=count||age>(game.FirstSit?2.05f:pose=="stretch"?2.55f:1.65f))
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
                if(Landed && game.TakeOpening()){pose="sit";age=0;input=Vector2.zero;}
                Require(game.Count>=count&&game.Count<=8,"Score moved backwards or exceeded eight");
                Require(game.Elapsed>=time&&game.Elapsed<=45,"Invalid clock");
                Require(game.Progress>=0&&game.Progress<=1&&Array.IndexOf(Requests,game.Request)>=0,"Broken cue");
                Require(!float.IsNaN(Position.sqrMagnitude)&&Position.sqrMagnitude<1e6f,"Invalid position");
                Require(game.Count!=8||(!game.HasTarget&&game.FinishTime>0),"Finished with a target");
                if(profile==4)Require(game.Count<=2,"Jump alone earned a later pose");
                if(profile==9)Require(game.Count==0,"Free points behind wall");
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
            StudentMotion.CheckOpeningReactions();
            ClassRound.CheckCrossing();
            CheckFirstPortrait();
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
