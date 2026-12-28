using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Hummer.Game
{
    // A classmate gets a single exposure of the real cat, including the
    // player's coat and bandana. The running camera is never borrowed. Keep
    // just one small render target on the GPU and no screenshot readback.
    public sealed partial class CampusGame
    {
        Camera lens;
        RenderTexture negative;
        bool expose,flightFrame;
        string caption;
        int printFrame;

        void LoadFilm(System.Func<RenderTexture,bool> create=null)
        {
            if(negative)return;
            int width=CompactRenderer?240:352;
            negative=new RenderTexture(width,width*3/4,24,RenderTextureFormat.ARGB32)
            {
                name="Class photo",filterMode=FilterMode.Bilinear,wrapMode=TextureWrapMode.Clamp
            };
            bool ready=false;
            try
            {
                if(!(create?.Invoke(negative)??negative.Create()))return;
                SetUpLens();
                ready=true;
            }
            finally
            {
                // A failed GPU allocation must leave the next attempt free
                // to open a new target, even if a camera was partially set up.
                if(!ready)UnloadFilm();
            }
        }

        void SetUpLens()
        {
            lens=new GameObject("Classmate").AddComponent<Camera>();
            lens.enabled=false;
            lens.transform.SetParent(transform,false);
            lens.nearClipPlane=.06f;
            lens.farClipPlane=95;
            lens.allowMSAA=lens.allowHDR=lens.allowDynamicResolution=false;
            lens.clearFlags=CameraClearFlags.Skybox;
            lens.targetTexture=negative;
            lens.aspect=4f/3;
            lens.GetUniversalAdditionalCameraData().renderShadows=false;
            // The photographers can cross the lens in a tight pack. Leave
            // them in the player's view and out of their own photographs.
            const int crew=2;
            lens.cullingMask=~(1<<crew);
            foreach(var r in cast.GetComponentsInChildren<Renderer>(true))
                r.gameObject.layer=crew;
        }

        void UnloadFilm()
        {
            expose=flightFrame=false;
            caption=null;
            if(lens)
            {
                lens.enabled=false;
                lens.targetTexture=null;
                RuntimeAssets.Remove(lens.gameObject);
                lens=null;
            }
            if(!negative)return;
            if(negative.IsCreated())negative.Release();
            RuntimeAssets.Remove(negative);
            negative=null;
        }

        void Shutter(int before)
        {
            if(!lens||!negative.IsCreated())return;
            // A flight is photographed at the apex but kept only on a
            // qualifying landing. A missed leap never flashes a false win.
            if(round.ExposeApex)
            {
                caption=null;
                expose=flightFrame=true;
            }
            int gain=round.Count-before;
            if(gain<=0)return;
            if(!motor.Landed)
            {
                flightFrame=false;
                expose=true;
            }
            else if(!flightFrame)return;
            string moment=motor.Landed?"In flight":pose switch {
                "sit"=>"Sit","nap"=>"Nap","roll"=>"Lounge","stretch"=>"Stretch",_=>"Meow"
            };
            caption=moment+"  +"+gain;
        }

        void LateUpdate()
        {
            if(!lens)return;
            if(lens.enabled)lens.enabled=false;
            if(!expose||round==null||working||takingPicture)return;
            expose=false;
            var f=player.forward;
            var side=player.right*(round.Count%4<2?1:-1);
            bool portrait=!flightFrame && (pose=="sit" || pose=="meow");
            float tilt=flightFrame?.1f:portrait?.16f:.36f;
            var direction=(f*(flightFrame?.32f:portrait?1:.68f)+side*(portrait?.4f:1)).normalized;
            var focus=Vector3.Lerp(player.position+Vector3.up*.16f,hummer.FaceCentre,portrait?.53f:.3f);
            float reach=flightFrame?2.12f:portrait?1.57f:1.97f;
            lens.fieldOfView=portrait?33:36;
            lens.transform.position=focus+(direction+Vector3.up*tilt).normalized*reach;
            lens.transform.LookAt(focus);
            lens.enabled=true;
            printFrame=Time.frameCount;
            campus.GetComponent<CampusBatches>()?.DrawFor(lens);
        }

        void ShowPrint(float age)
        {
            const float duration=1.55f;
            if(Event.current.type!=EventType.Repaint || caption==null || age<0 || age>=duration ||
               !negative || !negative.IsCreated() || printFrame>=Time.frameCount)return;
            float u=reduced?1:Mathf.SmoothStep(0,1,Mathf.Min(age/.13f,(duration-age)/.22f));
            float w=Mathf.Min(Slim?Width*.28f:Width*.185f,Mathf.Min(Height*.235f,198));
            float rim=w*.037f,h=w*.75f;
            float x=Left+rim*2-(w+40)*(1-u),y=Top+(Slim||Width<860?119:68);
            var matrix=GUI.matrix;
            float tilt=reduced?0:((round.Count%4<2?1:-1)*(3+4*(1-u)));
            GUIUtility.RotateAroundPivot(tilt,new Vector2(x+w*.5f,y+h*.5f));
            float footer=Mathf.Clamp(w*.16f,19,30);
            Fill(R(x-rim+2,y-rim+4,w+2*rim,h+footer+rim),new Color(.08f,.045f,.03f,.35f),2);
            Fill(R(x-rim,y-rim,w+2*rim,h+footer+rim),Milk,2);
            Picture(R(x,y,w,h),negative,false);
            Label(R(x,y+h,w,footer),caption,Mathf.Clamp(w*.109f,12,19),Ink,slant);
            GUI.matrix=matrix;
        }
    }
}
