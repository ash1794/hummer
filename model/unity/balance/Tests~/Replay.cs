using System;
using System.IO;
using Hummer.Game;
using UnityEngine;

// Standalone Mono harness. The matrix storage comes from UnityEngine.CoreModule.
static class Replay
{
    static void Main(string[] args)
    {
        using var input = new BinaryReader(File.OpenRead(args[0]));
        using var output = new BinaryWriter(File.Create(args[1]));
        var balance = new FittedBalance();
        var actor = new Matrix4x4[116];
        var skin = new Matrix4x4[87];
        var mode = new float[9];
        var takes = new[] { "", "groom", "fullGroom" };
        long bytes = 0;
        while (input.BaseStream.Position != input.BaseStream.Length)
        {
            string take = takes[(int)input.ReadSingle()];
            float age = input.ReadSingle(), blend = input.ReadSingle(), dt = input.ReadSingle();
            actor[41].m03 = input.ReadSingle();
            actor[55].m03 = input.ReadSingle();
            actor[54].m13 = input.ReadSingle();
            actor[68].m13 = input.ReadSingle();
            mode[2] = input.ReadSingle();
            for (int i=0; i<skin.Length; i++)
                for (int row=0; row<4; row++)
                    for (int col=0; col<4; col++)
                        skin[i][row,col] = input.ReadSingle();
            long before = GC.GetAllocatedBytesForCurrentThread();
            balance.Apply(actor,skin,mode,dt,take,age,blend);
            if (dt > 0) bytes += GC.GetAllocatedBytesForCurrentThread()-before;
            foreach (var m in skin)
                for (int row=0; row<4; row++)
                    for (int col=0; col<4; col++)
                        output.Write(m[row,col]);
        }
        if (bytes != 0) throw new Exception($"Allocated {bytes} bytes during playback");
    }
}
