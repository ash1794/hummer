using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        int steeringFinger=-1, gazeFinger=-1;
        const int NoPress=-3, Keyboard=-2, Mouse=-1;
        int jumpOwner=NoPress;
        Rect jumpCue, jumpPad, goalCue;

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
        Vector2 stickCenter, lastPointer;
        bool running, dragging, touch, expanded;
        float PadRadius=>Mathf.Min(57,Height*.115f);
        Vector2 Pad=>new Vector2(36+PadRadius,Height-PadRadius-31);

        void ClearInput()
        {
            stick=Vector2.zero;
            running=dragging=jumpRequested=held=expanded=false;
            steeringFinger=gazeFinger=-1;
            jumpOwner=NoPress;
            jumpCue=jumpPad=goalCue=default;
            motor?.CancelJump();
        }
        void Back()
        {
            if(pendingPhoto){DiscardPhoto();return;}
            if(postcard){postcard=false;return;}
            if(panel!=Panel.None)
            {
                if(panel==Panel.End)ContinueAfter();
                else if(panel==Panel.License)Open(Panel.Settings);
                else if(panel==Panel.Again)Open(Panel.Pause);
                else if(panel==Panel.Pause||panel==Panel.Journal||!playing)Open(Panel.None);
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
            // The route may turn around a building before reaching the goal.
            var p=player.position;
            var target=round?.HasTarget==true?round.Target:walk?.HasTarget==true?walk.Waypoint:p;
            inputAngle=AdventureData.Distance(p,target)>.01f?AdventureData.Bearing(p,target)*Mathf.Rad2Deg:LookYaw;
        }

        void ReadControls()
        {
            bool down(KeyCode key)=>Input.GetKeyDown(key);
            if(down(KeyCode.Escape)){Back();return;}
            if(Input.touchCount>0)touch=true;
            if(postcard||pendingPhoto)return;
            if(down(KeyCode.K))ToggleAudio();
            if(down(KeyCode.F11))Screen.fullScreen=!Screen.fullScreen;
            if(panel!=Panel.None)
            {
                if(down(KeyCode.M)&&panel==Panel.Journal)Back();
                if(down(KeyCode.Return)||down(KeyCode.KeypadEnter))
                {
                    if(panel==Panel.End)ContinueAfter();
                    else if(panel==Panel.Pause)Open(Panel.None);
                }
                return;
            }
            if(place==Place.Home)
            {
                if(down(KeyCode.Return)||down(KeyCode.KeypadEnter)||down(KeyCode.Space))Enter(Place.Class);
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
                if(down(KeyCode.M)){Open(Panel.Journal);return;}
                if(down(KeyCode.O)){walk.FreeRoam=!walk.FreeRoam;return;}
                if(down(KeyCode.B))
                {
                    if(motor.InRoom||walk.DoorSlug!=""){Door();return;}
                    walk.CycleBandana();Outfit();Show(walk.BandanaName==""?"No bandana":walk.BandanaName);
                    return;
                }
                if(down(KeyCode.Return)){Door();return;}
                if(down(KeyCode.X))
                {
                    if(motor.InRoom||walk.DoorSlug!=""){Door();return;}
                    FaceGoal();
                }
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
                if(down(KeyCode.X)&&round!=null)Act(round.Request);
            }
            if(!photo)
                foreach(var move in moves)if(down(KeyCode.A+(move.key[0]-'A')))Act(move.id);

            if(jumpOwner==Mouse&&!Input.GetMouseButton(0))EndJump(Mouse);
            if(Input.touchCount>0)
            {
                bool owned=false;
                for(int i=0;i<Input.touchCount;i++)
                {
                    var tap=Input.GetTouch(i);
                    var screen=new Vector2(tap.position.x,Screen.height-tap.position.y)/Scale;
                    int id=tap.fingerId;
                    if(id==jumpOwner)owned=true;
                    if(tap.phase==TouchPhase.Began)
                    {
                        if(BeginJump(id,screen)){owned|=id==jumpOwner;continue;}
                        if(goalCue.Contains(screen)){FaceGoal();continue;}
                        if(steeringFinger<0&&playing&&!photo&&screen.x<Width*.43f&&screen.y>Height*.48f)
                        {
                            steeringFinger=id;
                            stickCenter=(screen-Pad).magnitude<PadRadius?Pad:screen;
                        }
                        else if(gazeFinger<0&&screen.y>90&&screen.y<Height-105)gazeFinger=id;
                    }
                    if(tap.phase==TouchPhase.Canceled||tap.phase==TouchPhase.Ended)
                    {
                        if(tap.phase==TouchPhase.Canceled)CancelPress(id);else EndJump(id);
                        if(id==steeringFinger){steeringFinger=-1;stick=Vector2.zero;running=false;}
                        if(id==gazeFinger)gazeFinger=-1;
                        continue;
                    }
                    if(steeringFinger==id)
                    {
                        var offset=screen-stickCenter;
                        float raw=Mathf.Clamp01(offset.magnitude/PadRadius);
                        float pace=Mathf.SmoothStep(0,1,Mathf.InverseLerp(.12f,.92f,raw));
                        stick=Vector2.Scale(offset.normalized,new Vector2(1,-1))*pace;
                        running=raw>.92f;
                    }
                    if(gazeFinger==id&&tap.phase==TouchPhase.Moved)Orbit(tap.deltaPosition);
                }
                if(jumpOwner>=0&&!owned)CancelPress(jumpOwner);
                return;
            }
            if(jumpOwner>=0)CancelPress(jumpOwner);
            steeringFinger=gazeFinger=-1;
            var pointer=(Vector2)Input.mousePosition;
            var y=Height-pointer.y/Scale;
            if(Input.GetMouseButtonDown(0))
            {
                var screen=new Vector2(pointer.x/Scale,y);
                dragging=false;
                if(!BeginJump(Mouse,screen))
                {
                    if(goalCue.Contains(screen))FaceGoal();
                    else dragging=y>91&&y<Height-109&&!(photo&&y>Height-167);
                }
            }
            if(Input.GetMouseButtonUp(0)){EndJump(Mouse);dragging=false;}
            if(dragging&&!Input.GetMouseButtonDown(0))Orbit(pointer-lastPointer);
            lastPointer=pointer;
            if(Input.mouseScrollDelta.y!=0)zoom=Mathf.Clamp(zoom*Mathf.Exp(-Input.mouseScrollDelta.y*.064f),.63f,1.75f);
            if(photo||!playing)return;
            int axis(KeyCode positive,KeyCode right,KeyCode negative,KeyCode left)=>
                ((Input.GetKey(positive)||Input.GetKey(right))?1:0)-((Input.GetKey(negative)||Input.GetKey(left))?1:0);
            stick=Vector2.ClampMagnitude(new Vector2(axis(KeyCode.D,KeyCode.RightArrow,KeyCode.A,KeyCode.LeftArrow),
                axis(KeyCode.W,KeyCode.UpArrow,KeyCode.S,KeyCode.DownArrow)),1);
            if(stick.sqrMagnitude>.01f)touch=false;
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
        void ToggleStudioCloth(){CampusAdventure.ToggleCloth(CampusAdventure.SavedBandana==-2); Outfit(); }
        void FacePhoto(){ inputAngle=LookYaw+180;pitch=0;zoom=.69f; }
        void ContinueAfter()
        {
            if(round!=null){Enter(Place.Class);return;}
            if(walk==null)return;
            walk.LeaveSunset();CancelPose();motor.Reset(walk.Stage,walk.StageYaw);
            ResetView();Open(Panel.None);
        }
    }
}
