using System;
using System.Collections.Generic;
using UnityEngine;

namespace Hummer.Game
{
    // The scene camera owns the listener. This component only controls its own sources.
    [DisallowMultipleComponent]
    public sealed class CampusSound : MonoBehaviour
    {
        const float Master = .94f, GardenGain = 6.3f;
        static readonly float[] CallLevel = { .72f, .63f, .74f, .71f, .7f, .76f, .64f, .76f, .81f, .62f };
        readonly AudioClip[] calls = new AudioClip[10], pending = new AudioClip[3];
        readonly AudioSource[] beds = new AudioSource[3], voices = new AudioSource[7];
        readonly Dictionary<(string, string, int), AudioClip> sounds = new Dictionary<(string, string, int), AudioClip>();
        readonly Dictionary<string, double> last = new Dictionary<string, double>();
        readonly List<AudioClip> generated = new List<AudioClip>();
        readonly System.Random random = new System.Random();
        readonly int[] bag = { 2, 3, 4, 5, 6, 7, 8 };

        string scene = "home", ground = "grass";
        int remaining, previous = -1, reply, paw, next;
        float running, stride, purrScale = 1;
        double purrUntil;
        bool muted, paused, hidden, lostFocus, held, interior, silent;

        public bool Muted
        {
            get => muted;
            set { muted = value; Sync(); }
        }
        public void SetPaused(bool value) { paused = value; Sync(); }
        void OnApplicationPause(bool value) { hidden = value; Sync(); }
        void OnApplicationFocus(bool value) { lostFocus = !value; Sync(); }
        void OnDisable() => Sync();
        void OnEnable() => Sync();

        AudioSource Source(bool loop)
        {
            var sound = gameObject.AddComponent<AudioSource>();
            sound.playOnAwake = false;
            sound.loop = loop;
            sound.spatialBlend = 0;
            sound.volume = 0;
            return sound;
        }

        void Awake()
        {
            for (int i = 0; i < voices.Length; ++i) voices[i] = Source(false);
            for (int i = 0; i < calls.Length; ++i) calls[i] = Load("mew" + i);
            for (int i = 0; i < beds.Length; ++i)
            {
                beds[i] = Source(true);
                pending[i] = Load(i == 0 ? "golden-hour" : i == 1 ? "garden" : "purr");
            }
        }

        static AudioClip Load(string name)
        {
            var clip = Resources.Load<AudioClip>(name);
            if (clip && clip.loadState == AudioDataLoadState.Unloaded) clip.LoadAudioData();
            return clip;
        }

        void Sync()
        {
            bool off = muted || paused || hidden || lostFocus || !isActiveAndEnabled;
            if (silent == off) return;
            silent = off;
            if (!off)
            {
                for (int i = 0; i < 2; ++i) if (beds[i]) beds[i].UnPause();
                return;
            }
            foreach (var voice in voices) if (voice) voice.Stop();
            for (int i = 0; i < 2; ++i) if (beds[i]) { beds[i].volume = 0; beds[i].Pause(); }
            if (beds[2]) { beds[2].volume = 0; beds[2].Stop(); }
            held = false;
            purrUntil = 0;
            last.Clear();
        }

        public void GameScene(string scene)
        {
            if (scene == this.scene || !(scene == "home" || scene == "game" || scene == "studio" || scene == "photo")) return;
            this.scene = scene;
            running = stride = 0;
            purrUntil = 0;
            held = interior = false;
            ground = scene == "studio" ? "terrace" : "grass";
        }

        AudioClip Create(string name, ReadOnlySpan<float> data, int channels, int rate)
        {
            var sound = AudioClip.Create(name, data.Length / channels, channels, rate, false);
            if (!sound) return null;
            if (!sound.SetData(data, 0)) { Destroy(sound); return null; }
            generated.Add(sound);
            return sound;
        }

        // Rotate the Web Audio loop so a full AudioSource loop has the same overlap.
        // Purr ends between the two quiet breaths, before the recording's silent tail.
        AudioClip Loop(AudioClip source, int index)
        {
            if (source.loadType != AudioClipLoadType.DecompressOnLoad) return source;
            int channels = source.channels, hz = source.frequency;
            int width = (int)Math.Round(hz * (index == 2 ? .18 : index == 1 ? 1.35 : .012));
            int length = index == 2 ? (int)Math.Round(hz * 4.26329) : source.samples - width;
            if (width < 2 || length < width || length + width > source.samples) return source;
            // One prefix read works with the Web audio bridge and avoids a second
            // native read for the overlap. Slice in channel-interleaved samples.
            var pcm = new float[(length + width) * channels];
            if (!source.GetData(pcm, 0)) return source;
            var data = pcm.AsSpan(0, length * channels);
            CampusFoley.Seam(data, pcm.AsSpan(data.Length), channels, index == 2);
            // Unity clamps source volume to one. Pre-amplify only the quiet garden recording.
            if (index == 1)
                for (int i = 0; i < data.Length; ++i) data[i] = Mathf.Clamp(data[i] * GardenGain, -1, 1);
            return Create(source.name + " loop", data, channels, hz) ?? source;
        }

        void Update()
        {
            if (silent) return;
            // Web audio can decode asynchronously. Build at most one PCM loop per frame.
            for (int i = 0; i < beds.Length; ++i)
            {
                if (!pending[i] || pending[i].loadState != AudioDataLoadState.Loaded) continue;
                beds[i].clip = Loop(pending[i], i);
                pending[i] = null;
                if (i < 2) beds[i].Play();
                break;
            }
            var (song, garden) = scene switch {
                "game" => (.63f, 6.3f), "photo" => (.48f, 5.8f),
                "studio" => (.52f, 2.8f), _ => (.79f, 2.4f)
            };
            var purr = beds[2];
            bool rumble = purr.clip && scene != "home" && (held || Time.unscaledTimeAsDouble < purrUntil);
            if (rumble && !purr.isPlaying) purr.Play();
            Fade(purr, rumble ? .66f * purrScale : 0, rumble ? .13f : .18f);
            if (!rumble && purr.volume == 0 && purr.isPlaying) purr.Stop();
            Fade(beds[0], song * (rumble ? .54f : 1) * (interior ? .71f : 1), rumble ? .19f : .55f);
            Fade(beds[1], garden / GardenGain * (rumble ? .78f : 1) * (interior ? .14f : 1), .48f);
        }

        static void Fade(AudioSource source, float level, float duration)
        {
            source.volume = Mathf.MoveTowards(source.volume, Master * level, Time.unscaledDeltaTime / duration);
        }

        // Feed normalized movement once per motor frame. Jumping advances the
        // diagonal paw phase without creating contacts or changing the launch surface.
        public void Tick(float dt, float speed, bool airborne, string surface = "grass", bool purring = false, bool indoors = false)
        {
            if (silent) return;
            if (!airborne) ground = surface == "path" || surface == "terrace" || surface == "pool" ? surface : "grass";
            if (purring || held) { purrUntil = 0; purrScale = 1; }
            held = purring;
            interior = indoors;
            if (scene != "game") return;
            dt = Mathf.Clamp(dt, 0, .055f);
            running += (Mathf.Clamp01(speed) - running) * (1 - Mathf.Exp(-15 * dt));
            int before = (int)stride;
            stride = (stride + dt * 2 * (1.42f + 2.23f * running)) % 2;
            if (airborne || speed <= .06f || before == (int)stride) return;
            bool left = stride < 1;
            Effect("step", (.48f + .52f * running) * (left ? 1 : .91f) * (indoors ? .73f : 1), left ? -.11f : .11f);
        }

        public void Cue(string id, float scale = 1f)
        {
            if (silent || string.IsNullOrEmpty(id) || !(scale > 0)) return;
            scale = Mathf.Min(scale, 1.5f);
            if (id == "purr") { purrUntil = Time.unscaledTimeAsDouble + 4.3; purrScale = scale; return; }
            if (id == "meow" || id == "hiss" || id == "reply" ||
                (id.Length == 4 && id.StartsWith("mew", StringComparison.Ordinal) && id[3] >= '0' && id[3] <= '9'))
            {
                var voice = voices[0];
                bool background = id == "reply";
                if ((background && voice.isPlaying) || !Ready("meow", .32f)) return;
                int take = background ? reply++ % 2 : id == "hiss" ? 9 : id == "meow" ? NextCall() : id[3] - '0';
                Play(voice, calls[take], scale * CallLevel[take], 0, background ? Vary(.973f, .051f) : Vary(.992f, .016f));
                return;
            }
            if (id == "jump") id = "takeoff";
            if (id == "landing" || id == "land") id = ground == "pool" ? "splash" : "land";
            Effect(id, scale, 0);
        }

        int NextCall()
        {
            if (remaining == 0)
            {
                for (int i = bag.Length - 1; i > 0; --i)
                {
                    int j = random.Next(i + 1);
                    (bag[i], bag[j]) = (bag[j], bag[i]);
                }
                if (bag[6] == previous) (bag[0], bag[6]) = (bag[6], bag[0]);
                remaining = bag.Length;
            }
            previous = bag[--remaining];
            return previous;
        }

        float Vary(float start, float range) => start + (float)random.NextDouble() * range;

        bool Ready(string id, float cooldown)
        {
            double now = Time.unscaledTimeAsDouble;
            if (last.TryGetValue(id, out double at) && now - at < cooldown) return false;
            last[id] = now;
            return true;
        }

        void Effect(string id, float scale, float pan)
        {
            var spec = CampusFoley.Spec(id);
            if (spec.duration == 0 || !Ready(id, spec.cooldown)) return;
            bool step = id == "step";
            string surface = step || id == "land" || id == "takeoff" ? ground : "";
            int variation = step ? paw++ % 4 : 0;
            var key = (id, surface, variation);
            if (!sounds.TryGetValue(key, out var sound))
                sounds[key] = sound = Create(id, CampusFoley.Render(id, surface, variation), 1, CampusFoley.Rate);
            if (++next >= voices.Length) next = 1;
            Play(voices[next], sound, scale, pan, step ? Vary(.872f, .22f) : Vary(.957f, .086f));
        }

        static void Play(AudioSource voice, AudioClip clip, float gain, float pan, float pitch)
        {
            if (!clip) return;
            voice.clip = clip;
            voice.volume = Mathf.Min(1, gain * Master);
            voice.pitch = pitch;
            voice.panStereo = pan;
            voice.Play();
        }

        void OnDestroy()
        {
            foreach (var voice in voices) if (voice) Destroy(voice);
            foreach (var bed in beds) if (bed) Destroy(bed);
            foreach (var clip in generated) if (clip) Destroy(clip);
        }
    }

    // Same short, non-musical resonances and filtered paw friction as src/audio.js.
    internal static class CampusFoley
    {
        internal const int Rate = 32000;

        internal static void Seam(Span<float> head, ReadOnlySpan<float> tail, int channels, bool breath)
        {
            int width = tail.Length / channels;
            for (int i = 0; i < width; ++i)
            {
                double x = (double)i / (width - 1), u = x * x * (3 - 2 * x), v = 1 - u;
                double gain = breath ? 1 : 1 / Math.Sqrt(u * u + v * v);
                for (int ch = 0; ch < channels; ++ch)
                {
                    int index = i * channels + ch;
                    head[index] = (float)(gain * (v * tail[index] + u * head[index]));
                }
            }
        }

        internal static (double duration, double peak, float cooldown) Spec(string name) => name switch
        {
            "step" => (.16, .096, .055f), "takeoff" => (.24, .14, .105f), "land" => (.26, .22, .105f),
            "catch" => (.18, .15, .13f), "climb" => (.21, .115, .13f), "slide" => (.34, .12, .16f),
            "miss" => (.31, .122, .16f), "hover" => (.078, .061, .06f), "shutter" => (.245, .21, .1f),
            "bell" => (1.45, .18, .46f), "coin" => (.19, .11, .11f), "wallet" => (.51, .15, .19f),
            "splash" => (.68, .21, .48f), "confirm" => (.19, .127, .06f), "heart" => (.64, .182, .2f),
            "butterfly" => (.44, .15, .09f), _ => default
        };

        internal static float[] Render(string id, string surface, int variation)
        {
            var spec = Spec(id);
            var samples = new float[(int)Math.Ceiling(spec.duration * Rate)];
            long seed = 706 + 7919 * variation;
            double Rand() => (seed = seed * 16807 % 2147483647) / 2147483647.0;

            void Layer(double at, double length, double from, double to, double gain, double attack = .003, bool noise = false)
            {
                int start = (int)(at * Rate + .5), n = (int)(length * Rate + .5);
                double rise = Math.Min(n * .42, attack * Rate);
                double a = 1 - Math.Exp(-2 * Math.PI * from / Rate), b = 1 - Math.Exp(-2 * Math.PI * to / Rate);
                double lo = 0, hi = 0, phase = 0;
                for (int i = 0; i < n && start + i < samples.Length; ++i)
                {
                    double u = Math.Min(1, i / rise), tail = 1 - (double)i / n;
                    double envelope = gain * u * (2 - u) * tail * tail, wave;
                    if (noise)
                    {
                        double r = Rand() * 2 - 1;
                        lo += (r - lo) * a;
                        hi += (r - hi) * b;
                        wave = hi - lo;
                    }
                    else
                    {
                        phase += 2 * Math.PI * (to + (from - to) * tail * tail * tail) / Rate;
                        wave = Math.Sin(phase);
                    }
                    samples[start + i] = (float)(samples[start + i] + envelope * wave);
                }
            }

            void Brush(double at, double length, double lo, double hi, double gain, double attack = .003)
                => Layer(at, length, lo, hi, gain, attack, true);

            void Paw(double at, double gain)
            {
                Layer(at, .073, 172, 84, .28 * gain, .005);
                Brush(at, .074, 90, 910, .95 * gain, .004);
                if (surface == "grass")
                {
                    Brush(at, .144, 640, 4150, .47 * gain, .009);
                    for (int i = 0; i < 8; ++i) Brush(at + Rand() * .074, .011 + Rand() * .021, 1750, 6800, .18 * gain, .001);
                }
                else if (surface == "terrace")
                {
                    Layer(at, .091, 348, 206, .33 * gain, .0015);
                    Layer(at + .008, .107, 617, 521, .071 * gain);
                    Brush(at, .03, 1100, 4800, .58 * gain, .0014);
                    Brush(at + .021, .072, 450, 2300, .27 * gain);
                }
                else if (surface == "pool")
                {
                    Brush(at, .138, 340, 4190, .85 * gain, .007);
                    for (int i = 0; i < 5; ++i)
                    {
                        double f = 340 + Rand() * 880;
                        Layer(at + .004 + i * .017, .045 + Rand() * .032, f, f * 1.84, .16 * gain, .002);
                    }
                }
                else
                {
                    Brush(at, .055, 420, 2700, .64 * gain, .0018);
                    for (int i = 0; i < 4; ++i) Brush(at + Rand() * .032, .014, 1300, 5650, .24 * gain, .0008);
                }
            }

            switch (id)
            {
                case "step": Paw(0, 1); break;
                case "takeoff":
                    Paw(0, .75);
                    Brush(.009, .226, 300, 2510, .86, .047);
                    Layer(.003, .148, 95, 224, .207, .012);
                    break;
                case "land":
                    Paw(0, .86);
                    Paw(.046, .5);
                    Layer(.003, .203, 138, 61, .35, .007);
                    Brush(.01, .235, 85, 590, 1.34, .012);
                    break;
                case "catch":
                    foreach (double at in new[] { 0, .032 })
                    {
                        Layer(at, .078, 283, 135, .23, .002);
                        Brush(at, .041, 390, 2220, .61, .0014);
                        Brush(at + .007, .11, 1030, 5300, .33, .004);
                    }
                    break;
                case "climb":
                    Brush(0, .205, 130, 1880, 1.1, .035);
                    Brush(.032, .106, 700, 4100, .49, .009);
                    Brush(.086, .12, 330, 2240, .58, .018);
                    break;
                case "slide":
                    Brush(0, .325, 235, 2160, 1, .041);
                    for (int i = 0; i < 9; ++i) Brush(.016 + i * .028, .041, 1120, 4600, .23 * (1 - i / 12.0), .004);
                    break;
                case "miss":
                    Brush(0, .247, 440, 3760, .64, .078);
                    Brush(.053, .23, 156, 1290, 1.2, .067);
                    Layer(.07, .166, 386, 144, .085, .03);
                    break;
                case "hover":
                    Layer(0, .072, 584, 747, .46, .005);
                    Brush(0, .038, 750, 4750, .36, .0017);
                    break;
                case "shutter":
                    foreach (double t in new[] { 0, .072 })
                    {
                        Brush(t, .039, 1460, 7410, .9, .001);
                        Layer(t, .055, 618, 212, .24, .001);
                        Brush(t + .015, .075, 380, 3730, .38, .002);
                    }
                    break;
                case "bell":
                    foreach (var (t, energy) in new[] { (0.0, 1.0), (.106, .39), (.198, .15) })
                    {
                        Brush(t, .022, 830, 6730, .45 * energy, .001);
                        foreach (var (hz, level, len) in new[] { (756,.34,1.22), (762,.14,.94), (1486,.26,1.03),
                            (2412,.21,.79), (3521,.12,.38) })
                            Layer(t, len, hz + 3, hz, level * energy, .002);
                    }
                    break;
                case "coin":
                case "wallet":
                    foreach (double t in id == "wallet" ? new[] { 0, .071, .184 } : new[] { 0.0 })
                    {
                        Brush(t, .042, 1980, 6800, .54, .0007);
                        Layer(t + .002, .14, 2219, 2136, .37, .001);
                        Layer(t + .004, .086, 3670, 3512, .13, .0016);
                        Layer(t, .114, 957, 921, .21, .0007);
                    }
                    if (id == "wallet") Brush(.13, .35, 240, 1100, .91, .039);
                    break;
                case "splash":
                    Brush(.004, .65, 190, 3160, .86, .021);
                    Brush(.019, .37, 290, 5170, .77, .085);
                    for (int i = 0; i < 16; ++i)
                    {
                        double t = .047 + Rand() * .42, f = 244 + Rand() * 891;
                        Layer(t, .044 + Rand() * .09, f, f * 2, .07 + Rand() * .13, .004);
                    }
                    break;
                case "confirm":
                    Layer(0, .106, 640, 298, .22);
                    Brush(0, .047, 340, 4200, .52, .001);
                    Layer(.036, .142, 430, 833, .42, .008);
                    Layer(.036, .111, 1090, 1682, .054);
                    break;
                case "heart":
                    foreach (double t in new[] { 0, .157 })
                    {
                        Layer(t, .233, 169, 76, .22, .01);
                        Layer(t, .169, 357, 657, .31, .011);
                        Brush(t, .131, 610, 3400, .24, .006);
                    }
                    Layer(.162, .453, 1382, 1484, .119, .029);
                    Layer(.17, .286, 2226, 2300, .041, .014);
                    break;
                case "butterfly":
                    for (int i = 0; i < 4; ++i)
                    {
                        Brush(i * .056, .077, 1210, 6860, .4 - i * .058, .019);
                        Brush(i * .056 + .022, .058, 2750, 9100, .22 - i * .044, .01);
                    }
                    Layer(.016, .368, 1240, 1708, .15, .012);
                    Layer(.039, .299, 2560, 2716, .032, .006);
                    break;
            }
            double peak = 0;
            foreach (float sample in samples) peak = Math.Max(peak, Math.Abs(sample));
            if (peak > 0)
                for (int i = 0; i < samples.Length; ++i) samples[i] = (float)(samples[i] * (spec.peak / peak));
            return samples;
        }
    }
}
