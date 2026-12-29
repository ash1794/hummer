using System;
using System.Collections.Generic;
using UnityEngine;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    [Serializable] internal sealed class AdventureSave
    {
        [Serializable] public sealed class Place
        {
            public float x,z,angle;
            public bool onReadingLedge;
        }

        [Serializable] public sealed class Mark
        {
            public string type;
            public int index;
            public Mark(string type,int index) { this.type=type; this.index=index; }
        }

        [Serializable] public sealed class Wallet
        {
            public int coins,earned,best,longest,combos,worn=-1;
            public int Lifetime => Math.Max(earned,coins);
            public string style="";
            public List<string> bestLine=new List<string>(),discoveries=new List<string>();
            public int Outfit => worn>=0?worn:style=="sky"?-1:-2;

            // Award only the spendable delta. Report a crossed threshold to the
            // event that earned it, never to another chain sharing this wallet.
            public int Credit(int amount,out string unlock)
            {
                int before=coins, prior=Lifetime;
                coins+=Math.Min(Math.Max(0,amount),999999999-before);
                earned=Money(prior+(coins-before));
                unlock=null;
                for (int i=0;i<Costs.Length;i++)
                    if (Costs[i]>prior && Costs[i]<=earned) unlock=Name(i);
                return coins-before;
            }

            public bool Spend(int amount)
            {
                if(amount<=0 || coins<amount)return false;
                earned=Lifetime;
                coins-=amount;
                return true;
            }

            public bool Select(int index)
            {
                if (index < -2 || index>=Costs.Length || (index>=0 && Lifetime<Costs[index])) return false;
                worn=Math.Max(-1,index);
                style=index==-1?"sky":"";
                return true;
            }
            public void Restore()
            {
                coins=Money(coins);
                earned=Math.Max(coins,Money(earned));
                best=Money(best);
                longest=Money(longest);
                combos=Money(combos);
                if (!Select(Outfit)) Select(style=="sky"?-1:-2);
                if (bestLine==null || best==0) bestLine=new List<string>();
                if (bestLine.Count>8) bestLine.RemoveRange(8,bestLine.Count-8);
                bestLine.RemoveAll(id=>!AdventureCombo.IsMove(id));
                if (discoveries==null) discoveries=new List<string>();
                var seen=new HashSet<string>();
                discoveries.RemoveAll(link=>!AdventureCombo.IsLink(link) || !seen.Add(link));
            }
        }

        // Indices 0..3 are permanent save IDs. Sky precedes the earned set.
        internal static readonly int[] Costs={30,140,360,720};
        static readonly int[] Palette={0x3574aa,0xc3332b,0x634678,0x17747a,0xd68b2e};
        static readonly string[] Names={"Sky","Brick","Jamun","Peacock","Marigold"};
        public static string Name(int id) => id>=-1 && id<Costs.Length?Names[id+1]:"";
        public static Color Swatch(int id) => id>=-1 && id<Costs.Length?RGB(Palette[id+1]):Color.clear;
        public static int Money(int value) => Math.Min(Math.Max(0,value),999999999);

        public int version;
        public bool physical,finished;
        public List<int> friends,found,climbs,visits;
        public Wallet purse;
        public LeafRound leaves;
        public Place player;
        public Mark target;

        static List<int> Clean(List<int> source,int count)
        {
            var result=new List<int>();
            if (source!=null) foreach (int id in source)
                if (id>=0 && id<count && !result.Contains(id)) result.Add(id);
            return result;
        }
        // The title uses a clean snapshot. Do not restore a motor, mutate
        // an invitation or load the campus for a brand-new player.
        internal static string StoryHint(AdventureSave save)
        {
            const string start="Meow to Chai. Invite 5 cats to nap.";
            if(save?.friends==null || save.friends.Count==0)return start;
            var cast=AdventureData.Load().friends;
            var met=Clean(save.friends,cast.Length);
            if(met.Count==0)return start;
            if(met.Count==cast.Length)
                return save.finished?"Sunset nap complete. Revisit campus.":"Meet the cats at the amphitheatre.";
            int i=save.target?.type=="cat"?save.target.index:-1;
            if(i<0 || i>=cast.Length || met.Contains(i))
            {
                i=0;
                while(met.Contains(i))i++;
            }
            return met.Count+" of "+cast.Length+" invited. Find "+cast[i].name+".";
        }

        public static AdventureSave Read(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return null;
            // Unity's FromJson instantiates an absent nested position at
            // (0,0,0). Overwrite preserves the missing field so Restore
            // chooses the campus spawn for a wallet-only save.
            var save=new AdventureSave {
                player=new Place {x=float.NaN,z=float.NaN,angle=float.NaN}
            };
            try { JsonUtility.FromJsonOverwrite(raw,save); }
            catch (ArgumentException) { return null; }
            if (save.player!=null && !(float.IsFinite(save.player.x) && float.IsFinite(save.player.z) &&
                float.IsFinite(save.player.angle))) save.player=null;
            if (save.version!=1 || (save.player==null && save.friends==null && save.found==null &&
                save.climbs==null && save.visits==null && save.purse==null)) return null;
            save.purse=save.purse??new Wallet();
            save.purse.Restore();
            return save;
        }

        public Vector3 Restore(AdventureData map,CampusMotor motor)
        {
            version=1;
            purse=purse??new Wallet();
            leaves=leaves??new LeafRound();
            leaves.Restore();
            friends=Clean(friends,map.friends.Length);
            found=Clean(found,map.wings.Length);
            climbs=Clean(climbs,map.perches.Length);
            visits=Clean(visits,map.rooms.Length);
            finished=finished && friends.Count==map.friends.Length;
            if (!physical && player!=null) { player.x*=map.plan; player.z*=map.plan; }
            physical=true;
            var p=player;
            var b=map.limit;
            if (p!=null && Mathf.Abs(p.angle)<500 && p.x>=b.west+.25f && p.x<=b.east-.25f &&
                p.z>=b.north+.25f && p.z<=b.south-.25f)
            {
                var position=new Vector3(-p.x,0,p.z);
                // Early saves captured a constant heading before the first step.
                // Migrate just that untouched spawn. A player's own facing persists.
                if (friends.Count==0 && (position-map.spawn).sqrMagnitude < .000001f &&
                    Mathf.Abs(p.angle-154*Mathf.Deg2Rad)<.00001f)
                    p.angle=-AdventureData.Bearing(map.spawn,map.friends[0].at);
                for (int i=0;i<map.friends.Length;i++)
                {
                    var cat=map.friends[i];
                    if (!cat.ledge || !map.shelf.Contains(position,.16f) || p.onReadingLedge || friends.Contains(i)) continue;
                    position=cat.foot;
                    p.x=-position.x;
                    p.z=position.z;
                    p.angle=Mathf.PI-map.shelfYaw;
                }
                if (motor!=null) position.y=motor.Height(position.x,position.z);
                else if (p.onReadingLedge && map.shelf.Contains(position,.16f)) position.y=map.shelf.at.y;
                if (position.y<5) return position;
            }
            player=new Place {x=-map.spawn.x,z=map.spawn.z,
                angle=-AdventureData.Bearing(map.spawn,map.friends[0].at)};
            return map.spawn;
        }

        public bool Valid(AdventureData map,string type,int i)
        {
            if (i<0) return false;
            switch (type)
            {
                case "cat": return i<map.friends.Length && !friends.Contains(i);
                case "butterfly": return i<map.wings.Length && !found.Contains(i);
                case "perch": return i<map.perches.Length && !climbs.Contains(i);
                case "room": return i<map.rooms.Length;
                case "stage": return i==0 && !finished;
                default: return false;
            }
        }

        public void Advance(AdventureData map)
        {
            if (target!=null && Valid(map,target.type,target.index)) return;
            for (int i=0;i<map.friends.Length;i++)
                if (!friends.Contains(i)) { target=new Mark("cat",i); return; }
            target=finished?null:new Mark("stage",0);
        }
    }

    // Keep a private snapshot after storage failure. Only an explicit fresh
    // start can replace an unreadable record. The editor parity tests use a
    // separate in-memory slot and cannot write a player's progress.
    internal sealed class AdventureSlot
    {
        const string Key="hummer.campus.v1", RoamKey="hummer.roam", StudioKey="hummer.studio.sky";
        public static readonly AdventureSlot Current=new AdventureSlot();
        readonly bool isolated;
        bool blocked,unavailable,roaming;
        string memory="",last;
        int previous=-1,fitting=-2;
        AdventureSlot() { isolated=false; }
#if UNITY_EDITOR
        public AdventureSlot(string seed) { isolated=true; memory=seed??""; }
#endif

        public AdventureSave Read(bool fresh=false)
        {
            if (!isolated && !unavailable)
            {
                try
                {
                    last=PlayerPrefs.GetString(Key,"");
                    bool damaged=last.Length>0 && AdventureSave.Read(last)==null;
                    if (!damaged && !blocked) memory=last;
                    blocked=damaged && !fresh;
                    roaming=PlayerPrefs.GetInt(RoamKey,0)!=0;
                    fitting=PlayerPrefs.GetInt(StudioKey,0)==1?-1:-2;
                }
                catch (Exception) { unavailable=true; }
            }
            return fresh?null:AdventureSave.Read(memory);
        }
        public bool Temporary => blocked || unavailable;
        public bool Roaming
        {
            get => roaming;
            set
            {
                roaming=value;
                if (isolated || unavailable) return;
                try { PlayerPrefs.SetInt(RoamKey,value?1:0); PlayerPrefs.Save(); }
                catch (Exception) { unavailable=true; }
            }
        }
        public void Write(AdventureSave state)
        {
            memory=JsonUtility.ToJson(state);
            if (isolated || Temporary) return;
            try
            {
                if (PlayerPrefs.GetString(Key,"")!=last) { unavailable=true; return; }
                PlayerPrefs.SetString(Key,memory);
                PlayerPrefs.Save();
                last=memory;
            }
            catch (Exception) { unavailable=true; }
        }
        public int Outfit => Read()?.purse.Outfit??fitting;
        public bool Toggle(bool on)
        {
            var state=Read();
            var wallet=state?.purse??new AdventureSave.Wallet();
            int current=state==null?fitting:wallet.Outfit;
            if (!on && current!=-2) previous=current;
            if (!wallet.Select(on?previous:-2)) wallet.Select(-1);
            fitting=wallet.Outfit;
            if (state!=null) Write(state);
            else if (!isolated && !Temporary)
            {
                // Choosing Sky before the first walk must not create a phantom adventure save.
                try { PlayerPrefs.SetInt(StudioKey,fitting==-1?1:0); PlayerPrefs.Save(); }
                catch (Exception) { unavailable=true; }
            }
            return fitting!=-2;
        }
    }
}
