using System;
using UnityEngine;
using UnityEngine.Rendering;
using static Hummer.Game.ClassRound;

namespace Hummer.Game
{
    // Each slot has an independent skeleton. Several slots may share an outfit.
    // Pass world positions and Unity yaw in radians, with +Z at zero.
    public sealed class StudentCast : IDisposable
    {
        sealed class Rig
        {
            internal readonly Transform Root;
            internal readonly Transform[] Joints = new Transform[17];
            internal readonly SkinnedMeshRenderer Skin;
            internal readonly StudentModels.Outfit Outfit;
            internal readonly StudentMotion Motion;
            internal bool Near, Drawn;
            internal float cutaway;

            internal Rig(Transform parent, int slot, int id, StudentModels models)
            {
                Outfit = models.Outfits[id];
                // The handset variants use the original walk and grip.
                int style = id switch { 8 => 0, 9 => 2, _ => id };
                Motion = new StudentMotion(style, Outfit.Hip, Outfit.Scale, Outfit.Stride, Outfit.Bind);
                Root = new GameObject("Student " + slot).transform;
                Root.SetParent(parent, false);
                Root.localScale = Vector3.one * Outfit.Scale;
                for (int i = 0; i < Joints.Length; i++)
                {
                    var bone = Joints[i] = new GameObject(Outfit.Names[i]).transform;
                    int up = Outfit.Parents[i];
                    bone.SetParent(up < 0 ? Root : Joints[up], false);
                    bone.localPosition = Mirror(Outfit.Bind[i]);
                }
                Skin = Root.gameObject.AddComponent<SkinnedMeshRenderer>();
                Skin.sharedMesh = Outfit.Far;
                Skin.sharedMaterial = models.Fabric;
                Skin.rootBone = Root;
                Skin.bones = Joints;
                Skin.quality = SkinQuality.Bone1;
                Skin.localBounds = Bounds;
                Skin.enabled = false;
            }

            static readonly Bounds Bounds = new Bounds(new Vector3(0, 1.41f, 0), Vector3.one * 4.1f);
            internal void Apply()
            {
                Drawn = true;
                bool near = Motion.Range < (Near ? 12 : 10);
                if (near != Near)
                {
                    Near = near;
                    Skin.sharedMesh = near ? Outfit.Near : Outfit.Far;
                    Skin.localBounds = Bounds;
                }
                Skin.enabled = true;
                Skin.shadowCastingMode = Motion.Range < 23 ? ShadowCastingMode.TwoSided : ShadowCastingMode.Off;
                Root.SetPositionAndRotation(Mirror(Motion.Root), StudentMotion.Yaw(-Motion.Heading));
                for (int i = 0; i < Joints.Length; i++)
                {
                    Quaternion q = Motion.Q[i];
                    Joints[i].SetLocalPositionAndRotation(Mirror(Motion.P[i]), new Quaternion(q.x, -q.y, -q.z, q.w));
                    Joints[i].localScale = Motion.S[i];
                }
            }
        }

        readonly MaterialPropertyBlock lensBlock = new MaterialPropertyBlock();
        static readonly int Cutaway = Shader.PropertyToID("_LaneCutaway");

        // Use the actual camera-to-cat segment. Rotating the view, changing
        // aspect or jumping must never move a student or change a score.
        public static float Foreground(Vector3 cat, Vector3 camera, Vector3 feet)
        {
            var axis = camera - cat;
            axis.y = 0;
            float length = axis.magnitude;
            if (length < .1f) return 0;
            axis /= length;
            var delta = feet - cat;
            float along = Vector3.Dot(delta, axis);
            if (along <= 0 || along > length + .6f) return 0;
            float side = Mathf.Abs(delta.x * axis.z - delta.z * axis.x);
            // Protect the full width of the running pose. The occupied angle
            // of a shoulder increases sharply near the lens.
            float radius = .54f + .26f * Mathf.Clamp01(along / length);
            float near = Mathf.SmoothStep(0, 1, Mathf.Clamp01(along / .62f));
            float across = Mathf.SmoothStep(1, 0, Mathf.InverseLerp(radius, radius + .55f, side));
            return near * across;
        }

        internal void ClearSight(Vector3 cat, Vector3 camera)
        {
            foreach (var rig in rigs)
            {
                float value = rig.Drawn ? Foreground(cat, camera, rig.Root.position) : 0;
                if (value == rig.cutaway) continue;
                rig.cutaway = value;
                if (value == 0) rig.Skin.SetPropertyBlock(null);
                else
                {
                    lensBlock.SetFloat(Cutaway, value);
                    rig.Skin.SetPropertyBlock(lensBlock);
                }
            }
        }

        readonly Transform root;
        readonly StudentModels models;
        readonly Rig[] rigs;
        readonly StudentGround ground;
        bool disposed;

        public StudentCast(Transform parent, params int[] styles)
        {
            if (styles == null || styles.Length == 0) throw new ArgumentException(nameof(styles));
            foreach (int id in styles) if (id < 0 || id >= StudentModels.OutfitCount) throw new ArgumentOutOfRangeException(nameof(styles));
            models = StudentModels.Acquire();
            try
            {
                root = new GameObject("Students").transform;
                root.SetParent(parent, false);
                rigs = new Rig[styles.Length];
                for (int slot = 0; slot < rigs.Length; slot++) rigs[slot] = new Rig(root, slot, styles[slot], models);
                ground = new StudentGround(root, rigs.Length * 3, models.Ground);
            }
            catch { Dispose(); throw; }
        }

        internal Action<string> RoomListener(int slot) => rigs[slot].Motion.ReplyToCat;

        public void Begin()
        {
            ground.Begin();
            foreach (Rig rig in rigs) rig.Drawn = false;
        }

        public void Pose(int slot, float time, float dt, Vector3 position, float yaw, float gait,
            float speed, float watch, Vector3 player, bool won = false, float since = 0, string seat = "",
            bool portraitPair = false)
        {
            Rig rig = rigs[slot];
            StudentMotion m = rig.Motion;
            m.Animate(time, dt, Mirror(position), -yaw, gait, speed, watch, Mirror(player), won, since, seat, portraitPair);
            if (m.Range >= 75) return;
            m.RoomReply(time, Mirror(player), seat == "chair");
            rig.Apply();
            ground.Add(m, rig.Outfit.Scale, position.y, seat);
        }

        public void End()
        {
            foreach (Rig rig in rigs) if (!rig.Drawn) rig.Skin.enabled = false;
            ground.End();
        }

        internal void Draw(float time, float dt, Vector3 cat, Student[] actors)
        {
            Begin();
            foreach (Student a in actors)
                Pose(a.Id, time, dt, a.Position, -a.Yaw, a.Gait, a.Speed, a.Watch, Mirror(cat), a.Won, a.Since,
                    portraitPair: a.Id < 4);
            End();
        }

        public void Dispose()
        {
            if (disposed) return;
            disposed = true;
            // Scene unload can remove children before the game releases this cast.
            if (root)
            {
                root.gameObject.SetActive(false);
                RuntimeAssets.Remove(root.gameObject);
            }
            ground?.Dispose();
            models.Release();
        }
    }
}
