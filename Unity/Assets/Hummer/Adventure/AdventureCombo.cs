using System;
using System.Collections.Generic;
using UnityEngine;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    // A pose, an invitation and a landing have independent timing. The start
    // remembers who asked. The payoff uses the surface and listeners at the
    // characteristic frame, even if Hummer has left the original spot.
    internal sealed class AdventureCombo
    {
        internal struct Context
        {
            public string area,room,site,heard,bench,perch;
            public bool grass,elevated,book,tea,gathering,near;
            public Spot spot;
            public Action<string> replyToCat;

            public static Context Sample(AdventureData map,Room inside,Vector3 p,string area,float ground)
            {
                var f=new Context { area=area, room=inside?.slug, site=inside?.slug??area,
                    elevated=p.y-ground>.54f, grass=inside==null && map.Grass(p,ground) };
                if (inside!=null)
                {
                    foreach (var spot in inside.spots)
                        if (Mathf.Abs(p.y-spot.at.y)<.16f && Distance(p,spot.at)<spot.radius) { f.spot=spot; break; }
                    if (f.elevated) foreach (var book in inside.books)
                    {
                        if (Mathf.Abs(p.y-book.at.y)>.09f) continue;
                        float c=Mathf.Cos(book.yaw),s=Mathf.Sin(book.yaw);
                        var d=p-book.at;
                        if (Mathf.Abs(d.x*c-d.z*s)<.46f && Mathf.Abs(d.x*s+d.z*c)<.34f) { f.book=true; break; }
                    }
                }
                else
                {
                    foreach (var seat in map.benches)
                        if (Mathf.Abs(p.y-seat.at.y)<.04f && seat.Contains(p)) { f.site=f.bench=seat.name; break; }
                    if (f.elevated) foreach (var cap in map.perches)
                        if (Mathf.Abs(p.y-cap.at.y)<.075f && Distance(p,cap.at)<1.7f) { f.site=f.perch=cap.name; break; }
                }
                return f;
            }
        }

        readonly struct Reward
        {
            public readonly string id,label,link,next,hint;
            public readonly int points;
            public Reward(string id,string label,int points,string link=null,string next=null,string hint=null)
            {
                this.id=id; this.label=label; this.points=points;
                this.link=link; this.next=next; this.hint=hint;
            }
        }

        static readonly HashSet<string> Moves=new HashSet<string>{
            "meow","purr","pounce","nap","roll","groom","stretch","sit","loaf","landing","climb","bench","perch","soft","leap","race"
        };
        static readonly HashSet<string> Links=new HashSet<string>{
            "Fast friends","Office hours","Study break","Standing ovation","Sun salutation","Front-row seat",
            "Room with a view","Clean sweep","Soft landing","Encore","Final answer","Bedtime ritual","Duet",
            "Take a bow","Golden hour","Lunch break","Chai for three","Mess Lawns portrait"
        };
        public static bool IsMove(string id) => Moves.Contains(id);
        public static string LandingName(string id) => id switch {
            "landing"=>"Jump", "climb"=>"Ledge catch", "bench"=>"Bench landing",
            "perch"=>"High landing", "soft"=>"Lawn landing", "leap"=>"Running leap",
            "race"=>"Race landing", _=>null
        };
        public static bool IsLink(string id) => Links.Contains(id);

        const float Window=6;
        readonly AdventureSave.Wallet purse;
        readonly AdventureData map;
        readonly Action save;
        readonly HashSet<string> seen=new HashSet<string>();
        readonly Dictionary<string,double> cooled=new Dictionary<string,double>();
        readonly List<string> line=new List<string>(8);
        double clock,seconds,receipt,grace,flightAge;
        int baseScore,count;
        string prize;
        bool flight,caught,pounce,judged,earned;
        string previousMove,previousId,previousSite,listener;
        string suggestion,suggestionHint;
        Move pending;
        Friend invitation,race;
        bool greeted;
        public bool Active { get; private set; }
        public int Count => Active?count:0;
        public int SessionBest { get; private set; }
        public int Total => Math.Min(5,count)*baseScore;
        public float Remaining => Mathf.Clamp01((float)seconds/Window);
        public string Score { get; private set; }="";
        public string Hint { get; private set; }="";
        public string NextMove { get; private set; }="";
        public string Link { get; private set; }="";
        public string Kind { get; private set; }="";
        public int Event { get; private set; }
        public int Amount { get; private set; }

        public AdventureCombo(AdventureData map,AdventureSave.Wallet purse,Action save)
        {
            this.map=map; this.purse=purse; this.save=save;
        }

        static string SpotName(string room,string move)
        {
            switch (room)
            {
                case "library": return move=="nap"?"Window nap":"Quiet reading";
                case "dining": return move=="sit"?"Saved a seat":"Sunny sill";
                case "lecture": return move=="meow"?"Class comment":"Front row";
                case "auditorium": return move=="meow"?"Mic check":"Curtain call";
                case "student": return move=="sit"?"Movie night":"Courtyard nap";
                case "commons": return move=="loaf"?"Blue armchair":"Study stretch";
                default: return null;
            }
        }

        Reward Evaluate(Move move,Context f)
        {
            string id=move.id,prev=previousMove;
            bool same=f.site==previousSite,heard=same && f.heard!=null && listener==f.heard;
            bool bench=f.bench!=null,stage=f.room=="auditorium",desk=f.room=="lecture";
            bool quiet=f.room=="library" || f.room=="commons";
            if (invitation?.action==id) return new Reward("invite","Hello "+invitation.name,10,null,"purr");
            if (f.book && move.rest)
                return new Reward("bookmark","Living bookmark",7,same && prev=="landing"?"Study break":null);
            if (f.spot?.action==id)
            {
                string link=stage && id=="roll" && prev=="meow" && same?"Standing ovation":
                    desk && id=="meow" && prev=="sit" && same?"Final answer":
                    prev=="landing" && quiet?"Study break":prev=="landing" && f.room=="dining"?"Lunch break":null;
                bool mic=stage && id=="meow";
                return new Reward("spot:"+id,SpotName(f.room,id),11,link,mic?"roll":"purr",mic?"Lounge on stage":null);
            }
            if (id=="meow" && f.heard!=null)
            {
                string label=f.gathering?"Photobomb":f.tea?"A little wave":quiet?"A reader looks up":"Student hello";
                string hint=f.gathering?"Sit for a photo":f.tea?"Sit for chai":quiet?"Sit quietly":"Sit for a slow blink";
                return new Reward("greet",label,8,null,"sit",hint);
            }
            if (id=="purr" && f.heard!=null)
                return new Reward("trust","Heard a purr",7,heard && (prev=="meow" || prev=="sit")?"Fast friends":null,"loaf","Rest to finish");
            if (id=="sit" && prev=="meow" && heard)
            {
                string link=f.gathering?"Mess Lawns portrait":f.tea?"Chai for three":quiet?"Study break":"Office hours";
                return new Reward("blink",f.gathering?"Held still":"Slow blink",8,link,"purr","Purr while they listen");
            }
            if (id=="sit" && bench)
                return new Reward("bench-sit","Bench watch",6,previousId=="bench" && same?"Front-row seat":null,"stretch");
            if (id=="meow" && stage) return new Reward("stage","Centre stage",6,null,"roll");
            if (id=="meow" && f.area=="Atrium") return new Reward("echo","Atrium echo",7,null,"roll");
            if (id=="meow" && f.perch!=null)
                return new Reward("lookout","Lookout call",9,prev=="landing"?"Room with a view":null,"groom");
            if (id=="purr" && f.area=="Dhaba") return new Reward("chai","Chai break",6,null,"sit");
            if (id=="sit" && desk) return new Reward("class","Class is in",6,null,"meow","Speak up");
            if (id=="roll" && stage && prev=="meow" && same)
                return new Reward("stage-roll","Curtain call",8,"Standing ovation","sit");
            if (id=="roll" && f.grass) return new Reward("lawn","Lawn break",6,prev=="landing"?"Soft landing":null,"stretch","Full stretch");
            if (id=="roll" && f.area=="Amphitheatre") return new Reward("bow","Curtain call",7,prev=="meow"?"Encore":null,"stretch");
            if (id=="roll") return new Reward(id,move.label,4,null,"stretch");
            if (id=="stretch")
            {
                string link=prev=="roll"?(stage?"Take a bow":"Sun salutation"):previousId=="bench" && same?"Golden hour":null;
                return new Reward(id,bench?"Bench stretch":f.grass?"Lawn stretch":"Long stretch",bench || f.grass?8:5,link,"groom","Wash up");
            }
            if (id=="groom") return new Reward(id,quiet?"Study break":"Paw wash",quiet?8:5,prev=="stretch"?"Clean sweep":null,"loaf","Rest to finish");
            if (move.rest) return new Reward(id,quiet?"Library rest":bench?"Bench nap":move.label,quiet || bench?7:3,prev=="groom"?"Bedtime ritual":null);
            return new Reward(id,move.label,id=="purr"?3:2,null,id=="sit"?"purr":id=="purr"?"stretch":"sit");
        }

        void Emit(string kind,int amount)
        {
            Kind=kind;
            Amount=amount;
            Event++;
            receipt=kind=="move"?1.56:kind=="unlock"?3.75:2.4;
            save();
        }

        void Credit(int amount)
        {
            purse.Credit(amount,out var unlocked);
            if (unlocked!=null) prize=unlocked;
        }

        public void Finish(bool miss=false)
        {
            pending=null;
            flight=false;
            invitation=race=null;
            if (!Active) return;
            Active=false;
            seconds=0;
            Hint=NextMove="";
            int total=Total;
            if (!miss)
            {
                Credit(total-baseScore);
                if (total>purse.best || total==purse.best && line.Count>purse.bestLine.Count)
                    purse.bestLine=new List<string>(line);
                SessionBest=Math.Max(SessionBest,total);
                purse.best=Math.Max(purse.best,total);
                purse.longest=Math.Max(purse.longest,count);
                // One bank can contain any number of named links, including none.
                if (count>=2) purse.combos=AdventureSave.Money(purse.combos+1);
            }
            Score=miss?baseScore+" coins kept":total+" coins banked";
            if (!miss && Link.Length>0) Score=Link+"\n"+Score;
            if (!miss && prize!=null) Score+=(Link.Length>0?" · ":"\n")+prize+" bandana unlocked";
            Emit(miss?"miss":prize==null?"bank":"unlock",miss?baseScore:total);
            previousId=previousMove=previousSite=listener=null;
            seen.Clear();
        }

        bool Earn(Reward item,string move,Context f,string caption)
        {
            string id=item.id;
            string subject=id=="greet" || id=="trust" || id=="blink"?f.heard:f.bench??f.perch??f.site;
            string key=id+"@"+subject;
            if (seen.Contains(key) || cooled.TryGetValue(key,out double until) && until>clock ||
                previousMove==move && previousId==id && previousSite==f.site) return false;
            if (!Active)
            {
                Active=true;
                line.Clear();
                baseScore=count=0;
                prize=null;
            }
            seen.Add(key);
            cooled[key]=clock+22;
            Link=item.link??"";
            if (Link.Length>0 && !purse.discoveries.Contains(Link)) purse.discoveries.Add(Link);
            int points=item.points+(Link.Length>0?5:0);
            baseScore+=points;
            Credit(points);
            count++;
            if (line.Count<8) line.Add(id=="climb"?"climb":caption);
            Score=(Link.Length>0?Link:item.label)+"\n"+baseScore+" × "+Math.Min(5,count)+" = "+Total;
            bool tutorial=Link=="Sun salutation" && purse.longest<3;
            suggestion=tutorial?"loaf":item.next;
            suggestionHint=tutorial?"Sphinx to finish":item.hint;
            seconds=Window;
            previousId=id;
            previousMove=move;
            previousSite=f.site;
            listener=f.heard;
            if (id=="trust" || id=="blink") f.replyToCat?.Invoke(id);
            Emit("move",points);
            if (map.Find(move)?.rest==true)
            {
                Finish();
                if (id=="bookmark" || id.StartsWith("spot:",StringComparison.Ordinal)) Score=item.label+" · "+Score;
            }
            return true;
        }

        public void Start(string action,Friend invite)
        {
            invitation=invite;
            greeted=false;
            pending=map.Find(action);
            if (pending?.scoreAt<0) pending=null;
            earned=judged=false;
            if (action=="pounce") Takeoff(true,invite);
        }
        // A requested move may reach its score beat before the cat
        // accepts it. Only Welcome can confirm this particular greeting.
        public void Accepted(Friend cat)
        {
            if (pending?.id!=cat.action || judged) return;
            invitation=cat;
            greeted=true;
        }
        public void Declined() { grace=Math.Max(1.15,grace); }

        void Takeoff(bool isPounce,Friend invite)
        {
            flight=true;
            caught=false;
            pounce=isPounce;
            race=invite;
            flightAge=0;
        }
        void Land(Context f,float speed)
        {
            flight=false;
            Reward item;
            if (caught) item=new Reward("climb","Ledge catch",12,null,"meow","Call from above");
            else if (f.bench!=null) item=new Reward("bench","Bench landing",10,null,"sit","Sit on the bench");
            else if (f.perch!=null || f.elevated) item=new Reward("perch","High landing",8,null,"stretch");
            else if (race!=null) item=new Reward("race","Race "+race.name,10,null,"roll");
            else if (f.grass) item=new Reward("soft","Lawn landing",5,null,"roll","Lounge on the grass");
            else if (pounce) item=new Reward("pounce","Pounce",4,null,"roll");
            else if (speed>.1f) item=new Reward("leap","Running leap",3,null,"sit");
            else return;
            Earn(item,"landing",f,pounce?"pounce":item.id);
        }

        void Cue(string id,string text=null)
        {
            NextMove=id??"";
            Hint=text??map.Find(id)?.label??"";
        }
        public void Step(float dt,string action,float age,float speed,bool takeoff,bool air,bool landed,
            bool catchEvent,bool miss,Context f)
        {
            // Keep the source clock's double-precision 60 Hz interval. A
            // rounded float can expire a bank receipt or cooldown a tick early.
            double delta=dt==1f/60f?1.0/60.0:dt;
            clock+=delta;
            bool holding=false;
            if ((receipt-=delta)<=0 && Kind!="")
            {
                Kind="";
                if (!Active) Score=Link="";
            }
            if (miss) Finish(true);
            if (takeoff && !flight && !miss) Takeoff(false,null);
            if (flight)
            {
                flightAge+=delta;
                if (catchEvent) caught=true;
                if (landed) Land(f,speed);
                else if (flightAge>3 && !air) flight=false;
                else holding=flightAge<1.6;
            }
            if (pending?.id!=action) pending=null;
            if (pending!=null)
            {
                var move=pending;
                if (!judged && age>=move.scoreAt && (invitation==null || greeted))
                {
                    judged=true;
                    earned=Earn(Evaluate(move,f),action,f,action);
                }
                if (earned && age<Mathf.Min(move.duration,move.scoreAt+(action=="sit"?1.2f:7))) holding=true;
            }
            if (grace>0) { grace-=delta; holding=true; }
            if (Active)
            {
                if (!holding) seconds-=delta;
                if (seconds<=0 && !(pending!=null && !judged && age+seconds>=0)) Finish();
            }
            if (Active)
            {
                if (count>=4 && suggestion=="purr" && suggestionHint==null) Cue("loaf","Rest to finish");
                else Cue(suggestion,suggestionHint);
            }
            else if (receipt>0) Cue(null);
            else if (f.book) Cue("nap","Keep their place");
            else if (f.spot!=null) Cue(f.spot.action);
            else if (f.near) Cue("meow","Meow hello");
            else if (f.bench!=null) Cue("stretch","Stretch on the bench");
            else if (f.perch!=null) Cue("meow","Call from above");
            else if (f.grass && (f.area=="Mess Lawns" || f.area=="Sunken Field")) Cue("roll","Lounge in the grass");
            else Cue(null);
        }
    }
}
