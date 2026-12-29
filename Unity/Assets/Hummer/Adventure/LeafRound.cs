using System;
using UnityEngine;

namespace Hummer.Game
{
    // Stable save IDs. Centres are in Unity's reflected world, on open ground
    // checked against CampusMotor. Camera, route and encounter share a centre.
    [Serializable]
    internal sealed class LeafRound
    {
        internal const int Count=6, Goal=3, Pins=3, Pay=5, Nearby=15, Far=25, LocalMetres=70;
        internal static readonly string[] Names={
            "Mess Lawns","Dhaba","Sunken Field","Library Lawns","RH 2","Atrium"
        };
        internal enum Air { Breeze, Crosswind, Eddy }
        internal static readonly Air[] Winds={
            Air.Breeze, Air.Crosswind, Air.Eddy, Air.Breeze, Air.Eddy, Air.Crosswind
        };
        internal static string WindLabel(int id) => Winds[id] switch {
            Air.Crosswind=>"Crosswind", Air.Eddy=>"Swirl", _=>"Breeze"
        };
        internal static readonly Vector3[] Sites={
            new Vector3(22,0,163.6f), new Vector3(127,0,133), new Vector3(116,-2,14),
            new Vector3(-9,0,-71), new Vector3(-98,0,37), new Vector3(20,.02f,240)
        };

        // 0 = first outing, -1 = deliberately roaming, 1..6 = selected patch.
        public int follow, known, last, best, outings, turned;
        public int[] pins=new int[Count];

        // Quote in the same rounded metres as the marker. Walking is
        // always free. One marked patch funds a local wake, not a long leg.
        internal static int Metres(Vector3 player,int id) => Mathf.RoundToInt(Vector3.Distance(player,Sites[id])*.6f);
        internal static int Fare(Vector3 player,int id) => Metres(player,id)>LocalMetres?Far:Nearby;
        internal static bool Valid(int id) => id>=0 && id<Count;
        internal bool Marked(int id) => Valid(id) && pins[id]==Pins;
        internal bool Familiar(int id) => Valid(id) && (known & (1<<id))!=0;
        internal int Marks
        {
            get { int n=0; for(int i=0;i<Count;i++) if(Marked(i)) n++; return n; }
        }
        internal int FamiliarCount
        {
            get { int n=0; for(int i=0;i<Count;i++) if(Familiar(i)) n++; return n; }
        }
        internal int Focus => follow>0 ? follow-1 : -1;
        internal bool ReadWind => known!=0;
        internal bool CallWind => (known & (known-1))!=0;
        internal bool CanTurn(int id) => Valid(id) && !Marked(id) && CallWind && (turned & (1<<id))==0;
        internal bool CanNap => Marks>=Goal;

        internal void Restore()
        {
            known &= (1<<Count)-1;
            turned &= (1<<Count)-1;
            if (pins==null) pins=new int[Count];
            else if (pins.Length!=Count) Array.Resize(ref pins,Count);
            for(int i=0;i<Count;i++)
            {
                if(pins[i]<0 || pins[i]>Pins) pins[i]=0;
                if(Marked(i)) known|=1<<i;
            }
            if(!CallWind)turned=0;
            if(follow < -1 || follow>Count || Marked(Focus)) follow=0;
            if(last<Goal || last>Count) last=0;
            if(best<Goal || best>Count) best=0;
            best=Math.Max(best,last);
            outings=Math.Clamp(outings,0,999999);
        }

        internal int Nearest(Vector3 point)
        {
            int index=-1;
            float shortest=float.MaxValue;
            for(int i=0;i<Count;i++)
            {
                if(Marked(i))continue;
                float d=(Sites[i]-point).sqrMagnitude;
                if(d<shortest){shortest=d;index=i;}
            }
            return index;
        }

        internal bool Choose(int id)
        {
            if(!Valid(id)||Marked(id))return false;
            follow=id+1;
            return true;
        }

        // Contact consumes exactly one pending flight. The caller commits the
        // wallet and the updated pins together, before publishing feedback.
        internal bool Pin(int id,Vector3 player)
        {
            if(!Valid(id)||Focus!=id||Marked(id))return false;
            if(++pins[id]==Pins)
            {
                known|=1<<id;
                follow=Nearest(player)+1;
            }
            return true;
        }

        internal bool Finish()
        {
            int n=Marks;
            if(n<Goal)return false;
            best=Math.Max(best,n);
            last=n;
            outings=Math.Min(outings+1,999999);
            Array.Clear(pins,0,Count);
            turned=0;
            follow=-1;
            return true;
        }
    }
}
