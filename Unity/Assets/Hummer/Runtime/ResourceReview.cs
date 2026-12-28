#if UNITY_EDITOR || HUMMER_REVIEW
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using UnityEngine;
using Object=UnityEngine.Object;

namespace Hummer.Game
{
    #if HUMMER_REVIEW
    // Outlive the game so the review can inspect deferred native destruction.
    public sealed class ResourceReview : MonoBehaviour {}
    #endif

    public sealed partial class CampusGame
    {
        static List<Mesh> PortraitAssets(HummerRig hero)
        {
            var meshes=new List<Mesh>();
            foreach(var skin in hero.GetComponentsInChildren<SkinnedMeshRenderer>(true))
                if(skin.sharedMesh.blendShapeCount>0)meshes.Add(skin.sharedMesh);
            return meshes;
        }

        #if UNITY_EDITOR
        // Interrupt the real archive after uploading its first texture.
        sealed class InterruptedHero : BinaryReader
        {
            bool pigment;
            public InterruptedHero(Stream stream):base(stream) {}
            public override byte[] ReadBytes(int count)
            {
                if(pigment)throw new EndOfStreamException();
                pigment=count>100; // The preceding skeleton labels are bounded at 100 bytes.
                return base.ReadBytes(count);
            }
        }

        public void CheckResourceLifetime()
        {
            if(StudentModels.Current!=null||HummerData.Current!=null)
                throw new InvalidOperationException("A prior validation left a shared cast or rig.");
            var file=Resources.Load<TextAsset>("HummerHero");
            try
            {
                using var source=new GZipStream(new MemoryStream(file.bytes,false),CompressionMode.Decompress);
                using var interrupted=new InterruptedHero(source);
                new HummerData(interrupted);
                throw new InvalidOperationException("Accepted a truncated hero archive.");
            }
            catch(EndOfStreamException) {}
            finally { Resources.UnloadAsset(file); }
            foreach(var texture in Resources.FindObjectsOfTypeAll<Texture2D>())
                if(texture.name=="Hummer markings"||texture.name=="Hummer fibres")
                    throw new InvalidOperationException("Interrupted load leaked "+texture.name);

            if(chart||ShowChart(1000))throw new InvalidOperationException("Loaded a hidden field map.");
            panel=Panel.Journal;
            try
            {
                if(ShowChart(832.99f)||chart||!ShowChart(833)||!chart||chart.isReadable||
                   chart.width!=1218||chart.height!=1750)
                    throw new InvalidOperationException("Unexpected map breakpoint, size or CPU copy.");
                var opened=chart;
                if(!ShowChart(1190)||opened!=chart||ShowChart(800)||opened||chart)
                    throw new InvalidOperationException("Map churn or leak on resize.");
            }
            finally { panel=Panel.None; CloseChart(); }

            RenderTexture first=null, retry=null;
            LoadFilm(target=>{first=target;return false;});
            try { LoadFilm(target=>{retry=target;throw new IOException();}); }
            catch(IOException) {}
            if(ReferenceEquals(first,null)||ReferenceEquals(retry,null)||first||retry||lens||
                !ReferenceEquals(negative,null))
                throw new InvalidOperationException("Failed class film kept its target or prevented retry.");

            string label=ClockText(2,36.1f);
            if(label!="2 / 8    Late      0:09"||!ReferenceEquals(label,ClockText(2,36.9f))||
               ClockText(3,36.9f)!="3 / 8    Late      0:09"||ClockText(3,37)!="3 / 8    Late      0:08"||
               ClockText(8,47)!="8 / 8    Late      0:00"||MarkerText("Sit",3.4f,-1)!="<   Sit   3 m"||
               MarkerText("Sit",3.6f,-1)!="<   Sit   4 m"||MarkerText("Nap",3.6f,-1)!="<   Nap   4 m"||
               MarkerText("Nap",3.6f,1)!="Nap   4 m   >"||MarkerText("",3.6f,0)!="4 m")
                throw new InvalidOperationException("HUD captions stale across a timer, score or target change.");
            // Check the warmed formatters separately from Unity's own IMGUI work.
            long start=GC.GetAllocatedBytesForCurrentThread();
            for(int i=0;i<1000;i++){ClockText(8,45);MarkerText("",4,0);}
            if(GC.GetAllocatedBytesForCurrentThread()!=start)
                throw new InvalidOperationException("Steady HUD text allocates.");
        }

        public static Action CheckPortraitAssets(HummerRig hero)
        {
            var owned=new List<Object>(PortraitAssets(hero));
            if(owned.Count==0)throw new InvalidOperationException("Missing studio morph meshes.");
            var data=HummerData.Current;
            owned.AddRange(data.Meshes);
            owned.AddRange(data.Materials);
            foreach(string property in new[]{"_Pigments","_FibreMap","_CoatGrain"})
                owned.Add(data.Materials[0].GetTexture(property));
            return ()=>{
                if(HummerData.Current!=null)throw new InvalidOperationException("Editor rig still owns the hero.");
                foreach(var asset in owned)
                    if(asset)throw new InvalidOperationException("Editor rig leaked "+asset.name);
                Debug.Log("HUMMER_RESOURCES editor assets="+owned.Count+" released");
            };
        }
        #endif

        #if HUMMER_REVIEW
        bool measureUI;
        int paints,layouts;
        long peakPaint,peakLayout;

        void MeasureUI(EventType type,long bytes)
        {
            if(type==EventType.Repaint){paints++;peakPaint=Math.Max(peakPaint,bytes);}
            if(type==EventType.Layout){layouts++;peakLayout=Math.Max(peakLayout,bytes);}
        }

        IEnumerator ReviewUI(string state)
        {
            // ScreenReview freezes the simulation. Warm the actual GUI event
            // path before sampling a fixed screen, including its layout events.
            for(int i=0;i<3;i++)yield return null;
            paints=layouts=0;
            peakPaint=peakLayout=0;
            measureUI=true;
            for(int i=0;i<8;i++)yield return null;
            measureUI=false;
            Debug.Log($"HUMMER_UI {state} paints={paints} peakPaint={peakPaint} layouts={layouts} peakLayout={peakLayout}");
            if(paints<4||peakLayout!=0||peakPaint!=0)
                Debug.LogError("Inspect steady IMGUI allocations for "+state);
        }

        IEnumerator ReviewCards()
        {
            int Cards()
            {
                int found=0;
                foreach(var image in Resources.FindObjectsOfTypeAll<Texture2D>())
                    if(image.name=="Hummer scorecard")found++;
                return found;
            }
            // Reopen before end-of-frame, then dismiss an already completed card.
            for(int i=0;i<3;i++){SaveCard();SaveCard();Back();}
            SaveCard();
            yield return null;
            yield return null;
            if(!card||!card.isReadable||Cards()!=1||cardCapture!=null)
                Debug.LogError("Card capture was duplicated, missing or unreadable.");
            var old=card;
            Back();
            yield return null;
            if(old||card||postcard||Cards()!=0)Debug.LogError("Back retained the scorecard.");
        }

        static bool reviewTeardown;

        IEnumerator ReviewTeardown()
        {
            int score=round.Count;
            float finish=round.FinishTime;
            bool images=group&&card&&card.isReadable;
            var game=this;
            foreach(var mode in new[]{Place.Class,Place.Adventure})
            {
                if(mode==Place.Adventure)
                {
                    reviewTeardown=true;
                    game=new GameObject("Re-entry").AddComponent<CampusGame>();
                    game.inReview=true;
                    game.Enter(Place.Adventure);
                    yield return game.WaitScene();
                    game.ShowPhoto(true);
                    game.UpdateCamera(0,true);
                    if(UpscaleStatus.Studio!=game.eye)Debug.LogError("Missing portrait camera on re-entry.");
                }
                var owned=new HashSet<Object>{game.sky,game.shade,game.shadowMesh,game.cover,game.portrait,
                    game.negative,game.card,game.group,game.printMaterial};
                foreach(var filter in game.cast.GetComponentsInChildren<MeshFilter>(true))owned.Add(filter.sharedMesh);
                foreach(var renderer in game.cast.GetComponentsInChildren<Renderer>(true))owned.Add(renderer.sharedMaterial);
                foreach(var skin in game.player.GetComponentsInChildren<SkinnedMeshRenderer>(true))owned.Add(skin.sharedMesh);
                var models=StudentModels.Current;
                foreach(var outfit in models.Outfits){owned.Add(outfit.Near);owned.Add(outfit.Far);}
                // A host can remove the component while keeping its own children.
                var host=game.gameObject;
                GameObject unrelated=null;
                if(mode==Place.Adventure)
                {
                    unrelated=new GameObject("Host child");
                    unrelated.transform.SetParent(host.transform,false);
                    Destroy(game);
                }
                else Destroy(host);
                yield return null;
                yield return null;
                foreach(var asset in owned)if(asset)Debug.LogError(mode+" teardown retained "+asset.name);
                if(StudentModels.Current!=null||HummerData.Current!=null||!ReferenceEquals(UpscaleStatus.Studio,null)||
                   RenderSettings.skybox||RenderSettings.sun)
                    Debug.LogError("Game teardown retained a shared cast, rig, camera or lighting.");
                if(mode==Place.Adventure)
                {
                    if(!host||!unrelated||unrelated.transform.parent!=host.transform||
                       host.transform.childCount!=1||host.GetComponent<CampusSound>()||host.GetComponent<AudioSource>())
                        Debug.LogError("Removing CampusGame must release only its own scene objects.");
                    if(host)Destroy(host);
                }
                Debug.Log($"HUMMER_TEARDOWN {mode} assets={owned.Count}");
            }
            bool passed=runtimeErrors==0&&images&&score==8;
            Debug.Log("HUMMER_PLAYED count="+score+" finish="+finish+" errors="+runtimeErrors+" signedOff="+passed);
            Application.Quit(passed?0:1);
        }
        #endif
    }
}
#endif
