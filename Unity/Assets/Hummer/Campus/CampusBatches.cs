using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

namespace Hummer.Game
{
    [DefaultExecutionOrder(800)]
    internal sealed class CampusBatches : MonoBehaviour
    {
        internal struct Site
        {
            internal Matrix4x4 frame;
            internal Vector4 tint;
            internal float nearSq, farSq, radius;
            internal Vector3 centre;
            internal Site(Matrix4x4 frame, Vector4 tint, float near, float far)
            {
                this.frame = frame;
                this.tint = tint;
                nearSq = near * near;
                farSq = far * far;
                centre = default;
                radius = 0;
            }
        }

        internal sealed class Batch
        {
            // Stay below the matrix budget even for non-uniform scales.
            // GLES3 has a smaller uniform buffer for instanced transforms.
            #if UNITY_WEBGL && !UNITY_EDITOR
            const int Capacity = 96;
            #else
            const int Capacity = 256;
            #endif
            static readonly int Tint = Shader.PropertyToID("_SiteTint");
            readonly Matrix4x4[] transforms = new Matrix4x4[Capacity];
            readonly Vector4[] colors = new Vector4[Capacity];
            readonly Mesh mesh;
            readonly Site[] sites;
            readonly bool casts;
            RenderParams draw;
            Matrix4x4 root;
            bool identity;
            int used;

            internal Batch(Mesh mesh, Material mat, Site[] sites, ShadowCastingMode shadows, bool receive)
            {
                this.mesh = mesh;
                this.sites = sites;
                casts = shadows != ShadowCastingMode.Off;
                draw = new RenderParams(mat)
                {
                    matProps = new MaterialPropertyBlock(),
                    shadowCastingMode = shadows, receiveShadows = receive,
                    lightProbeUsage = LightProbeUsage.Off, motionVectorMode = MotionVectorGenerationMode.Camera
                };
                var bounds = mesh.bounds;
                for (int i = 0; i < sites.Length; i++)
                {
                    ref Site s = ref sites[i];
                    s.centre = s.frame.MultiplyPoint3x4(bounds.center);
                    var scale = s.frame.lossyScale;
                    s.radius = Vector3.Scale(bounds.extents, scale).magnitude + .12f;
                }
            }

            internal void Begin(Matrix4x4 transform, Camera camera, int layer)
            {
                root = transform;
                identity = transform.Equals(Matrix4x4.identity);
                draw.camera = camera;
                draw.layer = layer;
            }

            internal void Render(Vector3 eye, Plane[] planes)
            {
                float shadowReach = CampusGame.CompactRenderer ? 29 * 29 : 64 * 64;
                for (int i = 0; i < sites.Length; i++)
                {
                    ref readonly Site site = ref sites[i];
                    // All levels of a tree share the same planting point. Their
                    // individual crown bounds differ, so use those for culling only.
                    var origin = new Vector3(site.frame.m03, site.frame.m13, site.frame.m23);
                    float distance = (origin - eye).sqrMagnitude;
                    if (site.farSq > 0 && (distance < site.nearSq || distance >= site.farSq)) continue;
                    // Keep nearby offscreen shadow casters in the sun pass.
                    if ((!casts || distance > shadowReach) && !Visible(planes, site.centre, site.radius)) continue;
                    Add(site.frame, site.tint);
                }
                Flush();
            }

            internal void Add(in Matrix4x4 frame, Vector4 color)
            {
                transforms[used] = identity ? frame : root * frame;
                colors[used++] = color;
                if (used == Capacity) Flush();
            }

            internal void Flush()
            {
                if (used == 0) return;
                draw.matProps.SetVectorArray(Tint, colors);
                Graphics.RenderMeshInstanced(draw, mesh, 0, transforms, used);
                used = 0;
            }
        }

        readonly List<Object> owned = new List<Object>();
        readonly List<Batch> batches = new List<Batch>();
        readonly Plane[] planes = new Plane[6];
        internal readonly CampusLawn lawn = new CampusLawn();

        internal T Keep<T>(T resource) where T : Object
        {
            owned.Add(resource);
            return resource;
        }

        internal void Register(Mesh mesh, Material mat, Site[] sites, ShadowCastingMode shadows, bool receive, int grass)
        {
            var batch = new Batch(mesh, mat, sites, shadows, receive);
            if (grass < 0) batches.Add(batch);
            else lawn.draw[grass] = batch;
        }

        internal static bool Visible(Plane[] planes, Vector3 point, float radius)
        {
            for (int i = 0; i < 6; i++) if (planes[i].GetDistanceToPoint(point) < -radius) return false;
            return true;
        }

        void LateUpdate() => DrawFor(Camera.main);

        internal void DrawFor(Camera camera)
        {
            if (!camera) return;
            var root = transform.localToWorldMatrix;
            var eye = transform.InverseTransformPoint(camera.transform.position);
            GeometryUtility.CalculateFrustumPlanes(camera.projectionMatrix * camera.worldToCameraMatrix * root, planes);
            foreach (var batch in batches)
            {
                batch.Begin(root, camera, gameObject.layer);
                batch.Render(eye, planes);
            }
            lawn.Render(eye, planes, root, camera, gameObject.layer);
        }

        void OnDestroy()
        {
            for (int i = owned.Count - 1; i >= 0; i--) if (owned[i]) Destroy(owned[i]);
            owned.Clear();
        }
    }
}
