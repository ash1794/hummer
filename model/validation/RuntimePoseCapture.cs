#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Reflection;
using UnityEngine;
using Object = UnityEngine.Object;

namespace Hummer.Game
{
    // Copied only into a disposable project. Compiling in the runtime assembly
    // lets the harness use the same internal flags as the playable cat.
    public static class RuntimePoseCapture
    {
        const float Dt = 1f / 60f;
        const int Samples = 216;
        static string output;
        static BinaryWriter matrices, checks;
        static StreamWriter frames;
        static int frame;
        static readonly int[][] probes = new int[2][];
        static readonly Dictionary<HummerTake, string> labels = new();
        static FieldInfo Field(string name) => typeof(HummerRig).GetField(
            name, BindingFlags.NonPublic | BindingFlags.Instance) ?? throw new MissingFieldException(name);
        static readonly FieldInfo Previous = Field("previous"), Age = Field("previousAge"),
            LeadA = Field("leadA"), LeadB = Field("leadB");
        static string Take(FieldInfo field, HummerRig rig) =>
            field.GetValue(rig) is HummerTake t ? labels[t] : "";

        static BinaryWriter Bin(string path) => new(File.Open(
            Path.Combine(output, path), FileMode.CreateNew, FileAccess.Write, FileShare.None));
        static StreamWriter Text(string path) => new(File.Open(
            Path.Combine(output, path), FileMode.CreateNew, FileAccess.Write, FileShare.None));
        static void Write(BinaryWriter w, Vector3 p) { w.Write(p.x); w.Write(p.y); w.Write(p.z); }
        static void Write(BinaryWriter w, Vector4 p) { w.Write(p.x); w.Write(p.y); w.Write(p.z); w.Write(p.w); }
        static void Write(BinaryWriter w, Matrix4x4 m)
        {
            for (int r=0; r<4; ++r) for (int c=0; c<4; ++c) w.Write(m[r,c]);
        }

        // Keep the exact affine transform through the lid helpers. Subtracting
        // large world-space coordinates loses precision around the eyes.
        static Matrix4x4 Relative(Transform node, Transform actor)
        {
            if (node == actor) return Matrix4x4.identity;
            return Relative(node.parent, actor) *
                Matrix4x4.TRS(node.localPosition, node.localRotation, node.localScale);
        }

        static string PathOf(Transform node, Transform root)
        {
            if (node == root) return root.name;
            return PathOf(node.parent, root) + "/" + node.name + "[" + node.GetSiblingIndex() + "]";
        }

        static void Skeleton(SkinnedMeshRenderer[] skins)
        {
            var data = HummerData.Current;
            foreach (var item in data.Takes) labels[item.Value] = item.Key;
            var bones = skins[0].bones;
            using var header = Text("bones.tsv");
            header.WriteLine("index\tname\tparent\tpath");
            for (int i=0; i<bones.Length; ++i)
            {
                var p = bones[i].parent;
                while (p.name == "Lid plane") p = p.parent;
                if (p != (data.Parents[i] < 0 ? skins[0].rootBone : bones[data.Parents[i]]) ||
                    data.Names[i] != bones[i].name) throw new InvalidDataException("Bone index " + i);
                header.WriteLine($"{i}\t{bones[i].name}\t{data.Parents[i]}\t{PathOf(bones[i], skins[0].rootBone)}");
            }
            using var bind = Bin("bind.bin");
            using var vertices = Bin("probes.bin");
            for (int part=0; part<skins.Length; ++part)
            {
                var mesh = skins[part].sharedMesh;
                if (mesh != data.Meshes[part]) throw new InvalidDataException("Part order");
                var maps = mesh.bindposes;
                if (maps.Length != bones.Length) throw new InvalidDataException("Bind count");
                foreach (var m in maps) Write(bind, m);
                if (part == 2) continue;
                var v = mesh.vertices;
                var w = mesh.boneWeights;
                var seen = new HashSet<int>();
                var ids = new List<int>();
                for (int j=0; j<w.Length; ++j)
                    if (seen.Add(w[j].boneIndex0)) ids.Add(j);
                for (int j=0; ids.Count<Samples; ++j) ids.Add((int)(((long)j*48271+73) % v.Length));
                probes[part] = ids.ToArray();
                foreach (int j in ids)
                {
                    var b = w[j];
                    vertices.Write(j);
                    Write(vertices, v[j]);
                    vertices.Write(b.boneIndex0); vertices.Write(b.boneIndex1);
                    vertices.Write(b.boneIndex2); vertices.Write(b.boneIndex3);
                    vertices.Write(b.weight0); vertices.Write(b.weight1);
                    vertices.Write(b.weight2); vertices.Write(b.weight3);
                }
            }
        }

        sealed class Sequence : IDisposable
        {
            readonly string label;
            readonly GameObject player;
            readonly HummerRig rig;
            readonly CampusMotor motor;
            readonly SkinnedMeshRenderer[] skins;
            readonly Transform[] bones;
            readonly MaterialPropertyBlock block = new();
            readonly Mesh baked = new();
            int tick;
            string lastTake, lastPhase;

            internal Sequence(string name)
            {
                label = name;
                player = new GameObject("Actor");
                rig = HummerRig.Spawn(player.transform);
                rig.Playable = name != "registration";
                if (rig.Playable)
                {
                    motor = new CampusMotor(player.transform);
                    motor.Reset(ClassRound.Spawn, 0);
                }
                else rig.PortraitTail(true);
                var all = rig.GetComponentsInChildren<SkinnedMeshRenderer>(true);
                skins = Array.ConvertAll(HummerData.Current.Meshes, m =>
                    Array.Find(all, r => r.sharedMesh == m) ?? throw new InvalidDataException(m.name));
                bones = skins[0].bones;
                if (frame == 0) Skeleton(skins);
            }

            void Sample(string action, float age, Vector2 drive, bool sprint, string input, bool last)
            {
                string phase = motor?.Phase ?? "";
                string state = motor?.Motion ?? "";
                if (string.IsNullOrEmpty(state)) state = action;
                else age = motor.MotionAge;
                float speed = motor?.Speed ?? 0, turn = motor?.Turn ?? 0;
                var chair = motor != null && (state=="sit" || state=="stretch")
                    ? motor.ChairSupport() : default;
                rig.Pose(state, age, speed, turn, Dt, drive, sprint, chair, true);
                string take = Take(Previous, rig);
                frames.WriteLine(FormattableString.Invariant(
                    $"{label}\t{tick}\t{state}\t{phase}\t{age:R}\t{take}\t{(float)Age.GetValue(rig):R}\t{Take(LeadA,rig)}\t{Take(LeadB,rig)}\t{speed:R}\t{turn:R}\t{drive.x:R}\t{drive.y:R}\t{(sprint?1:0)}\t{(motor?.Landed==true?1:0)}\t{(motor?.Grounded==false?0:1)}\t{(rig.Licking?1:0)}\t{input}"));
                var actor = player.transform;
                Write(matrices, actor.localToWorldMatrix);
                Write(matrices, Relative(skins[0].transform, actor));
                foreach (var bone in bones) Write(matrices, Relative(bone, actor));
                for (int j=0; j<4; ++j) Write(matrices, rig.PawPoint(j));
                for (int j=0; j<4; ++j)
                {
                    var paw = bones[26+14*j];
                    Write(matrices, paw.position + paw.forward * (.086f*rig.transform.lossyScale.y));
                }
                skins[1].GetPropertyBlock(block);
                Write(matrices, block.GetVector("_Gaze"));
                Write(matrices, block.GetVector("_Whiskers"));
                if (tick%120 == 0 || last || phase != lastPhase || take != lastTake || input != "")
                {
                    checks.Write(frame);
                    for (int part=0; part<2; ++part)
                    {
                        skins[part].BakeMesh(baked, false);
                        var v = baked.vertices;
                        foreach (int id in probes[part]) Write(checks, v[id]);
                    }
                }
                ++tick; ++frame;
                lastTake = take;
                lastPhase = phase;
            }

            internal void Step(int count, string action="", float angle=0, float power=0,
                bool sprint=false, string input="", bool autoplay=false)
            {
                float a = angle * Mathf.Deg2Rad;
                Vector2 drive = new Vector2(Mathf.Sin(a), Mathf.Cos(a))*power;
                if (input=="jump") motor.Jump();
                if (input=="charge") motor.Jump(true);
                if (input=="release") motor.ReleaseJump();
                if (input=="cancel") motor.CancelJump();
                if (input=="pounce" && !motor.Pounce()) throw new InvalidDataException("No pounce");
                for (int j=0; j<count; ++j)
                {
                    motor?.Step(Dt, drive, sprint);
                    float age = (autoplay || !rig.Playable ? j : j+1) * Dt;
                    Sample(action, age, drive, sprint, j==0 ? input : "", j+1==count);
                }
            }

            public void Dispose()
            {
                rig.Dispose();
                Object.DestroyImmediate(player);
                Object.DestroyImmediate(baked);
            }
        }

        static void Run(string name, Action<Sequence> actions)
        {
            using var s = new Sequence(name);
            actions(s);
            Debug.Log($"POSE_SEQUENCE {name} {frame}");
        }

        static void Record()
        {
            Run("registration", s => s.Step(90));
            Run("gaits", s => {
                s.Step(90); s.Step(115, power:.21f); s.Step(110, power:1);
                s.Step(86, power:1, sprint:true); s.Step(68);
            });
            Run("turns", s => {
                s.Step(42); s.Step(54, power:.58f); s.Step(44, "", -85, .65f);
                s.Step(46, "", 74, .86f); s.Step(48, "", -114, 1, true);
                s.Step(44, "", 97, 1, true); s.Step(55);
            });
            Run("sit_rise", s => { s.Step(45); s.Step(180, "sit"); s.Step(90); });
            Run("sit_reverse", s => {
                s.Step(180, "sit"); s.Step(11, "", 116, 1, true);
                s.Step(62, "", -64, 1, true, "reverse"); s.Step(45);
            });
            Run("sit_stop", s => {
                s.Step(180, "sit"); s.Step(17, "", -45, .58f);
                s.Step(40, input:"stop"); s.Step(65, "", 80, .8f, input:"resume");
            });
            Run("sit_depart", s => { s.Step(180, "sit"); s.Step(96, "", 76, .8f); });
            Run("jump", s => { s.Step(50); s.Step(120, input:"jump"); });
            Run("charged_jump", s => {
                s.Step(56, power:.6f); s.Step(15, power:.6f, input:"charge");
                s.Step(110, power:.6f, input:"release"); s.Step(42);
            });
            Run("pounce", s => { s.Step(45); s.Step(34, "pounce", input:"pounce"); s.Step(60); });
            Run("groom", s => { s.Step(35); s.Step(435, "groom"); s.Step(72); });
            Run("groom_interrupt", s => {
                s.Step(50); s.Step(238, "groom"); s.Step(90, "", -85, .72f, input:"turn");
            });
            Run("rest_cycle", s => {
                s.Step(48); s.Step(260, "sit", autoplay:true); s.Step(2220, "fullGroom", autoplay:true);
                s.Step(378, "loaf", autoplay:true); s.Step(1434, "nap", autoplay:true);
                s.Step(192, "stretch", autoplay:true); s.Step(60);
            });
            Run("nap_interrupt", s => {
                s.Step(165, "loaf"); s.Step(135, "nap"); s.Step(90, "", 120, .8f, input:"turn");
            });
            Run("roll", s => { s.Step(35); s.Step(145, "roll"); s.Step(65); });
            Run("face", s => { s.Step(35); s.Step(82, "meow"); s.Step(168, "purr"); s.Step(40); });
        }

        public static void Capture()
        {
            CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
            output = Environment.GetEnvironmentVariable("HUMMER_TRACKS");
            if (string.IsNullOrWhiteSpace(output)) throw new InvalidOperationException("Set HUMMER_TRACKS");
            Directory.CreateDirectory(output);
            using var anchorObject = new Keeper();
            using var meta = Text("frames.tsv");
            using var poses = Bin("poses.bin");
            using var probesOut = Bin("bakes.bin");
            frames = meta; matrices = poses; checks = probesOut;
            frames.WriteLine("clip\ttick\tstate\tphase\tage\ttake\ttake_age\tlead_a\tlead_b\tspeed\tturn\tdrive_x\tdrive_z\tsprint\tlanded\tgrounded\tlick\tinput");
            Record();
            Debug.Log($"POSE_COMPLETE {frame} {Application.unityVersion}");
        }

        // Keep one owner across clips to avoid repeatedly inflating the same
        // shared archive while each fresh actor resets its own solver state.
        sealed class Keeper : IDisposable
        {
            readonly HummerData data = HummerData.Acquire();
            public void Dispose() => data.Release();
        }
    }
}
#endif
