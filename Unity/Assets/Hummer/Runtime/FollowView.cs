using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        Material sky, shade, floor;
        GameObject contact;
        float bearing, pitch, zoom, inputAngle, heading, distance, altitude, fov, cameraLift;
        float previousSun=-1, coat=1;
        int view;
        Vector3 pivot, wallSlide;
        float classSide, leapSpace;

        static Color Pigment(int rgb)
        {
            return new Color32((byte)(rgb>>16),(byte)(rgb>>8),(byte)rgb,255);
        }
        Mesh shadowMesh, studioMesh;
        // Both are visual surfaces only. Avoid CreatePrimitive's dependency
        // on the native physics components stripped from a browser player.
        GameObject Surface(string label,bool horizontal,out Mesh geometry)
        {
            var go=new GameObject(label,typeof(MeshFilter),typeof(MeshRenderer));
            go.transform.SetParent(transform,false);
            var x=Vector3.right*(horizontal?5:.5f);
            var y=horizontal?Vector3.forward*5:Vector3.up*.5f;
            geometry=new Mesh {
                name=label,
                vertices=new[]{-x-y,-x+y,x-y,x+y},
                uv=new[]{Vector2.zero,Vector2.up,Vector2.right,Vector2.one},
                triangles=new[]{0,1,2,2,1,3}
            };
            geometry.RecalculateNormals();
            go.GetComponent<MeshFilter>().sharedMesh=geometry;
            return go;
        }
        void CreateCamera()
        {
            eye=new GameObject("Hummer's view").AddComponent<Camera>();
            eye.tag="MainCamera";
            eye.gameObject.AddComponent<AudioListener>();
            eye.transform.SetParent(transform,false);
            eye.nearClipPlane=.017f;
            eye.farClipPlane=575;
            eye.allowDynamicResolution=false;
            eye.allowMSAA=false;
            eye.allowHDR=false;
            var options=eye.GetUniversalAdditionalCameraData();
            options.renderPostProcessing=true;
            options.renderShadows=true;
            options.antialiasing=AntialiasingMode.FastApproximateAntialiasing;
            eye.clearFlags=CameraClearFlags.Skybox;
            eye.backgroundColor=Pigment(0xf3e8d6);
            sky=new Material(Resources.Load<Shader>("Daylight"));
            RenderSettings.skybox=sky;
            RenderSettings.ambientMode=AmbientMode.Trilight;
            RenderSettings.ambientIntensity=.72f;
            RenderSettings.fogMode=FogMode.ExponentialSquared;
            RenderSettings.fogDensity=.0049f;
            sun=new GameObject("Afternoon").AddComponent<Light>();
            sun.transform.SetParent(transform,false);
            sun.type=LightType.Directional;
            sun.shadows=LightShadows.Soft;
            sun.shadowStrength=.92f;
            sun.shadowBias=.015f;
            sun.shadowNormalBias=.04f;
            RenderSettings.sun=sun;
            shade=new Material(Resources.Load<Shader>("Grounding"));
            contact=Surface("Contact shadow",false,out shadowMesh);
            contact.GetComponent<Renderer>().sharedMaterial=shade;
            contact.SetActive(false);
            Day(0);
        }

        void Day(float t)
        {
            bool stage=place==Place.Studio;
            float mix=stage?-1:t;
            if(Mathf.Abs(previousSun-mix)<.001f)return;
            previousSun=mix;
            Shader.SetGlobalFloat("_HummerStudio",stage?1:0);
            sky.SetFloat("_Sunset",t);
            RenderSettings.fog=!stage;
            RenderSettings.fogColor=Color.Lerp(Pigment(0xe9d9c2),Pigment(0xe09d76),t);
            RenderSettings.ambientSkyColor=Color.Lerp(Pigment(0xb4cce4),Pigment(0x878ab5),t)*.78f;
            RenderSettings.ambientEquatorColor=Color.Lerp(Pigment(0xd6d3c6),Pigment(0xf9bc9b),t)*.65f;
            RenderSettings.ambientGroundColor=Color.Lerp(Pigment(0xd8c2ac),Pigment(0xc79784),t)*.57f;
            sun.transform.rotation=Quaternion.LookRotation(stage?new Vector3(-.68f,-.9f,-.77f):new Vector3(-.6f,-.47f+t*.3f,-.78f));
            sun.color=Color.Lerp(Pigment(stage?0xfff1df:0xffe0bd),Pigment(0xffa55c),t);
            sun.intensity=stage?.83f:Mathf.Lerp(1.09f,.83f,t);
        }

        void Studio()
        {
            if(!studio)
            {
                studio=Surface("Portrait floor",true,out studioMesh);
                studio.transform.localScale=Vector3.one*14;
                floor=new Material(Resources.Load<Shader>("StudioFloor"));
                studio.GetComponent<Renderer>().sharedMaterial=floor;
            }
            studio.SetActive(true);
            hummer.FineCoat(true);
            UpscaleStatus.Studio=eye;
            player.SetPositionAndRotation(Vector3.zero,Quaternion.identity);
            coat=1;view=0;
            hummer.PortraitTail(false);
        }
        void FramePortrait(int id)
        {
            view=id; zoom=1; pitch=id==1?4:8;
            inputAngle=id==0?148:id==1?90:175;
            if(reduced){heading=inputAngle;UpdateCamera(0,true);}
        }
        void ResetView()
        {
            ResetPresentation();
            bearing=inputAngle=heading=LookYaw;
            zoom=1; pitch=0; cameraLift=classSide=leapSpace=0; wallSlide=Vector3.zero;
            if(place==Place.Studio)FramePortrait(0);
        }
        void Orbit(Vector2 pixels)
        {
            float h=Mathf.Max(Screen.height*.0045f,2);
            inputAngle+=pixels.x/h;
            bool studioView=place==Place.Studio;
            pitch=Mathf.Clamp(pitch+pixels.y/h*.47f,studioView?0:photo?-22:-12,studioView?65:photo?53:37);
        }
        void ShowPhoto(bool value)
        {
            if(place!=Place.Adventure||walk.Ending||working||takingPicture)return;
            ClearInput();ResetPresentation();photo=value;
            hummer.FineCoat(value);
            sound.GameScene(value?"photo":"game");
            if(!value){dimmed=false;ResetView();}
        }

        void UpdateCamera(float dt,bool snap)
        {
            if(!player||place==Place.Home)return;
            bool fitting=place==Place.Studio,late=round!=null;
            bool end=walk?.Ending==true;
            var p=hummer.transform.position;
            float narrow=1-Mathf.InverseLerp(.55f,1.24f,eye.aspect);
            float blend(float k)=>snap||reduced?1f:1-Mathf.Exp(-k*dt);
            float dst,angle,lens,az,shift=0;
            Vector3 point;
            Day(dimmed?1:walk?.Sunset??0);
            eye.clearFlags=CameraClearFlags.Skybox;
            contact.SetActive(true);
            hummer.Contact(shade);
            float ground=fitting||end?p.y:motor.Grounded?p.y:Mathf.Min(p.y,motor.Height(p.x,p.z,p.y+.025f,.025f));
            var root=contact.transform;
            root.SetPositionAndRotation(new Vector3(p.x,ground+.008f,p.z),Quaternion.Euler(90,LookYaw,0));
            // A high leap must still cast a soft locator at its landing point.
            float heightAbove=Mathf.Max(0,p.y-ground);
            root.localScale=new Vector3(.49f,1.06f,1)*Mathf.Lerp(1,1.10f,Mathf.Clamp01(heightAbove*.53f));
            shade.SetFloat("_Airborne",heightAbove);
            if(fitting)
            {
                float height=view==1?Mathf.Max(.81f,1.65f/eye.aspect):view==2?Mathf.Max(.315f,.464f/eye.aspect):Mathf.Max(1.04f,1.38f/eye.aspect);
                angle=pitch; az=inputAngle;
                dst=view==2?1.15f:view==1?4.5f:2.48f;
                lens=2*Mathf.Rad2Deg*Mathf.Atan(.5f*height/dst);
                point=p+(view==2?new Vector3(0,.454f,.31f):new Vector3(0,.265f,-.105f));
            }
            else if(late)
            {
                az=inputAngle;
                bearing=Mathf.LerpAngle(bearing,az,blend(21));
                // A fixed standoff lets the cat grow relative to students further
                // up the path. An off-centre lens keeps their eyes under the HUD.
                float wide=1-narrow;
                shift=-.466f*wide;
                angle=Mathf.Lerp(15,-10,wide)+(pitch<0?.35f*pitch:pitch);
                lens=Mathf.Lerp(70,76,wide);
                dst=2.80f+1.17f*narrow;
                Quaternion facing=Quaternion.Euler(0,bearing,0);
                Vector3 front=facing*Vector3.forward,side=facing*Vector3.right;
                float close=Mathf.Max(0,1-zoom);
                float height=Mathf.Lerp(1.1f,1.84f,wide)-2.13f*close;
                point=p+front*(.21f+.26f*narrow)+Vector3.up*(height-(p.y-ground)*(reduced?1:.91f-close));
                if(snap||stick.sqrMagnitude>.0025f)
                {
                    var delta=round.HasTarget?round.Target-p:Vector3.zero;
                    delta.y=0;
                    // Bias the composition slightly across the lane. A change of
                    // target never pulls the camera away from Hummer.
                    float follow=.22f*wide*Mathf.Clamp01((8-delta.magnitude)/3);
                    float lateral=Vector3.Dot(delta,side);
                    classSide=reduced?0:Mathf.Clamp(lateral,-2.1f,2.1f)*follow;
                }
                point+=side*classSide;
            }
            else if(end)
            {
                // The stage, the sunset and the friends' seats have a fixed
                // world orientation. Match the browser shot after reflecting X.
                const float unit=.37f;
                float aspect=Mathf.Min(16f/9,eye.aspect);
                float settle=reduced?1:Mathf.SmoothStep(0,1,Mathf.InverseLerp(.31f,5.39f,walk.EndingTime));
                float portraitWeight=1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(.57f,1.3f,aspect));
                lens=37+12*portraitWeight+3*(1-settle);
                float radius=unit*Mathf.Max(6.76f,(3.99f-.56f*portraitWeight)/
                    (Mathf.Tan(.5f*lens*Mathf.Deg2Rad)*aspect)+.36f);
                float rise=Mathf.Max(0,radius-6.76f*unit);
                float y=unit*Mathf.Lerp(3.44f,1.53f,settle)+rise*(.26f+.034f*portraitWeight);
                point=p+new Vector3(.62f,Mathf.Lerp(1.01f,.77f,settle),1.13f)*unit;
                float dy=y-(point.y-p.y);
                az=Mathf.Rad2Deg*Mathf.Lerp(.207f,.425f+.162f*portraitWeight,settle);
                angle=Mathf.Rad2Deg*Mathf.Atan2(dy,radius);
                dst=Mathf.Sqrt(radius*radius+dy*dy);
            }
            else
            {
                // Follow his position. Entering, cancelling or repeating a pose
                // must not change the player's chosen view or the movement axes.
                bearing=Mathf.LerpAngle(bearing,inputAngle,blend(17));
                az=bearing;
                // A stationary lens sees a pedestrian's face and Hummer's paws
                // together. Portrait reserves a full tail radius on either side.
                const float body=.37f;
                float phone=1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(.55f,1.18f,eye.aspect));
                dst=body*(6.3f+1.16f*phone);
                lens=59+phone;
                if(eye.aspect<.7f)
                {
                    float radius=1/(Mathf.Max(.3f,eye.aspect)*Mathf.Tan(lens*.5f*Mathf.Deg2Rad));
                    dst=Mathf.Max(dst,2.38f*body*Mathf.Sqrt(1+radius*radius));
                }
                angle=10+pitch;
                shift=.126f*(1-phone);
                point=p+Vector3.up*(body*(1.5f+.03f*phone));
                // Keep a short hop readable. During a full leap let the cat rise
                // through the frame rather than lifting the floor out of it.
                if(motor.Jumping&&!motor.Hanging)
                    point.y-=(reduced?.69f:.53f)*heightAbove;
                // Leave headroom on the long arc. Only an extended leap needs
                // extra depth. A tap, charging in place and poses keep the lens.
                float open=motor.Jumping&&!motor.Hanging?
                    Mathf.SmoothStep(0,1,Mathf.InverseLerp(.52f,1.52f,heightAbove)):0;
                float room=Mathf.Max(0,3.07f-dst*zoom);
                leapSpace=Mathf.Lerp(leapSpace,room*open,blend(open*room>leapSpace?12:4));
                if(motor.Hanging)point.y+=.14f;
            }
            if(!end)dst*=zoom;
            if(!fitting&&!late&&!end)dst+=leapSpace;
            float followRate=fitting?7.5f:late?13:9;
            fov=Mathf.Lerp(fov,lens,blend(followRate));
            heading=Mathf.LerpAngle(heading,az,blend(followRate));
            altitude=Mathf.Lerp(altitude,angle,blend(13));
            pivot=Vector3.Lerp(pivot,point,blend(late?13:19));
            distance=Mathf.Lerp(distance,dst,blend(9));
            var dir=Quaternion.Euler(altitude,heading,0)*Vector3.forward;
            if(fitting)
            {
                // Keep the broad key at the side of the face throughout an orbit.
                float theta=heading*Mathf.Deg2Rad-1.057f;
                sun.transform.rotation=Quaternion.LookRotation(new Vector3(Mathf.Sin(theta),-1.07f,Mathf.Cos(theta)));
            }
            if(!fitting&&!end)
            {
                float tilt=0;
                for(;tilt<.82f&&motor.Sight(pivot,pivot-dir*distance,.085f,.06f)<.998f;tilt+=.125f)
                    dir=Quaternion.Euler(Mathf.Lerp(altitude,74,tilt+.125f),heading,0)*Vector3.forward;
                cameraLift=Mathf.Max(tilt,Mathf.Lerp(cameraLift,tilt,blend(5)));
                dir=Quaternion.Euler(Mathf.Lerp(altitude,74,cameraLift),heading,0)*Vector3.forward;
            }
            float clearance=fitting||end?1:motor.Sight(pivot,pivot-dir*distance,.085f,.06f);
            float gap=Mathf.Clamp(distance*clearance,.18f,distance);
            eye.ResetProjectionMatrix();
            eye.fieldOfView=fov;
            var rotation=Quaternion.LookRotation(dir);
            var origin=pivot-dir*gap;
            var offset=new Vector2(0,shift*(1-cameraLift));
            if(fitting||late||end||photo||motor.InRoom||motor.Hanging||motor.Swimming)
                wallSlide=Vector3.zero;
            else
            {
                var right=rotation*Vector3.right;
                float slope=Mathf.Tan(fov*.5f*Mathf.Deg2Rad);
                var wanted=motor.WallOffset(origin,dir,right,eye.aspect,slope,gap);
                wallSlide=snap||reduced?wanted:wallSlide+Vector3.ClampMagnitude((wanted-wallSlide)*blend(20),3.35f*dt);
                if(wallSlide.sqrMagnitude>1e-8f)
                {
                    bool ClearView(Vector3 target)=>motor.Sight(origin,target,.105f,.072f)>=1&&
                        motor.Sight(pivot,target,.105f,.072f)>=1;
                    if(!ClearView(origin+wallSlide))
                    {
                        float lo=0,hi=1;
                        for(int i=0;i<6;i++)
                        {
                            float middle=(lo+hi)*.5f;
                            if(ClearView(origin+wallSlide*middle))lo=middle;
                            else hi=middle;
                        }
                        wallSlide*=lo;
                    }
                    // Shift the projection at Hummer's depth. Preserve the chosen
                    // bearing, lens and subject position during a sideways slide.
                    origin+=wallSlide;
                    float advance=Vector3.Dot(wallSlide,dir),span=slope*Mathf.Max(.1f,gap-advance);
                    offset.x-=Vector3.Dot(wallSlide,right)*(.83f+.41f*narrow)/(eye.aspect*span);
                    offset.y-=(Vector3.Dot(wallSlide,rotation*Vector3.up)+slope*Mathf.Max(0,advance))/span;
                }
                else wallSlide=Vector3.zero;
            }
            if(!fitting&&!end&&!photo&&motor.Jumping&&!motor.Hanging&&cameraLift<.1f)
            {
                // Keep the ground in view without a camera rotation or zoom.
                float Projection(Vector3 at)
                {
                    var v=at-origin;
                    float z=Mathf.Max(.1f,Vector3.Dot(v,dir));
                    return Vector3.Dot(v,rotation*Vector3.up)/(z*Mathf.Tan(fov*.5f*Mathf.Deg2Rad));
                }
                float floorLine=Projection(root.position);
                float ears=Projection(hummer.EarLine);
                float lower=ears-.89f,upper=floorLine+.75f;
                float aim=lower<=upper?Mathf.Clamp(offset.y,lower,upper):lower;
                offset.y+=Mathf.Clamp(aim-offset.y,-.62f,.62f)*Mathf.SmoothStep(0,1,Mathf.Clamp01(heightAbove*3));
            }
            if(offset!=Vector2.zero)
            {
                var projection=eye.projectionMatrix;
                projection.m02=offset.x;
                projection.m12=offset.y;
                eye.projectionMatrix=projection;
            }
            eye.transform.SetPositionAndRotation(origin,rotation);
            if(late)round.ClearSight(p,origin);
        }
    }
}
