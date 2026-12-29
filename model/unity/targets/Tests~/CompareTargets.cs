using System;
using System.Diagnostics;
using System.IO;
using Hummer.Game;
using UnityEngine;

// Standalone Mono check. Only the matrix storage type comes from Unity.
// No editor, graphics device or player resources are needed.
static class CompareTargets
{
    static void Main(string[] args)
    {
        FittedTargets builder;
        using (var calibration = new BinaryReader(File.OpenRead(args[0])))
        {
            builder = new FittedTargets(calibration);
            if (calibration.BaseStream.Position != calibration.BaseStream.Length)
                throw new InvalidDataException("Unexpected trailing target data");
        }

        using var input = new BinaryReader(File.OpenRead(args[1]));
        using var output = new BinaryWriter(File.Create(args[2]));
        var actor = new Matrix4x4[116];
        var target = new Matrix4x4[87];
        var mode = new float[9];
        int count = 0;
        long allocated = 0;
        var timer = new Stopwatch();
        while (input.BaseStream.Position < input.BaseStream.Length)
        {
            for (int j = 0; j < actor.Length; ++j)
            {
                for (int row = 0; row < 3; ++row)
                for (int col = 0; col < 4; ++col)
                    actor[j][row,col] = input.ReadSingle();
                actor[j].m33 = 1;
            }
            if (count++ == 0) builder.Build(actor,target,mode);
            long before = GC.GetAllocatedBytesForCurrentThread();
            timer.Start();
            builder.Build(actor,target,mode);
            timer.Stop();
            allocated += GC.GetAllocatedBytesForCurrentThread()-before;
            foreach (var m in target)
            {
                if (m.m30 != 0 || m.m31 != 0 || m.m32 != 0 || m.m33 != 1)
                    throw new InvalidDataException("Bad homogeneous row");
                for (int row = 0; row < 3; ++row)
                for (int col = 0; col < 4; ++col)
                    output.Write(m[row,col]);
            }
            foreach (float signal in mode) output.Write(signal);
        }
        Console.WriteLine($"{count} samples, {timer.Elapsed.TotalMilliseconds*1000/count:F2} us per Build, {allocated} managed bytes");
        if (allocated != 0) throw new Exception("Build allocated managed memory");
    }
}
