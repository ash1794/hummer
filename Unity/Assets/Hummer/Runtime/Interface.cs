using System;
using System.IO;
using System.IO.Compression;
using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        static readonly Color Ink=Pigment(0x102d35), Milk=Pigment(0xfff4da), Gold=Pigment(0xffd474),
            Rust=Pigment(0xa33f22), Deep=new Color(.038f,.122f,.156f,.92f);
        Font reading, display, headingFont, slant;
        Texture2D cover, veil, fade, chart, portrait, group, card;
        GUIStyle style, licenseStyle;
        readonly GUIContent licenseText=new GUIContent();
        readonly System.Collections.Generic.List<GUIContent> labels=new System.Collections.Generic.List<GUIContent>(32);
        int labelIndex, shownPage=-1;
        float licenseWidth, licenseHeight;
        string pageNumber, supportButton, invitation;
        Material printMaterial;
        // Three arguments select Mathf.Min(params float[]) on every read.
        float Scale=>Mathf.Max(.54f,Mathf.Min(Mathf.Max(1,Screen.height/878f),Mathf.Min(Screen.width/356f,Screen.height/508f)));
        float Width=>Screen.width/Scale;
        float Height=>Screen.height/Scale;
        bool Slim=>Width<650;
        int category, page;
        Vector2 licensePosition;
        string[] noticePages;
        int noticePage;

        void LoadNotices()
        {
            if(noticePages!=null)return;
            // Keep text meshes small and load the legal text only on demand.
            var pages=new System.Collections.Generic.List<string>();
            foreach(string key in new[]{"ThirdPartyNotices","PlayerNotices"})
            {
                var asset=Resources.Load<TextAsset>(key);
                string body;
                if(key=="PlayerNotices")
                {
                    using var stream=new GZipStream(new MemoryStream(asset.bytes),CompressionMode.Decompress);
                    using var reader=new StreamReader(stream);
                    body=reader.ReadToEnd();
                }
                else body=asset.text;
                Resources.UnloadAsset(asset);
                int start=0;
                while(start<body.Length)
                {
                    int end=Mathf.Min(body.Length,start+3600);
                    if(end<body.Length)
                    {
                        int line=body.LastIndexOf('\n',end-1,end-start);
                        if(line>=start)end=line+1;
                    }
                    pages.Add(body.Substring(start,end-start));
                    start=end;
                }
            }
            noticePages=pages.ToArray();
        }
        static readonly string[] Categories={"cat","butterfly","perch","room"};
        static readonly string[] JournalTabs={"Friends","Wings","Perches","Places"};
        static readonly string[] StudioViews={"Full body","Profile","Portrait"};
#if HUMMER_REVIEW
        Rect? reviewSafeArea;
        Rect SafeArea=>reviewSafeArea??Screen.safeArea;
#else
        Rect SafeArea=>Screen.safeArea;
#endif
        float Left=>Mathf.Max(18,SafeArea.xMin/Scale+8);
        float Top=>Mathf.Max(17,(Screen.height-SafeArea.yMax)/Scale+8);
        float Right=>Mathf.Max(18,(Screen.width-SafeArea.xMax)/Scale+8);
        float Bottom=>Mathf.Max(17,SafeArea.yMin/Scale+8);

        static Texture2D Plate(string key)
        {
            var file=Resources.Load<TextAsset>(key);
            if(!file)throw new System.IO.InvalidDataException("Missing art "+key);
            Texture2D image=null;
            try
            {
                image=new Texture2D(2,2,TextureFormat.RGB24,false,false);
                image.name=key;
                image.wrapMode=TextureWrapMode.Clamp;
                if(ImageConversion.LoadImage(image,file.bytes,true))return image;
                throw new System.IO.InvalidDataException("Invalid art "+key);
            }
            catch { RuntimeAssets.Remove(image); throw; }
            finally { Resources.UnloadAsset(file); }
        }

        void PrepareInterface()
        {
            useGUILayout=false;
            invitation=challenge.Invitation;
            if(indiaSupport.Length>0)supportButton="Buy me a coffee   ·   Copy "+indiaSupport;
            reading=Resources.Load<Font>("Reading");
            display=Resources.Load<Font>("Display");
            headingFont=Resources.Load<Font>("Heading");
            slant=Resources.Load<Font>("Slant");
            printMaterial=new Material(Resources.Load<Shader>("Print"));
            cover=Plate("Cover");
            portrait=Plate("Portrait");
            showPads=PlayerPrefs.GetInt("campus.pads",0)==1;
            touch=showPads||CompactRenderer;
            veil=new Texture2D(256,1,TextureFormat.RGBA32,false);
            fade=new Texture2D(1,256,TextureFormat.RGBA32,false);
            veil.wrapMode=fade.wrapMode=TextureWrapMode.Clamp;
            for(int i=0;i<256;i++)
            {
                var color=Pigment(0x061f2a);
                color.a=.92f*(1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(.09f,.62f,i/255f)));
                veil.SetPixel(i,0,color);
                float y=1-i/255f;
                color=Ink;
                color.a=.7f*(1-Mathf.SmoothStep(0,1,y/.24f))+Mathf.SmoothStep(0,1,Mathf.InverseLerp(.31f,.89f,y));
                fade.SetPixel(0,i,color);
            }
            veil.Apply();
            fade.Apply();
        }
        void CloseChart()
        {
            if(chart)RuntimeAssets.Remove(chart);
            chart=null;
        }

        void ReleaseUI()
        {
            if(printMaterial)Destroy(printMaterial);
            if(studioMesh)Destroy(studioMesh);
            if(shadowMesh)Destroy(shadowMesh);
            if(cover)Destroy(cover);
            if(portrait)Destroy(portrait);
            if(veil)Destroy(veil);
            if(fade)Destroy(fade);
            if(sky)Destroy(sky);
            if(shade)Destroy(shade);
            if(floor)Destroy(floor);
        }
        static Rect R(float x,float y,float w,float h)=>new Rect(x,y,w,h);
        // The stock IMGUI photo blit lifts sRGB a second time on a linear
        // player. Sample the same pixels as the native screenshot export.
        void Picture(Rect r,Texture image,bool crop=true,Rect? source=null)
        {
            if(Event.current.type!=EventType.Repaint||!image)return;
            Rect uv=source??new Rect(0,0,1,1);
            if(crop&&!source.HasValue){
                float aspect=r.width*image.height/(r.height*image.width);
                uv.width=Mathf.Min(1,aspect);uv.height=Mathf.Min(1,1/aspect);
                uv.center=new Vector2(.5f,.5f);
            }
            Graphics.DrawTexture(r,image,uv,0,0,0,0,Color.white,printMaterial);
        }
        static void Fill(Rect r,Color color,float radius=0)
        {
            if(Event.current.type==EventType.Repaint)
                GUI.DrawTexture(r,Texture2D.whiteTexture,ScaleMode.StretchToFill,true,0,color.linear,0,radius);
        }
        void Label(Rect rect,string text,float size,Color color,Font font=null,TextAnchor align=TextAnchor.MiddleCenter,bool wrap=false)
        {
            if(string.IsNullOrEmpty(text)||Event.current.type!=EventType.Repaint)return;
            if(style==null)style=new GUIStyle(GUI.skin.label){padding=new RectOffset(),margin=new RectOffset(),clipping=TextClipping.Clip,richText=false};
            style.font=font?font:reading;
            style.fontSize=Mathf.RoundToInt(size);
            style.normal.textColor=color;
            style.wordWrap=wrap;
            style.alignment=align;
            // Unity also allocates when GUIContent.text changes. Reuse the
            // content at each draw position across steady repaints.
            if(labelIndex==labels.Count)labels.Add(new GUIContent());
            var content=labels[labelIndex++];
            if(content.text!=text)content.text=text;
            if(!wrap)
            {
                float need=style.CalcSize(content).x;
                if(need>rect.width)style.fontSize=Mathf.Max(9,Mathf.FloorToInt(size*rect.width/need));
            }
            GUI.Label(rect,content,style);
        }
        void Head(Rect r,string text,float size,Color color)=>Label(r,text,size,color,headingFont,TextAnchor.MiddleLeft);
        void Chip(Rect r,string text,float size=17,bool gold=false)
        {
            Fill(r,gold?Gold:Deep,13);
            Label(r,text,size,gold?Ink:Milk,display);
        }
        bool Button(Rect r,string text,bool gold=false,float size=17,bool light=false)
        {
            DrawButton(r,text,gold,size,light);
            return Pressed(r);
        }
        void DrawButton(Rect r,string text,bool gold,float size,bool light=false)
        {
            bool hover=r.Contains(Event.current.mousePosition);
            Color fill=gold?Gold:light?Pigment(0xf7dfba):Deep;
            Color fg=gold||light?Ink:Milk;
            Fill(r,hover?Gold:light?Pigment(0xd6b082):new Color(1,.94f,.79f,.38f),12);
            Fill(R(r.x+1,r.y+1,r.width-2,r.height-2),hover?Color.Lerp(fill,Color.white,.11f):fill,11);
            Label(R(r.x+6,r.y,r.width-12,r.height),text,size,fg,display);
        }
        bool Pressed(Rect r)
        {
            bool hit=GUI.Button(r,GUIContent.none,GUIStyle.none);
            if(hit){sound.Cue("hover");inactive=0;}
            return hit;
        }

        void OnGUI()
        {
            if(!reading)return;
            #if HUMMER_REVIEW
            if(measureUI)
            {
                var type=Event.current.type;
                long start=GC.GetAllocatedBytesForCurrentThread();
                DrawInterface();
                MeasureUI(type,GC.GetAllocatedBytesForCurrentThread()-start);
                return;
            }
            #endif
            DrawInterface();
        }

        void DrawInterface()
        {
            labelIndex=0;
            float w=Width,h=Height;
            GUI.matrix=Matrix4x4.Scale(new Vector3(Scale,Scale,1));
            GUI.depth=0;
            if(working)
            {
                Fill(R(0,0,w,h),Ink);Label(R(0,h*.45f,w,54),"Hummer on Campus",34,Milk,headingFont);
                Label(R(0,h*.45f+49,w,27),"Opening campus…",17,Gold);
                return;
            }
            if(takingPicture)return;
            if(postcard)
            {
                Fill(R(0,0,w,h),Ink);
                SharePage();
                if(toastTime>0)Notice(toast,Top);
                return;
            }
            if(panel!=Panel.None)
            {
                Darkroom();
                if(toastTime>0)Notice(toast,Height-59);
                return;
            }
            if(doorFade&&walk!=null&&sinceDoor<.27f)
            {
                var amber=Ink;
                amber.a=.94f*(1-Mathf.SmoothStep(0,1,sinceDoor/.27f));
                Fill(R(0,0,w,h),amber);
            }
            switch(place)
            {
                case Place.Home: HomePage();break;
                case Place.Studio: StudioPanel();break;
                default: if(photo)PhotoPanel();else Dashboard();break;
            }
            if(toastTime>0)Notice(toast,Top+87);
        }

        void CoverText(Rect box,string text,float size,Color color,Font font,TextAnchor align=TextAnchor.MiddleLeft)
        {
            Label(R(box.x,box.y+Mathf.Max(1,size*.025f),box.width,box.height),text,size,new Color(.02f,.08f,.1f,.68f),font,align);
            Label(box,text,size,color,font,align);
        }

        const string GameCredit="Game by ash1794";

        void Signature(float x,float y,float scale)
        {
            CoverText(R(x,y,168*scale,32),GameCredit,16*scale,Milk,display);
        }

        void HomeCover(bool tall)
        {
            float w=Width,h=Height;
            Fill(R(0,0,w,h),Ink);
            // Keep Hummer's face in the clear as the menu moves under him.
            float high=tall?Mathf.Max(w*.68f,h*(h<570?.57f:.67f)):h;
            float aspect=w*cover.height/(high*cover.width);
            float u=Mathf.Min(1,aspect),v=Mathf.Min(1,1/aspect);
            var box=R(0,0,w,high);
            Picture(box,cover,false,R((1-u)*(tall?.70f:.61f),(1-v)*.54f,u,v));
            if(tall)Picture(box,fade,false);
            else
            {
                Picture(box,veil,false);
                Picture(R(0,h*.82f,w,h*.18f),fade,false,R(0,.25f,1,.42f));
            }
        }

        void Masthead(Rect r,bool tall,bool inline)
        {
            float size=r.height/(inline?1.23f:1.84f);
            float first=r.x+(inline?(r.width-8.5f*size)/2:tall?(r.width-4*size)/2:0);
            float second=inline?first+4.16f*size:r.x+(tall?(r.width-3.48f*size)/2:0);
            float y=r.y+(inline?.05f:.82f)*size;
            float campus=second+size*(inline?.84f:.72f);
            float cap=size*(inline?.94f:.76f);
            CoverText(R(first,r.y,size*4.12f,size*1.11f),"Hummer",size,Milk,headingFont);
            CoverText(R(second,y+.1f*cap,size*.76f,.99f*cap),"on",cap*.77f,Gold,slant);
            CoverText(R(campus,y,cap*3.65f,cap*1.12f),"Campus",cap,Milk,headingFont);
            float line=y+cap*1.02f;
            var matrix=GUI.matrix;
            var anchor=new Vector3(campus,line,0);
            GUI.matrix=matrix*Matrix4x4.Translate(anchor)*Matrix4x4.Rotate(Quaternion.Euler(0,0,-2))*Matrix4x4.Translate(-anchor);
            Fill(R(campus,line,cap*3.5f,Mathf.Max(2,cap*.061f)),Gold,3);
            GUI.matrix=matrix;
        }

        // Three simple marks occupy the shortcut column on touchscreens.
        bool ClassFirst => challenge.IsClass;
        void ModeMark(float x,float y,string key,Color ink)
        {
            // All marks live in menu coordinates. Rotating screen-space
            // strokes under a scaled IMGUI matrix displaced them on phones.
            Color paper=key=="Enter"?Gold:Ink;
            void Dot(float dx,float dy,float diameter)
                =>Fill(R(x+dx-diameter/2,y+dy-diameter/2,diameter,diameter),ink,diameter/2);
            if(key=="T"||key=="Enter"&&ClassFirst)
            {
                // Stopwatch with a solid crown and bent hand.
                Dot(0,1,22);
                Fill(R(x-8.5f,y-7.5f,17,17),paper,8.5f);
                Fill(R(x-4,y-13,8,3),ink,1.5f);
                Fill(R(x-1.25f,y-5,2.5f,7),ink,1.2f);
                Fill(R(x-1,y-.25f,6,2.5f),ink,1.2f);
            }
            else if(key=="A"||key=="Enter")
            {
                Dot(-9,-2,5); Dot(-3.5f,-7,6);
                Dot(3.5f,-7,6); Dot(9,-2,5);
                Dot(0,3,9); Dot(-3.5f,6,8); Dot(3.5f,6,8);
            }
            else
            {
                Dot(0,0,24);
                Fill(R(x-9.5f,y-9.5f,19,19),paper,9.5f);
                for(int i=-4;i<=4;i++)Dot(i,-i,6-Mathf.Abs(i)*1.15f);
            }
        }

        bool ModeButton(Rect r,string key,string title,string badge,string goal="")
        {
            bool primary=key=="Enter",small=goal.Length==0;
            bool hover=!touch&&r.Contains(Event.current.mousePosition);
            Color paper=primary?Gold:hover?Pigment(0x184350):Ink;
            Color pen=primary?Ink:Milk;
            Fill(r,hover||primary?Gold:Pigment(0x688080),12);
            Fill(R(r.x+1,r.y+1,r.width-2,r.height-2),paper,11);
            if(Event.current.type==EventType.Repaint)
            {
                float type=Mathf.Clamp(1/Scale,1,1.32f);
                float rail=touch?(r.width*Scale<265?0:r.width<340?33:40):54;
                float cy=r.center.y;
                if(small)
                {
                    float margin=touch?7:39;
                    if(!touch)
                    {
                        var cap=R(r.x+10,cy-12,24,24);
                        Fill(cap,Pigment(0x26464e),6);
                        Label(cap,key,15,Gold,display);
                    }
                    Label(R(r.x+margin,r.y,r.width-margin-7,r.height),title,Mathf.Min(r.height*.36f*type,20),Milk,display);
                }
                else
                {
                    float left=r.x+12+rail;
                    float font=Mathf.Clamp(r.height*.34f*type,19,25);
                    float top=cy-r.height*.17f;
                    float tag=(badge=="45s"?43:badge=="Story"?56:72)*type;
                    var tagBox=R(r.xMax-tag-12,top-11,tag,22);
                    Fill(tagBox,primary?Pigment(0xffe6a5):Pigment(0x224047),6);
                    Label(tagBox,badge,13*type,primary?Ink:Gold,display);
                    Label(R(left,top-font*.65f,tagBox.x-left-5,font*1.3f),title,font,pen,display,TextAnchor.MiddleLeft);
                    // Reserve the same measure for all three descriptions.
                    float copyWidth=r.xMax-left-8;
                    float copySize=Mathf.Min(Mathf.Floor(copyWidth/19f),Mathf.Clamp(r.height*.23f,15,17)*type);
                    Label(R(left,cy+.04f*r.height,copyWidth,r.height*.39f),goal,copySize,
                        primary?Pigment(0x513812):Milk,reading,TextAnchor.MiddleLeft);
                    if(touch)
                    {
                        if(rail>0)ModeMark(r.x+6+rail*.5f,cy,key,primary?Ink:Gold);
                    }
                    else
                    {
                        float kw=primary?47:29;
                        var cap=R(r.x+33-kw*.5f,cy-14,kw,28);
                        Fill(cap,primary?Ink:Pigment(0x26464e),7);
                        Label(cap,key,primary?13:16,Gold,display);
                    }
                }
            }
            return Pressed(r);
        }

        string storyHint;
        void HomePage()
        {
            storyHint??=AdventureSave.StoryHint(AdventureSlot.Current.Read());
            float w=Width,h=Height;
            bool tall=w<=h*1.1f;
            HomeCover(tall);
            float type=Mathf.Clamp(1/Scale,1,1.32f);
            float side=Mathf.Clamp(37/Scale,42,50);
            float left=Left,right=w-Right,top=Top,foot=h-Bottom-side;
            Signature(left+4,top,type);
            if(Button(R(right-86,top,86,side),sound.Muted?"Unmute":"Mute",false,15*type))ToggleAudio();
            if(Button(R(left,foot,100,side),"Settings",false,15*type))Open(Panel.Settings);
            float location=Mathf.Min(225*type,right-left-108);
            CoverText(R(right-location,foot,location,side*.52f),"Ashoka University, Sonipat",15*type,Milk,display,TextAnchor.MiddleRight);
            CoverText(R(right-location,foot+side*.5f,location,side*.5f),"Unofficial fan game",14*type,Milk,reading,TextAnchor.MiddleRight);

            float width=tall?Mathf.Min(right-left,478):Mathf.Clamp(w*(h<565?.5f:.354f),320,448);
            float x=tall?(left+right-width)/2:Mathf.Max(left,w*(w<1.3f*h||h<565?.045f:.07f));
            float gap=Mathf.Clamp(h*.011f,6,11),row=tall?Mathf.Clamp(h*.076f,53,74):Mathf.Clamp(h*.087f,58,76);
            float secondary=Mathf.Clamp(row*.7f,Mathf.Max(43,side),52);
            float controls=3*(row+gap)+secondary;
            float start=top+side+7,end=foot-(tall?h*.024f:10);
            float available=end-start-controls;
            float heading=(tall?h>=630:h>=580)?31:0;
            bool inline=tall?h<630:available<104;
            float size=inline?width*.114f:tall?Mathf.Min(width*.22f,h*.088f):Mathf.Min(width*.256f,h*.144f);
            float title=Mathf.Min(size*(inline?1.23f:1.84f),available-heading-gap);
            float y=start+(available-heading-title-gap)*(tall?1:.5f);
            Masthead(R(x,y,width,title),tall,inline);
            y+=title+gap;
            if(heading>0)
            {
                var line=new Color(1,.84f,.45f,.44f);
                float offset=tall?(width-124)/2:0;
                if(tall)Fill(R(x,y+10,offset-10,1),line);
                Label(R(x+offset,y-1,124,22),"CHOOSE A MODE",14,Gold,display,tall?TextAnchor.MiddleCenter:TextAnchor.MiddleLeft);
                Fill(R(x+offset+134,y+10,width-offset-134,1),line);
                y+=heading;
            }
            float nextRow=y+row+gap;
            if(ModeButton(R(x,ClassFirst?nextRow:y,width,row),ClassFirst?"A":"Enter","Adventure","Story",challenge.IsChain?invitation:storyHint))Enter(Place.Adventure,explore:false);
            if(ModeButton(R(x,ClassFirst?y:nextRow,width,row),ClassFirst?"Enter":"T","Late to class","45s",ClassFirst?invitation:"Jump. Pose. Stop 8 students for photos."))Enter(Place.Class);
            y=nextRow;
            y+=row+gap;
            if(ModeButton(R(x,y,width,row),"O","Free roam","No timer","Mark 3 patches or just roam via Trails."))Enter(Place.Adventure,explore:true);
            y+=row+gap;
            float half=(width-gap)*.5f;
            if(ModeButton(R(x,y,half,secondary),"H","Meet Hummer",""))Enter(Place.Studio);
            if(ModeButton(R(x+half+gap,y,half,secondary),"?","How to play",""))Open(Panel.Rules);
        }

        void StudioPanel()
        {
            float w=Width,h=Height;
            if(Button(R(Left,Top,86,44),"Back"))Enter(Place.Home);
            if(Button(R(w-Left-116,Top,116,44),"Bandana",hummer.WearingScarf))ToggleStudioCloth();
            if(!Slim)Head(R(Left,Top+63,270,52),"Meet Hummer",34,Ink);
            float bw=Mathf.Min((w-2*Left)/3f,139),x=w/2-bw*1.5f;
            for(int i=0;i<StudioViews.Length;i++)
                if(Button(R(x+i*bw,h-125,bw-6,42),StudioViews[i],view==i))FramePortrait(i);
            var line=R(x,h-73,bw*3-5,44);
            Fill(line,Deep,13);
            if(Button(R(x,h-73,68,44),"Sleek",false,15))coat=0;
            if(Button(R(line.xMax-68,h-73,68,44),"Fluffy",false,15))coat=1;
            coat=GUI.HorizontalSlider(R(x+76,h-56,line.width-152,22),coat,0,1);
            hummer.Coat(coat);
        }

        void PhotoPanel()
        {
            if(pendingPhoto)
            {
                Fill(R(0,0,Width,Height),Ink);
                float y=Height-Bottom-52, space=y-16-Top;
                float fit=Mathf.Min((Width-Left-Right)/pendingPhoto.width,space/pendingPhoto.height);
                float w=pendingPhoto.width*fit,h=pendingPhoto.height*fit;
                Picture(R(Left+(Width-Left-Right-w)/2,Top+(space-h)/2,w,h),pendingPhoto,false);
                if(Button(R(Width/2-121,y,114,52),"Retake"))DiscardPhoto();
                else if(Button(R(Width/2+7,y,114,52),"Save",true))Write(pendingPhoto,false,jpeg:true);
                return;
            }
            if(Button(R(Left,Top,96,42),"Return"))ShowPhoto(false);
            if(Button(R(Width/2-66,Height-80,132,55),"Take photo",true))CapturePhoto();
            if(Button(R(Width/2-160,Height-74,88,44),"Face",false,16))FacePhoto();
            if(Button(R(Width/2+72,Height-74,88,44),dimmed?"Day":"Sunset",false,16))dimmed=!dimmed;
        }

        void Notice(string text,float y)
        {
            if(string.IsNullOrEmpty(text))return;
            float span=Mathf.Min(Width-2*Left,Mathf.Max(157,38+text.Length*9.5f));
            Chip(R((Width-span)*.5f,y,span,42),text,16);
        }
    }
}
