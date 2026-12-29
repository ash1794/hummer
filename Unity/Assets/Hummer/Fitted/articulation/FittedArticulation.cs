using System;
using UnityEngine;

namespace Hummer.Game
{
    // The source includes non-uniform scale on the skull and on each ear.
    // Resolve each child in head space before recovering its orientation.
    internal sealed class FittedArticulation
    {
        static readonly int EarL = Shader.PropertyToID("_FittedEarL");
        static readonly int EarR = Shader.PropertyToID("_FittedEarR");
        static readonly int JawProperty = Shader.PropertyToID("_FittedJaw");
        // Inverse of the two local orientations in the fitted registration.
        static readonly Quaternion Right = new Quaternion(-.18259060f,-.34947910f,.04371221f,.91794024f);
        static readonly Quaternion Left = new Quaternion(-.18511023f,.39277401f,.00362719f,.90080499f);
        readonly Material surface;
        Vector4 left, right, jaw;
        internal Vector4 Jaw => jaw;
        internal bool MouthEnabled { get; set; } = true;

        internal FittedArticulation(Material surface) { this.surface = surface; }

        static Quaternion Orientation(Matrix4x4 m) =>
            Quaternion.LookRotation(m.GetColumn(2), m.GetColumn(1));

        static Vector4 Pinna(Matrix4x4 ear, Matrix4x4 tip, Quaternion inverseRest)
        {
            // Some of the secondary fold travels down the shorter fitted ear.
            var baseRotation = Orientation(ear);
            var relative = Quaternion.Slerp(baseRotation, Orientation(tip), .32f) * inverseRest;
            // Reflect Unity to sculpt axes. A rotation axis is a pseudovector.
            var axis = new Vector3(relative.x, relative.z, -relative.y);
            // Preserve small flicks. Limit the tilt smoothly on deep folds.
            axis *= (relative.w < 0 ? -.89f : .89f) / Mathf.Sqrt(1f + 13f*axis.sqrMagnitude);
            return new Vector4(axis.x, axis.y, axis.z, Mathf.Sqrt(1f-axis.sqrMagnitude));
        }

        internal void Apply(Matrix4x4[] actor)
        {
            if (actor.Length != 116) throw new ArgumentException("Expected 116 actor matrices");
            var head = actor[2].inverse;
            right = Pinna(head*actor[4], head*actor[104], Right);
            left = Pinna(head*actor[7], head*actor[105], Left);
            var hinge = head*actor[3];
            float angle = Mathf.Atan2(-hinge.m12, hinge.m22);
            float opening = Mathf.Clamp01((angle-.00001f)/.25f);
            var tongue = head*actor[109];
            float lick = Mathf.Min(Mathf.Clamp01((tongue.m23-.306f)/.090f),
                                    Mathf.Clamp01((angle-.01f)/.1f));
            jaw = new Vector4(opening, lick, Mathf.Clamp(-tongue.m03,-.026f,.026f),
                              Mathf.Clamp(tongue.m13+.26f,-.03f,.03f));
            Bind(surface);
        }

        internal void Bind(Material destination)
        {
            destination.SetVector(EarL, left);
            destination.SetVector(EarR, right);
            destination.SetVector(JawProperty, MouthEnabled ? jaw : Vector4.zero);
        }
    }
}
