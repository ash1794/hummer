using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        int steeringFinger=-1, gazeFinger=-1;
        const int NoPress=-3, Keyboard=-2, Mouse=-1;
        int jumpOwner=NoPress;
        Rect jumpCue, jumpPad, goalCue, goalHeader;

        enum PadCommand { Move, Choose, Menu, Door }
        struct PadTarget { public Rect box; public PadCommand command; public string move; }
        PadTarget[] padTargets;
        int padCount;

        void TakeCommand(PadCommand command,string move)
        {
            switch(command)
            {
                case PadCommand.Door: Door();break;
                case PadCommand.Menu: expanded=!expanded;break;
                case PadCommand.Choose: expanded=false;Act(move);break;
                default: Act(move);break;
            }
        }

        // Match the last painted control before giving the pointer to the
        // stick or camera. A button never acquires a drag or a release action.
        bool BeginControl(int id,Vector2 point)
        {
            if(!playing||frozen||walk?.Ending==true)return false;
            for(int i=padCount-1;i>=0;i--)
            {
                var target=padTargets[i];
                if(!target.box.Contains(point))continue;
                sound.Cue("hover");
                inactive=0;
                TakeCommand(target.command,target.move);
                return true;
            }
            return BeginJump(id,point)||TurnTouch(id,point);
        }

        bool TurnTouch(int id,Vector2 point)
        {
            // GUI.Button receives the primary pointer. A second thumb
            // must also be able to turn without releasing the running stick.
            bool second=steeringFinger>=0 && steeringFinger!=id;
            if(!goalCue.Contains(point) && !(second && goalHeader.Contains(point)))return false;
            FaceGoal();
            return true;
        }

        // A touch keeps ownership while the cue changes to a pose or a ledge
        // grip. Other fingers can keep steering and aiming independently.
        bool BeginJump(int id,Vector2 point)
        {
            if(!playing||photo||frozen||walk?.Ending==true)return false;
            if(id!=Keyboard&&!jumpCue.Contains(point)&&!jumpPad.Contains(point))return false;
            if(jumpOwner==NoPress)
            {
                jumpOwner=id;
                held=true;
                inactive=0;
                Jump();
            }
            return true;
        }
        void CancelPress(int id)
        {
            if(id!=jumpOwner)return;
            jumpOwner=NoPress;
            jumpRequested=held=false;
            motor?.CancelJump();
        }
        void EndJump(int id)
        {
            if(id!=jumpOwner)return;
            jumpOwner=NoPress;
            held=false;
            motor?.ReleaseJump();
        }
        Vector2 stickCenter, lastPointer, gazePoint;
        float thumbReach, driveTime, extendedTime, strideBlend, trot;
        // Stick displacement is measured before clamping the thumb graphic.
        // A gentle push walks, the rim trots, a sustained push beyond it runs.
        internal struct TouchStride
        {
            internal float throttle, sprint;
        }
        TouchStride TouchDrive(float dt)
        {
            bool pressing=steeringFinger>=0 && stick.sqrMagnitude>.0025f;
            if(!pressing)
            {
                driveTime=extendedTime=strideBlend=trot=0;
                return default;
            }
            driveTime+=dt;
            extendedTime=thumbReach>1.24f?extendedTime+dt:0;
            float rise=Mathf.SmoothStep(.15f,1,Mathf.Clamp01(driveTime/.64f));
            float demand=Mathf.SmoothStep(0,1,Mathf.InverseLerp(.13f,1.24f,thumbReach));
            float target=Mathf.Min(rise, .10f+.90f*demand);
            trot=Mathf.MoveTowards(trot,target,dt*(target>=trot?3.25f:6));
            // Sustaining a push at the left screen edge must also reach full speed.
            float effort=Mathf.Max(Mathf.InverseLerp(1.24f,2.28f,thumbReach),
                                   Mathf.InverseLerp(.7f,1.65f,extendedTime));
            float run=Mathf.SmoothStep(0,1,effort)*Mathf.SmoothStep(0,1,Mathf.InverseLerp(.64f,1.91f,driveTime));
            strideBlend=Mathf.MoveTowards(strideBlend,run,dt*(run>=strideBlend?1.35f:4.2f));
            return new TouchStride { throttle=trot, sprint=strideBlend };
        }
        void StopSteering()
        {
            steeringFinger=-1;
            stick=Vector2.zero;
            keyTurn=0;
            followKeys=false;
            manualOffset=0;
            running=false;
            thumbReach=driveTime=extendedTime=strideBlend=trot=0;
        }
        bool running, dragging, touch, expanded, showPads;
        const int PointerPad=int.MaxValue;
        void Deflect(Vector2 screen)
        {
            var offset=screen-stickCenter;
            thumbReach=offset.magnitude/PadRadius;
            float amount=Mathf.InverseLerp(.13f,1,thumbReach);
            stick=Vector2.Scale(offset.normalized,new Vector2(1,-1))*amount;
        }
        float PadRadius=>Mathf.Min(57,Height*.115f);
        // Keep the zero-inset layout on the Web canvas, where CSS already
        // takes the safe area out of the viewport.
        float PadFloor=>Height-(Bottom-17);
        Vector2 Pad=>new Vector2(Left+18+PadRadius,PadFloor-PadRadius-31);

        int keyTurn;
        float keyBearing,turnAt,manualUntil,manualOffset;
        bool followKeys;
        void KeyboardMove(int across,int forward)
        {
            stick=Vector2.ClampMagnitude(new Vector2(across,forward),1);
            // Keep the class lane steady. Backing away never turns the view.
            int turn=walk==null||forward<0?0:across*(forward>0?45:90);
            if(turn==keyTurn)return;
            keyTurn=turn;
            keyBearing=bearing;
            manualOffset=0;
            followKeys=turn!=0&&!dragging&&time>=manualUntil;
            turnAt=time+(forward>0?.15f:.38f);
        }
        void ManualAim()
        {
            CancelLeafTurn();
            if(walk==null||photo)return;
            manualUntil=time+1.2f;
            // Hand steering back to the mouse without changing course on
            // the first pixel of a drag. This chord stays under manual control.
            if(followKeys)manualOffset=Mathf.DeltaAngle(bearing,keyBearing);
            followKeys=false;
        }
        float MovementBearing(Vector2 move)
        {
            if(steeringFinger>=0)return bearing;
            if(!followKeys)return bearing+manualOffset;
            // Move immediately along the original world direction. Feeding
            // the turning camera back into this vector would trace a circle.
            if(time>turnAt&&move.sqrMagnitude>.0025f&&motor.Moving&&!motor.Hanging)
                inputAngle=Mathf.MoveTowardsAngle(inputAngle,keyBearing+keyTurn,Tick*(reduced?60:88));
            return keyBearing;
        }

        void ClearInput()
        {
            StopSteering();
            CancelLeafTurn();
            dragging=jumpRequested=held=expanded=false;
            lastRunAt=runThrough=-1;
            landingPose="";
            steeringFinger=gazeFinger=-1;
            jumpOwner=NoPress;
            padCount=0;
            jumpCue=jumpPad=goalCue=goalHeader=default;
            motor?.CancelJump();
        }
        void Back()
        {
            if(pendingPhoto){DiscardPhoto();return;}
            if(postcard){CloseCard();return;}
            if(panel!=Panel.None)
            {
                if(panel==Panel.End)ContinueAfter();
                else if(panel==Panel.License)Open(Panel.Settings);
                else if(panel==Panel.Again)Open(Panel.Pause);
                else if(panel==Panel.Pause||panel==Panel.Journal||panel==Panel.Trails||!playing)Open(Panel.None);
                else Open(Panel.Pause);
            }
            else if(photo)ShowPhoto(false);
            else if(expanded)expanded=false;
            else if(playing&&!touch&&round==null&&names)ToggleNames();
            else if(playing)
            {
                if(walk?.Ending!=true)Open(Panel.Pause);
            }
            else if(place==Place.Studio)Enter(Place.Home);
        }

        void FaceGoal()
        {
            ManualAim();
            // The route may turn around a building before reaching the goal.
            var p=player.position;
            manualOffset=0;
            // A deliberate request must use this position, even when the
            // last footprint update was on the other side of a tight corner.
            var target=round?.HasTarget==true?round.Target:motor.InRoom?motor.RoomExit:
                walk!=null && (walk.Guiding||walk.LeafClose)?walk.FreshTurn():p;
            pitch=0;
            inputAngle=AdventureData.Distance(p,target)>.01f?AdventureData.Bearing(p,target)*Mathf.Rad2Deg:LookYaw;
            if(walk?.LeafClose==true && !walk.LeafPinned && motor.Grounded &&
               !frozen && !photo && stick.sqrMagnitude<.0025f)
            {
                // One deliberate head turn takes a short step with the same
                // footwork as walking. It never tracks a moving target for you.
                leafTurnTime=.57f;
                CancelPose();
            }
        }

        float leafTurnTime;
        bool pounceAfterTurn;
        void CancelLeafTurn()
        {
            leafTurnTime=0;
            pounceAfterTurn=false;
        }
        void TurnToLeaf(ref Vector2 movement)
        {
            if(leafTurnTime<=0)return;
            if(walk?.LeafClose!=true || !motor.Grounded || motor.Phase=="gather" ||
                stick.sqrMagnitude>.0025f || photo || pose!="" || walk.LeafPinned)
            {
                CancelLeafTurn();
                return;
            }
            // X then F can arrive within a single frame. Let the feet finish
            // this turn first. No homing, no second launch and no stale input.
            leafTurnTime-=Tick;
            if(leafTurnTime<=0 || Mathf.Abs(Mathf.DeltaAngle(LookYaw,inputAngle))<3.6f)
            {
                bool launch=pounceAfterTurn;
                CancelLeafTurn();
                if(launch)Act("pounce");
                return;
            }
            movement=LeafChase.Head(inputAngle*Mathf.Deg2Rad)*.27f;
        }

        // Resolve the context once. A bandana change and a door transition
        // must never both consume the same press.
        void AdventureShortcut(KeyCode key)
        {
            if(key==KeyCode.X){delay=0;FaceGoal();return;}
            if(motor.InRoom||walk.DoorSlug!=""||key==KeyCode.Return){Door();return;}
            if(key==KeyCode.B)
            {
                walk.CycleBandana();
                Outfit();
                Show(walk.BandanaName==""?"No bandana":walk.BandanaName);
            }
        }

        // Feed X and the gold prompt from the same current action, including
        // the frame where Jump was released but flight hasn't started.
        string ClassPrompt=>CanQueuePose?round.Upcoming:round.Request;
        void UseClassPrompt()
        {
            if(round!=null)Act(ClassPrompt);
        }

        void ReadControls()
        {
            bool down(KeyCode key)=>Input.GetKeyDown(key);
            if(down(KeyCode.Escape)){Back();return;}
            if(Input.touchCount>0)touch=true;
            if(postcard||pendingPhoto)return;
            if(down(KeyCode.K))ToggleAudio();
            if(!portal&&down(KeyCode.F11))Screen.fullScreen=!Screen.fullScreen;
            if(panel!=Panel.None)
            {
                if(down(KeyCode.N)&&panel==Panel.Trails){Open(Panel.None);return;}
                if((down(KeyCode.M)&&panel==Panel.Journal)||(panel==Panel.Pause&&(down(KeyCode.Pause)||down(KeyCode.Tab)))){Open(Panel.None);return;}
                if(down(KeyCode.Return)||down(KeyCode.KeypadEnter))
                {
                    if(panel==Panel.End)ContinueAfter();
                    else if(panel==Panel.Pause)Open(Panel.None);
                }
                return;
            }
            if(place==Place.Home)
            {
                if(down(KeyCode.Return)||down(KeyCode.KeypadEnter)||down(KeyCode.Space))
                {
                    if(ClassFirst)Enter(Place.Class);
                    else Enter(Place.Adventure,explore:false);
                }
                else if(down(KeyCode.T))Enter(Place.Class);
                else if(down(KeyCode.A))Enter(Place.Adventure,explore:false);
                else if(down(KeyCode.O))Enter(Place.Adventure,explore:true);
                else if(down(KeyCode.H))Enter(Place.Studio);
                else if(down(KeyCode.Slash)||down(KeyCode.Question))Open(Panel.Rules);
                return;
            }
            if(walk?.Ending==true)return;
            if(!photo&&playing&&(down(KeyCode.Pause)||down(KeyCode.Tab))){Open(Panel.Pause);return;}
            if(walk!=null&&down(KeyCode.V)){ShowPhoto(!photo);return;}
            if(walk!=null&&!photo)
            {
                if(down(KeyCode.N)&&walk.FreeRoam&&!motor.InRoom){Open(Panel.Trails);return;}
                if(down(KeyCode.M)){Open(Panel.Journal);return;}
                if(down(KeyCode.O)){walk.FreeRoam=!walk.FreeRoam;return;}
                if(down(KeyCode.B)){AdventureShortcut(KeyCode.B);return;}
                if(down(KeyCode.Return)){AdventureShortcut(KeyCode.Return);return;}
                if(down(KeyCode.X))AdventureShortcut(KeyCode.X);
            }
            if(photo)
            {
                if(down(KeyCode.Alpha1))FacePhoto();
                if(down(KeyCode.Alpha2))dimmed=!dimmed;
                if(down(KeyCode.Space))CapturePhoto();
            }
            else if(place==Place.Studio)
            {
                for(int i=0;i<3;i++)if(down(KeyCode.Alpha1+i))FramePortrait(i);
                if(down(KeyCode.B))ToggleStudioCloth();
            }
            else if(playing)
            {
                if(down(KeyCode.Q))ToggleNames();
                if(down(KeyCode.Space))BeginJump(Keyboard,default);
                if(Input.GetKeyUp(KeyCode.Space))EndJump(Keyboard);
                if(down(KeyCode.X))UseClassPrompt();
            }
            if(!photo)
                foreach(var move in moves)if(down(KeyCode.A+(move.key[0]-'A')))Act(move.id);

            if(jumpOwner==Mouse&&!Input.GetMouseButton(0))EndJump(Mouse);
            if(Input.touchCount>0)
            {
                bool owned=false, steering=false, aiming=false;
                for(int i=0;i<Input.touchCount;i++)
                {
                    var tap=Input.GetTouch(i);
                    var screen=new Vector2(tap.position.x,Screen.height-tap.position.y)/Scale;
                    int id=tap.fingerId;
                    if(id==jumpOwner)owned=true;
                    if(tap.phase==TouchPhase.Began)
                    {
                        if(BeginControl(id,screen)){owned|=id==jumpOwner;continue;}
                        if(steeringFinger<0&&playing&&!photo&&(screen.x<Width*.43f||Vector2.Distance(screen,Pad)<=PadRadius)&&screen.y>Height*.48f)
                        {
                            steeringFinger=id;
                            stickCenter=screen;
                        }
                        else if(gazeFinger<0&&screen.y>90&&screen.y<PadFloor-105){gazeFinger=id;gazePoint=tap.position;}
                    }
                    if(tap.phase==TouchPhase.Canceled||tap.phase==TouchPhase.Ended)
                    {
                        if(tap.phase==TouchPhase.Canceled)CancelPress(id);else EndJump(id);
                        if(id==steeringFinger)StopSteering();
                        if(id==gazeFinger)gazeFinger=-1;
                        continue;
                    }
                    if(steeringFinger==id)
                    {
                        steering=true;
                        Deflect(screen);
                    }
                    if(gazeFinger==id)
                    {
                        aiming=true;
                        if(tap.phase==TouchPhase.Moved)
                            Orbit(Vector2.ClampMagnitude(tap.position-gazePoint,Screen.height*.085f)*.73f);
                        gazePoint=tap.position;
                    }
                }
                if(jumpOwner>=0&&!owned)CancelPress(jumpOwner);
                if(!steering&&steeringFinger>=0)StopSteering();
                if(!aiming)gazeFinger=-1;
                return;
            }
            if(jumpOwner>=0)CancelPress(jumpOwner);
            if(steeringFinger>=0&&steeringFinger!=PointerPad)StopSteering();
            gazeFinger=-1;
            var pointer=(Vector2)Input.mousePosition;
            var y=Height-pointer.y/Scale;
            if(Input.GetMouseButtonDown(0))
            {
                var screen=new Vector2(pointer.x/Scale,y);
                dragging=false;
                if(!BeginControl(Mouse,screen))
                {
                    if(showPads&&playing&&!photo&&Vector2.Distance(screen,Pad)<=PadRadius)
                    {
                        steeringFinger=PointerPad;
                        stickCenter=Pad;
                    }
                    else dragging=y>91&&y<Height-109&&!(photo&&y>Height-167);
                }
            }
            if(steeringFinger==PointerPad)
            {
                if(Input.GetMouseButton(0)){Deflect(new Vector2(pointer.x/Scale,y));return;}
                StopSteering();
            }
            if(Input.GetMouseButtonUp(0)){EndJump(Mouse);dragging=false;}
            if(dragging&&!Input.GetMouseButtonDown(0))Orbit(pointer-lastPointer);
            lastPointer=pointer;
            if(Input.mouseScrollDelta.y!=0)zoom=Mathf.Clamp(zoom*Mathf.Exp(-Input.mouseScrollDelta.y*.064f),.63f,1.75f);
            if(photo||!playing)return;
            int axis(KeyCode positive,KeyCode right,KeyCode negative,KeyCode left)=>
                ((Input.GetKey(positive)||Input.GetKey(right))?1:0)-((Input.GetKey(negative)||Input.GetKey(left))?1:0);
            KeyboardMove(axis(KeyCode.D,KeyCode.RightArrow,KeyCode.A,KeyCode.LeftArrow),
                axis(KeyCode.W,KeyCode.UpArrow,KeyCode.S,KeyCode.DownArrow));
            if(stick.sqrMagnitude>.01f&&!showPads)touch=false;
            running=Input.GetKey(KeyCode.LeftShift)||Input.GetKey(KeyCode.RightShift);
        }

        // Settings can change on the title screen without an adventure or
        // class save. Flush here so the browser need not run a quit callback.
        void SaveSetting(string key,bool value)
        {
            try { PlayerPrefs.SetInt(key,value?1:0); PlayerPrefs.Save(); }
            catch(PlayerPrefsException) { Show("Setting kept for this session only."); }
        }
        void ToggleNames(){names=!names; SaveSetting("campus.names",names);}
        void ToggleAudio(){sound.Muted=!sound.Muted; SaveSetting("campus.mute",sound.Muted);}
        void ToggleStudioCloth(){CampusAdventure.ToggleCloth(!hummer.WearingScarf); Outfit(); }
        void ContinueAfter()
        {
            if(round!=null){Enter(Place.Class);return;}
            if(walk==null)return;
            walk.LeaveSunset();CancelPose();motor.Reset(walk.Stage,walk.StageYaw);
            ResetView();Open(Panel.None);
        }
    }
}
