#if HUMMER_REVIEW
using System;
using System.Collections;
using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        // Compiled only into the private validation player, separate preferences and output.
        bool inReview;
        string folder;
        int runtimeErrors;
        IEnumerator ScreenReview()
        {
            string[] args=Environment.GetCommandLineArgs();
            int index=Array.IndexOf(args,"-reviewPath");
            if(index<0||index+1>=args.Length)yield break;
            folder=args[index+1];
            Directory.CreateDirectory(folder);
            inReview=true;
            Application.runInBackground=true;
            Application.logMessageReceived+=(line,stack,type)=>{
                if(type==LogType.Error||type==LogType.Assert||type==LogType.Exception)runtimeErrors++;
            };
            for(int i=0;i<120;i++)yield return null;
            yield return Snap("home");
            Enter(Place.Studio);
            yield return WaitScene();
            yield return Snap("meet");
            FramePortrait(1);
            Advance(60);
            yield return Snap("profile");
            // Match the same side camera and ground plane through each
            // support change. All four states use the actual export.
            foreach(string gesture in new[]{"sit","groom","loaf","nap"})
            {
                int frames=gesture=="groom" ? 96 : 192;
                for(int i=0;i<frames;i++)hummer.Pose(gesture,i*Tick,0,0,Tick);
                yield return Snap("profile-"+gesture);
                if(gesture=="sit")
                {
                    for(int i=1;i<=60;i++)
                    {
                        hummer.Pose("",0,0,0,Tick);
                        if(i==8||i==17||i==23||i==34||i==57)yield return Snap("stand-"+i);
                    }
                }
            }
            Advance(60);
            FramePortrait(2);
            yield return Snap("face");
            // Exercise the native lid deformation at the same portrait
            // lens. Include a transition as well as sustained closure.
            for(int i=0;i<30;i++)
            {
                hummer.Pose("purr",1.1f,0,0,Tick);
                if(i==4)yield return Snap("lid");
            }
            yield return Snap("purr");
            for(int i=0;i<30;i++)hummer.Pose("",0,0,0,Tick);
            FramePortrait(0);
            Advance(60);
            ToggleStudioCloth();
            yield return Snap("cloth");
            Enter(Place.Adventure,true);
            yield return WaitScene();
            yield return Snap("greeting");
            Advance(132);
            yield return Snap("story");
            yield return ReviewControls();
            Open(Panel.Journal);
            yield return Snap("map");
            Open(Panel.None);
            stick=Vector2.up;
            Advance(34);
            yield return Snap("walk");
            Jump();
            Advance(18);
            yield return Snap("jump");
            stick=Vector2.zero;
            Advance(77);
            Act("groom");
            Advance(72);
            yield return Snap("wash");
            walk.Save();
            Open(Panel.Pause);
            yield return Snap("pause");
            Open(Panel.None);
            yield return ReviewAdventure();
            yield return ReviewDoors();
            Enter(Place.Class);
            yield return WaitScene();
            yield return Snap("lawn");
            var startView=eye.transform.forward;
            float fixedLens=eye.fieldOfView, maxDolly=0, maxFov=0, maxOrbit=0;
            float fixedDistance=distance;
            int seen=0;
            float lastJump=-2;
            for(int i=0;i<=2760&&!round.Done;i++)
            {
                var d=round.Target-player.position;
                d.y=0;
                if(!round.HasTarget||round.Count>=8)stick=Vector2.zero;
                else if(d.magnitude>1.87f&&(round.Request=="jump"||
                    (round.Request==""&&round.Hint!="Hold that pose…")))
                {
                    stick=Vector2.ClampMagnitude(new Vector2(d.x,d.z),1);
                    running=d.magnitude>3.4f;
                }
                else
                {
                    stick=Vector2.zero;
                    if(round.Request=="jump"&&time-lastJump>1.02f&&motor.Grounded)
                    {Jump();lastJump=time;}
                    else if(!string.IsNullOrEmpty(round.Request)&&round.Request!="jump"&&pose!=round.Request&&motor.Grounded)
                        Act(round.Request);
                }
                Simulate();
                if(!round.Done)
                {
                    UpdateCamera(Tick,false);
                    maxFov=Mathf.Max(maxFov,Mathf.Abs(fixedLens-eye.fieldOfView));
                    maxDolly=Mathf.Max(maxDolly,Mathf.Abs(fixedDistance-distance));
                    if(cameraLift<.001f)maxOrbit=Mathf.Max(maxOrbit,Vector3.Angle(startView,eye.transform.forward));
                }
                if(round.Count>seen)
                {
                    seen=round.Count;
                    Debug.Log("HUMMER_PAIR "+seen+" at "+round.Elapsed);
                    yield return Snap("class-"+seen);
                }
                if(i==31||i==58||i==170||i==267||i==480||i==711)yield return Snap("stride-"+i);
                if(i%15==0)yield return null;
            }
            for(int i=0;i<30&&takingPicture;i++)yield return null;
            Debug.Log($"HUMMER_LANE dolly={maxDolly} angle={maxOrbit} lens={maxFov}");
            if(maxFov>.02f||maxOrbit>.05f||maxDolly>.002f)Debug.LogError("A student moved the camera.");
            yield return Snap("results");
            if(group)File.WriteAllBytes(Path.Combine(folder,"group.png"),group.EncodeToPNG());
            SaveCard();
            for(int i=0;i<3;i++)yield return null;
            yield return Snap("share");
            if(card)File.WriteAllBytes(Path.Combine(folder,"card.png"),card.EncodeToPNG());
            Debug.Log("HUMMER_PLAYED count="+round.Count+" finish="+round.FinishTime+" errors="+runtimeErrors+" signedOff="+(group&&card));
            Application.Quit(runtimeErrors==0&&group&&card&&round.Count==8?0:1);
        }
        IEnumerator WaitScene()
        {
            for(int i=0;i<120&&working;i++)yield return null;
            if(working){Debug.LogError("Scene did not open");Application.Quit(2);yield break;}
            yield return null;
            yield return null;
        }
        // The player should keep the orbit and lens they chose through a
        // full grooming bout or a rapid change of mind on the same spot.
        IEnumerator ReviewControls()
        {
            inputAngle=LookYaw+94; pitch=1.5f; zoom=1.08f;
            UpdateCamera(0,true);
            var start=eye.transform.position;
            var direction=eye.transform.forward;
            float lens=eye.fieldOfView,maxTravel=0,maxAngle=0,maxLens=0;
            foreach(string id in new[]{"sit","groom","loaf","roll","stretch","groom","nap"})
            {
                Act(id);
                int samples=id=="roll"?330:id=="groom"?143:57;
                for(int i=0;i<samples;i++)
                {
                    Advance(1);
                    maxTravel=Mathf.Max(maxTravel,Vector3.Distance(start,eye.transform.position));
                    maxAngle=Mathf.Max(maxAngle,Vector3.Angle(direction,eye.transform.forward));
                    maxLens=Mathf.Max(maxLens,Mathf.Abs(lens-eye.fieldOfView));
                    if(id=="roll"&&i==150)yield return Snap("lounge");
                }
            }
            Debug.Log($"HUMMER_STEADY translation={maxTravel} angle={maxAngle} lens={maxLens}");
            if(maxTravel>.002f||maxAngle>.05f||maxLens>.01f)Debug.LogError("An action moved the camera.");
            CancelPose(); Advance(90);
            touch=true;
            yield return Snap("touch-before");
            var region=jumpPad.width>0?jumpPad:jumpCue;
            if(region.width<=0){Debug.LogError("Missing touch jump control.");yield break;}
            float small=0,large=0;
            foreach(int ticks in new[]{2,25})
            {
                float ground=player.position.y,peak=0;
                if(!BeginJump(16,region.center))Debug.LogError("Missed the jump button.");
                EndJump(17);
                if(!held)Debug.LogError("The steering thumb released the jump.");
                for(int i=0;i<100;i++)
                {
                    if(i==ticks)EndJump(16);
                    Advance(1);
                    peak=Mathf.Max(peak,player.position.y-ground);
                    if(ticks==25&&i==14)yield return Snap("held-gather");
                    if(ticks==25&&i==44)yield return Snap("held-leap");
                    if(ticks==2&&i==18)yield return Snap("tap-hop");
                }
                if(ticks==2)small=peak;else large=peak;
                region=jumpPad.width>0?jumpPad:jumpCue;
            }
            Debug.Log($"HUMMER_PRESS tap={small} held={large}");
            if(small<=0||large<small*2||held||!motor.Grounded)Debug.LogError("Pressed jump lost tap or hold.");
            touch=false;ClearInput();ResetView();UpdateCamera(0,true);
        }
        void Advance(int n)
        {
            for(int i=0;i<n;i++){Simulate();UpdateCamera(Tick,false);}
        }
        IEnumerator Snap(string id)
        {
            if(place==Place.Studio)UpdateCamera(0,true);
            yield return null;
            yield return new WaitForEndOfFrame();
            var img=Read(R(0,0,Screen.width,Screen.height));
            File.WriteAllBytes(Path.Combine(folder,id+".png"),img.EncodeToPNG());Destroy(img);
            Debug.Log("HUMMER_CAPTURE "+id);
        }
    }
}
#endif
