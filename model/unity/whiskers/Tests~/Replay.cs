using System;
using System.Diagnostics;
using System.IO;
using Hummer.Game;
using UnityEngine;

// Standalone Mono check. No Unity editor, scene or native engine calls.
internal static class Replay
{
    static void Save(BinaryWriter output, Vector3[] v)
    {
        foreach (var p in v)
        {
            output.Write(p.x);
            output.Write(p.y);
            output.Write(p.z);
        }
    }

    static void Main(string[] args)
    {
        using var input = new BinaryReader(File.OpenRead(args[0]));
        var motion = new WhiskerMotion(input);
        if (input.BaseStream.Position != input.BaseStream.Length) throw new InvalidDataException();
        using var poses = new BinaryReader(File.OpenRead(args[1]));
        using var output = new BinaryWriter(File.Create(args[2]));
        output.Write(motion.Triangles.Length);
        foreach (int i in motion.Triangles) output.Write(i);
        var m = new Matrix4x4[87];
        int changed = 0, samples = 0;
        var watch = new Stopwatch();
        long allocated = 0;
        while (poses.BaseStream.Position < poses.BaseStream.Length)
        {
            for (int i = 0; i < m.Length; ++i)
                for (int row = 0; row < 4; ++row)
                    m[i].SetRow(row, new Vector4(poses.ReadSingle(), poses.ReadSingle(),
                                                 poses.ReadSingle(), poses.ReadSingle()));
            long before = GC.GetAllocatedBytesForCurrentThread();
            watch.Start();
            bool update = motion.Pose(m);
            watch.Stop();
            if (samples > 0) allocated += GC.GetAllocatedBytesForCurrentThread() - before;
            if (update) ++changed;
            output.Write(update);
            if (samples++ == 0 || update)
            {
                Save(output, motion.Points);
                Save(output, motion.Normals);
            }
        }
        Console.WriteLine($"{samples} poses, {changed} mesh updates, " +
            $"{watch.Elapsed.TotalMilliseconds / samples:F4} ms/pose, {allocated} bytes after warmup");
    }
}
