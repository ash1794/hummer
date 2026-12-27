using System;

namespace Hummer.Game
{
    // One instance lasts for the page. No identifiers, save data or input
    // history. Only transitions out of the fixed-step game loop cross into JS.
    internal sealed class PlayStats
    {
        public const string Class="Late to class", Story="Adventure", Free="Free roam", Studio="Meet Hummer";
        readonly Action<string,string,int> send;
        string mode;
        bool started, playedClass;
        int active, recent;
        const int Hz=60;

        public PlayStats(Action<string,string,int> sink) { send=sink; }
        public void Enter(string next)
        {
            started=false;
            recent=0;
            OpenMode(next);
        }
        void OpenMode(string next)
        {
            mode=next;
            Event("Mode Opened");
        }

        // Switching the objective during a walk does not start another run.
        // Pauses, menus, photos and cutscenes don't call Step. Cap idle time
        // between controls so a sleeping cat cannot earn a play milestone.
        public void Step(bool free, bool input, bool classClock)
        {
            if(mode==null||mode==Studio)return;
            if(mode!=Class&&free!=(mode==Free))OpenMode(free?Free:Story);
            if(!started)
            {
                if(mode==Class ? !classClock : !input)return;
                started=true;
                Event("Play Started");
                if(mode==Class)
                {
                    if(playedClass)Event("Class Replay");
                    playedClass=true;
                }
            }
            if(input)recent=10*Hz;
            if(recent<=0||active>=180*Hz)return;
            recent--;
            active++;
            if(active==30*Hz)Event("Played 30s");
            if(active==60*Hz)Event("Played 1m");
            if(active==180*Hz)Event("Played 3m");
        }

        public void Event(string name,int count=-1) { send(name,mode,count); }
    }
}
