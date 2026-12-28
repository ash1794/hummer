using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class ClassRound
    {
        static readonly string[] Poses = { "sit", "roll", "stretch", "nap", "meow" };
        static readonly string[] Cues = {
            "Sit for the photo", "Lounge for the photo", "Stretch for the photo", "Nap for the photo", "Meow for the photo"
        };
        static readonly string[] Invitations = {
            "Wait, let me get my phone!", "One for my lock screen?", "Can you fit that tail in the shot?",
            "Just one more. I promise.", "Quick, before the bell!"
        };
        static readonly string[] Replies = {
            "This goes in the class group.", "Did you get the little paws?", "That tail needs panorama mode.",
            "I can tell them he fell asleep.", "Good thing I took a video."
        };
        static readonly string[] Flying = {
            "All four paws off the ground!", "A blur with a very good tail.",
            "That goes on the noticeboard.", "Even the TA wants a copy."
        };
        static readonly float[] Delays = { .79f, .96f, 2.14f, 1.12f, .35f };
        // The first earned sit follows the real, unhurried clip. It has to
        // pass the same visibility, reach, pose and time checks as a manual
        // sit. A walk-away leaves the ordinary pose request available.
        internal const float FirstSitTime = 1.8f;
        bool openingUsed, offeredSit;
        internal bool FirstSit { get; private set; }
        internal bool Opening => !openingUsed && Count == 0 && target != null &&
            target.Id < 2 && Upcoming == "sit";
        internal bool TakeOpening()
        {
            if (!Opening || !offeredSit || Request != "sit" || Done) return false;
            FirstSit = openingUsed = true;
            return true;
        }
        // Per-tick presentation signals use the judge's actual sight line.
        // A pair shares one handset even when the nearer student changes.
        internal bool RaisedPhone { get; private set; }
        internal bool PlantedPaw { get; private set; }
        internal float Listening { get; private set; }
        internal Vector3 Handset => target == null ? Vector3.zero : students[target.Id & ~1].Position;
        internal string EndSound => !Done ? "" : Count == 8 ? "purr" : "bell";
        int framingPair = -1;
        double raiseAt;
        bool pawDown;

        void Listen(Student shot, string action, float age, bool scored)
        {
            RaisedPhone = PlantedPaw = false;
            Listening = 0;
            bool close = !scored && shot != null && shot.Range <= 6 && !tookOff && elapsed < 45;
            int pair = close ? shot.Id / 2 : -1;
            if (pair != framingPair)
            {
                framingPair = pair;
                // Let the landing finish. The phone case brushes a sleeve
                // before Hummer swivels an ear at 0.59 s in the opening sit.
                raiseAt = elapsed + .28;
            }
            if (close && elapsed >= raiseAt)
            {
                RaisedPhone = true;
                raiseAt = double.PositiveInfinity;
            }
            bool lounge = close && Holding && action == "roll" && age >= .53f;
            PlantedPaw = lounge && !pawDown;
            pawDown = lounge;
            if (close && Holding)
            {
                float left = Exposure(System.Array.IndexOf(Poses, shot.Want)) - age;
                Listening = Mathf.SmoothStep(0, 1, Mathf.InverseLerp(.43f, .13f, left));
            }
        }

        float Exposure(int index) => index == 0 && FirstSit ? FirstSitTime : Delays[index];

        // In the lane the landing is already the start of the gesture.
        // Skip the long standing lead-in, reach the seated hips or resting
        // flank at the exposure, and ease back to the recorded clock. Free
        // play keeps every sample including the unhurried preparation.
        internal static float PoseSample(string action,float t)
        {
            float Ramp(float end)=>Mathf.SmoothStep(0,1,t/end);
            return action switch {
                "sit"=>t+.51f*Ramp(.28f)+.38f*Ramp(.78f),
                // Take the extra .16 s out of the standing lead, not the
                // fall. The .96 s shutter now sees the cheek settle at 1.80.
                "roll"=>t+(.16f*Ramp(.38f)+.68f*Ramp(.94f))*(1-Mathf.SmoothStep(0,1,(t-1.3f)/2.8f)),
                "stretch"=>t+.38f*Ramp(1.9f)*(1-Mathf.SmoothStep(0,1,(t-2.2f)/4.6f)),
                _=>t
            };
        }
        // Expose the picture as soon as the pose reads. The underlying
        // stretch can still play out in full if the player stays put.
        int PoseIndex(Student a) => elapsed > 40.8 ? 4 : a.Id / 2;
        string lastAction = "";
        float previousAge;
        bool seen, tookOff;
        bool flight, passed;
        Vector3 launch;
        float height;
        double launchTime;
        internal bool ExposeApex { get; private set; }

        // One photograph per crossing. A classmate standing just behind the
        // photographer shares the frame if both have a clear view. Do not
        // widen the timing window or allow a leap to ignore a pending pose.
        void FramePair()
        {
            Student lead=null;
            float best=2.55f;
            foreach(var a in students)
            {
                if(a.Won || !a.Clear || a.Want.Length>0)continue;
                float distance=(a.Range+a.LastRange)*.5f;
                if(distance>best)continue;
                lead=a;
                best=distance;
            }
            if(lead==null)return;
            lead.InFrame=ExposeApex=true;
            var partner=students[lead.Id^1];
            if(!partner.Won && partner.Clear && partner.Want.Length==0 &&
               (partner.Range+partner.LastRange)*.5f<=2.55f+PairReach-PhotoReach)
                partner.InFrame=true;
        }

        // A completed jump and a completed pounce have the same effect. A
        // stray land notification or a cancelled pose has no effect.
        string Detect(string action, float age, bool airborne, bool landed)
        {
            if (action != "sit" || airborne) FirstSit = false;
            if (action != lastAction || age < previousAge)
            {
                seen = false;
                if (Request != "" && Request != "jump" && action.Length > 0 && action != Request)
                    correction = elapsed + 1.7;
            }
            lastAction = action;
            previousAge = age;
            if (airborne) tookOff = true;
            bool touchdown = landed && tookOff;
            if (!airborne || landed) tookOff = false;
            if (touchdown) return "landing";
            if (seen || action.Length == 0) return "";
            int index = System.Array.IndexOf(Poses, action);
            if (index < 0 || age < Exposure(index)) return "";
            seen = true;
            return action;
        }

        void Judge(float dt, Vector3 cat, float speed, string action, float age, string move)
        {
            Progress = 0;
            bool landed = move == "landing";
            if (flight && elapsed - launchTime > 1.25) flight = false;
            if (!flight && cat.y > .15f && cat.y > height + dt)
            {
                flight = true;
                passed = false;
                launch = cat;
                launchTime = elapsed;
                foreach (Student a in students) a.InFrame = false;
            }
            // The 42 cm threshold separates a running tap from a pounce or trot.
            bool peak = flight && !passed && height > .70f && cat.y < height;
            ExposeApex=false;
            if (peak)
            {
                passed=true;
                if(Count>0 && speed>.36f)FramePair();
            }
            height = cat.y;
            bool longJump = landed && flight && Length(cat.x - launch.x, cat.z - launch.z) > 3.6f;
            Student lead = null;
            int score = Count;
            bool noticed = false;
            foreach (Student a in students)
            {
                if (a.Won) continue;
                if (flight) a.LastRange = a.Range;
                // A player who starts in time can finish after the deadline.
                bool posing = a.Want.Length > 0 && action == a.Want && elapsed - age < a.Until;
                if (!a.Close(PairReach) || (!posing && a.Until <= elapsed))
                {
                    a.Want = "";
                    a.Until = 0;
                }
                // First ask for a portrait. A later flying shot must never
                // steal a student's outstanding request.
                if (longJump && Count > 0 && a.Want.Length == 0 && a.InFrame && a.Close(7.15f))
                    a.Won = true;
                else if (landed && a.Close(PhotoReach))
                {
                    if (a.Want.Length == 0 && (lead == null || a.Range < lead.Range)) lead = a;
                }
                else if (a.Want.Length > 0 && move == a.Want &&
                    (a.Close(6) || a.Close(PairReach) && students[a.Id ^ 1].Close(6)))
                    a.Won = true;
                else if (move == "meow" && a.Want.Length == 0 && a.Close(7.5f))
                {
                    noticed |= a.Watch == 0;
                    a.Until = elapsed + 2.9;
                }
                if (a.Won)
                {
                    a.Want = "";
                    a.Until = 0;
                    score++;
                }
            }
            if (landed) flight = false;

            // If two pairs cross during the hop, honour the pose that was on
            // screen until landing. A wall or an actual miss still breaks it.
            if (lead != null && target != null && !target.Won && target.Want.Length == 0 && InReach)
                lead = target;
            int pose = lead == null ? -1 : PoseIndex(lead);
            offeredSit = pose == 0;
            Student nearest = null, shot = null, fallback = null;
            foreach (Student a in students)
            {
                // A landing belongs to one pair. Keep the partner in the
                // photo even when the nearer student is on the edge of reach.
                if (lead != null && a.Id / 2 == lead.Id / 2 && !a.Won && a.Want.Length == 0 && a.Close(PairReach))
                {
                    a.Want = Poses[pose];
                    // Someone still framing a shot at arm’s length keeps
                    // waiting. Leaving the pair clears it at the range check.
                    a.Until = 45;
                }
                // A student who sees a cat spring up stops mid-step to look.
                // This does not reserve a shot or extend the landing radius.
                var partner = students[a.Id ^ 1];
                bool watchingJump = tookOff && !a.Won && (a.Close(PhotoReach) ||
                    a.Close(PairReach) && !partner.Won && partner.Close(PhotoReach));
                a.Watch = a.Want.Length > 0 || watchingJump ? 1 : a.Until > elapsed ? .9f : 0;
                if (a.Won) continue;
                if (fallback == null || a.Range < fallback.Range) fallback = a;
                if (!a.Clear) continue;
                if (nearest == null || a.Range < nearest.Range) nearest = a;
                if (a.Want.Length > 0 && (shot == null || a.Range < shot.Range)) shot = a;
            }
            if (score > Count)
                Say(score == 8 ? "Our prof in AC 02 liked the photo." :
                    landed ? Flying[(score - 1) / 2] : Replies[System.Array.IndexOf(Poses, move)]);
            else if (lead != null) Say(Invitations[pose]);
            else if (landed && shot == null && nearest != null)
                Say(nearest.Range < 8.8f ? "A step closer, then jump!" : "Jump beside us, Hummer!");
            else if (noticed) Say("Hummer! Over here!");

            Request = "";
            // Don't switch the arrow between two classmates mid-stride.
            // A live pose request always takes priority.
            if (shot == null && nearest != null && target != null && !target.Won &&
                target.Clear && ((tookOff && InReach) || (target.Range <= nearest.Range + .7f &&
                (nearest.Range > PhotoReach || InReach))))
                nearest = target;
            target = shot ?? nearest ?? fallback;
            if (nearest == null) Hint = score == 8 ? "Class photo complete" : "Find students on the path";
            else if (shot != null && shot.Range <= 6)
            {
                if (action == shot.Want)
                {
                    Progress = Mathf.Clamp01(age / Exposure(System.Array.IndexOf(Poses, shot.Want)));
                    Hint = "Hold that pose…";
                }
                else
                {
                    Request = shot.Want;
                    Hint = Cues[System.Array.IndexOf(Poses, Request)];
                }
            }
            else if (shot != null) Hint = "Come closer for the photo";
            else if (flight) Hint = "Land near the students";
            else if (nearest.Range > 8.8f) Hint = "Run to the next students";
            else if (nearest.Range > PhotoReach) Hint = "Move closer to jump";
            else
            {
                Request = "jump";
                Hint = "Jump near them, then pose";
            }
            Listen(shot, action, age, score > Count);
        }
    }
}
