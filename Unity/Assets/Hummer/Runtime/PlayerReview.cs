#if HUMMER_REVIEW
using System;
using System.Collections;
using System.IO;
using UnityEngine;

namespace Hummer.Game
{
    // Count actual commits inside the rig and mesh writers. All counters
    // and the stress scene are stripped from production builds.
    internal static class FrameWrites
    {
        internal static int hero, residents, prints, wings, ground;
        internal static void Clear() => hero=residents=prints=wings=ground=0;
    }

    public sealed partial class CampusGame
    {
        // Compiled only into the private validation player, separate preferences and output.
        bool inReview;
        string folder;
        int runtimeErrors;
        IEnumerator ScreenReview()
        {
            if(reviewTeardown)yield break;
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
            if(chart)Debug.LogError("Field journal map loaded before use.");
            LoadNotices();
            string legal=string.Concat(noticePages);
            string target=Application.platform switch {
                RuntimePlatform.OSXPlayer=>"macOS Mono",
                RuntimePlatform.WindowsPlayer=>"Windows Mono",
                RuntimePlatform.WebGLPlayer=>"WebGL IL2CPP",
                _=>throw new InvalidOperationException("Missing player notice test")
            };
            int report=Array.FindIndex(noticePages,p=>p.StartsWith("Unity "+Application.unityVersion+" "+target,StringComparison.Ordinal));
            if(report<1 || !legal.Contains("com.unity.modules.nvidia") ||
               !legal.Contains("AMD FidelityFX Super Resolution 1 (MIT)") || !legal.Contains("THIRD PARTY NOTICES"))
                Debug.LogError("Player credits are incomplete.");
            Debug.Log($"HUMMER_CREDITS {target} pages={noticePages.Length} report={report+1} characters={legal.Length}");
            Open(Panel.License);
            noticePage=Mathf.Max(0,report);
            yield return Snap("player-notices");
            yield return ReviewUI("licenses");
            noticePage=0;
            Open(Panel.None);
            Enter(Place.Studio);
            yield return WaitScene();
            yield return Snap("meet");
            yield return ReviewUI("studio");
            var tier=UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline as UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset;
            if(!tier||tier.shadowCascadeCount!=(CompactRenderer?1:2)||
               tier.mainLightShadowmapResolution!=(CompactRenderer?1024:2048)||
               tier.shadowDistance!=(CompactRenderer?23:54))
                Debug.LogError("Wrong active shadow tier.");
            if(CompactRenderer&&hummer.HasGuardHairs)Debug.LogError("Compact portrait loaded desktop guard hairs.");
            Debug.Log($"HUMMER_TIER compact={CompactRenderer} hair={hummer.HasGuardHairs}");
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
            bool worn=hummer.WearingScarf;
            ToggleStudioCloth();
            if(worn==hummer.WearingScarf||hummer.WearingScarf!=(CampusAdventure.SavedBandana!=-2))
                Debug.LogError("Studio scarf disagrees with the saved outfit.");
            yield return Snap("cloth");
            hummer.Coat(.3f);
            var portraitAssets=PortraitAssets(hummer);
            var studentArchive=Resources.Load<TextAsset>("HummerStudents");
            Enter(Place.Adventure,true,true);
            yield return WaitScene();
            Advance(60);
            if(!walk.LeafClose || !walk.LinedUp)Debug.LogError("The first leaf is out of reach.");
            yield return Snap("leaf");
            yield return ReviewUI("leaf");
            // Reproduce a close X + F from the wrong heading. A dragged
            // camera must cancel the first queue, the second must pin once.
            var forward=walk.LeafPoint-player.position;
            forward.y=0;
            motor.Reset(walk.LeafPoint-forward.normalized*2.13f,Mathf.Atan2(forward.x,forward.z)+1.12f);
            Advance(4);
            FaceGoal();
            Act("pounce");
            if(!pounceAfterTurn || motor.Jumping)Debug.LogError("Pounce ignored the turn.");
            ManualAim();
            if(pounceAfterTurn || motor.Jumping)Debug.LogError("Manual aim kept a queued leap.");
            FaceGoal();
            Act("pounce");
            Advance(72);
            if(walk.PatchPins!=1 || walk.Coins!=5)Debug.LogError("First pounce did not earn exactly one pin.");
            yield return Snap("pin");
            Open(Panel.Trails);
            yield return Snap("trails");
            yield return ReviewUI("trails");
            Open(Panel.None);
            yield return ReviewLawn();
            if(studentArchive)Debug.LogError("Student archive survived after constructing the cast.");
            foreach(var mesh in portraitAssets)if(mesh)Debug.LogError("Kept portrait mesh "+mesh.name);
            Enter(Place.Adventure,true);
            yield return WaitScene();
            yield return Snap("greeting");
            Advance(132);
            yield return Snap("story");
            yield return ReviewUI("adventure");
            yield return ReviewControls();
            Open(Panel.Journal);
            yield return Snap("map");
            if((Width-2*Left>=833)!=(bool)chart)Debug.LogError("Map does not match the open journal.");
            yield return ReviewUI("journal");
            var oldChart=chart;
            Open(Panel.None);
            yield return null;
            if(chart||oldChart)Debug.LogError("Journal retained the map after closing.");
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
            yield return ReviewCards();
            Open(Panel.None);
            yield return ReviewAdventure();
            yield return ReviewTurn();
            ReviewKeyboardTurns();
            yield return ReviewDoors();
            yield return ReviewHighJump(false);
            yield return ReviewHighJump(true);
            yield return ReviewReleaseOrder();
            yield return ReviewShutter();
            yield return ReviewClassKey();
            yield return ReviewStrideShots();
            yield return ReviewCatchUp(Place.Class);
            yield return ReviewCatchUp(Place.Adventure);
            Enter(Place.Class);
            yield return WaitScene();
            yield return Snap("lawn");
            if(!negative||!negative.IsCreated()||!lens)Debug.LogError("Class film failed to open.");
            yield return ReviewUI("class");
            var firstStudent=round.Target;
            Advance(85);
            yield return Snap("lawn-wait");
            if(round.Elapsed!=0||round.Started||round.Count!=0||Vector3.Distance(firstStudent,round.Target)<.4f)
                Debug.LogError("Opening scene must move without charging play time.");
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
                FrameWrites.Clear();
                Simulate();
                if(round.Done && (FrameWrites.hero!=1 || FrameWrites.ground!=1))
                    Debug.LogError("The closing portrait should present one settled pose and one cast.");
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
                if(round.Count>0 && Mathf.Abs(round.Elapsed-photoAt-.25f)<Tick*.5f)
                    yield return Snap("photo-"+round.Count);
                if(i==31||i==58||i==170||i==267||i==480||i==711)yield return Snap("stride-"+i);
                if(i%15==0)yield return null;
            }
            for(int i=0;i<30&&takingPicture;i++)yield return null;
            Debug.Log($"HUMMER_LANE dolly={maxDolly} angle={maxOrbit} lens={maxFov}");
            if(maxFov>.02f||maxOrbit>.05f||maxDolly>.002f)Debug.LogError("A student moved the camera.");
            yield return Snap("results");
            if(!group||group.isReadable)Debug.LogError("Class crop must be a display-only texture.");
            SaveCard();
            for(int i=0;i<3;i++)yield return null;
            yield return Snap("share");
            if(card)File.WriteAllBytes(Path.Combine(folder,"card.png"),card.EncodeToPNG());
            Debug.Log($"HUMMER_RENDER_CALLBACK samples={UpscaleStatus.Samples} peakBytes={UpscaleStatus.MaxBytes}");
            if(UpscaleStatus.Samples<30 || UpscaleStatus.MaxBytes!=0)
                Debug.LogError("Inspect per-camera allocations in stable gameplay.");
            // This coroutine belongs to the game that is about to be destroyed.
            var observer=new GameObject("Resource checks").AddComponent<ResourceReview>();
            observer.StartCoroutine(ReviewTeardown());
        }
        IEnumerator ReviewCatchUp(Place scene)
        {
            // Replay the same half-second at 60, 20 and 10 Hz. Inject
            // deterministic deltas so the six-tick case runs even on fast Macs.
            Vector3 reference=default;
            foreach(int ticks in new[]{1,3,6})
            {
                FrameWrites.Clear();
                Enter(scene,true);
                yield return WaitScene();
                if(FrameWrites.hero!=1)Debug.LogError("Scene entry should present one settled pose.");
                Advance(12);
                walk?.ReviewBurst();
                stick=Vector2.up;
                int frames=30/ticks;
                float start=time;
                int hero=0,ground=0,prints=0,wings=0,others=0;
                bool duplicate=false;
                for(int i=0;i<frames;i++)
                {
                    FrameWrites.Clear();
                    AdvanceFrame(Tick*ticks);
                    hero+=FrameWrites.hero;
                    ground+=FrameWrites.ground;
                    prints+=FrameWrites.prints;
                    wings+=FrameWrites.wings;
                    others+=FrameWrites.residents;
                    duplicate|=FrameWrites.hero!=1 || FrameWrites.ground!=1 ||
                        FrameWrites.prints>1 || FrameWrites.wings>1;
                    yield return null;
                }
                if(ticks==1)reference=player.position;
                float drift=Vector3.Distance(reference,player.position);
                Debug.Log($"HUMMER_CATCHUP {scene} ticks={ticks} frames={frames} sim={time-start:F3} hero={hero} ground={ground} prints={prints} wings={wings} residents={others} drift={drift:F6}");
                if(duplicate || Mathf.Abs(time-start-.5f)>.00001f || drift>.0001f ||
                   (walk!=null && (prints==0 || wings==0 || others!=frames)))
                    Debug.LogError("Catch-up lost gameplay time, diverged or submitted a visual more than once.");
                ClearInput();
            }
        }

        IEnumerator TapWhileSteering(string wanted)
        {
            bool before=touch;
            touch=true;
            int owner=steeringFinger;
            if(owner<0)steeringFinger=17;
            if(round!=null&&motor.Jumping&&wanted=="roll")yield return ReviewUI("touch-landing");
            yield return new WaitForEndOfFrame();
            Rect cue=default;
            for(int i=0;i<padCount;i++)
                if(padTargets[i].command==PadCommand.Move&&padTargets[i].move==wanted)cue=padTargets[i].box;
            if(cue.width<=0||!BeginControl(29,cue.center)||gazeFinger!=-1||steeringFinger!=(owner<0?17:owner))
                Debug.LogError("Second thumb failed to own "+wanted+" during steering.");
            else Debug.Log($"HUMMER_MULTITOUCH {wanted} steer={steeringFinger} flight={motor.Jumping} cue={cue}");
            steeringFinger=owner;touch=before;
        }

        IEnumerator ReviewInsets()
        {
            // Exercise the actual painted controls, including their registered hitboxes.
            bool wasTouch=touch;
            touch=true;
            foreach(float left in new float[]{0,39})
            foreach(float bottom in new float[]{0,53})
            {
                reviewSafeArea=Rect.MinMaxRect(left*Scale,bottom*Scale,Screen.width,Screen.height);
                yield return new WaitForEndOfFrame();
                var painted=new System.Collections.Generic.List<(Rect r,string id)>();
                void CheckPad(Rect box,string name)
                {
                    if(box.width<=0)return;
                    if(box.xMin<left-.1f||box.yMax>Height-bottom+.1f||box.xMax>Width+.1f||box.yMin<0)
                        Debug.LogError($"Unsafe {place} {name} at {box}, left={left} bottom={bottom}");
                    foreach(var other in painted)
                        if(Rect.MinMaxRect(box.x+.1f,box.y+.1f,box.xMax-.1f,box.yMax-.1f).Overlaps(other.r))
                            Debug.LogError($"Overlapping {place} {name} at {box} and {other.id} at {other.r}");
                    painted.Add((box,name));
                }
                CheckPad(jumpPad,"jump pad");
                CheckPad(jumpCue,"jump cue");
                CheckPad(new Rect(Pad.x-PadRadius,Pad.y-PadRadius,2*PadRadius,2*PadRadius),"stick");
                var available=new System.Collections.Generic.HashSet<string>();
                for(int i=0;i<padCount;i++)
                {
                    PadTarget target=padTargets[i];
                    CheckPad(target.box,target.move??target.command.ToString());
                    if(target.command==PadCommand.Move)available.Add(target.move);
                }
                foreach(var action in moves)if(!available.Contains(action.id))
                    Debug.LogError($"Missing direct touch action {action.id} in {place}");
            }
            Debug.Log($"HUMMER_INSETS {place} checked=4");
            touch=wasTouch; reviewSafeArea=null;
            yield return new WaitForEndOfFrame();
        }

        IEnumerator ReviewClassKey()
        {
            // X must resolve the same move as touching the gold button.
            // Check release, gather, and airborne, with W held down.
            foreach(int extra in new[]{0,2,13})
            {
                Enter(Place.Class);
                yield return WaitScene();
                if(extra==0)yield return ReviewInsets();
                if(photoAt>=0)Debug.LogError("Prior shutter survived new round");
                Advance(60);
                stick=Vector2.up;
                BeginJump(Keyboard,default);Advance(3);EndJump(Keyboard);
                if(extra>0)Advance(extra);
                if(!CanQueuePose||round.Upcoming!="sit")Debug.LogError($"Class key setup failed +{extra}");
                UseClassPrompt();
                if(!Queued||pose=="sit"||round.Count!=0)Debug.LogError($"X missed requested landing pose +{extra}");
                for(int tick=0;tick<172&&round.Count==0;tick++)Advance(1);
                if(round.Count!=2||pose!="sit")Debug.LogError($"X did not score on landing +{extra}");
                ClearInput();
            }
            Debug.Log("HUMMER_CLASS_KEY phases=3");
        }

        IEnumerator ReviewShutter()
        {
            // The first landing needs no second tap. A held stick pauses
            // through the shutter and resumes even if W never goes up.
            Enter(Place.Class);
            yield return WaitScene();
            Advance(60);
            stick=Vector2.up;
            BeginJump(Keyboard,default);Advance(3);EndJump(Keyboard);
            if(!CanQueuePose || motor.Jumping)Debug.LogError("Released crouch lost the second thumb.");
            if(Queued)Debug.LogError("Unprompted pose was queued before landing.");
            for(int i=0;i<158&&round.Count==0;i++)Advance(1);
            var shutter=player.position;
            Advance(9);
            bool exposed=round.Count==2 && pose=="sit" && Vector3.Distance(player.position,shutter)<.08f;
            Advance(78);
            float resume=player.position.z-shutter.z;
            if(!exposed||resume<2 || pose=="sit")Debug.LogError("Held forward stuck at the first photo.");
            Debug.Log($"HUMMER_RESUME held={exposed} travel={resume:F2}");
            yield return Snap("past-first-pair");
            ClearInput();
            Enter(Place.Class);
            yield return WaitScene();
            Advance(90);
            for(int pair=0;pair<2;pair++)
            {
                if(pair==1)
                {
                    stick=Vector2.up;running=true;
                    Advance(76);
                    stick=Vector2.zero;running=false;Advance(27);
                }
                BeginJump(Keyboard,default);Advance(7);EndJump(Keyboard);
                Advance(13);
                string wanted=pair==0?"sit":"roll";
                if(!CanQueuePose||round.Upcoming!=wanted)Debug.LogError($"Missing in-flight {wanted}.");
                if(pair==1)yield return TapWhileSteering(wanted);
                if(Queued!=(pair==1)||pose==wanted||round.Count!=pair*2)
                    Debug.LogError("Only a requested pose should queue before landing.");
                if(pair==1)yield return Snap("lounge-queued");
                Advance(30);
                if(pair==1)
                {
                    // Observe the live sensor and the winning pose on distinct
                    // rendered frames. Skipping to the score can mask a stale
                    // first portrait or a lens following the departing cat.
                    yield return Snap("lounge-exposure");
                    if(!Framing || !liveFrame || round.Count!=2)Debug.LogError("Missing Lounge preview.");
                    var tip=lens.WorldToViewportPoint(hummer.FaceCentre+Vector3.up*.15f);
                    if(tip.z<0 || tip.y>.98f)Debug.LogError("Lounge cut off the upright ears.");
                    for(int t=0;t<63 && round.Count==2;t++)Advance(1);
                    yield return Snap("lounge-print");
                    if(Framing || liveFrame || !closePrint || caption!="Lounge  +2")
                        Debug.LogError("Lounge did not freeze at the shutter.");
                    var head=lens.WorldToViewportPoint(hummer.FaceCentre);
                    var paw=lens.WorldToViewportPoint((hummer.PawPoint(2)+hummer.PawPoint(3))*.5f);
                    Debug.Log($"HUMMER_LOUNGE face={head} paw={paw} height={lens.transform.position.y-player.position.y:F2}");
                    if(hummer.FaceCentre.y-player.position.y>.112f)
                        Debug.LogError("Lounge fired before the cheek settled.");
                    if(head.z<=0 || paw.z<=0 || head.x>.81f || paw.x<.13f || head.x-paw.x<.30f ||
                        head.y<.25f || head.y>.72f || paw.y<.15f || paw.y>.75f || lens.transform.position.y-player.position.y>.35f)
                        Debug.LogError("Lounge lost the cheek or forepaws.");
                    Advance(14);
                    yield return Snap("lounge-held");
                }
                else Advance(126);
                Debug.Log($"HUMMER_BUFFER {pair} score={round.Count}");
                if(round.Count!=pair*2+2)Debug.LogError("Pose pressed 333 ms after jump was dropped.");
            }
        }

        IEnumerator ReviewStrideShots()
        {
            Enter(Place.Class);
            yield return WaitScene();
            Advance(46);
            // An early sit, without the jump, must not pin a held stick.
            stick=Vector2.up;
            Act("sit");Advance(90);
            float travelled=player.position.z-ClassRound.Spawn.z;
            Debug.Log($"HUMMER_EARLY input=sit travel={travelled:F2} pose={pose}");
            if(travelled<1.6f || round.Count!=0)
                Debug.LogError("An unasked pose pinned the runner or awarded a photo.");
            ClearInput();
            Enter(Place.Class);
            yield return WaitScene();
            Advance(60);
            BeginJump(Keyboard,default);Advance(3);EndJump(Keyboard);
            // No second key. Look for the live negative before the credit.
            Advance(86);
            if(!Framing||!round.Holding||round.Count!=0||pose!="sit")
                Debug.LogError("One jump must start the first sit before awarding the picture.");
            yield return null;
            yield return Snap("phone-wait");
            if(!liveFrame)Debug.LogError("Missing live view before the first print.");
            for(int i=0;i<90&&round.Count<2;i++)Advance(1);
            if(round.Count!=2)Debug.LogError("A standing jump did not resolve to both photos.");
            // Check the animated skeleton at the scoring tick, before the
            // presentation delay. A correct score once printed a standing cat.
            float hips=hummer.Joint(hummer.TailBase).position.y-player.position.y;
            Debug.Log($"HUMMER_SITTER tail={hips:F3} eyes={hummer.FaceCentre.y-player.position.y:F3}");
            if(hips<.025f || hips>.135f)Debug.LogError("Sit was credited before the hips settled.");
            yield return null;
            Advance(14);
            if(!negative||!negative.IsCreated()||caption!="Sit  +2")
                Debug.LogError("The first pair did not print the seated exposure.");
            yield return Snap("first-print");
            Advance(14);
            foreach(int i in new[]{1,2,3})
            {
                int score=round.Count;
                stick=Vector2.up;running=true;
                int ticks=0;
                while(ticks++<140 && round.Target.z-player.position.z>6.15f)Advance(1);
                float distance=round.Target.z-player.position.z;
                BeginJump(Keyboard,default);
                Advance(22);EndJump(Keyboard);
                float apex=0,far=0;
                int step=0;
                do
                {
                    Advance(1);
                    if(round.ExposeApex)yield return Snap("apex-"+i);
                    if(player.position.y>apex)
                    {
                        apex=player.position.y;
                        far=AdventureData.Distance(player.position,round.Target);
                    }
                } while(!motor.Landed && ++step<60);
                Debug.Log($"HUMMER_FLY pair={i+1} score={round.Count} from={distance:F1} apex={apex:F2} gap={far:F2} pose={round.Request}");
                if(i==1 && round.Count!=4)Debug.LogError("The first flying shot split a pair.");
                if(round.Count<=score)
                {
                    // A shot offered on landing may not be converted into a
                    // second free flight by tapping jump again.
                    if(i==1 || round.Request=="")Debug.LogError("The lane lost a pending pose.");
                    break;
                }
                yield return null;
                Advance(9);
                yield return Snap("fly-"+i);
            }
            ClearInput();
        }

        IEnumerator ReviewReleaseOrder()
        {
            // Releasing the thumb or W slightly before the jump button should
            // preserve a sprint. Waiting in a planted crouch must not.
            foreach(int lead in new[]{0,2,12})
            {
                Enter(Place.Class);
                yield return WaitScene();
                stick=Vector2.up;running=true;
                Advance(17);
                BeginJump(Keyboard,default);
                Advance(32-lead);
                stick=Vector2.zero;running=false;
                Advance(lead);
                var origin=player.position;
                if(motor.Phase!="gather")Debug.LogError("Sprint launched before jump release.");
                EndJump(Keyboard);
                bool landed=false;
                for(int i=0;i<100&&!landed;i++){Advance(1);landed=motor.Landed;}
                float gap=AdventureData.Distance(origin,player.position);
                Debug.Log($"HUMMER_RELEASE lead={lead} distance={gap:F2} landed={landed}");
                if(!landed||(lead<6?gap<=3.6f:gap>.08f))Debug.LogError("Incorrect sprint carry on release.");
            }
        }
        IEnumerator WaitScene()
        {
            for(int i=0;i<120&&working;i++)yield return null;
            if(working){Debug.LogError("Scene did not open");Application.Quit(2);yield break;}
            yield return null;
            yield return null;
        }
        IEnumerator ReviewTurn()
        {
            Enter(Place.Adventure,true,false);
            yield return WaitScene();
            Advance(40);
            var head=hummer.Joint(3);
            var root=hummer.Joint(hummer.TailBase);
            var end=hummer.Joint(hummer.TailBase+28);
            var nose=head.rotation;
            var start=player.rotation;
            Vector3 HipAxis() => hummer.Joint(14).position-hummer.Joint(28).position;
            var hip=HipAxis();
            const float aim=150;
            // Exercise a 150-degree reversal from the actual spawn bearing.
            float goal=(player.eulerAngles.y+aim)*Mathf.Deg2Rad;
            var drive=new Vector2(Mathf.Sin(goal),Mathf.Cos(goal));
            float peak=0,lead=0,lateError=0,lag=0;
            var old=end.position;
            for(int i=0;i<=66;i++)
            {
                if(i>0)
                {
                    float a=bearing*Mathf.Deg2Rad,c=Mathf.Cos(a),s=Mathf.Sin(a);
                    stick=new Vector2(drive.x*c-drive.y*s,drive.x*s+drive.y*c);
                    Advance(1);
                }
                peak=Mathf.Max(peak,Vector3.Distance(old,end.position));
                if(i==8)
                {
                    float centre=Quaternion.Angle(start,player.rotation);
                    lead=Quaternion.Angle(nose,head.rotation)-centre;
                    lag=centre-Vector3.Angle(hip,HipAxis());
                }
                if(i==26)lateError=Mathf.Abs(Quaternion.Angle(nose,head.rotation)-aim);
                old=end.position;
                if(i==0||i==4||i==8||i==12||i==16||i==20||i==26||i==37||i==66)
                {
                    float tilt=90-Vector3.Angle(end.position-root.position,Vector3.up);
                    Debug.Log($"HUMMER_TURN {i} head={Quaternion.Angle(nose,head.rotation):F1} chest={Quaternion.Angle(start,player.rotation):F1} hips={Vector3.Angle(hip,HipAxis()):F1} lift={tilt:F1} peak={peak:F3}");
                    if(i==0||i==8||i==16||i==26||i==37)yield return Snap("turn-"+i);
                }
            }
            if(lead<12 || lag<3 || lateError>15 || peak>.115f)
                Debug.LogError($"Turn lost lead or follow-through. lead={lead} lag={lag} late={lateError} peak={peak}");
            ClearInput();
        }

        void ReviewKeyboardTurns()
        {
            var field=AdventureData.Load().field.at;
            foreach(int forward in new[]{1,0})
            foreach(int side in new[]{-1,1})
            {
                ClearInput();
                walk.FreeRoam=side>0;
                motor.Reset(field,-.1f);
                ResetView();UpdateCamera(0,true);
                float start=heading,goal=start+side*(forward>0?45:90),peak=0;
                KeyboardMove(side,forward);
                Advance(forward>0?7:16);
                if(!motor.Moving||Mathf.Abs(Mathf.DeltaAngle(start,heading))>.01f)
                    Debug.LogError("A short sidestep should move Hummer without turning the camera.");
                var from=player.position;
                for(int tick=0;tick<132;tick++)
                {
                    KeyboardMove(side,forward);
                    float before=heading;
                    Advance(1);
                    peak=Mathf.Max(peak,Mathf.Abs(Mathf.DeltaAngle(before,heading)));
                    if(tick==64)from=player.position;
                }
                float course=AdventureData.Bearing(from,player.position)*Mathf.Rad2Deg;
                float error=Mathf.Abs(Mathf.DeltaAngle(goal,heading));
                KeyboardMove(0,0);Advance(32);
                Debug.Log($"HUMMER_KEY_TURN side={side} forward={forward} goal={goal:F1} course={course:F1} error={error:F2} peak={peak:F2}");
                if(peak>1.6f||error>1||Mathf.Abs(Mathf.DeltaAngle(goal,course))>2||
                    Mathf.Abs(Mathf.DeltaAngle(goal,heading))>1||motor.Moving)
                    Debug.LogError("Keyboard follow lost the course, snapped or kept steering after release.");
            }
            KeyboardMove(-1,1);Advance(22);
            Orbit(new Vector2(72,0));
            float aimed=inputAngle;
            Advance(90);
            KeyboardMove(1,-1);Advance(36);
            if(Mathf.Abs(Mathf.DeltaAngle(aimed,heading))>.1f)
                Debug.LogError("Manual aim was overridden during travel or backing up.");
            ClearInput();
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
            yield return ReviewUI("touch-adventure");
            var region=jumpPad.width>0?jumpPad:jumpCue;
            if(region.width<=0){Debug.LogError("Missing touch jump control.");yield break;}
            float small=0,large=0;
            foreach(int ticks in new[]{2,60})
            {
                float ground=player.position.y,peak=0;
                if(!BeginJump(16,region.center))Debug.LogError("Missed the jump button.");
                EndJump(17);
                if(!held)Debug.LogError("The steering thumb released the jump.");
                for(int i=0;i<ticks+96;i++)
                {
                    if(i==ticks)EndJump(16);
                    Advance(1);
                    peak=Mathf.Max(peak,player.position.y-ground);
                    if(i<ticks && (!motor.Grounded || motor.Phase!="gather" || peak>.002f))
                        Debug.LogError("The jump fired before its owner released it.");
                    if(ticks==60 && (i==12 || i==56))
                    {
                        float pad(int j)
                        {
                            var paw=hummer.Joint(j);
                            return paw.TransformPoint(Vector3.forward*.086f).y-player.position.y;
                        }
                        Debug.Log($"HUMMER_LOAD {i} support={pad(27):F4},{pad(41):F4},{pad(55):F4},{pad(69):F4}");
                        if(i==56)yield return Snap("held-gather");
                    }
                    if(ticks==60&&i==84)yield return Snap("held-leap");
                    if(ticks==60&&i==88)
                    {
                        var at=eye.WorldToViewportPoint(contact.transform.position);
                        var ears=eye.WorldToViewportPoint(hummer.EarLine);
                        Debug.Log($"HUMMER_APEX locator={at} ears={ears} height={peak}");
                        if(ears.y>.964f||ears.y<.16f)Debug.LogError("Ears outside the play area.");
                        if(at.z<=0||at.y<.096f||at.y>.94f)Debug.LogError("Landing shadow outside the play area.");
                        yield return Snap("held-apex");
                    }
                    if(ticks==2&&i==18)yield return Snap("tap-hop");
                }
                if(ticks==2)small=peak;else large=peak;
                region=jumpPad.width>0?jumpPad:jumpCue;
            }
            Debug.Log($"HUMMER_PRESS tap={small} held={large}");
            if(small<=0||large<small*2||held||!motor.Grounded)Debug.LogError("Pressed jump lost tap or hold.");
            BeginJump(16,region.center);Advance(34);ClearInput();Advance(12);
            if(!motor.Grounded||motor.Phase=="gather")Debug.LogError("A cancelled charge launched.");
            touch=false;ClearInput();ResetView();UpdateCamera(0,true);
        }
        // Exercise the two actual starting views. The profile rig test also
        // covers an orbit, but that cannot certify a rear-facing HUD.
        IEnumerator ReviewHighJump(bool late)
        {
            string name=late?"lane":"story";
            if(late)Enter(Place.Class);else Enter(Place.Adventure,true,false);
            yield return WaitScene();
            ClearInput();
            touch=false;
            Advance(30);
            if(!BeginJump(Keyboard,default))Debug.LogError("Space did not charge");
            Advance(138);
            if(!motor.Grounded||motor.Phase!="gather")Debug.LogError("Space launched before release");
            EndJump(Keyboard);
            float floor=1,top=0;
            int high=0;
            for(int tick=1;tick<=82;tick++)
            {
                Advance(1);
                var ground=eye.WorldToViewportPoint(contact.transform.position);
                var ear=eye.WorldToViewportPoint(hummer.EarLine);
                if(player.position.y-contact.transform.position.y>1.55f)
                {
                    floor=Mathf.Min(floor,ground.y);
                    top=Mathf.Max(top,ear.y);
                    high++;
                    if(!contact.activeSelf||ground.z<=0||ear.z<=0)
                        Debug.LogError("Missing contact or subject behind camera");
                }
                if(tick==28)
                {
                    Debug.Log($"HUMMER_CONTACT {name} x={ground.x:F4} y={ground.y:F4}");
                    yield return Snap(name+"-apex");
                    contact.SetActive(false);
                    yield return Snap(name+"-reference");
                    contact.SetActive(true);
                }
            }
            Debug.Log($"HUMMER_LEAP {name} high={high} floor={floor:F3} top={top:F3}");
            if(high<4||floor<.144f||top>.96f)Debug.LogError("Check high leap framing for "+name);
            ClearInput();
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
