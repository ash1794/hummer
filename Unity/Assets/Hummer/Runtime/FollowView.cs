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
        Vector3 pivot, wallSlide, lastFocus, travel;
        float classSide, leapSpace, boomLength;
        Vector2 wallFraming;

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
            manualUntil=0;
            bearing=inputAngle=heading=LookYaw;
            zoom=1; pitch=0; cameraLift=classSide=leapSpace=boomLength=0; wallFraming=Vector2.zero; wallSlide=Vector3.zero;
            if(place==Place.Studio)FramePortrait(0);
        }
        void Orbit(Vector2 pixels)
        {
            if(pixels.sqrMagnitude>0)ManualAim();
            float h=Mathf.Max(Screen.height*.0045f,2);
            inputAngle+=pixels.x/h;
            bool studioView=place==Place.Studio;
            pitch=Mathf.Clamp(pitch+pixels.y/h*.47f,studioView?0:photo?-22:-12,studioView?65:photo?53:37);
        }
        bool facePreset;
        void FacePhoto()
        {
            // Pick an unobstructed cheek once, from the frozen pose. The
            // plume should read beside the face instead of sprouting between
            // the ears. Never orbit in response to a moving tail during play.
            var head=hummer.FaceCentre;
            float best=float.NegativeInfinity;
            for(int i=-3;i<=3;i++)
            {
                float yaw=LookYaw+180+10*i;
                var candidate=Quaternion.Euler(5,yaw,0);
                var across=candidate*Vector3.right;
                var centre=player.position+Vector3.up*.43f;
                var lens=centre-candidate*Vector3.forward*1.92f;
                float clear=motor.Sight(centre,lens,.08f,.035f);
                float gap=.41f;
                for(int joint=3;joint<=28;joint+=5)
                {
                    var delta=hummer.PlumePoint(joint)-head;
                    float separation=Mathf.Abs(Vector3.Dot(delta,across));
                    gap=Mathf.Min(gap,separation+Mathf.Max(0,-delta.y-.13f));
                }
                float score=2*clear+gap-.031f*Mathf.Abs(i)+.017f*Mathf.Min(2,Mathf.Abs(i));
                if(score>best){inputAngle=yaw;best=score;}
            }
            pitch=0;zoom=.79f;facePreset=true;
        }

        void ShowPhoto(bool value)
        {
            if(place!=Place.Adventure||walk.Ending||working||takingPicture)return;
            ClearInput();ResetPresentation();photo=value;facePreset=false;
            hummer.FineCoat(value);
            sound.GameScene(value?"photo":"game");
            if(!value){dimmed=false;ResetView();}
        }

        // A navigation ray returns the previous sample, in steps of 18 cm.
        // That quantization is visible as shudder when orbiting by a wall.
        // Refine only the last interval and leave room for the near plane.
        float BoomLimit(Vector3 direction)
        {
            float step=distance/Mathf.Max(1,Mathf.CeilToInt(distance/.15f));
            bool Blocked(float t)
            {
                Vector3 at=pivot-direction*t;
                return motor.Height(at.x,at.z,float.PositiveInfinity,.098f)>at.y-.065f;
            }
            for(float near=0;near<distance;near+=step)
            {
                float far=Mathf.Min(distance,near+step);
                if(!Blocked(far))continue;
                for(int i=0;i<5;i++)
                {
                    float mid=.5f*(far+near);
                    if(Blocked(mid))far=mid;
                    else near=mid;
                }
                return Mathf.Max(.055f,near-.012f);
            }
            return distance;
        }

        void UpdateCamera(float dt,bool snap)
        {
            if(!player||place==Place.Home)return;
            bool fitting=place==Place.Studio,late=round!=null;
            bool end=walk?.Ending==true;
            // The same groom should resolve in campus portraits and the
            // six-cat close-up as it does in the fitting room. Keep the
            // cheaper moving-player pass for the whole approach.
            UpscaleStatus.Studio=fitting || photo || end ? eye : null;
            var p=hummer.transform.position;
            float narrow=1-Mathf.InverseLerp(.55f,1.24f,eye.aspect);
            float blend(float k)=>snap||reduced?1f:1-Mathf.Exp(-k*dt);
            float dst,angle,lens,az,shift=0;
            Vector3 point;
            Day(dimmed?1:walk?.Sunset??0);
            eye.clearFlags=CameraClearFlags.Skybox;
            contact.SetActive(true);
            float lying=hummer.Contact(shade);
            float ground=fitting||end?p.y:motor.Grounded?p.y:Mathf.Min(p.y,motor.Height(p.x,p.z,p.y+.025f,.025f));
            var root=contact.transform;
            root.SetPositionAndRotation(new Vector3(p.x,ground+.008f,p.z),Quaternion.Euler(90,LookYaw,0));
            // A high leap must still cast a soft locator at its landing point.
            float heightAbove=Mathf.Max(0,p.y-ground);
            float airborne=Mathf.SmoothStep(0,1,Mathf.Clamp01(heightAbove*.71f));
            root.localScale=Vector3.Lerp(new Vector3(.49f,1.06f,1),new Vector3(.84f,1.34f,1),airborne);
            // Leave space for the cheek contact at the end of a flop.
            if(lying>0)root.localScale+=new Vector3(.31f,.13f,0)*lying*(1-airborne);
            shade.SetFloat("_Airborne",heightAbove);
            if(fitting)
            {
                float height=view==1?Mathf.Max(.81f,1.65f/eye.aspect):view==2?Mathf.Max(.332f,.464f/eye.aspect):Mathf.Max(1.04f,1.38f/eye.aspect);
                angle=pitch; az=inputAngle;
                dst=view==2?1.15f:view==1?4.5f:2.48f;
                lens=2*Mathf.Rad2Deg*Mathf.Atan(.5f*height/dst);
                point=p+(view==2?new Vector3(0,.454f,.31f):new Vector3(0,.265f,-.105f));
                if(view==2)
                {
                    // Keep a small still frame for breathing. When his chin
                    // drops, give the eyes room above the bottom toolbar.
                    // This moves only the portrait pivot, never the zoom.
                    var face=hummer.FaceCentre;
                    float headroom=Mathf.SmoothStep(0,.118f,Mathf.InverseLerp(.38f,.84f,height));
                    point.y=Mathf.Min(point.y-.027f,face.y-.034f)-headroom;
                    point.x=Mathf.Clamp(point.x,face.x-.04f,face.x+.04f);
                    point.z=Mathf.Clamp(point.z,face.z-.04f,face.z+.04f);
                }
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
                if(photo&&facePreset)
                {
                    angle=5+pitch;
                    lens=44+7*phone;
                    point.y=p.y+.43f;
                    shift=0;
                }
                // Keep a short hop readable. During a full leap let the cat rise
                // through the frame rather than lifting the floor out of it.
                if(motor.Jumping&&!motor.Hanging)
                    point.y-=(reduced?.69f:.53f)*heightAbove;
                // Leave headroom on the long arc. Only an extended leap needs
                // extra depth. A tap, charging in place and poses keep the lens.
                float open=motor.Jumping&&!motor.Hanging?
                    Mathf.SmoothStep(0,1,Mathf.InverseLerp(.52f,1.52f,heightAbove)):0;
                float room=Mathf.Max(0,3.24f-dst*zoom);
                leapSpace=Mathf.Lerp(leapSpace,room*open,blend(open*room>leapSpace?12:4));
                if(motor.Hanging)point.y+=.14f;
            }
            if(!end)dst*=zoom;
            if(!fitting&&!late&&!end)dst+=leapSpace;
            float followRate=fitting?7.5f:late?13:9;
            fov=Mathf.Lerp(fov,lens,blend(followRate));
            float previousHeading=heading;
            heading=Mathf.LerpAngle(heading,az,blend(followRate));
            altitude=Mathf.Lerp(altitude,angle,blend(13));
            float smoothing=blend(late?13:19);
            // Use the focal point itself. The boom deliberately sheds follow
            // lag when crowded, so its residual error cannot measure speed.
            travel=snap?Vector3.zero:Vector3.Lerp(travel,(point-lastFocus)/Mathf.Max(dt,.001f),blend(29));
            lastFocus=point;
            pivot=Vector3.Lerp(pivot,point,smoothing);
            float previousDistance=distance;
            distance=Mathf.Lerp(distance,dst,blend(9));
            var dir=Quaternion.Euler(altitude,heading,0)*Vector3.forward;
            float gap=distance;
            if(fitting)
            {
                // Keep the broad key at the side of the face throughout an orbit.
                float theta=heading*Mathf.Deg2Rad-1.057f;
                sun.transform.rotation=Quaternion.LookRotation(new Vector3(Mathf.Sin(theta),-1.07f,Mathf.Cos(theta)));
            }
            else if(!end)
            {
                // A wall shortens the boom immediately. Pitch only helps frame
                // the cat, so it can ease in, independently of collision safety.
                float flat=BoomLimit(dir);
                bool avoid=!late&&!motor.Hanging&&!motor.InRoom&&!photo;
                float planned=avoid?motor.FacadePitch(point,Quaternion.Euler(0,heading,0)*Vector3.forward,travel,narrow):0;
                float lift=Mathf.SmoothStep(0,1,Mathf.InverseLerp(.94f,.23f,flat/distance));
                float wantedAngle=Mathf.Max(planned>0?planned:altitude,Mathf.Lerp(altitude,Mathf.Max(altitude,reduced?28:36),lift));
                float raise=Mathf.Max(0,wantedAngle-altitude);
                float incoming=Mathf.Max(0,-travel.x*dir.x-travel.z*dir.z);
                cameraLift=snap?raise:Mathf.MoveTowards(cameraLift,raise,dt*(raise>cameraLift?185+69*Mathf.Clamp01(incoming/3):126));
                if(avoid)
                {
                    float track=Mathf.SmoothStep(0,1,Mathf.InverseLerp(20,54,cameraLift));
                    pivot.x=Mathf.Lerp(pivot.x,point.x,track);
                    pivot.z=Mathf.Lerp(pivot.z,point.z,track);
                }
                float tilt=Mathf.Min(82,altitude+cameraLift);
                dir=Quaternion.Euler(tilt,heading,0)*Vector3.forward;
                float limit=cameraLift<.001f?flat:BoomLimit(dir);
                // Look a fraction of a second into a turn before a wall reaches
                // the lens. Ease the boom back out after passing the corner.
                float yawRate=Mathf.DeltaAngle(previousHeading,heading)/Mathf.Max(.001f,dt);
                float ahead=snap?0:Mathf.Clamp(yawRate*.09f,-24,24);
                float dome=Mathf.SmoothStep(0,1,Mathf.InverseLerp(2,52,cameraLift));
                float desired=Mathf.Min(limit,Mathf.Lerp(distance,1.55f+.57f*narrow,dome));
                if(Mathf.Abs(ahead)>1)
                {
                    float predicted=BoomLimit(Quaternion.Euler(tilt,heading+ahead,0)*Vector3.forward);
                    desired=Mathf.Min(desired,predicted+.08f);
                }
                // Distance already eases through jumps. Apply a second spring
                // only while recovering from a physical obstruction.
                if(snap||boomLength<=0)boomLength=desired;
                else if(boomLength>=previousDistance-.002f)boomLength=distance;
                float speed=desired<boomLength?20:6;
                boomLength=Mathf.Min(limit,Mathf.Lerp(boomLength,desired,1-Mathf.Exp(-speed*dt)));
                gap=boomLength;
            }
            eye.ResetProjectionMatrix();
            eye.fieldOfView=fov;
            var rotation=Quaternion.LookRotation(dir);
            var origin=pivot-dir*gap;
            var offset=new Vector2(0,shift*Mathf.Clamp01(1-cameraLift/24f));
            if(fitting||late||end||photo||motor.InRoom||motor.Hanging||motor.Swimming)
            {
                wallSlide=Vector3.zero;
                wallFraming=offset;
            }
            else
            {
                var right=rotation*Vector3.right;
                float slope=Mathf.Tan(fov*.5f*Mathf.Deg2Rad);
                float space=Mathf.SmoothStep(0,1,Mathf.InverseLerp(1.08f,2.00f,gap));
                var wanted=motor.WallOffset(origin,dir,right,eye.aspect,slope,gap)*space*
                    Mathf.SmoothStep(0,1,Mathf.InverseLerp(32,4,cameraLift));
                wallSlide=snap||reduced?wanted:wallSlide+Vector3.ClampMagnitude((wanted-wallSlide)*blend(20),3.35f*dt);
                if(wallSlide.sqrMagnitude>1e-8f)
                {
                    bool ClearView(Vector3 target)=>motor.Sight(origin,target,.105f,.072f)>=1&&
                        motor.Sight(pivot,target,.105f,.072f)>=1;
                    wallSlide=Vector3.ClampMagnitude(wallSlide,space*.55f);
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
                // Keep the cat's back inside the frame as the camera rises.
                float framed=Mathf.SmoothStep(0,1,Mathf.InverseLerp(3,30,cameraLift));
                offset.y-=.31f*framed*Mathf.SmoothStep(0,1,Mathf.InverseLerp(66,40,cameraLift));
                offset.y+=.06f*Mathf.SmoothStep(0,1,Mathf.InverseLerp(54,69,cameraLift));
                if(gap<2.2f)
                {
                    var face=p+player.forward*.385f+Vector3.up*.405f;
                    var up=rotation*Vector3.up;
                    float Frustum(Vector3 q,Vector3 axis)=>Vector3.Dot(q-origin,axis)/
                        (Mathf.Max(.12f,Vector3.Dot(q-origin,dir))*slope);
                    float safe=Mathf.SmoothStep(0,1,Mathf.InverseLerp(2.2f,1.43f,gap));
                    offset.x+=Mathf.Clamp((Frustum(face,right)/eye.aspect-offset.x)*.50f,-.74f,.74f)*safe;
                    float lower=Frustum(face,up)+.40f;
                    offset.y-=Mathf.Clamp(offset.y-lower,0,.59f)*safe;
                }
                if(!snap)
                    offset=Vector2.MoveTowards(wallFraming,offset,(1.85f+1.1f*narrow)*dt);
                if(dir.y<-.73f)offset.y=Mathf.Max(offset.y,Mathf.Tan(Mathf.Asin(-dir.y)-80*Mathf.Deg2Rad)/slope);
                wallFraming=offset;
            }
            if(photo&&!fitting&&!end&&zoom<.94f&&cameraLift<.1f)
            {
                // Reserve the shutter row for the Face preset without clipping
                // the tips of the ears. Manual reframing still has full travel.
                float Vertical(Vector3 v)=>Vector3.Dot(v-origin,rotation*Vector3.up)/
                    (Mathf.Max(.1f,Vector3.Dot(v-origin,dir))*Mathf.Tan(fov*.5f*Mathf.Deg2Rad));
                float feet=Vertical(root.position+player.forward*.36f);
                for(int i=0;i<4;i++)
                    feet=Mathf.Min(feet,Vertical(hummer.PawPoint(i)-Vector3.up*.033f));
                float margin=Mathf.Clamp(104/Height,.15f,.30f);
                float aim=Mathf.Max(Vertical(hummer.EarLine)-.85f,Mathf.Min(offset.y,feet+1-2*margin));
                float weight=Mathf.SmoothStep(0,1,Mathf.InverseLerp(.94f,.80f,zoom))*
                    (1-Mathf.SmoothStep(0,1,Mathf.Abs(pitch)/10));
                offset.y=Mathf.Lerp(offset.y,aim,weight);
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
                // Allow for the controls as well as the viewport. A shadow
                // under the move bar is invisible even though it projects in-frame.
                float footMargin=Mathf.Max(.18f,((late?76:66)+24)/Height);
                float lower=ears-.846f,upper=floorLine+1-2*footMargin;
                float aim=lower<=upper?Mathf.Clamp(offset.y,lower,upper):Mathf.Lerp(lower,upper,.43f);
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
