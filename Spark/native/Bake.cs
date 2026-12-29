using System;
using System.IO;
using System.Globalization;
using UnityEngine;
using Hummer.Game;

// Offline only. Use exactly the shipping target mapping, nonlinear skin and support shift.
static class Bake
{
    static BinaryReader Read(string file) => new BinaryReader(File.OpenRead(file));
    static void Main(string[] args)
    {
        using var targets = Read(args[0]+"/FittedTargets.bytes");
        using var solve = Read(args[0]+"/FittedElastic.bytes");
        var map = new FittedTargets(targets);
        var fit = new FittedSolve(solve);
        var actor = new Matrix4x4[116];
        var handles = new Matrix4x4[87];
        var skin = new Matrix4x4[87];
        var pose = new float[9];
        using var input = Read(args[1]+"/actors.bin");
        using var output = new BinaryWriter(File.Create(args[1]+"/skin.bin"));
        foreach (var line in File.ReadAllLines(args[1]+"/clock.txt"))
        {
            var clock = line.Split(' ');
            var balance = new FittedBalance();
            float previous = 0;
            for(int i=1; i<clock.Length; i++)
            {
                for(int j=0;j<actor.Length;++j)
                {
                    actor[j].m33=1;
                    for(int r=0;r<3;r++)for(int c=0;c<4;c++)actor[j][r,c]=input.ReadSingle();
                }
                float t = float.Parse(clock[i],CultureInfo.InvariantCulture);
                map.Build(actor,handles,pose);
                fit.Solve(handles,pose,skin);
                balance.Apply(actor,skin,pose,t-previous,clock[0],t,1);
                previous=t;
                foreach(var h in skin)
                    for(int r=0;r<3;++r)for(int c=0;c<4;++c)output.Write(h[r,c]);
            }
        }
        if(input.BaseStream.Position!=input.BaseStream.Length)throw new InvalidDataException("Unmatched pose");
    }
}
