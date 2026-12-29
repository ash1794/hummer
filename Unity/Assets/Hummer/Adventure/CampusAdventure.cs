using System;
using System.Text;
using UnityEngine;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    /// <summary>The saved adventure, advanced by the same fixed tick as the player motor.</summary>
    public sealed partial class CampusAdventure : IDisposable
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
        int playmate=-1;
        float takeoff,leadUntil;
        bool runningTrail;
        string lastAction="",prompt="",objective="",journal;
        bool dirty,disposed,free,carried,wasAir,ignoreJump,jumpQueued;
        string queuedAction,blockedAction;
        float lastAge,saveAge,time,messageTime;
        float sinceTrail;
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
        public string Score => Ending||Practising?"":combo.Score;
        public string Link => combo.Link;
        public int ScoreEvent => combo.Event;
        public string ScoreKind => combo.Kind;
        // A miss preserves base coins already heard. Only an earned move
        // or a completed bank should make a money sound.
        public string ScoreSound => ScoreKind switch {
            "move"=>"coin", "bank" or "unlock"=>"wallet", _=>""
        };
        public int Bandana => state.purse.Outfit;
        public string BandanaName => AdventureSave.Name(Bandana);
        public Color BandanaColor => AdventureSave.Swatch(Bandana);
        public string DoorSlug => door?.slug??"";
        public string DoorName => door?.name??"";
        public Vector3 DoorDirection => door==null?Vector3.zero:new Vector3(-door.nx,0,-door.nz);
        public string Request { get; private set; }="";
        static bool StoryTarget(string type) => type=="cat" || type=="stage";
        // One invitation at a time. The optional trick line still scores in
        // Adventure, but it shouldn't ask for a sit during a chase or a greeting.
        bool Following => !free && HasTarget && TargetType=="cat" && friends?.Leading==true && Request=="";
        // A greeting ends a meeting. Leave the next trail legible through
        // the reply, even when the combo could otherwise repeat that move.
        // A deliberate trick or a detour hands the cue back to the player.
        bool OnTrail => !free && HasTarget && StoryTarget(TargetType) &&
            (Following || time<leadUntil || (runningTrail && !combo.Active));
        bool StoryCue => OnTrail || (!free && HasTarget && TargetType=="cat" &&
            (Friends<2 || Distance(player,Target)<10));
        public string RouteHint
        {
            get
            {
                if(!OnTrail || Request!="" || Friends==0 || Distance(player,Target)<6.5f)return "";
                if(Following)return friends.Tagged?"Stay with Chai":"Catch up to Chai";
                if(TargetType=="stage")return "Join the sunset catnap";
                return map.friends[TargetIndex].action switch {
                    "meow"=>"Chai is on Mess Lawns",
                    "purr"=>"Meet Toofan at the Dhaba",
                    "pounce"=>"Race Nimbu on the cricket pitch",
                    "nap"=>"Climb up to the library ledge",
                    "roll"=>"Look for Miso by RH 2",
                    _=>""
                };
            }
        }
        public string Objective => Ending || inside!=null?"":free && !HasTarget?"Free roam":Following?"Follow Chai":objective;
        public string Hint => Ending?"":prompt.Length>0?prompt:StoryCue?"":combo.Hint;
        public string SuggestedMove => Request.Length>0?Request:Ending || StoryCue?"":combo.NextMove;
        public bool CarriedPose => carried || blockedAction!=null;
        public string Area { get; private set; }
        public string Message { get; private set; }="";
        // A held stick at sprint speed used to cross the entire greeting
        // window while a new player read the hint. Slow only on a direct,
        // unobstructed approach. Never brake on a sideways pass or a ledge.
        internal float Approach(Vector2 travel)
        {
            if(LeafClose)return Stalk(travel);
            if(free || !HasTarget || TargetType!="cat" || map.friends[TargetIndex].ledge)return 0;
            var to=Target-player;
            if(Mathf.Abs(to.y)>.55f || to.sqrMagnitude>46.24f)return 0;
            var dir=new Vector2(to.x,to.z);
            float aim=Vector2.Dot(dir.normalized,travel.normalized);
            if(aim<.68f || (motor!=null && !trail.Visible(player,Target,.12f)))return 0;
            float facing=Mathf.SmoothStep(0,1,Mathf.InverseLerp(.68f,.96f,aim));
            return facing*Mathf.SmoothStep(0,1,Mathf.InverseLerp(6.8f,3.2f,dir.magnitude));
        }

        // The look target may be moving. Never steer the player or the
        // camera toward it, or feed the fluttering position to navigation.
        internal Vector3? Glance
        {
            get
            {
                if(inside!=null || Ending || motor==null)return null;
                if(LeafClose && Distance(player,LeafPoint)<8)return LeafPoint+Vector3.up*.16f;
                if(friends?.PlayTarget is Vector3 ball && Distance(ball,player)<7.6f &&
                   motor.Sight(player+Vector3.up*.43f,ball,.1f,.015f)>.99f)return ball;
                if(nearby!=null)return nearby.at+Vector3.up*.46f;
                if(Request!="")return null;
                if(wings?.Nearby is Vector3 wing &&
                   motor.Sight(player+Vector3.up*.45f,wing)>.98f)return wing;
                if(Following)
                {
                    var guide=friends.GuidePosition+Vector3.up*.4f;
                    if(motor.Sight(player+Vector3.up*.45f,guide)>.98f)return guide;
                }
                return null;
            }
        }
        public Vector3 Target { get; private set; }
        public Vector3 Waypoint => HasTarget?trail.Next(grounded,Target,state.target):Target;
        public bool HasTarget => !Ending && !OnRounds && inside==null && state.target!=null && (!free || !StoryTarget(TargetType));
        public string TargetType => state.target?.type??"";
        public int TargetIndex => state.target?.index??-1;
        internal CampusFriends Residents => friends;
#if HUMMER_REVIEW
        internal void ReviewBurst() => wings.Burst(player,true);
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
                playmate=-1;
                practice=-1;
                OutingEnded=false;
                ResetLeaf();
                leadUntil=0;
                free=slot.Roaming=value;
                if(value && leafView!=null)OfferRounds();
                ClearPrompt();
                journal=null;
            }
        }

        internal void GroundWith(GameObject stamp) => friends?.GroundWith(stamp);
        public CampusAdventure(Transform parent,Func<Vector3,Vector3,float> sight,bool fresh)
            : this(parent,sight,fresh,AdventureSlot.Current) {}

        CampusAdventure(Transform parent,Func<Vector3,Vector3,float> sight,bool fresh,AdventureSlot storage,AdventureData data=null)
        {
            slot=storage;
            map=data??AdventureData.Load();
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
                leafView=new LeafView(outside.transform);
                if (motor!=null) prints=new CampusPrints(outside.transform,motor);
                listeners=new CampusListeners(parent,map,sight);
            }
            Destination();
            if (fresh) Save();
        }
#if UNITY_EDITOR
        // Play the real rule system against an isolated slot in edit-mode tests.
        public static CampusAdventure Isolated(string seed="",CampusMotor motor=null,Vector3? pounceTarget=null)
        {
            AdventureData copy=null;
            if(pounceTarget.HasValue)
            {
                // The centre of the pitch has no barrier close to Nimbu.
                // Reposition him on a private map to test a blocked landing.
                copy=JsonUtility.FromJson<AdventureData>(JsonUtility.ToJson(AdventureData.Load()));
                copy.friends[2].at=pounceTarget.Value;
            }
            Func<Vector3,Vector3,float> sight=motor==null?null:motor.Sight;
            return new CampusAdventure(null,sight,false,new AdventureSlot(seed),copy);
        }
        public float ApproachSample(Vector2 input) => Approach(input);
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
            friends?.Dispose();
            wings?.Dispose();
            leafView?.Dispose();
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
            if (string.IsNullOrEmpty(type) && state.target!=null && !StoryTarget(TargetType)) state.target=null;
            else
            {
                if (!state.Valid(map,type,index)) return false;
                if(free && !StoryTarget(type))
                {
                    Rounds.follow=-1;
                    practice=-1;
                    ResetLeaf();
                }
                state.target=new AdventureSave.Mark(type,index);
                if (StoryTarget(type)) FreeRoam=false;
            }
            Destination();
            Save();
            return true;
        }

#if HUMMER_REVIEW
        internal bool ShowsOnlyRoom(string slug) =>
            outside && outside.activeInHierarchy==(slug==null) && inside?.slug==slug && listeners.Showing(slug);
#endif
        // Switch the rendered cast immediately, even with the fade disabled.
        // The visit, save and first-visit payout wait until a frame was shown.
        internal int ShowRoom(string slug)
        {
            int index=map.RoomIndex(slug);
            if (index<0 || Ending) return -1;
            if (inside?.slug==slug) return index;
            practice=-1;
            ResetLeaf();
            inside=map.rooms[index];
            door=null;
            Area=inside.name;
            ClearPrompt();
            if (outside!=null) outside.SetActive(false);
            listeners?.SetRoom(inside);
            return index;
        }

        public void Visit(string slug)
        {
            int index=ShowRoom(slug);
            if (index<0) return;
            bool first=!state.visits.Contains(index);
            if (first) state.visits.Add(index);
            if (TargetType=="room" && TargetIndex==index) state.target=null;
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
        void Welcome(int index,Vector3 p)
        {
            ClearPrompt();
            if(state.friends.Contains(index))return;
            var cat=map.friends[index];
            state.friends.Add(index);
            combo.Accepted(cat);
            leadUntil=time+8;
            wings?.Burst(friends?.PositionOf(index)??cat.at,true);
            Notify(cat.reply);
            // Only a fresh invitation starts a run. Read the destination
            // after the journal advances, including a manually tracked cat.
            if(friends!=null && friends.Invite(index,trail,state.target,Target,p,Friends==map.friends.Length))
                Message="Follow Chai to "+map.friends[TargetIndex].name+"!";
        }

        bool ResolvePounce(Vector3 p,bool airborne,bool landed,bool interrupted)
        {
            if(playmate<0)return false;
            if(airborne && !interrupted && time-takeoff<1.1f)return true;
            int i=playmate;
            playmate=-1;
            Vector3 field=map.friends[i].at;
            // The leap must finish on the pitch. Casting from beside Nimbu
            // and jumping away, missing a ledge or changing mode can't pay.
            if(!interrupted && landed && time-takeoff<1.1f && Distance(p,field)<5.6f &&
               Mathf.Abs(p.y-field.y)<.36f && (motor==null || trail.Visible(p,field,.12f)))
            {
                Welcome(i,p);
                return true;
            }
            return false;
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
                    float gap=shelf.Gap(p);
                    if (gap<=map.reach+.00001f)
                    {
                        if (holding) { Prompt("jump","Release to climb"); return; }
                        if (!airborne && gap>.009f && Mathf.Abs(p.y)<.04f)
                        { Prompt("jump","Jump up to "+cat.name); return; }
                    }
                    if (airborne || gap>.16f || Mathf.Abs(p.y-shelf.at.y)>.075f) return;
                }
                bool launch=action=="pounce" && age<=.18f;
                // Hummer can call across a few metres. A displayed 2 m
                // spans 2.50..4.17 world units. The other greetings need
                // contact, and Footnote always requires the reading shelf.
                float radius=cat.ledge?3.48f:index==0?5.45f:4.18f;
                if(previous==cat)radius+=launch?.82f:.38f;
                if (Distance(p,cat.at)<radius && Mathf.Abs(p.y-cat.at.y)<1.32f && (!airborne || launch)
                    && (cat.ledge || motor==null || trail.Visible(p,cat.at,.12f)))
                {
                    nearby=cat;
                    Prompt(cat.action,cat.ask);
                    if (action==cat.action && age>=map.Find(action).inviteAt && (action!="pounce" || launch))
                    {
                        if(launch)
                        {
                            if(!airborne)return;
                            playmate=index;
                            takeoff=time;
                            friends?.Spring(index,p,Yaw);
                            ClearPrompt();
                        }
                        else Welcome(index,p);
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
            string action,float age,bool missed=false,bool splash=false,bool commitVisuals=true)
        {
            if (disposed) return;
            dt=Mathf.Clamp(dt,0,.1f);
            time+=dt;
            if ((messageTime-=dt)<=0) Message="";
            action=action??"";
            bool start=action.Length>0 && (action!=lastAction || age<lastAge || action==queuedAction);
            if(start && !carried)leadUntil=0;
            // CampusMotor.Speed is a fraction of full sprint. A planted
            // paw or a sideways detour frees the ambient suggestions again.
            Vector3 step=position-player,goal=Target-player;
            step.y=goal.y=0;
            runningTrail=moving && speed>.21f && Vector3.Dot(step.normalized,goal.normalized)>.42f;
            if (start || action.Length==0) carried=false;
            if (action==blockedAction || (action=="pounce" && ignoreJump)) carried=true;
            queuedAction=blockedAction=null;
            lastAction=action;
            lastAge=age;
            if (carried) action="";
            bool hunting=OnRounds;
            bool leafJump=hunting && action=="pounce" && (LeafClose ||
                (LeafRound.Valid(Patch) && Distance(position,LeafRound.Sites[Patch])<11.6f));
            bool leafCall=CanFlush && action=="meow";
            bool leafNap=NapReady && action=="nap";
            LeafEvent=LeafChase.Contact.None;
            if (start && !carried && !Ending && !Practising && !leafJump && !leafCall && !leafNap)
                combo.Start(action,!free && nearby?.action==action?nearby:null);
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
                    if(!Practising)Collect(p,airborne || splash);
                    calm=!moving && !airborne && speed<.08f ? calm+dt : 0;
                    if(hunting)
                        StepLeaves(dt,p,airborne,landed,missed || splash || caught || ignoreJump,
                            leafJump && start && jumpQueued && !wasAir,leafCall && start,leafNap && start,action,age,commitVisuals);
                    if (free) ClearPrompt();
                    else if(!ResolvePounce(p,airborne,landed,missed || splash || caught))
                        Interact(p,action,age,airborne || splash,caught && !landed);
                    if (dirty && !airborne && saveAge>=4) Save();
                }
                // The finale freezes simulation to capture the group, even
                // when it starts midway through a catch-up frame.
                commitVisuals|=Ending && Finished;
                bool tagged=friends?.Tagged==true;
                friends?.Step(dt,player,action=="meow" && start,EndingTime,
                    HasTarget && !free && TargetType=="cat" ? TargetIndex : -1,commitVisuals,
                    !airborne && !moving && speed<.08f);
                if(!tagged && friends?.Tagged==true)
                {
                    wings?.Burst(friends.GuidePosition,true);
                    if(!Ending && !Practising && TargetType=="cat" && Request=="")
                    {
                        // Only a fresh invitation starts a run. A resume has
                        // the friend already at sunset and can't pay twice.
                        Discover("Tag! You caught Chai",5);
                    }
                }
                sinceTrail+=dt;
                if(commitVisuals)
                {
                    prints?.Step(time,sinceTrail,player,TrailAhead?trail.Path(grounded,RoutePoint,leafMark):
                        HasTarget?trail.Path(grounded,Target,state.target):null);
                    sinceTrail=0;
                }
                wings?.Step(time,dt,player,HasTarget && TargetType=="butterfly"?TargetIndex:-1,EndingTime,commitVisuals);
            }
            Sunset=Damp(Sunset,Ending?1:0,2.35f,dt);
            float ground=inside==null && motor!=null?motor.BaseHeight(p.x,p.z):0;
            var context=AdventureCombo.Context.Sample(map,inside,p,Area,ground);
            listeners?.Step(dt,p,action,age,ref context,commitVisuals);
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
            if (!Ending && !Practising)
                combo.Step(dt,action,age,speed,airborne && !wasAir && !ignoreJump && !leafJump,airborne,landed,caught,missed || splash,context);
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
