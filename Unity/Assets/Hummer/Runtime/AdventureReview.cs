#if HUMMER_REVIEW
using System.Collections;
using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        // Run only in the isolated review profile. Wait through a real
        // end-of-frame before accepting a location or its one-time reward.
        IEnumerator ReviewDoors()
        {
            Enter(Place.Adventure,true,false);
            yield return WaitScene();
            int passed=0, wallTicks=0, retracted=0;
            float wallAngle=0, minReach=100, fastest=0;
            float maxRay=0, edgeMargin=1, closePitch=0, sprintEdge=1, sprintStep=0;
            Vector3 MidRay()=>eye.ViewportPointToRay(new Vector3(.5f,.5f,0)).direction;
            ClearInput();
            Advance(4);
            var route=AdventureData.Bearing(player.position,walk.Waypoint)*Mathf.Rad2Deg;
            float first=Mathf.Abs(Mathf.DeltaAngle(bearing,route));
            inputAngle=route+105;
            Advance(55);
            AdventureShortcut(KeyCode.X);
            Advance(65);
            float residual=Mathf.Abs(Mathf.DeltaAngle(heading,route));
            if(first>8||residual>2)
                Debug.LogError($"Path alignment off at entry {first:F2} or after X {residual:F2}");
            Debug.Log($"HUMMER_ROUTE first={first:F2} refocused={residual:F2}");
            // Freeze one real pose. Both aspect ratios must fit the face
            // and every paw above the controls, including on the first use.
            ShowPhoto(true); FacePhoto();
            float originalAspect=eye.aspect;
            foreach(float aspect in new[]{originalAspect,.48f})
            {
                eye.aspect=aspect;
                UpdateCamera(0,true);
                var face=eye.WorldToViewportPoint(hummer.Joint(3).position);
                float foot=1;
                for(int j=27;j<=69;j+=14)
                {
                    var paw=hummer.Joint(j);
                    var pixel=eye.WorldToViewportPoint(paw.position+paw.forward*.045f-Vector3.up*.033f);
                    foot=Mathf.Min(foot,pixel.y);
                }
                Debug.Log($"HUMMER_FACE aspect={aspect:F2} head={face} paws={foot:F3} yaw={Mathf.DeltaAngle(LookYaw+180,inputAngle):F0}");
                if(face.x<.25f||face.x>.75f||face.y>.87f||foot<90/Height)Debug.LogError("Face photo crosses the shutter.");
                if(aspect==originalAspect)yield return Snap("face-photo");
            }
            eye.aspect=originalAspect;
            ShowPhoto(false);ResetView();UpdateCamera(0,true);
            var rooms=AdventureData.Load().rooms;
            for(int pass=0;pass<2;pass++)
            {
                walk.FreeRoam=pass==1;
                foreach(var d in rooms)
                {
                    ClearInput();
                    void Settle(Vector3 location)
                    {
                        motor.Reset(location,Mathf.Atan2(-d.nx,-d.nz));
                        ResetView();
                        Advance(3);
                        // A review teleport needs the same cut as actual room entry.
                        UpdateCamera(0,true);
                    }
                    // Test beside the opening. Many street markers are farther
                    // from the wall than the full length of the camera boom.
                    Vector3 outward=new Vector3(d.nx,0,d.nz);
                    var side=new Vector3(-d.nz,0,d.nx)*(pass==0?1:-1);
                    // Door meshes can be inset, including under projecting roofs.
                    // Find pavement with a real, tall wall behind it.
                    bool Wall(out Vector3 pavement)
                    {
                        for(int j=0;j<9;j++)
                        for(int k=-8;k<44;k++)
                        {
                            var p=d.door+side*(4.5f+j*.65f)+outward*(k*.25f);
                            var behind=p-outward*1.12f;
                            float floor=motor.BaseHeight(p.x,p.z);
                            if(motor.Height(behind.x,behind.z)<floor+1.7f ||
                               motor.Height(p.x,p.z,float.PositiveInfinity,.63f)>floor+.27f)continue;
                            pavement=p;
                            return true;
                        }
                        pavement=d.at;
                        return false;
                    }
                    if(!Wall(out var nearWall))Debug.LogError("No nearby wall "+d.slug);
                    // Include flush contact and the narrow lens, the two worst half-planes.
                    for(int sweep=0;sweep<4;sweep++)
                    {
                        float aspect=eye.aspect;
                        if(sweep>=2)eye.aspect=390f/750;
                        var atWall=nearWall;
                        if(sweep%2==1)
                        {
                            for(int j=0;j<16;j++)
                            {
                                var q=atWall-.048f*outward;
                                if(motor.Height(q.x,q.z,float.PositiveInfinity,.361f)>motor.BaseHeight(q.x,q.z)+.25f)break;
                                atWall=q;
                            }
                        }
                        Settle(atWall);
                        float minEdge=1,rayMax=0,rayRise=0;
                        Vector3 worst=Vector3.zero;
                        float pitchMax=0;
                        // Sweep behind the facade, left to right and back in both modes.
                        // Use a tighter radius for the independent visibility check.
                        float start=inputAngle;
                        for(int i=0;i<=120;i++)
                        {
                            var beforeView=eye.transform.forward;
                            var beforeRay=MidRay();
                            inputAngle=start+(pass==0?3:-3)*i;
                            UpdateCamera(Tick,false);
                            rayMax=Mathf.Max(rayMax,Vector3.Angle(beforeRay,MidRay()));
                            rayRise=Mathf.Max(rayRise,Mathf.Asin(-MidRay().y)*Mathf.Rad2Deg);
                            if(cameraLift>.001f)retracted++;
                            pitchMax=Mathf.Max(pitchMax,Mathf.Asin(-eye.transform.forward.y)*Mathf.Rad2Deg);
                            minReach=Mathf.Min(minReach,Vector3.Distance(eye.transform.position,pivot));
                            fastest=Mathf.Max(fastest,Vector3.Angle(beforeView,eye.transform.forward));
                            // Check the visible animal as well as the sightline to the pivot.
                            void Landmark(Vector3 at)
                            {
                                var uv=eye.WorldToViewportPoint(at);
                                float edge=Mathf.Min(Mathf.Min(uv.x,1-uv.x),Mathf.Min(uv.y-.087f,.974f-uv.y));
                                if(uv.z<=eye.nearClipPlane)edge=-1;
                                if(edge<minEdge){minEdge=edge;worst=uv;}
                            }
                            Landmark(hummer.EarLine);
                            Landmark(hummer.Joint(3).position+player.forward*.132f-Vector3.up*.035f);
                            Landmark(player.position+Vector3.up*.236f);
                            if(pass==0&&sweep<2&&i==69&&(d.slug=="library"||d.slug=="dining"))yield return Snap((sweep==0?"wall-":"flush-")+d.slug);
                            if(motor.Sight(pivot,eye.transform.position,.03f,.015f)<.998f)
                            {
                                Debug.LogError($"Camera crossed {d.slug} at {heading} degrees, tick {i}, pivot {pivot}, eye {eye.transform.position}, cat {player.position}");
                                break;
                            }
                            wallTicks++;
                        }
                        // The standard sweep keeps its original 37-degree bound.
                        // At physical contact the cat's face is closer to the wall
                        // than the camera's minimum standoff, so look down the wall.
                        bool flush=(sweep&1)!=0;
                        if(flush)closePitch=Mathf.Max(closePitch,pitchMax);
                        else wallAngle=Mathf.Max(wallAngle,pitchMax);
                        maxRay=Mathf.Max(maxRay,rayMax);
                        edgeMargin=Mathf.Min(edgeMargin,minEdge);
                        if(minEdge<.025f||rayMax>6||rayRise>(flush?80.5f:59f))
                            Debug.LogError($"Unsafe framing at {d.slug} sweep {sweep}, margin {minEdge:F3} at {worst:F3}, centre step {rayMax:F2}°, centre pitch {rayRise:F1}°.");
                        eye.aspect=aspect;
                    }
                    // Approach the same face at a sprint. Turning in place
                    // cannot expose a follow arm that lags the cat into a wall.
                    Settle(nearWall+outward*2.45f);
                    inputAngle+=180;
                    bearing=heading=inputAngle;
                    UpdateCamera(0,true);
                    running=true;
                    stick=Vector2.down;
                    float fastestApproach=0,lowestMargin=1;
                    var launch=player.position;
                    for(int i=0;i<74;i++)
                    {
                        var prior=MidRay();
                        Advance(1);
                        var face=eye.WorldToViewportPoint(hummer.Joint(3).position+player.forward*.132f-Vector3.up*.035f);
                        fastestApproach=Mathf.Max(fastestApproach,Vector3.Angle(prior,MidRay()));
                        lowestMargin=Mathf.Min(lowestMargin,Mathf.Min(face.y,1-face.y));
                        if(face.z<=eye.nearClipPlane||motor.Sight(pivot,eye.transform.position,.03f,.015f)<.998f)
                        {
                            Debug.LogError($"Blocked at {d.slug} while running on frame {i}.");
                            break;
                        }
                    }
                    sprintEdge=Mathf.Min(sprintEdge,lowestMargin);
                    sprintStep=Mathf.Max(sprintStep,fastestApproach);
                    if(fastestApproach>6||lowestMargin<.11f||Vector3.Distance(player.position,launch)<2.25f)
                        Debug.LogError($"Failed approach to {d.slug} centre step {fastestApproach:F2}° edge margin {lowestMargin:F2}.");
                    ClearInput();
                    Settle(d.at);
                    if(walk.DoorSlug!=d.slug)
                    {
                        Debug.LogError($"No prompt for {d.slug} at {player.position}, got {walk.DoorSlug}");
                        continue;
                    }
                    var key=pass==0?KeyCode.B:KeyCode.X;
                    if(d.slug=="lecture"&&pass==0)yield return Snap("door-badge");
                    int before=walk.Coins;
                    AdventureShortcut(key);
                    if(!motor.InRoom||walk.Coins!=before||!awaitingRoom)
                        Debug.LogError($"Premature credit or missed door for {d.slug}");
                    yield return new WaitForEndOfFrame();
                    yield return null;
                    Advance(23);
                    if(pass==0)yield return Snap("room-"+d.slug);
                    bool inside=room&&room.activeInHierarchy&&walk.Area==d.name&&motor.InRoom;
                    int paid=walk.Coins-before;
                    if(pass==0&&d.slug=="library")
                    {
                        var reader=d.people[2];
                        var start=player.position;
                        var student=GameObject.Find("Student 2").GetComponent<SkinnedMeshRenderer>();
                        var head=student.bones[2];
                        // Check the cue from both sides and from directly
                        // behind, including a table between Hummer and the reader.
                        var approaches=new[]{new Vector3(3.1f,0,2.38f),new Vector3(-2.1f,0,.08f),
                            new Vector3(2.12f,0,.07f),new Vector3(.22f,0,-2.07f)};
                        for(int sample=0;sample<approaches.Length;sample++)
                        {
                            var v=approaches[sample];
                            motor.Reset(reader.at+v,Mathf.Atan2(-v.x,-v.z));
                            ResetView();Advance(56);UpdateCamera(0,true);
                            if(sample==0)yield return Snap("reading-before");
                            var beforeLook=head.rotation;
                            Act("meow");Advance(47);
                            float turn=Quaternion.Angle(head.rotation,beforeLook);
                            Debug.Log($"HUMMER_READER angle={sample} turn={turn:0.0}deg seat={student.transform.position} cat={player.position}");
                            if(turn<10)Debug.LogError($"Reader missed a call at angle {sample}.");
                            if(sample==0)yield return Snap("reading-heard");
                            else if(sample==1)yield return Snap("reading-side");
                            else if(sample==3)yield return Snap("reading-back");
                            Advance(312);
                        }
                        motor.Reset(start,0);ResetView();Advance(7);
                    }
                    AdventureShortcut(key);
                    Advance(3);
                    if(!inside||motor.InRoom||!campus.activeInHierarchy||paid!=(pass==0?15:0))
                        Debug.LogError($"Door {d.slug} in pass {pass}, inside {inside}, outside {!motor.InRoom}, paid {paid}");
                    else passed++;
                }
            }
            if(wallTicks!=rooms.Length*2*4*121||passed!=rooms.Length*2)
                Debug.LogError("Incomplete room or camera coverage.");
            if(retracted==0)Debug.LogError("Camera sweep never encountered a wall.");
            if(wallAngle>37||fastest>6||closePitch>81)Debug.LogError("Wall avoidance caused a camera snap.");
            Debug.Log($"HUMMER_APPROACH worstStep={sprintStep:F2} margin={sprintEdge:F3}");
            Debug.Log($"HUMMER_DOORS passed={passed}/12 wallTicks={wallTicks} lifted={retracted} maxPitch={wallAngle:F1} minReach={minReach:F2} maxStep={fastest:F1} maxRay={maxRay:F1} margin={edgeMargin:F3} contactPitch={closePitch:F1}");
        }

        IEnumerator ReviewTag()
        {
            var chai=walk.Residents;
            ClearInput();
            if(!chai.Leading)Advance(140);
            if(!chai.Waiting)Advance(72);
            var marker=chai.GuidePosition;
            Advance(24);
            bool waited=chai.Waiting && Vector3.Distance(marker,chai.GuidePosition)<.02f;
            yield return Snap("chai-waits");
            int t=0;
            float worst=0;
            while(t++<248 && !chai.Tagged)
            {
                var d=chai.GuidePosition-player.position;
                float a=bearing*Mathf.Deg2Rad,c=Mathf.Cos(a),s=Mathf.Sin(a);
                stick=Vector2.ClampMagnitude(new Vector2(d.x*c-d.z*s,d.x*s+d.z*c),1);
                running=t>60;
                Advance(1);
                worst=Mathf.Max(worst,Vector3.Distance(marker,chai.GuidePosition));
                marker=chai.GuidePosition;
            }
            yield return Snap("chai-tag");
            var caught=chai.GuidePosition;
            stick=Vector2.zero;running=false;
            Advance(60);
            float dash=Vector3.Distance(caught,chai.GuidePosition);
            yield return Snap("chai-run");
            if(!waited||!chai.Tagged||dash<.25f||worst>.2f||walk.Friends!=1)
                Debug.LogError("Chai lost the invitation, the wait, or the return dash.");
            Debug.Log($"HUMMER_TAG waited={waited} tagged={chai.Tagged} ticks={t} travel={dash} worst={worst} friends={walk.Friends} position={chai.GuidePosition}");
        }

        // Follow the same trail and prompts as a player. Convert each heading
        // back to stick space because Simulate rotates input with the camera.
        IEnumerator ReviewAdventure()
        {
            if (walk == null || frozen || walk.Friends != 0 || walk.Finished)
            {
                Debug.LogError("HUMMER_ADVENTURE needs a fresh review walk");
                yield break;
            }
            if (walk.FreeRoam) walk.FreeRoam = false;
            bool caught = false, sunset = false;
            int ticks = 0, blocked = 0, followThrough = 0;
            var marker = player.position;
            for (; ticks < 14400 && !walk.Finished; ticks++)
            {
                int invited = walk.Friends;
                stick = Vector2.zero;
                running = false;
                if (held && ((motor.Phase=="gather" && motor.PhaseAge>=.52f) ||
                    (motor.Hanging && motor.PhaseAge >= .30f)))
                {
                    held = false;
                    motor.ReleaseJump();
                }
                if (!walk.Ending && (followThrough > 0 || motor.Grounded && motor.Phase != "gather"))
                {
                    string request = walk.Request;
                    if (request == "")
                    {
                        var d = walk.Waypoint - player.position;
                        float angle = bearing * Mathf.Deg2Rad;
                        float c = Mathf.Cos(angle), s = Mathf.Sin(angle);
                        stick = Vector2.ClampMagnitude(new Vector2(d.x * c - d.z * s, d.x * s + d.z * c), 1);
                        running = d.sqrMagnitude > 12;
                        // Near a tier the next print can be above a vertical
                        // riser. Keep steering through a normal running jump.
                        if (followThrough > 0) followThrough--;
                        else if (Vector3.Distance(marker, player.position) > .4f)
                        {
                            marker = player.position;
                            blocked = 0;
                        }
                        else if (++blocked > 24)
                        {
                            blocked = 0;
                            followThrough = 60;
                            Jump();
                        }
                    }
                    else if (!motor.Moving)
                    {
                        if (request == "jump") { held = true; Jump(); }
                        else if (pose != request || auto) Act(request);
                    }
                }

                Simulate();
                UpdateCamera(Tick, false);
                if (motor.Caught && walk.Request == "jump" && !caught)
                {
                    // Grip with a second press, then release to pull up.
                    held = true;
                    motor.Jump(true);
                    caught = true;
                    yield return Snap("reading-catch");
                }
                if (walk.Friends > invited)
                {
                    Debug.Log("HUMMER_INVITE " + walk.Friends + " " + pose + " tick " + ticks);
                    yield return Snap("invite-" + walk.Friends);
                    if(walk.Friends==1)yield return ReviewTag();
                }
                if (walk.Ending && walk.EndingTime >= 4 && !sunset)
                {
                    sunset = true;
                    yield return Snap("sunset");
                }
                if (ticks % 24 == 0) yield return null;
            }
            while (takingPicture) yield return null;
            if (!group) Debug.LogError("Missing in-game sunset on the keepsake");
            ClearInput();
            if (!caught || !sunset || walk.Friends != 5 || !walk.Finished || panel != Panel.End)
            {
                Debug.LogError($"HUMMER_ADVENTURE stalled at {walk.Objective}, {player.position}, {walk.Request}, {motor.Phase}");
                yield break;
            }
            yield return Snap("sunset-end");

            // Keep exploring, toggle the same free-roam preference as the HUD,
            // then return through Home so the saved walk must survive a reload.
            ContinueAfter();
            walk.FreeRoam = true;
            int coins = walk.Coins;
            stick = Vector2.up;
            Advance(44);
            ClearInput();
            Advance(30);
            var saved = player.position;
            Open(Panel.Pause);
            Enter(Place.Home);
            yield return WaitScene();
            Enter(Place.Adventure);
            yield return WaitScene();
            Advance(2);
            if (!walk.FreeRoam || !walk.Finished || walk.Friends != 5 || walk.Coins != coins ||
                walk.SessionOnly || Vector3.Distance(saved, player.position) > .04f)
            {
                Debug.LogError("HUMMER_ADVENTURE saved free roam did not resume");
                yield break;
            }
            yield return Snap("roam-return");
            walk.FreeRoam = false;
            Debug.Log($"HUMMER_ADVENTURE friends=5 catch={caught} sunset={sunset} saved=True ticks={ticks}");
        }
    }
}
#endif
