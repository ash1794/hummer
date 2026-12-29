using UnityEngine;
using static Hummer.Game.AdventureData;

namespace Hummer.Game
{
    public sealed partial class CampusAdventure
    {
        readonly LeafChase leaf=new LeafChase();
        readonly AdventureSave.Mark leafMark=new AdventureSave.Mark("leaf",0);
        LeafView leafView;
        int leafSite=-1,practice=-1;
        bool finishNap;
        float calm;
        internal LeafRound Rounds => state.leaves;
        public int LifetimeCoins => state.purse.Lifetime;
        public bool Practising => practice>=0;
        public int Patch => Practising?practice:Rounds.Focus;
        public int Marks => Rounds.Marks;
        public int LastOuting => Rounds.last;
        public int BestOuting => Rounds.best;
        public bool OnRounds => free && inside==null && !Ending &&
            (Practising || Rounds.follow>0 || (Rounds.follow==0 && Marks==LeafRound.Count));
        public bool LeafClose => OnRounds && leafSite>=0 && leafSite==Patch;
        public bool TrailAhead => OnRounds && LeafRound.Valid(Patch) && !LeafClose;
        public bool NapReady => OnRounds && !Practising && Rounds.CanNap;
        public bool OutingEnded { get; private set; }
        internal bool TurnAvailable => LeafClose && (Practising || Rounds.CanTurn(Patch));
        public bool CanFlush => TurnAvailable && leaf.CanCall && leaf.HasRoom(LeafChase.Flat(player));
        internal bool LeafPinned => LeafClose && leaf.Pinned;
        public bool WindVisible => LeafClose && (Practising || Rounds.ReadWind) && calm>.32f && leaf.Drifting;
        public bool LinedUp => LeafClose && leaf.Aim(LeafChase.Flat(player),Yaw)!=Vector2.zero;
        internal LeafChase.Contact LeafEvent { get; private set; }
        public Vector3 LeafPoint => new Vector3(leaf.At.x,LeafGround+leaf.Height,leaf.At.y);
        float LeafGround => leafSite<0 ? 0 : LeafRound.Sites[leafSite].y;
        public Vector3 RoutePoint => TrailAhead?LeafRound.Sites[Patch]:LeafClose?LeafPoint:Target;
        public bool Guiding => TrailAhead || HasTarget;
        public Vector3 GuideTurn => LeafClose?LeafPoint:TrailAhead?trail.Next(grounded,RoutePoint,leafMark):Waypoint;
        internal Vector3 FreshTurn()
        {
            trail.Invalidate();
            return GuideTurn;
        }
        public string GuideName => TrailAhead?LeafRound.Names[Patch]:TrailLabel;
        public string PatchName => LeafRound.Valid(Patch)?LeafRound.Names[Patch]:"Time to nap";
        public int PatchPins => LeafRound.Valid(Patch)?Rounds.pins[Patch]:0;
        internal Vector2 LeafAim(Vector3 p,float yaw) =>
            LeafClose ? leaf.Aim(LeafChase.Flat(p),yaw) : Vector2.zero;

        internal string LeafHint(bool touch)
        {
            if(!OnRounds)return "";
            if(!LeafClose)
            {
                if(NapReady)return Patch<0?"Six patches. Time for a nap.":"Nap to finish or follow the next scent.";
                return Practising?"Follow the prints to practise.":"Follow the prints. Pin the leaf three times.";
            }
            if(leaf.InFlight||leaf.Pinned)return "";
            var d=leaf.At-LeafChase.Flat(player);
            if(leaf.Crossing(LeafChase.Flat(player)))
                return LinedUp?"Pounce now or chase it down.":CanFlush?
                    (touch?"Follow the leaf or meow to turn it.":"Follow the leaf or press E to turn it."):"Catch it low or follow it on foot.";
            if(CanFlush && !Practising)
                return touch?"Watch the wind or meow once here.":"Watch the wind or press E to turn the leaf.";
            if(d.sqrMagnitude<LeafChase.Scatter*LeafChase.Scatter)return "Give it a little room.";
            if(Vector2.Dot(d.normalized,LeafChase.Head(Yaw))<.89f)
                return touch?"Tap the patch name to face the leaf.":"X   Face the leaf.";
            if(leaf.Drifting && WindVisible)return "The gold ring shows where it will land.";
            if(leaf.Drifting && CanFlush)return touch?"Meow to turn the leaf.":"E   Meow to turn the leaf.";
            if(leaf.Drifting)return "Wait for it to settle or cut across.";
            if(!LinedUp)return "Creep closer to the leaf.";
            return touch?"Pounce while the leaf is low.":"F   Pounce while the leaf is low.";
        }

        void ResetLeaf()
        {
            if(leaf.InFlight && leafSite>=0)ignoreJump=true;
            leafSite=-1;
            finishNap=false;
            calm=0;
            LeafEvent=LeafChase.Contact.None;
            leafView?.Hide();
            trail.Invalidate();
        }

        // Only the title or an explicit switch offers the initial hunt. An
        // existing tracked journal item or a deliberate opt-out wins.
        public void OfferRounds()
        {
            if(free && inside==null && Rounds.follow==0 && !HasTarget && Marks<LeafRound.Count)
                FollowPatch(Rounds.Nearest(player));
        }
        public bool FollowPatch(int id,bool rehearsal=false)
        {
            if(!free || inside!=null || Ending || !LeafRound.Valid(id) || (!rehearsal && Rounds.Marked(id)))return false;
            if(rehearsal)combo.Finish();
            else Rounds.Choose(id);
            practice=rehearsal?id:-1;
            ResetLeaf();
            OutingEnded=false;
            leafMark.index=id;
            Message="";
            if(!rehearsal)Save();
            return true;
        }
        internal void DismissResult() => OutingEnded=false;

        internal bool CanRest => Rounds.CanNap && free && !Practising && inside==null &&
            !Ending && motor!=null && motor.Grounded && !motor.Swimming && motor.Phase!="gather";

        internal bool ResumeForNap()
        {
            if(!CanRest)return false;
            if(!OnRounds)Rounds.follow=Rounds.Nearest(player)+1;
            return true;
        }

        internal bool PracticeHere()
        {
            int best=0;
            for(int i=1;i<LeafRound.Count;i++)
                if((player-LeafRound.Sites[i]).sqrMagnitude<(player-LeafRound.Sites[best]).sqrMagnitude)best=i;
            return FollowPatch(best,true);
        }

        public void PutAwayLeaves()
        {
            // Leaving practice restores the interrupted route exactly.
            if(!Practising)Rounds.follow=-1;
            practice=-1;
            ResetLeaf();
            OutingEnded=false;
            Message="";
            Save();
        }

        internal int Fare(int id) => LeafRound.Fare(player,id);
        internal bool CanWake(int id) => free && inside==null && !Ending && !Practising &&
            Rounds.Familiar(id) && !Rounds.Marked(id) && motor!=null && motor.Grounded &&
            !motor.InRoom && !motor.Swimming && motor.Phase!="gather" &&
            Distance(player,LeafRound.Sites[id])>12 && Coins>=Fare(id);

        // Validate the receiving ground before spending. A second tap is
        // already within the arrival radius and cannot debit the wallet.
        public bool WakeAt(int id)
        {
            if(!CanWake(id))return false;
            var centre=LeafRound.Sites[id];
            var arrival=centre-Vector3.forward*4.1f;
            float floor=motor.Height(arrival.x,arrival.z);
            if(Mathf.Abs(floor-centre.y)>.08f || !trail.Visible(arrival,centre,.1f))return false;
            arrival.y=floor;
            combo.Finish();
            int fare=Fare(id);
            if(!state.purse.Spend(fare))return false;
            Rounds.Choose(id);
            ResetLeaf();
            OutingEnded=false;
            door=null;
            ClearPrompt();
            lastAction="";
            jumpQueued=wasAir=ignoreJump=false;
            blockedAction=queuedAction=null;
            carried=false;
            Yaw=0;
            motor.Reset(arrival,Yaw);
            Checkpoint(arrival,false);
            Area=map.AreaAt(arrival);
            Message="Woke at "+LeafRound.Names[id]+"  ·  −"+fare+" coins";
            messageTime=2.3f;
            Save();
            return true;
        }

        float Stalk(Vector2 travel)
        {
            if(!LeafClose || leaf.Pinned)return 0;
            var d=leaf.At-LeafChase.Flat(player);
            float front=Vector2.Dot(travel.normalized,d.normalized);
            if(front<.76f)return 0;
            // Ease into range from a run. Release before the ordinary
            // walk across the lawn, even if the leaf is straight ahead.
            if(leaf.Drifting)return 0;
            float r=d.magnitude;
            float brake=Ease(Mathf.InverseLerp(7.15f,5.5f,r))*Ease(Mathf.InverseLerp(4.4f,5.17f,r));
            return .89f*brake*Ease(Mathf.InverseLerp(.76f,.96f,front));
        }

        void PinLeaf(Vector3 p)
        {
            int id=leafSite;
            wings?.Burst(LeafPoint,false,.61f);
            if(Practising)return;
            bool learned=Rounds.Familiar(id);
            if(!Rounds.Pin(id,p))return;
            int paid=state.purse.Credit(LeafRound.Pay,out var unlocked);
            string receipt=paid>0?"   +"+paid:"";
            if(!Rounds.Marked(id))
            {
                Message="Pinned!   "+Rounds.pins[id]+" / "+LeafRound.Pins+receipt;
                messageTime=1.1f;
            }
            else
            {
                string note=!learned && Rounds.FamiliarCount==1?"Stay still to read the wind":
                    !learned && Rounds.FamiliarCount==2?"Meow to turn a leaf":
                    Marks==LeafRound.Goal?"Nap now or keep hunting":Marks==LeafRound.Count?"All six! Take a nap":"Scent marked";
                Message=LeafRound.Names[id]+"  ·  "+note+receipt;
                messageTime=3.4f;
                trail.Invalidate();
            }
            if(unlocked!=null)Message+="  ·  "+unlocked;
            Save();
        }

        void StepLeaves(float dt,Vector3 p,bool airborne,bool landed,bool interrupted,bool launch,
            bool call,bool wantsNap,string action,float age,bool visuals)
        {
            if(!OnRounds)return;
            if(wantsNap && NapReady)finishNap=true;
            if(action!="nap" || airborne || interrupted)finishNap=false;
            if(finishNap && age>=1.35f && Rounds.Finish())
            {
                ResetLeaf();
                combo.Finish();
                Message="";
                OutingEnded=true;
                Save();
                return;
            }
            int id=Patch;
            if(!LeafRound.Valid(id) || Distance(p,LeafRound.Sites[id])>11.6f ||
                Mathf.Abs(p.y-LeafRound.Sites[id].y)>2.4f)
            {
                if(leafSite>=0)ResetLeaf();
                return;
            }
            var site=LeafRound.Sites[id];
            if(leafSite!=id)
            {
                leafSite=id;
                leafMark.index=id;
                leaf.Reset(site,Practising?2:Mathf.Min(4,Marks+Rounds.pins[id]/2),
                    (Rounds.outings*13+id*7+Rounds.pins[id])*5,LeafRound.Winds[id]);
                calm=0;
                trail.Invalidate();
            }
            bool floor=landed && Mathf.Abs(p.y-site.y)<.12f && (motor==null || trail.Visible(p,LeafPoint,.05f));
            LeafEvent=leaf.Step(dt,LeafChase.Flat(p),Yaw,launch,call && TurnAvailable,
                airborne,landed,interrupted,floor);
            if(LeafEvent==LeafChase.Contact.Pin)PinLeaf(p);
            else if(LeafEvent==LeafChase.Contact.Flush && !Practising)
            {
                Rounds.turned|=1<<id;
                Message="Wind turned. Watch it land.";
                messageTime=1.5f;
                Save();
            }
            else if(LeafEvent>=LeafChase.Contact.Short)
            {
                Message=LeafEvent switch {
                    LeafChase.Contact.Short=>"A little short. Creep closer.",
                    LeafChase.Contact.Past=>"Past it! Give it room.",
                    LeafChase.Contact.High=>"Wait for the leaf to drop.",
                    _=>"Just wide. Face the leaf."
                };
                messageTime=1.36f;
            }
            // A mark can happen on any fixed tick. Hide at once if the
            // renderer will only commit a subsequent sample in this frame.
            if(!LeafClose)leafView?.Hide();
            if(!visuals || leafView==null)return;
            if(LeafClose)leafView.Draw(leaf,site.y,time,WindVisible,LinedUp);
        }
    }
}
