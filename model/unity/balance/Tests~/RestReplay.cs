// Replay the actual shipped skeleton handlers without starting a Unity scene.
using System;
using System.IO;
using Hummer.Game;
using UnityEngine;

static class RestReplay
{
    static void Main(string[] args)
    {
        FittedTargets map;
        FittedSolve solve;
        using (var file = new BinaryReader(File.OpenRead(Path.Combine(args[0], "FittedTargets.bytes"))))
            map = new FittedTargets(file);
        using (var file = new BinaryReader(File.OpenRead(Path.Combine(args[0], "FittedElastic.bytes"))))
            solve = new FittedSolve(file);
        using var actors = new BinaryReader(File.OpenRead(args[1]));
        using var trace = new BinaryWriter(File.Create(args[2]));
        var actor = new Matrix4x4[116];
        var target = new Matrix4x4[87];
        var skin = new Matrix4x4[87];
        var mode = new float[9];
        void WriteSkin()
        {
            foreach (var matrix in skin)
                for (int r = 0; r < 3; r++)
                    for (int c = 0; c < 4; c++) trace.Write(matrix[r,c]);
        }
        while (actors.BaseStream.Position < actors.BaseStream.Length)
        {
            for (int j = 0; j < actor.Length; j++)
            {
                for (int r = 0; r < 3; r++)
                    for (int c = 0; c < 4; c++) actor[j][r,c] = actors.ReadSingle();
                actor[j].m33 = 1;
            }
            map.Build(actor, target, mode);
            solve.Solve(target, mode, skin);
            foreach (float guide in mode) trace.Write(guide);
            WriteSkin();
            FittedRest.Apply(skin, mode);
            WriteSkin();
        }
    }
}
