using System;
using System.Collections;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        const string Site="https://hummer.ash1794.me/";
        bool record, postcard, sending;
        int runTicks;
        string shareFolder="";
        #if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void CampusShare(string name,byte[] data,int size,int share,string url);
        [DllImport("__Internal")] static extern void CampusCopy(string url);
        #endif
        string ShareUrl => round!=null?Site+"#late="+round.Count+(round.Count==8?"-"+runTicks:""):
                            walk!=null&&walk.Best>0?Site+"#beat="+walk.Best:Site;
        static string Seconds(int ticks)=>(ticks*.1f).ToString("F1",System.Globalization.CultureInfo.InvariantCulture)+"s";

        IEnumerator FinishRound()
        {
            takingPicture=true;
            ClearInput();
            int past=PlayerPrefs.GetInt(CountKey,0);
            runTicks=round.Count==8?Mathf.Clamp(Mathf.RoundToInt(round.FinishTime*10),1,450):450;
            record=round.Count>past||(round.Count==past&&round.Count==8&&runTicks<PlayerPrefs.GetInt(RecordKey,450));
            if(record)
            {
                PlayerPrefs.SetInt(CountKey,round.Count);
                PlayerPrefs.SetInt(RecordKey,runTicks);
                PlayerPrefs.Save();
            }
            sound.Cue("coin");
            // Compose the ensemble at 16:9. No movement or inputs advance during this exposure.
            float ratio=(float)Screen.width/Screen.height;
            float fw=Mathf.Min(1,16f/(9*ratio)),fh=Mathf.Min(1,9*ratio/16);
            eye.rect=R((1-fw)*.5f,(1-fh)*.5f,fw,fh);eye.aspect=16f/9;
            round.StagePhoto(player,eye);
            contact.transform.SetPositionAndRotation(player.position+Vector3.up*.009f,Quaternion.Euler(90,LookYaw,0));
            string shutter=round.Count==0?"soloPhoto":round.Count<4?"smallPhoto":"classPhoto";
            for(int i=0;i<20;i++)hummer.Pose(shutter,0,0,0,Tick);
            hummer.Contact(shade);
            yield return new WaitForEndOfFrame();
            try { group=Read(eye.pixelRect); }
            finally
            {
                eye.rect=R(0,0,1,1);eye.ResetAspect();
                takingPicture=false;
                Open(Panel.End);
            }
        }

        static Texture2D Read(Rect rect)
        {
            int width=Mathf.Clamp(Mathf.FloorToInt(rect.width),1,Screen.width);
            int height=Mathf.Clamp(Mathf.FloorToInt(rect.height),1,Screen.height);
            var image=new Texture2D(width,height,TextureFormat.RGB24,false);
            image.ReadPixels(new Rect(Mathf.Clamp(Mathf.Floor(rect.x),0,Screen.width-width),
                Mathf.Clamp(Mathf.Floor(rect.y),0,Screen.height-height),width,height),0,0,false);
            image.Apply(false);
            return image;
        }
        void CapturePhoto(){ if(!takingPicture)StartCoroutine(Exposure()); }
        IEnumerator Exposure()
        {
            takingPicture=true;
            yield return new WaitForEndOfFrame();
            Texture2D image=null;
            try{image=Read(new Rect(0,0,Screen.width,Screen.height));Write(image,false);}
            finally{if(image)Destroy(image);takingPicture=false;}
        }

        void EndPage()
        {
            bool late=round!=null;
            var shot=late?group:portrait;
            float height=Mathf.Min(Height-Top*2,804);
            float span=Mathf.Min(Width-Left*2,(height-238)*16/9,816);
            float h=span*9/16;
            float x=(Width-span)/2,y=(Height-h-215)/2;
            Fill(R(x-13,y-10,span+26,h+234),Milk,17);
            Head(R(x+8,y,span-16,53),late?(round.Count==8?"Everyone’s late!":round.Count+" of 8 late to class"):"Sunset catnap",35,Ink);
            string result=late?(record?"New best   ·   ":"")+"Best  "+PlayerPrefs.GetInt(CountKey,0)+" / 8"+
                    (PlayerPrefs.GetInt(CountKey,0)==8?"   ·   "+Seconds(PlayerPrefs.GetInt(RecordKey,450)):""):
                    walk.Coins+" coins    ·    "+walk.Best+" best line    ·    "+walk.Friends+"/5 invited";
            Label(R(x+8,y+51,span-16,28),result,18,Rust,display,TextAnchor.MiddleLeft);
            if(shot)Picture(R(x,y+85,span,h),shot);
            y+=h+94;
            if(Button(R(x,y,span*.5f-4,41),"Scorecard"))SaveCard();
            if(Button(R(x+span*.5f+4,y,span*.5f-4,41),"Copy challenge"))CopyChallenge();
            float unit=(span+6)/(late?3:2);
            if(Button(R(x,y+49,unit-6,43),"Home",false,16,true))Enter(Place.Home);
            if(late&&Button(R(x+unit,y+49,unit-6,43),"Free roam",false,16,true))Enter(Place.Adventure,explore:true);
            if(Button(R(x+span-unit+6,y+49,unit-6,43),late?"Play again":"Keep exploring",true,16,true))ContinueAfter();
            Label(R(x,y+94,span,31),"Game by Ashwin\nash1794",13,Ink,display,TextAnchor.MiddleCenter,true);
        }

        void SaveCard()
        {
            if(sending)return;
            postcard=true;
            if(card){Destroy(card);card=null;}
            StartCoroutine(WaitForCard());
        }
        Rect CardRect()
        {
            float size=Mathf.Min(Width-Left*2,(Height-Top*2-69)*.8f,565);
            return R((Width-size)*.5f,(Height-size*1.25f-66)*.5f,size,size*1.25f);
        }
        IEnumerator WaitForCard()
        {
            yield return new WaitForEndOfFrame();
            if(!postcard)yield break;
            var r=CardRect();
            card=Read(R(r.x*Scale,(Height-r.yMax)*Scale,r.width*Scale,r.height*Scale));
        }
        void SharePage()
        {
            bool late=round!=null;
            var r=CardRect();
            float u=r.width/400;
            Rect at(float x,float y,float w,float h)=>R(r.x+x*u,r.y+y*u,w*u,h*u);
            Fill(r,Milk);
            Label(at(21,12,351,28),"HUMMER  /  ON CAMPUS",14*u,Rust,display,TextAnchor.MiddleLeft);
            Head(at(21,49,361,63),late?round.Count+" of 8 late":"Five more minutes",44*u,Ink);
            string result=late?"Class photo   ·   "+Seconds(runTicks):
                walk.Coins+" coins    ·    "+walk.Friends+"/5 invited    ·    "+walk.Best+" best";
            Label(at(22,108,354,28),result,19*u,Rust,display,TextAnchor.MiddleLeft);
            Picture(at(0,155,400,225),late&&group?group:portrait);
            Label(at(21,395,351,38),late?"Can you get the whole class?":"Can you beat my best line?",23*u,Ink,display,TextAnchor.MiddleLeft);
            Label(at(21,443,233,36),"hummer.ash1794.me",17*u,Rust,reading,TextAnchor.MiddleLeft);
            Label(at(257,438,124,42),"Game by Ashwin\nash1794",13*u,Ink,display,TextAnchor.MiddleRight,true);
            if(Button(R(r.x,r.yMax+12,r.width*.3f,44),"Back")){postcard=false;return;}
            if(card&&Button(R(r.x+r.width*.31f,r.yMax+12,r.width*.32f,44),"Save"))Write(card,false);
            if(card&&Button(R(r.x+r.width*.64f,r.yMax+12,r.width*.36f,44),"Share",true))Write(card,true);
        }
        void CopyChallenge()
        {
            #if UNITY_WEBGL && !UNITY_EDITOR
            CampusCopy(ShareUrl);
            #else
            GUIUtility.systemCopyBuffer=ShareUrl;
            Show("Challenge link copied");
            #endif
        }
        void Write(Texture2D image,bool share)
        {
            if(!image)return;
            try
            {
                string name="Hummer-"+DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff")+".png";
                var data=image.EncodeToPNG();
                #if UNITY_WEBGL && !UNITY_EDITOR
                CampusShare(name,data,data.Length,share?1:0,ShareUrl);
                #else
                string pictures=Environment.GetFolderPath(Environment.SpecialFolder.MyPictures);
                if(string.IsNullOrEmpty(pictures))pictures=Application.persistentDataPath;
                #if HUMMER_REVIEW
                pictures=Application.persistentDataPath;
                #endif
                shareFolder=Path.Combine(pictures,"Hummer");
                Directory.CreateDirectory(shareFolder);
                File.WriteAllBytes(Path.Combine(shareFolder,name),data);
                if(share)
                {
                    CopyChallenge();
                    Application.OpenURL(new Uri(shareFolder+Path.DirectorySeparatorChar).AbsoluteUri);
                    Show("Saved PNG and copied challenge link",3);
                }
                else Show("Saved to "+Path.GetFileName(pictures)+"/Hummer",3);
                #endif
            }
            catch(Exception){Show("Couldn’t save. Check storage and try again.",4);}
        }
    }
}
