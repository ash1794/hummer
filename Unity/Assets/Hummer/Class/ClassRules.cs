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
        static readonly float[] Delays = { .79f, 1.13f, 3.25f, 1.26f, .35f };
        string lastAction = "";
        float previousAge;
        bool seen, tookOff;
        bool flight, passed;
        Vector3 launch;
        float height;
        double launchTime;

        // A completed jump and a completed pounce have the same effect. A
        // stray land notification or a cancelled pose has no effect.
        string Detect(string action, float age, bool airborne, bool landed)
        {
            if (action != lastAction || age < previousAge) seen = false;
            lastAction = action;
            previousAge = age;
            if (airborne) tookOff = true;
            bool touchdown = landed && tookOff;
            if (!airborne || landed) tookOff = false;
            if (touchdown) return "landing";
            if (seen || action.Length == 0) return "";
            int index = System.Array.IndexOf(Poses, action);
            if (index < 0 || age < Delays[index]) return "";
            seen = true;
            return action;
        }

        void Judge(float dt, Vector3 cat, float speed, string action, float age, string move)
        {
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
            if (peak) passed = true;
            height = cat.y;
            bool longJump = landed && flight && Length(cat.x - launch.x, cat.z - launch.z) > 4.8f;
            Student lead = null;
            int score = Count;
            bool noticed = false;
            foreach (Student a in students)
            {
                if (a.Won) continue;
                if (peak && speed > .54f && a.Clear && (a.Range + a.LastRange) * .5f <= 1.68f)
                    a.InFrame = true;
                if (flight) a.LastRange = a.Range;
                // A player who starts in time can finish after the deadline.
                bool posing = a.Want.Length > 0 && action == a.Want && elapsed - age < a.Until;
                if (!a.Close(7.8f) || (!posing && a.Until <= elapsed))
                {
                    a.Want = "";
                    a.Until = 0;
                }
                // First ask for a portrait. A later flying shot must never
                // steal a student's outstanding request.
                if (longJump && Count > 0 && a.Want.Length == 0 && a.InFrame && a.Close(6.3f))
                    a.Won = true;
                else if (landed && a.Close(5.45f))
                {
                    if (a.Want.Length == 0 && (lead == null || a.Range < lead.Range)) lead = a;
                }
                else if (a.Want.Length > 0 && move == a.Want && a.Close(6))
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

            int pose = lead == null ? -1 : (elapsed > 40.8 ? 4 : lead.Id / 2);
            Student nearest = null, shot = null, fallback = null;
            foreach (Student a in students)
            {
                if (lead != null && !a.Won && a.Want.Length == 0 && a.Close(5.45f))
                {
                    a.Want = Poses[pose];
                    a.Until = elapsed + (pose == 2 ? 7 : 5.5);
                }
                a.Watch = a.Want.Length > 0 ? 1 : a.Until > elapsed ? .9f : 0;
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
            else if (noticed) Say("Hummer! Over here!");

            Request = "";
            // Don't switch the arrow between two classmates mid-stride.
            // A live pose request always takes priority.
            if (shot == null && nearest != null && target != null && !target.Won &&
                target.Clear && target.Range <= nearest.Range + .7f &&
                (nearest.Range > 5.45f || target.Range <= 5.45f))
                nearest = target;
            target = shot ?? nearest ?? fallback;
            if (nearest == null) Hint = score == 8 ? "Class photo complete" : "Find students on the path";
            else if (shot != null && shot.Range <= 6)
            {
                if (action == shot.Want) Hint = "Hold that pose…";
                else
                {
                    Request = shot.Want;
                    Hint = Cues[System.Array.IndexOf(Poses, Request)];
                }
            }
            else if (shot != null) Hint = "Come closer for the photo";
            else if (flight) Hint = "Land near the students";
            else if (nearest.Range > 8.8f) Hint = "Run to the next students";
            else if (nearest.Range > 5.45f) Hint = "Move closer to jump";
            else
            {
                Request = "jump";
                Hint = "Jump near them, then pose";
            }
        }
    }
}
