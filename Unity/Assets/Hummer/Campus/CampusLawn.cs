using System;
using System.Collections.Generic;
using UnityEngine;

namespace Hummer.Game
{
    // src/garden.js authors a grid of 4-unit patches with 14x14 candidate
    // clumps. The exporter records exclusions against the actual paths,
    // foundations, benches and flower beds. Recreate only the visible tiles.
    internal sealed class CampusLawn
    {
        const int Cells = 14, Grid = 4, Window = 16;
        internal readonly CampusBatches.Batch[] draw = new CampusBatches.Batch[5];

        struct Clump
        {
            internal Vector3 point;
            internal Vector4 tint, bloom;
            internal float sin, cos, height, width, size, flower;
            internal int form;
        }

        struct Patch
        {
            internal byte[] mask;
            internal float[] height;
        }

        sealed class Tile
        {
            internal int id = int.MinValue, count;
            internal readonly Clump[] plants = new Clump[Cells * Cells];
            long seed;
            double Next()
            {
                seed = seed * 16807 % 2147483647;
                return seed / 2147483647.0;
            }

            internal void Fill(int i, int j, int key, Patch patch)
            {
                id = key;
                seed = 2112310 + key * 19;
                count = 0;
                for (int k = 0; k < patch.mask.Length; k++)
                {
                    double x = i * Grid + (k / Cells + Next()) * Grid / Cells;
                    double z = j * Grid + (k % Cells + Next()) * Grid / Cells;
                    byte cell = patch.mask[k];
                    if (cell == 0) continue;
                    double border = (cell & 127) * .005;
                    double hue = Math.Sin(x * .85 + Math.Cos(z * .41)) * .44 + Math.Cos(1.9 * z + .73 * x) * .22 + Next() * .47;
                    double radius = Math.Min(border * 2.3, .68 + Next() * .56 + hue * .18);
                    double scale = radius * (.78 + Next() * .46), a = Next() * 2 * Math.PI;
                    var p = new Clump
                    {
                        point = new Vector3((float)-x, patch.height == null ? 0 : patch.height[k], (float)z),
                        sin = (float)Math.Sin(a), cos = (float)Math.Cos(a),
                        size = (float)radius, height = (float)scale,
                        width = (float)Math.Min(1, border * 2.61),
                        form = Next() < .235 ? 0 : 1,
                        tint = new Vector4((float)(.86 + hue * .23), (float)(.92 + hue * .14), (float)(.91 - hue * .18), 0)
                    };
                    Next(); // The original clover roll advances even when the ground is bare.
                    if ((cell & 128) != 0)
                    {
                        p.flower = (float)(.075 + .077 * Next());
                        p.bloom = new Vector4(1, (float)(.69 + .31 * Next()), Next() < .5 ? .23f : .8f, 0);
                    }
                    // Below grade is the mown outfield. Keep its close
                    // silhouette while keeping the clay and painted lines bare.
                    if(p.point.y<0)
                    {
                        p.height*=.43f;
                        p.tint*=.91f;
                    }
                    plants[count++] = p;
                }
            }
        }

        readonly Dictionary<int, Patch> patches = new Dictionary<int, Patch>();
        readonly Tile[] cache = new Tile[Window * Window];
        internal void Add(int x, int z, byte[] mask, float[] height)
        {
            patches.Add(x + z * 256, new Patch { mask = mask, height = height });
        }

        static Matrix4x4 Place(in Clump p, float a, float b, float h)
        {
            Matrix4x4 frame = Matrix4x4.identity;
            frame.m00 = frame.m22 = a;
            frame.m02 = -b;
            frame.m20 = b;
            frame.m11 = h;
            frame.m03 = p.point.x;
            frame.m13 = p.point.y;
            frame.m23 = p.point.z;
            return frame;
        }

        internal void Render(Vector3 eye, Plane[] planes, Matrix4x4 root, Camera camera, int layer)
        {
            if (patches.Count == 0 || eye.y > 23) return;
            foreach (var batch in draw) batch.Begin(root, camera, layer);
            int x0 = Mathf.FloorToInt(-eye.x / Grid), z0 = Mathf.FloorToInt(eye.z / Grid);
            bool compact = CampusGame.CompactRenderer;
            int nearby = compact ? 4 : 6;
            for (int j = z0 - nearby; j <= z0 + nearby; j++)
            for (int i = x0 - nearby; i <= x0 + nearby; i++)
            {
                int key = i + j * 256;
                if (!patches.TryGetValue(key, out var patch)) continue;
                var center = new Vector3(-(i + .5f) * Grid, .1f+(patch.height?[(Cells+1)*(Cells/2)]??0f), (j + .5f) * Grid);
                if ((center - eye).sqrMagnitude > 24 * 24 || !CampusBatches.Visible(planes, center, 3.6f)) continue;
                int slot = (i & 15) + Window * (j & 15);
                Tile tile = cache[slot] ??= new Tile();
                if (tile.id != key) tile.Fill(i, j, key, patch);
                for (int k = 0; k < tile.count; k++)
                {
                    ref readonly Clump p = ref tile.plants[k];
                    float d = (eye - p.point).sqrMagnitude;
                    if (d > (compact ? 14 * 14 : 400) || !CampusBatches.Visible(planes, p.point, .76f)) continue;
                    if (p.form == 0 || d < 8.6f * 8.6f)
                    {
                        var frame = Place(p, p.cos * p.size, p.sin * p.size, p.height);
                        draw[p.form].Add(frame, p.tint);
                        if (p.form == 1) draw[4].Add(frame, Vector4.one);
                    }
                    if (d < 100 && p.flower > 0)
                        draw[2].Add(Place(p, p.cos * p.flower, p.sin * p.flower, p.flower), p.bloom);
                    if (d < 5.4f * 5.4f)
                        draw[3].Add(Place(p, -p.sin * p.width, p.cos * p.width, (p.point.y<0?.32f:.68f)+.37f*p.height), p.tint);
                }
            }
            foreach (var batch in draw) batch.Flush();
        }
    }
}
