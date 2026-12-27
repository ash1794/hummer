using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using static System.Math;

namespace Hummer.Game
{
    // CampusGround.bytes is generated from the live solid and bench lists.
    // Keep each level immutable. The simulation owns its current level and
    // movement state, so changing rooms never mutates another motor.
    internal sealed class CampusGround
    {
        internal sealed class Seat
        {
            internal readonly double X, Z, Nx, Nz, H;
            internal Seat(BinaryReader reader)
            {
                X = reader.ReadDouble(); Z = reader.ReadDouble();
                Nx = reader.ReadDouble(); Nz = reader.ReadDouble(); H = reader.ReadDouble();
            }
        }

        internal sealed class Box
        {
            internal readonly double X, Z, Left, Right, Front, Back, H;
            internal readonly bool Occupied, Reading, Backrest, Board;
            internal readonly Seat Seat;
            internal Box(BinaryReader reader, Seat[] seats)
            {
                X = reader.ReadDouble(); Z = reader.ReadDouble();
                Left = reader.ReadDouble(); Right = reader.ReadDouble();
                Front = reader.ReadDouble(); Back = reader.ReadDouble(); H = reader.ReadDouble();
                int id = reader.ReadInt32();
                Seat = id < 0 ? null : seats[id];
                byte flags = reader.ReadByte();
                Occupied = (flags & 1) != 0; Reading = (flags & 2) != 0;
                Backrest = (flags & 4) != 0; Board = (flags & 8) != 0;
            }
            internal bool Contains(double x, double z, double pad) =>
                x > Left - pad && x < Right + pad && z > Front - pad && z < Back + pad;
        }

        internal sealed class Level
        {
            internal readonly string Slug;
            internal readonly double OutsideX, OutsideZ, OutsideYaw;
            internal readonly Seat[] Seats;
            internal readonly Box[] ReadingShelves;
            internal bool Indoor => Slug.Length != 0;
            private readonly Dictionary<(int, int), Box[]> grid = new Dictionary<(int, int), Box[]>();

            private static int Cell(double coordinate) => (int)Floor(coordinate / 8);
            internal Box[] Near(double x, double z) =>
                grid.TryGetValue((Cell(x), Cell(z)), out var boxes) ? boxes : Array.Empty<Box>();

            internal Level(BinaryReader reader)
            {
                Slug = Encoding.UTF8.GetString(reader.ReadBytes(reader.ReadByte()));
                OutsideX = reader.ReadDouble(); OutsideZ = reader.ReadDouble(); OutsideYaw = reader.ReadDouble();
                Seats = new Seat[reader.ReadInt32()];
                for (int i = 0; i < Seats.Length; i++) Seats[i] = new Seat(reader);
                var shelves = new List<Box>();
                var cells = new Dictionary<(int, int), List<Box>>();
                int count = reader.ReadInt32();
                for (int n = 0; n < count; n++)
                {
                    var b = new Box(reader, Seats);
                    if (b.Reading) shelves.Add(b);
                    // Match the web solver's broad phase, including its
                    // one-unit overlap and authored contact order.
                    for (int i = Cell(b.Left - 1); i <= Cell(b.Right + 1); i++)
                    for (int j = Cell(b.Front - 1); j <= Cell(b.Back + 1); j++)
                    {
                        if (!cells.TryGetValue((i, j), out var cell)) cells[(i, j)] = cell = new List<Box>();
                        cell.Add(b);
                    }
                }
                foreach (var pair in cells) grid.Add(pair.Key, pair.Value.ToArray());
                ReadingShelves = shelves.ToArray();
            }
        }

        internal readonly struct Surface
        {
            internal readonly double X, Z, HalfX, HalfZ, H;
            internal Surface(BinaryReader reader)
            {
                X = reader.ReadDouble(); Z = reader.ReadDouble();
                HalfX = reader.ReadDouble(); HalfZ = reader.ReadDouble(); H = reader.ReadDouble();
            }
            internal bool Covers(double x, double z) => Abs(x - X) < HalfX && Abs(z - Z) < HalfZ;
        }

        internal readonly double Gravity, JumpHeight, Trot, Sprint, Scale, Radius;
        internal readonly double West, East, North, South;
        internal readonly double WaterX, WaterZ, Deck, Reach, SeatHalf, SeatLip, Arm, Back, LandingHalf, LandingDepth;
        internal readonly Surface Pool;
        internal readonly Level[] Levels;
        private readonly Surface atrium, field;
        private readonly Surface[] courts;
        private readonly double stageX, stageZ, stageHalfX, stageHalfZ, stageRadius, stageHeight;
        private readonly double depth, rise, outerRadius, stepAngle, halfSpan;

        internal CampusGround(byte[] bytes)
        {
            using var reader = new BinaryReader(new MemoryStream(bytes, false));
            if (Encoding.ASCII.GetString(reader.ReadBytes(4)) != "HCG1" || reader.ReadInt32() != 66)
                throw new InvalidDataException("Regenerate CampusGround.bytes with Unity/Export/ground.mjs.");
            double Read() => reader.ReadDouble();
            Gravity = Read(); JumpHeight = Read(); Trot = Read(); Sprint = Read(); Scale = Read(); Radius = Read();
            West = Read(); East = Read(); North = Read(); South = Read();
            atrium = new Surface(reader);
            stageX = Read(); stageZ = Read(); stageHalfX = Read(); stageHalfZ = Read();
            stageRadius = Read(); stageHeight = Read(); depth = Read(); rise = Read();
            outerRadius = stageRadius + Read() * depth;
            stepAngle = Read(); halfSpan = Read() * stepAngle;
            field = new Surface(reader); Pool = new Surface(reader);
            courts = new Surface[4];
            for (int i = 0; i < courts.Length; i++) courts[i] = new Surface(reader);
            WaterX = Read(); WaterZ = Read(); Deck = Read(); Reach = Read();
            SeatHalf = Read(); SeatLip = Read(); Arm = Read(); Back = Read(); LandingHalf = Read(); LandingDepth = Read();
            Levels = new Level[reader.ReadInt32()];
            for (int i = 0; i < Levels.Length; i++) Levels[i] = new Level(reader);
            if (Levels.Length == 0 || Levels[0].Indoor || reader.BaseStream.Position != bytes.Length)
                throw new InvalidDataException("Invalid CampusGround level data.");
        }

        internal bool Water(double x, double z, double pad = 0) =>
            Abs(x - Pool.X) < WaterX + pad && Abs(z - Pool.Z) < WaterZ + pad;

        internal bool NearStage(double x, double z) =>
            Abs(x - stageX) < stageHalfX && Abs(z - stageZ) < stageHalfZ;

        // Match the polygonal stage and its aisle cuts, including the step
        // immediately outside each chord. A circular radius loses the corners.
        private double Stage(double x, double z)
        {
            const double tolerance = 1e-7;
            double dx = Abs(x - stageX), dz = Abs(z - stageZ);
            if (dx > outerRadius + tolerance || dz > outerRadius + tolerance) return 0;
            double angle = Atan2(dz, dx);
            double offset = angle % stepAngle - stepAngle / 2;
            double r = Sqrt(dx * dx + dz * dz) * Cos(offset) / Cos(stepAngle / 2) - tolerance;
            if (r <= stageRadius) return stageHeight;
            if (angle > halfSpan + tolerance || r > outerRadius) return 0;
            return rise * Ceiling((r - stageRadius) / depth);
        }

        internal double Base(double x, double z)
        {
            if (atrium.Covers(x, z)) return atrium.H;
            if (NearStage(x, z)) return Stage(x, z);
            if (Pool.Covers(x, z)) return Water(x, z) ? Pool.H : Deck;
            foreach (var court in courts) if (court.Covers(x, z)) return court.H;
            if (!field.Covers(x, z)) return 0;
            double dx = (x - field.X) / field.HalfX, dz = (z - field.Z) / field.HalfZ;
            double u = Min(1, Max(0, (1 - Sqrt(dx * dx + dz * dz)) * 5));
            return field.H * u * u * (3 - 2 * u);
        }
    }
}
