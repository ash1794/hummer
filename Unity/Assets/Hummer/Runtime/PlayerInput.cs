using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        int steeringFinger=-1, gazeFinger=-1;
        Vector2 stickCenter, lastPointer;
        bool running, dragging, touch, expanded;
        float PadRadius=>Mathf.Min(57,Height*.115f);
        Vector2 Pad=>new Vector2(36+PadRadius,Height-PadRadius-31);

        void ClearInput()
        {
            stick=Vector2.zero;
            running=dragging=jumpRequested=held=expanded=false;
            steeringFinger=gazeFinger=-1;
            motor?.ReleaseJump();
        }
        void Back()
        {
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
            else if(playing)
            {
                if(walk?.Ending!=true)Open(Panel.Pause);
            }
            else if(place==Place.Studio)Enter(Place.Home);
        }

        void ReadControls()
        {
            bool down(KeyCode key)=>Input.GetKeyDown(key);
            if(down(KeyCode.Escape)){Back();return;}
            if(Input.touchCount>0)touch=true;
            if(postcard)return;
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
                if(down(KeyCode.B)){walk.CycleBandana();Outfit();Show(walk.BandanaName==""?"No bandana":walk.BandanaName);}
                if(down(KeyCode.Return)||down(KeyCode.X)){Door();return;}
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
                if(down(KeyCode.Space)){held=true;Jump();}
                if(Input.GetKeyUp(KeyCode.Space)){held=false;motor.ReleaseJump();}
                if(down(KeyCode.X)&&round!=null)Act(round.Request);
            }
            if(!photo)
                foreach(var move in moves)if(down(KeyCode.A+(move.key[0]-'A')))Act(move.id);

            if(Input.touchCount>0)
            {
                for(int i=0;i<Input.touchCount;i++)
                {
                    var tap=Input.GetTouch(i);
                    var screen=new Vector2(tap.position.x,Screen.height-tap.position.y)/Scale;
                    int id=tap.fingerId;
                    if(tap.phase==TouchPhase.Began)
                    {
                        if(steeringFinger<0&&playing&&!photo&&screen.x<Width*.43f&&screen.y>Height*.48f)
                        {
                            steeringFinger=id;
                            stickCenter=(screen-Pad).magnitude<PadRadius?Pad:screen;
                        }
                        else if(gazeFinger<0&&screen.y>90&&screen.y<Height-105)gazeFinger=id;
                    }
                    if(tap.phase==TouchPhase.Canceled||tap.phase==TouchPhase.Ended)
                    {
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
                return;
            }
            steeringFinger=gazeFinger=-1;
            var pointer=(Vector2)Input.mousePosition;
            var y=Height-pointer.y/Scale;
            if(Input.GetMouseButtonDown(0))dragging=y>91&&y<Height-109&&!(photo&&y>Height-167);
            if(Input.GetMouseButtonUp(0))dragging=false;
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

        void ToggleNames(){names=!names; PlayerPrefs.SetInt("campus.names",names?1:0);}
        void ToggleAudio(){sound.Muted=!sound.Muted; PlayerPrefs.SetInt("campus.mute",sound.Muted?1:0);}
        void ToggleStudioCloth(){CampusAdventure.ToggleCloth(CampusAdventure.SavedBandana==-2); Outfit(); }
        void FacePhoto(){ inputAngle=LookYaw+180;pitch=0;zoom=.69f; }
        void ContinueAfter()
        {
            if(round!=null){Enter(Place.Class);return;}
            if(walk==null)return;
            walk.LeaveSunset();CancelPose();motor.Reset(walk.Stage,walk.StageYaw);
            ResetView();started=3;Open(Panel.None);
        }
    }
}
