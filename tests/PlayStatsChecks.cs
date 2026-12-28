using System;
using System.Collections.Generic;
using Hummer.Game;

class PlayStatsChecks
{
    static void Main()
    {
        var events=new List<(string name,string mode,int value)>();
        var s=new PlayStats((name,mode,value)=>events.Add((name,mode,value)));
        void Check(string name,int expected,string mode=null,int value=-1)
        {
            int actual=events.FindAll(e=>e.name==name&&(mode==null||e.mode==mode)&&e.value==value).Count;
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
        s.Event("Class Finished",0);Check("Class Finished",1,PlayStats.Class,0);
        s.Enter(PlayStats.Class);Steps(60*11,true,true);
        Check("Class Replay",1);Check("Played 30s",0);
        Steps(60,true,true);Check("Played 30s",1);
        s.Event("Class Finished",8);Check("Class Finished",1,PlayStats.Class,8);
        s.Enter(PlayStats.Story);Steps(3000,false);
        Check("Play Started",2);
        Steps(60*20,true);
        s.Event("Friend Invited",2);Check("Friend Invited",1,PlayStats.Story,2);
        // Exactly 50s credited. The last input tick counts toward the 600
        // tick allowance. Only 599 idle ticks should count, even across modes.
        Steps(599,false,false,true);Check("Played 1m",0);
        Steps(1,false,false,true);Check("Played 1m",0);
        Steps(12000,false,false,true);Check("Played 1m",0);
        Steps(1,true);Check("Play Started",3);Check("Played 1m",1,PlayStats.Story);
        s.Enter(PlayStats.Free);Steps(15000,true,false,true);
        Check("Play Started",4);Check("Mode Opened",8);
        Check("Play Started",1,PlayStats.Free);
        Check("Class Replay",1);Check("Played 30s",1);Check("Played 1m",1);Check("Played 3m",1);
        Console.WriteLine("PASS title, clock, retries, mode switches, idle cap and play milestones");
    }
}
