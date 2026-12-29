using System;
using System.Collections;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Hummer.Game
{
    // Runtime objects are also built during edit-mode validation. Only
    // generated instances belong here. Imported files use UnloadAsset.
    internal static class RuntimeAssets
    {
        internal static void Remove(UnityEngine.Object value)
        {
            if(!value)return;
            if(Application.isPlaying)UnityEngine.Object.Destroy(value);
            else UnityEngine.Object.DestroyImmediate(value);
        }
    }

    // The same actor, inputs and clock drive both existing modes and the portrait room.
    public sealed partial class CampusGame : MonoBehaviour
    {
        enum Place { Home, Class, Adventure, Studio }
        enum Panel { None, Pause, Rules, Settings, Journal, End, Again, License, Trails }
        [Serializable] sealed class Move
        {
            public string id, label, key;
            public float duration;
            [NonSerialized] public string keyboard, stacked;
        }
        [Serializable] sealed class Catalog { public Move[] moves; }
        const float Tick = 1f/60f;
        const string RecordKey = "campus.class.time", CountKey = "campus.class.count";
        Camera eye;
        Light sun;
        Transform player;
        GameObject campus, room, cast, studio;
        HummerRig hummer;
        CampusMotor motor;
        CampusAdventure walk;
        CampusSound sound;
        ClassRound round;
        Move[] moves;
        Challenge challenge;
        Place place;
        Panel panel;
        PlayStats stats;
        bool playing => place==Place.Class||place==Place.Adventure;
        bool frozen => panel!=Panel.None||working||photo||takingPicture;
        bool working, photo, takingPicture, jumpRequested, held, names;
        bool auto, attempted, dimmed, reduced;
        int lastScore, lastFriends, unanswered;
        string pose="", toast="";
        bool awaitingRoom,autoEntered,doorFade;
        float poseTime, rest, delay, lastCall=-10, inactive, toastTime, sinceDoor;
        float time, lastMovement;
        double accumulator;
        Vector3 priorPoint;
        Quaternion priorHeading;
        bool interpolate;
        public const string CompactLevel="Hummer Compact";
        #if UNITY_WEBGL && !UNITY_EDITOR
        [System.Runtime.InteropServices.DllImport("__Internal")]
        static extern int CampusCompact();
        #endif
        internal static bool CompactRenderer { get; private set; }
        Vector2 stick;
        float LookYaw => player.eulerAngles.y;
        float Radians => LookYaw * Mathf.Deg2Rad;

        void Awake()
        {
            #if UNITY_WEBGL && !UNITY_EDITOR
            // Let requestAnimationFrame pace the canvas. Pointer input and
            // locomotion still enter the simulation at fixed 60 Hz.
            Application.targetFrameRate = -1;
            CompactRenderer=CampusCompact()!=0;
            #else
            Application.targetFrameRate = 60;
            CompactRenderer=Application.isMobilePlatform||SystemInfo.deviceType==DeviceType.Handheld;
            #if HUMMER_REVIEW
            CompactRenderer|=Array.IndexOf(Environment.GetCommandLineArgs(),"-reviewCompact")>=0;
            #endif
            #endif
            // A previous session can leave the compact quality level selected.
            // Restore the project default after switching back to a desktop.
            var levels=QualitySettings.names;
            int compact=Array.IndexOf(levels,CompactLevel);
            int current=QualitySettings.GetQualityLevel();
            if(compact<0)Debug.LogError("Missing compact shadow tier.");
            else if(CompactRenderer&&compact!=current)QualitySettings.SetQualityLevel(compact);
            else if(!CompactRenderer&&compact==current)
            {
                int desktop=Array.IndexOf(levels,Application.platform==RuntimePlatform.WebGLPlayer?"High":"Ultra");
                if(desktop<0)desktop=Array.FindIndex(levels,name=>name!=CompactLevel);
                if(desktop>=0)QualitySettings.SetQualityLevel(desktop);
                else Debug.LogError("Missing desktop shadow tier.");
            }
            #if HUMMER_REVIEW
            // The offline capture drives simulation explicitly. Keep it
            // independent of Metal presentation even on scene re-entry
            // when a locked display stops issuing presentation callbacks.
            QualitySettings.vSyncCount = 0;
            #else
            QualitySettings.vSyncCount = 1;
            #endif
            if(GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset pipeline)
                Debug.Log($"Hummer display compact={CompactRenderer} cascades={pipeline.shadowCascadeCount} atlas={pipeline.mainLightShadowmapResolution} reach={pipeline.shadowDistance}");
            Input.multiTouchEnabled = true;
            challenge=Challenge.Read(Application.absoluteURL);
            PrepareSupport();
            #if UNITY_WEBGL && !UNITY_EDITOR && !HUMMER_REVIEW
            if(!portal)stats=new PlayStats(CampusEvent);
            #endif
            var actions=Resources.Load<TextAsset>("CatActions");
            try { moves=JsonUtility.FromJson<Catalog>(actions.text).moves; }
            finally { Resources.UnloadAsset(actions); }
            foreach(var move in moves)
            {
                move.keyboard=move.key+"   "+move.label;
                move.stacked=move.key+"\n"+move.label;
            }
            reduced=PlayerPrefs.GetInt("campus.reduced",0)==1;
            names=PlayerPrefs.GetInt("campus.names",0)==1;
            CreateCamera();
            sound=gameObject.AddComponent<CampusSound>();
            sound.Muted=PlayerPrefs.GetInt("campus.mute",0)==1;
            sound.GameScene("home");
            PrepareInterface();
            #if HUMMER_REVIEW
            StartCoroutine(ScreenReview());
            #endif
        }

        void EnsureCat()
        {
            if(!player)
            {
                player=new GameObject("Player").transform;
                player.SetParent(transform,false);
                hummer=HummerRig.Spawn(player);
                hummer.Playable=true;
                hummer.UseFittedCharacter();
            }
            player.gameObject.SetActive(true);
            hummer.Interest=Vector3.zero;
            hummer.Coat(1);
            Outfit();
        }

        void Outfit()
        {
            int index=walk!=null?walk.Bandana:CampusAdventure.SavedBandana;
            hummer.Scarf(index!=-2,walk!=null?walk.BandanaColor:CampusAdventure.SavedBandanaColor);
        }

        void ReleasePlay()
        {
            UnloadFilm();
            if(UpscaleStatus.Studio==eye)UpscaleStatus.Studio=null;
            if(sky&&RenderSettings.skybox==sky)Shader.SetGlobalFloat("_HummerStudio",0);
            // Adventure.Dispose banks the current combo and saves before teardown.
            walk?.Dispose(); walk=null;
            round?.Dispose(); round=null;
            if(cast){cast.SetActive(false);Destroy(cast);cast=null;}
            if(room){room.SetActive(false);Destroy(room);room=null;}
            CloseChart();
            DiscardMemories();
        }

        void Release()
        {
            ReleasePlay();
            ResetPresentation();
            if(hummer){hummer.PhoneLook=-1;hummer.FineCoat(false);hummer.ExitPortrait();}
            if(campus)campus.SetActive(false);
            if(contact)contact.SetActive(false);
            if(studio)studio.SetActive(false);
            if(player)player.gameObject.SetActive(false);
            ClearInput();
            pose=toast="";
            awaitingRoom=autoEntered=doorFade=false;
            time=lastMovement=poseTime=rest=delay=toastTime=inactive=sinceDoor=0;
            accumulator=0;
            lastScore=lastFriends=unanswered=0;
            lastCall=-10;
            photoAt=-5;
            photo=attempted=greeting=auto=dimmed=false;
            resumeAt=0;
            eye.ResetAspect();
            eye.rect=new Rect(0,0,1,1);
            sound.LeaveRound();
            sound.SetPaused(false);
        }

        void Enter(Place next,bool fresh=false,bool? explore=null)
        {
            if(working||takingPicture)return;
            working=true;
            panel=Panel.None;
            StartCoroutine(Travel(next,fresh,explore));
        }

        IEnumerator Travel(Place next,bool fresh,bool? explore)
        {
            // Draw the transition once before opening the archive on the main thread.
            if(next!=Place.Home)yield return null;
            Release();
            place=next;
            if(next==Place.Home)
            {
                storyHint=null;
                sound.GameScene("home");
                working=false;
                yield break;
            }
            EnsureCat();
            if(next==Place.Studio)
            {
                Studio();
                sound.GameScene("studio");
            }
            else
            {
                if(!campus)campus=CampusWorld.Load(transform);
                campus.SetActive(true);
                motor=new CampusMotor(player);
                cast=new GameObject("Company");
                cast.transform.SetParent(transform,false);
                if(next==Place.Class)
                {
                    round=new ClassRound(cast.transform,motor.Sight);
                    motor.Reset(ClassRound.Spawn,0);
                    LoadFilm();
                }
                else
                {
                    walk=new CampusAdventure(cast.transform,motor.Sight,fresh);
                    walk.GroundWith(contact);
                    walk.Residents.Replied+=HearResident;
                    walk.Residents.BallHit+=HearBall;
                    // A bare resume keeps the saved mode. Both title choices
                    // restore this same walk and explicitly pick their mode.
                    if(fresh||explore.HasValue)walk.FreeRoam=explore??false;
                    motor.Reset(walk.Spawn,walk.SpawnYaw);
                    walk.OfferRounds();
                    lastFriends=walk.Friends;
                    if(challenge.IsChain)Show(challenge.Invitation,4);
                    Outfit();
                }
                sound.GameScene("game");
            }
            hummer.Settle("",16,Tick);
            ResetView();
            UpdateCamera(0,true);
            stats?.Enter(next==Place.Class ? PlayStats.Class : next==Place.Studio ? PlayStats.Studio :
                walk.FreeRoam ? PlayStats.Free : PlayStats.Story);
            working=false;
            // Skip the loading time when advancing the 45-second round.
            yield return null;
            accumulator=0;
        }

        void Open(Panel next)
        {
            if(working||takingPicture)return;
            if(panel==Panel.Trails && next!=Panel.Trails)walk?.DismissResult();
            if(next==Panel.Pause&&walk!=null)walk.Save();
            if(next==Panel.End)PrepareResult();
            if(next==Panel.Journal)journalCategory=-1;
            else CloseChart();
            panel=next; inactive=0; accumulator=0;
            ResetPresentation();
            ClearInput();
            sound.SetPaused(next!=Panel.None&&next!=Panel.End&&playing);
        }
        void OnApplicationFocus(bool focused)
        {
            if(focused)return;
            ClearInput();
            if(playing&&!frozen&&walk?.Ending!=true)Open(Panel.Pause);
        }
        void OnApplicationPause(bool paused)
        {
            if(paused) {walk?.Save(); OnApplicationFocus(false);}
        }
        void OnApplicationQuit(){ walk?.Save(); PlayerPrefs.Save(); }
        void OnDestroy()
        {
            ReleasePlay();
            if(RenderSettings.skybox==sky)RenderSettings.skybox=null;
            if(RenderSettings.sun==sun)RenderSettings.sun=null;
            // Removing this component can leave the host and its unrelated
            // children alive. Release only the objects created by this game.
            if(sound)Destroy(sound);
            if(eye)Destroy(eye.gameObject);
            if(sun)Destroy(sun.gameObject);
            if(player)Destroy(player.gameObject);
            if(campus)Destroy(campus);
            if(studio)Destroy(studio);
            if(contact)Destroy(contact);
            ReleaseUI();
        }
        void Show(string text,float seconds=2.1f){toast=text;toastTime=seconds;}

        // Keep simulation transforms authoritative for collision, input and
        // saves. Present the last two ticks on a continuous timeline, including
        // refresh rates that don't divide 60. Never blend a doorway or teleport.
        void ResetPresentation()
        {
            interpolate=false;
            if(hummer)hummer.transform.SetLocalPositionAndRotation(Vector3.zero,Quaternion.identity);
        }
        void Update()
        {
            #if HUMMER_REVIEW
            if(inReview)return;
            #endif
            float dt=Mathf.Min(Time.unscaledDeltaTime,.10f);
            toastTime=Mathf.Max(0,toastTime-dt);
            inactive+=dt;
            if(working||takingPicture)return;
            ReadControls();
            if(working||takingPicture||pendingPhoto||place==Place.Home||panel!=Panel.None)return;
            if(!photo)AdvanceFrame(dt);
            if(round?.Done!=true)UpdateCamera(dt,false);
        }

        void AdvanceFrame(float dt)
        {
            accumulator+=dt;
            if(interpolate && accumulator+1e-8>=Tick)ResetPresentation();
            // Never drop collision, scoring or input ticks. Only the last
            // sample can reach the camera before this frame is presented.
            while(accumulator+1e-8>=Tick&&!frozen)
            {
                priorPoint=player.position;
                priorHeading=player.rotation;
                accumulator-=Tick;
                Simulate(commitVisuals:accumulator+1e-8<Tick);
                if(walk?.OutingEnded==true && !frozen)Open(Panel.Trails);
                interpolate=playing&&!awaitingRoom&&!frozen&&walk?.Ending!=true&&
                    (player.position-priorPoint).sqrMagnitude<.30f*.30f;
            }
            if(interpolate)
            {
                float alpha=Mathf.Clamp01((float)(accumulator/Tick));
                hummer.transform.SetPositionAndRotation(
                    Vector3.Lerp(priorPoint,player.position,alpha),
                    Quaternion.Slerp(priorHeading,player.rotation,alpha));
            }
        }

        void Jump()
        {
            if(!playing||frozen||walk?.Ending==true)return;
            if(!jumpRequested&&motor.Grounded&&motor.Phase!="gather")walk?.JumpPressed();
            jumpRequested=true;
        }

        // Holding the stick through a requested pose means "keep going"
        // once the photo or greeting registers. A released stick stays put.
        float resumeAt;
        bool greeting;
        string landingPose="";
        float poseDeadline;
        // During the few frames after releasing a quick tap Hummer may
        // still be crouching. A second thumb is already asking for the
        // pose. It must survive the launch, but never charge the jump.
        bool ReleasedCrouch=>!held&&motor.Phase=="gather";
        // At spawn a motionless game has not sampled visibility yet. Accept
        // the intent on release, including a down/up pair in one frame.
        // The landing still has to grant the exact same student request.
        bool CanQueuePose=>round!=null&&(motor.Jumping||ReleasedCrouch||(!held && jumpRequested))&&
            (round.InReach||!round.Started);
        bool Queued=>landingPose!=""&&time<=poseDeadline;

        void Act(string id,bool idle=false)
        {
            if(frozen||place==Place.Home||walk?.Ending==true)return;
            if(!idle && leafTurnTime>0)
            {
                if(id=="pounce" && stick.sqrMagnitude<.0025f && walk?.LeafClose==true && motor.Grounded)
                {
                    pounceAfterTurn=true;
                    return;
                }
                CancelLeafTurn();
            }
            if(!idle&&CanQueuePose&&id!=""&&id==round.Upcoming)
            {
                // Only buffer the advertised photo pose for this flight.
                // The landing still has to earn that same request.
                landingPose=id;
                poseDeadline=time+1.15f;
                return;
            }
            if(playing&&(motor.Jumping||motor.Swimming||motor.Phase=="gather"))return;
            if(id=="jump"){Jump();return;}
            // A second tap cannot spoil a shot that's already being exposed.
            // Walking or jumping away still interrupts it.
            if(!idle&&round?.Holding==true)return;
            if(!idle&&auto&&id=="sit"&&(pose=="sit"||pose=="fullGroom"))
            {
                walk?.ActionPressed(id);
                if(pose=="fullGroom")poseTime=1.25f;
                pose="sit";auto=false;rest=0;
                return;
            }
            if(!idle&&id=="groom"&&(pose=="groom"||pose=="fullGroom")){CancelPose();rest=0;return;}
            if(pose==id&&!auto&&!idle&&walk?.CarriedPose!=true)
            {
                if(round!=null||id=="roll"||walk?.Request==id)return;
                if(id=="nap"||id=="loaf"||id=="sit"||id=="purr"){CancelPose();return;}
            }
            if(id=="pounce"&&playing)
            {
                if(!motor.Pounce(walk?.LeafAim(player.position,Radians)??Vector2.zero))return;
                walk?.JumpPressed();
                sound.Cue("takeoff");
            }
            if(id=="meow"&&round==null&&!idle)
            {
                // Do not punish a story request or a considered first call.
                bool needed=walk?.Request=="meow" || walk?.CanFlush==true;
                unanswered=time-lastCall<1.9f?unanswered+1:0;
                lastCall=time;
                if(!needed&&unanswered>=2)
                {
                    bool hiss=unanswered>2;
                    if(hiss){sound.Cue("hiss");unanswered=0;}
                    walk?.Declined();
                    return;
                }
            }
            if(!idle)walk?.ActionPressed(id);
            pose=id;poseTime=0;auto=idle;rest=0;
            attempted=stick.sqrMagnitude>.0025f;
            greeting=attempted && walk?.Request==id && id=="purr";
            // A wrong move gets a brief reaction. With the stick held
            // only a requested pose may hold him through the shutter.
            resumeAt=round!=null && attempted && round.Request!=id?time+.22f:0;
            if(id=="meow")sound.Cue(id);
            if(id=="purr"&&place==Place.Studio)sound.Cue(id);
        }
        void CancelPose()
        {
            pose="";poseTime=0;auto=false;rest=0;attempted=greeting=false;resumeAt=0;
        }
        float Duration()
        {
            if(auto)
            {
                switch(pose)
                {
                    case "sit":return 4.33f;
                    case "fullGroom":return 37;
                    case "loaf":return 6.3f;
                    case "nap":return 23.9f;
                }
            }
            foreach(var move in moves) if(move.id==pose)return move.duration<0?float.PositiveInfinity:move.duration;
            return 1;
        }
        void Poses(bool moving)
        {
            if(!moving) { attempted=greeting=false; resumeAt=0; }
            if(moving && attempted && resumeAt>0 && time>=resumeAt)CancelPose();
            if(greeting && walk.Request!="purr" && resumeAt==0)greeting=false;
            if(moving && attempted && round!=null && resumeAt==0 && poseTime>.2f &&
               !round.Holding && round.Request!=pose)CancelPose();
            if(moving&&!attempted&&pose!=""&&pose!="meow"&&pose!="purr"&&pose!="pounce")CancelPose();
            if(moving){rest=0;lastMovement=time;}
            if(pose!="")
            {
                poseTime+=Tick;
                if(poseTime>=Duration())
                {
                    string next=auto?(pose=="sit"?"fullGroom":pose=="fullGroom"?"loaf":pose=="loaf"?"nap":pose=="nap"?"stretch":""):"";
                    CancelPose();
                    if(next!="")Act(next,true);
                }
            }
            else if(!moving&&round?.Started!=true&&(place==Place.Studio||motor.Grounded)&&(rest+=Tick)>(round!=null?3.8f:8.7f))Act("sit",true);
        }

        float photoAt=-5;
        Vector2 lastRun;
        float lastRunAt=-1,runThrough=-1;

        // Release order varies between keyboard scans and between fingers.
        // Preserve a just-released sprint through takeoff only. New steering
        // always wins and a stationary charge stays stationary.
        void KeepTakeoff(string phase,ref Vector2 movement,ref bool sprint,ref float amount)
        {
            if(phase=="gather"&&held&&sprint&&movement.sqrMagnitude>.25f)
            {lastRunAt=time;lastRun=movement;}
            if(movement.sqrMagnitude>.0025f){runThrough=-1;return;}
            if(phase=="gather"&&!held&&motor.PhaseAge>.30f&&time-lastRunAt<=.10f)
                runThrough=time+.22f;
            if(time<runThrough&&(phase=="gather"||phase=="rise"))
            {movement=lastRun;sprint=true;amount=1;}
        }

        void HearResident(Vector3 source,int variant)
        {
            Vector3 offset=source-player.position;
            sound.Answer(variant,Vector3.Dot(eye.transform.right,offset.normalized),offset.magnitude);
        }

        void HearBall(Vector3 source,float strength)
        {
            Vector3 offset=source-player.position;
            float distance=Mathf.InverseLerp(12,3,offset.magnitude);
            sound.Bounce(strength*distance,Vector3.Dot(eye.transform.right,offset.normalized));
        }

        string UnderPaws()
        {
            if (motor.InRoom) return "terrace";
            if (motor.Swimming) return "pool";
            Vector3 p = player.position;
            return AdventureData.Load().Grass(p, motor.BaseHeight(p.x, p.z)) ? "grass" : "path";
        }

        void Simulate(bool commitVisuals=true)
        {
            if(awaitingRoom)return;
            time+=Tick;sinceDoor+=Tick;
            if(place==Place.Studio)
            {
                Poses(false);
                hummer.PortraitTail(view!=0);
                hummer.Pose(pose,poseTime,0,0,Tick,commitVisuals:commitVisuals);
                sound.Wash(hummer.Licking);
                sound.Tick(Tick,0,false,"terrace",pose=="purr");
                return;
            }
            Vector2 movement=Vector2.zero;
            bool ending=walk?.Ending==true;
            bool playInput=stick.sqrMagnitude>.0025f||jumpRequested||(!auto&&pose!=""&&poseTime<=Tick);
            if(!ending)
            {
                bool moving=stick.sqrMagnitude>.0025f;
                if(jumpRequested)
                {
                    if(motor.Grounded)CancelPose();
                    motor.Jump(held);
                    jumpRequested=false;rest=0;
                }
                Poses(moving);
                Vector2 move=stick;
                float runAmount=-1;
                if(steeringFinger>=0)
                {
                    var drive=TouchDrive(Tick);
                    move=drive.throttle*stick.normalized;
                    runAmount=drive.sprint;
                    running=runAmount>.35f;
                }
                if(attempted && pose!="" && pose!="meow" && (pose!="purr" || greeting))move=Vector2.zero;
                float theta=MovementBearing(move)*Mathf.Deg2Rad;
                float c=Mathf.Cos(theta),s=Mathf.Sin(theta);
                string oldPhase=motor.Phase;
                movement=new Vector2(move.x*c+move.y*s,move.y*c-move.x*s);
                bool sprint=running;
                if(walk!=null && motor.Grounded && !jumpRequested && motor.Phase!="gather" && moving)
                {
                    float ease=walk.Approach(movement);
                    if(ease>0)
                    {
                        // Look, shorten the stride, then walk through. No
                        // steering, snap or input release is required to pass.
                        movement*=1-.77f*ease;
                        runAmount=(runAmount<0?(sprint?1:0):runAmount)*(1-ease);
                        sprint=runAmount>.35f;
                    }
                }
                if(leafTurnTime>0)TurnToLeaf(ref movement);
                if(round!=null)KeepTakeoff(oldPhase,ref movement,ref sprint,ref runAmount);
                motor.Step(Tick,movement,sprint,runAmount);
                if(oldPhase!=motor.Phase&&(motor.Phase=="rise"||motor.Phase=="pull"))sound.Cue(motor.Phase=="rise"?"takeoff":"climb");
                if(motor.Landed)sound.Land(UnderPaws());
                if(motor.Caught)sound.Cue("catch");
                if(motor.Splash)sound.Cue("splash");
                else if(motor.Missed)sound.Cue("miss");
            }
            var p=player.position;
            string action=auto?"":pose;
            if(round!=null)
            {
                int before=round.Count;
                round.Step(Tick,p,motor.Speed,motor.Moving||ReleasedCrouch,motor.Jumping,motor.Landed,action,poseTime,commitVisuals);
                stats?.Step(false,playInput,round.Started);
                Shutter(before);
                if(before==0&&round.Count>0)stats?.Event("First Class Photo");
                if(round.Done)stats?.Event("Class Finished",round.Count);
                if(motor.Landed)
                {
                    if(round.TakeOpening())Act("sit");
                    else if(Queued&&round.Request==landingPose)Act(landingPose);
                    landingPose="";
                }
                else if((!motor.Jumping&&!ReleasedCrouch)||time>poseDeadline)landingPose="";
                if(round.Count>before)
                {
                    photoAt=round.Elapsed;
                    if(attempted && !motor.Landed)resumeAt=time+.23f;
                }
                float side=round.RaisedPhone?Vector3.Dot(eye.transform.right,(round.Handset-p).normalized):0;
                sound.Photograph(round,round.Count>before,side);
                if(round.Done){StartCoroutine(FinishRound());return;}
            }
            else
            {
                if(!ending)stats?.Step(walk.FreeRoam,playInput,false);
                int wings=walk.Butterflies;
                walk.Yaw=Radians;
                walk.Step(Tick,p,motor.Speed,motor.Moving,motor.Jumping,motor.Landed,motor.Caught,
                    action,poseTime,motor.Missed,motor.Splash,commitVisuals);
                if(walk.LeafEvent!=LeafChase.Contact.None)
                    sound.Leaf(walk.LeafEvent,Vector3.Dot(eye.transform.right,(walk.LeafPoint-p).normalized));
                if(walk.ScoreEvent!=lastScore){lastScore=walk.ScoreEvent;sound.Cue(walk.ScoreSound);}
                if(walk.Butterflies>wings)sound.Cue("butterfly");
                if(walk.Friends>lastFriends)
                {
                    stats?.Event("Friend Invited",walk.Friends);
                    sound.Cue("heart",.55f);
                    if(attempted && pose!="meow" && pose!="pounce")resumeAt=time+.32f;
                }
                lastFriends=walk.Friends;
                if(walk.Ending)
                {
                    if(!ending)
                    {
                        ClearInput();CancelPose();
                        player.SetPositionAndRotation(walk.Stage,Quaternion.Euler(0,walk.StageYaw*Mathf.Rad2Deg,0));
                    }
                    // Let the last arrival curl up before the shared purr.
                    if(poseTime<2 && walk.EndingTime>=2)sound.Cue("purr",.72f);
                    pose="nap";poseTime=walk.EndingTime;
                    if(walk.Finished){stats?.Event("Sunset Reached");StartCoroutine(KeepSunset());return;}
                }
                if(!ending&&sinceDoor>.7f&&movingThroughDoor())
                {
                    delay+=Tick;
                    if(delay>.24f)Door(true);
                }
                else delay=0;
            }
            string phase=motor.Motion;
            bool gesture=string.IsNullOrEmpty(phase)||walk?.Ending==true;
            var chair=gesture&&(pose=="sit"||pose=="stretch")?motor.ChairSupport():default;
            hummer.Interest=Vector3.zero;
            if(gesture && pose=="" && !ending && walk?.Glance is Vector3 point)
            {
                var ray=point-hummer.FaceCentre;
                if(ray.sqrMagnitude>.05f)hummer.Interest=ray.normalized;
            }
            else if(gesture && pose=="" && motor.Speed<.022f && !ending && !motor.InRoom &&
               (round?.HasTarget==true||walk?.TargetType=="cat"&&walk.HasTarget))
            {
                bool people=round!=null;
                var glance=(people?round.Target:walk.Target)-p;
                float reach=glance.magnitude;
                if(reach<12 && reach>.4f)
                {
                    float moment=Mathf.Repeat(rest,4.7f);
                    float interest=Mathf.SmoothStep(0,1,Mathf.InverseLerp(.2f,.73f,moment))*
                        (1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(1.75f,2.69f,moment)));
                    glance.y+=people?1.88f:-.08f;
                    hummer.Interest=glance.normalized*interest;
                }
            }
            bool sitter=gesture && pose=="sit" && round?.FirstSit==true;
            // Sample ordinary sitting in real time. The photographer waits
            // for the cat. No special motor state or input lock is required.
            hummer.PhoneLook=sitter ? poseTime : -1;
            float age=gesture?(round!=null&&!auto&&!sitter?ClassRound.PoseSample(pose,poseTime):poseTime):motor.MotionAge;
            hummer.Pose(gesture?pose:phase,age,motor.Speed,motor.Turn,Tick,movement,running,chair,commitVisuals || awaitingRoom);
            sound.Wash(hummer.Licking);
            sound.Tick(Tick,motor.Speed,motor.Jumping,motor.Jumping?"":UnderPaws(),pose=="purr",motor.InRoom);
        }

        bool movingThroughDoor()
        {
            if(!motor.Moving||!motor.Grounded)return false;
            if(motor.InRoom)return Vector3.Distance(player.position,motor.RoomExit)<1.4f&&player.forward.z>.65f;
            return walk.DoorSlug!=""&&Vector3.Dot(player.forward,walk.DoorDirection)>.64f;
        }

        IEnumerator ConfirmRoom(string slug,GameObject loaded)
        {
            yield return new WaitForEndOfFrame();
            if(!loaded||loaded!=room||!motor.InRoom)yield break;
            awaitingRoom=false;
            walk.Visit(slug);
        }

        void Door(bool automatic=false,bool tracking=false)
        {
            if(walk==null||motor.Jumping||walk.Ending||awaitingRoom||
                (!tracking&&autoEntered&&sinceDoor<.4f))return;
            if(motor.InRoom)
            {
                motor.ExitRoom();walk.LeaveRoom();
                room.SetActive(false);Destroy(room);campus.SetActive(true);
            }
            else
            {
                string slug=walk.DoorSlug;
                if(string.IsNullOrEmpty(slug))return;
                room=CampusWorld.LoadRoom(transform,slug);
                if(!room)return;
                motor.EnterRoom(slug);
                campus.SetActive(false);
                walk.ShowRoom(slug);
                awaitingRoom=true;
                StartCoroutine(ConfirmRoom(slug,room));
            }
            ResetView(); CancelPose();ClearInput();sinceDoor=delay=0;
            autoEntered=automatic;doorFade=!reduced;
            UpdateCamera(0,true);
        }
    }
}
