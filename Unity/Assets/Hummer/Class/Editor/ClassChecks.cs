// After exporting the students, run the Unity Editor with
// -batchmode -quit -projectPath <Unity> -executeMethod Hummer.Game.Editor.ClassChecks.Run
using System;
using UnityEngine;

namespace Hummer.Game.Editor
{
    public static class ClassChecks
    {
        const float Tick = 1f / 60;
        static void Check(bool condition, string message)
        {
            if (!condition) throw new InvalidOperationException(message);
        }

        static void Stand(ClassRound round, Vector3 position, int ticks, string action = "")
        {
            for (int i = 1; i <= ticks; i++)
                round.Step(Tick, position, 0, false, false, false, action, i * Tick);
        }

        static void Jump(ClassRound round, Vector3 position)
        {
            for (int j = 1; j <= 60; j++)
            {
                float u = j / 60f;
                Vector3 p = position + Vector3.up * (7.6f * u * (1 - u));
                round.Step(Tick, p, 0, false, j < 60, j == 60, "", 0);
            }
        }

        // This route only sees the target and prompt. It reaches each pair
        // on foot, jumps near them, then holds the requested pose.
        static void Follow(ClassRound round)
        {
            Vector3 p = ClassRound.Spawn;
            for (int i = 0; i < 2700 && round.Count < 8 && !round.Done; i++)
            {
                Check(round.HasTarget, "Missing student");
                Vector3 direction = round.Target - p;
                if (direction.magnitude > 2)
                {
                    p += direction.normalized * (4.8f * Tick);
                    round.Step(Tick, p, .5f, true, false, false, "", 0);
                }
                else if (round.Request == "jump") Jump(round, p);
                else if (round.Request.Length > 0)
                {
                    string action = round.Request;
                    int before = round.Count;
                    for (int j = 1; j <= 210 && round.Count == before; j++)
                        round.Step(Tick, p, 0, false, false, false, action, j * Tick);
                    Check(round.Count > before, "No response to " + action);
                }
                else Stand(round, p, 1);
            }
            Check(round.Count == 8 && !round.HasTarget && round.FinishTime > 0, "Incomplete class");
            float finish = round.FinishTime;
            Stand(round, p, 90);
            Check(round.Done && round.FinishTime == finish, "Final reaction changed the time");
        }

        public static void CheckRules(Transform root)
        {
            var subject = ClassRound.Spawn;
            for (int heading = 0; heading < 360; heading += 15)
            {
                var axis = Quaternion.Euler(0, heading, 0) * Vector3.forward;
                var side = Vector3.Cross(axis, Vector3.up);
                var lens = subject + 3 * axis + 2 * Vector3.up;
                float Fade(float z, float x) => StudentCast.Foreground(subject, lens, subject + axis*z + side*x);
                Check(Fade(-1,0)==0 && Fade(1,1.5f)==0, "A spectator outside the sightline vanished.");
                Check(Fade(1,.4f)==1 && Fade(2.8f,.3f)==1, "A passing student covers Hummer.");
                Check(Fade(.31f,0)>.48f && Fade(.31f,0)<.52f, "The crossing popped.");
                Check(StudentCast.Foreground(subject,subject,subject)==0, "A class photo inherited a cutaway.");
            }
            Vector3 p = ClassRound.Spawn;
            using (var r = new ClassRound(root, (eye, person) => 1))
            {
                Vector3 initial = r.Target;
                Stand(r, p, 60);
                Check(Vector3.Distance(initial, r.Target) > .25f, "Students froze before the first input");
                Stand(r, p, 540);
                Check((r.Target - p).magnitude < 5.45f && r.Count == 0, "Watching changed the opening shot");
                Check(!r.Started && r.Elapsed == 0 && r.Request == "jump", "Clock ran before the first move");
                Jump(r, p);
                Check(r.Count == 0 && r.Request == "sit", "First portrait");
                Stand(r, p, 663);
                Check(r.Request == "sit" && r.Count == 0, "First request vanished while reading it");
                Stand(r, p, 24, "meow");
                Stand(r, p, 30, "sit");
                Stand(r, p, 1);
                Check(r.Count == 0, "Wrong or interrupted pose counted");
                Stand(r, p, 48, "sit");
                Check(r.Count == 2, "Shared portrait");
                Stand(r, p, 2700);
                Check(r.Done && r.Elapsed == 45 && r.Count == 2 && r.FinishTime == 0, "Timeout");
            }
            using (var r = new ClassRound(root, (eye, person) => 1))
            {
                // Reproduce a first-time player repeating Sit at the next pair.
                Jump(r, p);
                Stand(r, p, 48, "sit");
                Check(r.Count == 2 && r.Upcoming == "roll" && r.Approaching, "Second pose hidden on approach");
                Vector3 second = p + new Vector3(1.42f, 0, 11.25f);
                Jump(r, second);
                Stand(r, second, 51, "sit");
                Check(r.Count == 2 && r.Request == "roll" && r.Correcting, "Repeating Sit lost the Lounge request");
                Stand(r, second, 21, "roll");
                Check(r.Count == 2 && r.Holding && !r.Correcting, "Missing shutter feedback");
                Stand(r, second, 60, "roll");
                Check(r.Count == 4 && r.Upcoming == "stretch" && !r.Holding, "Could not recover the second portrait");
            }
            using (var r = new ClassRound(root, (eye, person) => 1))
            {
                // Let the moving pair reach the middle of the path first.
                // Check the distance at takeoff as well as on landing.
                Vector3 edge = p - Vector3.forward * 2.61f;
                Stand(r,edge,96);
                r.Step(Tick,edge,0,true,false,false,"",0);
                float metres=(r.Target-edge).magnitude*.6f;
                Check(metres>3.4f && Mathf.RoundToInt(metres)==3 && r.Request=="jump",
                    "Missing 3 m edge setup at "+metres);
                Jump(r, edge);
                Check(r.Request == "sit" && Mathf.RoundToInt((r.Target-edge).magnitude*.6f)==3,
                    "Lost a visible 3 m landing");
                Stand(r, edge, 55, "sit");
                Check(r.Count == 2, "Partner left a valid edge portrait");
            }
            using (var r = new ClassRound(root, (eye, person) => 1))
            {
                // A near miss must never promise a pose that cannot be scored.
                Vector3 shortOfPair = p - Vector3.forward * 3;
                Jump(r, shortOfPair);
                Check(!r.InReach && r.Approaching && r.Request == "" && r.Message.Contains("closer"),
                    "A short hop needs a recovery cue");
                var air = p + Vector3.up * .7f;
                r.Step(Tick, air, 0, false, true, false, "", 0);
                var still = r.Target;
                for (int j = 1; j <= 24; j++) r.Step(Tick, air, 0, false, true, false, "", 0);
                Check(r.InReach && Vector3.Distance(still, r.Target) < .02f && r.Count == 0,
                    "Students walked out of a visible jump");
                r.Step(Tick, p, 0, false, false, true, "", 0);
                Check(r.Request == "sit" && r.Count == 0, "Looking at a jump must not score a pose");
            }
            using (var r = new ClassRound(root, (eye, person) => .97f))
            {
                Jump(r, p);
                Stand(r, p, 55, "sit");
                Check(r.Count == 0 && r.Request == "", "Photographed through a wall");
            }
            using (var r = new ClassRound(root, (eye, person) => 1))
            {
                for (int i = 1; i <= 2700; i++)
                {
                    float u = i % 60 / 60f;
                    float z = 32 - Mathf.Abs(i % 480 / 7.5f - 32);
                    Vector3 cat = p + new Vector3(0, 7.6f * u * (1 - u), z);
                    r.Step(Tick, cat, 1, true, u > 0, u == 0, "", 0);
                }
                Check(r.Done && r.Count == 0, "Jumping without the first requested pose scored");
            }
            using (var r = new ClassRound(root, (eye, person) => 1)) Follow(r);
        }

        public static void Run()
        {
            var stage = new GameObject("Class checks");
            try
            {
                CheckRules(stage.transform);
                var player = new GameObject("Player").transform;
                player.SetParent(stage.transform, false);
                var view = new GameObject("Photo").AddComponent<Camera>();
                view.transform.SetParent(stage.transform, false);
                view.enabled = false;
                view.aspect = 16f / 9;
                ClassRound.CheckTricks(stage.transform,player,view);
                using (var r = new ClassRound(stage.transform, (eye, person) => 1))
                {
                    Follow(r);
                    r.StagePhoto(player, view);
                    var people = stage.GetComponentsInChildren<SkinnedMeshRenderer>();
                    Check(people.Length == 8, "Missing students");
                    var previous = new Vector3[8];
                    int n = 0;
                    foreach (var person in people)
                    {
                        // Verify the visible cast, not an incidental vertex count. Different
                        // clothes and hair can use fewer vertices than a previous far cut.
                        var mesh = person.sharedMesh;
                        Check(person.enabled && person.bones.Length == 17 && mesh && mesh.name.EndsWith(" near"),
                            "Class portrait is missing the near student mesh");
                        var weights = mesh.boneWeights;
                        Check(mesh.bindposes.Length == 17 && weights.Length == mesh.vertexCount &&
                              mesh.colors.Length == mesh.vertexCount && mesh.normals.Length == mesh.vertexCount,
                              mesh.name + " has incomplete skin data");
                        var used = new bool[17];
                        foreach (int index in mesh.triangles)
                        {
                            BoneWeight bone = weights[index];
                            Check(bone.boneIndex0 >= 0 && bone.boneIndex0 < used.Length && bone.weight0 == 1,
                                  "Expected a rigid student joint");
                            used[bone.boneIndex0] = true;
                        }
                        for (int joint = 0; joint < used.Length; joint++)
                            if (joint != 1 && joint != 4) // skirt hem and hair are optional
                                Check(used[joint], mesh.name + " missing " + person.bones[joint].name);
                        float metres = mesh.bounds.size.y * person.transform.lossyScale.y * .60f;
                        Check(metres > 1.45f && metres < 1.96f, mesh.name + " standing height out of scale");
                        Check(person.sharedMaterial.shader.isSupported, "Student shader unsupported");
                        Vector3 head = view.WorldToViewportPoint(person.bones[2].position);
                        Check(head.z > 0 && head.x > .09f && head.x < .91f && head.y > .09f && head.y < .91f,
                            "Cropped class portrait");
                        for (int j = 0; j < n; j++)
                        {
                            Vector3 gap = head - previous[j];
                            Check(new Vector2(view.aspect * gap.x, gap.y).magnitude > .14f, "Overlapping faces");
                        }
                        previous[n++] = head;
                    }
                }
                using (var r = new ClassRound(stage.transform, (eye, person) => 1))
                {
                    Jump(r, ClassRound.Spawn);
                    Stand(r, ClassRound.Spawn, 2700);
                    r.StagePhoto(player, view);
                    foreach (var person in stage.GetComponentsInChildren<SkinnedMeshRenderer>())
                        Check(!person.enabled, "A student stayed in the zero-score photo");
                }
                Debug.Log("Class checks passed. First move, poses, sight, jump-only run, timeout and group photos.");
            }
            finally { UnityEngine.Object.DestroyImmediate(stage); }
        }
    }
}
