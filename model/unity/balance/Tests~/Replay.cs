using System;
using System.IO;
using Hummer.Game;
using UnityEngine;

// Standalone Mono harness. The matrix storage comes from UnityEngine.CoreModule.
static class Replay
{
    static void CheckRetry()
    {
        var balance = new FittedBalance();
        var actor = new Matrix4x4[116];
        var skin = new Matrix4x4[87];
        var mode = new float[9];
        float Step(string name, float age, float blend)
        {
            Array.Clear(skin, 0, skin.Length);
            balance.Apply(actor, skin, mode, 1f/60, name, age, blend);
            return skin[36].m03;
        }
        float first = Step("groom", .22f, 1);
        float midway = Step("", .08f, .5f);
        float retry = Step("groom", 0, 0);
        if (first >= -.65f*.306f || midway != first*.5f || retry != midway ||
            Step("groom", .22f, 1) != first || Step("", .2f, 1) != 0)
            throw new Exception("Interrupted transfer failed to blend, retry or release");
    }

    static void Main(string[] args)
    {
        using var input = new BinaryReader(File.OpenRead(args[0]));
        using var output = new BinaryWriter(File.Create(args[1]));
        var balance = new FittedBalance();
        var actor = new Matrix4x4[116];
        var skin = new Matrix4x4[87];
        var mode = new float[9];
        var takes = new[] { "", "groom", "fullGroom" };
        // Initialize the static transfer tables before counting frame allocations.
        balance.Apply(actor,skin,mode,0,"",0,1);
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
        CheckRetry();
        if (bytes != 0) throw new Exception($"Allocated {bytes} bytes during playback");
    }
}
