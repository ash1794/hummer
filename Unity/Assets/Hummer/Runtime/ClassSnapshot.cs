using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Hummer.Game
{
    // A classmate frames the real cat and freezes the exposure, including the
    // player's coat and bandana. The running camera is never borrowed. Keep
    // just one small render target on the GPU and no screenshot readback.
    public sealed partial class CampusGame
    {
        Camera lens;
        RenderTexture negative;
        bool expose,flightFrame;
        string caption;
        int printFrame;
        bool closePrint, loungePrint, liveFrame;
        float nextPreview;
        // Only an accepted pose opens the viewfinder. A free Lounge,
        // a repeated Sit or a jump past the pair cannot fake a photo.
        bool Framing => round!=null &&
            (round.FirstSit && round.Count==0 && pose=="sit" ||
             round.Holding && pose=="roll");

        void LoadFilm(System.Func<RenderTexture,bool> create=null)
        {
            if(negative)return;
            // Downsample once in the photo target. A whisker covers only a
            // fraction of a pixel in the print, especially when it rotates.
            int width=CompactRenderer?320:512;
            negative=new RenderTexture(width,width*3/4,24,RenderTextureFormat.ARGB32)
            {
                name="Class photo",filterMode=FilterMode.Trilinear,wrapMode=TextureWrapMode.Clamp,
                useMipMap=true,autoGenerateMips=true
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
            expose=flightFrame=closePrint=loungePrint=liveFrame=false;
            nextPreview=0;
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
            closePrint=!motor.Landed && (round.FirstSit || pose=="roll");
            loungePrint=closePrint && pose=="roll";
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
            if(round==null||working||takingPicture)return;
            // A small, capped viewfinder on the same render target. Always
            // render the winning tick, even between preview frames.
            bool live=Framing;
            if(!live){liveFrame=false;nextPreview=0;}
            if(!expose&&(!live||frozen||poseTime<nextPreview))return;
            expose=false;
            if(live)
            {
                nextPreview=poseTime+(CompactRenderer?1f/15:1f/24);
                liveFrame=true;
            }
            if(!live && (!closePrint || flightFrame))FrameTrick();
            else if(pose=="roll")FrameLounge();
            else
            {
                // Offset from the face rather than from the feet. The
                // student's phone and the head use the same line of sight.
                Vector3 face=hummer.FaceCentre;
                Vector3 axis=player.TransformDirection(HummerRig.PhoneAxis);
                // Fill the paper with the ears, eyes and chest. Preserve both
                // ear tips throughout the flick, including compact phones.
                lens.fieldOfView=23;
                lens.transform.position=face+axis*1.07f;
                lens.transform.LookAt(face-Vector3.up*.009f);
            }
            lens.enabled=true;
            printFrame=Time.frameCount;
            campus.GetComponent<CampusBatches>()?.DrawFor(lens);
        }

        void FrameLounge()
        {
            // Shoot along the ground from the side where his paws land.
            // The body rolls away from its root so use both the animated
            // cheek and forefeet to compose the picture, including on turns.
            Vector3 face=hummer.FaceCentre;
            Vector3 paws=(hummer.PawPoint(2)+hummer.PawPoint(3))*.5f;
            Vector3 focus=Vector3.Lerp(face,paws,.37f);
            // Follow the cheek down. Including ground-level paws in the
            // vertical average while he stands cuts off the tips of his ears.
            focus.y=Mathf.Max(face.y-.016f,player.position.y+.145f);
            Vector3 offset=player.TransformDirection(new Vector3(.63f,.19f,1f));
            lens.fieldOfView=28;
            lens.transform.position=focus+offset.normalized*.92f;
            lens.transform.LookAt(focus);
        }

        void FrameTrick()
        {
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
        }

        void ShowPrint(float age)
        {
            const float duration=1.55f;
            if(Event.current.type!=EventType.Repaint || !negative || !negative.IsCreated())return;
            bool live=Framing && liveFrame;
            if(!live && (caption==null || age<0 || age>=duration || (!closePrint && printFrame>=Time.frameCount)))return;
            // Leave the paper in place on the shutter frame. Only the
            // image stops and the small handwritten caption changes.
            float show=live?poseTime/.16f:closePrint?1:age/.13f;
            if(!live)show=Mathf.Min(show,(duration-age)/.22f);
            float u=reduced?1:Mathf.SmoothStep(0,1,show);
            float w=live||closePrint
                ?Mathf.Min(Slim?Width*.345f:Width*.232f,Mathf.Min(Height*.315f,260))
                :Mathf.Min(Slim?Width*.28f:Width*.185f,Mathf.Min(Height*.235f,198));
            float rim=w*.037f,h=w*.75f;
            // Keep the live paper inside the safe area from its first pixel.
            // A tiny lift replaces the sideways entrance beside Hummer.
            bool portrait=live||closePrint;
            float x=Left+rim*2-(portrait?0:(w+40)*(1-u)),y=Top+(Slim||Width<860?119:68);
            // Tall phones have free space alongside the cat, below the
            // classmates. Keep the print clear of faces and the next cue.
            if(Slim && Height>Width*1.23f)
            {
                float bottom=touch?Pad.y-PadRadius-16:Height-90;
                bool lounge=live?pose=="roll":loungePrint;
                y=Mathf.Min(Height*(lounge?.46f:.512f),bottom-h-38);
            }
            if(portrait)y+=9*(1-u);
            var matrix=GUI.matrix;
            int side=live?(pose=="roll"?1:-1):round.Count%4<2?1:-1;
            float tilt=reduced?0:side*(3+4*(1-u));
            GUIUtility.RotateAroundPivot(tilt,new Vector2(x+w*.5f,y+h*.5f));
            float footer=Mathf.Clamp(w*.16f,19,30);
            Fill(R(x-rim+2,y-rim+4,w+2*rim,h+footer+rim),new Color(.08f,.045f,.03f,.35f),2);
            Fill(R(x-rim,y-rim,w+2*rim,h+footer+rim),Milk,2);
            Picture(R(x,y,w,h),negative,false);
            Label(R(x,y+h,w,footer),live?"Hummer…":caption,Mathf.Clamp(w*.109f,12,19),Ink,slant);
            GUI.matrix=matrix;
        }
    }
}
