using System;
using System.Text;
using UnityEngine;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    /// <summary>The saved adventure, advanced by the same fixed tick as the player motor.</summary>
    public sealed class CampusAdventure : IDisposable
    {
        const double Finale=6;
        readonly AdventureData map;
        readonly AdventureSlot slot;
        readonly AdventureSave state;
        readonly AdventureCombo combo;
        readonly CampusMotor motor;
        readonly AdventureTrail trail;
        readonly CampusFriends friends;
        readonly CampusWings wings;
        readonly CampusPrints prints;
        readonly CampusListeners listeners;
        readonly GameObject outside;
        Vector3 player,grounded;
        Room inside,door;
        Friend nearby;
        string lastAction="",prompt="",objective="",journal;
        bool dirty,disposed,free,carried,wasAir,ignoreJump,jumpQueued;
        string queuedAction,blockedAction;
        float lastAge,saveAge,time,messageTime;
        double endingTime=-1;

        public static bool HasSave => AdventureSlot.Current.Read()!=null;
        public static int SavedBandana => AdventureSlot.Current.Outfit;
        public static Color SavedBandanaColor => AdventureSave.Swatch(SavedBandana);
        public static bool ToggleCloth(bool on) => AdventureSlot.Current.Toggle(on);
        public bool SessionOnly => slot.Temporary;
        public Vector3 Spawn { get; }
        public float SpawnYaw { get; }
        public float Yaw { get; set; }
        public Vector3 Stage => map.stage;
        public float StageYaw => -2.274f;
        public bool Finished => state.finished;
        public bool Ending => endingTime>=0;
        public float EndingTime => (float)endingTime;
        public float Sunset { get; private set; }
        public int Friends => state.friends.Count;
        public int Butterflies => state.found.Count;
        public int Perches => state.climbs.Count;
        public int Coins => state.purse.coins;
        public int SessionBest => combo.SessionBest;
        public int Best => state.purse.best;
        public int Longest => state.purse.longest;
        public int Combos => state.purse.combos;
        public int Combo => combo.Count;
        public int Total => combo.Total;
        public float Remaining => combo.Remaining;
        public string Score => Ending?"":combo.Score;
        public string Link => combo.Link;
        public int ScoreEvent => combo.Event;
        public string ScoreKind => combo.Kind;
        public int Bandana => state.purse.Outfit;
        public string BandanaName => AdventureSave.Name(Bandana);
        public Color BandanaColor => AdventureSave.Swatch(Bandana);
        public string DoorSlug => door?.slug??"";
        public string DoorName => door?.name??"";
        public Vector3 DoorDirection => door==null?Vector3.zero:new Vector3(-door.nx,0,-door.nz);
        public string Request { get; private set; }="";
        static bool StoryTarget(string type) => type=="cat" || type=="stage";
        public string Objective => Ending || inside!=null?"":free && !HasTarget?"Free roam":objective;
        public string Hint => Ending?"":prompt.Length>0?prompt:combo.Hint;
        public string SuggestedMove => Request.Length>0?Request:Ending?"":combo.NextMove;
        public bool CarriedPose => carried || blockedAction!=null;
        public string Area { get; private set; }
        public string Message { get; private set; }="";
        public Vector3 Target { get; private set; }
        public Vector3 Waypoint => HasTarget?trail.Next(grounded,Target,state.target):Target;
        public bool HasTarget => !Ending && inside==null && state.target!=null && (!free || !StoryTarget(TargetType));
        public string TargetType => state.target?.type??"";
        public int TargetIndex => state.target?.index??-1;
#if HUMMER_REVIEW
        internal CampusFriends Residents => friends;
#endif
        // Keep the actual destination on the guide even when the next step
        // of the trail is around a corner.
        public string TrailLabel { get; private set; }="";
        public bool FreeRoam
        {
            get => free;
            set
            {
                if (Ending || free==value) return;
                // Settle completed moves in their original mode. Cancel pending
                // judgments, including inputs accepted before the next fixed tick.
                combo.Finish();
                carried=lastAction.Length>0;
                blockedAction=queuedAction;
                if (wasAir || jumpQueued) ignoreJump=true;
                free=slot.Roaming=value;
                ClearPrompt();
                journal=null;
            }
        }

        public CampusAdventure(Transform parent,Func<Vector3,Vector3,float> sight,bool fresh)
            : this(parent,sight,fresh,AdventureSlot.Current) {}

        CampusAdventure(Transform parent,Func<Vector3,Vector3,float> sight,bool fresh,AdventureSlot storage)
        {
            slot=storage;
            map=AdventureData.Load();
            motor=sight?.Target as CampusMotor;
            state=slot.Read(fresh);
            if (state==null)
            {
                state=new AdventureSave {purse=new AdventureSave.Wallet()};
                if (!fresh) state.purse.Select(slot.Outfit);
            }
            free=slot.Roaming;
            Spawn=grounded=player=state.Restore(map,motor);
            SpawnYaw=Yaw=-state.player.angle;
            Area=map.AreaAt(player);
            combo=new AdventureCombo(map,state.purse,Save);
            trail=new AdventureTrail(map,sight,motor);
            if (parent!=null)
            {
                outside=new GameObject("Sunset catnap");
                outside.transform.SetParent(parent,false);
                friends=new CampusFriends(outside.transform,map,state,motor,sight);
                wings=new CampusWings(outside.transform,map,state);
                if (motor!=null) prints=new CampusPrints(outside.transform,motor);
                listeners=new CampusListeners(parent,map,sight);
            }
            Destination();
            if (fresh) Save();
        }
#if UNITY_EDITOR
        // Play the real rule system against an isolated slot in edit-mode tests.
        public static CampusAdventure Isolated(string seed="") =>
            new CampusAdventure(null,null,false,new AdventureSlot(seed));
        public string Snapshot => JsonUtility.ToJson(state);
        public Vector3[] RouteSnapshot()
        {
            if (!HasTarget) return Array.Empty<Vector3>();
            var path=trail.Path(grounded,Target,state.target);
            var copy=new Vector3[path.Count];
            for (int i=0;i<path.Count;i++) copy[i]=path[i];
            return copy;
        }
#endif

        public bool SelectBandana(int index)
        {
            if (!state.purse.Select(index)) return false;
            Save();
            return true;
        }
        public void CycleBandana()
        {
            int next=Bandana+1;
            if (!SelectBandana(next)) SelectBandana(-2);
        }

        public void Save()
        {
            if (disposed) return;
            slot.Write(state);
            dirty=false;
            saveAge=0;
            journal=null;
        }
        public void Dispose()
        {
            if (disposed) return;
            combo.Finish();
            Save();
            disposed=true;
            listeners?.Dispose();
            wings?.Dispose();
            prints?.Dispose();
            if (outside!=null) UnityEngine.Object.Destroy(outside);
        }

        void Checkpoint(Vector3 p,bool airborne)
        {
            player=p;
            if (airborne || (motor!=null && Mathf.Abs(p.y-motor.Height(p.x,p.z))>.12f)) return;
            grounded=p;
            var checkpoint=state.player;
            float angle=float.IsNaN(Yaw) || float.IsInfinity(Yaw)?checkpoint.angle:Wrap(-Yaw);
            if (checkpoint.x==-p.x && checkpoint.z==p.z && checkpoint.angle==angle) return;
            checkpoint.x=-p.x;
            checkpoint.z=p.z;
            checkpoint.angle=angle;
            checkpoint.onReadingLedge=map.shelf.Contains(p,.16f) && Mathf.Abs(p.y-map.shelf.at.y)<.04f;
            dirty=true;
        }

        void Destination()
        {
            state.Advance(map);
            int i=TargetIndex;
            switch (TargetType)
            {
                case "cat": Target=map.friends[i].at; objective="Find "+map.friends[i].name; break;
                case "stage": Target=Stage; objective="Amphitheatre"; break;
                case "perch": Target=map.perches[i].at; objective=map.perches[i].name; break;
                case "butterfly": Target=map.wings[i].at; objective=map.wings[i].name; break;
                case "room": Target=map.rooms[i].at; objective="Find "+map.rooms[i].name; break;
                default: Target=default; objective="Explore campus"; break;
            }
            TrailLabel=TargetType=="cat"?map.friends[i].name:TargetType=="room"?map.rooms[i].name:objective;
            trail.Invalidate();
            journal=null;
        }

        public bool Track(string type,int index)
        {
            if (Ending) return false;
            if (string.IsNullOrEmpty(type) && TargetType=="room") state.target=null;
            else
            {
                if (!state.Valid(map,type,index)) return false;
                state.target=new AdventureSave.Mark(type,index);
                if (StoryTarget(type)) FreeRoam=false;
            }
            Destination();
            Save();
            return true;
        }

        public void Visit(string slug)
        {
            int index=map.RoomIndex(slug);
            if (index<0 || Ending) return;
            bool first=!state.visits.Contains(index);
            if (first) state.visits.Add(index);
            if (TargetType=="room" && TargetIndex==index) state.target=null;
            inside=map.rooms[index];
            door=null;
            Area=inside.name;
            ClearPrompt();
            if (outside!=null) outside.SetActive(false);
            listeners?.SetRoom(inside);
            if (first) Discover(inside.name,15);
            else { Destination(); Save(); }
        }
        public void LeaveRoom()
        {
            if (inside==null) return;
            inside=null;
            ClearPrompt();
            Area=map.AreaAt(player);
            if (outside!=null) outside.SetActive(true);
            listeners?.SetRoom(null);
        }

        void ClearPrompt()
        {
            nearby=null;
            Request=prompt="";
        }
        void Prompt(string move,string text) { Request=move; prompt=text; }
        void Notify(string text)
        {
            messageTime=3.5f;
            Message=text;
            Destination();
            Save();
        }
        // The existing journal entries are the receipt. Their first insertion
        // and wallet change share one save, independent of any pending combo.
        void Discover(string label,int amount)
        {
            int paid=state.purse.Credit(amount,out var unlocked);
            if (paid>0) label+=" · +"+paid+(paid==1?" coin":" coins");
            if (unlocked!=null) label+=" · "+unlocked+" bandana unlocked";
            Notify(label);
        }
        void Collect(Vector3 p,bool airborne)
        {
            float nearest=1.46f;
            int wing=-1;
            for (int i=0;i<map.wings.Length;i++)
            {
                float d=Distance(p,map.wings[i].at);
                if (d>=nearest || state.found.Contains(i)) continue;
                nearest=d;
                wing=i;
            }
            if (wing>=0)
            {
                var source=map.wings[wing].at;
                if (p.y>source.y-.93f && p.y<source.y+2.26f)
                {
                    state.found.Add(wing);
                    wings?.Collect(wing,time);
                    Discover(Butterflies==map.wings.Length?"All "+Butterflies+" butterflies found!":
                        "Butterfly found · "+Butterflies+"/"+map.wings.Length,5);
                }
            }
            if (airborne) return;
            int perch=map.PerchAt(p);
            if (perch<0 || state.climbs.Contains(perch)) return;
            state.climbs.Add(perch);
            wings?.Burst(map.perches[perch].at,false);
            Discover(map.perches[perch].name+" · "+Perches+"/"+map.perches.Length+" perches",15);
        }

        int Nearest(Vector3 p)
        {
            float nearest=float.PositiveInfinity;
            int index=-1;
            for (int i=0;i<map.friends.Length;i++)
            {
                if (state.friends.Contains(i)) continue;
                float d=Distance(p,map.friends[i].at);
                if (d<nearest) { nearest=d; index=i; }
            }
            return index;
        }
        void Interact(Vector3 p,string action,float age,bool airborne,bool holding)
        {
            int index=Nearest(p);
            var previous=nearby;
            ClearPrompt();
            if (index>=0)
            {
                var cat=map.friends[index];
                if (cat.ledge)
                {
                    var shelf=map.shelf;
                    float dx=Mathf.Max(0,Mathf.Abs(p.x-shelf.at.x)-shelf.w*.5f);
                    float dz=Mathf.Max(0,Mathf.Abs(p.z-shelf.at.z)-shelf.d*.5f);
                    float gap=Mathf.Sqrt(dx*dx+dz*dz);
                    if (gap<=map.reach+.00001f)
                    {
                        if (holding) { Prompt("jump","Release to climb"); return; }
                        if (!airborne && gap>.009f && Mathf.Abs(p.y)<.04f)
                        { Prompt("jump","Jump up to "+cat.name); return; }
                    }
                    if (airborne || gap>.16f || Mathf.Abs(p.y-shelf.at.y)>.075f) return;
                }
                bool launch=action=="pounce" && age<=.18f;
                float radius=previous==cat?(launch?4.55f:3.86f):3.48f;
                if (Distance(p,cat.at)<radius && Mathf.Abs(p.y-cat.at.y)<1.32f && (!airborne || launch))
                {
                    nearby=cat;
                    Prompt(cat.action,cat.ask);
                    if (action==cat.action && age>=map.Find(action).inviteAt && (action!="pounce" || launch))
                    {
                        ClearPrompt();
                        state.friends.Add(index);
                        wings?.Burst(cat.at,true);
                        Notify(cat.reply);
                        // A game of tag is an invitation, never a second mission.
                        // Read the next destination only after the save advances.
                        if (friends!=null && friends.Invite(index,trail,state.target,Target,p))
                            Message="Chai takes off. Catch him if you can!";
                    }
                }
            }
            if (Finished || airborne || Distance(p,Stage)>2.55f || Mathf.Abs(p.y-Stage.y)>.22f) return;
            if (Friends<map.friends.Length)
            {
                if (TargetType=="stage")
                {
                    state.target=null;
                    Destination();
                    Notify("Invite "+map.friends[TargetIndex].name+" to the sunset catnap.");
                }
                return;
            }
            Prompt("nap","Nap with your friends");
            if (action!="nap") return;
            endingTime=0;
            ClearPrompt();
            combo.Finish();
            friends?.Gather();
            wings?.Finale();
        }
        public void LeaveSunset()
        {
            if (!Finished || !Ending) return;
            endingTime=-1;
            carried=lastAction.Length>0;
            Destination();
        }

        public void JumpPressed()
        {
            if (wasAir) return;
            jumpQueued=true;
            ignoreJump=false;
        }
        public void ActionPressed(string id)
        {
            queuedAction=id;
            blockedAction=null;
            carried=false;
        }
        public void Declined() { if (!Ending) combo.Declined(); }

        public void Step(float dt,Vector3 position,float speed,bool moving,bool airborne,bool landed,bool caught,
            string action,float age,bool missed=false,bool splash=false)
        {
            if (disposed) return;
            dt=Mathf.Clamp(dt,0,.1f);
            time+=dt;
            if ((messageTime-=dt)<=0) Message="";
            action=action??"";
            bool start=action.Length>0 && (action!=lastAction || age<lastAge || action==queuedAction);
            if (start || action.Length==0) carried=false;
            if (action==blockedAction || (action=="pounce" && ignoreJump)) carried=true;
            queuedAction=blockedAction=null;
            lastAction=action;
            lastAge=age;
            if (carried) action="";
            if (start && !carried && !Ending) combo.Start(action,!free && nearby?.action==action?nearby:null);
            var p=position;
            Area=inside?.name??map.AreaAt(p);
            door=null;
            if (inside==null)
            {
                Checkpoint(p,airborne || splash);
                if (Ending)
                {
                    endingTime=Math.Min(Finale,endingTime+dt);
                    if (!Finished && endingTime>=Finale-.000001)
                    {
                        endingTime=Finale;
                        state.finished=true;
                        Destination();
                        Save();
                    }
                }
                else
                {
                    saveAge+=dt;
                    if (!airborne) foreach (var entry in map.rooms) if (entry.Near(p)) { door=entry; break; }
                    Collect(p,airborne || splash);
                    if (free) ClearPrompt();
                    else Interact(p,action,age,airborne || splash,caught && !landed);
                    if (dirty && !airborne && saveAge>=4) Save();
                }
                bool tagged=friends?.Tagged==true;
                friends?.Step(dt,player,action=="meow" && start,EndingTime,
                    HasTarget && !free && TargetType=="cat" ? TargetIndex : -1);
                if(!tagged && friends?.Tagged==true)
                {
                    wings?.Burst(friends.GuidePosition,true);
                    if(!Ending && TargetType=="cat" && Request=="")
                    {
                        messageTime=2.5f;
                        Message="Tag! Chai lets you win.";
                    }
                }
                prints?.Step(time,dt,player,HasTarget?trail.Path(grounded,Target,state.target):null);
                wings?.Step(time,dt,player,HasTarget && TargetType=="butterfly"?TargetIndex:-1,EndingTime);
            }
            Sunset=Damp(Sunset,Ending?1:0,2.35f,dt);
            float ground=inside==null && motor!=null?motor.BaseHeight(p.x,p.z):0;
            var context=AdventureCombo.Context.Sample(map,inside,p,Area,ground);
            listeners?.Step(dt,p,action,age,ref context);
            if (inside!=null)
            {
                ClearPrompt();
                if (context.spot!=null) Prompt(context.spot.action,context.spot.text);
                if (messageTime<=0 && listeners!=null)
                {
                    string reply=listeners.TakeReply();
                    if(reply!=""){Message=reply;messageTime=2.65f;}
                }
            }
            if (!Ending)
                combo.Step(dt,action,age,speed,airborne && !wasAir && !ignoreJump,airborne,landed,caught,missed || splash,context);
            if (airborne || landed || missed || splash) jumpQueued=false;
            if (landed || missed || splash) ignoreJump=false;
            wasAir=airborne;
        }

        public string BestLine
        {
            get
            {
                var moves=state.purse.bestLine;
                if (moves.Count==0) return "";
                var text=new StringBuilder();
                for (int i=0;i<moves.Count;i++)
                {
                    if (i>0) text.Append(" → ");
                    string id=moves[i];
                    text.Append(AdventureCombo.LandingName(id)??map.Find(id)?.label);
                    // Legacy saves knew only that a jump landed.
                    if (id!="landing") continue;
                    int first=i;
                    while (i+1<moves.Count && moves[i+1]==id) i++;
                    if (i!=first) text.Append(" ×").Append(i-first+1);
                }
                return text.ToString();
            }
        }

        public string Journal
        {
            get
            {
                if (journal!=null) return journal;
                var text=new StringBuilder();
                text.AppendLine(Finished?"Sunset catnap complete":Friends==map.friends.Length?
                    "Meet your friends at the amphitheatre.":"Invite five friends to the amphitheatre.");
                for (int i=0;i<map.friends.Length;i++)
                {
                    var cat=map.friends[i];
                    text.Append(cat.name).Append(" · ").AppendLine(state.friends.Contains(i)?"Invited":cat.area);
                }
                text.AppendLine().Append("Butterflies  ").Append(Butterflies).Append('/').Append(map.wings.Length)
                    .Append("     Perches  ").Append(Perches).Append('/').Append(map.perches.Length)
                    .Append("     Rooms  ").Append(state.visits.Count).Append('/').Append(map.rooms.Length);
                text.AppendLine().Append("Coins  ").Append(Coins).Append("     Best chain  ").Append(Best);
                text.Append("     Most moves  ").Append(Longest).Append("     Combos  ").Append(Combos);
                if (state.purse.bestLine.Count>0) text.AppendLine().Append(BestLine);
                return journal=text.ToString();
            }
        }

        public int EntryCount(string type)
        {
            switch (type)
            {
                case "cat": return map.friends.Length;
                case "room": return map.rooms.Length;
                case "perch": return map.perches.Length;
                case "butterfly": return map.wings.Length;
                case "stage": return 1;
                default: return 0;
            }
        }
        public string Entry(string type,int index,out Vector3 point,out bool done)
        {
            point=default; done=false;
            if (index<0 || index>=EntryCount(type)) return "";
            done=type=="room"?state.visits.Contains(index):!state.Valid(map,type,index);
            switch (type)
            {
                case "cat": point=map.friends[index].at; return map.friends[index].name+" · "+map.friends[index].area;
                case "room": point=map.rooms[index].at; return map.rooms[index].name+" · "+map.rooms[index].area;
                case "perch": point=map.perches[index].at; return map.perches[index].name;
                case "butterfly": point=map.wings[index].at; return map.wings[index].name+" · "+map.wings[index].area;
                default: point=Stage; return "Amphitheatre";
            }
        }
    }
}
