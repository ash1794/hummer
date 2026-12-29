// Standalone Mono replay. No scene, recorder or editor is needed.
using System;
using System.Diagnostics;
using System.IO;
using Hummer.Game;
using UnityEngine;

static class CompareSolve
{
    static void Main(string[] args)
    {
        FittedTargets builder;
        FittedSolve solver;
        using (var reader = new BinaryReader(File.OpenRead(args[0])))
        {
            builder = new FittedTargets(reader);
            solver = new FittedSolve(reader);
            if (reader.BaseStream.Position != reader.BaseStream.Length)
                throw new InvalidDataException("Trailing calibration data");
        }

        using var input = new BinaryReader(File.OpenRead(args[1]));
        using var output = new BinaryWriter(File.Create(args[2]));
        var actors = new Matrix4x4[116];
        var targets = new Matrix4x4[87];
        var mode = new float[9];
        var skin = new Matrix4x4[87];
        var watch = new Stopwatch();
        const int rowBytes = 116 * 12 * 4;
        if (input.BaseStream.Length == 0 || input.BaseStream.Length % rowBytes != 0)
            throw new InvalidDataException("Incomplete actor capture");
        int count = checked((int)(input.BaseStream.Length / rowBytes));
        var times = new double[count];
        long allocated = 0;
        for (int i=0; i<count; i++)
        {
            for (int j=0; j<actors.Length; j++)
            {
                for (int row=0; row<3; row++)
                for (int col=0; col<4; col++)
                    actors[j][row,col] = input.ReadSingle();
                actors[j].m33 = 1;
            }
            builder.Build(actors, targets, mode);
            if (i == 0) solver.Solve(targets, mode, skin);
            long before = GC.GetAllocatedBytesForCurrentThread();
            watch.Restart();
            solver.Solve(targets, mode, skin);
            watch.Stop();
            allocated += GC.GetAllocatedBytesForCurrentThread() - before;
            times[i] = watch.Elapsed.TotalMilliseconds;
            foreach (var m in skin)
            {
                if (m.m30 != 0 || m.m31 != 0 || m.m32 != 0 || m.m33 != 1)
                    throw new InvalidDataException("Invalid homogeneous row");
                for (int row=0; row<3; row++)
                for (int col=0; col<4; col++)
                    output.Write(m[row,col]);
            }
        }
        Array.Sort(times);
        double sum = 0;
        foreach (double t in times) sum += t;
        Console.WriteLine($"{count} solves including retries, {sum/count:F3} ms mean, " +
                          $"{times[count/2]:F3} ms median, {times[19*count/20]:F3} ms p95, " +
                          $"{allocated} managed bytes");
        if (allocated != 0) throw new InvalidOperationException("Solve allocated managed memory");
    }
}
