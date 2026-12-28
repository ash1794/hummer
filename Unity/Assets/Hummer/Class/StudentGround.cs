using UnityEngine;
using UnityEngine.Rendering;
using static UnityEngine.Mathf;

namespace Hummer.Game
{
    // One dynamic mesh holds all of the shoe and body contact patches.
    internal sealed class StudentGround
    {
        const int N = 16, Points = 1 + 2 * N, Indices = 9 * N;
        readonly Transform root;
        readonly Mesh mesh;
        readonly Vector3[] vertices;
        readonly Vector2[] ring = new Vector2[N];
        readonly int[] triangles;
        int count;

        internal StudentGround(Transform root, int capacity, Material material)
        {
            this.root = root;
            vertices = new Vector3[capacity * Points];
            triangles = new int[capacity * Indices];
            var colors = new Color[vertices.Length];
            for (int j = 0; j < N; j++)
                ring[j] = new Vector2(Sin(2 * PI * j / N), Cos(2 * PI * j / N));
            for (int k = 0; k < capacity; k++)
            {
                int start = k * Points, index = k * Indices;
                colors[start] = new Color(.04f, .024f, .027f, .32f);
                for (int j = 0; j < N; j++)
                {
                    int a = start + 1 + j, b = start + 1 + (j + 1) % N;
                    colors[a] = new Color(.04f, .024f, .027f, .185f);
                    colors[a + N] = new Color(.04f, .024f, .027f, 0);
                    triangles[index++] = start; triangles[index++] = a; triangles[index++] = b;
                    triangles[index++] = a; triangles[index++] = a + N; triangles[index++] = b;
                    triangles[index++] = b; triangles[index++] = a + N; triangles[index++] = b + N;
                }
            }
            mesh = new Mesh { name = "Student contacts" };
            mesh.MarkDynamic();
            mesh.vertices = vertices;
            mesh.colors = colors;
            root.gameObject.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = root.gameObject.AddComponent<MeshRenderer>();
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
            renderer.sharedMaterial = material;
        }

        internal void Begin() => count = 0;

        void Patch(float x, float y, float z, float yaw, float width, float depth)
        {
            int offset = count++ * Points;
            float c = Cos(yaw), s = Sin(yaw);
            Vector3 middle = root.InverseTransformPoint(new Vector3(-x, y, z));
            Vector3 across = root.InverseTransformVector(new Vector3(-c * width, 0, -s * width));
            Vector3 forward = root.InverseTransformVector(new Vector3(-s * depth, 0, c * depth));
            vertices[offset] = middle;
            for (int j = 0; j < N; j++)
            {
                Vector3 v = across * ring[j].x + forward * ring[j].y;
                vertices[offset + 1 + j] = middle + v * .47f;
                vertices[offset + 1 + j + N] = middle + v;
            }
        }

        internal void Add(StudentMotion m, float scale, float floor, string seat)
        {
            float x = m.Root.x, z = m.Root.z, yaw = m.Heading, c = Cos(yaw), s = Sin(yaw);
            if (seat == "lawn")
            {
                Patch(x, floor + .016f, z, yaw, .6f, .59f);
                Patch(x + .58f * s, floor + .016f, z + .58f * c, yaw, .83f, .59f);
                return;
            }
            if (m.Range < 15)
            {
                for (int i = 0; i < 2; i++)
                {
                    if (m.FootLift[i] >= .066f) continue;
                    Vector3 shoe = m.P[10 + 6 * i];
                    float fx = shoe.x * scale, fz = (shoe.z + .078f) * scale;
                    Patch(x + c * fx + s * fz, floor + .016f, z - s * fx + c * fz, yaw + m.FootTurn[i], .135f, .31f);
                }
            }
            Patch(x, floor + .013f, z, yaw, (.48f + .09f * m.Crouch) * scale, .61f * scale);
        }

        internal void End()
        {
            mesh.vertices = vertices;
            mesh.SetTriangles(triangles, 0, count * Indices, 0);
#if HUMMER_REVIEW
            FrameWrites.ground++;
#endif
        }

        internal void Dispose() => StudentModels.Remove(mesh);
    }
}
