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
        bool record, postcard;
        Coroutine cardCapture;
        int runTicks;
        string shareFolder="";
        string indiaSupport="";
        // An embedded portal owns fullscreen and disallows traffic to another
        // playable version. Keep photo exports and the actual scorecard local.
        bool portal;
        void PrepareSupport()
        {
            #if UNITY_WEBGL && !UNITY_EDITOR
            portal=CampusEmbedded()!=0;
            if(!portal)indiaSupport=CampusSupport()??"";
            #endif
        }
        #if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void CampusEvent(string name,string mode,int count);
        [DllImport("__Internal")] static extern void CampusShare(string name,byte[] data,int size,int share,string url);
        [DllImport("__Internal")] static extern int CampusEmbedded();
        [DllImport("__Internal")] static extern string CampusSupport();
        [DllImport("__Internal")] static extern void CampusCopy(string url);
        #endif
        string ShareUrl => portal?"":round!=null?Site+"#late="+round.Count+(round.Count==8?"-"+runTicks:""):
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
                // A full preferences store must not prevent the class photo
                // and leave the player waiting for the results screen.
                try
                {
                    PlayerPrefs.SetInt(CountKey,round.Count);
                    PlayerPrefs.SetInt(RecordKey,runTicks);
                    PlayerPrefs.Save();
                }
                catch(PlayerPrefsException)
                {
                    record=false;
                    Show("Couldn’t save the class record.",4);
                }
            }
            sound.EndRound(round.EndSound);
            // Compose the ensemble at 16:9. No movement or inputs advance during this exposure.
            float ratio=(float)Screen.width/Screen.height;
            float fw=Mathf.Min(1,16f/(9*ratio)),fh=Mathf.Min(1,9*ratio/16);
            eye.rect=R((1-fw)*.5f,(1-fh)*.5f,fw,fh);eye.aspect=16f/9;
            round.StagePhoto(player,eye);
            contact.transform.SetPositionAndRotation(player.position+Vector3.up*.009f,Quaternion.Euler(90,LookYaw,0));
            string shutter=round.Count==0?"soloPhoto":round.Count<4?"smallPhoto":"classPhoto";
            hummer.Settle(shutter,20,Tick);
            hummer.Contact(shade);
            yield return new WaitForEndOfFrame();
            try
            {
                // A centred 16:9 viewport often starts at a fractional
                // pixel. Read inside the rendered area on every edge.
                var bounds=eye.pixelRect;
                bounds.xMin=Mathf.Ceil(bounds.xMin)+1;
                bounds.yMin=Mathf.Ceil(bounds.yMin)+1;
                bounds.xMax=Mathf.Floor(bounds.xMax)-1;
                bounds.yMax=Mathf.Floor(bounds.yMax)-1;
                group=Read(bounds,readable:false);
            }
            finally
            {
                eye.rect=R(0,0,1,1);eye.ResetAspect();
                takingPicture=false;
                Open(Panel.End);
            }
        }

        Texture2D Read(Rect rect,bool readable=true)
        {
            int width=Mathf.Clamp(Mathf.FloorToInt(rect.width),1,Screen.width);
            int height=Mathf.Clamp(Mathf.FloorToInt(rect.height),1,Screen.height);
            var image=new Texture2D(width,height,TextureFormat.RGB24,false){wrapMode=TextureWrapMode.Clamp};
            try
            {
                image.ReadPixels(new Rect(Mathf.Clamp(Mathf.Floor(rect.x),0,Screen.width-width),
                    Mathf.Clamp(Mathf.Floor(rect.y),0,Screen.height-height),width,height),0,0,false);
                #if HUMMER_REVIEW
                // Save the review crop before discarding its CPU pixels.
                if(inReview&&!readable&&round!=null)
                    File.WriteAllBytes(Path.Combine(folder,"group.png"),image.EncodeToPNG());
                #endif
                image.Apply(false,!readable);
                return image;
            }
            catch { Destroy(image); throw; }
        }
        Texture2D pendingPhoto;
        void DiscardPhoto()
        {
            if(pendingPhoto)Destroy(pendingPhoto);
            pendingPhoto=null;
        }
        void CapturePhoto(){ if(!takingPicture&&!pendingPhoto)StartCoroutine(Exposure()); }
        IEnumerator Exposure()
        {
            takingPicture=true;
            ClearInput();
            yield return new WaitForEndOfFrame();
            try
            {
                pendingPhoto=Read(eye.pixelRect);
                if(pendingPhoto)sound.Cue("shutter",.86f);
            }
            catch(Exception){Show("Couldn’t take the photo. Try again.",3);}
            finally{takingPicture=false;}
        }

        // Save what the player actually saw, before drawing the paper card.
        // Keep this texture in the current session only, like the class shot.
        IEnumerator KeepSunset()
        {
            takingPicture=true;
            yield return new WaitForEndOfFrame();
            try
            {
                if(group)Destroy(group);
                group=Read(eye.pixelRect,readable:false);
            }
            catch(Exception problem)
            {
                Debug.LogWarning("Using the portrait for the sunset card. "+problem.Message);
            }
            finally
            {
                takingPicture=false;
                Open(Panel.End);
            }
        }
        string AdventureHighlights()
        {
            string outcome=walk.Friends+"/5 Friends";
            if(walk.Best>0)outcome+="   ·   "+walk.Best+" Best chain";
            if(walk.Combos>0)outcome+="   ·   "+walk.Combos+(walk.Combos==1?" Combo":" Combos");
            return outcome;
        }

        // Keep every move intact and split long lines only at a transition.
        static string MoveCaption(string line)
        {
            // The packaged typefaces include the chevron, but no arrow glyph.
            line=line.Replace('→','›');
            if(line.Length<=38)return line;
            int middle=line.Length/2;
            int split=line.LastIndexOf('›',middle),next=line.IndexOf('›',middle);
            if(split<0||next>=0&&next-middle<middle-split)split=next;
            if(split<0)return line;
            return line.Substring(0,split+1)+"\n"+line.Substring(split+2);
        }

        string result, resultTitle, bestLine, cardTitle, cardTime, highlights, finds;

        void PrepareResult()
        {
            bool late=round!=null;
            bestLine=late?"":MoveCaption(walk.BestLine);
            resultTitle=late?(round.Count==8?"Everyone’s late!":round.Count+" of 8 late to class"):"Sunset catnap";
            result=late?(record?"New best   ·   ":"")+"Best  "+PlayerPrefs.GetInt(CountKey,0)+" / 8"+
                    (PlayerPrefs.GetInt(CountKey,0)==8?"   ·   "+Seconds(PlayerPrefs.GetInt(RecordKey,450)):""):
                    AdventureHighlights();
            if(late&&round.Count==8)
                result="8 / 8    ·    "+Seconds(runTicks)+"    ·    "+
                    (record?"New best":"Best  "+Seconds(PlayerPrefs.GetInt(RecordKey,450)));
            if(late&&challenge.IsClass)
                result=challenge.Compare(round.Count,runTicks)+"   ·   "+
                    (round.Count==8?Seconds(runTicks)+"  /  "+Seconds(challenge.Tenths):
                     challenge.Value==8?"Target   8 in "+Seconds(challenge.Tenths):"Target   "+challenge.Value+" / 8");
            else if(!late&&challenge.IsChain)
                result=challenge.Compare(walk.SessionBest)+"   ·   "+walk.SessionBest+" vs "+challenge.Value+" coins";
        }

        void EndPage()
        {
            bool late=round!=null;
            var shot=group?group:portrait;
            string line=bestLine;
            float extra=line.Length==0?0:49;
            float height=Mathf.Min(Height-Top*2,804);
            float span=Mathf.Min(Width-Left*2,Mathf.Min((height-238-extra)*16/9,816));
            float h=span*9/16;
            float x=(Width-span)/2,y=(Height-h-215-extra)/2;
            Fill(R(x-13,y-10,span+26,h+234+extra),Milk,17);
            Head(R(x+8,y,span-16,53),resultTitle,35,Ink);
            Label(R(x+8,y+51,span-16,28),result,18,Rust,display,TextAnchor.MiddleLeft);
            if(line.Length>0)
            {
                Label(R(x+8,y+78,span-16,18),"Best line",13,Rust,display,TextAnchor.MiddleLeft);
                Label(R(x+8,y+96,span-16,35),line,13,Ink,reading,TextAnchor.MiddleLeft);
                y+=extra;
            }
            if(shot)Picture(R(x,y+85,span,h),shot);
            y+=h+94;
            if(Button(R(x,y,portal?span:span*.5f-4,41),"Scorecard"))SaveCard();
            if(!portal&&Button(R(x+span*.5f+4,y,span*.5f-4,41),"Copy challenge"))CopyChallenge();
            float unit=(span+6)/(late?3:2);
            if(Button(R(x,y+49,unit-6,43),"Home",false,16,true))Enter(Place.Home);
            if(late&&Button(R(x+unit,y+49,unit-6,43),"Free roam",false,16,true))Enter(Place.Adventure,explore:true);
            if(Button(R(x+span-unit+6,y+49,unit-6,43),late?"Play again":"Keep exploring",true,16,true))ContinueAfter();
            Label(R(x,y+94,span,31),GameCredit,12,Ink,display,TextAnchor.MiddleCenter,true);
        }

        void DiscardMemories()
        {
            CloseCard();
            DiscardPhoto();
            if(group)Destroy(group);
            group=null;
        }

        void CloseCard()
        {
            // Cancel this particular exposure, even if the next card opens
            // before the same end-of-frame callback.
            if(cardCapture!=null)StopCoroutine(cardCapture);
            cardCapture=null;
            postcard=false;
            if(card)Destroy(card);
            card=null;
        }

        void SaveCard()
        {
            if(postcard)return;
            if(round!=null)
            {
                cardTitle=round.Count+" of 8 late";
                cardTime="Class photo   ·   "+Seconds(runTicks);
            }
            else
            {
                bestLine=MoveCaption(walk.BestLine);
                highlights=AdventureHighlights();
                finds=walk.Friends+"/5 Friends   ·   "+walk.Butterflies+"/30 Butterflies   ·   "+walk.Perches+"/6 Perches";
            }
            toastTime=0; // A previous message must not be baked into the saved image.
            postcard=true;
            cardCapture=StartCoroutine(WaitForCard());
        }
        bool CardSide=>touch && Height<615 && Width-Left-Right>=720;
        Rect CardRect()
        {
            if(CardSide)
            {
                float tall=Height-2*Mathf.Max(Top,Bottom);
                return R((Width-.8f*tall-180)*.5f,(Height-tall)*.5f,.8f*tall,tall);
            }
            float size=Mathf.Min(Width-Left*2,Mathf.Min((Height-Top*2-69)*.8f,565));
            return R((Width-size)*.5f,(Height-size*1.25f-66)*.5f,size,size*1.25f);
        }
        IEnumerator WaitForCard()
        {
            yield return new WaitForEndOfFrame();
            cardCapture=null;
            if(!postcard)yield break;
            var r=CardRect();
            try
            {
                card=Read(R(r.x*Scale,(Height-r.yMax)*Scale,r.width*Scale,r.height*Scale));
                card.name="Hummer scorecard";
            }
            catch(Exception){CloseCard();Show("Couldn’t prepare the card. Try again.",3);}
        }
        void SharePage()
        {
            bool late=round!=null;
            var r=CardRect();
            float u=r.width/400;
            Rect at(float x,float y,float w,float h)=>R(r.x+x*u,r.y+y*u,w*u,h*u);
            Fill(r,Milk);
            Label(at(21,12,351,28),"HUMMER  /  ON CAMPUS",14*u,Rust,display,TextAnchor.MiddleLeft);
            Picture(at(0,155,400,225),group?group:portrait);
            if(late)
            {
                Head(at(21,49,361,63),cardTitle,44*u,Ink);
                Label(at(22,108,354,28),cardTime,19*u,Rust,display,TextAnchor.MiddleLeft);
                Label(at(21,395,351,38),round.Count==8?"Can you beat my time?":"Can you get the whole class?",23*u,Ink,display,TextAnchor.MiddleLeft);
            }
            else
            {
                Head(at(21,37,361,48),walk.Finished?"Six cats. One sunset.":"Five more minutes",39*u,Ink);
                string line=bestLine;
                if(walk.Finished)
                {
                    Label(at(22,88,356,28),highlights,Mathf.RoundToInt(18*u),Rust,display,TextAnchor.MiddleLeft);
                    if(line.Length>0)Label(at(22,116,356,28),"Same time tomorrow?",19*u,Ink,reading,TextAnchor.MiddleLeft);
                }
                else
                {
                    void Record(int i,int value,string label)
                    {
                        Label(at(19+i*91,82,89,24),StatText(i,value),18*u,Rust,display);
                        Label(at(19+i*91,106,89,17),label,(CardSide?16:13)*u,Ink,reading);
                    }
                    Record(0,walk.Coins,"Meowcoins");
                    Record(1,walk.Best,"Best chain");
                    Record(2,walk.Longest,"Most moves");
                    Record(3,walk.Combos,walk.Combos==1?"Combo":"Combos");
                    Label(at(16,124,368,26),finds,(CardSide?19:16)*u,Ink,reading);
                }
                if(line.Length>0)
                {
                    Label(at(21,382,357,19),"Best line",14*u,Rust,display,TextAnchor.MiddleLeft);
                    Label(at(21,401,357,35),line,Mathf.RoundToInt(13*u),Ink,reading,TextAnchor.MiddleLeft);
                }
                else Label(at(21,395,351,38),walk.Finished?"Same time tomorrow?":"Can you find all five cats?",23*u,Ink,display,TextAnchor.MiddleLeft);
            }
            Label(at(21,443,233,36),portal?"Hummer on Campus":"hummer.ash1794.me",17*u,Rust,reading,TextAnchor.MiddleLeft);
            Label(at(242,443,139,36),GameCredit,13*u,Ink,display,TextAnchor.MiddleRight,true);
            if(CardSide)
            {
                Rect SideAction(int n)=>R(r.xMax+19,r.center.y-96+68*n,161,57);
                if(Button(SideAction(0),"Back")){Back();return;}
                if(!card)Label(SideAction(1),"Preparing image…",15,Milk,reading);
                if(card&&Button(SideAction(1),"Save"))Write(card,false);
                if(card&&Button(SideAction(2),"Share",true))Write(card,true);
                return;
            }
            if(Button(R(r.x,r.yMax+12,r.width*.3f,44),"Back")){Back();return;}
            if(!card)Label(R(r.x+r.width*.31f,r.yMax+12,r.width*.69f,44),"Preparing image…",15,Milk,reading);
            if(card&&Button(R(r.x+r.width*.31f,r.yMax+12,r.width*.32f,44),"Save"))Write(card,false);
            if(card&&Button(R(r.x+r.width*.64f,r.yMax+12,r.width*.36f,44),"Share",true))Write(card,true);
        }
        void CopyChallenge()=>CopyValue(ShareUrl);
        void CopyValue(string value)
        {
            #if UNITY_WEBGL && !UNITY_EDITOR
            CampusCopy(value);
            #else
            GUIUtility.systemCopyBuffer=value;
            Show("Challenge link copied");
            #endif
        }
        void Write(Texture2D image,bool share,bool jpeg=false)
        {
            if(!image)return;
            try
            {
                string name="Hummer-"+DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff")+(jpeg?".jpg":".png");
                var data=jpeg?image.EncodeToJPG(92):image.EncodeToPNG();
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
                if(jpeg)DiscardPhoto();
            }
            catch(Exception){Show("Couldn’t save. Check storage and try again.",4);}
        }
    }
}
