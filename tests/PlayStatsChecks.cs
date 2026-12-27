using System;
using System.Collections.Generic;
using Hummer.Game;

class PlayStatsChecks
{
    static void Main()
    {
        var events=new List<string>();
        var s=new PlayStats((name,mode,value)=>events.Add(name+"/"+mode));
        void Check(string name,int expected)
        {
            int actual=events.FindAll(e=>e==name||e.StartsWith(name+"/")).Count;
            if(actual!=expected)throw new Exception(name+" count "+actual+" expected "+expected);
        }
        void Steps(int n,bool input,bool timed=false,bool free=false)
        {
            for(int i=0;i<n;i++)s.Step(free,input,timed);
        }
        s.Enter(PlayStats.Studio);Steps(12000,true);
        s.Enter(PlayStats.Class);Steps(3600,false);
        Steps(1,true); // jump preparation is not a round start
        Check("Play Started",0);
        s.Enter(PlayStats.Class);Steps(60*18,true,true);
        Check("Play Started",1);Check("Class Replay",0);
        s.Enter(PlayStats.Class);Steps(60*11,true,true);
        Check("Class Replay",1);Check("Played 30s",0);
        Steps(60,true,true);Check("Played 30s",1);
        s.Enter(PlayStats.Story);Steps(3000,false);
        Check("Play Started",2);
        Steps(1,true);Steps(12000,false);
        Check("Played 1m",0);
        Steps(1,false,false,true);Steps(60*15,true,false,true);Steps(60*10,true);
        Check("Play Started",3);Check("Played 1m",1);
        s.Enter(PlayStats.Free);Steps(15000,true,false,true);
        Check("Play Started",4);Check("Mode Opened",8);
        Check("Play Started/Free roam",1);
        Check("Class Replay",1);Check("Played 30s",1);Check("Played 1m",1);Check("Played 3m",1);
        Console.WriteLine("PASS title, clock, retries, mode switches, idle cap and play milestones");
    }
}
