using System;
using UnityEngine;

namespace Hummer.Game
{
    // The native round owns the eight students and their photo. The host
    // owns the player's motor, pose, HUD, camera during play and best time.
    public sealed partial class ClassRound : IDisposable
    {
        public static Vector3 Spawn => new Vector3(27.89719626f, 0, 131.8f);
        public int Count { get; private set; }
        public bool Started { get; private set; }
        public bool Done { get; private set; }
        public float Elapsed => (float)elapsed;
        public float FinishTime => (float)finish;
        public string Request { get; private set; } = "jump";
        public string Hint { get; private set; } = "Jump near them, then pose";
        public string Message => elapsed < notice ? message : "";
        public string Upcoming => target == null ? "" :
            target.Want.Length > 0 ? target.Want : Poses[PoseIndex(target)];
        public float Progress { get; private set; }
        // The distance marker rounds metres. Every visible landing that
        // reads 3 m should earn the prompt. The second student can be up
        // to 2.03 world units behind the first in the same crossing.
        const float PhotoReach = 3.5f / .6f;
        const float PairReach = PhotoReach + 2.06f;
        public bool InReach => target != null && target.Close(PhotoReach);
        public bool Approaching => target != null && target.Want.Length == 0 && !InReach;
        public bool Holding => Progress > 0 && Progress < 1;
        public bool Correcting => elapsed < correction && Request != "" && Request != "jump";
        double correction;
        public bool HasTarget => target != null;
        public Vector3 Target => target == null ? Vector3.zero : target.Position;

        readonly Func<Vector3, Vector3, float> sight;
        const float LoungeRow = 11.25f;
        readonly Student[] students = new Student[8];
        readonly StudentCast cast;
        Student target;
        double elapsed, finish, notice;
        float sinceDraw;
        float animationTime;
        string message = "";
        bool disposed;

        // Author the crossing paths in the campus frame.
        // The boundary to Unity mirrors X for both positions and sight lines.
        internal static Vector3 Mirror(Vector3 p) => new Vector3(-p.x, p.y, p.z);
        internal static float Angle(float value) => Mathf.Atan2(Mathf.Sin(value), Mathf.Cos(value));
        internal static float Length(float x, float z) => Mathf.Sqrt(x * x + z * z);

        internal sealed class Student
        {
            public readonly int Id;
            public readonly float Lane, Radius, Pace;
            public float X, Z, Phase, Yaw, Gait, Speed, Watch, Since, Range, LastRange;
            public bool Won, Clear, InFrame;
            float exitSide;
            public double Until;
            public string Want = "";
            public Vector3 Position => new Vector3(-X, 0, Z);

            public Student(int id, float centre, float offset, float radius, float phase, float pace)
            {
                Id = id;
                int side = (id & 1) == 0 ? -1 : 1;
                // Give the second photographer the farther mark. A runner
                // can brake beside her friend and still see the phone.
                if (id / 2 == 1) side = -side;
                Lane = -Spawn.x + centre + side * .42f;
                Radius = radius;
                Phase = phase;
                Pace = pace;
                X = Lane + Radius * Mathf.Sin(phase);
                Z = Spawn.z + offset + side * .92f;
                Yaw = (Mathf.Cos(phase) > 0 ? .5f : -.5f) * Mathf.PI;
                Speed = Mathf.Abs(Mathf.Cos(phase));
            }

            public void Walk(float dt, Vector3 cat)
            {
                float before = X;
                if (!Won)
                {
                    Phase += dt * Pace / Radius * (1 - Mathf.Clamp01(Watch));
                    float goal = Lane + Radius * Mathf.Sin(Phase);
                    if (Id / 2 == 1)
                    {
                        // As he comes through, make room on either side.
                        // Cap the step even on a sprint or a reversed approach.
                        float row = Mathf.Abs(cat.z - (Spawn.z + LoungeRow));
                        float room = Mathf.SmoothStep(0,1,Mathf.InverseLerp(10f,5f,row));
                        // His friend leans in to greet him and gives way
                        // just as he goes by, leaving the camera a clear lane.
                        float aside = Mathf.SmoothStep(1.12f,1.43f,Mathf.InverseLerp(0,1.38f,cat.z-Z));
                        float mark = -Spawn.x + (Id == 2 ? 1.43f : -aside);
                        goal = Mathf.Lerp(goal, mark, room);
                        goal = X + Mathf.Clamp(goal-X,-Pace*dt,Pace*dt);
                    }
                    X = goal;
                }
                else
                {
                    // Finish the shutter reaction, then open a lane for
                    // Hummer. Commit to a side once, never cross in front
                    // of him when he swerves. Z remains the pair's own row.
                    if (exitSide == 0)
                        exitSide = Mathf.Abs(X-cat.x)>.12f ? Mathf.Sign(X-cat.x) : (Id%2==0?-1:1);
                    float verge = -Spawn.x + exitSide*(4.8f+.27f*(Id%3));
                    float leave = Mathf.SmoothStep(0,1,Mathf.InverseLerp(.47f,.97f,Since));
                    float clearance = Mathf.Max(0, (verge-X)*exitSide);
                    float pace = Mathf.Min(2.06f,Mathf.Sqrt(5.2f*clearance));
                    X += exitSide*Mathf.Min(clearance,dt*pace*leave);
                }
                float distance = Mathf.Abs(X - before);
                Range = Length(cat.x - X, cat.z - Z);
                float yaw = distance > .0003f ? Mathf.Atan2(X - before, 0) : Yaw;
                if ((Won && Since < .46f && Range < 5) || (Watch > .16f && distance < dt * .56f))
                    yaw = Mathf.Atan2(cat.x - X, cat.z - Z);
                Yaw += Angle(yaw - Yaw) * (1 - Mathf.Exp(-dt * 6.9f));
                Gait += distance;
                Speed += (Mathf.Min(1, distance / (dt * Pace)) - Speed) * (1 - Mathf.Exp(-dt * 12));
            }

            public bool Close(float radius) => Clear && Range <= radius;
        }

        public ClassRound(Transform parent, Func<Vector3, Vector3, float> sight)
        {
            this.sight = sight;
            for (int i = 0; i < 2; i++)
            {
                // Cross the lane mid-stride as the player finishes reading.
                // Even at the far end of the arc the second student is only
                // sqrt(4.92² + (1.88 + .42)²) = 5.43 units from the launch.
                // The jump, not the menu clock, makes them stop and turn.
                students[i] = new Student(i, 0, 4, 1.88f, -1.18f, 1.30f);
                // Keep the first manual pose in sight on the narrow approach.
                // Offset the paths so a wave never hides the camera.
                students[i + 2] = new Student(i + 2, i == 0 ? .52f : -.52f,
                    LoungeRow, .70f, i == 0 ? -.63f : 1.21f, 1.42f);
                students[i + 4] = new Student(i + 4, 1.56f, 18.65f, 2.85f, 1.22f, 1.36f);
                students[i + 6] = new Student(i + 6, -.52f, 26.3f, 3.35f, 2.1f, 1.55f);
            }
            target = students[1];
            cast = new StudentCast(parent, 8, 1, 9, 3, 4, 5, 6, 7);
            cast.Draw(0, 0, Mirror(Spawn), students);
        }

        public void Step(float dt, Vector3 player, float speed, bool moving, bool airborne,
            bool landed, string action, float age, bool commitVisuals=true)
        {
            if (disposed || Done || !(dt > 0) || float.IsInfinity(dt)) return;
            action = action ?? "";
            Vector3 cat = Mirror(player);
            animationTime += dt;
            if (!Started && (moving || airborne || action.Length > 0))
            {
                Started = true;
                foreach (Student a in students) a.Watch = 0;
            }
            if (!Started)
            {
                foreach (Student a in students) a.Walk(dt, cat);
            }
            else
            {
                // The reference clock uses a double 60 Hz interval. Accumulating
                // the rounded float here would close prompts one frame early.
                double delta = Math.Min(dt == 1f / 60 ? 1.0 / 60 : dt, 45 - elapsed);
                float slice = (float)delta;
                elapsed += delta;
                if (45 - elapsed < 1e-8) elapsed = 45;
                Vector3 eye = player + Vector3.up * .375f;
                foreach (Student a in students)
                {
                    a.Walk(slice, cat);
                    a.Clear = sight == null || (a.Range < 16 && sight(eye, a.Position + Vector3.up * 2.21f) >= .98f);
                }
                string move = Detect(action, age, airborne, landed);
                Judge(slice, cat, speed, action, age, move);
                foreach (Student a in students)
                {
                    if (!a.Won) continue;
                    if (a.Since == 0) Count++;
                    a.Since += dt;
                }
                if (Count == 8 && finish == 0) finish = elapsed;
                Done = elapsed >= 45 || (finish > 0 && elapsed >= finish + 1.2);
            }
            sinceDraw+=dt;
            // The final tick is drawn by StagePhoto in this same frame.
            if (commitVisuals && !Done)
            {
                cast.Draw(animationTime, sinceDraw, cat, students);
                sinceDraw=0;
            }
        }

        internal void ClearSight(Vector3 cat, Vector3 camera) => cast.ClearSight(cat, camera);

        void Say(string text)
        {
            message = text;
            notice = elapsed + 1.78;
        }

        public void Dispose()
        {
            if (disposed) return;
            disposed = true;
            cast.Dispose();
        }
    }
}
