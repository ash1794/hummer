using System;
using System.Collections;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Hummer.Game
{
    // The same actor, inputs and clock drive both existing modes and the portrait room.
    public sealed partial class CampusGame : MonoBehaviour
    {
        enum Place { Home, Class, Adventure, Studio }
        enum Panel { None, Pause, Rules, Settings, Journal, End, Again, License }
        [Serializable] sealed class Move { public string id, label, key; public float duration; }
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
        Place place;
        Panel panel;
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
        Vector2 stick;
        float LookYaw => player.eulerAngles.y;
        float Radians => LookYaw * Mathf.Deg2Rad;

        void Awake()
        {
            Application.targetFrameRate = 60;
            QualitySettings.vSyncCount = 1;
            Input.multiTouchEnabled = true;
            moves=JsonUtility.FromJson<Catalog>(Resources.Load<TextAsset>("CatActions").text).moves;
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
            }
            player.gameObject.SetActive(true);
            hummer.Coat(1);
            Outfit();
        }

        void Outfit()
        {
            int index=walk!=null?walk.Bandana:CampusAdventure.SavedBandana;
            hummer.Scarf(index!=-2,walk!=null?walk.BandanaColor:CampusAdventure.SavedBandanaColor);
        }

        void Release()
        {
            if(UpscaleStatus.Studio==eye)UpscaleStatus.Studio=null;
            Shader.SetGlobalFloat("_HummerStudio",0);
            if(hummer){hummer.FineCoat(false);hummer.ExitPortrait();}
            if (walk!=null) {walk.Save(); walk.Dispose(); walk=null;}
            round?.Dispose(); round=null;
            if(cast){cast.SetActive(false);Destroy(cast);}
            if(room){room.SetActive(false);Destroy(room);}
            if(campus)campus.SetActive(false);
            if(contact)contact.SetActive(false);
            if(studio)studio.SetActive(false);
            if(player)player.gameObject.SetActive(false);
            DiscardPhoto();
            if(group){Destroy(group);group=null;}
            if(card){Destroy(card);card=null;}
            ClearInput();
            pose=toast="";
            awaitingRoom=autoEntered=doorFade=false;
            time=lastMovement=poseTime=rest=delay=toastTime=inactive=sinceDoor=0;
            accumulator=0;
            lastScore=lastFriends=unanswered=0;
            lastCall=-10;
            postcard=photo=attempted=auto=dimmed=false;
            eye.ResetAspect();
            eye.rect=new Rect(0,0,1,1);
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
                }
                else
                {
                    walk=new CampusAdventure(cast.transform,motor.Sight,fresh);
                    // A bare resume keeps the saved mode. Both title choices
                    // restore this same walk and explicitly pick their mode.
                    if(fresh||explore.HasValue)walk.FreeRoam=explore??false;
                    motor.Reset(walk.Spawn,walk.SpawnYaw);
                    lastFriends=walk.Friends;
                    Outfit();
                }
                sound.GameScene("game");
            }
            for(int i=0;i<16;i++)hummer.Pose("",0,0,0,Tick);
            ResetView();
            UpdateCamera(0,true);
            working=false;
            // Skip the loading time when advancing the 45-second round.
            yield return null;
            accumulator=0;
        }

        void Open(Panel next)
        {
            if(working||takingPicture)return;
            if(next==Panel.Pause&&walk!=null)walk.Save();
            panel=next; inactive=0; accumulator=0;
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
        void OnDestroy(){ ReleaseUI(); }
        void Show(string text,float seconds=2.1f){toast=text;toastTime=seconds;}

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
            if(!photo)
            {
                accumulator+=dt;
                while(accumulator+1e-8>=Tick&&!frozen)
                {
                    accumulator-=Tick;
                    Simulate();
                }
            }
            if(round?.Done!=true)UpdateCamera(dt,false);
        }

        void Jump()
        {
            if(!playing||frozen||walk?.Ending==true)return;
            if(!jumpRequested&&motor.Grounded&&motor.Phase!="gather")walk?.JumpPressed();
            jumpRequested=true;
        }

        void Act(string id,bool idle=false)
        {
            if(frozen||place==Place.Home||walk?.Ending==true)return;
            if(playing&&(motor.Jumping||motor.Swimming||motor.Phase=="gather"))return;
            if(id=="jump"){Jump();return;}
            if(!idle&&id=="groom"&&(pose=="groom"||pose=="fullGroom")){CancelPose();rest=0;return;}
            if(pose==id&&!auto&&!idle&&walk?.CarriedPose!=true)
            {
                if(round!=null||id=="roll"||walk?.Request==id)return;
                if(id=="nap"||id=="loaf"||id=="sit"||id=="purr"){CancelPose();return;}
            }
            if(id=="pounce"&&playing)
            {
                if(!motor.Pounce())return;
                walk?.JumpPressed();
                sound.Cue("takeoff");
            }
            if(id=="meow"&&round==null&&!idle)
            {
                // Do not punish a story request or a considered first call.
                bool needed=walk?.Request=="meow";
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
            if(id=="meow"||id=="groom"||id=="roll"||id=="stretch")sound.Cue(id);
            if(id=="purr"&&place==Place.Studio)sound.Cue(id);
        }
        void CancelPose()
        {
            pose="";poseTime=0;auto=false;rest=0;attempted=false;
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
            if(!moving)attempted=false;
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
            else if(!moving&&round==null&&(place==Place.Studio||motor.Grounded)&&(rest+=Tick)>8.7f)Act("sit",true);
        }

        float photoAt=-5;
        void Simulate()
        {
            if(awaitingRoom)return;
            time+=Tick;sinceDoor+=Tick;
            if(place==Place.Studio)
            {
                Poses(false);
                hummer.PortraitTail(view!=0);
                hummer.Pose(pose,poseTime,0,0,Tick);
                sound.Tick(Tick,0,false,"terrace",pose=="purr");
                return;
            }
            Vector2 movement=Vector2.zero;
            bool ending=walk?.Ending==true;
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
                float theta=bearing*Mathf.Deg2Rad;
                Vector2 move=stick;
                if(attempted&&pose!="meow"&&pose!="purr"&&pose!="")move=Vector2.zero;
                float c=Mathf.Cos(theta),s=Mathf.Sin(theta);
                string oldPhase=motor.Phase;
                movement=new Vector2(move.x*c+move.y*s,move.y*c-move.x*s);
                motor.Step(Tick,movement,running);
                if(oldPhase!=motor.Phase&&(motor.Phase=="rise"||motor.Phase=="pull"))sound.Cue(motor.Phase=="rise"?"takeoff":"climb");
                if(motor.Landed)sound.Cue("land");
                if(motor.Caught)sound.Cue("catch");
                if(motor.Splash)sound.Cue("splash");
            }
            var p=player.position;
            string action=auto?"":pose;
            if(round!=null)
            {
                int before=round.Count;
                round.Step(Tick,p,motor.Speed,motor.Moving,motor.Jumping,motor.Landed,action,poseTime);
                if(round.Count>before){photoAt=round.Elapsed;sound.Cue("shutter");}
                if(round.Done){StartCoroutine(FinishRound());return;}
            }
            else
            {
                int wings=walk.Butterflies;
                walk.Yaw=Radians;
                walk.Step(Tick,p,motor.Speed,motor.Moving,motor.Jumping,motor.Landed,motor.Caught,
                    action,poseTime,motor.Missed,motor.Splash);
                if(walk.ScoreEvent!=lastScore){lastScore=walk.ScoreEvent;sound.Cue(walk.ScoreKind=="bank"?"wallet":"coin");}
                if(walk.Butterflies>wings)sound.Cue("butterfly");
                if(lastFriends!=walk.Friends){lastFriends=walk.Friends;sound.Cue("heart");sound.Cue("reply");}
                if(walk.Ending)
                {
                    if(!ending)
                    {
                        ClearInput();CancelPose();
                        player.SetPositionAndRotation(walk.Stage,Quaternion.Euler(0,walk.StageYaw*Mathf.Rad2Deg,0));
                    }
                    pose="nap";poseTime=walk.EndingTime;
                    if(walk.Finished){StartCoroutine(KeepSunset());return;}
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
            hummer.Pose(gesture?pose:phase,gesture?poseTime:motor.MotionAge,motor.Speed,motor.Turn,Tick,movement,running,chair);
            sound.Tick(Tick,motor.Speed,motor.Jumping,motor.InRoom?"terrace":motor.Swimming?"pool":round!=null?"grass":"path",pose=="purr",motor.InRoom);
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
                awaitingRoom=true;
                StartCoroutine(ConfirmRoom(slug,room));
            }
            ResetView(); CancelPose();ClearInput();sinceDoor=delay=0;
            autoEntered=automatic;doorFade=!reduced;
            UpdateCamera(0,true);
        }
    }
}
