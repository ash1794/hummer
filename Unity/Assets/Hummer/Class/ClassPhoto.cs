using System;
using UnityEngine;
using static UnityEngine.Mathf;

namespace Hummer.Game
{
    public sealed partial class ClassRound
    {
        static readonly float[] PhotoDepth = { 5.64f, 7.21f, 6.83f, 7.12f, 5.64f, 7.23f, 6.63f, 5.94f };
        static readonly float[] PhotoAge = { .69f, .85f, .58f, .71f, .69f, .62f, .92f, .68f };
        static readonly float[][] PhotoX = {
            Array.Empty<float>(), new[] { .176f }, new[] { -.161f, .161f }, new[] { -.231f, 0, .231f },
            new[] { -.273f, -.096f, .096f, .273f }, new[] { -.309f, -.15f, 0, .15f, .309f },
            new[] { -.315f, -.198f, -.088f, .086f, .198f, .315f },
            new[] { -.317f, -.218f, -.115f, 0, .115f, .218f, .317f },
            new[] { -.36f, -.28f, -.172f, -.088f, .197f, .086f, .36f, .282f }
        };

        // Rank each row independently, breaking equal ranks in favour of the
        // front row. The phone needs room on the left of small groups.
        internal static int[] Seating(int mask, int count)
        {
            int[] front = count < 7 ? new[] { 4, 0, 6, 7 } : new[] { 0, 4, 6, 7 };
            int[] back = { 3, 5, 1, 2 };
            int n = 0, m = 0;
            foreach (int id in front) if ((mask & (1 << id)) != 0) front[n++] = id;
            foreach (int id in back) if ((mask & (1 << id)) != 0) back[m++] = id;
            int[] result = new int[count];
            for (int i = 0, j = 0; i + j < count;)
            {
                bool low = j == m || (i < n && (2 * i + 1) * m <= (2 * j + 1) * n);
                result[i + j] = low ? front[i++] : back[j++];
            }
            return result;
        }

        internal static Vector3 PlaceInPhoto(int count, int id, int index, float angle, float distance)
        {
            float d = PhotoDepth[id];
            float side = PhotoX[count][index] * (32f / 9) * Tan(19 * Deg2Rad) * d;
            if (id == 4 && count == 1) side = -side;
            return new Vector3(27.9f - Cos(angle) * side - Sin(angle) * (distance - d), 0,
                150 - Sin(angle) * side + Cos(angle) * (distance - d));
        }

        // Call once the bell has rung. The caller supplies a 16:9 camera
        // and poses the cat sitting at age 2.32, looking into this lens.
        public void StagePhoto(Transform player, Camera camera)
        {
            if (disposed || !Done) return;
            // Every invited student must reappear in the commemorative photo.
            cast.ClearSight(Vector3.zero, Vector3.zero);
            float distance = Count == 0 ? 1.46f : Count < 4 ? 1.72f : 1.95f;
            float height = Count == 0 ? .343f : Count < 4 ? .278f : .312f;
            float centre = Count == 0 ? .321f : Count < 4 ? .46f : .521f;
            float angle = Count == 0 ? -.21f : -.49f;
            Vector3 origin = new Vector3(27.9f, 0, 150);
            Vector3 lens = origin + new Vector3(-Sin(angle) * distance, height, Cos(angle) * distance);
            player.SetPositionAndRotation(origin, StudentMotion.Yaw(-angle - .41f));
            camera.ResetProjectionMatrix();
            camera.fieldOfView = Count == 0 ? 35 : 38;
            camera.transform.position = lens;
            camera.transform.LookAt(origin + Vector3.up * centre);

            Vector3 aim = lens + (origin - lens) * 1.71f;
            aim.y = .312f - .37f * 1.07f;
            int mask = 0;
            foreach (Student a in students) if (a.Won) mask |= 1 << a.Id;
            int[] order = Seating(mask, Count);
            cast.Begin();
            for (int i = 0; i < order.Length; i++)
            {
                int id = order[i];
                Vector3 position = PlaceInPhoto(Count, id, i, angle, distance);
                cast.Pose(id, -1, 0, position, -angle, 0, 0, 1, aim, true, PhotoAge[id]);
            }
            cast.End();
        }
    }
}
