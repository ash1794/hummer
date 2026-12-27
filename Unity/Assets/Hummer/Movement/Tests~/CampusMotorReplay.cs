// Compile alongside Movement/*.cs for the standalone reference replay.
// Tests~ is omitted from the imported Unity project.
using System;
using System.IO;
using System.Text;
using UnityEngine;
using static System.Math;

namespace Hummer.Game
{
    public sealed partial class CampusMotor
    {
        private static string ReadString(BinaryReader source) =>
            Encoding.UTF8.GetString(source.ReadBytes(source.ReadByte()));

        public static int Main(string[] args)
        {
            if (args.Length != 2) throw new ArgumentException("Expected CampusGround.bytes and replay.bytes");
            var motor = new CampusMotor(new CampusGround(File.ReadAllBytes(args[0])));
            using var reader = new BinaryReader(File.OpenRead(args[1]));
            if (Encoding.ASCII.GetString(reader.ReadBytes(4)) != "HCR1") throw new InvalidDataException();
            int count = reader.ReadInt32(), frames = 0, failures = 0, checkedRooms = 0;
            int catches = 0, misses = 0, splashes = 0, landings = 0, benches = 0;
            double maxPosition = 0, maxHeading = 0, maxPace = 0;
            void Check(bool ok, string message)
            {
                if (ok) return;
                if (failures++ < 20) Console.Error.WriteLine(message);
            }
            float Read() => reader.ReadSingle();
            for (int i = 0; i < count; i++)
            {
                string name = ReadString(reader), room = ReadString(reader);
                if (room.Length == 0) motor.ExitRoom();
                else
                {
                    motor.EnterRoom(room);
                    Check(motor.InRoom && motor.Grounded && motor.Speed == 0 && motor.Phase == "" &&
                        Abs(motor.Position.z - 9.53f) < .001, room + " failed to initialize");
                }
                var start = new Vector3(Read(), 0, Read());
                motor.Reset(start, Read());
                int ticks = reader.ReadInt32();
                bool first = true, seated = false;
                int lift = -1, touches = 0;
                double apex = 0, rise = 0, fall = 0;
                for (int tick = 0; tick < ticks; tick++)
                {
                    var input = new Vector2(Read(), Read());
                    int code = reader.ReadByte();
                    if ((code & 2) != 0) motor.Jump((code & 4) != 0);
                    if ((code & 8) != 0) motor.ReleaseJump();
                    bool pounced = (code & 16) != 0 && motor.Pounce();
                    motor.Step(1f / 60, input, (code & 1) != 0);
                    Vector3 p = motor.Position;
                    double position = Max(Abs(p.x - Read()), Max(Abs(p.y - Read()), Abs(p.z - Read())));
                    double heading = Abs(Wrap(motor.Heading - Read()));
                    double pace = Max(Abs(motor.Speed - Read()), Abs(motor.Turn - Read()));
                    int expected = reader.ReadByte();
                    int actual = (motor.Jumping ? 1 : 0) | (motor.Hanging ? 2 : 0) | (motor.Swimming ? 4 : 0) |
                        (motor.Landed ? 8 : 0) | (motor.Caught ? 16 : 0) | (pounced ? 32 : 0) |
                        (motor.Missed ? 64 : 0) | (motor.Splash ? 128 : 0);
                    maxPosition = Max(maxPosition, position); maxHeading = Max(maxHeading, heading);
                    maxPace = Max(maxPace, pace);
                    if (motor.Caught) catches++;
                    if (motor.Missed) misses++;
                    if (motor.Splash) splashes++;
                    if (motor.Landed) { landings++; touches++; }
                    if (motor.Jumping && lift < 0) lift = tick + 1;
                    apex = Max(apex, p.y - start.y);
                    if (motor.Phase == "rise") rise = Max(rise, motor.MotionAge - Gather);
                    if (motor.Phase == "fall") fall = Max(fall, motor.MotionAge);
                    if (motor.Landed && name.StartsWith("bench ") && Abs(p.y - .742f) < .001) seated = true;
                    bool ok = position <= .00015 && heading <= .00015 && pace <= .00015 &&
                        expected == actual && motor.Grounded == (!motor.Jumping && !motor.Swimming) &&
                        motor.PhaseProgress >= 0 && motor.PhaseProgress <= 1;
                    if (first && !ok)
                    {
                        Check(false, $"{name} tick {tick}, position {position}, yaw {heading}, speed/turn {pace}, flags {actual} expected {expected}");
                        first = false;
                    }
                    frames++;
                }
                if (name.StartsWith("jump "))
                {
                    (int tick, double metres) = name switch
                    {
                        "jump tap" => (6, .30), "jump release" => (13, .68), "jump hold" => (21, 1.14),
                        _ => throw new InvalidDataException(name)
                    };
                    Check(lift == tick && touches == 1 && Abs(.60 * apex - metres) < .003 &&
                        rise > .44 && fall > .44 && motor.Grounded, $"{name} lift {lift}, contacts {touches}, height {.60 * apex}, playback {rise}, {fall}");
                }
                if (seated) benches++;
                if (room.Length != 0)
                {
                    var current = motor.level;
                    motor.Jump(true); motor.Step(1f / 60, default, false);
                    motor.ExitRoom();
                    Check(!motor.InRoom && motor.Phase == "" && motor.Grounded && !motor.Caught &&
                        !motor.Landed && !motor.Splash && !motor.Missed && !motor.held && motor.Speed == 0 &&
                        Abs(motor.Position.x + current.OutsideX) < .0001 && Abs(motor.Position.z - current.OutsideZ) < .0001,
                        room + " leaked state on exit");
                    checkedRooms++;
                }
            }
            int probes = reader.ReadInt32();
            double maxProbe = 0;
            for (int i = 0; i < probes; i++)
            {
                int level = reader.ReadInt32();
                if (motor.level != motor.map.Levels[level])
                {
                    if (level == 0) motor.ExitRoom();
                    else motor.EnterRoom(motor.map.Levels[level].Slug);
                }
                var a = new Vector3(Read(), Read(), Read());
                var b = new Vector3(Read(), Read(), Read());
                double height = Max(Abs(motor.BaseHeight(a.x, a.z) - Read()), Abs(motor.Height(a.x, a.z) - Read()));
                double sight = Abs(motor.Sight(a, b) - Read());
                maxProbe = Max(maxProbe, Max(height, sight));
                Check(height < .0001 && sight < .0001, $"Probe {i}, height {height}, sight {sight}");
            }
            Check(reader.BaseStream.Position == reader.BaseStream.Length, "Unexpected replay data");
            Check(catches > 0 && misses > 0 && splashes > 0 && landings > 0 && benches > 0 &&
                checkedRooms == motor.map.Levels.Length - 1, "Incomplete coverage");
            Console.WriteLine($"{count} tapes, {frames} ticks, {probes} probes, {checkedRooms} room switches");
            Console.WriteLine($"{catches} catches, {misses} misses, {splashes} splashes, {landings} landings, {benches} benches");
            Console.WriteLine($"Maximum errors in sim units: position {maxPosition:G5}, yaw {maxHeading:G5}, speed/turn {maxPace:G5}, ground/sight {maxProbe:G5}");
            Console.WriteLine($"Failures: {failures}");
            return failures == 0 ? 0 : 1;
        }
    }
}
