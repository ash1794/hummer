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
        float handTime, previousSun=-1, coat=1;
        int view;
        Vector3 pivot;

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
            bearing=inputAngle=heading=LookYaw;
            handTime=-10; zoom=1; pitch=0; cameraLift=0;
            if(place==Place.Studio)FramePortrait(0);
        }
        void Orbit(Vector2 pixels)
        {
            float h=Mathf.Max(Screen.height*.0045f,2);
            inputAngle+=pixels.x/h;
            pitch=Mathf.Clamp(pitch+pixels.y/h*.65f,place==Place.Studio?0:-22,place==Place.Studio?65:53);
            handTime=time;
            started=2;
        }
        void ShowPhoto(bool value)
        {
            if(place!=Place.Adventure||walk.Ending||working||takingPicture)return;
            ClearInput();photo=value;
            hummer.FineCoat(value);
            sound.GameScene(value?"photo":"game");
            if(!value){dimmed=false;ResetView();}
        }

        void UpdateCamera(float dt,bool snap)
        {
            if(!player||place==Place.Home)return;
            bool fitting=place==Place.Studio,late=round!=null;
            bool end=walk?.Ending==true;
            var p=player.position;
            float narrow=1-Mathf.InverseLerp(.55f,1.24f,eye.aspect);
            float blend(float k)=>snap||reduced?1f:1-Mathf.Exp(-k*dt);
            float dst,angle,lens,az;
            Vector3 point;
            Day(dimmed?1:walk?.Sunset??0);
            eye.clearFlags=CameraClearFlags.Skybox;
            contact.SetActive(true);
            hummer.Contact(shade);
            float ground=fitting||end?p.y:motor.Grounded?p.y:Mathf.Min(p.y,motor.Height(p.x,p.z,p.y+.025f,.025f));
            var root=contact.transform;
            root.SetPositionAndRotation(new Vector3(p.x,ground+.008f,p.z),Quaternion.Euler(90,LookYaw,0));
            root.localScale=new Vector3(.49f,1.06f,1)*Mathf.Clamp01(1-(p.y-ground)*.72f);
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
                angle=27+6*narrow+pitch;
                lens=51+7*narrow;
                dst=5.35f+1.30f*narrow+motor.Speed*.85f;
                Vector3 front=Quaternion.Euler(0,bearing,0)*Vector3.forward;
                point=p+front*(.95f+.23f*narrow)+Vector3.up*(.64f-(p.y-ground)*.79f);
                if(round.HasTarget)
                {
                    var delta=round.Target-p;
                    float follow=.28f*Mathf.Clamp01((8-delta.magnitude)/3);
                    point+=Vector3.ClampMagnitude(delta-front*.95f,2.5f)*follow;
                    dst+=Mathf.Max(0,Mathf.Abs(Vector3.Dot(delta,Quaternion.Euler(0,bearing,0)*Vector3.right))-1.8f)*follow*narrow*2.5f;
                }
            }
            else if(end)
            {
                az=LookYaw+180+Mathf.Min(32,walk.EndingTime*2.4f);
                lens=43+8*narrow;angle=16;
                point=p+Vector3.up*.31f;
                dst=3.8f+narrow*2.7f;
            }
            else
            {
                if(!photo&&motor.Moving&&time-handTime>1.8f&&stick.y>.25f)
                    inputAngle=Mathf.LerpAngle(inputAngle,LookYaw,blend(1.2f)*Mathf.Max(0,1-Mathf.Abs(stick.x)*1.9f));
                bearing=Mathf.LerpAngle(bearing,inputAngle,blend(17));
                float intro=walk.Friends==0&&!walk.Finished&&!motor.InRoom&&time-handTime>2&&!reduced?1-Mathf.SmoothStep(0,1,Mathf.Clamp01((started-.48f)/1.35f)):0;
                bool resting=pose=="loaf"||pose=="fullGroom"||pose=="nap"||pose=="sit"||pose=="groom";
                float ease=resting&&!photo&&time-handTime>3?Mathf.SmoothStep(0,1,Mathf.Clamp01(poseTime*.94f)):0;
                float look=Mathf.Max(intro,ease);
                az=bearing+look*(intro>0?150:144);
                dst=2.45f+.34f*narrow+.53f*motor.Speed;
                if(motor.Hanging)dst*=.78f;
                dst=Mathf.Lerp(dst,1.47f+narrow*.6f,look);
                lens=Mathf.Lerp(51.3f+6*narrow+3*motor.Speed,34.5f+8*narrow,look);
                angle=16+pitch-11.5f*look;
                point=p+Vector3.up*(.47f+.11f*motor.Speed-look*.12f);
                if(motor.Jumping&&!motor.Hanging)point.y-=.3f*(p.y-ground);
                if(motor.Hanging)point.y+=.14f;
                if(photo){angle=11+pitch; az=inputAngle;}
            }
            dst*=zoom;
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
            eye.fieldOfView=fov;
            eye.transform.SetPositionAndRotation(pivot-dir*gap,Quaternion.LookRotation(dir));
        }
    }
}
